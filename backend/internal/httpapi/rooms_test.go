package httpapi

import (
	"bufio"
	"context"
	"encoding/json"
	"fmt"
	"io"
	"log/slog"
	"net/http"
	"net/http/httptest"
	"strings"
	"testing"
	"time"

	"mingrensha/backend/internal/auth"
	"mingrensha/backend/internal/config"
	"mingrensha/backend/internal/game"
	"mingrensha/backend/internal/testutil"
	"mingrensha/backend/seed"
)

func TestRoomHTTPAuthorizationStreamingAndRevocation(t *testing.T) {
	db := testutil.Database(t)
	ctx := context.Background()
	if e := db.ImportCatalog(ctx, seed.Catalog); e != nil {
		t.Fatal(e)
	}
	u, e := db.CreateUser(ctx, "stream_player", "牌友", "unused-hash", "player")
	if e != nil {
		t.Fatal(e)
	}
	// A random cookie-shaped value is kept only in this test's memory, never URL/storage.
	token := "abcdefghijklmnopqrstuvwxyzABCDEFGHIJKLMNOPQ"
	if e = db.NewSession(ctx, u.ID, u.PasswordHash, auth.TokenHash(token), time.Now().Add(time.Hour)); e != nil {
		t.Fatal(e)
	}
	a, e := New(db, config.Config{PublicOrigin: "https://example.test", SessionTTL: time.Hour}, slog.New(slog.NewJSONHandler(io.Discard, nil)))
	if e != nil {
		t.Fatal(e)
	}
	server := httptest.NewServer(a.Handler())
	defer server.Close()
	defer a.Drain()
	v, e := a.Rooms.Create(ctx, u, game.RandomID())
	if e != nil {
		t.Fatal(e)
	}
	path := "/api/v1/rooms/" + v.Code
	for i := 1; i < 5; i++ {
		other, err := db.CreateUser(ctx, fmt.Sprintf("stream_other_%d", i), "牌友", "unused", "player")
		if err != nil {
			t.Fatal(err)
		}
		ack, err := a.Rooms.Execute(ctx, other, v.Code, game.Command{ID: game.RandomID(), Kind: "join", Version: v.Version, MatchID: v.MatchID})
		if err != nil {
			t.Fatal(err)
		}
		v = ack.View
	}
	call := func(method, path, body, origin, csrf string, cookie bool) *http.Response {
		t.Helper()
		req, _ := http.NewRequest(method, server.URL+path, strings.NewReader(body))
		req.Header.Set("Content-Type", "application/json")
		req.Header.Set("Origin", origin)
		req.Header.Set("X-CSRF-Token", csrf)
		if cookie {
			req.AddCookie(&http.Cookie{Name: cookieName, Value: token})
		}
		res, e := http.DefaultClient.Do(req)
		if e != nil {
			t.Fatal(e)
		}
		return res
	}
	for _, item := range []struct {
		method, path, body, origin, csrf string
		cookie                           bool
		status                           int
	}{
		{"GET", "/api/v1/rooms", "", "", "", false, 401},
		{"GET", path, "", "", "", false, 401},
		{"GET", path + "/events", "", "https://attacker.test", "", true, 403},
		{"POST", path + "/commands", `{}`, "", "", true, 403},
		{"POST", path + "/commands", `{}`, "https://attacker.test", auth.CSRF(token), true, 403},
		{"POST", path + "/commands", `{"commandId":"bad"}`, "", auth.CSRF(token), true, 400},
	} {
		res := call(item.method, item.path, item.body, item.origin, item.csrf, item.cookie)
		if res.StatusCode != item.status {
			t.Fatalf("status %d want %d", res.StatusCode, item.status)
		}
		res.Body.Close()
	}
	stream := call("GET", path+"/events", "", "https://example.test", "", true)
	defer stream.Body.Close()
	if stream.StatusCode != 200 || stream.Header.Get("Content-Type") != "text/event-stream" || stream.Header.Get("X-Accel-Buffering") != "no" {
		t.Fatal("stream headers incorrect")
	}
	reader := bufio.NewReader(stream.Body)
	found := false
	for !found {
		line, e := reader.ReadString('\n')
		if e != nil {
			t.Fatal(e)
		}
		if strings.HasPrefix(line, "data: ") {
			var view game.View
			if e = json.Unmarshal([]byte(strings.TrimPrefix(line, "data: ")), &view); e != nil || view.Self != 0 {
				t.Fatal("personal stream malformed", e)
			}
			found = true
		}
	}
	// SSE bypasses the normal 15-second request deadline and stays authenticated.
	time.Sleep(16 * time.Second)
	latest, e := a.Rooms.Room(ctx, v.Code, u.ID)
	if e != nil {
		t.Fatal(e)
	}
	command, _ := json.Marshal(game.Command{ID: game.RandomID(), Version: latest.Version, MatchID: latest.MatchID, Kind: "choose", CharID: latest.Characters[0].ID})
	update := call("POST", path+"/commands", string(command), "", auth.CSRF(token), true)
	if update.StatusCode != 200 {
		t.Fatal("post-heartbeat command failed")
	}
	update.Body.Close()
	updateReceived := make(chan error, 1)
	go func() {
		for {
			line, e := reader.ReadString('\n')
			if e != nil {
				updateReceived <- e
				return
			}
			if strings.HasPrefix(line, "data: ") {
				var next game.View
				if e = json.Unmarshal([]byte(strings.TrimPrefix(line, "data: ")), &next); e != nil {
					updateReceived <- e
					return
				}
				if next.Version > latest.Version {
					updateReceived <- nil
					return
				}
			}
		}
	}()
	select {
	case e := <-updateReceived:
		if e != nil {
			t.Fatal("stream stopped before post-15s update", e)
		}
	case <-time.After(2 * time.Second):
		t.Fatal("stream did not deliver update after heartbeat")
	}
	res := call("POST", "/api/v1/auth/logout", `{}`, "", auth.CSRF(token), true)
	if res.StatusCode != 200 {
		t.Fatal("logout failed")
	}
	res.Body.Close()
	ended := make(chan error, 1)
	go func() { _, err := io.Copy(io.Discard, reader); ended <- err }()
	select {
	case <-ended:
	case <-time.After(2 * time.Second):
		t.Fatal("logout did not close stream promptly")
	}
	res = call("GET", path, "", "", "", true)
	if res.StatusCode != 401 {
		t.Fatal("revoked cookie still authorized")
	}
	res.Body.Close()
}
