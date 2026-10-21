package store

import (
	"context"
	"errors"
	"fmt"
)

var ErrSetupComplete = errors.New("site administrator already initialized")
var ErrAdministratorProtected = errors.New("site administrator is protected")

func (s *Store) SetupRequired(ctx context.Context) (bool, error) {
	var required bool
	err := s.Pool.QueryRow(ctx, "SELECT NOT EXISTS(SELECT 1 FROM site_administrator)").Scan(&required)
	return required, err
}

// The transaction lock and unique database index seal setup across concurrent requests/processes.
func (s *Store) InitializeAdministrator(ctx context.Context, username, nickname, hash string) (User, error) {
	tx, err := s.Pool.Begin(ctx)
	if err != nil {
		return User{}, err
	}
	defer tx.Rollback(ctx)
	if _, err = tx.Exec(ctx, "SELECT pg_advisory_xact_lock(73619202)"); err != nil {
		return User{}, err
	}
	var complete bool
	if err = tx.QueryRow(ctx, "SELECT EXISTS(SELECT 1 FROM site_administrator)").Scan(&complete); err != nil {
		return User{}, err
	}
	if complete {
		return User{}, ErrSetupComplete
	}
	id, err := ID()
	if err != nil {
		return User{}, err
	}
	u, err := scanUser(tx.QueryRow(ctx, "INSERT INTO users(id,username,nickname,password_hash,role) VALUES($1,$2,$3,$4,'system_admin') RETURNING "+columns, id, username, nickname, hash))
	if err != nil {
		return User{}, conflict(err)
	}
	if _, err = tx.Exec(ctx, "INSERT INTO admin_audit_logs(actor_id,action,target_id) VALUES($1,'site.initialize',$2)", id, id); err != nil {
		return User{}, err
	}
	return u, tx.Commit(ctx)
}

// This explicit upgrade operation is only available before migration 004; it never deletes accounts.
func (s *Store) SelectLegacyAdministrator(ctx context.Context, username string) error {
	tx, err := s.Pool.Begin(ctx)
	if err != nil {
		return err
	}
	defer tx.Rollback(ctx)
	if _, err = tx.Exec(ctx, "SELECT pg_advisory_xact_lock(73619202)"); err != nil {
		return err
	}
	var migrated bool
	if err = tx.QueryRow(ctx, "SELECT EXISTS(SELECT 1 FROM schema_migrations WHERE name='004_single_administrator.sql')").Scan(&migrated); err != nil {
		return err
	}
	if migrated {
		return ErrSetupComplete
	}
	u, err := scanUser(tx.QueryRow(ctx, "SELECT "+legacyColumns+", ''::text FROM users WHERE username=$1 FOR UPDATE", username))
	if err != nil {
		return err
	}
	if u.Role != "system_admin" || u.Status != "active" {
		return fmt.Errorf("select an existing active system administrator")
	}
	if _, err = tx.Exec(ctx, "DELETE FROM sessions WHERE user_id IN (SELECT id FROM users WHERE role='system_admin' AND id<>$1)", u.ID); err != nil {
		return err
	}
	if _, err = tx.Exec(ctx, "UPDATE users SET role='player',updated_at=now() WHERE role='system_admin' AND id<>$1", u.ID); err != nil {
		return err
	}
	if _, err = tx.Exec(ctx, "INSERT INTO admin_audit_logs(actor_id,action,target_id,details) VALUES($1,'site.legacy_admin_selected',$2,'{\"reason\":\"operator selected the administrator before migration 004\"}')", u.ID, u.ID); err != nil {
		return err
	}
	return tx.Commit(ctx)
}
