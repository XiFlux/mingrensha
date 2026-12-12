package online

import (
	"context"
	"time"

	"github.com/jackc/pgx/v5"
	"mingrensha/backend/internal/game"
)

// reserve keeps the connection limit exact even while another room is
// authenticating or replacing a stream. Revoke can cancel an in-flight open.
func (s *Service) reserve(sub *Subscription) error {
	s.mu.Lock()
	defer s.mu.Unlock()
	if s.isClosed() || s.opening[sub.User] != nil {
		return ErrLimit
	}
	if s.subs[sub.User] == nil {
		used := len(s.subs)
		for user := range s.opening {
			if s.subs[user] == nil {
				used++
			}
		}
		if used >= s.maxConnections {
			return ErrLimit
		}
	}
	s.opening[sub.User] = sub
	return nil
}

func (s *Service) install(sub *Subscription, roomID string, err error) error {
	s.mu.Lock()
	defer s.mu.Unlock()
	delete(s.opening, sub.User)
	if err != nil {
		return err
	}
	if sub.Reason != "" {
		return ErrUnauthenticated
	}
	if s.isClosed() {
		return ErrLimit
	}
	if old := s.subs[sub.User]; old != nil {
		old.Reason = "replaced"
		close(old.Views)
	}
	sub.roomID = roomID
	s.subs[sub.User] = sub
	return nil
}

// Revoke closes the live stream immediately. The next tick persists disconnect time.
func (s *Service) Revoke(user, token string) {
	s.mu.Lock()
	defer s.mu.Unlock()
	if pending := s.opening[user]; pending != nil && (token == "" || pending.Token == token) {
		pending.Reason = "unauthenticated"
	}
	if sub := s.subs[user]; sub != nil && (token == "" || sub.Token == token) {
		sub.Reason = "unauthenticated"
		close(sub.Views)
		delete(s.subs, user)
	}
}

func (s *Service) Subscribe(ctx context.Context, code, user, token string) (*Subscription, error) {
	release, err := s.lockRoom(ctx, code)
	if err != nil {
		return nil, err
	}
	defer release()
	sub := &Subscription{Code: code, User: user, Token: token, Views: make(chan game.View, 8)}
	if err = s.reserve(sub); err != nil {
		return nil, err
	}
	changed := false
	var roomID string
	r, err := s.transaction(ctx, func(tx pgx.Tx) (*game.Room, error) {
		r, e := s.load(ctx, tx, code)
		if e != nil {
			return nil, e
		}
		seat := r.Seat(user)
		if seat < 0 {
			return nil, ErrMissing
		}
		roomID = r.ID
		changed = r.Members[seat].OfflineAt != 0
		r.Members[seat].OfflineAt = 0
		if r.Prepare() {
			changed = true
		}
		if r.MaybeStart(time.Now()) {
			changed = true
		}
		if !changed {
			return r, nil
		}
		r.Version++
		return r, s.save(ctx, tx, r)
	})
	if err = s.install(sub, roomID, err); err != nil {
		return nil, err
	}
	if changed {
		s.broadcast(r)
	} else {
		// A transport replacement needs a full initial view, not a new game version.
		s.enqueue(sub, r, r.View(user, time.Now()))
	}
	return sub, nil
}

func (s *Service) Unsubscribe(ctx context.Context, sub *Subscription) {
	// Remove the exact stream even when the request to persist offline times
	// expires while queued. The tick repairs a missing stream on the next scan.
	s.mu.Lock()
	if s.subs[sub.User] != sub {
		s.mu.Unlock()
		return
	}
	delete(s.subs, sub.User)
	close(sub.Views)
	s.mu.Unlock()

	release, err := s.lockRoom(ctx, sub.Code)
	if err != nil {
		return
	}
	defer release()
	s.mu.Lock()
	current := s.subs[sub.User]
	s.mu.Unlock()
	if current != nil {
		return
	}
	r, err := s.transaction(ctx, func(tx pgx.Tx) (*game.Room, error) {
		r, e := s.load(ctx, tx, sub.Code)
		if e != nil {
			return nil, e
		}
		seat := r.Seat(sub.User)
		if r.ID != sub.roomID || seat < 0 || r.Members[seat].OfflineAt != 0 {
			return nil, nil
		}
		r.Members[seat].OfflineAt = time.Now().UnixMilli()
		r.Version++
		return r, s.save(ctx, tx, r)
	})
	if err == nil && r != nil {
		s.broadcast(r)
	}
}

func (s *Service) broadcast(r *game.Room) {
	s.broadcastCommand(r, "", nil)
}

// The per-room lock is held through enqueue. Projection never holds the stream
// registry lock. Only the actor can reuse their own HTTP acknowledgement.
func (s *Service) broadcastCommand(r *game.Room, actor string, ack *game.View) {
	s.mu.Lock()
	recipients := make([]*Subscription, 0, len(r.Members))
	for _, sub := range s.subs {
		if sub.Code == r.Code && (sub.roomID == "" || sub.roomID == r.ID) {
			recipients = append(recipients, sub)
		}
	}
	s.mu.Unlock()
	now := time.Now()
	for _, sub := range recipients {
		if sub.User == actor && ack != nil {
			s.enqueue(sub, r, *ack)
		} else {
			s.enqueue(sub, r, r.View(sub.User, now))
		}
	}
}

func (s *Service) enqueue(sub *Subscription, r *game.Room, v game.View) {
	s.mu.Lock()
	defer s.mu.Unlock()
	if s.subs[sub.User] != sub {
		return
	}
	key := r.CatalogID + "/" + r.SalonRulesDigest
	if r.Engine == game.SalonEngine && sub.sentCatalog == key {
		v.SalonCharacters = nil
		v.SalonBaseRules = nil
	}
	select {
	case sub.Views <- v:
		sub.sentCatalog = key
	default:
		close(sub.Views)
		delete(s.subs, sub.User)
	}
}
