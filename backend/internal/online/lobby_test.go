package online

import (
	"context"
	"encoding/json"
	"errors"
	"io"
	"log/slog"
	"mingrensha/backend/internal/game"
	"mingrensha/backend/internal/store"
	"mingrensha/backend/internal/testutil"
	"mingrensha/backend/seed"
	"strings"
	"testing"
)

func TestPasswordRoomsListingAndCredentialIsolation(t *testing.T) {
	db := testutil.Database(t)
	ctx := context.Background()
	if err := db.ImportCatalog(ctx, seed.Catalog); err != nil {
		t.Fatal(err)
	}
	users := []store.User{}
	for _, name := range []string{"lobby_owner", "lobby_guest", "private_owner"} {
		u, err := db.CreateUser(ctx, name, name, "unused", "player")
		if err != nil {
			t.Fatal(err)
		}
		users = append(users, u)
	}
	s := New(db, 20, 100, slog.New(slog.NewTextHandler(io.Discard, nil)))
	defer s.Close()
	password := "test-room-secret"
	v, err := s.Create(ctx, users[0], game.RandomID(), CreateOptions{Password: password})
	if err != nil {
		t.Fatal(err)
	}
	private, err := s.Create(ctx, users[2], game.RandomID(), CreateOptions{Private: true})
	if err != nil {
		t.Fatal(err)
	}
	list, err := s.List(ctx)
	if err != nil || len(list) != 1 || list[0].Code != v.Code || !list[0].HasPassword || list[0].Members != 1 {
		t.Fatal("incorrect public listing", err)
	}
	raw, _ := json.Marshal(list)
	text := string(raw)
	for _, secret := range []string{password, "password_hash", "userId", "uid", "role", users[0].ID, private.Code} {
		if strings.Contains(text, secret) {
			t.Fatal("listing leaked private data", secret)
		}
	}
	preview, err := s.Preview(ctx, v.Code)
	if err != nil || preview["hasPassword"] != true {
		t.Fatal("missing password hint")
	}
	cmd := game.Command{ID: game.RandomID(), Kind: "join", Version: v.Version}
	for _, attempt := range []string{"", "incorrect"} {
		if _, err = s.Execute(ctx, users[1], v.Code, cmd, attempt); !errors.Is(err, ErrPassword) {
			t.Fatal("accepted missing/wrong password", err)
		}
	}
	unchanged, _ := s.Room(ctx, v.Code, users[0].ID)
	if unchanged.Version != v.Version || len(unchanged.Members) != 1 {
		t.Fatal("password rejection mutated room")
	}
	ack, err := s.Execute(ctx, users[1], v.Code, cmd, password)
	if err != nil || ack.View.Self != 1 {
		t.Fatal("correct password rejected", err)
	}
	retry, err := s.Execute(ctx, users[1], v.Code, cmd, password)
	if err != nil || !retry.Duplicate {
		t.Fatal("password join not idempotent", err)
	}
	var encoded, snapshot, receipt string
	if err = db.Pool.QueryRow(ctx, "SELECT password_hash,snapshot::text FROM game_rooms WHERE code=$1", v.Code).Scan(&encoded, &snapshot); err != nil {
		t.Fatal(err)
	}
	if encoded == password || !strings.HasPrefix(encoded, "$argon2id$") || strings.Contains(snapshot, password) || strings.Contains(snapshot, encoded) {
		t.Fatal("credential leaked into snapshot")
	}
	if err = db.Pool.QueryRow(ctx, "SELECT payload_hash FROM game_commands WHERE actor=$1", users[1].ID).Scan(&receipt); err != nil {
		t.Fatal(err)
	}
	if strings.Contains(receipt, password) {
		t.Fatal("credential leaked into receipt")
	}
	restored := New(db, 20, 100, slog.New(slog.NewTextHandler(io.Discard, nil)))
	defer restored.Close()
	if err = restored.Initialize(ctx); err != nil {
		t.Fatal(err)
	}
	if _, err = restored.Execute(ctx, users[1], v.Code, cmd, "wrong"); !errors.Is(err, ErrPassword) {
		t.Fatal("restart lost password protection", err)
	}
}
