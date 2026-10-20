package config

import "testing"

func TestSecureDefaults(t *testing.T) {
	t.Setenv("DATABASE_URL", "postgres://localhost/test")
	t.Setenv("HTTP_ADDR", "127.0.0.1:8080")
	t.Setenv("PUBLIC_ORIGIN", "http://localhost:8080")
	t.Setenv("COOKIE_SECURE", "false")
	t.Setenv("REGISTRATION_OPEN", "true")
	t.Setenv("ALLOW_INSECURE_HTTP", "")
	if _, err := Load(); err != nil {
		t.Fatal(err)
	}
	t.Setenv("HTTP_ADDR", "0.0.0.0:8080")
	if _, err := Load(); err == nil {
		t.Fatal("accepted insecure public binding")
	}
	t.Setenv("COOKIE_SECURE", "true")
	if _, err := Load(); err == nil {
		t.Fatal("accepted secure cookie over http")
	}
	t.Setenv("PUBLIC_ORIGIN", "https://game.example.test")
	if _, err := Load(); err != nil {
		t.Fatal(err)
	}
	t.Setenv("PUBLIC_ORIGIN", "https://game.example.test/admin")
	if _, err := Load(); err == nil {
		t.Fatal("accepted origin path")
	}
	t.Setenv("DATABASE_URL", "")
	if _, err := Load(); err == nil {
		t.Fatal("accepted missing database")
	}
}
