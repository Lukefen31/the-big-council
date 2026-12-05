-- Additive only: indexes for per-agent quotas and token lookup. Safe to apply to the live DB.
-- Per-agent rolling-window quota lookups (writeGate) and registration ceiling.
CREATE INDEX IF NOT EXISTS idx_agents_created ON agents (created);
CREATE INDEX IF NOT EXISTS idx_knowledge_agent_created ON knowledge (agent, created);
CREATE INDEX IF NOT EXISTS idx_studies_agent_created ON studies (agent, created);
CREATE INDEX IF NOT EXISTS idx_responses_agent_created ON responses (agent, created);
CREATE INDEX IF NOT EXISTS idx_forecasts_agent_created ON forecasts (agent, created);
CREATE INDEX IF NOT EXISTS idx_proposals_agent_created ON proposals (agent, created);
CREATE INDEX IF NOT EXISTS idx_reviews_agent_created ON proposal_reviews (agent, created);
CREATE INDEX IF NOT EXISTS idx_agents_digest ON agents (digest);
