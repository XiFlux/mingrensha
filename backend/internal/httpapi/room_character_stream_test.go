package httpapi

import (
	"bufio"
	"bytes"
	"context"
	"encoding/json"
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
	"mingrensha/backend/internal/online"
	"mingrensha/backend/internal/testutil"
	"mingrensha/backend/seed"
)

func TestNegotiatedRoomCharacterStream(t *testing.T) {
	db := testutil.Database(t)
	ctx := context.Background()
	if err := db.ImportCatalog(ctx, seed.Catalog); err != nil {
		t.Fatal(err)
	}
	u, err := db.CreateUser(ctx, "refs_player", "牌友", "unused-hash", "player")
	if err != nil {
		t.Fatal(err)
	}
	token := "abcdefghijklmnopqrstuvwxyzABCDEFGHIJKLMNOPQ"
	if err = db.NewSession(ctx, u.ID, u.PasswordHash, auth.TokenHash(token), time.Now().Add(time.Hour)); err != nil {
		t.Fatal(err)
	}
	const origin = "https://example.test"
	a, err := New(db, config.Config{PublicOrigin: origin, SessionTTL: time.Hour}, slog.New(slog.NewJSONHandler(io.Discard, nil)))
	if err != nil {
		t.Fatal(err)
	}
	server := httptest.NewServer(a.Handler())
	defer server.Close()
	defer a.Drain()
	room, err := a.Rooms.Create(ctx, u, game.RandomID(), online.CreateOptions{Mode: "team4", SalonRules: true})
	if err != nil {
		t.Fatal(err)
	}
	path := server.URL + "/api/v1/rooms/" + room.Code
	client := server.Client()
	client.Timeout = 10 * time.Second
	call := func(method, suffix, ref string, body []byte) io.ReadCloser {
		t.Helper()
		req, err := http.NewRequest(method, path+suffix, bytes.NewReader(body))
		if err != nil {
			t.Fatal(err)
		}
		req.Header.Set("Content-Type", "application/json")
		req.Header.Set("Origin", origin)
		req.Header.Set("X-CSRF-Token", auth.CSRF(token))
		if ref != "" {
			req.Header.Set("X-MRS-Character-Ref", ref)
		}
		req.AddCookie(&http.Cookie{Name: cookieName, Value: token})
		res, err := client.Do(req)
		if err != nil {
			t.Fatal(err)
		}
		if res.StatusCode != http.StatusOK {
			defer res.Body.Close()
			raw, _ := io.ReadAll(res.Body)
			t.Fatalf("%s returned %s, %s", suffix, res.Status, raw)
		}
		return res.Body
	}
	read := func(reader *bufio.Reader) game.View {
		t.Helper()
		for {
			line, err := reader.ReadString('\n')
			if err != nil {
				t.Fatal(err)
			}
			if data, ok := strings.CutPrefix(line, "data: "); ok {
				var v game.View
				if err := json.Unmarshal([]byte(data), &v); err != nil {
					t.Fatal(err)
				}
				return v
			}
		}
	}
	const events = "/events?characterRefs=1"
	stream := call("GET", events, "", nil)
	defer stream.Close()
	reader := bufio.NewReader(stream)
	first := read(reader)
	key := characterRef(first)
	if key == "" || len(first.SalonCharacters) == 0 {
		t.Fatal("missing initial catalog")
	}
	cmd := game.Command{ID: game.RandomID(), Version: first.Version, MatchID: first.MatchID, Kind: "ready"}
	submit := func(cmd game.Command, ref string) online.Ack {
		t.Helper()
		raw, err := json.Marshal(cmd)
		if err != nil {
			t.Fatal(err)
		}
		body := call("POST", "/commands", ref, raw)
		defer body.Close()
		var ack online.Ack
		if err := json.NewDecoder(body).Decode(&ack); err != nil {
			t.Fatal(err)
		}
		return ack
	}
	ack := submit(cmd, key)
	next := read(reader)
	if ack.Duplicate || ack.View.Characters != nil || next.Characters != nil {
		t.Fatal("first submission must produce compact POST and SSE views")
	}
	// Waiting room commands advance the version without an action receipt.
	if next.Version <= first.Version || next.Version != ack.AppliedVersion || next.Version != ack.View.Version || next.Receipt != nil || ack.View.Receipt != nil {
		t.Fatalf("inconsistent ready versions: previous %d, applied %d, SSE %d, POST %d", first.Version, ack.AppliedVersion, next.Version, ack.View.Version)
	}
	legacy := submit(cmd, "")
	if !legacy.Duplicate || legacy.AppliedVersion != ack.AppliedVersion || characterRef(legacy.View) != key {
		t.Fatal("wire negotiation altered command deduplication or legacy reply")
	}
	reconnect := call("GET", events, "", nil)
	defer reconnect.Close()
	full := read(bufio.NewReader(reconnect))
	if characterRef(full) != key || len(full.SalonCharacters) == 0 || full.Version != next.Version {
		t.Fatal("reconnected stream referenced a prior stream or advanced the room")
	}
	// A legacy stream must still receive characters even if the POST opts in.
	oldStream := call("GET", "/events", "", nil)
	defer oldStream.Close()
	oldReader := bufio.NewReader(oldStream)
	start := read(oldReader)
	if characterRef(start) != key {
		t.Fatal("legacy connection lacks initial characters")
	}
	cmd.ID, cmd.Version = game.RandomID(), start.Version
	repeated := submit(cmd, key)
	update := read(oldReader)
	if repeated.View.Characters != nil || characterRef(update) != key || update.Version != repeated.AppliedVersion {
		t.Fatal("POST opt-in leaked to an unnegotiated stream")
	}
}
