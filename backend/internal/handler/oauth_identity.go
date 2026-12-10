package handler

import (
	"errors"
	"net/http"
	"strings"
	"time"

	"github.com/jackc/pgx/v5"

	"github.com/neuralforgeio/internal/db"
	"github.com/neuralforgeio/internal/logger"
	"github.com/neuralforgeio/internal/middleware"
)

type OAuthLinkedIdentity struct {
	Provider      string    `json:"provider"`
	DisplayName   string    `json:"display_name"`
	Email         string    `json:"email"`
	PictureURL    string    `json:"picture_url"`
	EmailVerified bool      `json:"email_verified"`
	CreatedAt     time.Time `json:"created_at"`
}

type OAuthUnlinkRequest struct {
	Provider string `json:"provider"`
}

// ListOAuthIdentities mengembalikan identitas provider milik akun
// yang sedang terautentikasi. Pencarian tidak menggunakan email.
func ListOAuthIdentities(w http.ResponseWriter, r *http.Request) {
	currentUser := middleware.User(r)
	if currentUser == nil {
		Err(w, http.StatusUnauthorized, "Silakan login terlebih dahulu")
		return
	}

	rows, err := db.Pool.Query(r.Context(), `
		SELECT
			provider,
			COALESCE(display_name, ''),
			COALESCE(email, ''),
			COALESCE(picture_url, ''),
			email_verified,
			created_at
		FROM user_identities
		WHERE user_id = $1
		ORDER BY provider ASC
	`, currentUser.UserID)

	if err != nil {
		logger.Error(
			"Gagal membaca identitas OAuth user #%d: %v",
			currentUser.UserID,
			err,
		)
		Err(w, http.StatusInternalServerError, "Gagal membaca akun terhubung")
		return
	}
	defer rows.Close()

	identities := make([]OAuthLinkedIdentity, 0, 2)

	for rows.Next() {
		var identity OAuthLinkedIdentity

		if err := rows.Scan(
			&identity.Provider,
			&identity.DisplayName,
			&identity.Email,
			&identity.PictureURL,
			&identity.EmailVerified,
			&identity.CreatedAt,
		); err != nil {
			logger.Error(
				"Gagal membaca baris identitas OAuth user #%d: %v",
				currentUser.UserID,
				err,
			)
			Err(w, http.StatusInternalServerError, "Gagal membaca akun terhubung")
			return
		}

		identities = append(identities, identity)
	}

	if err := rows.Err(); err != nil {
		logger.Error(
			"Iterasi identitas OAuth user #%d gagal: %v",
			currentUser.UserID,
			err,
		)
		Err(w, http.StatusInternalServerError, "Gagal membaca akun terhubung")
		return
	}

	OK(w, map[string]interface{}{
		"identities": identities,
	})
}

// UnlinkOAuthIdentity menghapus relasi provider hanya dari akun
// yang sedang login. Password dan data akun UMKM-OS tidak dihapus.
func UnlinkOAuthIdentity(w http.ResponseWriter, r *http.Request) {
	currentUser := middleware.User(r)
	if currentUser == nil {
		Err(w, http.StatusUnauthorized, "Silakan login terlebih dahulu")
		return
	}

	var req OAuthUnlinkRequest
	if err := Decode(r, &req); err != nil {
		Err(w, http.StatusBadRequest, "Body request tidak valid")
		return
	}

	provider := strings.ToLower(strings.TrimSpace(req.Provider))
	if provider != "google" && provider != "apple" {
		Err(w, http.StatusBadRequest, "Provider OAuth tidak didukung")
		return
	}

	tx, err := db.Pool.Begin(r.Context())
	if err != nil {
		logger.Error(
			"Gagal memulai transaksi unlink OAuth user #%d: %v",
			currentUser.UserID,
			err,
		)
		Err(w, http.StatusInternalServerError, "Gagal memproses pemutusan akun")
		return
	}
	defer func() {
		_ = tx.Rollback(r.Context())
	}()

	var isActive bool
	var deletedAt *time.Time

	err = tx.QueryRow(r.Context(), `
		SELECT is_active, deleted_at
		FROM users
		WHERE id = $1
		FOR UPDATE
	`, currentUser.UserID).Scan(&isActive, &deletedAt)

	if errors.Is(err, pgx.ErrNoRows) || deletedAt != nil {
		Err(w, http.StatusUnauthorized, "Akun tidak ditemukan")
		return
	}

	if err != nil {
		logger.Error(
			"Gagal memeriksa akun saat unlink OAuth user #%d: %v",
			currentUser.UserID,
			err,
		)
		Err(w, http.StatusInternalServerError, "Gagal memeriksa akun")
		return
	}

	if !isActive {
		Err(w, http.StatusForbidden, "Akun dinonaktifkan")
		return
	}

	tag, err := tx.Exec(r.Context(), `
		DELETE FROM user_identities
		WHERE user_id = $1
		  AND provider = $2
	`, currentUser.UserID, provider)

	if err != nil {
		logger.Error(
			"Gagal memutus identitas OAuth user #%d provider=%s: %v",
			currentUser.UserID,
			provider,
			err,
		)
		Err(w, http.StatusInternalServerError, "Gagal memutus akun Google")
		return
	}

	if tag.RowsAffected() == 0 {
		Err(
			w,
			http.StatusNotFound,
			"Identitas provider tersebut tidak ditemukan pada akun ini",
		)
		return
	}

	if err := tx.Commit(r.Context()); err != nil {
		logger.Error(
			"Gagal commit unlink OAuth user #%d provider=%s: %v",
			currentUser.UserID,
			provider,
			err,
		)
		Err(
			w,
			http.StatusInternalServerError,
			"Gagal menyimpan perubahan akun terhubung",
		)
		return
	}

	LogAudit(
		r,
		currentUser.UserID,
		"OAUTH_UNLINK",
		"user",
		currentUser.UserID,
		provider,
	)

	logger.Success(
		"Identitas OAuth diputus: user #%d provider=%s",
		currentUser.UserID,
		provider,
	)

	OK(w, map[string]interface{}{
		"unlinked": true,
		"provider": provider,
		"message":  "Identitas provider berhasil diputus dari akun ini",
	})
}
