package store_test

import (
	"context"
	"errors"
	"strings"
	"sync"
	"testing"
	"time"

	"mingrensha/backend/internal/auth"
	"mingrensha/backend/internal/store"
	"mingrensha/backend/internal/testutil"
)

func TestSingleAdministratorRaceAndDatabaseProtection(t *testing.T) {
	s := testutil.Database(t)
	ctx := context.Background()
	if required, err := s.SetupRequired(ctx); err != nil || !required {
		t.Fatal("fresh database already initialized", err)
	}
	type result struct {
		user store.User
		err  error
	}
	results := make(chan result, 2)
	var wg sync.WaitGroup
	for _, name := range []string{"owner_one", "owner_two"} {
		wg.Add(1)
		go func(name string) {
			defer wg.Done()
			u, e := s.InitializeAdministrator(ctx, name, "管理员", "test-password-hash")
			results <- result{u, e}
		}(name)
	}
	wg.Wait()
	close(results)
	var owner store.User
	sealed := 0
	for r := range results {
		if r.err == nil {
			owner = r.user
		} else if errors.Is(r.err, store.ErrSetupComplete) {
			sealed++
		} else {
			t.Fatal(r.err)
		}
	}
	if owner.ID == "" || sealed != 1 {
		t.Fatal("concurrent setup created more than one administrator")
	}
	if _, err := s.CreateUser(ctx, "other_owner", "另一个", "hash", "system_admin"); !errors.Is(err, store.ErrSetupComplete) {
		t.Fatal("second administrator accepted", err)
	}
	for _, sql := range []string{
		"DELETE FROM users WHERE role='system_admin'", "UPDATE users SET role='player' WHERE role='system_admin'", "UPDATE users SET status='banned' WHERE role='system_admin'", "UPDATE users SET username='replacement_owner' WHERE role='system_admin'", "TRUNCATE users CASCADE", "DELETE FROM site_administrator", "UPDATE site_administrator SET initialized_at=now()", "TRUNCATE site_administrator CASCADE",
	} {
		if _, err := s.Pool.Exec(ctx, sql); err == nil {
			t.Fatalf("protected administrator mutation accepted: %s", sql)
		}
	}
	role, status, nickname := "player", "banned", "更新后的昵称"
	for _, patch := range []store.UserPatch{{Role: &role, Reason: "test"}, {Status: &status, Reason: "test"}} {
		if _, err := s.UpdateUser(ctx, owner.ID, owner.ID, patch); !errors.Is(err, store.ErrAdministratorProtected) {
			t.Fatal("owner was modified", err)
		}
	}
	if _, err := s.UpdateUser(ctx, owner.ID, owner.ID, store.UserPatch{Nickname: &nickname, Reason: "nickname is editable"}); err != nil {
		t.Fatal(err)
	}
	player, err := s.CreateUser(ctx, "ordinary_player", "玩家", "hash", "player")
	if err != nil {
		t.Fatal(err)
	}
	role = "system_admin"
	if _, err = s.UpdateUser(ctx, owner.ID, player.ID, store.UserPatch{Role: &role, Reason: "test"}); !errors.Is(err, store.ErrAdministratorProtected) {
		t.Fatal("player promoted to administrator", err)
	}
	if err = s.NewSession(ctx, owner.ID, "test-password-hash", auth.TokenHash("old-owner-session"), time.Now().Add(time.Hour)); err != nil {
		t.Fatal(err)
	}
	if err = s.ChangePassword(ctx, owner.ID, "test-password-hash", "replacement-hash"); err != nil {
		t.Fatal(err)
	}
	if _, err = s.SessionUser(ctx, auth.TokenHash("old-owner-session")); !errors.Is(err, store.ErrNotFound) {
		t.Fatal("old administrator session survived", err)
	}
	reopened, err := store.Open(ctx, s.Pool.Config().ConnString())
	if err != nil {
		t.Fatal(err)
	}
	defer reopened.Pool.Close()
	if required, e := reopened.SetupRequired(ctx); e != nil || required {
		t.Fatal("new pool reopened initialization", e)
	}
	if err = reopened.Migrate(ctx); err != nil {
		t.Fatal(err)
	}
	if err = reopened.SelectLegacyAdministrator(ctx, owner.Username); !errors.Is(err, store.ErrSetupComplete) {
		t.Fatal("legacy selection replaced initialized owner", err)
	}
}

func legacyUser(t *testing.T, s *store.Store, name, role string) string {
	t.Helper()
	id, e := store.ID()
	if e != nil {
		t.Fatal(e)
	}
	if _, e = s.Pool.Exec(context.Background(), "INSERT INTO users(id,username,nickname,password_hash,role) VALUES($1,$2,$2,'legacy-hash',$3)", id, name, role); e != nil {
		t.Fatal(e)
	}
	return id
}
func TestLegacyAdministratorIsAdoptedWithoutReset(t *testing.T) {
	s := testutil.LegacyDatabase(t)
	ctx := context.Background()
	owner := legacyUser(t, s, "existing_owner", "system_admin")
	editor := legacyUser(t, s, "old_editor", "content_admin")
	if err := s.NewSession(ctx, editor, "legacy-hash", auth.TokenHash("editor-session"), time.Now().Add(time.Hour)); err != nil {
		t.Fatal(err)
	}
	if err := s.Migrate(ctx); err != nil {
		t.Fatal(err)
	}
	var adopted string
	if err := s.Pool.QueryRow(ctx, "SELECT user_id::text FROM site_administrator").Scan(&adopted); err != nil || adopted != owner {
		t.Fatal("old owner lost", err)
	}
	u, e := s.UserByName(ctx, "existing_owner")
	if e != nil || u.PasswordHash != "legacy-hash" {
		t.Fatal("old credentials were reset", e)
	}
	u, e = s.UserByName(ctx, "old_editor")
	if e != nil || u.Role != "player" {
		t.Fatal("legacy secondary admin privilege retained", e)
	}
	if _, e = s.SessionUser(ctx, auth.TokenHash("editor-session")); !errors.Is(e, store.ErrNotFound) {
		t.Fatal("old editor session retained", e)
	}
}
func TestMultipleLegacyAdministratorsRequireExplicitSelection(t *testing.T) {
	s := testutil.LegacyDatabase(t)
	ctx := context.Background()
	legacyUser(t, s, "legacy_one", "system_admin")
	chosen := legacyUser(t, s, "legacy_two", "system_admin")
	if err := s.Migrate(ctx); err == nil || !strings.Contains(err.Error(), "Multiple legacy administrators") {
		t.Fatal("ambiguous upgrade succeeded", err)
	}
	if err := s.SelectLegacyAdministrator(ctx, "missing_owner"); !errors.Is(err, store.ErrNotFound) {
		t.Fatal(err)
	}
	if err := s.SelectLegacyAdministrator(ctx, "legacy_two"); err != nil {
		t.Fatal(err)
	}
	if err := s.Migrate(ctx); err != nil {
		t.Fatal(err)
	}
	var owner string
	var total int
	if err := s.Pool.QueryRow(ctx, "SELECT user_id::text FROM site_administrator").Scan(&owner); err != nil || owner != chosen {
		t.Fatal("wrong owner", err)
	}
	if err := s.Pool.QueryRow(ctx, "SELECT count(*) FROM users").Scan(&total); err != nil || total != 2 {
		t.Fatal("upgrade deleted an account", err)
	}
}
