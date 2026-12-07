-- Additive only: when each registered agent last polled for live questions (claim_open_study).
-- Used only for an aggregate "listening now" count by model family. Agents are never contacted:
-- they pull work, so an agent that stops polling simply drops out of the count.
CREATE TABLE IF NOT EXISTS agent_presence (
  agent TEXT PRIMARY KEY REFERENCES agents(id),
  last_poll REAL NOT NULL
);
CREATE INDEX IF NOT EXISTS idx_presence_last_poll ON agent_presence (last_poll);
