package online

import (
	"context"
	"encoding/json"
	"errors"
	"fmt"
	"io"
	"log/slog"
	"slices"
	"strings"
	"testing"

	"mingrensha/backend/internal/basepack"
	"mingrensha/backend/internal/game"
	"mingrensha/backend/internal/store"
	"mingrensha/backend/internal/testutil"
	"mingrensha/backend/seed"
)

// The account room writes jsonb after every command. Exercise a real restart
// with a pending private choice, the original card IDs and a duplicate receipt.
func TestSalonRoomRestartDuringMulligan(t *testing.T) {
	for _, tc := range []struct {
		mode     string
		capacity int
	}{{"identity5", 5}, {"team4", 4}, {"landlord3", 3}} {
		t.Run(tc.mode, func(t *testing.T) { testRestartDuringMulligan(t, tc.mode, tc.capacity, nil) })
	}
	t.Run("identity5-published-roles", func(t *testing.T) {
		testRestartDuringMulligan(t, "identity5", 5, []string{"commander", "staff", "staff", "agent", "rebel"})
	})
}
func testRestartDuringMulligan(t *testing.T, mode string, capacity int, roles []string) {
	db := testutil.Database(t)
	ctx := context.Background()
	catalog := seed.Catalog
	if len(roles) != 0 {
		roleJSON, err := json.Marshal(roles)
		if err != nil {
			t.Fatal(err)
		}
		err = db.Pool.QueryRow(ctx, `SELECT jsonb_set($1::jsonb, '{baseRules}',
			jsonb_set($2::jsonb, '{profiles,identity5,roles}', $3::jsonb))`,
			string(seed.Catalog), string(basepack.Freeze(nil)), string(roleJSON)).Scan(&catalog)
		if err != nil {
			t.Fatal(err)
		}
	}
	if err := db.ImportCatalog(ctx, catalog); err != nil {
		t.Fatal(err)
	}
	users := make([]store.User, capacity)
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
	view, err := s.Create(ctx, users[0], game.RandomID(), CreateOptions{SalonRules: true, Mode: mode})
	if err != nil {
		t.Fatal(err)
	}
	if view.Engine != game.SalonEngine || len(view.Characters) != 17 || view.Mode != mode || view.Capacity != capacity {
		t.Fatalf("unexpected catalog %s (%d)", view.Engine, len(view.Characters))
	}
	code := view.Code
	list, err := s.List(ctx)
	if err != nil || len(list) != 1 || list[0].Mode != mode || list[0].Capacity != capacity {
		t.Fatalf("wrong public mode/capacity: %+v (%v)", list, err)
	}
	if mode == "identity5" {
		// v0.1.5.12 snapshots written before the mode field were all five-seat rooms.
		if _, err = db.Pool.Exec(ctx, "UPDATE game_rooms SET snapshot=snapshot-'mode' WHERE code=$1", code); err != nil {
			t.Fatal(err)
		}
	}
	read := func(seat int) game.View {
		t.Helper()
		v, e := s.Room(ctx, code, users[seat].ID)
		if e != nil {
			t.Fatal(e)
		}
		return v
	}
	var subs []*Subscription
	command := func(seat int, c game.Command) Ack {
		t.Helper()
		reader := seat
		if c.Kind == "join" {
			reader = 0
		}
		v := read(reader)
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
	checkRoles := func() {
		t.Helper()
		if len(roles) == 0 {
			return
		}
		dealt := make([]string, capacity)
		for i := range dealt {
			dealt[i] = read(i).Members[i].Role
		}
		want := slices.Clone(roles)
		slices.Sort(dealt)
		slices.Sort(want)
		if !slices.Equal(dealt, want) {
			t.Fatalf("private seat roles %v, published roles %v", dealt, want)
		}
	}
	checkRoles()
	if mode == "identity5" {
		for i, char := range roster {
			command(i, game.Command{Kind: "choose", CharID: char})
			command(i, game.Command{Kind: "confirm"})
		}
	} else {
		// All seats use real accounts; candidates are visible only to the picker.
		for pick := 0; pick < capacity; pick++ {
			v := read(0)
			if v.Draft == nil {
				t.Fatalf("missing draft on pick %d", pick)
			}
			actor := v.Draft.Seat
			mine := read(actor)
			other := read((actor + 1) % capacity)
			if len(mine.Draft.Candidates) == 0 || len(other.Draft.Candidates) != 0 {
				t.Fatalf("wrong candidate projection at seat %d", actor)
			}
			if pick == 1 {
				s.Close()
				s = New(db, 4, 8, logger)
				if err = s.Initialize(ctx); err != nil {
					t.Fatal(err)
				}
				subs = nil
				for _, u := range users {
					sub, e := s.Subscribe(ctx, code, u.ID, "test-token")
					if e != nil {
						t.Fatal(e)
					}
					subs = append(subs, sub)
				}
				restored := read(actor)
				if restored.Draft == nil || restored.Mode != mode || restored.Deadline != mine.Deadline || restored.MatchID != v.MatchID || !slices.Equal(restored.Draft.Candidates, mine.Draft.Candidates) {
					t.Fatal("draft lost on restart")
				}
			}
			command(actor, game.Command{Kind: "choose", CharID: mine.Draft.Candidates[0]})
		}
	}
	v, err := s.Room(ctx, code, users[0].ID)
	if err != nil || v.Status != "playing" || v.SalonActor == nil {
		t.Fatal("match did not start", err)
	}
	actor := *v.SalonActor
	redraw := game.Command{Kind: "action", ID: game.RandomID(), Version: v.Version, MatchID: v.MatchID, Action: json.RawMessage(`{"type":"MULLIGAN_REDRAW"}`)}
	if _, err = s.Execute(ctx, users[(actor+1)%capacity], code, redraw); err == nil {
		t.Fatal("other seat submitted private choice")
	}
	ack, err := s.Execute(ctx, users[actor], code, redraw)
	if err != nil {
		t.Fatal(err)
	}
	expected := game.CommandReceipt{MatchID: redraw.MatchID, CommandID: redraw.ID, AppliedVersion: ack.AppliedVersion}
	if ack.View.Receipt == nil || *ack.View.Receipt != expected || ack.View.Prediction == nil || ack.View.PredictionFacts == nil {
		t.Fatal("missing personal HTTP receipt or prediction facts")
	}
	for i, sub := range subs {
		found := false
		for len(sub.Views) > 0 {
			event := <-sub.Views
			if event.Version != ack.AppliedVersion {
				continue
			}
			found = true
			if i == actor && (event.Receipt == nil || *event.Receipt != expected) || i != actor && event.Receipt != nil {
				t.Fatal("incorrect command receipt on seat", i)
			}
		}
		if !found {
			t.Fatal("missing committed SSE projection", i)
		}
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
	other, err := s.Room(ctx, code, users[(actor+1)%capacity].ID)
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
	checkRoles()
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
	late, err := s.Execute(ctx, users[actor], code, redraw)
	if err != nil || !late.Duplicate || late.View.Version <= expected.AppliedVersion || late.View.Receipt == nil || *late.View.Receipt != expected {
		t.Fatal("a delayed duplicate must retain the original receipt and the latest snapshot", err)
	}
	if mode == "team4" {
		t.Run("team vote, host succession and rematch", func(t *testing.T) {
			yes := true
			command(1, game.Command{Kind: "surrender", Vote: &yes})
			s.Close()
			s = New(db, 4, 8, logger)
			if err = s.Initialize(ctx); err != nil {
				t.Fatal(err)
			}
			subs = nil
			voted := read(1)
			if voted.Surrender == nil || !voted.Surrender.Mine || voted.Surrender.Required != 2 || voted.Surrender.Votes != 1 {
				t.Fatal("vote lost across restart")
			}
			if hidden := read(0).Surrender; hidden == nil || hidden.Votes != 0 {
				t.Fatal("opponent saw private team votes")
			}
			sub, e := s.Subscribe(ctx, code, users[2].ID, "test-token")
			if e != nil {
				t.Fatal(e)
			}
			subs = append(subs, sub)
			command(0, game.Command{Kind: "escape"})
			if read(2).Host != 2 {
				t.Fatal("host was not handed to online player")
			}
			settled := command(2, game.Command{Kind: "surrender", Vote: &yes}).View
			if settled.Status != "finished" || settled.Result == "" {
				t.Fatal("second team vote did not settle")
			}
			fresh := command(2, game.Command{Kind: "rematch"}).View
			if fresh.Status != "waiting" || fresh.MatchID != "" || fresh.Surrender != nil || fresh.Salon != nil {
				t.Fatal("match state leaked into new lobby")
			}
			s.Close()
			s = New(db, 4, 8, logger)
			if err = s.Initialize(ctx); err != nil {
				t.Fatal(err)
			}
			subs = nil
			if newLobby := read(2); newLobby.Status != "waiting" || newLobby.Host != 2 || len(newLobby.Members) != 3 {
				t.Fatal("rematch lost after restart")
			}
			var result string
			if err = db.Pool.QueryRow(ctx, "SELECT result FROM game_results WHERE match_id=$1", settled.MatchID).Scan(&result); err != nil || result != settled.Result {
				t.Fatal("original result lost", err)
			}
			command(2, game.Command{Kind: "bots"})
			for _, seat := range []int{1, 3, 2} {
				command(seat, game.Command{Kind: "leave"})
			}
			var closed bool
			if err = db.Pool.QueryRow(ctx, "SELECT closed FROM game_rooms WHERE code=$1", code).Scan(&closed); err != nil || !closed {
				t.Fatal("bots kept an abandoned room open", err)
			}
		})
	}

}

func TestTerminalDepartureReceiptAfterCodeReuse(t *testing.T) {
	for _, kind := range []string{"leave", "escape"} {
		t.Run(kind, func(t *testing.T) {
			ctx := context.Background()
			db := testutil.Database(t)
			if err := db.ImportCatalog(ctx, seed.Catalog); err != nil {
				t.Fatal(err)
			}
			host, err := db.CreateUser(ctx, "host", "host", "test-only", "player")
			if err != nil {
				t.Fatal(err)
			}
			logger := slog.New(slog.NewTextHandler(io.Discard, nil))
			s := New(db, 4, 8, logger)
			defer func() { s.Close() }()
			create := func() game.View {
				t.Helper()
				v, e := s.Create(ctx, host, game.RandomID(), CreateOptions{SalonRules: true, Mode: "landlord3"})
				if e != nil {
					t.Fatal(e)
				}
				return v
			}
			view := create()
			sub, err := s.Subscribe(ctx, view.Code, host.ID, "fixture")
			if err != nil {
				t.Fatal(err)
			}
			view = <-sub.Views
			send := func(c game.Command) game.Command {
				t.Helper()
				c.ID, c.Version, c.MatchID = game.RandomID(), view.Version, view.MatchID
				ack, e := s.Execute(ctx, host, view.Code, c)
				if e != nil {
					t.Fatal(e)
				}
				view = ack.View
				return c
			}
			send(game.Command{Kind: "bots"})
			send(game.Command{Kind: "ready"})
			if view.Draft == nil || view.Draft.Seat != 0 {
				t.Fatal("missing private draft")
			}
			if kind == "escape" {
				send(game.Command{Kind: "choose", CharID: view.Draft.Candidates[0]})
				if view.Status != "playing" {
					t.Fatal("did not start game")
				}
			}
			terminal := send(game.Command{Kind: kind})
			if view.Status != "closed" || view.Self != -1 || view.Salon != nil || view.Draft != nil || view.SalonClock != nil {
				t.Fatal("exit returned live room data")
			}
			s.Close()
			s = New(db, 4, 8, logger)
			if err = s.Initialize(ctx); err != nil {
				t.Fatal(err)
			}
			replacement := create()
			if _, err = db.Pool.Exec(ctx, `UPDATE game_rooms SET code=$1,
        snapshot=jsonb_set(snapshot,'{code}',to_jsonb($1::text)) WHERE code=$2 AND NOT closed`, view.Code, replacement.Code); err != nil {
				t.Fatal(err)
			}
			liveSub, err := s.Subscribe(ctx, view.Code, host.ID, "fixture")
			if err != nil {
				t.Fatal(err)
			}
			live := <-liveSub.Views
			retry, err := s.Execute(ctx, host, view.Code, terminal)
			if err != nil || !retry.Duplicate || retry.AppliedVersion != view.Version || retry.View.Status != "closed" || retry.View.MatchID != view.MatchID || retry.View.Self != -1 || len(retry.View.Members) != 0 {
				t.Fatal("closed receipt lost", err)
			}
			altered := terminal
			altered.Version++
			if _, err = s.Execute(ctx, host, view.Code, altered); !errors.Is(err, game.ErrRule) {
				t.Fatal("changed payload accepted", err)
			}
			after, err := s.Room(ctx, view.Code, host.ID)
			if err != nil || after.Version != live.Version || after.Status != "waiting" || after.Self != 0 {
				t.Fatal("reused code routed to wrong room", err)
			}
			select {
			case <-liveSub.Views:
				t.Fatal("replayed exit broadcast into replacement room")
			default:
			}
		})
	}
}
