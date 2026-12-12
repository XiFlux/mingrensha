package online

import (
	"context"
	"errors"
	"sync"
	"time"

	"github.com/jackc/pgx/v5"
	"mingrensha/backend/internal/game"
)

// An entry exists only while a caller holds or waits for this room. Waiters
// neither check out a PostgreSQL connection nor block unrelated rooms.
type roomLock struct {
	held chan struct{}
	refs int
}

func (s *Service) lockRoom(ctx context.Context, code string) (func(), error) {
	s.mu.Lock()
	l := s.locks[code]
	if l == nil {
		l = &roomLock{held: make(chan struct{}, 1)}
		s.locks[code] = l
	}
	l.refs++
	s.mu.Unlock()

	drop := func() {
		s.mu.Lock()
		l.refs--
		if l.refs == 0 {
			delete(s.locks, code)
		}
		s.mu.Unlock()
	}
	select {
	case l.held <- struct{}{}:
		if !s.isClosed() && ctx.Err() == nil {
			return func() { <-l.held; drop() }, nil
		}
		<-l.held
	case <-ctx.Done():
	case <-s.done:
	}
	drop()
	if err := ctx.Err(); err != nil {
		return nil, err
	}
	return nil, ErrLimit
}

// Schedule hints only survive the transaction that produced them on commit.
// No hand, catalog or game state is retained here.
type roomTransaction struct {
	pgx.Tx
	pending []roomWake
}

type roomWake struct {
	code, id, xmin string
	version, at    int64
	online         []string
	closed         bool
}

func nextWake(r *game.Room, xmin string) roomWake {
	w := roomWake{code: r.Code, id: r.ID, xmin: xmin, version: r.Version, closed: r.Status == "closed"}
	// Zero means run the normal tick. Only skip work for states known to be
	// waiting on a deadline or an external command. In particular continue
	// automatic actions, unresolved takeovers and all legacy game engines.
	const idle = int64(1<<63 - 1)
	switch r.Status {
	case "playing":
		if r.Engine != game.SalonEngine || r.Salon == nil || r.SalonWindow == "" {
			return w
		}
		w.at = r.Deadline
	case "waiting":
		if r.PreparationFlow != 2 {
			return w
		}
		w.at = idle
		if r.Draft != nil {
			w.at = r.Deadline
		}
	case "finished":
		w.at = idle
	default:
		return w
	}
	full, ready, human := true, true, false
	for _, p := range r.Members {
		if p == nil {
			full = false
			continue
		}
		if !p.Ready || p.OfflineAt != 0 {
			ready = false
		}
		if p.Departed {
			// The match may still need to apply a pending default decision.
			w.at = 0
			return w
		}
		if p.Bot {
			continue
		}
		human = true
		if p.OfflineAt == 0 {
			w.online = append(w.online, p.UserID)
		} else {
			w.at = min(w.at, p.OfflineAt+game.Grace.Milliseconds())
		}
	}
	if !human || r.Status == "waiting" && (r.Preparation == "choosing" && !full || r.Preparation != "choosing" && full && ready) {
		w.at = 0
	}
	return w
}

func (s *Service) remember(wakes []roomWake) {
	if len(wakes) == 0 {
		return
	}
	s.mu.Lock()
	defer s.mu.Unlock()
	for _, w := range wakes {
		if w.closed {
			delete(s.wakes, w.code)
		} else {
			s.wakes[w.code] = w
		}
	}
}

func (s *Service) onlineLocked(user, code, id string) bool {
	sub := s.subs[user]
	return sub != nil && sub.Code == code && sub.roomID == id
}

func (s *Service) due(code, id, xmin string, version, now int64) bool {
	s.mu.Lock()
	defer s.mu.Unlock()
	w, ok := s.wakes[code]
	if !ok || w.id != id || w.version != version || w.xmin != xmin || w.at <= now {
		return true
	}
	for _, user := range w.online {
		if !s.onlineLocked(user, code, id) {
			return true
		}
	}
	return false
}

func (s *Service) tick(parent context.Context, restart bool) error {
	ctx, cancel := context.WithTimeout(parent, 3*time.Second)
	defer cancel()
	if s.isClosed() {
		if restart {
			return &RecoveryError{Stage: "closed", Err: errors.New("closed service")}
		}
		return nil
	}
	if restart {
		return s.restoreRooms(ctx)
	}

	// xmin is compared only for equality alongside the immutable ID and game
	// version. Any external row update invalidates our local hint. All actual
	// decisions are made on a newly locked, authoritative snapshot.
	rows, err := s.store.Pool.Query(ctx, "SELECT code,id::text,xmin::text,version FROM game_rooms WHERE NOT closed ORDER BY updated_at LIMIT $1", s.maxRooms+1)
	if err != nil {
		return err
	}
	codes := []string{}
	now := time.Now().UnixMilli()
	for rows.Next() {
		var code, id, xmin string
		var version int64
		if err = rows.Scan(&code, &id, &xmin, &version); err != nil {
			rows.Close()
			return err
		}
		if s.due(code, id, xmin, version, now) {
			codes = append(codes, code)
		}
	}
	rows.Close()
	if err = rows.Err(); err != nil {
		return err
	}

	// Keep most of the ten-connection pool available for player commands.
	jobs := make(chan string, len(codes))
	for _, code := range codes {
		jobs <- code
	}
	close(jobs)
	var workers sync.WaitGroup
	for range min(4, len(codes)) {
		workers.Go(func() {
			for code := range jobs {
				if ctx.Err() != nil || s.isClosed() {
					return
				}
				if e := s.tickRoom(ctx, code); e != nil && !errors.Is(e, ErrMissing) && ctx.Err() == nil {
					s.log.Warn("room update failed", "room", code)
				}
			}
		})
	}
	workers.Wait()
	// Indexed cleanup is bounded; completed match results are retained separately.
	_, _ = s.store.Pool.Exec(ctx, "DELETE FROM game_rooms WHERE id IN (SELECT id FROM game_rooms WHERE closed AND updated_at<now()-interval '30 days' LIMIT 20)")
	return ctx.Err()
}

func (s *Service) tickRoom(ctx context.Context, code string) error {
	// A busy room is retried on the next scan. Do not pin the worker waiting
	// for another transaction while other rooms' deadlines are pending.
	wait, cancel := context.WithTimeout(ctx, 50*time.Millisecond)
	release, err := s.lockRoom(wait, code)
	cancel()
	if err != nil {
		if errors.Is(err, context.DeadlineExceeded) {
			return nil
		}
		return err
	}
	defer release()
	r, err := s.transaction(ctx, func(tx pgx.Tx) (*game.Room, error) {
		r, e := readRoom(tx.QueryRow(ctx, "SELECT snapshot FROM game_rooms WHERE code=$1 AND NOT closed FOR UPDATE SKIP LOCKED", code))
		if e != nil {
			return nil, e
		}
		now := time.Now()
		changed := r.Tick(now)
		s.mu.Lock()
		for _, p := range r.Members {
			if p != nil && !p.Bot && !p.Departed && p.OfflineAt == 0 && !s.onlineLocked(p.UserID, r.Code, r.ID) {
				p.OfflineAt = now.UnixMilli()
				changed = true
			}
		}
		s.mu.Unlock()
		if !changed {
			return nil, nil
		}
		r.Version++
		return r, s.save(ctx, tx, r)
	})
	if err == nil && r != nil {
		s.broadcast(r)
	}
	return err
}
