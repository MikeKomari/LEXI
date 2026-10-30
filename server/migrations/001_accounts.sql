-- Accounts and sessions. Run as lexi_owner (npm run db:migrate); lexi_app gets
-- SELECT/INSERT/UPDATE/DELETE on new tables through ALTER DEFAULT PRIVILEGES.

CREATE TABLE lexi.accounts (
  id            uuid        PRIMARY KEY DEFAULT gen_random_uuid(),
  -- Stored already normalised (trimmed, lower case) by domain/account.ts.
  username      text        NOT NULL UNIQUE CHECK (username = lower(username)),
  password_hash text        NOT NULL,
  created_at    timestamptz NOT NULL DEFAULT now()
);

CREATE TABLE lexi.sessions (
  -- SHA-256 of the cookie token; the token itself is never stored.
  token_hash bytea       PRIMARY KEY,
  account_id uuid        NOT NULL REFERENCES lexi.accounts (id) ON DELETE CASCADE,
  created_at timestamptz NOT NULL DEFAULT now(),
  expires_at timestamptz NOT NULL
);

CREATE INDEX sessions_account_id_idx ON lexi.sessions (account_id);
