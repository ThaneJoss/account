-- One encrypted default per OAuth subject. Only the account Worker can decrypt it.
CREATE TABLE openai_keys (
  user_id TEXT PRIMARY KEY NOT NULL,
  version TEXT NOT NULL,
  iv TEXT NOT NULL,
  ciphertext TEXT NOT NULL,
  last4 TEXT NOT NULL CHECK (length(last4) = 4),
  state TEXT NOT NULL CHECK (state IN ('active', 'exhausted', 'invalid', 'blocked')),
  lease_id TEXT,
  lease_until INTEGER NOT NULL DEFAULT 0,
  updated_at INTEGER NOT NULL DEFAULT (unixepoch())
) STRICT;
