package main

import (
	"bytes"
	"context"
	"flag"
	"fmt"
	"net/url"
	"os"
	"os/exec"
	"path/filepath"
	"strconv"
	"strings"

	"github.com/jackc/pgx/v5/pgconn"
	"mingrensha/backend/internal/config"
)

func databaseTool(ctx context.Context, c config.Config, command string, args []string) error {
	flags := flag.NewFlagSet(command, flag.ContinueOnError)
	flags.SetOutput(os.Stderr)
	path := flags.String("file", "", "backup file inside APP_ROOT")
	confirm := flags.Bool("confirm-data-loss", false, "required for restoring over the configured database")
	if err := flags.Parse(args); err != nil {
		return err
	}
	if flags.NArg() != 0 || *path == "" {
		return fmt.Errorf("use %s --file <path inside APP_ROOT>", command)
	}
	if !filepath.IsAbs(*path) {
		*path = filepath.Join(c.AppRoot, *path)
	}
	rel, err := filepath.Rel(c.AppRoot, *path)
	if err != nil || !filepath.IsLocal(rel) {
		return fmt.Errorf("backup file must be inside APP_ROOT")
	}
	root, err := os.OpenRoot(c.AppRoot)
	if err != nil {
		return fmt.Errorf("cannot open APP_ROOT")
	}
	defer root.Close()
	conn, err := pgconn.ParseConfig(c.DatabaseURL)
	if err != nil {
		return fmt.Errorf("invalid DATABASE_URL")
	}
	u, _ := url.Parse(c.DatabaseURL)
	env := []string{}
	for _, v := range os.Environ() {
		if !strings.HasPrefix(v, "PG") {
			env = append(env, v)
		}
	}
	mode := u.Query().Get("sslmode")
	if mode == "" {
		mode = "prefer"
	}
	env = append(env, "PGHOST="+conn.Host, "PGPORT="+strconv.Itoa(int(conn.Port)), "PGDATABASE="+conn.Database, "PGUSER="+conn.User, "PGPASSWORD="+conn.Password, "PGSSLMODE="+mode, "PGCONNECT_TIMEOUT=5")
	for key, name := range map[string]string{"sslrootcert": "PGSSLROOTCERT", "sslcert": "PGSSLCERT", "sslkey": "PGSSLKEY"} {
		if v := u.Query().Get(key); v != "" {
			env = append(env, name+"="+v)
		}
	}
	tool := os.Getenv("PG_DUMP_BIN")
	if command == "restore" {
		tool = os.Getenv("PG_RESTORE_BIN")
	}
	if tool == "" {
		tool = "pg_dump"
		if command == "restore" {
			tool = "pg_restore"
		}
	}
	binary, err := exec.LookPath(tool)
	if err != nil {
		return fmt.Errorf("%s is required; configure PG_DUMP_BIN/PG_RESTORE_BIN or PATH", command)
	}
	var toolArgs []string
	tmp := rel + ".pending"
	if command == "backup" {
		if _, err = root.Stat(rel); err == nil {
			return fmt.Errorf("backup destination already exists")
		}
		if err = root.MkdirAll(filepath.Dir(rel), 0700); err != nil {
			return err
		}
		f, err := root.OpenFile(tmp, os.O_CREATE|os.O_EXCL|os.O_WRONLY, 0600)
		if err != nil {
			return fmt.Errorf("cannot create backup file")
		}
		f.Close()
		defer root.Remove(tmp)
		toolArgs = []string{"--no-password", "--format=custom", "--file", filepath.Join(c.AppRoot, tmp)}
	} else {
		if !*confirm {
			return fmt.Errorf("restore requires --confirm-data-loss and a stopped application")
		}
		f, err := root.Open(rel)
		if err != nil {
			return fmt.Errorf("backup file cannot be opened")
		}
		f.Close()
		toolArgs = []string{"--no-password", "--clean", "--if-exists", "--exit-on-error", "--no-owner", "--dbname", conn.Database, filepath.Join(c.AppRoot, rel)}
	}
	cmd := exec.CommandContext(ctx, binary, toolArgs...)
	cmd.Env = env
	var stderr bytes.Buffer
	cmd.Stderr = &stderr
	cmd.Stdout = os.Stdout
	if err = cmd.Run(); err != nil {
		message := stderr.String()
		if conn.Password != "" {
			message = strings.ReplaceAll(message, conn.Password, "[redacted]")
		}
		if len(message) > 2000 {
			message = message[:2000]
		}
		return fmt.Errorf("database %s failed: %s", command, strings.TrimSpace(message))
	}
	if command == "backup" {
		return root.Rename(tmp, rel)
	}
	return nil
}
