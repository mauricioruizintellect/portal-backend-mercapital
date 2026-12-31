-- Up Migration
ALTER TABLE users ADD COLUMN otp_enabled boolean NOT NULL DEFAULT true;
