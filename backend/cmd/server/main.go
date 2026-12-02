package main

import (
	"bufio"
	"context"
	"encoding/json"
	"fmt"
	"io"
	"log/slog"
	"net/http"
	"os"
	"os/signal"
	"path/filepath"
	"runtime"
	"strings"
	"syscall"
	"time"

	"mingrensha/backend/internal/auth"
	"mingrensha/backend/internal/bootstrap"
	"mingrensha/backend/internal/config"
	"mingrensha/backend/internal/httpapi"
	"mingrensha/backend/internal/media"
	"mingrensha/backend/internal/store"
	"mingrensha/backend/seed"
)

func main() {
	if err := run(); err != nil {
		slog.Error("service failed", "error", err)
		os.Exit(1)
	}
}
func run() error {
	log := slog.New(slog.NewJSONHandler(os.Stdout, nil))
	slog.SetDefault(log)
	command := "serve"
	if len(os.Args) > 1 {
		command = os.Args[1]
	}
	if runtime.GOOS == "linux" && os.Geteuid() == 0 {
		return fmt.Errorf("run the application as the configured non-root user, not root")
	}
	c, err := config.LoadFor(command)
	if err != nil {
		return err
	}
	ctx, stop := signal.NotifyContext(context.Background(), os.Interrupt, syscall.SIGTERM)
	defer stop()
	if command == "backup" || command == "restore" {
		return databaseTool(ctx, c, command, os.Args[2:])
	}
	startup, cancel := context.WithTimeout(ctx, 30*time.Second)
	s, err := store.Open(startup, c.DatabaseURL)
	cancel()
	if err != nil {
		return err
	}
	// During an upgrade "current" still targets the previous release. Load
	// official packages from the same candidate as the executable running seed.
	if exe, e := os.Executable(); e == nil {
		if real, e := filepath.EvalSymlinks(exe); e == nil {
			dir := filepath.Dir(real)
			candidate := filepath.Dir(dir)
			if filepath.Base(dir) == "bin" {
				if _, e = os.Stat(filepath.Join(candidate, "release.json")); e == nil {
					s.DistributionRoot = candidate
				}
			}
		}
	}
	s.StaticAssetRoot = c.StaticDir
	s.CharacterPackageDir = c.CharacterPackageDir
	s.AppRoot = c.AppRoot
	defer func() {
		done := make(chan struct{})
		go func() { s.Pool.Close(); close(done) }()
		select {
		case <-done:
		case <-time.After(time.Second):
			log.Error("database pool close timed out")
		}
	}()
	if command == "serve" || command == "assets-migrate" {
		disk, e := media.Open(c.AppRoot, c.UploadDir)
		if e != nil {
			return e
		}
		defer disk.Close()
		s.Media = disk
		if command == "assets-migrate" {
			e = s.MigrateAssets(ctx)
		} else {
			e = s.ReconcileAssets(ctx)
		}
		if e != nil {
			return fmt.Errorf("media initialization failed; run migrate and assets-migrate: %w", e)
		}
	}
	switch command {
	case "migrate":
		return s.Migrate(ctx)
	case "seed":
		if err := s.ImportCatalog(ctx, seed.Catalog); err != nil {
			return err
		}
		return s.SeedOfficialCatalog(ctx)
	case "rooms-empty":
		var count int
		if err := s.Pool.QueryRow(ctx, "SELECT count(*) FROM game_rooms WHERE NOT closed").Scan(&count); err != nil {
			return err
		}
		if count != 0 {
			return fmt.Errorf("cannot downgrade while %d rooms remain active; let players leave and keep this version running until grace periods expire", count)
		}
		return json.NewEncoder(os.Stdout).Encode(map[string]int{"activeRooms": 0})
	case "assets-migrate":
		log.Info("media migration completed")
		return nil
	case "create-admin":
		username := strings.ToLower(strings.TrimSpace(os.Getenv("ADMIN_USERNAME")))
		nickname := strings.TrimSpace(os.Getenv("ADMIN_NICKNAME"))
		if username == "" || nickname == "" {
			return fmt.Errorf("set ADMIN_USERNAME and ADMIN_NICKNAME; send the password on standard input")
		}
		password, err := bufio.NewReader(io.LimitReader(os.Stdin, 1024)).ReadString('\n')
		if err != nil && len(password) == 0 {
			return fmt.Errorf("password must be supplied on standard input")
		}
		password = strings.TrimSuffix(strings.TrimSuffix(password, "\n"), "\r")
		hash, err := auth.HashPassword(password)
		if err != nil {
			return err
		}
		u, err := s.CreateUser(ctx, username, nickname, hash, "system_admin")
		if err != nil {
			return err
		}
		return json.NewEncoder(os.Stdout).Encode(u)
	case "select-admin":
		if len(os.Args) != 3 || os.Args[2] != "--confirm-role-changes" || os.Getenv("ADMIN_USERNAME") == "" {
			return fmt.Errorf("set ADMIN_USERNAME and run select-admin --confirm-role-changes before migration 004")
		}
		return s.SelectLegacyAdministrator(ctx, strings.ToLower(strings.TrimSpace(os.Getenv("ADMIN_USERNAME"))))
	case "serve":
	default:
		return fmt.Errorf("unknown command; use serve, migrate, seed, create-admin, select-admin, assets-migrate, rooms-empty, backup or restore")
	}
	required, err := s.SetupRequired(ctx)
	if err != nil {
		return fmt.Errorf("initial setup state is unavailable; run migrate first")
	}
	if required && c.InitialSetupToken == "" {
		c.InitialSetupToken, err = bootstrap.LoadOrCreate(c.AppRoot)
		if err != nil {
			return err
		}
		log.Info("initial administrator setup required", "credential_file", bootstrap.KeyFile)
	} else if required {
		log.Info("initial administrator setup required", "credential_source", "INITIAL_SETUP_TOKEN")
	} else if err = bootstrap.Remove(c.AppRoot); err != nil {
		log.Warn("unused setup credential cleanup failed")
	}
	a, err := httpapi.New(s, c, log)
	if err != nil {
		return err
	}
	srv := &http.Server{Addr: c.Addr, Handler: a.Handler(), ReadHeaderTimeout: 5 * time.Second, ReadTimeout: 15 * time.Second, WriteTimeout: 30 * time.Second, IdleTimeout: 60 * time.Second, MaxHeaderBytes: 32 * 1024}
	if err = a.Rooms.Initialize(ctx); err != nil {
		return err
	}
	realtimeDone := make(chan struct{})
	go func() { defer close(realtimeDone); a.Rooms.Run(ctx) }()
	workersDone := make(chan struct{})
	go func() {
		defer close(workersDone)
		ticker := time.NewTicker(time.Hour)
		defer ticker.Stop()
		for {
			select {
			case <-ctx.Done():
				return
			case <-ticker.C:
				cleanup, cancel := context.WithTimeout(ctx, 10*time.Second)
				_ = s.PruneSessions(cleanup)
				cancel()
			}
		}
	}()
	errs := make(chan error, 1)
	go func() { log.Info("HTTP server listening", "address", c.Addr); errs <- srv.ListenAndServe() }()
	select {
	case err := <-errs:
		if err != http.ErrServerClosed {
			return err
		}
		return nil
	case <-ctx.Done():
		a.Drain()
		shutdown, cancel := context.WithTimeout(context.Background(), 10*time.Second)
		defer cancel()
		err := srv.Shutdown(shutdown)
		if err != nil {
			_ = srv.Close()
		}
		select {
		case <-workersDone:
		case <-time.After(time.Second):
			log.Warn("worker shutdown timed out")
		}
		select {
		case <-realtimeDone:
		case <-time.After(time.Second):
			log.Warn("room worker shutdown timed out")
		}
		log.Info("HTTP server stopped")
		return err
	}
}
