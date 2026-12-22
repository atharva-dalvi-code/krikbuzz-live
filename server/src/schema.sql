CREATE TABLE IF NOT EXISTS users (
  id SERIAL PRIMARY KEY,
  email TEXT NOT NULL UNIQUE,
  name TEXT NOT NULL,
  password_hash TEXT NOT NULL,
  role TEXT NOT NULL DEFAULT 'fan' CHECK (role IN ('fan','admin'))
);
CREATE TABLE IF NOT EXISTS matches (
  id TEXT PRIMARY KEY,
  team_a TEXT NOT NULL,
  team_b TEXT NOT NULL,
  status TEXT NOT NULL DEFAULT 'live',
  game INT NOT NULL DEFAULT 1
);
CREATE TABLE IF NOT EXISTS balls (
  match_id TEXT NOT NULL REFERENCES matches(id),
  seq INT NOT NULL,
  game INT NOT NULL,
  innings INT NOT NULL,
  over_no INT NOT NULL,
  striker TEXT NOT NULL,
  bowler TEXT NOT NULL,
  runs_bat INT NOT NULL DEFAULT 0,
  extra_runs INT NOT NULL DEFAULT 0,
  extra_type TEXT CHECK (extra_type IN ('wide','noball','bye','legbye')),
  wicket_type TEXT,
  player_out TEXT,
  commentary TEXT,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  PRIMARY KEY (match_id, seq)
);
CREATE TABLE IF NOT EXISTS predictions (
  match_id TEXT NOT NULL REFERENCES matches(id),
  user_id INT NOT NULL REFERENCES users(id),
  game INT NOT NULL,
  innings INT NOT NULL,
  over_no INT NOT NULL,
  bucket TEXT NOT NULL CHECK (bucket IN ('0-5','6-10','11+')),
  points INT,
  PRIMARY KEY (match_id, user_id, game, innings, over_no)
);
CREATE TABLE IF NOT EXISTS chat_messages (
  id SERIAL PRIMARY KEY,
  match_id TEXT NOT NULL REFERENCES matches(id),
  user_id INT NOT NULL REFERENCES users(id),
  text TEXT NOT NULL,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now()
);
INSERT INTO matches (id, team_a, team_b) VALUES ('demo','Pune Panthers','Mumbai Mariners')
ON CONFLICT DO NOTHING;
