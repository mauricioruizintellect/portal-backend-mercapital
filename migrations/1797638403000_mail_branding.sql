-- Up Migration
CREATE TABLE mail_branding (
  id smallint PRIMARY KEY DEFAULT 1 CHECK (id=1),
  logo bytea,
  content_type text,
  revision uuid NOT NULL DEFAULT gen_random_uuid(),
  updated_at timestamptz NOT NULL DEFAULT now(),
  updated_by uuid REFERENCES users(id),
  CHECK ((logo IS NULL AND content_type IS NULL) OR
    (logo IS NOT NULL AND octet_length(logo) BETWEEN 1 AND 524288 AND
     content_type IS NOT NULL AND content_type IN ('image/png','image/jpeg')))
);
INSERT INTO mail_branding(id) VALUES(1);
