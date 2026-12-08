package online

import (
	"context"
	"encoding/json"
	"fmt"
	"io"
	"log/slog"
	"testing"

	"mingrensha/backend/internal/basepack"
	"mingrensha/backend/internal/game"
	"mingrensha/backend/internal/localgame/current"
	"mingrensha/backend/internal/store"
	"mingrensha/backend/internal/testutil"
	"mingrensha/backend/seed"
)

func TestLegacyFrozenWeaponRoomStartsAndReconnects(t *testing.T) {
	ctx := context.Background()
	db := testutil.Database(t)
	if err := db.ImportCatalog(ctx, seed.Catalog); err != nil {
		t.Fatal(err)
	}
	users := make([]store.User, 5)
	for i := range users {
		name := fmt.Sprintf("weapon_upgrade_%d", i)
		user, err := db.CreateUser(ctx, name, name, "test-only", "player")
		if err != nil {
			t.Fatal(err)
		}
		users[i] = user
	}
	logger := slog.New(slog.NewTextHandler(io.Discard, nil))
	s := New(db, 4, 8, logger)
	defer func() { s.Close() }()
	room, err := s.Create(ctx, users[0], game.RandomID(), CreateOptions{SalonRules: true, Mode: "identity5"})
	if err != nil {
		t.Fatal(err)
	}
	code := room.Code
	read := func(seat int) game.View {
		t.Helper()
		view, err := s.Room(ctx, code, users[seat].ID)
		if err != nil {
			t.Fatal(err)
		}
		return view
	}
	command := func(seat int, c game.Command) game.View {
		t.Helper()
		reader := seat
		if c.Kind == "join" {
			reader = 0
		}
		view := read(reader)
		c.ID, c.Version, c.MatchID = game.RandomID(), view.Version, view.MatchID
		ack, err := s.Execute(ctx, users[seat], code, c)
		if err != nil {
			t.Fatalf("%s at seat %d: %v", c.Kind, seat, err)
		}
		return ack.View
	}
	connect := func(seat int) game.View {
		t.Helper()
		sub, err := s.Subscribe(ctx, code, users[seat].ID, "test-token")
		if err != nil {
			t.Fatal(err)
		}
		return <-sub.Views
	}
	restart := func() {
		t.Helper()
		s.Close()
		s = New(db, 4, 8, logger)
		if err := s.Initialize(ctx); err != nil {
			t.Fatal(err)
		}
	}
	for i := range users {
		if i != 0 {
			command(i, game.Command{Kind: "join"})
		}
		connect(i)
	}
	for i := range users {
		command(i, game.Command{Kind: "ready"})
	}
	for i, id := range []string{"du", "zhang", "huang", "daili", "lanping"} {
		command(i, game.Command{Kind: "choose", CharID: id})
		if i < 4 {
			command(i, game.Command{Kind: "confirm"})
		}
	}
	before := read(4)
	if before.Status != "waiting" || before.Members[4].Confirmed {
		t.Fatal("expected a frozen room with one confirmation remaining")
	}
	// v0.1.5.18 accepted an effect range larger than the one in the card's
	// display metadata. Use a dedicated weapon deck so the first turn can equip it.
	var base json.RawMessage
	if err := db.Pool.QueryRow(ctx, `
		WITH old_base AS (SELECT jsonb_set($1::jsonb, '{effects,browning,range}', '3') AS rules)
		SELECT jsonb_set(rules, '{decks,junzheng}', (
			SELECT jsonb_agg(jsonb_set(card, '{kind}', '"browning"') ORDER BY ord)
			FROM jsonb_array_elements(rules #> '{decks,junzheng}') WITH ORDINALITY AS cards(card, ord)
		)) FROM old_base`, string(before.SalonBaseRules)).Scan(&base); err != nil {
		t.Fatal(err)
	}
	if basepack.Validate(base) == nil {
		t.Fatal("regression fixture unexpectedly passes the current publishing rules")
	}
	digest := current.SalonRulesDigest(before.SalonCharacters, base)
	if _, err := db.Pool.Exec(ctx, `UPDATE game_rooms SET snapshot =
		jsonb_set(jsonb_set(snapshot, '{salonBaseRules}', $2::jsonb), '{salonRulesDigest}', to_jsonb($3::text))
		WHERE code=$1`, code, string(base), digest); err != nil {
		t.Fatal(err)
	}
	restart()
	for i := range users {
		connect(i)
	}
	for i, member := range read(4).Members {
		if member.Confirmed != (i < 4) || !member.Online {
			t.Fatalf("incorrect restored confirmation at seat %d", i)
		}
	}
	after := command(4, game.Command{Kind: "confirm"})
	if after.Status != "playing" || after.MatchID != before.MatchID || after.SalonActor == nil {
		t.Fatal("the fifth confirmation did not start the original match")
	}
	for range users {
		view := read(0)
		if view.SalonActor == nil {
			t.Fatal("opening hand has no actor")
		}
		command(*view.SalonActor, game.Command{Kind: "action", Action: json.RawMessage(`{"type":"MULLIGAN_KEEP"}`)})
	}
	seat := read(0).Turn
	view := read(seat)
	player := view.Salon.(map[string]any)["players"].([]any)[seat].(map[string]any)
	card := player["hand"].([]any)[0].(map[string]any)
	if card["kind"] != "browning" {
		t.Fatal("test weapon is missing")
	}
	command(seat, game.Command{
		Kind: "action", Action: json.RawMessage(`{"type":"PLAY"}`),
		Selection: &current.LocalSelection{CardID: card["id"].(string), Targets: []int{}},
	})
	restart()
	rejoined := connect(seat)
	if rejoined.Status != "playing" || rejoined.MatchID != before.MatchID || rejoined.SalonRulesDigest != digest {
		t.Fatal("reconnect replaced the match or its rules digest")
	}
	if rejoined.PredictionFacts == nil || rejoined.PredictionFacts.AttackRange != 3 {
		t.Fatal("reconnected match did not keep the equipped weapon's legacy range")
	}
	if basepack.Validate(rejoined.SalonBaseRules) == nil ||
		current.SalonRulesDigest(rejoined.SalonCharacters, rejoined.SalonBaseRules) != digest {
		t.Fatal("reconnect must project the original frozen release")
	}
}
