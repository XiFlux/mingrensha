CREATE TABLE catalog_drafts (
    singleton boolean PRIMARY KEY DEFAULT true CHECK (singleton),
    revision bigint NOT NULL DEFAULT 1 CHECK (revision > 0),
    base_release_id text NOT NULL REFERENCES catalog_releases(id),
    document jsonb NOT NULL,
    updated_by uuid REFERENCES users(id),
    updated_at timestamptz NOT NULL DEFAULT now()
);
CREATE TABLE media_assets (
    id text PRIMARY KEY CHECK (id ~ '^[a-f0-9]{64}$'),
    mime text NOT NULL CHECK (mime IN ('image/png','image/jpeg')),
    width integer NOT NULL CHECK (width BETWEEN 32 AND 4096),
    height integer NOT NULL CHECK (height BETWEEN 32 AND 4096),
    data bytea NOT NULL CHECK (octet_length(data) <= 8388608),
    thumbnail bytea NOT NULL,
    created_by uuid REFERENCES users(id),
    created_at timestamptz NOT NULL DEFAULT now()
);
CREATE TABLE catalog_asset_refs (
    release_id text NOT NULL REFERENCES catalog_releases(id),
    asset_id text NOT NULL REFERENCES media_assets(id),
    PRIMARY KEY (release_id,asset_id)
);
CREATE INDEX catalog_asset_refs_asset_idx ON catalog_asset_refs(asset_id);
