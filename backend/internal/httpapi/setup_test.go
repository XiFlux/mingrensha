package httpapi

import (
	"bytes"
	"encoding/json"
	"io"
	"log/slog"
	"net/http"
	"net/http/cookiejar"
	"net/http/httptest"
	"strings"
	"testing"
	"time"

	"mingrensha/backend/internal/config"
	"mingrensha/backend/internal/testutil"
)

func TestInitialSetupSealsAdministratorAndPasswordChangeRevokesDevices(t *testing.T) {
	s := testutil.Database(t)
	var logs bytes.Buffer
	key := "test-only-initialization-key-with-at-least-32-bytes"
	a, e := New(s, config.Config{PublicOrigin: "https://example.test", RegistrationOpen: true, SessionTTL: time.Hour, InitialSetupToken: key, AppRoot: t.TempDir()}, slog.New(slog.NewJSONHandler(&logs, nil)))
	if e != nil {
		t.Fatal(e)
	}
	srv := httptest.NewServer(a.Handler())
	defer srv.Close()
	client := func() *http.Client { jar, _ := cookiejar.New(nil); return &http.Client{Jar: jar} }
	anonymous, first, second, player := client(), client(), client(), client()
	call := func(c *http.Client, method, path string, body any, csrf, origin string, want int) map[string]any {
		t.Helper()
		raw, _ := json.Marshal(body)
		req, _ := http.NewRequest(method, srv.URL+path, bytes.NewReader(raw))
		req.Header.Set("Content-Type", "application/json")
		req.Header.Set("X-CSRF-Token", csrf)
		req.Header.Set("Origin", origin)
		res, err := c.Do(req)
		if err != nil {
			t.Fatal(err)
		}
		defer res.Body.Close()
		data, _ := io.ReadAll(res.Body)
		if res.StatusCode != want {
			t.Fatalf("%s %s got %d want %d: %s", method, path, res.StatusCode, want, data)
		}
		if bytes.Contains(data, []byte(key)) || bytes.Contains(data, []byte("$argon2id")) {
			t.Fatal("credential leaked in API response")
		}
		var value map[string]any
		_ = json.Unmarshal(data, &value)
		return value
	}
	if call(anonymous, "GET", "/api/v1/setup", nil, "", "", 200)["required"] != true {
		t.Fatal("fresh database did not require setup")
	}
	call(anonymous, "POST", "/api/v1/auth/register", map[string]string{"username": "early_player", "nickname": "玩家", "password": "player-password-before-setup"}, "", "", 503)
	input := map[string]string{"username": "installation_owner", "nickname": "唯一管理员", "password": "initial-owner-password", "setupToken": key}
	input["setupToken"] = "wrong-token"
	call(anonymous, "POST", "/api/v1/setup", input, "", "", 403)
	input["setupToken"] = key
	call(anonymous, "POST", "/api/v1/setup", input, "", "https://other.test", 403)
	input["role"] = "system_admin"
	call(anonymous, "POST", "/api/v1/setup", input, "", "", 400)
	delete(input, "role")
	created := call(anonymous, "POST", "/api/v1/setup", input, "", "https://example.test", 201)
	ownerID := created["user"].(map[string]any)["id"].(string)
	if call(anonymous, "GET", "/api/v1/setup", nil, "", "", 200)["required"] != false {
		t.Fatal("setup remained open")
	}
	call(anonymous, "POST", "/api/v1/setup", input, "", "", 409)
	login := func(c *http.Client, password string, want int) string {
		out := call(c, "POST", "/api/v1/auth/login", map[string]string{"username": "installation_owner", "password": password}, "", "", want)
		if want != 200 {
			return ""
		}
		return out["csrfToken"].(string)
	}
	csrf := login(first, "initial-owner-password", 200)
	_ = login(second, "initial-owner-password", 200)
	for _, patch := range []map[string]string{{"role": "player", "reason": "test"}, {"status": "banned", "reason": "test"}} {
		call(first, "PATCH", "/api/v1/admin/users/"+ownerID, patch, csrf, "", 409)
	}
	call(first, "DELETE", "/api/v1/admin/users/"+ownerID, map[string]string{}, csrf, "", 404)
	call(player, "POST", "/api/v1/auth/register", map[string]string{"username": "ordinary_player", "nickname": "玩家", "password": "ordinary-player-password"}, "", "", 201)
	call(player, "POST", "/api/v1/auth/login", map[string]string{"username": "ordinary_player", "password": "ordinary-player-password"}, "", "", 200)
	call(player, "GET", "/api/v1/admin/users", nil, "", "", 403)
	call(player, "GET", "/api/v1/admin/catalog/draft", nil, "", "", 403)
	change := map[string]string{"currentPassword": "incorrect-password", "newPassword": "new-owner-password"}
	call(first, "POST", "/api/v1/auth/password", change, "", "", 403)
	call(first, "POST", "/api/v1/auth/password", change, csrf, "", 400)
	change["currentPassword"] = "initial-owner-password"
	call(first, "POST", "/api/v1/auth/password", change, csrf, "", 200)
	call(first, "GET", "/api/v1/me", nil, "", "", 401)
	call(second, "GET", "/api/v1/me", nil, "", "", 401)
	login(first, "initial-owner-password", 401)
	login(first, "new-owner-password", 200)
	for _, secret := range []string{key, "initial-owner-password", "new-owner-password"} {
		if strings.Contains(logs.String(), secret) {
			t.Fatal("credential entered logs")
		}
	}
}

func TestSetupDoesNotDependOnPublicRegistration(t *testing.T) {
	s := testutil.Database(t)
	a, err := New(s, config.Config{PublicOrigin: "https://example.test", InitialSetupToken: "closed-registration-setup-test-token", RegistrationOpen: false}, slog.New(slog.NewTextHandler(io.Discard, nil)))
	if err != nil {
		t.Fatal(err)
	}
	body := `{"username":"closed_owner","nickname":"管理员","password":"closed-registration-owner-password","setupToken":"closed-registration-setup-test-token"}`
	r := httptest.NewRequest("POST", "/api/v1/setup", strings.NewReader(body))
	r.Header.Set("Content-Type", "application/json")
	w := httptest.NewRecorder()
	a.Handler().ServeHTTP(w, r)
	if w.Code != 201 {
		t.Fatalf("setup was disabled with player registration: %d %s", w.Code, w.Body.String())
	}
	r = httptest.NewRequest("POST", "/api/v1/auth/register", strings.NewReader(`{}`))
	r.Header.Set("Content-Type", "application/json")
	w = httptest.NewRecorder()
	a.Handler().ServeHTTP(w, r)
	if w.Code != 403 {
		t.Fatal("closed player registration was reopened")
	}
}
