package config

import "testing"

func TestSecureDefaults(t *testing.T) {
	t.Setenv("DATABASE_URL", "postgres://localhost/test")
	t.Setenv("HTTP_ADDR", "127.0.0.1:8080")
	t.Setenv("PUBLIC_ORIGIN", "http://localhost:8080")
	t.Setenv("COOKIE_SECURE", "false")
	t.Setenv("REGISTRATION_OPEN", "true")
	t.Setenv("ALLOW_INSECURE_HTTP", "")
	t.Setenv("PORT", "")
	t.Setenv("APP_ROOT", t.TempDir())
	t.Setenv("UPLOAD_DIR", "data/uploads")
	t.Setenv("TRUSTED_PROXIES", "127.0.0.1/32")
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
	if _, err := Load(); err == nil {
		t.Fatal("secure cookies must not permit public binding")
	}
	t.Setenv("HTTP_ADDR", "127.0.0.1:8080")
	if _, err := Load(); err != nil {
		t.Fatal(err)
	}
	t.Setenv("INITIAL_SETUP_TOKEN", "too-short")
	if _, err := Load(); err == nil {
		t.Fatal("weak initialization credential accepted")
	}
	t.Setenv("INITIAL_SETUP_TOKEN", "")
	t.Setenv("PUBLIC_ORIGIN", "https://game.example.test/admin")
	if _, err := Load(); err == nil {
		t.Fatal("accepted origin path")
	}
	t.Setenv("DATABASE_URL", "")
	if _, err := Load(); err == nil {
		t.Fatal("accepted missing database")
	}
}

func TestRequiredConfigurationAndPort(t *testing.T) {
	t.Setenv("DATABASE_URL", "postgres://localhost/test")
	t.Setenv("HTTP_ADDR", "")
	t.Setenv("PORT", "8090")
	t.Setenv("PUBLIC_ORIGIN", "https://example.test")
	t.Setenv("COOKIE_SECURE", "true")
	t.Setenv("REGISTRATION_OPEN", "false")
	t.Setenv("APP_ROOT", t.TempDir())
	t.Setenv("UPLOAD_DIR", "data/uploads")
	t.Setenv("TRUSTED_PROXIES", "127.0.0.1/32")
	c, err := Load()
	if err != nil || c.Addr != "127.0.0.1:8090" {
		t.Fatal(c.Addr, err)
	}
	t.Setenv("HTTP_ADDR", "127.0.0.1:8080")
	if _, err = Load(); err == nil {
		t.Fatal("conflicting port accepted")
	}
	t.Setenv("HTTP_ADDR", "")
	t.Setenv("UPLOAD_DIR", "../outside")
	if _, err = Load(); err == nil {
		t.Fatal("upload path outside application accepted")
	}
	t.Setenv("UPLOAD_DIR", "data/uploads")
	t.Setenv("PUBLIC_ORIGIN", "")
	if _, err = Load(); err == nil {
		t.Fatal("missing origin accepted")
	}
	if _, err = LoadFor("migrate"); err != nil {
		t.Fatal("migration should only require database configuration", err)
	}
	t.Setenv("TRUSTED_PROXIES", "0.0.0.0/0")
	if _, err = LoadFor("migrate"); err == nil {
		t.Fatal("all internet trusted")
	}
}

func TestPackageAndStaticPathsStayWithinApplication(t *testing.T) {
	t.Setenv("DATABASE_URL", "postgres://localhost/test")
	t.Setenv("APP_ROOT", t.TempDir())
	t.Setenv("UPLOAD_DIR", "data/uploads")
	t.Setenv("HTTP_ADDR", "127.0.0.1:8080")
	t.Setenv("PORT", "")
	t.Setenv("TRUSTED_PROXIES", "127.0.0.1/32")
	for _, key := range []string{"STATIC_DIR", "CHARACTER_PACKAGE_DIR"} {
		t.Setenv(key, "../outside")
		if _, err := LoadFor("migrate"); err == nil {
			t.Fatalf("accepted escaping %s", key)
		}
		t.Setenv(key, ".")
		if _, err := LoadFor("migrate"); err == nil {
			t.Fatalf("accepted application root as %s", key)
		}
		t.Setenv(key, "")
	}
	c, err := LoadFor("migrate")
	if err != nil || c.StaticDir == "" || c.CharacterPackageDir == "" {
		t.Fatalf("missing package paths: %v", err)
	}
	for _, p := range []string{"current/web/private-packages", "data/uploads/private-packages", "data", "current"} {
		t.Setenv("CHARACTER_PACKAGE_DIR", p)
		if _, err := LoadFor("migrate"); err == nil {
			t.Fatalf("accepted private package/public overlap: %s", p)
		}
	}
}
