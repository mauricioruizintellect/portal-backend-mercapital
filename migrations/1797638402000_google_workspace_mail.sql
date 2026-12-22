-- Up Migration
ALTER TABLE mail_connections DROP CONSTRAINT mail_connections_provider_check;
ALTER TABLE mail_connections ADD CONSTRAINT mail_connections_provider_check
  CHECK (provider IN ('postmark','resend','google'));
ALTER TABLE mail_delivery DROP CONSTRAINT mail_delivery_provider_check;
ALTER TABLE mail_delivery ADD CONSTRAINT mail_delivery_provider_check
  CHECK (provider IN ('mock','postmark','resend','google'));
