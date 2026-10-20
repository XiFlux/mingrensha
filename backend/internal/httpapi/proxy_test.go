package httpapi

import (
	"bytes"
	"context"
	"encoding/json"
	"log/slog"
	"net/http"
	"net/http/httptest"
	"net/netip"
	"strconv"
	"strings"
	"testing"
	"time"

	"mingrensha/backend/internal/auth"
	"mingrensha/backend/internal/config"
	"mingrensha/backend/internal/testutil"
	"mingrensha/backend/seed"
)

func TestTrustedProxyClientBoundary(t *testing.T) {
	a := &API{Config: config.Config{TrustedProxies: []netip.Prefix{netip.MustParsePrefix("127.0.0.1/32"), netip.MustParsePrefix("::1/128")}}}
	tests := []struct{ name, peer, xff, proto, wantIP, wantProto string }{
		{"nginx IPv4", "127.0.0.1:5000", "198.51.100.8", "https", "198.51.100.8", "https"},
		{"IPv6 client", "127.0.0.1:5000", "2001:db8::8", "https", "2001:db8::8", "https"},
		{"IPv6 proxy", "[::1]:5000", "198.51.100.8", "https", "198.51.100.8", "https"},
		{"mapped IPv4", "[::ffff:127.0.0.1]:5000", "::ffff:198.51.100.8", "https", "198.51.100.8", "https"},
		{"untrusted peer cannot spoof", "203.0.113.4:5000", "198.51.100.8", "https", "203.0.113.4", "http"},
		{"leftmost spoof ignored", "127.0.0.1:5000", "6.6.6.6, 198.51.100.8", "https", "198.51.100.8", "https"},
		{"trusted chain", "127.0.0.1:5000", "198.51.100.8, ::1", "https", "198.51.100.8", "https"},
		{"missing headers", "127.0.0.1:5000", "", "", "127.0.0.1", "http"},
		{"invalid address", "127.0.0.1:5000", "bad, 198.51.100.8", "https,http", "127.0.0.1", "http"},
		{"excessive header", "127.0.0.1:5000", strings.Repeat("1", 2049), "", "127.0.0.1", "http"},
	}
	for _, tc := range tests {
		t.Run(tc.name, func(t *testing.T) {
			r := httptest.NewRequest("GET", "http://example.test/", nil)
			r.RemoteAddr = tc.peer
			if tc.xff != "" {
				r.Header.Set("X-Forwarded-For", tc.xff)
			}
			r.Header.Set("X-Forwarded-Proto", tc.proto)
			r.Header.Set("X-Request-ID", "nginx-request-123")
			got := a.connectionInfo(r)
			if got.IP != tc.wantIP || got.Protocol != tc.wantProto {
				t.Fatalf("got %#v", got)
			}
			if tc.peer == "203.0.113.4:5000" && got.ID == "nginx-request-123" {
				t.Fatal("untrusted request ID accepted")
			}
		})
	}
	r := httptest.NewRequest("GET", "/", nil)
	r.RemoteAddr = "127.0.0.1:1"
	r.Header.Add("X-Forwarded-For", "1.1.1.1")
	r.Header.Add("X-Forwarded-For", "2.2.2.2")
	if a.connectionInfo(r).IP != "127.0.0.1" {
		t.Fatal("ambiguous duplicate header accepted")
	}
}

func TestProxySessionCookieAndDrainReadiness(t *testing.T) {
	s := testutil.Database(t)
	if err := s.ImportCatalog(context.Background(), seed.Catalog); err != nil {
		t.Fatal(err)
	}
	hash, err := auth.HashPassword("proxy-cookie-test-password")
	if err != nil {
		t.Fatal(err)
	}
	_, err = s.CreateUser(context.Background(), "proxy_user", "代理测试", hash, "player")
	if err != nil {
		t.Fatal(err)
	}
	var logs bytes.Buffer
	a, err := New(s, config.Config{PublicOrigin: "https://example.test", CookieSecure: true, SessionTTL: time.Hour, TrustedProxies: []netip.Prefix{netip.MustParsePrefix("127.0.0.1/32")}}, slog.New(slog.NewJSONHandler(&logs, nil)))
	if err != nil {
		t.Fatal(err)
	}
	handler := a.Handler()
	request := func(method, path, body string, cookie *http.Cookie) *httptest.ResponseRecorder {
		t.Helper()
		r := httptest.NewRequest(method, "http://example.test"+path, strings.NewReader(body))
		r.RemoteAddr = "127.0.0.1:5000"
		r.Header.Set("Content-Type", "application/json")
		r.Header.Set("Origin", "https://example.test")
		r.Header.Set("X-Forwarded-For", "6.6.6.6, 198.51.100.8")
		r.Header.Set("X-Forwarded-Proto", "https")
		if cookie != nil {
			r.AddCookie(cookie)
		}
		w := httptest.NewRecorder()
		handler.ServeHTTP(w, r)
		return w
	}
	w := request("POST", "/api/v1/auth/login", `{"username":"proxy_user","password":"proxy-cookie-test-password"}`, nil)
	if w.Code != 200 {
		t.Fatalf("login: %d %s", w.Code, w.Body.String())
	}
	cookies := w.Result().Cookies()
	if len(cookies) != 1 || !cookies[0].HttpOnly || !cookies[0].Secure || cookies[0].SameSite != http.SameSiteStrictMode || cookies[0].Path != "/" {
		t.Fatal("session cookie attributes are not deployment-safe")
	}
	w = request("GET", "/api/v1/me", "", cookies[0])
	var session struct{ Connection struct{ IP, Protocol string } }
	if w.Code != 200 || json.Unmarshal(w.Body.Bytes(), &session) != nil || session.Connection.IP != "198.51.100.8" || session.Connection.Protocol != "https" {
		t.Fatalf("invalid proxied session: %d %s", w.Code, w.Body.String())
	}
	if request("GET", "/health/ready", "", nil).Code != 200 {
		t.Fatal("initialized database is not ready")
	}
	a.Drain()
	if request("GET", "/health/ready", "", nil).Code != 503 || request("GET", "/health/live", "", nil).Code != 200 {
		t.Fatal("draining readiness/live behavior is incorrect")
	}
	if !strings.Contains(logs.String(), `"msg":"auth_login"`) || !strings.Contains(logs.String(), `"user_id":`) || strings.Contains(logs.String(), "proxy-cookie-test-password") {
		t.Fatal("invalid login audit log")
	}
}
func TestRealIPUsedForLimitsAndSanitizedRequestLogs(t *testing.T) {
	var logs bytes.Buffer
	a := &API{Config: config.Config{TrustedProxies: []netip.Prefix{netip.MustParsePrefix("127.0.0.1/32")}}, Log: slog.New(slog.NewJSONHandler(&logs, nil)), buckets: map[string]bucket{}}
	account := ""
	handler := a.requestLog(http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
		if a.allow(w, r, account) {
			w.WriteHeader(204)
		}
	}))
	call := func(ip, accountID string) int {
		account = accountID
		r := httptest.NewRequest("GET", "http://example.test/health/live?password=DO_NOT_LOG_QUERY", nil)
		r.RemoteAddr = "127.0.0.1:5000"
		r.Header.Set("X-Forwarded-For", ip)
		r.Header.Set("X-Forwarded-Proto", "https")
		r.Header.Set("Cookie", "DO_NOT_LOG_COOKIE")
		w := httptest.NewRecorder()
		handler.ServeHTTP(w, r)
		if w.Header().Get("X-Request-ID") == "" {
			t.Fatal("missing request id")
		}
		return w.Code
	}
	for i := 0; i < 120; i++ {
		if call("198.51.100.8", "account"+strconv.Itoa(i)) != 204 {
			t.Fatal("rate limit too early")
		}
	}
	if call("198.51.100.8", "another") != 429 {
		t.Fatal("peer limit not applied")
	}
	if call("198.51.100.9", "fresh") != 204 {
		t.Fatal("different real client shared proxy limit")
	}
	raw := logs.String()
	for _, secret := range []string{"DO_NOT_LOG_QUERY", "DO_NOT_LOG_COOKIE"} {
		if strings.Contains(raw, secret) {
			t.Fatal("sensitive request data logged")
		}
	}
	if !strings.Contains(raw, `"client_ip":"198.51.100.9"`) || !strings.Contains(raw, `"protocol":"https"`) || !strings.Contains(raw, `"duration_ms"`) {
		t.Fatal("incomplete request logging")
	}
}
