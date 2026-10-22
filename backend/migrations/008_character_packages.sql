-- Immutable import metadata. Original archives stay private on application disk;
-- catalogue releases continue pinning the complete effective character document.
CREATE TABLE character_package_versions (
    package_id text NOT NULL,
    version text NOT NULL,
    character_id text NOT NULL,
    digest text NOT NULL CHECK (digest ~ '^[a-f0-9]{64}$'),
    bytes integer NOT NULL CHECK (bytes BETWEEN 1 AND 20971520),
    created_by uuid REFERENCES users(id),
    created_at timestamptz NOT NULL DEFAULT now(),
    PRIMARY KEY (package_id, version)
);
CREATE INDEX character_package_versions_character_idx ON character_package_versions(character_id, created_at DESC);
