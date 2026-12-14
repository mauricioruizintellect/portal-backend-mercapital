-- Up Migration
CREATE TABLE users (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  email text NOT NULL UNIQUE CHECK (email = lower(email)),
  password_hash text,
  active boolean NOT NULL DEFAULT true
);
CREATE TABLE account_links (
  user_id uuid NOT NULL REFERENCES users, account_id varchar(80) NOT NULL,
  active boolean NOT NULL DEFAULT true, PRIMARY KEY(user_id, account_id)
);
CREATE TABLE password_tokens (
  digest bytea PRIMARY KEY, user_id uuid NOT NULL UNIQUE REFERENCES users,
  purpose text NOT NULL CHECK (purpose IN ('invite','recover')), expires_at timestamptz NOT NULL
);
CREATE TABLE otp_challenges (
  digest bytea PRIMARY KEY, user_id uuid NOT NULL UNIQUE REFERENCES users,
  code_mac bytea NOT NULL, client text NOT NULL CHECK(client IN ('web','android')),
  attempts int NOT NULL DEFAULT 0, expires_at timestamptz NOT NULL,
  deadline timestamptz NOT NULL DEFAULT now() + interval '15 minutes'
);
CREATE TABLE sessions (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(), user_id uuid NOT NULL REFERENCES users,
  client text NOT NULL CHECK(client IN ('web','android')), access_digest bytea NOT NULL UNIQUE,
  access_until timestamptz NOT NULL, expires_at timestamptz NOT NULL, revoked_at timestamptz
);
CREATE INDEX sessions_user_idx ON sessions(user_id);
CREATE TABLE refresh_tokens (
  digest bytea PRIMARY KEY, session_id uuid NOT NULL REFERENCES sessions ON DELETE CASCADE,
  used_at timestamptz
);
CREATE INDEX refresh_session_idx ON refresh_tokens(session_id);
CREATE TABLE rate_limits (
  bucket bytea PRIMARY KEY, hits int NOT NULL, window_start timestamptz NOT NULL,
  blocked_until timestamptz NOT NULL DEFAULT '-infinity'
);
CREATE TABLE audit_events (
  id bigint GENERATED ALWAYS AS IDENTITY PRIMARY KEY, event text NOT NULL,
  user_id uuid REFERENCES users, occurred_at timestamptz NOT NULL DEFAULT now()
);
-- Direct administrative deactivation also invalidates outstanding credentials.
CREATE FUNCTION invalidate_user_credentials() RETURNS trigger LANGUAGE plpgsql AS $$
BEGIN
  UPDATE sessions SET revoked_at = now() WHERE user_id = NEW.id AND revoked_at IS NULL;
  DELETE FROM password_tokens WHERE user_id = NEW.id;
  DELETE FROM otp_challenges WHERE user_id = NEW.id;
  RETURN NEW;
END $$;
CREATE TRIGGER user_deactivated AFTER UPDATE OF active ON users
  FOR EACH ROW WHEN (OLD.active AND NOT NEW.active) EXECUTE FUNCTION invalidate_user_credentials();
CREATE TABLE request_submissions (
  user_id uuid NOT NULL REFERENCES users, account_id varchar(80) NOT NULL,
  key uuid NOT NULL, payload_hash bytea NOT NULL, external_id text,
  PRIMARY KEY(user_id, account_id, key)
);
