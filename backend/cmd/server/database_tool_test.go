package main

import (
	"context"
	"net/url"
	"os"
	"strings"
	"testing"

	"github.com/jackc/pgx/v5"
	"mingrensha/backend/internal/config"
	"mingrensha/backend/internal/store"
)

func TestBackupRestoreInDedicatedDatabase(t *testing.T) {
	dsn := os.Getenv("TEST_DATABASE_URL")
	if dsn == "" {
		t.Skip("set TEST_DATABASE_URL and PG_DUMP_BIN/PG_RESTORE_BIN for the dedicated-database roundtrip")
	}
	ctx := context.Background()
	owner, err := pgx.Connect(ctx, dsn)
	if err != nil {
		t.Fatal(err)
	}
	defer owner.Close(ctx)
	id, err := store.ID()
	if err != nil {
		t.Fatal(err)
	}
	database := "mrs_backup_" + strings.ReplaceAll(id, "-", "")
	if _, err = owner.Exec(ctx, "CREATE DATABASE "+pgx.Identifier{database}.Sanitize()+" TEMPLATE template0"); err != nil {
		t.Fatal(err)
	}
	defer func() {
		if _, err := owner.Exec(ctx, "DROP DATABASE "+pgx.Identifier{database}.Sanitize()); err != nil {
			t.Error(err)
		}
	}()
	u, err := url.Parse(dsn)
	if err != nil {
		t.Fatal(err)
	}
	u.Path = "/" + database
	u.RawQuery = "sslmode=disable"
	c := config.Config{DatabaseURL: u.String(), AppRoot: t.TempDir()}
	conn, err := pgx.Connect(ctx, c.DatabaseURL)
	if err != nil {
		t.Fatal(err)
	}
	defer conn.Close(ctx)
	if _, err = conn.Exec(ctx, "CREATE TABLE saved_payload(id integer PRIMARY KEY, value text); INSERT INTO saved_payload VALUES(1,'original')"); err != nil {
		t.Fatal(err)
	}
	if err = databaseTool(ctx, c, "backup", []string{"--file", "backups/roundtrip.dump"}); err != nil {
		t.Fatal(err)
	}
	if _, err = conn.Exec(ctx, "UPDATE saved_payload SET value='changed'"); err != nil {
		t.Fatal(err)
	}
	if err = databaseTool(ctx, c, "restore", []string{"--file", "backups/roundtrip.dump"}); err == nil {
		t.Fatal("restore without explicit confirmation accepted")
	}
	if err = databaseTool(ctx, c, "restore", []string{"--file", "backups/roundtrip.dump", "--confirm-data-loss"}); err != nil {
		t.Fatal(err)
	}
	var value string
	if err = conn.QueryRow(ctx, "SELECT value FROM saved_payload WHERE id=1").Scan(&value); err != nil || value != "original" {
		t.Fatal("backup did not restore original data", err)
	}
	if err = databaseTool(ctx, c, "backup", []string{"--file", "../outside.dump"}); err == nil {
		t.Fatal("backup escaped application directory")
	}
}
