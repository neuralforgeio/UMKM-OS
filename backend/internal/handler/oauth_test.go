package handler

import (
	"errors"
	"net/http/httptest"
	"strings"
	"testing"

	"github.com/neuralforgeio/internal/oauth"
)

func TestVerifyOAuthRequestRejectsUnsupportedProvider(t *testing.T) {
	req := httptest.NewRequest("POST", "/", nil)

	_, err := verifyOAuthRequest(req, OAuthRequest{
		Provider: "facebook",
		IDToken:  "token",
	})

	if !errors.Is(err, oauth.ErrInvalidProvider) {
		t.Fatalf("expected ErrInvalidProvider, got %v", err)
	}
}

func TestVerifyOAuthRequestRejectsEmptyToken(t *testing.T) {
	req := httptest.NewRequest("POST", "/", nil)

	_, err := verifyOAuthRequest(req, OAuthRequest{
		Provider: "google",
		IDToken:  "",
	})

	if !errors.Is(err, oauth.ErrInvalidToken) {
		t.Fatalf("expected ErrInvalidToken, got %v", err)
	}
}

func TestVerifyOAuthRequestRejectsOversizedToken(t *testing.T) {
	req := httptest.NewRequest("POST", "/", nil)

	_, err := verifyOAuthRequest(req, OAuthRequest{
		Provider: "google",
		IDToken:  strings.Repeat("x", maxOAuthTokenLength+1),
	})

	if !errors.Is(err, oauth.ErrInvalidToken) {
		t.Fatalf("expected ErrInvalidToken, got %v", err)
	}
}
