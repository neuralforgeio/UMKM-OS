package auth

import "golang.org/x/crypto/bcrypt"

// HashPassword menghasilkan hash bcrypt dari password plain.
func HashPassword(plain string) (string, error) {
	// v2.7.0 audit: cost 12 (~250ms) — tahan offline cracking,
	// masih cepat untuk login kasir.
	b, err := bcrypt.GenerateFromPassword([]byte(plain), 12)
	return string(b), err
}

// CheckPassword membandingkan password plain dengan hash di database.
func CheckPassword(hash, plain string) bool {
	return bcrypt.CompareHashAndPassword([]byte(hash), []byte(plain)) == nil
}
