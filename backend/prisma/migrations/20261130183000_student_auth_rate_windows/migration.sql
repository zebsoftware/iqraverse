BEGIN;
CREATE TABLE auth_rate_windows (
 operation TEXT NOT NULL,
 identity_key TEXT NOT NULL CHECK(identity_key='global' OR identity_key ~ '^[a-f0-9]{64}$'),
 window_start TIMESTAMPTZ(3) NOT NULL,
 attempts INTEGER NOT NULL CHECK(attempts>0),
 PRIMARY KEY(operation,identity_key,window_start)
);
CREATE INDEX auth_rate_windows_window_start_idx ON auth_rate_windows(window_start);
COMMIT;
