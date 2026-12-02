package online

import (
	"io"
	"log/slog"
	"testing"
	"time"

	"mingrensha/backend/internal/game"
)

func TestFormalRoomStreamSendsFrozenCatalogOncePerConnection(t *testing.T) {
	host := game.Member{UserID: "host", Nickname: "主持"}
	r, e := game.NewSalonRoom("room", "345678", "published", "team4", host, time.Now())
	if e != nil {
		t.Fatal(e)
	}
	s := New(nil, 5, 5, slog.New(slog.NewTextHandler(io.Discard, nil)))
	first := &Subscription{Code: r.Code, User: host.UserID, Views: make(chan game.View, 4)}
	s.subs[first.User] = first
	full := func(t *testing.T, v game.View) {
		t.Helper()
		if v.CatalogID != r.CatalogID || v.SalonRulesDigest != r.SalonRulesDigest || len(v.SalonCharacters) == 0 || len(v.SalonBaseRules) == 0 {
			t.Fatal("entry did not include the room's frozen content")
		}
	}
	compact := func(t *testing.T, v game.View) {
		t.Helper()
		if v.CatalogID != r.CatalogID || v.SalonRulesDigest != r.SalonRulesDigest || v.SalonCharacters != nil || v.SalonBaseRules != nil {
			t.Fatal("subsequent state sent the catalog again or lost its identity")
		}
	}
	s.broadcast(r)
	full(t, <-first.Views)
	s.broadcast(r)
	compact(t, <-first.Views)
	second := &Subscription{Code: r.Code, User: host.UserID, Views: make(chan game.View, 4)}
	s.subs[second.User] = second
	s.broadcast(r)
	full(t, <-second.Views)
	s.broadcast(r)
	compact(t, <-second.Views)
	full(t, r.View(host.UserID, time.Now()))
}
