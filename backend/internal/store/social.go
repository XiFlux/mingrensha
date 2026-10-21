package store

import (
	"context"
	"errors"
	"time"

	"github.com/jackc/pgx/v5"
)

// PlayerCard is deliberately independent of User: login names and internal IDs stay private.
type PlayerCard struct {
	UID       string    `json:"uid"`
	Nickname  string    `json:"nickname"`
	CreatedAt time.Time `json:"createdAt"`
}
type PlayerMatch struct {
	PlayerCard
	Relationship string `json:"relationship"`
}
type FriendEntry struct {
	PlayerMatch
	UpdatedAt time.Time `json:"updatedAt"`
}

var ErrFriendAction = errors.New("friendship action is not available")

const relationshipSQL = `CASE WHEN u.id=$1::uuid THEN 'self' WHEN f.status='accepted' THEN 'friends' WHEN f.requester=$1::uuid THEN 'outgoing' WHEN f.status='pending' THEN 'incoming' ELSE 'none' END`
const friendJoinSQL = ` LEFT JOIN player_friendships f ON f.user_low=least(u.id,$1::uuid) AND f.user_high=greatest(u.id,$1::uuid) `

func (s *Store) PlayerCard(ctx context.Context, uid string) (PlayerCard, error) {
	var p PlayerCard
	err := s.Pool.QueryRow(ctx, "SELECT uid,nickname,created_at FROM users WHERE uid=$1 AND status='active'", uid).Scan(&p.UID, &p.Nickname, &p.CreatedAt)
	if errors.Is(err, pgx.ErrNoRows) {
		err = ErrNotFound
	}
	return p, err
}

func (s *Store) SearchPlayers(ctx context.Context, actor, kind, query string, limit, offset int) ([]PlayerMatch, int, error) {
	tx, err := s.Pool.BeginTx(ctx, pgx.TxOptions{IsoLevel: pgx.RepeatableRead, AccessMode: pgx.ReadOnly})
	if err != nil {
		return nil, 0, err
	}
	defer tx.Rollback(ctx)
	field := "u.nickname"
	if kind == "uid" {
		field = "u.uid"
	}
	filter := " WHERE u.status='active' AND " + field + "=$2"
	var total int
	if err = tx.QueryRow(ctx, "SELECT count(*) FROM users u WHERE u.status='active' AND "+field+"=$1", query).Scan(&total); err != nil {
		return nil, 0, err
	}
	rows, err := tx.Query(ctx, "SELECT u.uid,u.nickname,u.created_at,"+relationshipSQL+" FROM users u"+friendJoinSQL+filter+" ORDER BY u.uid LIMIT $3 OFFSET $4", actor, query, limit, offset)
	if err != nil {
		return nil, 0, err
	}
	items := []PlayerMatch{}
	for rows.Next() {
		var p PlayerMatch
		if err = rows.Scan(&p.UID, &p.Nickname, &p.CreatedAt, &p.Relationship); err != nil {
			rows.Close()
			return nil, 0, err
		}
		items = append(items, p)
	}
	rows.Close()
	if err = rows.Err(); err != nil {
		return nil, 0, err
	}
	return items, total, tx.Commit(ctx)
}

func (s *Store) Friends(ctx context.Context, actor, kind string, limit, offset int) ([]FriendEntry, int, error) {
	tx, err := s.Pool.BeginTx(ctx, pgx.TxOptions{IsoLevel: pgx.RepeatableRead, AccessMode: pgx.ReadOnly})
	if err != nil {
		return nil, 0, err
	}
	defer tx.Rollback(ctx)
	filter := ` WHERE (f.user_low=$1::uuid OR f.user_high=$1::uuid) AND u.status='active' AND `
	switch kind {
	case "incoming":
		filter += `f.status='pending' AND f.requester<>$1::uuid`
	case "outgoing":
		filter += `f.status='pending' AND f.requester=$1::uuid`
	default:
		filter += `f.status='accepted'`
	}
	from := ` FROM player_friendships f JOIN users u ON u.id=CASE WHEN f.user_low=$1::uuid THEN f.user_high ELSE f.user_low END`
	var total int
	if err = tx.QueryRow(ctx, "SELECT count(*)"+from+filter, actor).Scan(&total); err != nil {
		return nil, 0, err
	}
	rows, err := tx.Query(ctx, "SELECT u.uid,u.nickname,u.created_at,"+relationshipSQL+",f.updated_at"+from+filter+" ORDER BY f.updated_at DESC,u.uid LIMIT $2 OFFSET $3", actor, limit, offset)
	if err != nil {
		return nil, 0, err
	}
	items := []FriendEntry{}
	for rows.Next() {
		var p FriendEntry
		if err = rows.Scan(&p.UID, &p.Nickname, &p.CreatedAt, &p.Relationship, &p.UpdatedAt); err != nil {
			rows.Close()
			return nil, 0, err
		}
		items = append(items, p)
	}
	rows.Close()
	if err = rows.Err(); err != nil {
		return nil, 0, err
	}
	return items, total, tx.Commit(ctx)
}

func (s *Store) FriendAction(ctx context.Context, actor, uid, action string) (string, error) {
	tx, err := s.Pool.Begin(ctx)
	if err != nil {
		return "", err
	}
	defer tx.Rollback(ctx)
	// Use the management lock before account rows, matching administrator ban transactions.
	if _, err = tx.Exec(ctx, "SELECT pg_advisory_xact_lock(73619202)"); err != nil {
		return "", err
	}
	// Lock both accounts in stable order; bans cannot race a successful mutation.
	rows, err := tx.Query(ctx, `SELECT id::text,status FROM users WHERE id=$1 OR uid=$2 ORDER BY id FOR UPDATE`, actor, uid)
	if err != nil {
		return "", err
	}
	target := ""
	valid := 0
	for rows.Next() {
		var id, status string
		if err = rows.Scan(&id, &status); err != nil {
			rows.Close()
			return "", err
		}
		if status == "active" {
			valid++
		}
		if id != actor {
			target = id
		}
	}
	rows.Close()
	if err = rows.Err(); err != nil {
		return "", err
	}
	if target == "" || valid != 2 {
		return "", ErrNotFound
	}
	low, high := actor, target
	if low > high {
		low, high = high, low
	}
	switch action {
	case "request":
		_, err = tx.Exec(ctx, `INSERT INTO player_friendships(user_low,user_high,requester) VALUES($1,$2,$3) ON CONFLICT DO NOTHING`, low, high, actor)
	case "accept":
		tag, e := tx.Exec(ctx, `UPDATE player_friendships SET status='accepted',updated_at=now() WHERE user_low=$1 AND user_high=$2 AND status='pending' AND requester<>$3`, low, high, actor)
		err = e
		if err == nil && tag.RowsAffected() != 1 {
			return "", ErrFriendAction
		}
	case "reject", "cancel", "remove":
		condition := `status='accepted'`
		if action == "reject" {
			condition = `status='pending' AND requester<>$3`
		}
		if action == "cancel" {
			condition = `status='pending' AND requester=$3`
		}
		args := []any{low, high}
		if action != "remove" {
			args = append(args, actor)
		}
		tag, e := tx.Exec(ctx, `DELETE FROM player_friendships WHERE user_low=$1 AND user_high=$2 AND `+condition, args...)
		err = e
		if err == nil && tag.RowsAffected() != 1 {
			return "", ErrFriendAction
		}
	default:
		return "", ErrFriendAction
	}
	if err != nil {
		return "", err
	}
	relationship := "none"
	err = tx.QueryRow(ctx, `SELECT CASE WHEN status='accepted' THEN 'friends' WHEN requester=$3 THEN 'outgoing' ELSE 'incoming' END FROM player_friendships WHERE user_low=$1 AND user_high=$2`, low, high, actor).Scan(&relationship)
	if err != nil && !errors.Is(err, pgx.ErrNoRows) {
		return "", err
	}
	return relationship, tx.Commit(ctx)
}
