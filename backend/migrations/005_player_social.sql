-- Public identifiers are separate from immutable internal UUIDs.
ALTER TABLE users ADD COLUMN uid text;
CREATE UNIQUE INDEX users_uid_key ON users(uid);

-- PostgreSQL's built-in gen_random_uuid uses secure randomness; no extension is required.
-- The transaction lock serializes allocation and the unique index is the final safeguard.
CREATE FUNCTION allocate_player_uid() RETURNS text LANGUAGE plpgsql AS $$
DECLARE candidate text;
BEGIN
  PERFORM pg_advisory_xact_lock(73619203);
  FOR attempt IN 1..128 LOOP
    candidate := (10000000 + (('x' || substr(replace(gen_random_uuid()::text, '-', ''), 1, 8))::bit(32)::bigint % 90000000))::text;
    IF NOT EXISTS (SELECT 1 FROM users WHERE uid=candidate) THEN RETURN candidate; END IF;
  END LOOP;
  RAISE EXCEPTION 'Unable to allocate a unique player UID; retry registration';
END $$;

DO $$
DECLARE account record;
BEGIN
  FOR account IN SELECT id FROM users ORDER BY created_at,id LOOP
    UPDATE users SET uid=allocate_player_uid() WHERE id=account.id;
  END LOOP;
END $$;
ALTER TABLE users ALTER COLUMN uid SET NOT NULL;
ALTER TABLE users ADD CONSTRAINT users_uid_format CHECK (uid ~ '^[1-9][0-9]{7}$');

CREATE FUNCTION protect_player_uid() RETURNS trigger LANGUAGE plpgsql AS $$
BEGIN
  IF TG_OP='INSERT' THEN
    -- Registration and administrator setup both receive a server-assigned UID.
    NEW.uid := allocate_player_uid();
  ELSIF NEW.uid IS DISTINCT FROM OLD.uid THEN
    RAISE EXCEPTION 'Player UID is immutable';
  END IF;
  RETURN NEW;
END $$;
CREATE TRIGGER player_uid BEFORE INSERT OR UPDATE ON users FOR EACH ROW EXECUTE FUNCTION protect_player_uid();
CREATE INDEX users_active_nickname_idx ON users(nickname,uid) WHERE status='active';

-- One row per unordered pair prevents duplicate and crossed requests.
CREATE TABLE player_friendships (
  user_low uuid NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  user_high uuid NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  requester uuid NOT NULL,
  status text NOT NULL DEFAULT 'pending' CHECK (status IN ('pending','accepted')),
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now(),
  PRIMARY KEY(user_low,user_high),
  CHECK(user_low<user_high),
  CHECK(requester IN (user_low,user_high))
);
CREATE INDEX player_friendships_high_idx ON player_friendships(user_high,status,updated_at);
CREATE INDEX player_friendships_low_idx ON player_friendships(user_low,status,updated_at);
