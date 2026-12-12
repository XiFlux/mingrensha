package online

import (
	"context"
	"errors"
	"fmt"
	"github.com/jackc/pgx/v5/pgconn"
	"io"
	"log/slog"
	"mingrensha/backend/internal/game"
	"mingrensha/backend/internal/store"
	"mingrensha/backend/internal/testutil"
	"mingrensha/backend/seed"
	"testing"
	"time"
)

func TestN01AtomicRecovery(t *testing.T) {
	for _, scenario := range []string{"first-locked", "last-locked", "bad-snapshot", "reject-last-save", "capacity"} {
		t.Run(scenario, func(t *testing.T) {
			db := testutil.Database(t)
			ctx := context.Background()
			check := func(err error) {
				t.Helper()
				if err != nil {
					t.Fatal(err)
				}
			}
			exec := func(q string, a ...any) { t.Helper(); _, e := db.Pool.Exec(ctx, q, a...); check(e) }
			check(db.ImportCatalog(ctx, seed.Catalog))
			log := slog.New(slog.NewTextHandler(io.Discard, nil))
			s := New(db, 20, 100, log)
			var views []game.View
			var users []store.User
			for i, mode := range []string{"identity5", "team4"} {
				name := fmt.Sprintf("n01_%d", i)
				u, e := db.CreateUser(ctx, name, name, "test-only", "player")
				check(e)
				users = append(users, u)
				v, e := s.Create(ctx, u, game.RandomID(), CreateOptions{SalonRules: true, Mode: mode})
				check(e)
				views = append(views, v)
			}
			s.Close()
			exec("UPDATE game_rooms SET snapshot=jsonb_set(snapshot,'{members,0,offlineAt}',to_jsonb($1::bigint))", time.Now().Add(-120*time.Second).UnixMilli())
			exec("UPDATE game_rooms SET updated_at=now()-interval '5 minutes' WHERE code=$1", views[0].Code)
			fingerprint := func() string {
				var digest string
				check(db.Pool.QueryRow(ctx, `SELECT md5((SELECT jsonb_agg(to_jsonb(r) ORDER BY r.id)::text FROM game_rooms r)
    || (SELECT jsonb_agg(to_jsonb(m) ORDER BY m.user_id)::text FROM game_room_members m))`).Scan(&digest))
				return digest
			}
			var want string
			size := 20
			undo := func() {}
			switch scenario {
			case "first-locked", "last-locked":
				want = "enumerate"
				idx := 0
				if scenario == "last-locked" {
					idx = 1
				}
				tx, e := db.Pool.Begin(ctx)
				check(e)
				defer tx.Rollback(ctx)
				_, e = tx.Exec(ctx, "SELECT id FROM game_rooms WHERE code=$1 FOR UPDATE", views[idx].Code)
				check(e)
				undo = func() { check(tx.Rollback(ctx)) }
			case "bad-snapshot":
				want = "load"
				exec("UPDATE game_rooms SET snapshot=jsonb_set(snapshot,'{version}','\"broken\"'::jsonb) WHERE code=$1", views[1].Code)
				undo = func() {
					exec("UPDATE game_rooms SET snapshot=jsonb_set(snapshot,'{version}',to_jsonb(version)) WHERE code=$1", views[1].Code)
				}
			case "reject-last-save":
				want = "save"
				exec(`CREATE FUNCTION reject_second_room() RETURNS trigger LANGUAGE plpgsql AS $$ BEGIN
    IF NEW.snapshot->>'mode'='team4' THEN RAISE EXCEPTION 'fixture failure'; END IF;
    RETURN NEW; END $$;
    CREATE TRIGGER reject_last BEFORE UPDATE ON game_rooms FOR EACH ROW EXECUTE FUNCTION reject_second_room()`)
				undo = func() { exec("DROP TRIGGER reject_last ON game_rooms") }
			case "capacity":
				size = 1
				want = "capacity"
			}
			before := fingerprint()
			candidate := New(db, size, 100, log)
			defer candidate.Close()
			start := time.Now()
			err := candidate.Initialize(ctx)
			var recovery *RecoveryError
			if !errors.As(err, &recovery) || recovery.Stage != want || !candidate.isClosed() {
				t.Fatalf("startup not blocked: %v", err)
			}
			if want == "save" || want == "load" {
				if recovery.Ordinal != 2 {
					t.Fatalf("wrong ordinal %d", recovery.Ordinal)
				}
			}
			if want == "save" {
				var pgErr *pgconn.PgError
				if !errors.As(err, &pgErr) || pgErr.Code != "P0001" {
					t.Fatalf("underlying error lost: %v", err)
				}
			}
			t.Logf("failure blocked in %v: %v", time.Since(start), err)
			check(candidate.tick(ctx, false))
			if _, e := candidate.Subscribe(ctx, views[0].Code, users[0].ID, "test-only"); !errors.Is(e, ErrLimit) {
				t.Fatalf("accepted subscriber after failure: %v", e)
			}
			if fingerprint() != before {
				t.Fatal("failed startup changed durable state")
			}
			undo()
			retry := New(db, 20, 100, log)
			defer retry.Close()
			since := time.Now().UnixMilli()
			check(retry.Initialize(ctx))
			check(retry.tick(ctx, false))
			for i, v := range views {
				current, e := retry.Room(ctx, v.Code, users[i].ID)
				check(e)
				if current.Status != "waiting" || current.Version != v.Version+1 || current.Members[0].ReconnectUntil < since+game.Grace.Milliseconds() {
					t.Fatal("missing grace or wrong version after clean retry")
				}
				sub, e := retry.Subscribe(ctx, v.Code, users[i].ID, "test-only")
				check(e)
				if got := <-sub.Views; got.Self != 0 || !got.Members[0].Online {
					t.Fatal("seat not reconnected")
				}
			}
			t.Log("two room rows and membership preserved after failure; new service restored and reconnected 2/2")
		})
	}
}
