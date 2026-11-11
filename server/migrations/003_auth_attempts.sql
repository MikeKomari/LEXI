-- Fixed-window counters that rate-limit log in and sign-up (server/rate-limit.ts).
-- `bucket` is the SHA-256 of "<limit name>:<client address or username>", so
-- the table never holds a raw IP address or a username.

CREATE TABLE lexi.auth_attempts (
  bucket       bytea       PRIMARY KEY,
  window_start timestamptz NOT NULL,
  count        integer     NOT NULL CHECK (count > 0)
);

-- Lets the occasional prune of old windows skip a full scan.
CREATE INDEX auth_attempts_window_start_idx ON lexi.auth_attempts (window_start);
