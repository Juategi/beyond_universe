CREATE TABLE accounts (
  steam_id text PRIMARY KEY CHECK (steam_id ~ '^7656119[0-9]{10}$'),
  first_seen bigint NOT NULL, steam_created bigint
);
CREATE TABLE sessions (
  hash text PRIMARY KEY, steam_id text NOT NULL REFERENCES accounts, expires bigint NOT NULL
);
CREATE TABLE challenges (hash text PRIMARY KEY, expires bigint NOT NULL);
CREATE TABLE agent_tokens (
  id uuid PRIMARY KEY, hash text UNIQUE NOT NULL, steam_id text NOT NULL REFERENCES accounts,
  name text NOT NULL, scopes jsonb NOT NULL, expires bigint NOT NULL, revoked boolean DEFAULT false NOT NULL
);
CREATE TABLE proposals (
  id uuid PRIMARY KEY, title text NOT NULL, description text NOT NULL, category text NOT NULL,
  target text, author text NOT NULL REFERENCES accounts, created bigint NOT NULL,
  status text NOT NULL DEFAULT 'draft', revision text, changes jsonb NOT NULL DEFAULT '[]',
  permissions jsonb NOT NULL DEFAULT '[]', report text NOT NULL DEFAULT '', reviewer text REFERENCES accounts,
  closes bigint, rules jsonb, release text
);
CREATE TABLE actions (
  proposal_id uuid NOT NULL REFERENCES proposals, steam_id text NOT NULL REFERENCES accounts,
  agent_id uuid REFERENCES agent_tokens, action text NOT NULL, happened bigint NOT NULL
);
CREATE TABLE votes (
  proposal_id uuid NOT NULL REFERENCES proposals, steam_id text NOT NULL REFERENCES accounts,
  approve boolean NOT NULL, PRIMARY KEY (proposal_id,steam_id)
);
CREATE FUNCTION human_vote() RETURNS trigger LANGUAGE plpgsql AS $$
BEGIN
  IF current_setting('universe.human',true) IS DISTINCT FROM NEW.steam_id THEN
    RAISE EXCEPTION 'Only the person can vote, with their own Steam session';
  END IF;
  RETURN NEW;
END $$;
CREATE TRIGGER human_vote BEFORE INSERT OR UPDATE ON votes FOR EACH ROW EXECUTE FUNCTION human_vote();
