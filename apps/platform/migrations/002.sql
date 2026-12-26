CREATE TABLE servers (
  id uuid PRIMARY KEY, owner text NOT NULL REFERENCES accounts(steam_id),
  hash text UNIQUE NOT NULL, address text, info jsonb, expires bigint NOT NULL DEFAULT 0,
  last_beat bigint NOT NULL DEFAULT 0
);
CREATE INDEX servers_active ON servers(expires);
