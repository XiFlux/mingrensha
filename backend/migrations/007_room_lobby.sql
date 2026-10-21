-- Room credentials are intentionally outside snapshots, views and command receipts.
ALTER TABLE game_rooms ADD COLUMN is_public boolean NOT NULL DEFAULT true;
ALTER TABLE game_rooms ADD COLUMN password_hash text NOT NULL DEFAULT '';
CREATE INDEX game_rooms_public_lobby ON game_rooms(updated_at DESC)
    WHERE NOT closed AND is_public;
