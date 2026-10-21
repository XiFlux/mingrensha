// Package testutil creates isolated schemas only in an explicitly supplied test database.
package testutil

import (
	"context"
	"crypto/sha256"
	"encoding/hex"
	"net/url"
	"os"
	"strings"
	"testing"

	"github.com/jackc/pgx/v5"
	"mingrensha/backend/internal/store"
	"mingrensha/backend/migrations"
)

func Database(t *testing.T) *store.Store {
	return database(t, 0)
}

func LegacyDatabase(t *testing.T) *store.Store    { return database(t, 3) }
func PreSocialDatabase(t *testing.T) *store.Store { return database(t, 4) }

func database(t *testing.T, version int) *store.Store {
	t.Helper()
	dsn := os.Getenv("TEST_DATABASE_URL")
	if dsn == "" {
		t.Skip("set TEST_DATABASE_URL to run PostgreSQL integration tests")
	}
	ctx := context.Background()
	conn, err := pgx.Connect(ctx, dsn)
	if err != nil {
		t.Fatal(err)
	}
	id, err := store.ID()
	if err != nil {
		t.Fatal(err)
	}
	schema := "mrs_test_" + strings.ReplaceAll(id, "-", "")
	if _, err = conn.Exec(ctx, "CREATE SCHEMA "+pgx.Identifier{schema}.Sanitize()); err != nil {
		t.Fatal(err)
	}
	u, err := url.Parse(dsn)
	if err != nil {
		t.Fatal(err)
	}
	q := u.Query()
	q.Set("search_path", schema)
	u.RawQuery = q.Encode()
	s, err := store.Open(ctx, u.String())
	if err != nil {
		t.Fatal(err)
	}
	t.Cleanup(func() {
		s.Pool.Close()
		if _, err := conn.Exec(context.Background(), "DROP SCHEMA "+pgx.Identifier{schema}.Sanitize()+" CASCADE"); err != nil {
			t.Error(err)
		}
		_ = conn.Close(context.Background())
	})
	if version == 0 {
		if err = s.Migrate(ctx); err != nil {
			t.Fatal(err)
		}
	} else {
		if _, err = s.Pool.Exec(ctx, "CREATE TABLE schema_migrations(name text PRIMARY KEY,checksum text NOT NULL,applied_at timestamptz NOT NULL DEFAULT now())"); err != nil {
			t.Fatal(err)
		}
		for _, name := range []string{"001_foundation.sql", "002_content_management.sql", "003_asset_files.sql", "004_single_administrator.sql"}[:version] {
			data, e := migrations.Files.ReadFile(name)
			if e != nil {
				t.Fatal(e)
			}
			if _, e = s.Pool.Exec(ctx, string(data)); e != nil {
				t.Fatal(e)
			}
			sum := sha256.Sum256(data)
			if _, e = s.Pool.Exec(ctx, "INSERT INTO schema_migrations(name,checksum) VALUES($1,$2)", name, hex.EncodeToString(sum[:])); e != nil {
				t.Fatal(e)
			}
		}
	}
	return s
}
