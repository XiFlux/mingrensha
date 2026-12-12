package online

import (
	"context"
	"errors"
	"io"
	"log/slog"
	"sync"
	"testing"
	"time"

	"mingrensha/backend/internal/game"
	"mingrensha/backend/internal/store"
	"mingrensha/backend/internal/testutil"
	"mingrensha/backend/seed"
)

func TestRoomWaitersRespectCancellationAndClose(t *testing.T) {
	s := New(nil, 2, 2, nil)
	ctx, cancel := context.WithTimeout(t.Context(), 2*time.Second)
	defer cancel()
	unlock, err := s.lockRoom(ctx, "100001")
	if err != nil {
		t.Fatal(err)
	}
	other, err := s.lockRoom(ctx, "100002")
	if err != nil {
		t.Fatal(err)
	}
	other()
	canceled, stop := context.WithCancel(ctx)
	stop()
	if _, err = s.lockRoom(canceled, "100001"); !errors.Is(err, context.Canceled) {
		t.Fatal("same-room waiter ignored cancellation", err)
	}
	result := make(chan error, 1)
	go func() { _, err := s.lockRoom(ctx, "100001"); result <- err }()
	s.Close()
	if err = <-result; !errors.Is(err, ErrLimit) {
		t.Fatal("waiter survived shutdown", err)
	}
	unlock()
	if len(s.locks) != 0 {
		t.Fatal("released room locks retained")
	}
}

func TestPendingStreamCountsAgainstCapacityAndCanBeRevoked(t *testing.T) {
	s := New(nil, 2, 1, nil)
	defer s.Close()
	first := &Subscription{User: "one", Token: "A"}
	other := &Subscription{User: "two", Token: "B"}
	if err := s.reserve(first); err != nil {
		t.Fatal(err)
	}
	if err := s.reserve(other); !errors.Is(err, ErrLimit) {
		t.Fatal("lost reserved capacity", err)
	}
	s.Revoke(first.User, first.Token)
	if err := s.install(first, "room", nil); !errors.Is(err, ErrUnauthenticated) {
		t.Fatal("revoked stream installed", err)
	}
	if err := s.reserve(other); err != nil {
		t.Fatal("reservation leaked", err)
	}
	if err := s.install(other, "room", ErrMissing); !errors.Is(err, ErrMissing) || len(s.opening) != 0 {
		t.Fatal("failed open retained", err)
	}
}

func TestWakeHintsAreConservative(t *testing.T) {
	s := New(nil, 2, 2, nil)
	defer s.Close()
	user := &game.Member{UserID: "a"}
	r := &game.Room{ID: "first", Code: "100001", Status: "waiting", Version: 1, PreparationFlow: 2, Preparation: "choosing", Members: []*game.Member{user, {Bot: true}}, Draft: &game.SalonDraft{}, Deadline: 500}
	s.subs[user.UserID] = &Subscription{User: user.UserID, Code: r.Code, roomID: r.ID}
	s.remember([]roomWake{nextWake(r, "123")})
	if s.due(r.Code, r.ID, "123", 1, 499) || !s.due(r.Code, r.ID, "123", 1, 500) {
		t.Fatal("draft was either polled too early or missed at expiry")
	}
	if !s.due(r.Code, "reused", "123", 1, 499) || !s.due(r.Code, r.ID, "124", 1, 499) || !s.due(r.Code, r.ID, "123", 2, 499) {
		t.Fatal("stale schedule used for another row revision")
	}
	delete(s.subs, user.UserID)
	if !s.due(r.Code, r.ID, "123", 1, 499) {
		t.Fatal("missing subscriber was skipped")
	}
	user.OfflineAt = 10
	r.Deadline = 9999999
	if w := nextWake(r, "123"); w.at != 10+game.Grace.Milliseconds() {
		t.Fatal("reconnect deadline did not win", w.at)
	}
	user.OfflineAt = 0
	r.Status = "playing"
	if nextWake(r, "123").at != 0 {
		t.Fatal("legacy play must be checked every tick")
	}
	r.Status = "closed"
	s.remember([]roomWake{nextWake(r, "124")})
	if len(s.wakes) != 0 {
		t.Fatal("closed room retained")
	}
}

// Each integration test uses a fresh, disposable PostgreSQL schema.
func concurrentRoomFixture(t *testing.T) (*Service, []store.User) {
	t.Helper()
	db := testutil.Database(t)
	if err := db.ImportCatalog(t.Context(), seed.Catalog); err != nil {
		t.Fatal(err)
	}
	s := New(db, 2, 2, slog.New(slog.NewTextHandler(io.Discard, nil)))
	t.Cleanup(s.Close)
	var users []store.User
	for _, name := range []string{"table_one", "table_two", "joining_guest"} {
		u, err := db.CreateUser(t.Context(), name, name, "test-only", "player")
		if err != nil {
			t.Fatal(err)
		}
		users = append(users, u)
	}
	return s, users
}

func createConcurrentRoom(t *testing.T, s *Service, u store.User) game.View {
	t.Helper()
	v, err := s.Create(t.Context(), u, game.RandomID(), CreateOptions{Mode: "team4", SalonRules: true})
	if err != nil {
		t.Fatal(err)
	}
	return v
}

func TestLockedTableDoesNotBlockPeerOrDueTick(t *testing.T) {
	s, users := concurrentRoomFixture(t)
	a := createConcurrentRoom(t, s, users[0])
	b := createConcurrentRoom(t, s, users[1])
	ctx, cancel := context.WithTimeout(t.Context(), 2*time.Second)
	defer cancel()

	// An external update can change the snapshot without changing the version.
	age := time.Now().Add(-2 * game.Grace).UnixMilli()
	if _, err := s.store.Pool.Exec(ctx, "UPDATE game_rooms SET snapshot=jsonb_set(snapshot,'{members,0,offlineAt}',to_jsonb($1::bigint))", age); err != nil {
		t.Fatal(err)
	}
	tx, err := s.store.Pool.Begin(ctx)
	if err != nil {
		t.Fatal(err)
	}
	defer tx.Rollback(context.Background())
	if err = lockCapacity(ctx, tx); err != nil {
		t.Fatal(err)
	}
	if _, err = tx.Exec(ctx, "SELECT id FROM game_rooms WHERE code=$1 FOR UPDATE", a.Code); err != nil {
		t.Fatal(err)
	}
	if _, err = s.Room(ctx, a.Code, users[0].ID); err != nil {
		t.Fatal("snapshot read waited on writer", err)
	}
	if _, err = s.Execute(ctx, users[1], b.Code, game.Command{ID: game.RandomID(), Version: b.Version, Kind: "ready"}); err != nil {
		t.Fatal("unrelated command blocked", err)
	}
	if err = s.tick(ctx, false); err != nil {
		t.Fatal(err)
	}
	if code, err := s.Current(ctx, users[1].ID); err != nil || code != "" {
		t.Fatal("unlocked table did not expire", err)
	}
	if code, err := s.Current(ctx, users[0].ID); err != nil || code != a.Code {
		t.Fatal("locked room lost", err)
	}
	if err = tx.Rollback(ctx); err != nil {
		t.Fatal(err)
	}
	if err = s.tick(ctx, false); err != nil {
		t.Fatal(err)
	}
	if code, err := s.Current(ctx, users[0].ID); err != nil || code != "" {
		t.Fatal("skipped room was not retried", err)
	}
}

func TestConcurrentCrossRoomJoinTakesExactlyOneSeat(t *testing.T) {
	s, users := concurrentRoomFixture(t)
	a := createConcurrentRoom(t, s, users[0])
	b := createConcurrentRoom(t, s, users[1])
	var workers sync.WaitGroup
	begin := make(chan struct{})
	results := make(chan error, 2)
	for _, v := range []game.View{a, b} {
		workers.Go(func() {
			<-begin
			_, err := s.Execute(t.Context(), users[2], v.Code, game.Command{ID: game.RandomID(), Kind: "join", Version: v.Version})
			results <- err
		})
	}
	close(begin)
	workers.Wait()
	close(results)
	conflicts := 0
	for err := range results {
		if errors.Is(err, ErrMembership) {
			conflicts++
		} else if err != nil {
			t.Fatal(err)
		}
	}
	if conflicts != 1 {
		t.Fatalf("expected one membership conflict, got %d", conflicts)
	}
	winner, err := s.Current(t.Context(), users[2].ID)
	if err != nil || winner == "" {
		t.Fatal("winning seat missing", err)
	}
	for i, v := range []game.View{a, b} {
		got, e := s.Room(t.Context(), v.Code, users[i].ID)
		if e != nil {
			t.Fatal(e)
		}
		want := v.Version
		if winner == v.Code {
			want++
		}
		if got.Version != want || len(got.Members) != 1+int(want-v.Version) {
			t.Fatal("losing transaction partially persisted")
		}
	}
}

func TestReplaceOnlineStreamPreservesVersionAndPeerCommand(t *testing.T) {
	s, users := concurrentRoomFixture(t)
	v := createConcurrentRoom(t, s, users[0])
	ctx := t.Context()
	host, err := s.Subscribe(ctx, v.Code, users[0].ID, "host")
	if err != nil {
		t.Fatal(err)
	}
	v = <-host.Views
	join, err := s.Execute(ctx, users[1], v.Code, game.Command{ID: game.RandomID(), Kind: "join", Version: v.Version})
	if err != nil || len(join.View.SalonCharacters) == 0 {
		t.Fatal("incomplete join response", err)
	}
	<-host.Views
	old, err := s.Subscribe(ctx, v.Code, users[1].ID, "old")
	if err != nil {
		t.Fatal(err)
	}
	<-old.Views
	before := <-host.Views
	fresh, err := s.Subscribe(ctx, v.Code, users[1].ID, "fresh")
	if err != nil {
		t.Fatal(err)
	}
	if _, ok := <-old.Views; ok || old.Reason != "replaced" {
		t.Fatal("old stream survived")
	}
	s.Unsubscribe(ctx, old)
	got := <-fresh.Views
	if got.Version != before.Version || len(got.SalonCharacters) == 0 || len(got.SalonBaseRules) == 0 || len(host.Views) != 0 {
		t.Fatal("transport-only replacement affected peers or omitted the new catalog")
	}
	cmd := game.Command{ID: game.RandomID(), Kind: "ready", Version: before.Version}
	ack, err := s.Execute(ctx, users[0], v.Code, cmd)
	if err != nil {
		t.Fatal("peer received a spurious version conflict", err)
	}
	self, peer := <-host.Views, <-fresh.Views
	if ack.View.Version != before.Version+1 || self.Self != 0 || peer.Self != 1 || self.Version != ack.View.Version || peer.Version != ack.View.Version || ack.View.SalonCharacters != nil || self.SalonCharacters != nil {
		t.Fatal("incorrect personal projections or versions")
	}
	s.Revoke(users[1].ID, "fresh")
	if err = s.tick(ctx, false); err != nil {
		t.Fatal(err)
	}
	if len(host.Views) != 1 {
		t.Fatal("missed disconnect")
	}
	gone := <-host.Views
	if gone.Members[1].Online || gone.Version != self.Version+1 {
		t.Fatal("disconnect was not persisted exactly once")
	}
}
