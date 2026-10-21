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
	"strings"
	"testing"
	"time"

	"mingrensha/backend/internal/auth"
	"mingrensha/backend/internal/config"
	"mingrensha/backend/internal/store"
	"mingrensha/backend/internal/testutil"
)

func TestSocialAPIPrivacyPermissionsAndPersistence(t *testing.T) {
	s := testutil.Database(t)
	ctx := context.Background()
	hash, err := auth.HashPassword("social-test-only-password")
	if err != nil {
		t.Fatal(err)
	}
	users := []store.User{}
	for _, name := range []string{"private_login_a", "private_login_b", "private_login_c"} {
		u, e := s.CreateUser(ctx, name, "同名牌友", hash, "player")
		if e != nil {
			t.Fatal(e)
		}
		users = append(users, u)
	}
	a, err := New(s, config.Config{PublicOrigin: "https://example.test", SessionTTL: time.Hour}, slog.New(slog.NewJSONHandler(io.Discard, nil)))
	if err != nil {
		t.Fatal(err)
	}
	srv := httptest.NewServer(a.Handler())
	defer srv.Close()
	client := func() *http.Client { jar, _ := cookiejar.New(nil); return &http.Client{Jar: jar} }
	anonymous, one, two, three := client(), client(), client(), client()
	call := func(c *http.Client, method, path string, body any, csrf, origin string, want int) map[string]any {
		t.Helper()
		raw, _ := json.Marshal(body)
		req, _ := http.NewRequest(method, srv.URL+path, bytes.NewReader(raw))
		req.Header.Set("Content-Type", "application/json")
		req.Header.Set("X-CSRF-Token", csrf)
		req.Header.Set("Origin", origin)
		res, e := c.Do(req)
		if e != nil {
			t.Fatal(e)
		}
		defer res.Body.Close()
		data, _ := io.ReadAll(res.Body)
		if res.StatusCode != want {
			t.Fatalf("%s %s: %d want %d: %s", method, path, res.StatusCode, want, data)
		}
		if strings.HasPrefix(path, "/api/v1/players") || strings.HasPrefix(path, "/api/v1/friends") {
			for _, secret := range []string{"private_login_", users[0].ID, users[1].ID, "password", "system_admin", "connection", "csrfToken"} {
				if bytes.Contains(data, []byte(secret)) {
					t.Fatal("private account field leaked", secret)
				}
			}
		}
		var out map[string]any
		_ = json.Unmarshal(data, &out)
		return out
	}
	call(anonymous, "GET", "/api/v1/players/"+users[0].UID, nil, "", "", 200)
	call(anonymous, "GET", "/api/v1/players?kind=nickname&q=x", nil, "", "", 401)
	call(anonymous, "GET", "/api/v1/friends", nil, "", "", 401)
	call(anonymous, "GET", "/api/v1/players/123", nil, "", "", 400)
	login := func(c *http.Client, u store.User) string {
		return call(c, "POST", "/api/v1/auth/login", map[string]string{"username": u.Username, "password": "social-test-only-password"}, "", "", 200)["csrfToken"].(string)
	}
	csrf1, csrf2, csrf3 := login(one, users[0]), login(two, users[1]), login(three, users[2])
	found := call(one, "GET", "/api/v1/players?kind=nickname&q=%E5%90%8C%E5%90%8D%E7%89%8C%E5%8F%8B", nil, "", "", 200)
	if found["total"] != float64(3) {
		t.Fatal("duplicate nickname hidden")
	}
	call(one, "GET", "/api/v1/players?kind=uid&q=12345678&limit=0", nil, "", "", 400)
	path := "/api/v1/friends/" + users[1].UID
	request := map[string]string{"action": "request"}
	call(one, "POST", path, request, "", "", 403)
	call(one, "POST", path, request, csrf1, "https://untrusted.test", 403)
	call(one, "POST", "/api/v1/friends/"+users[0].UID, request, csrf1, "", 400)
	call(one, "POST", path, request, csrf1, "", 200)
	call(one, "POST", path, request, csrf1, "", 200)
	call(one, "POST", path, map[string]string{"action": "accept"}, csrf1, "", 409)
	call(three, "POST", path, map[string]string{"action": "accept"}, csrf3, "", 409)
	call(two, "POST", "/api/v1/friends/"+users[0].UID, map[string]string{"action": "accept"}, csrf2, "", 200)
	// Recreate the API handler to prove all relationships come from PostgreSQL.
	again, e := New(s, a.Config, a.Log)
	if e != nil {
		t.Fatal(e)
	}
	restarted := httptest.NewServer(again.Handler())
	defer restarted.Close()
	original := srv.URL
	srv.URL = restarted.URL
	for _, c := range []*http.Client{one, two} {
		out := call(c, "GET", "/api/v1/friends?kind=accepted", nil, "", "", 200)
		if out["total"] != float64(1) {
			t.Fatal("friendship lost after handler restart")
		}
	}
	srv.URL = original
	call(one, "POST", path, map[string]string{"action": "remove"}, csrf1, "", 200)
	for i := 0; i < 61; i++ {
		status := 200
		if i >= 60 {
			status = 429
		}
		call(three, "GET", "/api/v1/players?kind=uid&q="+users[0].UID, nil, "", "", status)
	}
}
