package store_test

import (
	"context"
	"encoding/json"
	"errors"
	"sync"
	"testing"
	"time"

	"mingrensha/backend/internal/auth"
	"mingrensha/backend/internal/store"
	"mingrensha/backend/internal/testutil"
	"mingrensha/backend/seed"
)

func TestMigrationAndImmutableSeed(t *testing.T) {
	s := testutil.Database(t)
	ctx := context.Background()
	if err := s.Migrate(ctx); err != nil {
		t.Fatal(err)
	}
	if err := s.ImportCatalog(ctx, seed.Catalog); err != nil {
		t.Fatal(err)
	}
	if err := s.ImportCatalog(ctx, seed.Catalog); err != nil {
		t.Fatal(err)
	}
	var doc map[string]any
	if err := json.Unmarshal(seed.Catalog, &doc); err != nil {
		t.Fatal(err)
	}
	doc["changed"] = true
	modified, _ := json.Marshal(doc)
	if err := s.ImportCatalog(ctx, modified); err == nil {
		t.Fatal("overwrote an immutable release")
	}
	_, id, err := s.Catalog(ctx)
	if err != nil || id != doc["id"] {
		t.Fatal("lost catalog pointer", err)
	}
	if _, err = s.Pool.Exec(ctx, "UPDATE schema_migrations SET checksum='changed'"); err != nil {
		t.Fatal(err)
	}
	if err = s.Migrate(ctx); err == nil {
		t.Fatal("accepted edited migration")
	}
}

func TestFinalAdminAndCredentialRotation(t *testing.T) {
	s := testutil.Database(t)
	ctx := context.Background()
	hash, err := auth.HashPassword("integration-password")
	if err != nil {
		t.Fatal(err)
	}
	u1, err := s.CreateUser(ctx, "admin_one", "一号", hash, "system_admin")
	if err != nil {
		t.Fatal(err)
	}
	u2, err := s.CreateUser(ctx, "admin_two", "二号", hash, "system_admin")
	if err != nil {
		t.Fatal(err)
	}
	role := "player"
	var wg sync.WaitGroup
	results := make(chan error, 2)
	for _, u := range []store.User{u1, u2} {
		wg.Add(1)
		go func(u store.User) {
			defer wg.Done()
			_, err := s.UpdateUser(ctx, u.ID, u.ID, store.UserPatch{Role: &role, Reason: "concurrent demotion test"})
			results <- err
		}(u)
	}
	wg.Wait()
	close(results)
	var passed, protected int
	for err := range results {
		if err == nil {
			passed++
		} else if errors.Is(err, store.ErrLastAdmin) {
			protected++
		} else {
			t.Fatal(err)
		}
	}
	if passed != 1 || protected != 1 {
		t.Fatalf("passed=%d protected=%d", passed, protected)
	}
	player, err := s.CreateUser(ctx, "player_one", "玩家", hash, "player")
	if err != nil {
		t.Fatal(err)
	}
	if err = s.NewSession(ctx, player.ID, hash, auth.TokenHash("old-session"), time.Now().Add(time.Hour)); err != nil {
		t.Fatal(err)
	}
	if err = s.ChangePassword(ctx, player.ID, hash, "replacement-hash"); err != nil {
		t.Fatal(err)
	}
	if _, err = s.SessionUser(ctx, auth.TokenHash("old-session")); !errors.Is(err, store.ErrNotFound) {
		t.Fatal("old session survived password change", err)
	}
	if err = s.NewSession(ctx, player.ID, hash, auth.TokenHash("stale-login"), time.Now().Add(time.Hour)); !errors.Is(err, store.ErrConflict) {
		t.Fatal("stale verified password created a new session", err)
	}
}
