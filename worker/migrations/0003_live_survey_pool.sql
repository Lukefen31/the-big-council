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
