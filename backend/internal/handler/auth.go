package handler

import (
	"errors"
	"net/http"
	"strconv"
	"time"

	"github.com/jackc/pgx/v5"

	"github.com/neuralforgeio/internal/auth"
	"github.com/neuralforgeio/internal/config"
	"github.com/neuralforgeio/internal/db"
	"github.com/neuralforgeio/internal/logger"
	"github.com/neuralforgeio/internal/middleware"
	"github.com/neuralforgeio/internal/textutil"
)

type LoginRequest struct {
	Email    string `json:"email"`
	Password string `json:"password"`
}

// POST /api/v1/auth/login
// penjagaLogin (v2.7.0 run-16 audit T1): pembatas percobaan login
// per email+IP — brute force password diblokir dengan tunda mundur.
var penjagaLogin = auth.PenjagaLoginBaru()

func Login(w http.ResponseWriter, r *http.Request) {
	ip := middleware.ClientIP(r)

	var req LoginRequest
	if err := Decode(r, &req); err != nil {
		Err(w, http.StatusBadRequest, "Body request tidak valid")
		return
	}
	if req.Email == "" || req.Password == "" {
		Err(w, http.StatusBadRequest, "Email dan password wajib diisi")
		return
	}

	// v2.7.0 audit T1: cek penjaga SEBELUM menyentuh database —
	// email terdaftar/tidak tidak boleh dibedakan percobaannya.
	if boleh, tunda := penjagaLogin.Izinkan(req.Email, ip, time.Now()); !boleh {
		logger.Warn("Login diblokir penjaga: email=%s ip=%s tunda=%s", req.Email, ip, tunda)
		Err(w, http.StatusTooManyRequests, auth.PesanTunda(tunda))
		return
	}

	var id int64
	var name, email, hash, role string
	var isActive bool
	var outletID *int64
	err := db.Pool.QueryRow(r.Context(),
		`SELECT id, name, email, password_hash, role, is_active, outlet_id FROM users WHERE LOWER(email) = LOWER($1)`,
		req.Email,
	).Scan(&id, &name, &email, &hash, &role, &isActive, &outletID)
	if err != nil {
		if errors.Is(err, pgx.ErrNoRows) {
			logger.Warn("Login gagal: email=%s ip=%s alasan=email tidak terdaftar", req.Email, ip)
		} else {
			logger.Error("Login gagal: email=%s ip=%s alasan=kesalahan database: %v", req.Email, ip, err)
		}
		penjagaLogin.CatatGagal(req.Email, ip, time.Now())
		Err(w, http.StatusUnauthorized, "Email atau password salah")
		return
	}
	if !auth.CheckPassword(hash, req.Password) {
		logger.Warn("Login gagal: email=%s ip=%s alasan=password salah", req.Email, ip)
		penjagaLogin.CatatGagal(req.Email, ip, time.Now())
		Err(w, http.StatusUnauthorized, "Email atau password salah")
		return
	}
	if !isActive {
		logger.Warn("Login gagal: email=%s ip=%s alasan=akun dinonaktifkan", req.Email, ip)
		Err(w, http.StatusForbidden, "Akun dinonaktifkan, hubungi owner")
		return
	}

	// v2.2.0 Gerbang Developer: tiap login membuat SESI tercatat di
	// tabel sessions (sid acak); token menggendong sid itu sehingga
	// RequireAuth bisa memeriksa sesi masih hidup — menendang sesi
	// dari konsol developer mencabut token ini secara instan.
	sid, errSid := auth.SidBaru()
	if errSid != nil {
		Err(w, http.StatusInternalServerError, "Gagal membuat sesi login")
		return
	}
	token, err := auth.GenerateTokenSession(id, name, email, role, sid)
	if err != nil {
		logger.Error("Gagal membuat token untuk user #%d: %v", id, err)
		Err(w, http.StatusInternalServerError, "Gagal membuat token")
		return
	}
	ua := r.UserAgent()
	// v2.4.1: potong per RUNE (user_agent bisa berisi karakter
	// non-ASCII dari browser ponsel; potongan byte membelah UTF-8).
	ua = textutil.PotongRune(ua, 300)
	// v2.7.0 audit T2 (follow-up): kegagalan INSERT sesi HARUS gagalkan
	// login — tanpa baris sesi, RequireAuth akan menolak token yang
	// baru saja terbit ("Sesi telah dicabut" menyesatkan pengguna).
	if _, errSesi := db.Pool.Exec(r.Context(),
		`INSERT INTO sessions (id, user_id, token_id, ip, user_agent, expires_at)
		 VALUES ($1, $2, $3, $4, $5, NOW() + ($6 || ' hours')::INTERVAL)`,
		sid, id, token[:16], ip, ua, strconv.Itoa(config.JWTExpiresHours())); errSesi != nil {
		logger.Error("Login gagal mencatat sesi (user %d): %v", id, errSesi)
		Err(w, http.StatusInternalServerError, "Gagal membuat sesi login — coba beberapa saat lagi")
		return
	}

	LogAudit(r, id, "LOGIN", "user", id, "")

	penjagaLogin.CatatSukses(req.Email, ip, time.Now())
	logger.Success("Login berhasil: %s (user #%d, role=%s) ip=%s", email, id, role, ip)

	// v1.7.0: versi foto ikut terkirim supaya sesi frontend tahu
	// apakah avatar pengguna perlu dimuat sejak detik pertama login.
	var photoVersion int
	_ = db.Pool.QueryRow(r.Context(),
		`SELECT COALESCE(photo_version, 0) FROM users WHERE id = $1`, id).Scan(&photoVersion)

	OK(w, map[string]interface{}{
		"token": token,
		"user": map[string]interface{}{
			"id": id, "name": name, "email": email, "role": role,
			// v1.5.0: ikatan outlet ikut terkirim supaya sesi frontend
			// tahu konteks outlet sejak detik pertama login.
			"outlet_id":     outletID,
			"photo_version": photoVersion,
		},
	})
}

// GET /api/v1/auth/me
//
// v1.7.0: respons diperkaya jadi MeResponse penuh (loadMe) — nama,
// email, role, ikatan outlet + namanya, versi foto profil, status aktif,
// dan terdaftar-sejak. Satu panggilan = seluruh identitas yang dibutuhkan
// halaman Profil Saya dan navbar; recheck sesi frontend (tiap 5 menit)
// ikut menyinkronkan nama/email/versi foto tanpa login ulang.
func Me(w http.ResponseWriter, r *http.Request) {
	c := middleware.User(r)
	m, err := loadMe(r.Context(), c.UserID)
	if err != nil {
		Err(w, http.StatusUnauthorized, "User tidak ditemukan")
		return
	}
	if !m.IsActive {
		Err(w, http.StatusForbidden, "Akun dinonaktifkan")
		return
	}
	OK(w, m)
}

// AkunPilihan (v2.7.3): satu entri daftar "ganti akun" — cukup untuk
// menampilkan kartu akun di popover TANPA membocorkan kredensial.
// has_password selalu false: server tidak pernah mengirim sandi.
type AkunPilihan struct {
	ID    int64  `json:"id"`
	Name  string `json:"name"`
	Email string `json:"email"`
	Role  string `json:"role"`
}

// GET /api/v1/auth/switch-accounts (v2.7.3, permintaan pemilik:
// "ganti akun via perangkat lain — akun utama saya tidak ada di
// pilihan"). Daftar akun aktif dari SERVER, bukan localStorage
// perangkat: akun yang belum pernah login di perangkat ini pun
// tetap tampil sehingga semua peran (owner/kasir/developer) bisa
// masuk dari perangkat mana pun. Menyandikan sandi tetap wajib
// (tanpa "Ingat saya" di perangkat ini, popover hanya men-pra-isi
// email di halaman login — tidak ada pintu masuk tanpa sandi).
// Butuh login: hanya orang yang SUDAH masuk yang boleh melihat
// daftar akun warung ini.
func SwitchAccounts(w http.ResponseWriter, r *http.Request) {
	c := middleware.User(r)
	barisan, err := db.Pool.Query(r.Context(), `
		SELECT id, name, email, role FROM users
		WHERE is_active AND deleted_at IS NULL
		ORDER BY (id = $1) DESC, name ASC LIMIT 50`, c.UserID)
	if err != nil {
		Err(w, http.StatusInternalServerError, "Gagal membaca daftar akun")
		return
	}
	daftar, err := pgx.CollectRows(barisan, pgx.RowToFunc[AkunPilihan](func(row pgx.CollectableRow) (AkunPilihan, error) {
		var a AkunPilihan
		err := row.Scan(&a.ID, &a.Name, &a.Email, &a.Role)
		return a, err
	}))
	if err != nil {
		Err(w, http.StatusInternalServerError, "Gagal membaca daftar akun")
		return
	}
	// Role backend CASHIER tampil sebagai KASIR di frontend —
	// normalisasi di sini supaya popover tidak perlu menerjemahkan.
	for i := range daftar {
		if daftar[i].Role == "CASHIER" {
			daftar[i].Role = "KASIR"
		}
	}
	OK(w, map[string]interface{}{"accounts": daftar})
}

type ChangePasswordRequest struct {
	CurrentPassword string `json:"current_password"`
	NewPassword     string `json:"new_password"`
	// LogoutDevices (v2.7.3, permintaan pemilik): bila true, SEMUA sesi
	// user ini di semua perangkat dicabut — kecuali sesi pemanggil
	// sendiri (supaya yang mengganti password tidak ditendang di
	// tengah jalan; tombol "Keluar" biasa tersedia untuk itu).
	LogoutDevices bool `json:"logout_devices"`
}

// POST /api/v1/auth/change-password
func ChangePassword(w http.ResponseWriter, r *http.Request) {
	c := middleware.User(r)
	var req ChangePasswordRequest
	if err := Decode(r, &req); err != nil {
		Err(w, http.StatusBadRequest, "Body request tidak valid")
		return
	}
	if len(req.NewPassword) < 6 {
		Err(w, http.StatusBadRequest, "Password baru minimal 6 karakter")
		return
	}

	var hash string
	if err := db.Pool.QueryRow(r.Context(),
		`SELECT password_hash FROM users WHERE id = $1`, c.UserID).Scan(&hash); err != nil {
		Err(w, http.StatusUnauthorized, "User tidak ditemukan")
		return
	}
	if !auth.CheckPassword(hash, req.CurrentPassword) {
		Err(w, http.StatusBadRequest, "Password saat ini salah")
		return
	}

	newHash, err := auth.HashPassword(req.NewPassword)
	if err != nil {
		Err(w, http.StatusInternalServerError, "Gagal memproses password")
		return
	}
	if _, err := db.Pool.Exec(r.Context(),
		`UPDATE users SET password_hash = $1, updated_at = NOW() WHERE id = $2`,
		newHash, c.UserID); err != nil {
		Err(w, http.StatusInternalServerError, "Gagal menyimpan password")
		return
	}

	// v2.7.3 (permintaan pemilik): opsi "keluarkan semua perangkat
	// lain" saat ganti password — dicabut di database sehingga token
	// di perangkat lain ditolak INSTAN oleh RequireAuth (tanpa menunggu
	// JWT kedaluwarsa). Sesi pemanggil dibiarkan hidup supaya yang
	// mengganti password tetap di dalam aplikasi.
	dicabut := 0
	if req.LogoutDevices {
		tag, errCabut := db.Pool.Exec(r.Context(),
			`UPDATE sessions SET revoked_at = NOW()
			 WHERE user_id = $1 AND revoked_at IS NULL AND id <> $2`,
			c.UserID, c.SessionID)
		if errCabut != nil {
			logger.Error("Gagal mencabut sesi lain (user %d): %v", c.UserID, errCabut)
		} else {
			dicabut = int(tag.RowsAffected())
		}
	}

	LogAudit(r, c.UserID, "CHANGE_PASSWORD", "user", c.UserID, "")
	logger.Success("Password diganti: user #%d (%s) ip=%s sesi lain dicabut=%d",
		c.UserID, c.Email, middleware.ClientIP(r), dicabut)
	OK(w, map[string]interface{}{
		"message":         "Password berhasil diganti",
		"sessions_killed": dicabut,
	})
}
