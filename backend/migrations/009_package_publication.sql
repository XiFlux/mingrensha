CREATE TABLE catalog_public_releases (
    release_id text PRIMARY KEY REFERENCES catalog_releases(id)
);

INSERT INTO catalog_public_releases (release_id)
SELECT release_id FROM catalog_current
UNION
SELECT r.id FROM catalog_releases r JOIN admin_audit_logs a
  ON (r.id = a.target_id OR r.id = a.details->>'previousReleaseId')
 WHERE a.action IN ('catalog.publish', 'catalog.rollback');

CREATE TABLE catalog_public_packages (
    release_id text NOT NULL REFERENCES catalog_public_releases(release_id),
    digest text NOT NULL CHECK (digest ~ '^[a-f0-9]{64}$'),
    PRIMARY KEY (release_id, digest)
);
CREATE INDEX catalog_public_packages_digest_idx ON catalog_public_packages(digest);
