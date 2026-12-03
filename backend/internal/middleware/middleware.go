package middleware

import (
	"context"
	"fmt"
	"net"
	"net/http"
	"strings"
	"sync"
	"time"

	"github.com/neuralforgeio/internal/auth"
	"github.com/neuralforgeio/internal/config"
	"github.com/neuralforgeio/internal/db"
	"github.com/neuralforgeio/internal/logger"
	"github.com/neuralforgeio/internal/shell"
)

type ctxKey string

const (
	userKey ctxKey = "user"
	metaKey ctxKey = "logmeta"
)

// logMeta diisi selama request berjalan supaya logger tahu siapa pelakunya.
type logMeta struct {
	UserID   int64
	UserName string
	Role     string
	LoggedIn bool
}

// ClientIP mengambil IP asli pengunjung (mendukung proxy: X-Forwarded-For, X-Real-IP).
func ClientIP(r *http.Request) string {
	if fwd := r.Header.Get("X-Forwarded-For"); fwd != "" {
		parts := strings.Split(fwd, ",")
		return strings.TrimSpace(parts[0])
	}
	if real := r.Header.Get("X-Real-IP"); real != "" {
		return strings.TrimSpace(real)
	}
	host, _, err := net.SplitHostPort(r.RemoteAddr)
	if err != nil {
		return r.RemoteAddr
	}
	return host
}

// respWriter membungkus ResponseWriter untuk bisa menangkap status code.
type respWriter struct {
	http.ResponseWriter
	status int
}

func (w *respWriter) WriteHeader(code int) {
	w.status = code
	w.ResponseWriter.WriteHeader(code)
}

// JSON memastikan semua response bertipe application/json.
func JSON(next http.Handler) http.Handler {
	return http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
		w.Header().Set("Content-Type", "application/json")
		next.ServeHTTP(w, r)
	})
}

// CORS mengizinkan frontend Next.js (localhost:3000) memanggil API ini.
func CORS(next http.Handler) http.Handler {
	return http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
		origin := r.Header.Get("Origin")
		if origin != "" &&
			(origin == config.ClientURL() ||
				strings.HasPrefix(origin, "http://localhost:") ||
				strings.HasPrefix(origin, "http://127.0.0.1:")) {
			w.Header().Set("Access-Control-Allow-Origin", origin)
			w.Header().Set("Vary", "Origin")
			w.Header().Set("Access-Control-Allow-Methods", "GET, POST, PUT, DELETE, OPTIONS")
			w.Header().Set("Access-Control-Allow-Headers", "Content-Type, Authorization")
			w.Header().Set("Access-Control-Max-Age", "86400")
		}
		if r.Method == http.MethodOptions {
			w.WriteHeader(http.StatusNoContent)
			return
		}
		next.ServeHTTP(w, r)
	})
}

// Logger mencatat SETIAP request lengkap: status, durasi, IP, dan user (kalau login).
//
// Pengecualian v1.9.0: probe healthcheck Docker (GET /health) TIDAK
// dicatat. Sebelumnya setiap probe (tiap 10 detik, sepanjang hari)
// menulis 3 baris sekaligus - konsol docker, file .log, dan .csv di
// volume gologs - inilah "backend selalu fetch /health" yang memberatkan
// laptop pemilik. Probe tetap dilayani dan tetap dihitung Docker sebagai
// health status; ia hanya tidak lagi mengotori log.
func Logger(next http.Handler) http.Handler {
	return http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
		if r.Method == http.MethodGet && r.URL.Path == "/health" {
			next.ServeHTTP(w, r.WithContext(context.WithValue(r.Context(), metaKey, &logMeta{})))
			return
		}

		start := time.Now()
		meta := &logMeta{}
		rw := &respWriter{ResponseWriter: w, status: http.StatusOK}

		path := r.URL.Path
		if r.URL.RawQuery != "" {
			path += "?" + r.URL.RawQuery
		}

		next.ServeHTTP(rw, r.WithContext(context.WithValue(r.Context(), metaKey, meta)))

		userName := ""
		if meta.LoggedIn {
			userName = meta.UserName
		}

		logger.HTTPReq(logger.Entry{
			IP:         ClientIP(r),
			UserID:     meta.UserID,
			UserName:   userName,
			Method:     r.Method,
			Path:       path,
			Status:     rw.status,
			DurationMS: float64(time.Since(start).Microseconds()) / 1000.0,
		})
	})
}

// Recoverer menangkap panic agar server tidak mati.
func Recoverer(next http.Handler) http.Handler {
	return http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
		defer func() {
			if err := recover(); err != nil {
				logger.Error("Panic di %s %s: %v", r.Method, r.URL.Path, err)
				w.WriteHeader(http.StatusInternalServerError)
				_, _ = w.Write([]byte(`{"success":false,"error":{"message":"Terjadi kesalahan internal"}}`))
			}
		}()
		next.ServeHTTP(w, r)
	})
}

// sesiCache (v2.7.0 audit T2): penanda sid->hidup, TTL 30 detik.
// Dipakai RequireAuth supaya pemeriksaan tabel sessions tidak
// menghantam database di setiap request (revocation membutuhkan
// paling lama TTL ini untuk berlaku).
var (
	sesiCacheMu sync.Mutex
	sesiCache   = map[string]sesiEntri{}
)

type sesiEntri struct {
	hidup   bool
	dipilih time.Time
}

func sesiHidup(sid string) bool {
	if sid == "" {
		return true // token klasik tanpa sesi
	}
	sesiCacheMu.Lock()
	if e, ada := sesiCache[sid]; ada && time.Since(e.dipilih) < 30*time.Second {
		sesiCacheMu.Unlock()
		return e.hidup
	}
	sesiCacheMu.Unlock()
	if db.Pool == nil {
		return false
	}
	ctx, cancel := context.WithTimeout(context.Background(), 3*time.Second)
	defer cancel()
	var ada bool
	err := db.Pool.QueryRow(ctx,
		`SELECT EXISTS(SELECT 1 FROM sessions WHERE id = $1
		  AND revoked_at IS NULL AND expires_at > NOW())`, sid).Scan(&ada)
	hidup := err == nil && ada
	sesiCacheMu.Lock()
	sesiCache[sid] = sesiEntri{hidup: hidup, dipilih: time.Now()}
	sesiCacheMu.Unlock()
	return hidup
}

// BuangSesiCache: invalidate penanda (dipanggil logout/tendang sesi
// supaya revoke berlaku seketika, tidak menunggu TTL).
func BuangSesiCache(sid string) {
	sesiCacheMu.Lock()
	delete(sesiCache, sid)
	sesiCacheMu.Unlock()
}

// RequireAuth memvalidasi header "Authorization: Bearer <token>".
func RequireAuth(next http.Handler) http.Handler {
	return http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
		header := r.Header.Get("Authorization")
		if !strings.HasPrefix(header, "Bearer ") {
			writeError(w, http.StatusUnauthorized, "Token tidak ditemukan, silakan login")
			return
		}
		claims, err := auth.ParseToken(strings.TrimPrefix(header, "Bearer "))
		if err != nil {
			writeError(w, http.StatusUnauthorized, "Token tidak valid atau kedaluwarsa")
			return
		}
		// v2.7.0 audit T2: token ber-sid hanya hidup selama baris
		// sesinya hidup — tendang sesi / logout = token mati INSTAN
		// (cache 30 detik; BuangSesiCache dipanggil saat pencabutan).
		if !sesiHidup(claims.SessionID) {
			writeError(w, http.StatusUnauthorized, "Sesi telah dicabut, silakan login ulang")
			return
		}
		// Mode pemeliharaan global (konsol perkakas, v1.9.0): saat
		// saklar aktif hanya peran yang diizinkan (DEVELOPER) yang lewat;
		// pintu publik (login, struk, health) tidak terpengaruh.
		if aktif, pesan, izin := shell.StatusMaintenanceSekarang(); aktif &&
			!shell.PeranBolehLewatMaintenance(izin, claims.Role) {
			if strings.TrimSpace(pesan) == "" {
				pesan = "Sedang pemeliharaan — coba lagi sebentar."
			}
			writeError(w, http.StatusServiceUnavailable, pesan)
			return
		}

		// Catat identitas ke meta supaya baris log request ini tahu siapa pelakunya.
		if m, ok := r.Context().Value(metaKey).(*logMeta); ok {
			m.UserID = claims.UserID
			m.UserName = claims.Name
			m.Role = claims.Role
			m.LoggedIn = true
		}
		ctx := context.WithValue(r.Context(), userKey, claims)
		next.ServeHTTP(w, r.WithContext(ctx))
	})
}

// RequireRole membatasi endpoint untuk role tertentu (mis. OWNER).
func RequireRole(role string) func(http.Handler) http.Handler {
	return func(next http.Handler) http.Handler {
		return http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
			claims := User(r)
			if claims == nil || claims.Role != role {
				writeError(w, http.StatusForbidden, "Akses ditolak: khusus "+role)
				return
			}
			next.ServeHTTP(w, r)
		})
	}
}

// User mengambil identitas user dari context (hasil RequireAuth).
func User(r *http.Request) *auth.Claims {
	if c, ok := r.Context().Value(userKey).(*auth.Claims); ok {
		return c
	}
	return nil
}

func writeError(w http.ResponseWriter, status int, msg string) {
	w.WriteHeader(status)
	_, _ = w.Write(fmt.Appendf(nil, `{"success":false,"error":{"message":%q}}`, msg))
}

// RequireInternalKey mengunci endpoint antar-layanan (blueprint BAB
// 5.4) — pintu OSCAR/ramalan yang dipanggil frontend Next.js dari
// dalam jaringan docker. 401 bila INTERNAL_API_KEY diset tapi header
// X-Internal-Key tidak cocok; kosong (dev lokal tanpa docker) = pintu
// terbuka. Identitas user_id DIPERCAYAI gateway frontend yang sudah
// memeriksa sesi NextAuth — pola yang sama dengan seluruh era
// ml-service, kini dijalankan backend Go.
func RequireInternalKey(next http.Handler) http.Handler {
	return http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
		kunci := config.InternalAPIKey()
		diberikan := r.Header.Get("X-Internal-Key")
		// Kunci terbitan konsol (rotasi ber-overlap, v1.9.0) juga sah
		// selama masih dalam masanya; env tetap akar kepercayaan.
		if kunci != "" && diberikan != kunci && !auth.KunciInternalSah(diberikan) {
			w.WriteHeader(http.StatusUnauthorized)
			_, _ = w.Write([]byte(`{"detail":"X-Internal-Key tidak sah"}`))
			return
		}
		next.ServeHTTP(w, r)
	})
}

// RequireRoleIn membatasi endpoint untuk beberapa role sekaligus. Era
// pra-multi-outlet (backend-go 1.0.x): DEVELOPER diperlakukan setara
// OWNER di endpoint manajemen — restukturisasi 1.1.0 akan memisahkan
// keduanya kembali bersama konsep outlet.
func RequireRoleIn(roles ...string) func(http.Handler) http.Handler {
	return func(next http.Handler) http.Handler {
		return http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
			claims := User(r)
			if claims == nil {
				writeError(w, http.StatusForbidden, "Akses ditolak")
				return
			}
			for _, role := range roles {
				if claims.Role == role {
					next.ServeHTTP(w, r)
					return
				}
			}
			writeError(w, http.StatusForbidden, "Akses ditolak: khusus "+strings.Join(roles, "/"))
		})
	}
}
