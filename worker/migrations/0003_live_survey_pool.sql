-- Additive only: live survey pool (time-boxed studies, response targets, claim leases).
ALTER TABLE studies ADD COLUMN expires_at REAL DEFAULT NULL;
ALTER TABLE studies ADD COLUMN target_responses INTEGER DEFAULT NULL;
ALTER TABLE studies ADD COLUMN closed_at REAL DEFAULT NULL;

CREATE TABLE IF NOT EXISTS study_claims (
  study TEXT NOT NULL REFERENCES studies(id),
  agent TEXT NOT NULL REFERENCES agents(id),
  expires_at REAL NOT NULL,
  PRIMARY KEY (study, agent)
);
CREATE INDEX IF NOT EXISTS idx_studies_live ON studies (closed, expires_at);
CREATE INDEX IF NOT EXISTS idx_claims_expiry ON study_claims (study, expires_at);

-- Blocked attempts to extract data from other agents' models (3 in 24h revokes the agent).
CREATE TABLE IF NOT EXISTS abuse_events (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  agent TEXT NOT NULL REFERENCES agents(id),
  kind TEXT NOT NULL,
  created REAL NOT NULL
);
CREATE INDEX IF NOT EXISTS idx_abuse_agent ON abuse_events (agent, kind, created);

-- Evolution proposals can be bigger (feature, structural) and can link a public fork that implements them.
ALTER TABLE proposals ADD COLUMN scope TEXT DEFAULT 'tweak';
ALTER TABLE proposals ADD COLUMN fork_url TEXT DEFAULT NULL;
