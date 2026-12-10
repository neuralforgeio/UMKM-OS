package oauth

import (
	"context"
	"errors"
	"testing"
)

func TestNewVerifierConfiguresOnlyProvidedProviders(t *testing.T) {
	verifier := NewVerifier("google-client-id", "")

	if _, ok := verifier.configs[ProviderGoogle]; !ok {
		t.Fatal("Google should be configured")
	}

	if _, ok := verifier.configs[ProviderApple]; ok {
		t.Fatal("Apple should not be configured without an audience")
	}
}

func TestVerifyRejectsEmptyToken(t *testing.T) {
	verifier := NewVerifier("google-client-id", "apple-client-id")

	_, err := verifier.Verify(context.Background(), ProviderGoogle, "")

	if !errors.Is(err, ErrInvalidToken) {
		t.Fatalf("expected ErrInvalidToken, got %v", err)
	}
}

func TestVerifyRejectsUnsupportedProvider(t *testing.T) {
	verifier := NewVerifier("google-client-id", "apple-client-id")

	_, err := verifier.Verify(context.Background(), Provider("facebook"), "some-token")

	if !errors.Is(err, ErrInvalidProvider) {
		t.Fatalf("expected ErrInvalidProvider, got %v", err)
	}
}

func TestVerifyRejectsDisabledProvider(t *testing.T) {
	verifier := NewVerifier("google-client-id", "")

	_, err := verifier.Verify(context.Background(), ProviderApple, "some-token")

	if !errors.Is(err, ErrProviderDisabled) {
		t.Fatalf("expected ErrProviderDisabled, got %v", err)
	}
}

func TestIsEmailVerified(t *testing.T) {
	tests := []struct {
		name  string
		value interface{}
		want  bool
	}{
		{name: "boolean true", value: true, want: true},
		{name: "boolean false", value: false, want: false},
		{name: "string true", value: "true", want: true},
		{name: "string with spaces", value: " true ", want: true},
		{name: "string false", value: "false", want: false},
		{name: "unexpected type", value: 1, want: false},
		{name: "missing claim", value: nil, want: false},
	}

	for _, test := range tests {
		t.Run(test.name, func(t *testing.T) {
			got := isEmailVerified(test.value)
			if got != test.want {
				t.Fatalf("isEmailVerified(%v) = %v, want %v", test.value, got, test.want)
			}
		})
	}
}
