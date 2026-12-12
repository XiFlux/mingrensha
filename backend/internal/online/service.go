// Package online coordinates bounded SSE subscriptions and durable room commands.
// The single process serializes writes per room through post-commit SSE delivery.
package online

import (
	"context"
	"crypto/rand"
	"crypto/sha256"
	"encoding/hex"
	"encoding/json"
	"errors"
	"fmt"
	"log/slog"
	"math/big"
	"sync"
	"time"

	"github.com/jackc/pgx/v5"
	"github.com/jackc/pgx/v5/pgconn"
	"mingrensha/backend/internal/auth"
	"mingrensha/backend/internal/content"
	"mingrensha/backend/internal/game"
	"mingrensha/backend/internal/store"
)

var ErrMissing = errors.New("room not found")
var ErrStale = errors.New("room version changed; refresh and retry")
var ErrLimit = errors.New("room or connection limit reached")
var ErrMembership = errors.New("already seated in another room")
var ErrUnauthenticated = errors.New("session revoked")
var ErrPassword = errors.New("room password required or incorrect")

type authorizationKey struct{}
type authorization struct {
	user string
	hash []byte
}

// AuthenticatedContext rechecks and locks the authenticated session inside each write transaction.
func AuthenticatedContext(ctx context.Context, user string, hash []byte) context.Context {
	return context.WithValue(ctx, authorizationKey{}, authorization{user, hash})
}

type Subscription struct {
	sentCatalog, roomID string
	Code, User, Token   string
	Views               chan game.View
	Reason              string
}
type Service struct {
	// mu protects the registries only. Never hold it over a database call,
	// a wait for a room or the construction of a personal projection.
	mu                       sync.Mutex
	locks                    map[string]*roomLock
	wakes                    map[string]roomWake
	opening                  map[string]*Subscription
	store                    *store.Store
	maxRooms, maxConnections int
	subs                     map[string]*Subscription
	done                     chan struct{}
	closeOnce                sync.Once
	log                      *slog.Logger
	passwordSlots            chan struct{}
}

func New(s *store.Store, rooms, connections int, log *slog.Logger) *Service {
	if rooms == 0 {
		rooms = 20
	}
	if connections == 0 {
		connections = 100
	}
	return &Service{
		store: s, maxRooms: rooms, maxConnections: connections, log: log,
		locks: make(map[string]*roomLock), wakes: make(map[string]roomWake),
		subs: make(map[string]*Subscription), opening: make(map[string]*Subscription),
		done: make(chan struct{}), passwordSlots: make(chan struct{}, 2),
	}
}

func (s *Service) isClosed() bool {
	select {
	case <-s.done:
		return true
	default:
		return false
	}
}
func (s *Service) Done() <-chan struct{} { return s.done }

// RecoveryError reports which phase failed without writing a private snapshot to logs.
// Ordinal is one-based within this boot attempt. Zero denotes a batch-level failure.
type RecoveryError struct {
	Stage   string
	Ordinal int
	Err     error
}

func (e *RecoveryError) Error() string {
	return fmt.Sprintf("room startup failed: stage=%s ordinal=%d", e.Stage, e.Ordinal)
}
func (e *RecoveryError) Unwrap() error { return e.Err }

// Initialize is a startup gate. A failed service is terminal. Create a new one to retry.
func (s *Service) Initialize(ctx context.Context) (err error) {
	defer func() {
		if err != nil {
			s.Close()
		}
	}()
	var ready bool
	if e := s.store.Pool.QueryRow(ctx, "SELECT EXISTS(SELECT 1 FROM schema_migrations WHERE name='009_package_publication.sql')").Scan(&ready); e != nil {
		return &RecoveryError{Stage: "schema", Err: e}
	}
	if !ready {
		return &RecoveryError{Stage: "migration-009-required", Err: errors.New("run migrate before serve")}
	}
	return s.tick(ctx, true)
}

// No regular tick or HTTP listener is started until this transaction has committed.
// Share the capacity lock with room creation. A failure in the last room must
// roll back earlier snapshots, memberships, receipt cleanup and result inserts.
func (s *Service) restoreRooms(ctx context.Context) error {
	stage, ordinal := "begin-or-lock", 0
	_, err := s.transaction(ctx, func(tx pgx.Tx) (*game.Room, error) {
		if err := lockCapacity(ctx, tx); err != nil {
			return nil, err
		}
		stage = "enumerate"
		rows, e := tx.Query(ctx, "SELECT id::text, code, version FROM game_rooms WHERE NOT closed ORDER BY updated_at,id LIMIT $1 FOR UPDATE", s.maxRooms+1)
		if e != nil {
			return nil, e
		}
		type key struct {
			ID, Code string
			Version  int64
		}
		keys, e := pgx.CollectRows(rows, pgx.RowToStructByPos[key])
		if e != nil {
			return nil, e
		}
		if len(keys) > s.maxRooms {
			stage = "capacity"
			return nil, errors.New("active rooms exceed MAX_ACTIVE_ROOMS")
		}
		rooms := make([]*game.Room, 0, len(keys))
		for i, k := range keys {
			stage, ordinal = "load", i+1
			r, e := s.load(ctx, tx, k.Code)
			if e != nil {
				return nil, e
			}
			if r.ID != k.ID || r.Code != k.Code || r.Version != k.Version || r.Status == "closed" {
				return nil, errors.New("room snapshot does not match its database row")
			}
			rooms = append(rooms, r)
		}
		offlineAt := time.Now().UnixMilli()
		for i, r := range rooms {
			stage, ordinal = "save", i+1
			r.Prepare()
			for _, p := range r.Members {
				if p != nil && !p.Bot && !p.Departed {
					p.OfflineAt = offlineAt
				}
			}
			r.Version++
			if e := s.save(ctx, tx, r); e != nil {
				return nil, e
			}
		}
		stage, ordinal = "commit", 0
		return nil, nil
	})
	if err != nil {
		return &RecoveryError{Stage: stage, Ordinal: ordinal, Err: err}
	}
	return nil
}

// Only startup and creation need a stable active room count. The unique
// game_room_members.user_id index arbitrates concurrent joins across rooms.
func lockCapacity(ctx context.Context, tx pgx.Tx) error {
	_, err := tx.Exec(ctx, "SELECT pg_advisory_xact_lock(73619205)")
	return err
}

func (s *Service) load(ctx context.Context, tx pgx.Tx, code string) (*game.Room, error) {
	return readRoom(tx.QueryRow(ctx, "SELECT snapshot FROM game_rooms WHERE code=$1 AND NOT closed FOR UPDATE", code))
}

func readRoom(row pgx.Row) (*game.Room, error) {
	var raw []byte
	err := row.Scan(&raw)
	if errors.Is(err, pgx.ErrNoRows) {
		return nil, ErrMissing
	}
	if err != nil {
		return nil, err
	}
	var r game.Room
	if err = json.Unmarshal(raw, &r); err != nil {
		return nil, err
	}
	if !game.SupportedEngine(r.Engine) {
		return nil, fmt.Errorf("incompatible room engine")
	}
	return &r, nil
}
func (s *Service) transaction(ctx context.Context, fn func(pgx.Tx) (*game.Room, error)) (*game.Room, error) {
	tx, err := s.store.Pool.Begin(ctx)
	if err != nil {
		return nil, err
	}
	defer tx.Rollback(context.Background())
	if a, ok := ctx.Value(authorizationKey{}).(authorization); ok {
		var allowed int
		if e := tx.QueryRow(ctx, "SELECT 1 FROM sessions s JOIN users u ON u.id=s.user_id WHERE s.token_hash=$1 AND u.id=$2 AND u.status='active' AND s.expires_at>now() FOR SHARE OF s,u", a.hash, a.user).Scan(&allowed); e != nil {
			if errors.Is(e, pgx.ErrNoRows) {
				return nil, ErrUnauthenticated
			}
			return nil, e
		}
	}
	scope := &roomTransaction{Tx: tx}
	r, err := fn(scope)
	if err != nil {
		return nil, err
	}
	if err = tx.Commit(ctx); err != nil {
		return nil, err
	}
	s.remember(scope.pending)
	return r, nil
}
func (s *Service) save(ctx context.Context, tx pgx.Tx, r *game.Room) error {
	raw, err := json.Marshal(r)
	if err != nil {
		return err
	}
	var xmin string
	if err = tx.QueryRow(ctx, "UPDATE game_rooms SET version=$2,closed=$3,snapshot=$4,updated_at=now() WHERE id=$1 RETURNING xmin::text", r.ID, r.Version, r.Status == "closed", raw).Scan(&xmin); err != nil {
		return err
	}
	if _, err = tx.Exec(ctx, "DELETE FROM game_room_members WHERE room_id=$1", r.ID); err != nil {
		return err
	}
	if r.Status != "closed" {
		for i, p := range r.Members {
			if p != nil && !p.Bot && !p.Departed {
				if _, err = tx.Exec(ctx, "INSERT INTO game_room_members(user_id,room_id,seat) VALUES($1,$2,$3)", p.UserID, r.ID, i); err != nil {
					var conflict *pgconn.PgError
					if errors.As(err, &conflict) && conflict.Code == "23505" && conflict.ConstraintName == "game_room_members_pkey" {
						return ErrMembership
					}
					return err
				}
			}
		}
	}
	if r.Result != "" {
		if _, err = tx.Exec(ctx, "INSERT INTO game_results(match_id,room_id,result) VALUES($1,$2,$3) ON CONFLICT DO NOTHING", r.MatchID, r.ID, r.Result); err != nil {
			return err
		}
	}
	_, err = tx.Exec(ctx, "DELETE FROM game_commands WHERE room_id=$1 AND applied_version<$2", r.ID, r.Version-128)
	if scope, ok := tx.(*roomTransaction); ok && err == nil {
		scope.pending = append(scope.pending, nextWake(r, xmin))
	}
	return err
}
func (s *Service) Room(ctx context.Context, code, user string) (game.View, error) {
	// MVCC gives a complete committed snapshot while a writer is in progress.
	r, err := s.transaction(ctx, func(tx pgx.Tx) (*game.Room, error) {
		r, e := readRoom(tx.QueryRow(ctx, "SELECT snapshot FROM game_rooms WHERE code=$1 AND NOT closed", code))
		if e == nil && r.Seat(user) < 0 {
			return nil, ErrMissing
		}
		return r, e
	})
	if err != nil {
		return game.View{}, err
	}
	return r.View(user, time.Now()), nil
}
func (s *Service) Current(ctx context.Context, user string) (string, error) {
	var code string
	err := s.store.Pool.QueryRow(ctx, "SELECT r.code FROM game_room_members m JOIN game_rooms r ON r.id=m.room_id WHERE m.user_id=$1 AND NOT r.closed", user).Scan(&code)
	if errors.Is(err, pgx.ErrNoRows) {
		return "", nil
	}
	return code, err
}

type CreateOptions struct {
	Mode       string
	SalonRules bool
	Private    bool
	Password   string
}

func (s *Service) Create(ctx context.Context, u store.User, id string, options ...CreateOptions) (game.View, error) {
	var opt CreateOptions
	if len(options) > 0 {
		opt = options[0]
	}
	if opt.Mode == "" {
		opt.Mode = "identity5"
	}
	if opt.Mode != "identity5" && (!opt.SalonRules || opt.Mode != "team4" && opt.Mode != "landlord3") {
		return game.View{}, fmt.Errorf("%w: 不支持的联机模式", game.ErrRule)
	}
	passwordHash := ""
	if opt.Password != "" {
		if len(opt.Password) < 4 || len(opt.Password) > 64 {
			return game.View{}, fmt.Errorf("%w: 房间密码需要4—64个UTF-8字节", game.ErrRule)
		}
		select {
		case s.passwordSlots <- struct{}{}:
		default:
			return game.View{}, ErrLimit
		}
		var err error
		passwordHash, err = auth.HashRoomPassword(opt.Password)
		<-s.passwordSlots
		if err != nil {
			return game.View{}, err
		}
	}
	// Serialize creators only. Queued creates do not consume the connection pool.
	release, err := s.lockRoom(ctx, "")
	if err != nil {
		return game.View{}, err
	}
	defer release()
	r, err := s.transaction(ctx, func(tx pgx.Tx) (*game.Room, error) {
		if e := lockCapacity(ctx, tx); e != nil {
			return nil, e
		}
		var old []byte
		var creator string
		e := tx.QueryRow(ctx, "SELECT snapshot,creator::text FROM game_rooms WHERE id=$1", id).Scan(&old, &creator)
		if e == nil {
			var r game.Room
			if creator != u.ID {
				return nil, ErrMissing
			}
			if e = json.Unmarshal(old, &r); e != nil {
				return nil, e
			}
			return &r, nil
		}
		if !errors.Is(e, pgx.ErrNoRows) {
			return nil, e
		}
		var seated bool
		if e = tx.QueryRow(ctx, "SELECT EXISTS(SELECT 1 FROM game_room_members WHERE user_id=$1)", u.ID).Scan(&seated); e != nil {
			return nil, e
		}
		if seated {
			return nil, ErrMembership
		}
		var count int
		if e = tx.QueryRow(ctx, "SELECT count(*) FROM game_rooms WHERE NOT closed").Scan(&count); e != nil {
			return nil, e
		}
		if count >= s.maxRooms {
			return nil, ErrLimit
		}
		var raw []byte
		var catalogID string
		if e = tx.QueryRow(ctx, "SELECT r.document,r.id::text FROM catalog_current c JOIN catalog_releases r ON r.id=c.release_id").Scan(&raw, &catalogID); e != nil {
			return nil, e
		}
		var doc content.Document
		if e = json.Unmarshal(raw, &doc); e != nil {
			return nil, e
		}
		code := ""
		for tries := 0; tries < 128; tries++ {
			n, e := rand.Int(rand.Reader, big.NewInt(900000))
			if e != nil {
				return nil, e
			}
			candidate := fmt.Sprint(100000 + n.Int64())
			var exists bool
			if e = tx.QueryRow(ctx, "SELECT EXISTS(SELECT 1 FROM game_rooms WHERE code=$1 AND NOT closed)", candidate).Scan(&exists); e != nil {
				return nil, e
			}
			if !exists {
				code = candidate
				break
			}
		}
		if code == "" {
			return nil, ErrLimit
		}
		host := game.Member{UserID: u.ID, UID: u.UID, Nickname: u.Nickname}
		var r *game.Room
		if opt.SalonRules {
			r, e = game.NewSalonRoom(id, code, catalogID, opt.Mode, host, time.Now(), doc)
		} else {
			r, e = game.NewRulesRoom(id, code, catalogID, doc, host, time.Now())
		}
		if e != nil {
			return nil, e
		}
		b, _ := json.Marshal(r)
		if _, e = tx.Exec(ctx, "INSERT INTO game_rooms(id,code,creator,version,snapshot,is_public,password_hash) VALUES($1,$2,$3,$4,$5,$6,$7)", r.ID, r.Code, u.ID, r.Version, b, !opt.Private, passwordHash); e != nil {
			return nil, e
		}
		return r, s.save(ctx, tx, r)
	})
	if err != nil {
		return game.View{}, err
	}
	return r.View(u.ID, time.Now()), nil
}

type Ack struct {
	View           game.View `json:"view"`
	AppliedVersion int64     `json:"appliedVersion"`
	Duplicate      bool      `json:"duplicate"`
}

func (s *Service) Execute(ctx context.Context, u store.User, code string, c game.Command, passwords ...string) (Ack, error) {
	authorizedRoom := ""
	// Hashing runs before locking the room. Credentials never enter command
	// hashes (which would provide a fast dictionary oracle) or persisted snapshots.
	if c.Kind == "join" {
		if c.Selection != nil || c.DecisionSelection != nil {
			return Ack{}, game.ErrRule
		}
		password := ""
		if len(passwords) > 0 {
			password = passwords[0]
		}
		var err error
		if authorizedRoom, err = s.checkPassword(ctx, code, password); err != nil {
			return Ack{}, err
		}
	}
	release, err := s.lockRoom(ctx, code)
	if err != nil {
		return Ack{}, err
	}
	defer release()
	b, _ := json.Marshal(c)
	sum := sha256.Sum256(b)
	hash := hex.EncodeToString(sum[:])
	applied := int64(0)
	duplicate := false
	r, err := s.transaction(ctx, func(tx pgx.Tx) (*game.Room, error) {
		// Room codes can be reused. A lost departure acknowledgement belongs to
		// its original room, even when this account has since joined another.
		if c.Kind == "leave" || c.Kind == "escape" {
			var old string
			var capacity int
			closed := game.Room{Code: code, Status: "closed"}
			err := tx.QueryRow(ctx, `SELECT c.payload_hash, c.applied_version, r.version,
					r.snapshot->>'engine', COALESCE(r.snapshot->>'mode','identity5'),
					COALESCE(r.snapshot->>'matchId',''), jsonb_array_length(r.snapshot->'members')
				FROM game_rooms r JOIN game_commands c ON c.room_id=r.id
				WHERE r.closed AND r.code=$1 AND c.actor=$2 AND c.command_id=$3
				ORDER BY r.updated_at DESC LIMIT 1`, code, u.ID, c.ID).Scan(&old, &applied, &closed.Version, &closed.Engine, &closed.Mode, &closed.MatchID, &capacity)
			if err == nil {
				if old != hash {
					return nil, game.ErrRule
				}
				duplicate = true
				closed.Members = make([]*game.Member, capacity)
				return &closed, nil
			}
			if !errors.Is(err, pgx.ErrNoRows) {
				return nil, err
			}
		}
		r, e := s.load(ctx, tx, code)
		if e != nil {
			return nil, e
		}
		if c.Kind == "join" && r.ID != authorizedRoom {
			return nil, ErrStale
		}
		var old string
		e = tx.QueryRow(ctx, "SELECT payload_hash,applied_version FROM game_commands WHERE room_id=$1 AND actor=$2 AND command_id=$3", r.ID, u.ID, c.ID).Scan(&old, &applied)
		if e == nil {
			if old != hash {
				return nil, game.ErrRule
			}
			duplicate = true
			return r, nil
		}
		if !errors.Is(e, pgx.ErrNoRows) {
			return nil, e
		}
		if c.Version != r.Version || c.MatchID != r.MatchID {
			return nil, ErrStale
		}
		actor := r.Seat(u.ID)
		if c.Kind == "join" {
			if actor >= 0 {
				return nil, game.ErrRule
			}
			if r.Status != "waiting" {
				return nil, game.ErrRule
			}
			var exists bool
			if e = tx.QueryRow(ctx, "SELECT EXISTS(SELECT 1 FROM game_room_members WHERE user_id=$1)", u.ID).Scan(&exists); e != nil {
				return nil, e
			}
			if exists {
				return nil, ErrMembership
			}
			seat := -1
			for i, m := range r.Members {
				if m == nil {
					seat = i
					break
				}
			}
			if seat < 0 {
				return nil, ErrLimit
			}
			r.Members[seat] = &game.Member{UserID: u.ID, UID: u.UID, Nickname: u.Nickname, Seat: seat, Alive: true, OfflineAt: time.Now().UnixMilli()}
			r.Prepare()
		} else {
			if actor < 0 {
				return nil, ErrMissing
			}
			if e = r.Apply(actor, c, time.Now()); e != nil {
				return nil, e
			}
		}
		r.Version++
		applied = r.Version
		if e = s.save(ctx, tx, r); e != nil {
			return nil, e
		}
		_, e = tx.Exec(ctx, "INSERT INTO game_commands(room_id,actor,command_id,payload_hash,applied_version) VALUES($1,$2,$3,$4,$5)", r.ID, u.ID, c.ID, hash, applied)
		return r, e
	})
	if err != nil {
		return Ack{}, err
	}
	var receipt *game.CommandReceipt
	if r.Engine == game.SalonEngine && c.Kind == "action" {
		receipt = &game.CommandReceipt{MatchID: c.MatchID, CommandID: c.ID, AppliedVersion: applied}
	}
	view := r.View(u.ID, time.Now())
	view.Receipt = receipt
	if !duplicate {
		s.broadcastCommand(r, u.ID, &view)
	}
	if c.Kind != "join" {
		view.SalonCharacters = nil
		view.SalonBaseRules = nil
	}
	return Ack{view, applied, duplicate}, nil
}

// Preview reveals only the version needed to join, never membership or hidden game state.
func (s *Service) Preview(ctx context.Context, code string) (map[string]any, error) {
	var version int64
	var status, matchID string
	var protected bool
	err := s.store.Pool.QueryRow(ctx, "SELECT version,snapshot->>'status',COALESCE(snapshot->>'matchId',''),password_hash<>'' FROM game_rooms WHERE code=$1 AND NOT closed", code).Scan(&version, &status, &matchID, &protected)
	if errors.Is(err, pgx.ErrNoRows) {
		err = ErrMissing
	}
	return map[string]any{"version": version, "status": status, "matchId": matchID, "hasPassword": protected}, err
}
func (s *Service) Run(ctx context.Context) {
	ticker := time.NewTicker(time.Second)
	defer ticker.Stop()
	for {
		select {
		case <-ctx.Done():
			return
		case <-ticker.C:
			if err := s.tick(ctx, false); err != nil && ctx.Err() == nil {
				s.log.Warn("room scan failed", "error", err)
			}
		}
	}
}
func (s *Service) Close() { s.closeOnce.Do(func() { close(s.done) }) }
