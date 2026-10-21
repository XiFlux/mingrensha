-- Online room state is private. Only the explicit personal projection is sent to players.
CREATE TABLE game_rooms (
 id uuid PRIMARY KEY,
 code text NOT NULL CHECK(code ~ '^[1-9][0-9]{5}$'),
 creator uuid NOT NULL REFERENCES users(id),
 version bigint NOT NULL,
 closed boolean NOT NULL DEFAULT false,
 snapshot jsonb NOT NULL,
 updated_at timestamptz NOT NULL DEFAULT now()
);
CREATE UNIQUE INDEX game_rooms_active_code ON game_rooms(code) WHERE NOT closed;
CREATE INDEX game_rooms_cleanup ON game_rooms(updated_at) WHERE closed;
CREATE TABLE game_room_members (
 user_id uuid PRIMARY KEY REFERENCES users(id),
 room_id uuid NOT NULL REFERENCES game_rooms(id) ON DELETE CASCADE,
 seat integer NOT NULL CHECK(seat BETWEEN 0 AND 4),
 UNIQUE(room_id,seat)
);
CREATE TABLE game_commands (
 room_id uuid NOT NULL REFERENCES game_rooms(id) ON DELETE CASCADE,
 actor uuid NOT NULL REFERENCES users(id),
 command_id uuid NOT NULL,
 payload_hash text NOT NULL,
 applied_version bigint NOT NULL,
 PRIMARY KEY(room_id,actor,command_id)
);
-- Results survive expiration of room snapshots. One result per immutable match ID.
CREATE TABLE game_results (
 match_id uuid PRIMARY KEY,
 room_id uuid NOT NULL,
 result text NOT NULL,
 finished_at timestamptz NOT NULL DEFAULT now()
);
-- Separate allocation from content publishing; leave migration 005 immutable.
CREATE OR REPLACE FUNCTION allocate_player_uid() RETURNS text LANGUAGE plpgsql AS $$
DECLARE candidate text;
BEGIN
 PERFORM pg_advisory_xact_lock(73619204);
 FOR attempt IN 1..128 LOOP
  candidate := (10000000 + (('x' || substr(replace(gen_random_uuid()::text, '-', ''), 1, 8))::bit(32)::bigint % 90000000))::text;
  IF NOT EXISTS(SELECT 1 FROM users WHERE uid=candidate) THEN RETURN candidate; END IF;
 END LOOP;
 RAISE EXCEPTION 'Unable to allocate a unique player UID; retry registration';
END $$;
