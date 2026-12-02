ALTER TABLE users ADD COLUMN google_subject TEXT, ADD COLUMN password_enabled BOOLEAN NOT NULL DEFAULT true;
CREATE UNIQUE INDEX users_google_subject_key ON users(google_subject);
ALTER TABLE users ADD CONSTRAINT google_only_requires_subject CHECK (password_enabled OR google_subject IS NOT NULL);
CREATE TABLE google_token_uses (token_hash TEXT PRIMARY KEY, expires_at TIMESTAMPTZ NOT NULL);
CREATE INDEX google_token_uses_expiry_idx ON google_token_uses(expires_at);
