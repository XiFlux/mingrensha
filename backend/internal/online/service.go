// Package online coordinates bounded SSE subscriptions and durable room commands.
// The single process serializes commands; PostgreSQL commits precede every broadcast.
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
	sentCatalog       string
	Code, User, Token string
	Views             chan game.View
	Reason            string
}
type Service struct {
	mu                       sync.Mutex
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
	return &Service{store: s, maxRooms: rooms, maxConnections: connections, subs: map[string]*Subscription{}, done: make(chan struct{}), log: log, passwordSlots: make(chan struct{}, 2)}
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
func (s *Service) Initialize(ctx context.Context) error {
	var ready bool
	if err := s.store.Pool.QueryRow(ctx, "SELECT EXISTS(SELECT 1 FROM schema_migrations WHERE name='009_package_publication.sql')").Scan(&ready); err != nil || !ready {
		return fmt.Errorf("online lobby unavailable; run migrate before serve (requires 009_package_publication.sql)")
	}
	var active, incompatible int
	if err := s.store.Pool.QueryRow(ctx, "SELECT count(*),count(*) FILTER(WHERE snapshot->>'engine' NOT IN ($1,$2,$3,$4)) FROM game_rooms WHERE NOT closed", game.Engine, game.SkillsEngine, game.PackagesEngine, game.SalonEngine).Scan(&active, &incompatible); err != nil {
		return fmt.Errorf("online rooms unavailable; run migrate before serve")
	}
	if active > s.maxRooms || incompatible > 0 {
		return fmt.Errorf("active rooms exceed MAX_ACTIVE_ROOMS or use an incompatible engine; restore compatible configuration/version")
	}
	s.tick(ctx, true)
	return nil
}

// Revoke closes the live stream immediately; the next tick persists disconnect time.
func (s *Service) Revoke(user, token string) {
	s.mu.Lock()
	defer s.mu.Unlock()
	if sub := s.subs[user]; sub != nil && (token == "" || sub.Token == token) {
		sub.Reason = "unauthenticated"
		close(sub.Views)
		delete(s.subs, user)
	}
}

func (s *Service) load(ctx context.Context, tx pgx.Tx, code string) (*game.Room, error) {
	var raw []byte
	err := tx.QueryRow(ctx, "SELECT snapshot FROM game_rooms WHERE code=$1 AND NOT closed FOR UPDATE", code).Scan(&raw)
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
	// Also protects one-account-one-seat and the global active room limit.
	if _, err = tx.Exec(ctx, "SELECT pg_advisory_xact_lock(73619205)"); err != nil {
		return nil, err
	}
	if a, ok := ctx.Value(authorizationKey{}).(authorization); ok {
		var allowed int
		if e := tx.QueryRow(ctx, "SELECT 1 FROM sessions s JOIN users u ON u.id=s.user_id WHERE s.token_hash=$1 AND u.id=$2 AND u.status='active' AND s.expires_at>now() FOR SHARE OF s,u", a.hash, a.user).Scan(&allowed); e != nil {
			if errors.Is(e, pgx.ErrNoRows) {
				return nil, ErrUnauthenticated
			}
			return nil, e
		}
	}
	r, err := fn(tx)
	if err != nil {
		return nil, err
	}
	if err = tx.Commit(ctx); err != nil {
		return nil, err
	}
	return r, nil
}
func (s *Service) save(ctx context.Context, tx pgx.Tx, r *game.Room) error {
	raw, err := json.Marshal(r)
	if err != nil {
		return err
	}
	if _, err = tx.Exec(ctx, "UPDATE game_rooms SET version=$2,closed=$3,snapshot=$4,updated_at=now() WHERE id=$1", r.ID, r.Version, r.Status == "closed", raw); err != nil {
		return err
	}
	if _, err = tx.Exec(ctx, "DELETE FROM game_room_members WHERE room_id=$1", r.ID); err != nil {
		return err
	}
	if r.Status != "closed" {
		for i, p := range r.Members {
			if p != nil && !p.Bot && !p.Departed {
				if _, err = tx.Exec(ctx, "INSERT INTO game_room_members(user_id,room_id,seat) VALUES($1,$2,$3)", p.UserID, r.ID, i); err != nil {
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
	return err
}
func (s *Service) broadcast(r *game.Room) {
	s.broadcastCommand(r, "", nil)
}

func (s *Service) broadcastCommand(r *game.Room, actor string, receipt *game.CommandReceipt) {
	for user, sub := range s.subs {
		if sub.Code != r.Code {
			continue
		}
		v := r.View(user, time.Now())
		key := r.CatalogID + "/" + r.SalonRulesDigest
		if r.Engine == game.SalonEngine && sub.sentCatalog == key {
			v.SalonCharacters = nil
			v.SalonBaseRules = nil
		}
		if user == actor {
			v.Receipt = receipt
		}
		select {
		case sub.Views <- v:
			sub.sentCatalog = key
		default:
			close(sub.Views)
			delete(s.subs, user)
		}
	}
}
func (s *Service) Room(ctx context.Context, code, user string) (game.View, error) {
	s.mu.Lock()
	defer s.mu.Unlock()
	r, err := s.transaction(ctx, func(tx pgx.Tx) (*game.Room, error) {
		r, e := s.load(ctx, tx, code)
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
	s.mu.Lock()
	defer s.mu.Unlock()
	if s.isClosed() {
		return game.View{}, ErrLimit
	}
	r, err := s.transaction(ctx, func(tx pgx.Tx) (*game.Room, error) {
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
	// Hashing never holds the global room lock. Credentials never enter command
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
	s.mu.Lock()
	defer s.mu.Unlock()
	if s.isClosed() {
		return Ack{}, ErrLimit
	}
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
	if !duplicate {
		s.broadcastCommand(r, u.ID, receipt)
	}
	view := r.View(u.ID, time.Now())
	if c.Kind != "join" {
		view.SalonCharacters = nil
		view.SalonBaseRules = nil
	}
	view.Receipt = receipt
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
func (s *Service) Subscribe(ctx context.Context, code, user, token string) (*Subscription, error) {
	s.mu.Lock()
	defer s.mu.Unlock()
	if s.isClosed() {
		return nil, ErrLimit
	}
	if len(s.subs) >= s.maxConnections && s.subs[user] == nil {
		return nil, ErrLimit
	}
	r, err := s.transaction(ctx, func(tx pgx.Tx) (*game.Room, error) {
		r, e := s.load(ctx, tx, code)
		if e != nil {
			return nil, e
		}
		seat := r.Seat(user)
		if seat < 0 {
			return nil, ErrMissing
		}
		r.Members[seat].OfflineAt = 0
		r.Prepare()
		r.MaybeStart(time.Now())
		r.Version++
		return r, s.save(ctx, tx, r)
	})
	if err != nil {
		return nil, err
	}
	if old := s.subs[user]; old != nil {
		old.Reason = "replaced"
		close(old.Views)
	}
	sub := &Subscription{Code: code, User: user, Token: token, Views: make(chan game.View, 8)}
	s.subs[user] = sub
	s.broadcast(r)
	return sub, nil
}
func (s *Service) Unsubscribe(ctx context.Context, sub *Subscription) {
	s.mu.Lock()
	defer s.mu.Unlock()
	if s.subs[sub.User] != sub {
		return
	}
	delete(s.subs, sub.User)
	close(sub.Views)
	r, err := s.transaction(ctx, func(tx pgx.Tx) (*game.Room, error) {
		r, e := s.load(ctx, tx, sub.Code)
		if e != nil {
			return nil, e
		}
		seat := r.Seat(sub.User)
		if seat < 0 {
			return r, nil
		}
		r.Members[seat].OfflineAt = time.Now().UnixMilli()
		r.Version++
		return r, s.save(ctx, tx, r)
	})
	if err == nil {
		s.broadcast(r)
	}
}
func (s *Service) Run(ctx context.Context) {
	ticker := time.NewTicker(time.Second)
	defer ticker.Stop()
	for {
		select {
		case <-ctx.Done():
			return
		case <-ticker.C:
			s.tick(ctx, false)
		}
	}
}
func (s *Service) tick(parent context.Context, restart bool) {
	ctx, cancel := context.WithTimeout(parent, 3*time.Second)
	defer cancel()
	s.mu.Lock()
	defer s.mu.Unlock()
	if s.isClosed() {
		return
	}
	rows, err := s.store.Pool.Query(ctx, "SELECT code FROM game_rooms WHERE NOT closed ORDER BY updated_at LIMIT $1", s.maxRooms+1)
	if err != nil {
		return
	}
	codes := []string{}
	for rows.Next() {
		var code string
		if err = rows.Scan(&code); err != nil {
			break
		}
		codes = append(codes, code)
	}
	rows.Close()
	if rows.Err() != nil {
		return
	}
	for _, code := range codes {
		changed := false
		r, e := s.transaction(ctx, func(tx pgx.Tx) (*game.Room, error) {
			r, e := s.load(ctx, tx, code)
			if e != nil {
				return nil, e
			}
			if restart {
				r.Prepare()
				for _, p := range r.Members {
					if p != nil && !p.Bot && !p.Departed {
						p.OfflineAt = time.Now().UnixMilli()
					}
				}
				changed = true
			} else {
				changed = r.Tick(time.Now())
				for _, p := range r.Members {
					if p != nil && !p.Bot && p.OfflineAt == 0 && s.subs[p.UserID] == nil {
						p.OfflineAt = time.Now().UnixMilli()
						changed = true
					}
				}
			}
			if !changed {
				return r, nil
			}
			r.Version++
			return r, s.save(ctx, tx, r)
		})
		if e != nil {
			s.log.Warn("room update failed", "room", code)
			continue
		}
		if changed {
			s.broadcast(r)
		}
	}
	// Indexed cleanup is bounded; completed match results are retained separately.
	_, _ = s.store.Pool.Exec(ctx, "DELETE FROM game_rooms WHERE id IN (SELECT id FROM game_rooms WHERE closed AND updated_at<now()-interval '30 days' LIMIT 20)")
}
func (s *Service) Close() { s.closeOnce.Do(func() { close(s.done) }) }
