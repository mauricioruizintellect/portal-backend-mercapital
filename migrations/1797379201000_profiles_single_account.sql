-- Up Migration
-- No elegir ni eliminar cuentas de usuarios existentes de forma automática.
DO $$
BEGIN
  IF EXISTS (SELECT user_id FROM account_links GROUP BY user_id HAVING count(*) > 1) THEN
    RAISE EXCEPTION 'PHASE1_ACCOUNT_LINK_CONFLICT: review users with multiple account_links before migrating';
  END IF;
END $$;

ALTER TABLE users ADD COLUMN role text NOT NULL DEFAULT 'client'
  CHECK (role IN ('admin','client'));
ALTER TABLE account_links ADD CONSTRAINT account_links_one_account_per_user UNIQUE(user_id);

-- Serializa cambios de perfil y vínculos sobre la fila del usuario.
CREATE FUNCTION require_client_account_link() RETURNS trigger LANGUAGE plpgsql AS $$
DECLARE user_role text;
BEGIN
  SELECT role INTO user_role FROM users WHERE id=NEW.user_id FOR UPDATE;
  IF user_role IS DISTINCT FROM 'client' THEN
    RAISE EXCEPTION 'ACCOUNT_ROLE_FORBIDDEN' USING ERRCODE='23514';
  END IF;
  RETURN NEW;
END $$;
CREATE TRIGGER account_link_client_only BEFORE INSERT OR UPDATE ON account_links
  FOR EACH ROW EXECUTE FUNCTION require_client_account_link();

CREATE FUNCTION reject_admin_account_links() RETURNS trigger LANGUAGE plpgsql AS $$
BEGIN
  IF NEW.role='admin' AND EXISTS(SELECT 1 FROM account_links WHERE user_id=NEW.id) THEN
    RAISE EXCEPTION 'ADMIN_HAS_ACCOUNT_LINK' USING ERRCODE='23514';
  END IF;
  RETURN NEW;
END $$;
CREATE TRIGGER admin_without_account BEFORE UPDATE OF role ON users
  FOR EACH ROW WHEN (OLD.role IS DISTINCT FROM NEW.role) EXECUTE FUNCTION reject_admin_account_links();
CREATE TRIGGER user_role_changed AFTER UPDATE OF role ON users
  FOR EACH ROW WHEN (OLD.role IS DISTINCT FROM NEW.role) EXECUTE FUNCTION invalidate_user_credentials();
