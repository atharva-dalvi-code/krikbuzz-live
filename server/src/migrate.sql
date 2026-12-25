
ALTER TABLE balls ADD COLUMN IF NOT EXISTS ball_no INT NOT NULL DEFAULT 1;

CREATE TABLE IF NOT EXISTS summaries (
  match_id TEXT NOT NULL REFERENCES matches(id) ON DELETE CASCADE,
  game INT NOT NULL,
  innings INT NOT NULL,
  team TEXT NOT NULL,
  summary TEXT NOT NULL,
  highlights JSONB NOT NULL,
  ai BOOLEAN NOT NULL,
  PRIMARY KEY (match_id, game, innings)
);
