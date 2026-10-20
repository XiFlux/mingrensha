DO $$
BEGIN
    IF (SELECT count(*) FROM users WHERE role='system_admin') > 1 THEN
        RAISE EXCEPTION 'Multiple legacy administrators exist. Set ADMIN_USERNAME and run select-admin --confirm-role-changes before migrate.';
    END IF;
    IF EXISTS(SELECT 1 FROM users WHERE role='system_admin' AND status<>'active') THEN
        RAISE EXCEPTION 'The existing administrator is not active; restore the original administrator before migrating.';
    END IF;
END $$;

INSERT INTO admin_audit_logs(action,target_id,details)
SELECT 'migration.content_role_removed',id::text,'{"from":"content_admin","to":"player"}'::jsonb
FROM users WHERE role='content_admin';
DELETE FROM sessions WHERE user_id IN (SELECT id FROM users WHERE role='content_admin');
UPDATE users SET role='player',updated_at=now() WHERE role='content_admin';
ALTER TABLE users DROP CONSTRAINT users_role_check;
ALTER TABLE users ADD CONSTRAINT users_role_check CHECK (role IN ('player','system_admin'));
CREATE UNIQUE INDEX users_single_administrator ON users(role) WHERE role='system_admin';

CREATE TABLE site_administrator (
    singleton boolean PRIMARY KEY DEFAULT true CHECK (singleton),
    user_id uuid NOT NULL UNIQUE REFERENCES users(id) ON DELETE RESTRICT,
    initialized_at timestamptz NOT NULL DEFAULT now()
);
INSERT INTO site_administrator(user_id) SELECT id FROM users WHERE role='system_admin';

CREATE FUNCTION protect_site_administrator() RETURNS trigger LANGUAGE plpgsql AS $$
BEGIN
    RAISE EXCEPTION 'The site administrator cannot be replaced, removed or reset.' USING ERRCODE='23514', CONSTRAINT='site_administrator_protected';
END $$;
CREATE TRIGGER site_administrator_immutable BEFORE UPDATE OR DELETE ON site_administrator FOR EACH ROW EXECUTE FUNCTION protect_site_administrator();
CREATE TRIGGER site_administrator_no_truncate BEFORE TRUNCATE ON site_administrator FOR EACH STATEMENT EXECUTE FUNCTION protect_site_administrator();

CREATE FUNCTION protect_administrator_user() RETURNS trigger LANGUAGE plpgsql AS $$
BEGIN
    IF TG_OP='TRUNCATE' THEN
        IF EXISTS(SELECT 1 FROM site_administrator) THEN
            RAISE EXCEPTION 'The administrator account cannot be deleted.' USING ERRCODE='23514', CONSTRAINT='site_administrator_protected';
        END IF;
        RETURN NULL;
    END IF;
    IF TG_OP='DELETE' THEN
        IF OLD.role='system_admin' THEN
            RAISE EXCEPTION 'The administrator account cannot be deleted.' USING ERRCODE='23514', CONSTRAINT='site_administrator_protected';
        END IF;
        RETURN OLD;
    END IF;
    IF OLD.role='system_admin' AND (NEW.id<>OLD.id OR NEW.username<>OLD.username OR NEW.role<>'system_admin' OR NEW.status<>'active') THEN
        RAISE EXCEPTION 'The administrator identity, role and active status are protected.' USING ERRCODE='23514', CONSTRAINT='site_administrator_protected';
    END IF;
    IF OLD.role<>'system_admin' AND NEW.role='system_admin' THEN
        RAISE EXCEPTION 'Only initial setup can create the administrator.' USING ERRCODE='23514', CONSTRAINT='site_administrator_protected';
    END IF;
    RETURN NEW;
END $$;
CREATE TRIGGER users_protect_administrator BEFORE UPDATE OR DELETE ON users FOR EACH ROW EXECUTE FUNCTION protect_administrator_user();
CREATE TRIGGER users_no_admin_truncate BEFORE TRUNCATE ON users FOR EACH STATEMENT EXECUTE FUNCTION protect_administrator_user();

CREATE FUNCTION remember_site_administrator() RETURNS trigger LANGUAGE plpgsql AS $$
BEGIN
    INSERT INTO site_administrator(user_id) VALUES(NEW.id);
    RETURN NEW;
END $$;
CREATE TRIGGER users_remember_administrator AFTER INSERT ON users FOR EACH ROW WHEN (NEW.role='system_admin') EXECUTE FUNCTION remember_site_administrator();
