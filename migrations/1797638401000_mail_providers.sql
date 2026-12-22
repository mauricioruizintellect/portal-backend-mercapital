-- Up Migration
-- Conserva las credenciales Postmark existentes y permite guardar cada proveedor por separado.
ALTER TABLE postmark_connection RENAME TO mail_connections;
ALTER TABLE mail_connections ADD COLUMN provider text NOT NULL DEFAULT 'postmark'
  CHECK (provider IN ('postmark','resend'));
ALTER TABLE mail_connections DROP COLUMN id;
ALTER TABLE mail_connections ADD PRIMARY KEY (provider);
ALTER TABLE mail_connections ALTER COLUMN provider DROP DEFAULT;
ALTER TABLE mail_connections ADD COLUMN verified_at timestamptz;
UPDATE mail_connections SET verified_at=updated_at WHERE provider='postmark';

CREATE TABLE mail_delivery (
  id smallint PRIMARY KEY DEFAULT 1 CHECK (id=1),
  provider text NOT NULL CHECK (provider IN ('mock','postmark','resend'))
);
INSERT INTO mail_delivery(id,provider)
SELECT 1, CASE WHEN enabled THEN 'postmark' ELSE 'mock' END
FROM mail_connections WHERE provider='postmark';
