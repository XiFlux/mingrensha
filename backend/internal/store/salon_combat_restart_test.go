package store_test

import (
	"context"
	"encoding/json"
	"fmt"
	"io"
	"log/slog"
	"reflect"
	"strings"
	"testing"
	"time"

	"mingrensha/backend/internal/game"
	"mingrensha/backend/internal/online"
	"mingrensha/backend/internal/store"
	"mingrensha/backend/internal/testutil"
	"mingrensha/backend/seed"
)

func TestCombatPackageRoomRestartWithPostgres(t *testing.T) {
	ctx := context.Background()
	db := testutil.Database(t)
	stageOfficialPacks(t, db)
	must := func(err error) {
		t.Helper()
		if err != nil {
			t.Fatal(err)
		}
	}
	must(db.ImportCatalog(ctx, seed.Catalog))
	must(db.SeedOfficialCatalog(ctx))
	characters := []string{"xixi", "majin", "du", "zhang", "yuge"}
	users := make([]store.User, len(characters))
	for i := range users {
		var err error
		name := fmt.Sprintf("academy_%d", i)
		users[i], err = db.CreateUser(ctx, name, name, "test-only", "player")
		must(err)
	}
	logger := slog.New(slog.NewTextHandler(io.Discard, nil))
	service := online.New(db, 4, 8, logger)
	t.Cleanup(func() { service.Close() })
	initial, err := service.Create(ctx, users[0], game.RandomID(), online.CreateOptions{SalonRules: true, Mode: "identity5"})
	must(err)
	code := initial.Code
	view := func(seat int) game.View {
		t.Helper()
		v, err := service.Room(ctx, code, users[seat].ID)
		must(err)
		return v
	}
	execute := func(seat int, command game.Command) online.Ack {
		t.Helper()
		reader := seat
		if command.Kind == "join" {
			reader = 0
		}
		v := view(reader)
		command.ID, command.Version, command.MatchID = game.RandomID(), v.Version, v.MatchID
		ack, err := service.Execute(ctx, users[seat], code, command)
		if err != nil {
			t.Fatalf("seat %d %s: %v", seat, command.Action, err)
		}
		return ack
	}
	for i := 1; i < len(users); i++ {
		execute(i, game.Command{Kind: "join"})
	}
	subscribe := func() {
		t.Helper()
		for _, user := range users {
			_, err := service.Subscribe(ctx, code, user.ID, "test-token")
			must(err)
		}
	}
	subscribe()
	for i := range users {
		execute(i, game.Command{Kind: "ready"})
	}
	for i, char := range characters {
		execute(i, game.Command{Kind: "choose", CharID: char})
		execute(i, game.Command{Kind: "confirm"})
	}
	// Arrange deterministic public cards and combat values inside this isolated
	// test room. All following actions go through the actual room command path.
	arrange := func(configure func(map[string]any, []any)) {
		t.Helper()
		var raw []byte
		must(db.Pool.QueryRow(ctx, "SELECT snapshot FROM game_rooms WHERE code=$1", code).Scan(&raw))
		var r game.Room
		must(json.Unmarshal(raw, &r))
		var ordered string
		raw, err := json.Marshal(r.Salon)
		must(err)
		must(json.Unmarshal(raw, &ordered))
		var s map[string]any
		must(json.Unmarshal([]byte(ordered), &s))
		players := s["players"].([]any)
		for _, current := range players {
			p := current.(map[string]any)
			p["hand"], p["equips"] = []any{}, map[string]any{}
			p["hp"], p["maxHp"], p["armorPoints"] = 20, 20, 0
		}
		for _, k := range []string{"mulligan", "ask", "pending", "skillPrompt", "familiarPlayOwner", "reclaimLosses"} {
			delete(s, k)
		}
		s["turn"], s["phase"], s["table"], s["discard"] = 0, "play", []any{}, []any{}
		configure(s, players)
		raw, err = json.Marshal(s)
		must(err)
		must(json.Unmarshal(raw, r.Salon))
		r.Deadline = time.Now().Add(time.Minute).UnixMilli()
		raw, err = json.Marshal(&r)
		must(err)
		_, err = db.Pool.Exec(ctx, "UPDATE game_rooms SET snapshot=$2 WHERE code=$1", code, raw)
		must(err)
	}
	card := func(id, kind string) map[string]any {
		return map[string]any{"id": id, "kind": kind, "suit": "heart", "rank": 5}
	}
	action := func(seat int, data any) online.Ack {
		t.Helper()
		raw, err := json.Marshal(data)
		must(err)
		return execute(seat, game.Command{Kind: "action", Action: raw})
	}
	prompt := func(seat int) map[string]any {
		t.Helper()
		p, ok := view(seat).Salon.(map[string]any)["skillPrompt"].(map[string]any)
		if !ok || p["type"] != "package" {
			t.Fatalf("seat %d missing package prompt: %v", seat, p)
		}
		return p
	}
	choose := func(seat int, choices ...string) {
		t.Helper()
		action(seat, map[string]any{"type": "PACKAGE_CHOOSE", "windowId": prompt(seat)["windowId"], "choices": choices})
	}
	restart := func(owner, other int, secret string) {
		t.Helper()
		before := prompt(owner)
		snapshot := view(owner)
		service.Close()
		service = online.New(db, 4, 8, logger)
		must(service.Initialize(ctx))
		subscribe()
		restored := view(owner)
		if !reflect.DeepEqual(before, prompt(owner)) || restored.Deadline != snapshot.Deadline || restored.MatchID != snapshot.MatchID {
			t.Fatal("private decision, clock or pinned match changed on restart")
		}
		observer := view(other).Salon.(map[string]any)
		projected, err := json.Marshal(observer)
		must(err)
		if observer["skillPrompt"] != nil || observer["combatStack"] != nil || secret != "" && strings.Contains(string(projected), secret) {
			t.Fatal("reconnecting observer received private state")
		}
	}
	arrange(func(s map[string]any, players []any) {
		owner := players[0].(map[string]any)
		owner["packMarks"] = map[string]any{"xixi/huanling/familiarLevel": 2}
		ink := card("private-ink-test", "ansha")
		ink["ink"] = true
		owner["hand"] = []any{card("private-offering-test", "shan"), ink}
		s["discard"] = []any{card("reclaim-test", "wuzhong"), card("reclaim-coat-test", "vest")}
		s["reclaimLosses"] = map[string]any{"0": []string{"reclaim-test", "reclaim-coat-test"}}
	})
	action(0, map[string]any{"type": "END_TURN"})
	restart(0, 1, "private-ink-test")
	if p := prompt(0); p["distinctCategory"] != true || p["max"] != 2. {
		t.Fatal("ordered selection window did not reconnect")
	}
	choose(0, "reclaim-coat-test", "reclaim-test")
	restart(0, 1, "private-offering-test")
	choose(0, "card")
	restart(0, 1, "private-offering-test")
	offerings := prompt(0)["options"].([]any)
	if len(offerings) != 2 || offerings[0].(map[string]any)["card"] == nil || offerings[1].(map[string]any)["hidden"] != true ||
		offerings[1].(map[string]any)["card"] != nil {
		t.Fatal("reconnected offering window lost its card face or revealed ink")
	}
	choose(0, "private-offering-test")
	owner := view(0).Salon.(map[string]any)["players"].([]any)[0].(map[string]any)
	var reclaimed []string
	for _, c := range owner["hand"].([]any) {
		reclaimed = append(reclaimed, c.(map[string]any)["id"].(string))
	}
	if owner["hp"] != 20. || !reflect.DeepEqual(reclaimed, []string{"private-ink-test", "reclaim-coat-test", "reclaim-test"}) {
		t.Fatalf("the single offering must award the selected cards in order after restart: %v", reclaimed)
	}
	arrange(func(s map[string]any, players []any) {
		p := players[1].(map[string]any)
		p["hp"], p["maxHp"] = 7, 8
		s["phase"] = "respond"
		s["pending"] = map[string]any{"type": "sha", "source": 0, "target": 1, "dmg": 1}
		s["ask"] = map[string]any{"playerId": 1, "need": "shan"}
	})
	action(1, map[string]any{"type": "GIVE_UP"})
	choose(1, "launch")
	choose(1, "1")
	restart(1, 0, "")
	choose(1, "launch")
	choose(1, "2")
	choose(1, "3")
	choose(1, "4")
	choose(1, "0")
	got := prompt(1)["options"].([]any)
	for _, opt := range got {
		if opt.(map[string]any)["id"] == "1" {
			t.Fatal("parent forgot its self hit after the child completed")
		}
	}
	choose(1, "2")
	state := view(1).Salon.(map[string]any)
	shots := state["boardCues"].([]any)
	var amounts []float64
	for _, item := range shots {
		cue := item.(map[string]any)
		if cue["kind"] == "volley-projectile" {
			amounts = append(amounts, cue["amount"].(float64))
		}
	}
	if !reflect.DeepEqual(amounts, []float64{2, 4, 4, 4, 4, 2}) {
		t.Fatalf("wrong persisted firing order: %v", amounts)
	}
}
