-- One synced copy of the vocabulary per account: the same lexi-backup JSON the
-- Transfer screen downloads. `revision` goes up by one on every write, and a
-- write names the revision it was based on, so two devices cannot overwrite
-- each other unseen (see server/postgres-store.ts writeSnapshot).

CREATE TABLE lexi.snapshots (
  account_id uuid        PRIMARY KEY REFERENCES lexi.accounts (id) ON DELETE CASCADE,
  revision   bigint      NOT NULL CHECK (revision > 0),
  data       jsonb       NOT NULL,
  updated_at timestamptz NOT NULL DEFAULT now()
);
