package main

import (
	"context"
	"mingrensha/backend/internal/store"
	"mingrensha/backend/internal/testutil"
	"os"
	"strings"
	"testing"
)

func TestRoomsEmptyPreventsDowngradeWithActiveRooms(t *testing.T) {
	db := testutil.Database(t)
	ctx := context.Background()
	t.Setenv("DATABASE_URL", db.Pool.Config().ConnString())
	t.Setenv("APP_ROOT", t.TempDir())
	previous := os.Args
	os.Args = []string{"mingrensha", "rooms-empty"}
	defer func() { os.Args = previous }()
	if err := run(); err != nil {
		t.Fatal("empty database rejected", err)
	}
	u, err := db.CreateUser(ctx, "rollback_player", "牌友", "unused", "player")
	if err != nil {
		t.Fatal(err)
	}
	id, err := store.ID()
	if err != nil {
		t.Fatal(err)
	}
	if _, err = db.Pool.Exec(ctx, "INSERT INTO game_rooms(id,code,creator,version,snapshot,is_public,password_hash) VALUES($1,'123456',$2,1,'{}',false,'test-not-real-hash')", id, u.ID); err != nil {
		t.Fatal(err)
	}
	if err = run(); err == nil || !strings.Contains(err.Error(), "1 rooms remain active") {
		t.Fatal("private protected room ignored", err)
	}
	if _, err = db.Pool.Exec(ctx, "UPDATE game_rooms SET closed=true WHERE id=$1", id); err != nil {
		t.Fatal(err)
	}
	if err = run(); err != nil {
		t.Fatal("closed room prevents downgrade", err)
	}
}
