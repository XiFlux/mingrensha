package online

import (
	"context"
	"encoding/json"
	"errors"
	"io"
	"log/slog"
	"sync"
	"testing"
	"time"

	"github.com/jackc/pgx/v5"
	"mingrensha/backend/internal/game"
	"mingrensha/backend/internal/store"
	"mingrensha/backend/internal/testutil"
	"mingrensha/backend/seed"
)

func TestRoomPersistenceSerializationReconnectAndPrivacy(t *testing.T) {
	db := testutil.Database(t)
	ctx := context.Background()
	if err := db.ImportCatalog(ctx, seed.Catalog); err != nil {
		t.Fatal(err)
	}
	users := []store.User{}
	for _, name := range []string{"online_a", "online_b", "online_c", "online_d", "online_e", "online_f"} {
		u, err := db.CreateUser(ctx, name, name, "test-only-unused-hash", "player")
		if err != nil {
			t.Fatal(err)
		}
		users = append(users, u)
	}
	log := slog.New(slog.NewTextHandler(io.Discard, nil))
	s := New(db, 2, 5, log)
	if err := s.Initialize(ctx); err != nil {
		t.Fatal(err)
	}
	defer s.Close()
	creation := game.RandomID()
	v, err := s.Create(ctx, users[0], creation)
	if err != nil {
		t.Fatal(err)
	}
	again, err := s.Create(ctx, users[0], creation)
	if err != nil || again.Code != v.Code {
		t.Fatal("create not idempotent", err)
	}
	code := v.Code
	if _, err = s.Create(ctx, users[0], game.RandomID()); !errors.Is(err, ErrMembership) {
		t.Fatal("duplicate membership accepted", err)
	}
	if _, err = s.Room(ctx, code, users[5].ID); !errors.Is(err, ErrMissing) {
		t.Fatal("outsider read room", err)
	}
	subs := []*Subscription{}
	sub, err := s.Subscribe(ctx, code, users[0].ID, "token0")
	if err != nil {
		t.Fatal(err)
	}
	subs = append(subs, sub)
	for i := 1; i < 5; i++ {
		latest, e := s.Room(ctx, code, users[0].ID)
		if e != nil {
			t.Fatal(e)
		}
		ack, e := s.Execute(ctx, users[i], code, game.Command{ID: game.RandomID(), Kind: "join", Version: latest.Version})
		if e != nil {
			t.Fatal(e)
		}
		if ack.View.Self != i {
			t.Fatal("unstable seat")
		}
		sub, e = s.Subscribe(ctx, code, users[i].ID, "token")
		if e != nil {
			t.Fatal(e)
		}
		subs = append(subs, sub)
		// Drain bounded queues just as a responsive stream would.
		for _, sub := range subs {
			for len(sub.Views) > 0 {
				<-sub.Views
			}
		}
	}
	for _, u := range users[:5] {
		v, e := s.Room(ctx, code, u.ID)
		if e != nil {
			t.Fatal(e)
		}
		if _, e = s.Execute(ctx, u, code, game.Command{ID: game.RandomID(), Kind: "ready", Version: v.Version, MatchID: v.MatchID}); e != nil {
			t.Fatal(e)
		}
		for _, sub := range subs {
			for len(sub.Views) > 0 {
				<-sub.Views
			}
		}
	}
	for i, u := range users[:5] {
		v, e := s.Room(ctx, code, u.ID)
		if e != nil {
			t.Fatal(e)
		}
		choice, e := s.Execute(ctx, u, code, game.Command{ID: game.RandomID(), Kind: "choose", CharID: v.Characters[i].ID, Version: v.Version, MatchID: v.MatchID})
		if e != nil {
			t.Fatal(e)
		}
		_, e = s.Execute(ctx, u, code, game.Command{ID: game.RandomID(), Kind: "confirm", Version: choice.View.Version, MatchID: choice.View.MatchID})
		if e != nil {
			t.Fatal(e)
		}
		for _, sub := range subs {
			for len(sub.Views) > 0 {
				<-sub.Views
			}
		}
	}
	v, _ = s.Room(ctx, code, users[0].ID)
	if v.Status != "playing" {
		t.Fatal("last character confirmation did not start automatically")
	}
	for i, u := range users[:5] {
		view, e := s.Room(ctx, code, u.ID)
		if e != nil {
			t.Fatal(e)
		}
		if view.Self != i || len(view.Hand) < 4 {
			t.Fatal("bad personal view")
		}
		for _, other := range view.Members {
			if other.Seat != i && other.Role != "" && other.Role != "commander" {
				t.Fatal("hidden role leaked")
			}
		}
	}
	// Concurrent retries of the exact same command are accepted once, even after restart.
	actor := users[v.Turn]
	v, _ = s.Room(ctx, code, actor.ID)
	card := ""
	for _, c := range v.Hand {
		if c.Kind == "wuzhong" {
			card = c.ID
			break
		}
	}
	kind := "discard"
	if card != "" {
		kind = "play"
	} else {
		card = v.Hand[0].ID
		if len(v.Hand) <= v.Members[v.Self].HP {
			kind = "end"
		}
	}
	cmd := game.Command{ID: game.RandomID(), Kind: kind, CardID: card, Version: v.Version, MatchID: v.MatchID}
	var wg sync.WaitGroup
	acks := make(chan Ack, 2)
	failures := make(chan error, 2)
	for range 2 {
		wg.Go(func() { a, e := s.Execute(ctx, actor, code, cmd); acks <- a; failures <- e })
	}
	wg.Wait()
	close(acks)
	close(failures)
	for e := range failures {
		if e != nil {
			t.Fatal(e)
		}
	}
	duplicates := 0
	for a := range acks {
		if a.Duplicate {
			duplicates++
		}
		if a.AppliedVersion != v.Version+1 {
			t.Fatal("command applied more than once")
		}
	}
	if duplicates != 1 {
		t.Fatal("duplicate not acknowledged")
	}
	if _, err = s.Execute(ctx, actor, code, game.Command{ID: game.RandomID(), Kind: "end", Version: v.Version, MatchID: v.MatchID}); !errors.Is(err, ErrStale) {
		t.Fatal("stale version accepted", err)
	}
	reused := cmd
	reused.Kind = "end"
	if _, err = s.Execute(ctx, actor, code, reused); !errors.Is(err, game.ErrRule) {
		t.Fatal("reused ID with changed payload accepted", err)
	}
	before, _ := s.Room(ctx, code, actor.ID)
	s.Close()
	restored := New(db, 2, 5, log)
	defer restored.Close()
	if err = restored.Initialize(ctx); err != nil {
		t.Fatal(err)
	}
	after, err := restored.Room(ctx, code, actor.ID)
	if err != nil {
		t.Fatal(err)
	}
	b1, _ := json.Marshal(before.Hand)
	b2, _ := json.Marshal(after.Hand)
	if string(b1) != string(b2) || before.MatchID != after.MatchID || before.Turn != after.Turn {
		t.Fatal("persisted state lost")
	}
	replay, e := restored.Execute(ctx, actor, code, cmd)
	if e != nil || !replay.Duplicate {
		t.Fatal("receipt lost after restart", e)
	}
	// A replaced stream's deferred cleanup must not evict the new stream.
	old, e := restored.Subscribe(ctx, code, actor.ID, "old")
	if e != nil {
		t.Fatal(e)
	}
	fresh, e := restored.Subscribe(ctx, code, actor.ID, "new")
	if e != nil {
		t.Fatal(e)
	}
	restored.Unsubscribe(ctx, old)
	if restored.subs[actor.ID] != fresh {
		t.Fatal("old stream evicted new controller")
	}
	restored.Revoke(actor.ID, "old")
	if restored.subs[actor.ID] != fresh {
		t.Fatal("revoked wrong session")
	}
	restored.Unsubscribe(ctx, fresh)
	// Force only the isolated fixture's persisted disconnect timestamps; tick must close and retain snapshot.
	_, err = restored.transaction(ctx, func(tx pgx.Tx) (*game.Room, error) {
		r, e := restored.load(ctx, tx, code)
		if e != nil {
			return nil, e
		}
		for _, p := range r.Members {
			p.OfflineAt = time.Now().Add(-61 * time.Second).UnixMilli()
		}
		return r, restored.save(ctx, tx, r)
	})
	if err != nil {
		t.Fatal(err)
	}
	restored.tick(ctx, false)
	if current, e := restored.Current(ctx, actor.ID); e != nil || current != "" {
		t.Fatal("closed seat still active")
	}
	var closed bool
	if e = db.Pool.QueryRow(ctx, "SELECT closed FROM game_rooms WHERE code=$1", code).Scan(&closed); e != nil || !closed {
		t.Fatal("snapshot not retained")
	}
}

func TestRoomAdmissionAndDatabaseFailureRollback(t *testing.T) {
	db := testutil.Database(t)
	ctx := context.Background()
	if e := db.ImportCatalog(ctx, seed.Catalog); e != nil {
		t.Fatal(e)
	}
	a, e := db.CreateUser(ctx, "limit_a", "甲", "unused", "player")
	if e != nil {
		t.Fatal(e)
	}
	b, e := db.CreateUser(ctx, "limit_b", "乙", "unused", "player")
	if e != nil {
		t.Fatal(e)
	}
	s := New(db, 1, 1, slog.New(slog.NewTextHandler(io.Discard, nil)))
	defer s.Close()
	v, e := s.Create(ctx, a, game.RandomID())
	if e != nil {
		t.Fatal(e)
	}
	if _, e = s.Create(ctx, b, game.RandomID()); !errors.Is(e, ErrLimit) {
		t.Fatal("room limit ignored", e)
	}
	first, e := s.Subscribe(ctx, v.Code, a.ID, "a")
	if e != nil {
		t.Fatal(e)
	}
	for len(first.Views) > 0 {
		<-first.Views
	}
	v, e = s.Room(ctx, v.Code, a.ID)
	if e != nil {
		t.Fatal(e)
	}
	ack, e := s.Execute(ctx, b, v.Code, game.Command{ID: game.RandomID(), Kind: "join", Version: v.Version})
	if e != nil {
		t.Fatal(e)
	}
	if _, e = s.Subscribe(ctx, v.Code, b.ID, "b"); !errors.Is(e, ErrLimit) {
		t.Fatal("connection limit ignored", e)
	}
	// Abort a real commit with a DB trigger: no state change and no broadcast is allowed.
	_, e = db.Pool.Exec(ctx, "CREATE FUNCTION reject_room_save() RETURNS trigger LANGUAGE plpgsql AS $$ BEGIN RAISE EXCEPTION 'test failure'; END $$; CREATE TRIGGER reject_save BEFORE UPDATE ON game_rooms FOR EACH ROW EXECUTE FUNCTION reject_room_save()")
	if e != nil {
		t.Fatal(e)
	}
	for len(first.Views) > 0 {
		<-first.Views
	}
	before := ack.View.Version
	if _, e = s.Execute(ctx, b, v.Code, game.Command{ID: game.RandomID(), Kind: "leave", Version: before}); e == nil {
		t.Fatal("accepted failed commit")
	}
	after, e := s.Room(ctx, v.Code, b.ID)
	if e != nil || after.Version != before || after.Members[1].Ready {
		t.Fatal("rollback lost")
	}
	if len(first.Views) != 0 {
		t.Fatal("broadcast uncommitted state")
	}
}

func TestCompletedMatchResultCommittedOnceAndRetained(t *testing.T) {
	db := testutil.Database(t)
	ctx := context.Background()
	if err := db.ImportCatalog(ctx, seed.Catalog); err != nil {
		t.Fatal(err)
	}
	users := []store.User{}
	for _, name := range []string{"result_a", "result_b", "result_c", "result_d", "result_e"} {
		u, e := db.CreateUser(ctx, name, name, "unused", "player")
		if e != nil {
			t.Fatal(e)
		}
		users = append(users, u)
	}
	s := New(db, 2, 5, slog.New(slog.NewTextHandler(io.Discard, nil)))
	defer s.Close()
	v, e := s.Create(ctx, users[0], game.RandomID())
	if e != nil {
		t.Fatal(e)
	}
	// Set up a near-finished match only inside this isolated test schema.
	var roomID, matchID, cardID string
	_, e = s.transaction(ctx, func(tx pgx.Tx) (*game.Room, error) {
		r, e := s.load(ctx, tx, v.Code)
		if e != nil {
			return nil, e
		}
		for i, u := range users {
			r.Members[i] = &game.Member{UserID: u.ID, UID: u.UID, Nickname: u.Nickname, Seat: i, CharID: r.Characters[i].ID, Ready: true, Alive: true}
		}
		r.Prepare()
		for i, p := range r.Members {
			p.CharID, p.Ready, p.Confirmed = r.Characters[i].ID, true, true
		}
		if e = r.Apply(0, game.Command{Kind: "start"}, time.Now()); e != nil {
			return nil, e
		}
		r.Turn = 0
		r.Members[0].Role = "agent"
		r.Members[1].Role = "commander"
		r.Members[1].HP = 1
		r.Members[1].Hand = []game.Card{}
		for i := 2; i < 5; i++ {
			r.Members[i].Alive = false
			r.Members[i].Role = "rebel"
		}
		cardID = game.RandomID()
		r.Members[0].Hand = []game.Card{{ID: cardID, Kind: "sha", Suit: "spade", Rank: 1}}
		r.ShaUsed = false
		r.Version++
		roomID = r.ID
		matchID = r.MatchID
		return r, s.save(ctx, tx, r)
	})
	if e != nil {
		t.Fatal(e)
	}
	view, e := s.Room(ctx, v.Code, users[0].ID)
	if e != nil {
		t.Fatal(e)
	}
	ack, e := s.Execute(ctx, users[0], v.Code, game.Command{ID: game.RandomID(), Kind: "play", CardID: cardID, Target: 1, Version: view.Version, MatchID: matchID})
	if e != nil {
		t.Fatal(e)
	}
	var last game.Command
	var actor store.User
	for ack.View.Prompt != nil || ack.View.Decision != nil {
		responder, promptID := 0, ""
		if q := ack.View.Prompt; q != nil {
			responder, promptID = q.Responder, q.ID
		}
		if q := ack.View.Decision; q != nil {
			responder, promptID = q.Responder, q.ID
		}
		actor = users[responder]
		last = game.Command{ID: game.RandomID(), Kind: "pass", Version: ack.View.Version, MatchID: matchID, PromptID: promptID}
		ack, e = s.Execute(ctx, actor, v.Code, last)
		if e != nil {
			t.Fatal(e)
		}
	}
	if ack.View.Status != "finished" || ack.View.Result != "agent" {
		t.Fatal("match did not finish")
	}
	replay, e := s.Execute(ctx, actor, v.Code, last)
	if e != nil || !replay.Duplicate {
		t.Fatal("final command not idempotent", e)
	}
	var count int
	var result string
	if e = db.Pool.QueryRow(ctx, "SELECT count(*),min(result) FROM game_results WHERE match_id=$1", matchID).Scan(&count, &result); e != nil || count != 1 || result != "agent" {
		t.Fatal("result not saved exactly once", e)
	}
	if _, e = db.Pool.Exec(ctx, "DELETE FROM game_rooms WHERE id=$1", roomID); e != nil {
		t.Fatal(e)
	}
	if e = db.Pool.QueryRow(ctx, "SELECT count(*) FROM game_results WHERE match_id=$1", matchID).Scan(&count); e != nil || count != 1 {
		t.Fatal("historical result removed with room", e)
	}
}
