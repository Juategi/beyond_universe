CREATE TABLE pull_votes (
  pull integer NOT NULL CHECK (pull > 0), steam_id text NOT NULL REFERENCES accounts,
  revision text NOT NULL, happened bigint NOT NULL, PRIMARY KEY (pull,steam_id)
);
CREATE TRIGGER human_pull_vote BEFORE INSERT OR UPDATE ON pull_votes FOR EACH ROW EXECUTE FUNCTION human_vote();
