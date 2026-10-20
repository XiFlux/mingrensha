package store_test

import (
	"context"
	"encoding/json"
	"errors"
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

func TestCredentialRotation(t *testing.T) {
	s := testutil.Database(t)
	ctx := context.Background()
	hash, err := auth.HashPassword("integration-password")
	if err != nil {
		t.Fatal(err)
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
