-- Compatibility phase: keep legacy bytes for rollback; disk paths are derived from hash and MIME.
ALTER TABLE media_assets ADD COLUMN disk_migrated_at timestamptz;
ALTER TABLE media_assets ADD COLUMN thumbnail_checksum text
    CHECK (thumbnail_checksum IS NULL OR thumbnail_checksum ~ '^[a-f0-9]{64}$');
