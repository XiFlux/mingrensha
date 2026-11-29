package online

import (
	"context"
	"encoding/json"
	"fmt"
	"io"
	"log/slog"
	"strings"
	"testing"

	"mingrensha/backend/internal/game"
	"mingrensha/backend/internal/store"
	"mingrensha/backend/internal/testutil"
	"mingrensha/backend/seed"
)

// The account room writes jsonb after every command. Exercise a real restart
// with a pending private choice, the original card IDs and a duplicate receipt.
func TestSalonRoomRestartDuringMulligan(t *testing.T) {
	db := testutil.Database(t)
	ctx := context.Background()
	if err := db.ImportCatalog(ctx, seed.Catalog); err != nil {
		t.Fatal(err)
	}
	users := make([]store.User, 5)
	for i := range users {
		name := fmt.Sprintf("salon_%d", i)
		var err error
		users[i], err = db.CreateUser(ctx, name, name, "test-only", "player")
		if err != nil {
			t.Fatal(err)
		}
	}
	logger := slog.New(slog.NewTextHandler(io.Discard, nil))
	s := New(db, 4, 8, logger)
	defer func() { s.Close() }()
	view, err := s.Create(ctx, users[0], game.RandomID(), CreateOptions{SalonRules: true})
	if err != nil {
		t.Fatal(err)
	}
	if view.Engine != game.SalonEngine || len(view.Characters) != 17 {
		t.Fatalf("unexpected catalog %s (%d)", view.Engine, len(view.Characters))
	}
	code := view.Code
	var subs []*Subscription
	command := func(seat int, c game.Command) Ack {
		t.Helper()
		v, e := s.Room(ctx, code, users[0].ID)
		if e != nil {
			t.Fatal(e)
		}
		c.ID, c.Version, c.MatchID = game.RandomID(), v.Version, v.MatchID
		ack, e := s.Execute(ctx, users[seat], code, c)
		if e != nil {
			t.Fatalf("%s at seat %d: %v", c.Kind, seat, e)
		}
		for _, sub := range subs {
			for len(sub.Views) > 0 {
				<-sub.Views
			}
		}
		return ack
	}
	for i := range users {
		if i > 0 {
			command(i, game.Command{Kind: "join"})
		}
		sub, e := s.Subscribe(ctx, code, users[i].ID, "test-token")
		if e != nil {
			t.Fatal(e)
		}
		subs = append(subs, sub)
	}
	for i := range users {
		command(i, game.Command{Kind: "ready"})
	}
	roster := []string{"du", "zhang", "caiyp", "shinji", "junpei"}
	for i, char := range roster {
		command(i, game.Command{Kind: "choose", CharID: char})
		command(i, game.Command{Kind: "confirm"})
	}
	v, err := s.Room(ctx, code, users[0].ID)
	if err != nil || v.Status != "playing" || v.SalonActor == nil {
		t.Fatal("match did not start", err)
	}
	actor := *v.SalonActor
	redraw := game.Command{Kind: "action", ID: game.RandomID(), Version: v.Version, MatchID: v.MatchID, Action: json.RawMessage(`{"type":"MULLIGAN_REDRAW"}`)}
	if _, err = s.Execute(ctx, users[(actor+1)%5], code, redraw); err == nil {
		t.Fatal("other seat submitted private choice")
	}
	ack, err := s.Execute(ctx, users[actor], code, redraw)
	if err != nil {
		t.Fatal(err)
	}
	type projection struct {
		Players  []struct{ Hand []struct{ ID string } }
		Mulligan struct{ Used int }
	}
	snapshot := func(v game.View) []byte {
		t.Helper()
		b, e := json.Marshal(v.Salon)
		if e != nil {
			t.Fatal(e)
		}
		return b
	}
	before := snapshot(ack.View)
	var mine projection
	if err = json.Unmarshal(before, &mine); err != nil || mine.Mulligan.Used != 1 || len(mine.Players[actor].Hand) == 0 {
		t.Fatal("redraw failed", err)
	}
	other, err := s.Room(ctx, code, users[(actor+1)%5].ID)
	if err != nil {
		t.Fatal(err)
	}
	if strings.Contains(string(snapshot(other)), mine.Players[actor].Hand[0].ID) {
		t.Fatal("opponent can see my card")
	}
	s.Close()
	s = New(db, 4, 8, logger)
	if err = s.Initialize(ctx); err != nil {
		t.Fatal(err)
	}
	restored, err := s.Room(ctx, code, users[actor].ID)
	if err != nil {
		t.Fatal(err)
	}
	if restored.MatchID != v.MatchID || restored.SalonActor == nil || *restored.SalonActor != actor || string(snapshot(restored)) != string(before) {
		t.Fatal("private decision changed after restart")
	}
	retry, err := s.Execute(ctx, users[actor], code, redraw)
	if err != nil || !retry.Duplicate {
		t.Fatal("receipt lost", err)
	}
	_, err = s.Execute(ctx, users[actor], code, game.Command{ID: game.RandomID(), Kind: "action", MatchID: restored.MatchID, Version: restored.Version, Action: json.RawMessage(`{"type":"MULLIGAN_KEEP"}`)})
	if err != nil {
		t.Fatal("cannot continue restored decision", err)
	}
}
