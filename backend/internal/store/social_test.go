package store_test

import (
	"context"
	"errors"
	"fmt"
	"regexp"
	"sync"
	"testing"
	"time"

	"mingrensha/backend/internal/auth"
	"mingrensha/backend/internal/store"
	"mingrensha/backend/internal/testutil"
)

func TestUIDBackfillPreservesAccountsSessionsAndAdministrator(t *testing.T) {
	s := testutil.PreSocialDatabase(t)
	ctx := context.Background()
	owner := legacyUser(t, s, "existing_owner", "system_admin")
	player := legacyUser(t, s, "existing_player", "player")
	if err := s.NewSession(ctx, player, "legacy-hash", auth.TokenHash("existing-session"), time.Now().Add(time.Hour)); err != nil {
		t.Fatal(err)
	}
	if err := s.Migrate(ctx); err != nil {
		t.Fatal(err)
	}
	u, err := s.UserByName(ctx, "existing_owner")
	if err != nil || u.ID != owner || u.PasswordHash != "legacy-hash" || !regexp.MustCompile(`^[1-9][0-9]{7}$`).MatchString(u.UID) {
		t.Fatal("old owner changed", u, err)
	}
	p, err := s.SessionUser(ctx, auth.TokenHash("existing-session"))
	if err != nil || p.ID != player || p.UID == u.UID {
		t.Fatal("old player session lost", err)
	}
	if err = s.Migrate(ctx); err != nil {
		t.Fatal(err)
	}
	again, err := s.UserByName(ctx, "existing_player")
	if err != nil || again.UID != p.UID {
		t.Fatal("UID changed after repeat migration", err)
	}
	if _, err = s.Pool.Exec(ctx, "UPDATE users SET uid='12345678' WHERE id=$1", player); err == nil {
		t.Fatal("UID replacement accepted")
	}
}

func TestUIDConcurrentRegistrationAndFriendshipTransitions(t *testing.T) {
	s := testutil.Database(t)
	ctx := context.Background()
	const count = 60
	var wg sync.WaitGroup
	results := make(chan store.User, count)
	errs := make(chan error, count)
	for i := 0; i < count; i++ {
		wg.Add(1)
		go func(i int) {
			defer wg.Done()
			u, e := s.CreateUser(ctx, fmt.Sprintf("social_%d", i), "同名玩家", "hash", "player")
			if e != nil {
				errs <- e
			} else {
				results <- u
			}
		}(i)
	}
	wg.Wait()
	close(results)
	close(errs)
	for e := range errs {
		t.Fatal(e)
	}
	seen := map[string]bool{}
	users := []store.User{}
	for u := range results {
		if seen[u.UID] || !regexp.MustCompile(`^[1-9][0-9]{7}$`).MatchString(u.UID) {
			t.Fatal("invalid or repeated UID", u.UID)
		}
		seen[u.UID] = true
		users = append(users, u)
	}
	a, b, c := users[0], users[1], users[2]
	matches, total, err := s.SearchPlayers(ctx, a.ID, "nickname", "同名玩家", 20, 20)
	if err != nil || total != count || len(matches) != 20 {
		t.Fatal("duplicate nickname pagination", total, len(matches), err)
	}
	for _, p := range matches {
		if p.UID == "" {
			t.Fatal("missing disambiguating UID")
		}
	}
	// Crossed requests remain pending until the recipient explicitly accepts.
	rels := make(chan string, 2)
	for _, pair := range [][2]store.User{{a, b}, {b, a}} {
		wg.Add(1)
		go func(pair [2]store.User) {
			defer wg.Done()
			rel, e := s.FriendAction(ctx, pair[0].ID, pair[1].UID, "request")
			if e != nil {
				t.Error(e)
			}
			rels <- rel
		}(pair)
	}
	wg.Wait()
	close(rels)
	for rel := range rels {
		if rel != "incoming" && rel != "outgoing" {
			t.Fatal("request auto accepted", rel)
		}
	}
	search, _, err := s.SearchPlayers(ctx, a.ID, "uid", b.UID, 20, 0)
	if err != nil {
		t.Fatal(err)
	}
	sender, recipient := a, b
	if search[0].Relationship == "incoming" {
		sender, recipient = b, a
	}
	if _, err = s.FriendAction(ctx, sender.ID, recipient.UID, "accept"); !errors.Is(err, store.ErrFriendAction) {
		t.Fatal("sender accepted their own request", err)
	}
	if _, err = s.FriendAction(ctx, c.ID, sender.UID, "accept"); !errors.Is(err, store.ErrFriendAction) {
		t.Fatal("unrelated player accepted", err)
	}
	if rel, err := s.FriendAction(ctx, recipient.ID, sender.UID, "accept"); err != nil || rel != "friends" {
		t.Fatal(rel, err)
	}
	for _, pair := range [][2]store.User{{a, b}, {b, a}} {
		items, total, err := s.Friends(ctx, pair[0].ID, "accepted", 20, 0)
		if err != nil || total != 1 || items[0].UID != pair[1].UID {
			t.Fatal("friendship is not mutual", err)
		}
	}
	if _, err = s.FriendAction(ctx, a.ID, b.UID, "remove"); err != nil {
		t.Fatal(err)
	}
	if _, err = s.FriendAction(ctx, a.ID, b.UID, "request"); err != nil {
		t.Fatal(err)
	}
	if _, err = s.FriendAction(ctx, b.ID, a.UID, "reject"); err != nil {
		t.Fatal(err)
	}
	if _, err = s.FriendAction(ctx, a.ID, b.UID, "request"); err != nil {
		t.Fatal(err)
	}
	if _, err = s.FriendAction(ctx, a.ID, b.UID, "cancel"); err != nil {
		t.Fatal(err)
	}
	if _, err = s.FriendAction(ctx, a.ID, a.UID, "request"); !errors.Is(err, store.ErrNotFound) {
		t.Fatal("self request accepted", err)
	}
	if _, err = s.Pool.Exec(ctx, "UPDATE users SET status='banned' WHERE id=$1", b.ID); err != nil {
		t.Fatal(err)
	}
	if _, err = s.PlayerCard(ctx, b.UID); !errors.Is(err, store.ErrNotFound) {
		t.Fatal("banned profile visible", err)
	}
	if _, err = s.FriendAction(ctx, a.ID, b.UID, "request"); !errors.Is(err, store.ErrNotFound) {
		t.Fatal("banned target accepted request", err)
	}
}
