-- Up Migration
CREATE TABLE activation_batches (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  admin_id uuid NOT NULL REFERENCES users,
  request_key uuid NOT NULL,
  payload_hash bytea NOT NULL,
  created_at timestamptz NOT NULL DEFAULT now(),
  UNIQUE(admin_id, request_key)
);

CREATE TABLE client_invitations (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  batch_id uuid NOT NULL REFERENCES activation_batches,
  user_id uuid NOT NULL REFERENCES users,
  account_id varchar(18) NOT NULL,
  account_name varchar(255) NOT NULL,
  account_type text NOT NULL CHECK (account_type IN ('natural','juridica')),
  email text NOT NULL CHECK (email = lower(btrim(email))),
  status text NOT NULL DEFAULT 'pending'
    CHECK (status IN ('pending','sending','sent','unconfirmed','blocked','accepted','cancelled')),
  dispatch_id uuid,
  token_digest bytea UNIQUE,
  expires_at timestamptz,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now(),
  accepted_at timestamptz,
  CHECK ((token_digest IS NULL) = (expires_at IS NULL))
);

CREATE UNIQUE INDEX client_invitation_one_active_per_user ON client_invitations(user_id)
  WHERE status IN ('pending','sending','sent','unconfirmed','blocked');
CREATE INDEX client_invitation_queue ON client_invitations(created_at,id) WHERE status='pending';
CREATE INDEX client_invitation_batch_idx ON client_invitations(batch_id);
CREATE INDEX client_invitation_list_idx ON client_invitations(created_at DESC,id DESC);

-- Impide que una desactivación o un cambio de perfil reviva una invitación al reactivar al usuario.
CREATE OR REPLACE FUNCTION invalidate_user_credentials() RETURNS trigger LANGUAGE plpgsql AS $$
BEGIN
  UPDATE sessions SET revoked_at = now() WHERE user_id = NEW.id AND revoked_at IS NULL;
  DELETE FROM password_tokens WHERE user_id = NEW.id;
  DELETE FROM otp_challenges WHERE user_id = NEW.id;
  UPDATE client_invitations SET status='cancelled', token_digest=NULL, expires_at=NULL, updated_at=now()
  WHERE user_id=NEW.id AND status IN ('pending','sending','sent','unconfirmed','blocked');
  RETURN NEW;
END $$;
