-- Up Migration
CREATE TABLE postmark_connection (
  id smallint PRIMARY KEY DEFAULT 1 CHECK (id=1),
  sender varchar(254) NOT NULL,
  enabled boolean NOT NULL,
  ciphertext bytea NOT NULL,
  iv bytea NOT NULL CHECK (octet_length(iv)=12),
  auth_tag bytea NOT NULL CHECK (octet_length(auth_tag)=16),
  revision uuid NOT NULL DEFAULT gen_random_uuid(),
  updated_by uuid NOT NULL REFERENCES users,
  updated_at timestamptz NOT NULL DEFAULT now()
);
