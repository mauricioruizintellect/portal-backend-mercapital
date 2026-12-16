-- Up Migration
CREATE TABLE advisors (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  email varchar(254) NOT NULL UNIQUE CHECK (email = lower(btrim(email)) AND email <> ''),
  name varchar(160) NOT NULL CHECK (btrim(name) <> ''),
  phone varchar(80),
  mobile varchar(80),
  active boolean NOT NULL DEFAULT true,
  photo bytea,
  photo_type varchar(20),
  updated_at timestamptz NOT NULL DEFAULT now(),
  CHECK ((photo IS NULL AND photo_type IS NULL) OR
    (photo IS NOT NULL AND photo_type IS NOT NULL AND photo_type IN ('image/png','image/jpeg')
      AND octet_length(photo) BETWEEN 1 AND 2097152))
);
