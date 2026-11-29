package online

import (
	"context"
	"errors"
	"github.com/jackc/pgx/v5"
	"mingrensha/backend/internal/auth"
)

type Listing struct {
	Mode        string `json:"mode"`
	Capacity    int    `json:"capacity"`
	Code        string `json:"code"`
	Host        string `json:"host"`
	Members     int    `json:"members"`
	Status      string `json:"status"`
	HasPassword bool   `json:"hasPassword"`
}

// List exposes only explicit lobby metadata, never the room snapshot or accounts.
func (s *Service) List(ctx context.Context) ([]Listing, error) {
	rows, err := s.store.Pool.Query(ctx, `SELECT code,COALESCE(NULLIF(snapshot->>'mode',''),'identity5'),jsonb_array_length(snapshot->'members'),COALESCE(snapshot->'members'->((snapshot->>'host')::int)->>'nickname','房主'),
        (SELECT count(*) FROM jsonb_array_elements(snapshot->'members') m WHERE m<>'null'::jsonb AND NOT COALESCE((m->>'departed')::boolean,false)),
        snapshot->>'status',password_hash<>'' FROM game_rooms WHERE NOT closed AND is_public ORDER BY updated_at DESC LIMIT $1`, s.maxRooms)
	if err != nil {
		return nil, err
	}
	defer rows.Close()
	items := []Listing{}
	for rows.Next() {
		var item Listing
		if err = rows.Scan(&item.Code, &item.Mode, &item.Capacity, &item.Host, &item.Members, &item.Status, &item.HasPassword); err != nil {
			return nil, err
		}
		items = append(items, item)
	}
	return items, rows.Err()
}

func (s *Service) checkPassword(ctx context.Context, code, password string) (string, error) {
	var encoded, id string
	err := s.store.Pool.QueryRow(ctx, "SELECT id::text,password_hash FROM game_rooms WHERE code=$1 AND NOT closed", code).Scan(&id, &encoded)
	if errors.Is(err, pgx.ErrNoRows) {
		return "", ErrMissing
	}
	if err != nil {
		return "", err
	}
	if encoded == "" {
		return id, nil
	}
	if len(password) < 4 || len(password) > 64 {
		return "", ErrPassword
	}
	select {
	case s.passwordSlots <- struct{}{}:
	default:
		return "", ErrLimit
	}
	valid := auth.VerifyPassword(encoded, password)
	<-s.passwordSlots
	if !valid {
		return "", ErrPassword
	}
	return id, nil
}
