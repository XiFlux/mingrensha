package httpapi

import (
	"bytes"
	"context"
	"encoding/json"
	"io"
	"log/slog"
	"net/http"
	"net/http/cookiejar"
	"net/http/httptest"
	"testing"
	"time"

	"mingrensha/backend/internal/auth"
	"mingrensha/backend/internal/config"
	"mingrensha/backend/internal/testutil"
	"mingrensha/backend/seed"
)

func TestAccountWorkflowAndPermissions(t *testing.T) {
	s := testutil.Database(t)
	ctx := context.Background()
	if err := s.ImportCatalog(ctx, seed.Catalog); err != nil {
		t.Fatal(err)
	}
	hash, err := auth.HashPassword("integration-admin-password")
	if err != nil {
		t.Fatal(err)
	}
	admin, err := s.CreateUser(ctx, "root_admin", "管理员", hash, "system_admin")
	if err != nil {
		t.Fatal(err)
	}
	a, err := New(s, config.Config{RegistrationOpen: true, SessionTTL: time.Hour, PublicOrigin: "https://example.test"}, slog.New(slog.NewTextHandler(io.Discard, nil)))
	if err != nil {
		t.Fatal(err)
	}
	srv := httptest.NewServer(a.Handler())
	defer srv.Close()
	newClient := func() *http.Client {
		jar, _ := cookiejar.New(nil)
		return &http.Client{Jar: jar, Timeout: 10 * time.Second}
	}
	playerClient, adminClient := newClient(), newClient()
	request := func(client *http.Client, method, path string, data any, csrf, origin string, want int) map[string]any {
		t.Helper()
		body, _ := json.Marshal(data)
		req, err := http.NewRequest(method, srv.URL+path, bytes.NewReader(body))
		if err != nil {
			t.Fatal(err)
		}
		req.Header.Set("Content-Type", "application/json")
		if csrf != "" {
			req.Header.Set("X-CSRF-Token", csrf)
		}
		if origin != "" {
			req.Header.Set("Origin", origin)
		}
		resp, err := client.Do(req)
		if err != nil {
			t.Fatal(err)
		}
		defer resp.Body.Close()
		raw, err := io.ReadAll(resp.Body)
		if err != nil {
			t.Fatal(err)
		}
		if resp.StatusCode != want {
			t.Fatalf("%s %s got %d want %d: %s", method, path, resp.StatusCode, want, raw)
		}
		if bytes.Contains(raw, []byte("password_hash")) || bytes.Contains(raw, []byte("$argon2id")) {
			t.Fatal("password hash leaked")
		}
		var out map[string]any
		_ = json.Unmarshal(raw, &out)
		return out
	}
	request(playerClient, "GET", "/health/ready", nil, "", "", 200)
	request(playerClient, "GET", "/api/v1/admin/users", nil, "", "", 401)
	registration := map[string]any{"username": "PLAYER_01", "nickname": "玩家一", "password": "integration-player-password"}
	registered := request(playerClient, "POST", "/api/v1/auth/register", registration, "", "", 201)
	playerID := registered["user"].(map[string]any)["id"].(string)
	request(playerClient, "POST", "/api/v1/auth/register", registration, "", "", 409)
	request(playerClient, "POST", "/api/v1/auth/login", map[string]any{"username": "player_01", "password": "incorrect-password"}, "", "", 401)
	logged := request(playerClient, "POST", "/api/v1/auth/login", map[string]any{"username": "player_01", "password": "integration-player-password"}, "", "", 200)
	playerCSRF := logged["csrfToken"].(string)
	request(playerClient, "GET", "/api/v1/me", nil, "", "", 200)
	request(playerClient, "GET", "/api/v1/admin/users", nil, "", "", 403)
	request(playerClient, "POST", "/api/v1/auth/logout", nil, "", "", 403)
	request(playerClient, "POST", "/api/v1/auth/logout", nil, playerCSRF, "https://untrusted.test", 403)
	request(playerClient, "GET", "/api/v1/catalog/current", nil, "", "", 200)
	logged = request(adminClient, "POST", "/api/v1/auth/login", map[string]any{"username": "root_admin", "password": "integration-admin-password"}, "", "", 200)
	adminCSRF := logged["csrfToken"].(string)
	request(adminClient, "GET", "/api/v1/admin/users?limit=1&offset=0", nil, "", "", 200)
	request(adminClient, "GET", "/api/v1/admin/users?limit=0", nil, "", "", 400)
	request(adminClient, "PATCH", "/api/v1/admin/users/"+admin.ID, map[string]any{"role": "player", "reason": "test"}, adminCSRF, "", 409)
	request(adminClient, "PATCH", "/api/v1/admin/users/"+playerID, map[string]any{"status": "banned", "reason": "integration test"}, adminCSRF, "", 200)
	request(playerClient, "GET", "/api/v1/me", nil, "", "", 401)
	request(playerClient, "POST", "/api/v1/auth/login", map[string]any{"username": "player_01", "password": "integration-player-password"}, "", "", 401)
	request(adminClient, "PATCH", "/api/v1/admin/users/"+playerID, map[string]any{"status": "active", "reason": "restore"}, adminCSRF, "", 200)
	logged = request(playerClient, "POST", "/api/v1/auth/login", map[string]any{"username": "player_01", "password": "integration-player-password"}, "", "", 200)
	playerCSRF = logged["csrfToken"].(string)
	request(playerClient, "POST", "/api/v1/auth/password", map[string]any{"currentPassword": "integration-player-password", "newPassword": "integration-new-password"}, playerCSRF, "", 200)
	request(playerClient, "GET", "/api/v1/me", nil, "", "", 401)
	logged = request(playerClient, "POST", "/api/v1/auth/login", map[string]any{"username": "player_01", "password": "integration-new-password"}, "", "", 200)
	playerCSRF = logged["csrfToken"].(string)
	request(playerClient, "POST", "/api/v1/auth/logout", nil, playerCSRF, "", 200)
	request(playerClient, "GET", "/api/v1/me", nil, "", "", 401)
	var audits int
	if err = s.Pool.QueryRow(ctx, "SELECT count(*) FROM admin_audit_logs WHERE action='user.update'").Scan(&audits); err != nil || audits != 2 {
		t.Fatal("invalid audit count", audits, err)
	}
}

func TestRejectAmbiguousJSON(t *testing.T) {
	for _, body := range []string{`{"extra":true}`, `{} {}`, `{"username":`} {
		r := httptest.NewRequest("POST", "/", bytes.NewBufferString(body))
		w := httptest.NewRecorder()
		var v credentials
		if decode(w, r, &v) || w.Code != 400 {
			t.Fatalf("accepted %q", body)
		}
	}
}
