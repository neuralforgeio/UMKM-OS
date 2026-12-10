package oauth

import (
	"context"
	"errors"
	"fmt"
	"strings"
	"sync"

	"github.com/coreos/go-oidc/v3/oidc"
)

type Provider string

const (
	ProviderGoogle Provider = "google"
	ProviderApple  Provider = "apple"
)

var (
	ErrProviderDisabled = errors.New("oauth provider is not configured")
	ErrInvalidProvider  = errors.New("oauth provider is not supported")
	ErrInvalidToken     = errors.New("oauth identity token is invalid")
)

type Identity struct {
	Provider      Provider
	Subject       string
	Email         string
	EmailVerified bool
	DisplayName   string
	PictureURL    string
}

type providerConfig struct {
	issuer   string
	audience string
}

type Verifier struct {
	mu sync.Mutex

	configs   map[Provider]providerConfig
	verifiers map[Provider]*oidc.IDTokenVerifier
}

func NewVerifier(googleAudience, appleAudience string) *Verifier {
	configs := make(map[Provider]providerConfig)

	if audience := strings.TrimSpace(googleAudience); audience != "" {
		configs[ProviderGoogle] = providerConfig{
			issuer:   "https://accounts.google.com",
			audience: audience,
		}
	}

	if audience := strings.TrimSpace(appleAudience); audience != "" {
		configs[ProviderApple] = providerConfig{
			issuer:   "https://appleid.apple.com",
			audience: audience,
		}
	}

	return &Verifier{
		configs:   configs,
		verifiers: make(map[Provider]*oidc.IDTokenVerifier),
	}
}

func (v *Verifier) Verify(
	ctx context.Context,
	provider Provider,
	rawToken string,
) (Identity, error) {
	rawToken = strings.TrimSpace(rawToken)
	if rawToken == "" {
		return Identity{}, ErrInvalidToken
	}

	cfg, exists := v.configs[provider]
	if !exists {
		if provider != ProviderGoogle && provider != ProviderApple {
			return Identity{}, ErrInvalidProvider
		}

		return Identity{}, ErrProviderDisabled
	}

	idTokenVerifier, err := v.getVerifier(ctx, provider, cfg)
	if err != nil {
		return Identity{}, fmt.Errorf(
			"initialize OIDC verifier: %w",
			err,
		)
	}

	idToken, err := idTokenVerifier.Verify(ctx, rawToken)
	if err != nil {
		return Identity{}, fmt.Errorf("%w: %v", ErrInvalidToken, err)
	}

	if strings.TrimSpace(idToken.Subject) == "" {
		return Identity{}, ErrInvalidToken
	}

	var claims struct {
		Email         string `json:"email"`
		EmailVerified any    `json:"email_verified"`
		Name          string `json:"name"`
		Picture       string `json:"picture"`
	}

	if err := idToken.Claims(&claims); err != nil {
		return Identity{}, fmt.Errorf(
			"%w: cannot decode claims",
			ErrInvalidToken,
		)
	}

	name := strings.TrimSpace(claims.Name)
	if len([]rune(name)) > 200 {
		name = string([]rune(name)[:200])
	}

	// Foto profil hanya menerima URL HTTPS dan dibatasi panjangnya.
	// URL berasal dari klaim ID token yang tanda tangannya sudah diverifikasi.
	picture := strings.TrimSpace(claims.Picture)
	if !strings.HasPrefix(strings.ToLower(picture), "https://") ||
		len(picture) > 2048 {
		picture = ""
	}

	return Identity{
		Provider:      provider,
		Subject:       idToken.Subject,
		Email:         strings.ToLower(strings.TrimSpace(claims.Email)),
		EmailVerified: isEmailVerified(claims.EmailVerified),
		DisplayName:   name,
		PictureURL:    picture,
	}, nil
}

func (v *Verifier) getVerifier(
	ctx context.Context,
	provider Provider,
	cfg providerConfig,
) (*oidc.IDTokenVerifier, error) {
	v.mu.Lock()
	defer v.mu.Unlock()

	if verifier, exists := v.verifiers[provider]; exists {
		return verifier, nil
	}

	oidcProvider, err := oidc.NewProvider(ctx, cfg.issuer)
	if err != nil {
		return nil, fmt.Errorf("OIDC discovery failed: %w", err)
	}

	verifier := oidcProvider.Verifier(&oidc.Config{
		ClientID: cfg.audience,
	})

	v.verifiers[provider] = verifier
	return verifier, nil
}

func isEmailVerified(value any) bool {
	switch v := value.(type) {
	case bool:
		return v
	case string:
		return strings.EqualFold(strings.TrimSpace(v), "true")
	default:
		return false
	}
}
