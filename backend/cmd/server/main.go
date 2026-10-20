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
	"strings"
	"syscall"
	"time"

	"mingrensha/backend/internal/auth"
	"mingrensha/backend/internal/config"
	"mingrensha/backend/internal/httpapi"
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
	c, err := config.Load()
	if err != nil {
		return err
	}
	ctx, stop := signal.NotifyContext(context.Background(), os.Interrupt, syscall.SIGTERM)
	defer stop()
	startup, cancel := context.WithTimeout(ctx, 30*time.Second)
	s, err := store.Open(startup, c.DatabaseURL)
	cancel()
	if err != nil {
		return err
	}
	defer s.Pool.Close()
	command := "serve"
	if len(os.Args) > 1 {
		command = os.Args[1]
	}
	switch command {
	case "migrate":
		return s.Migrate(ctx)
	case "seed":
		return s.ImportCatalog(ctx, seed.Catalog)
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
	case "serve":
	default:
		return fmt.Errorf("unknown command %q; use serve, migrate, seed or create-admin", command)
	}
	a, err := httpapi.New(s, c, log)
	if err != nil {
		return err
	}
	srv := &http.Server{Addr: c.Addr, Handler: a.Handler(), ReadHeaderTimeout: 5 * time.Second, ReadTimeout: 15 * time.Second, WriteTimeout: 30 * time.Second, IdleTimeout: 60 * time.Second, MaxHeaderBytes: 32 * 1024}
	go func() {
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
		shutdown, cancel := context.WithTimeout(context.Background(), 10*time.Second)
		defer cancel()
		return srv.Shutdown(shutdown)
	}
}
