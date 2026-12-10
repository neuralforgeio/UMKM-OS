package handler

import (
	"context"
	"errors"
	"fmt"
	"net/http"
	"strconv"
	"strings"
	"time"

	"github.com/jackc/pgx/v5"
	"github.com/jackc/pgx/v5/pgconn"

	"github.com/neuralforgeio/internal/auth"
	"github.com/neuralforgeio/internal/config"
	"github.com/neuralforgeio/internal/db"
	"github.com/neuralforgeio/internal/logger"
	"github.com/neuralforgeio/internal/middleware"
	"github.com/neuralforgeio/internal/oauth"
	"github.com/neuralforgeio/internal/textutil"
)

const maxOAuthTokenLength = 16 * 1024

var oauthVerifier = oauth.NewVerifier(
	config.GoogleOAuthClientID(),
	config.AppleOAuthClientID(),
)

type OAuthRequest struct {
	Provider string `json:"provider"`
	IDToken  string `json:"id_token"`
}

type OAuthUser struct {
	ID           int64
	Name         string
	Email        string
	Role         string
	OutletID     *int64
	IsActive     bool
	PhotoVersion int
}

// verifyOAuthRequest memvalidasi bentuk permintaan dan ID token.
// Verifikasi signature, issuer, audience, dan expiry dilakukan oleh paket internal/oauth.
func verifyOAuthRequest(
	r *http.Request,
	req OAuthRequest,
) (oauth.Identity, error) {
	provider := oauth.Provider(strings.ToLower(strings.TrimSpace(req.Provider)))
	rawToken := strings.TrimSpace(req.IDToken)

	if provider != oauth.ProviderGoogle &&
		provider != oauth.ProviderApple {
		return oauth.Identity{}, oauth.ErrInvalidProvider
	}

	if rawToken == "" || len(rawToken) > maxOAuthTokenLength {
		return oauth.Identity{}, oauth.ErrInvalidToken
	}

	ctx, cancel := context.WithTimeout(r.Context(), 10*time.Second)
	defer cancel()

	return oauthVerifier.Verify(ctx, provider, rawToken)
}

// respondOAuthVerifyError menerjemahkan kesalahan verifikasi ke HTTP. Detail dari penyedia tidak dikirim ke pengguna.
func respondOAuthVerifyError(w http.ResponseWriter, err error) {
	switch {
	case errors.Is(err, oauth.ErrInvalidProvider):
		Err(w, http.StatusBadRequest, "Provider OAuth tidak didukung")

	case errors.Is(err, oauth.ErrProviderDisabled):
		Err(w, http.StatusServiceUnavailable, "Provider OAuth belum dikonfigurasi")

	case errors.Is(err, oauth.ErrInvalidToken):
		Err(w, http.StatusUnauthorized, "Identitas OAuth tidak valid atau kedaluwarsa")

	default:
		logger.Error("Verifikasi OAuth gagal: %v", err)
		Err(w, http.StatusBadGateway, "Tidak dapat memverifikasi identitas ke penyedia OAuth")
	}
}

// POST /api/v1/auth/oauth/login
//
// Login hanya menerima identitas provider yang sudah tertaut ke akun internal UMKM-OS.
func OAuthLogin(w http.ResponseWriter, r *http.Request) {
	var req OAuthRequest
	if err := Decode(r, &req); err != nil {
		Err(w, http.StatusBadRequest, "Body request tidak valid")
		return
	}

	identity, err := verifyOAuthRequest(r, req)
	if err != nil {
		respondOAuthVerifyError(w, err)
		return
	}

	ip := middleware.ClientIP(r)

	// Gunakan email sebagai kunci pembatas percobaan. Apple dapat
	// tidak mengirim email pada login berikutnya, sehingga subject
	// menjadi fallback yang stabil.
	limitKey := identity.Email
	if limitKey == "" {
		limitKey = fmt.Sprintf("%s:%s", identity.Provider, identity.Subject)
	}

	if allowed, delay := penjagaLogin.Izinkan(limitKey, ip, time.Now()); !allowed {
		Err(w, http.StatusTooManyRequests, auth.PesanTunda(delay))
		return
	}

	var user OAuthUser

	err = db.Pool.QueryRow(r.Context(), `
		SELECT
			u.id,
			u.name,
			u.email,
			u.role,
			u.outlet_id,
			u.is_active,
			COALESCE(u.photo_version, 0)
		FROM user_identities i
		INNER JOIN users u ON u.id = i.user_id
		WHERE i.provider = $1
		  AND i.subject = $2
		  AND u.deleted_at IS NULL
	`,
		string(identity.Provider),
		identity.Subject,
	).Scan(
		&user.ID,
		&user.Name,
		&user.Email,
		&user.Role,
		&user.OutletID,
		&user.IsActive,
		&user.PhotoVersion,
	)

	if errors.Is(err, pgx.ErrNoRows) {
		penjagaLogin.CatatGagal(limitKey, ip, time.Now())

		// Jangan otomatis menggabungkan akun hanya karena email sama.
		// Identitas harus ditautkan dari sesi akun yang sudah sah.
		Err(
			w,
			http.StatusConflict,
			"Identitas Google/Apple belum terhubung. Masuk dengan email dan password, lalu hubungkan provider dari akun Anda.",
		)
		return
	}

	if err != nil {
		logger.Error("Gagal mencari identitas OAuth: %v", err)
		Err(w, http.StatusInternalServerError, "Gagal memeriksa akun OAuth")
		return
	}

	if !user.IsActive {
		penjagaLogin.CatatGagal(limitKey, ip, time.Now())
		Err(w, http.StatusForbidden, "Akun dinonaktifkan, hubungi owner")
		return
	}

	// Perbarui snapshot email provider jika tersedia.
	// Email users.email tidak diubah oleh proses ini.
	if identity.Email != "" ||
		identity.DisplayName != "" ||
		identity.PictureURL != "" {

		_, err = db.Pool.Exec(r.Context(), `
		UPDATE user_identities
		SET
			email = COALESCE(NULLIF($1, ''), email),
			email_verified = $2,
			display_name = COALESCE(NULLIF($3, ''), display_name),
			picture_url = COALESCE(NULLIF($4, ''), picture_url)
		WHERE provider = $5
		  AND subject = $6
		  AND user_id = $7
	`,
			identity.Email,
			identity.EmailVerified,
			identity.DisplayName,
			identity.PictureURL,
			string(identity.Provider),
			identity.Subject,
			user.ID,
		)

		if err != nil {
			logger.Error(
				"Gagal memperbarui snapshot identitas OAuth: %v",
				err,
			)
			Err(
				w,
				http.StatusInternalServerError,
				"Gagal memperbarui identitas OAuth",
			)
			return
		}
	}

	sessionData, err := createOAuthSession(r, user)
	if err != nil {
		logger.Error("Gagal membuat sesi OAuth untuk user #%d: %v", user.ID, err)
		Err(w, http.StatusInternalServerError, "Gagal membuat sesi login")
		return
	}

	LogAudit(
		r,
		user.ID,
		"OAUTH_LOGIN",
		"user",
		user.ID,
		string(identity.Provider),
	)

	penjagaLogin.CatatSukses(limitKey, ip, time.Now())

	logger.Success(
		"Login OAuth berhasil: user #%d provider=%s ip=%s",
		user.ID,
		identity.Provider,
		ip,
	)

	OK(w, sessionData)
}

// createOAuthSession menggunakan format JWT dan sessions yang sama
// dengan login email/password.
func createOAuthSession(
	r *http.Request,
	user OAuthUser,
) (map[string]interface{}, error) {
	sid, err := auth.SidBaru()
	if err != nil {
		return nil, fmt.Errorf("create session id: %w", err)
	}

	token, err := auth.GenerateTokenSession(
		user.ID,
		user.Name,
		user.Email,
		user.Role,
		sid,
	)
	if err != nil {
		return nil, fmt.Errorf("generate application token: %w", err)
	}

	userAgent := textutil.PotongRune(r.UserAgent(), 300)
	ip := middleware.ClientIP(r)

	_, err = db.Pool.Exec(r.Context(), `
		INSERT INTO sessions (
			id,
			user_id,
			token_id,
			ip,
			user_agent,
			expires_at
		)
		VALUES (
			$1,
			$2,
			$3,
			$4,
			$5,
			NOW() + ($6 || ' hours')::INTERVAL
		)
	`,
		sid,
		user.ID,
		token[:16],
		ip,
		userAgent,
		strconv.Itoa(config.JWTExpiresHours()),
	)
	if err != nil {
		return nil, fmt.Errorf("insert application session: %w", err)
	}

	return map[string]interface{}{
		"token": token,
		"user": map[string]interface{}{
			"id":            user.ID,
			"name":          user.Name,
			"email":         user.Email,
			"role":          user.Role,
			"outlet_id":     user.OutletID,
			"photo_version": user.PhotoVersion,
		},
	}, nil
}

// POST /api/v1/auth/oauth/link
//
// Endpoint ini berada di balik RequireAuth.
// Pengguna harus membuktikan kepemilikan akun UMKM-OS terlebih dahulu.
func LinkOAuthIdentity(w http.ResponseWriter, r *http.Request) {
	currentUser := middleware.User(r)
	if currentUser == nil {
		Err(w, http.StatusUnauthorized, "Silakan login terlebih dahulu")
		return
	}

	var req OAuthRequest
	if err := Decode(r, &req); err != nil {
		Err(w, http.StatusBadRequest, "Body request tidak valid")
		return
	}

	identity, err := verifyOAuthRequest(r, req)
	if err != nil {
		respondOAuthVerifyError(w, err)
		return
	}

	tx, err := db.Pool.Begin(r.Context())
	if err != nil {
		logger.Error("Gagal memulai transaksi link OAuth: %v", err)
		Err(w, http.StatusInternalServerError, "Gagal memproses penautan akun")
		return
	}
	defer func() {
		_ = tx.Rollback(r.Context())
	}()

	// Pastikan akun internal masih tersedia dan aktif.
	// Nama dan email dibaca dalam transaksi agar tidak menimpa
	// identitas internal yang sudah dimiliki pengguna.
	var isActive bool
	var deletedAt *time.Time
	var currentName string
	var currentEmail string

	err = tx.QueryRow(r.Context(), `
    SELECT is_active, deleted_at, name, email
    FROM users
    WHERE id = $1
    FOR UPDATE
`, currentUser.UserID).Scan(
		&isActive,
		&deletedAt,
		&currentName,
		&currentEmail,
	)

	if errors.Is(err, pgx.ErrNoRows) || deletedAt != nil {
		Err(w, http.StatusUnauthorized, "Akun tidak ditemukan")
		return
	}
	if err != nil {
		logger.Error("Gagal memeriksa akun saat link OAuth: %v", err)
		Err(w, http.StatusInternalServerError, "Gagal memeriksa akun")
		return
	}
	if !isActive {
		Err(w, http.StatusForbidden, "Akun dinonaktifkan")
		return
	}

	// UPSERT hanya boleh memperbarui identitas yang memang sudah
	// dimiliki oleh user yang sedang login.
	//
	// Jika provider+subject dimiliki user lain, WHERE akan
	// menggagalkan update dan RowsAffected menjadi 0.
	//
	// Jika user sudah memiliki provider berbeda, UNIQUE(user_id,
	// provider) akan menghasilkan pelanggaran constraint.
	tag, err := tx.Exec(r.Context(), `
		INSERT INTO user_identities (
			user_id,
			provider,
			subject,
			email,
			email_verified,
			display_name,
			picture_url
		)
		VALUES ($1, $2, $3, $4, $5, $6, $7)
		ON CONFLICT (provider, subject)
		DO UPDATE SET
			email = EXCLUDED.email,
			email_verified = EXCLUDED.email_verified,
			display_name = COALESCE(
				NULLIF(EXCLUDED.display_name, ''),
				user_identities.display_name
			),
			picture_url = COALESCE(
				NULLIF(EXCLUDED.picture_url, ''),
				user_identities.picture_url
			)
		WHERE user_identities.user_id = EXCLUDED.user_id
`,
		currentUser.UserID,
		string(identity.Provider),
		identity.Subject,
		identity.Email,
		identity.EmailVerified,
		identity.DisplayName,
		identity.PictureURL,
	)

	if err != nil {
		var pgErr *pgconn.PgError
		if errors.As(err, &pgErr) && pgErr.Code == "23505" {
			Err(w, http.StatusConflict, "Akun ini sudah memiliki identitas dari provider tersebut")
			return
		}

		logger.Error("Gagal menautkan identitas OAuth: %v", err)
		Err(w, http.StatusInternalServerError, "Gagal menyimpan identitas OAuth")
		return
	}

	if tag.RowsAffected() == 0 {
		Err(w, http.StatusConflict, "Identitas provider sudah terhubung ke akun lain")
		return
	}

	// Isi nama internal hanya jika masih kosong.
	// Nama yang sudah pernah diatur pengguna tidak akan ditimpa.
	candidateName := strings.TrimSpace(identity.DisplayName)

	if strings.TrimSpace(currentName) == "" && candidateName != "" {
		_, err = tx.Exec(r.Context(), `
        UPDATE users
        SET name = $2
        WHERE id = $1
          AND BTRIM(name) = ''
    `, currentUser.UserID, candidateName)

		if err != nil {
			logger.Error("Gagal mengisi nama dari OAuth: %v", err)
			Err(w, http.StatusInternalServerError, "Gagal memperbarui nama akun")
			return
		}
	}

	// Email hanya boleh diisi dari provider yang menyatakan
	// bahwa alamat email tersebut sudah terverifikasi.
	candidateEmail := strings.TrimSpace(identity.Email)

	if strings.TrimSpace(currentEmail) == "" &&
		identity.EmailVerified &&
		candidateEmail != "" {

		// Jangan mengambil email yang sudah dipakai akun lain.
		// Pemeriksaan tidak membatasi akun yang sudah soft-deleted
		// karena emailnya tetap memiliki constraint UNIQUE.
		var emailAlreadyUsed bool

		err = tx.QueryRow(r.Context(), `
        SELECT EXISTS (
            SELECT 1
            FROM users
            WHERE id <> $2
              AND LOWER(BTRIM(email)) = LOWER(BTRIM($1))
        )
    `, candidateEmail, currentUser.UserID).Scan(&emailAlreadyUsed)

		if err != nil {
			logger.Error("Gagal memeriksa email OAuth: %v", err)
			Err(w, http.StatusInternalServerError, "Gagal memeriksa email akun")
			return
		}

		if !emailAlreadyUsed {
			// SAVEPOINT menjaga agar konflik UNIQUE akibat perubahan
			// bersamaan tidak membatalkan proses penautan Google.
			_, err = tx.Exec(r.Context(), `SAVEPOINT oauth_email_fill`)
			if err != nil {
				logger.Error("Gagal membuat savepoint email OAuth: %v", err)
				Err(w, http.StatusInternalServerError, "Gagal memperbarui email akun")
				return
			}

			_, err = tx.Exec(r.Context(), `
            UPDATE users
            SET email = $2
            WHERE id = $1
              AND BTRIM(email) = ''
        `, currentUser.UserID, candidateEmail)

			if err != nil {
				var pgErr *pgconn.PgError

				if errors.As(err, &pgErr) && pgErr.Code == "23505" {
					// Email ternyata sudah terpakai karena ada perubahan
					// bersamaan. Batalkan hanya pengisian email, bukan
					// seluruh proses penautan identitas.
					if _, rollbackErr := tx.Exec(
						r.Context(),
						`ROLLBACK TO SAVEPOINT oauth_email_fill`,
					); rollbackErr != nil {
						logger.Error("Gagal rollback savepoint email OAuth: %v", rollbackErr)
						Err(w, http.StatusInternalServerError, "Gagal menyimpan penautan OAuth")
						return
					}
				} else {
					logger.Error("Gagal mengisi email dari OAuth: %v", err)
					Err(w, http.StatusInternalServerError, "Gagal memperbarui email akun")
					return
				}
			}

			if _, err := tx.Exec(r.Context(), `RELEASE SAVEPOINT oauth_email_fill`); err != nil {
				logger.Error("Gagal melepas savepoint email OAuth: %v", err)
				Err(w, http.StatusInternalServerError, "Gagal menyimpan penautan OAuth")
				return
			}
		}
	}

	if err := tx.Commit(r.Context()); err != nil {
		logger.Error("Gagal commit penautan OAuth: %v", err)
		Err(w, http.StatusInternalServerError, "Gagal menyimpan penautan OAuth")
		return
	}

	LogAudit(
		r,
		currentUser.UserID,
		"OAUTH_LINK",
		"user",
		currentUser.UserID,
		string(identity.Provider),
	)

	logger.Success(
		"Identitas OAuth ditautkan: user #%d provider=%s",
		currentUser.UserID,
		identity.Provider,
	)

	OK(w, map[string]interface{}{
		"linked":   true,
		"provider": identity.Provider,
		"message":  "Identitas OAuth berhasil ditautkan",
	})
}
