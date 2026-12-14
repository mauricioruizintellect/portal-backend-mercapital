-- Up Migration
CREATE TABLE recovery_queue (
  user_id uuid PRIMARY KEY REFERENCES users, requested_at timestamptz NOT NULL DEFAULT now()
);
