package store

import (
	"context"
	"crypto/rand"
	"crypto/sha256"
	"encoding/hex"
	"encoding/json"
	"errors"
	"fmt"
	"io/fs"
	"sort"
	"time"

	"github.com/jackc/pgx/v5"
	"github.com/jackc/pgx/v5/pgconn"
	"github.com/jackc/pgx/v5/pgxpool"
	"mingrensha/backend/internal/content"
	"mingrensha/backend/internal/media"
	"mingrensha/backend/migrations"
)

var (
	ErrNotFound = errors.New("not found")
	ErrConflict = errors.New("conflict")
)

type Store struct {
	Pool  *pgxpool.Pool
	Media *media.Disk
	// StaticAssetRoot contains only public build assets, never the application root.
	// DistributionRoot identifies the candidate executable during a staged upgrade.
	DistributionRoot    string
	StaticAssetRoot     string
	CharacterPackageDir string
	AppRoot             string
}
type User struct {
	ID           string    `json:"id"`
	UID          string    `json:"uid"`
	Username     string    `json:"username"`
	Nickname     string    `json:"nickname"`
	Role         string    `json:"role"`
	Status       string    `json:"status"`
	CreatedAt    time.Time `json:"createdAt"`
	PasswordHash string    `json:"-"`
}

func Open(ctx context.Context, dsn string) (*Store, error) {
	c, err := pgxpool.ParseConfig(dsn)
	if err != nil {
		return nil, fmt.Errorf("invalid database configuration")
	}
	c.MaxConns = 10
	c.ConnConfig.ConnectTimeout = 5 * time.Second
	p, err := pgxpool.NewWithConfig(ctx, c)
	if err != nil {
		return nil, fmt.Errorf("cannot create database pool")
	}
	if err = p.Ping(ctx); err != nil {
		p.Close()
		return nil, fmt.Errorf("database connection failed")
	}
	return &Store{Pool: p}, nil
}

// Migrate locks a single connection and applies each checksummed migration atomically.
func (s *Store) Migrate(ctx context.Context) error {
	c, err := s.Pool.Acquire(ctx)
	if err != nil {
		return err
	}
	defer c.Release()
	if _, err = c.Exec(ctx, "SELECT pg_advisory_lock(73619201)"); err != nil {
		return err
	}
	defer func() {
		cleanup, cancel := context.WithTimeout(context.Background(), 5*time.Second)
		defer cancel()
		if _, e := c.Exec(cleanup, "SELECT pg_advisory_unlock(73619201)"); e != nil {
			_ = c.Conn().Close(cleanup)
		}
	}()
	if _, err = c.Exec(ctx, "CREATE TABLE IF NOT EXISTS schema_migrations (name text PRIMARY KEY, checksum text NOT NULL, applied_at timestamptz NOT NULL DEFAULT now())"); err != nil {
		return err
	}
	names, err := fs.Glob(migrations.Files, "*.sql")
	if err != nil {
		return err
	}
	sort.Strings(names)
	for _, name := range names {
		data, err := migrations.Files.ReadFile(name)
		if err != nil {
			return err
		}
		h := sha256.Sum256(data)
		checksum := hex.EncodeToString(h[:])
		var old string
		err = c.QueryRow(ctx, "SELECT checksum FROM schema_migrations WHERE name=$1", name).Scan(&old)
		if err == nil {
			if old != checksum {
				return fmt.Errorf("migration checksum changed: %s", name)
			}
			continue
		}
		if !errors.Is(err, pgx.ErrNoRows) {
			return err
		}
		tx, err := c.Begin(ctx)
		if err != nil {
			return err
		}
		if _, err = tx.Exec(ctx, string(data)); err == nil {
			_, err = tx.Exec(ctx, "INSERT INTO schema_migrations(name,checksum) VALUES($1,$2)", name, checksum)
		}
		if err != nil {
			_ = tx.Rollback(ctx)
			return fmt.Errorf("migration %s: %w", name, err)
		}
		if err = tx.Commit(ctx); err != nil {
			return err
		}
	}
	return nil
}

func ID() (string, error) {
	b := make([]byte, 16)
	if _, err := rand.Read(b); err != nil {
		return "", err
	}
	b[6] = b[6]&15 | 64
	b[8] = b[8]&63 | 128
	return fmt.Sprintf("%x-%x-%x-%x-%x", b[:4], b[4:6], b[6:8], b[8:10], b[10:]), nil
}

const legacyColumns = "id::text, username, nickname, role, status, created_at, password_hash"
const columns = legacyColumns + ", uid"

func scanUser(row pgx.Row) (User, error) {
	var u User
	err := row.Scan(&u.ID, &u.Username, &u.Nickname, &u.Role, &u.Status, &u.CreatedAt, &u.PasswordHash, &u.UID)
	if errors.Is(err, pgx.ErrNoRows) {
		err = ErrNotFound
	}
	return u, err
}
func conflict(err error) error {
	var e *pgconn.PgError
	if errors.As(err, &e) && e.Code == "23505" {
		return ErrConflict
	}
	return err
}
func (s *Store) CreateUser(ctx context.Context, username, nickname, hash, role string) (User, error) {
	if role == "system_admin" {
		return s.InitializeAdministrator(ctx, username, nickname, hash)
	}
	if role != "player" {
		return User{}, ErrAdministratorProtected
	}
	id, err := ID()
	if err != nil {
		return User{}, err
	}
	u, err := scanUser(s.Pool.QueryRow(ctx, "INSERT INTO users(id,username,nickname,password_hash,role) VALUES($1,$2,$3,$4,$5) RETURNING "+columns, id, username, nickname, hash, role))
	return u, conflict(err)
}
func (s *Store) UserByName(ctx context.Context, name string) (User, error) {
	return scanUser(s.Pool.QueryRow(ctx, "SELECT "+columns+" FROM users WHERE username=$1", name))
}
func (s *Store) NewSession(ctx context.Context, userID, expectedPassword string, hash []byte, expiry time.Time) error {
	// Lock the user so a concurrent password change/ban cannot leave a fresh valid session behind.
	tx, err := s.Pool.Begin(ctx)
	if err != nil {
		return err
	}
	defer tx.Rollback(ctx)
	var status, password string
	if err = tx.QueryRow(ctx, "SELECT status,password_hash FROM users WHERE id=$1 FOR UPDATE", userID).Scan(&status, &password); err != nil {
		return err
	}
	if status != "active" || password != expectedPassword {
		return ErrConflict
	}
	if _, err = tx.Exec(ctx, "INSERT INTO sessions(token_hash,user_id,expires_at) VALUES($1,$2,$3)", hash, userID, expiry); err != nil {
		return err
	}
	return tx.Commit(ctx)
}
func (s *Store) SessionUser(ctx context.Context, hash []byte) (User, error) {
	return scanUser(s.Pool.QueryRow(ctx, "SELECT u.id::text,u.username,u.nickname,u.role,u.status,u.created_at,u.password_hash,u.uid FROM users u JOIN sessions s ON s.user_id=u.id WHERE s.token_hash=$1 AND s.expires_at>now() AND u.status='active'", hash))
}
func (s *Store) DeleteSession(ctx context.Context, hash []byte) error {
	_, err := s.Pool.Exec(ctx, "DELETE FROM sessions WHERE token_hash=$1", hash)
	return err
}
func (s *Store) PruneSessions(ctx context.Context) error {
	_, err := s.Pool.Exec(ctx, "DELETE FROM sessions WHERE expires_at<=now()")
	return err
}
func (s *Store) ListUsers(ctx context.Context, search string, limit, offset int) ([]User, int, error) {
	tx, err := s.Pool.BeginTx(ctx, pgx.TxOptions{IsoLevel: pgx.RepeatableRead, AccessMode: pgx.ReadOnly})
	if err != nil {
		return nil, 0, err
	}
	defer tx.Rollback(ctx)
	var total int
	if err = tx.QueryRow(ctx, "SELECT count(*) FROM users WHERE strpos(username,$1)>0 OR strpos(nickname,$1)>0", search).Scan(&total); err != nil {
		return nil, 0, err
	}
	rows, err := tx.Query(ctx, "SELECT "+columns+" FROM users WHERE strpos(username,$1)>0 OR strpos(nickname,$1)>0 ORDER BY created_at,id LIMIT $2 OFFSET $3", search, limit, offset)
	if err != nil {
		return nil, 0, err
	}
	users := []User{}
	for rows.Next() {
		u, err := scanUser(rows)
		if err != nil {
			rows.Close()
			return nil, 0, err
		}
		users = append(users, u)
	}
	rows.Close()
	if err = rows.Err(); err != nil {
		return nil, 0, err
	}
	if err = tx.Commit(ctx); err != nil {
		return nil, 0, err
	}
	return users, total, nil
}

type UserPatch struct {
	Nickname *string `json:"nickname"`
	Role     *string `json:"role"`
	Status   *string `json:"status"`
	Reason   string  `json:"reason"`
}

func (s *Store) UpdateUser(ctx context.Context, actor, target string, p UserPatch) (User, error) {
	tx, err := s.Pool.Begin(ctx)
	if err != nil {
		return User{}, err
	}
	defer tx.Rollback(ctx)
	// Serialize management changes with setup and protect the permanent administrator identity.
	if _, err = tx.Exec(ctx, "SELECT pg_advisory_xact_lock(73619202)"); err != nil {
		return User{}, err
	}
	admin, err := scanUser(tx.QueryRow(ctx, "SELECT "+columns+" FROM users WHERE id=$1 FOR UPDATE", actor))
	if err != nil {
		return User{}, err
	}
	if admin.Role != "system_admin" || admin.Status != "active" {
		return User{}, ErrConflict
	}
	u, err := scanUser(tx.QueryRow(ctx, "SELECT "+columns+" FROM users WHERE id=$1 FOR UPDATE", target))
	if err != nil {
		return User{}, err
	}
	before := map[string]string{"nickname": u.Nickname, "role": u.Role, "status": u.Status}
	if p.Nickname != nil {
		u.Nickname = *p.Nickname
	}
	if p.Role != nil {
		u.Role = *p.Role
	}
	if p.Status != nil {
		u.Status = *p.Status
	}
	if u.Role != before["role"] || (before["role"] == "system_admin" && u.Status != "active") {
		return User{}, ErrAdministratorProtected
	}
	if _, err = tx.Exec(ctx, "UPDATE users SET nickname=$2,role=$3,status=$4,updated_at=now() WHERE id=$1", target, u.Nickname, u.Role, u.Status); err != nil {
		return User{}, err
	}
	if p.Role != nil || p.Status != nil {
		if _, err = tx.Exec(ctx, "DELETE FROM sessions WHERE user_id=$1", target); err != nil {
			return User{}, err
		}
	}
	details, _ := json.Marshal(map[string]any{"before": before, "after": map[string]string{"nickname": u.Nickname, "role": u.Role, "status": u.Status}, "reason": p.Reason})
	if _, err = tx.Exec(ctx, "INSERT INTO admin_audit_logs(actor_id,action,target_id,details) VALUES($1,'user.update',$2,$3)", actor, target, details); err != nil {
		return User{}, err
	}
	return u, tx.Commit(ctx)
}

func (s *Store) ChangePassword(ctx context.Context, id, previous, newHash string) error {
	tx, err := s.Pool.Begin(ctx)
	if err != nil {
		return err
	}
	defer tx.Rollback(ctx)
	tag, err := tx.Exec(ctx, "UPDATE users SET password_hash=$3,updated_at=now() WHERE id=$1 AND password_hash=$2 AND status='active'", id, previous, newHash)
	if err != nil {
		return err
	}
	if tag.RowsAffected() != 1 {
		return ErrConflict
	}
	if _, err = tx.Exec(ctx, "DELETE FROM sessions WHERE user_id=$1", id); err != nil {
		return err
	}
	if _, err = tx.Exec(ctx, "INSERT INTO admin_audit_logs(actor_id,action,target_id) SELECT id,'administrator.password_changed',id::text FROM users WHERE id=$1 AND role='system_admin'", id); err != nil {
		return err
	}
	return tx.Commit(ctx)
}

func (s *Store) ImportCatalog(ctx context.Context, data []byte) error {
	var doc struct {
		ID            string            `json:"id"`
		SchemaVersion int               `json:"schemaVersion"`
		Cards         []json.RawMessage `json:"cards"`
		Characters    []json.RawMessage `json:"characters"`
	}
	if err := json.Unmarshal(data, &doc); err != nil || doc.ID == "" || doc.SchemaVersion != 1 || len(doc.Cards) != 20 || len(doc.Characters) != 16 {
		return fmt.Errorf("invalid initial catalog")
	}
	// Persist the same typed representation used by subsequent draft saves.
	// The source checksum deliberately remains unchanged: existing seed imports
	// keep their idempotency and an edited source cannot reuse a release ID.
	var document content.Document
	if err := json.Unmarshal(data, &document); err != nil {
		return fmt.Errorf("invalid initial catalog")
	}
	if err := content.Validate(document, true); err != nil {
		return fmt.Errorf("invalid initial catalog: %w", err)
	}
	normalized, err := json.Marshal(document)
	if err != nil {
		return err
	}
	h := sha256.Sum256(data)
	checksum := hex.EncodeToString(h[:])
	tx, err := s.Pool.Begin(ctx)
	if err != nil {
		return err
	}
	defer tx.Rollback(ctx)
	if _, err = tx.Exec(ctx, "INSERT INTO catalog_releases(id,checksum,document) VALUES($1,$2,$3) ON CONFLICT(id) DO NOTHING", doc.ID, checksum, normalized); err != nil {
		return err
	}
	var existing string
	if err = tx.QueryRow(ctx, "SELECT checksum FROM catalog_releases WHERE id=$1", doc.ID).Scan(&existing); err != nil {
		return err
	}
	if existing != checksum {
		return fmt.Errorf("catalog release content is immutable; use a new release ID")
	}
	if _, err = tx.Exec(ctx, "INSERT INTO catalog_current(singleton,release_id) VALUES(true,$1) ON CONFLICT(singleton) DO NOTHING", doc.ID); err != nil {
		return err
	}
	if err = registerPublished(ctx, tx, document); err != nil {
		return err
	}
	return tx.Commit(ctx)
}
func (s *Store) Catalog(ctx context.Context) (json.RawMessage, string, error) {
	var data json.RawMessage
	var id string
	err := s.Pool.QueryRow(ctx, "SELECT document, r.id FROM catalog_releases r JOIN catalog_current c ON r.id=c.release_id WHERE c.singleton").Scan(&data, &id)
	if errors.Is(err, pgx.ErrNoRows) {
		err = ErrNotFound
	}
	return data, id, err
}
