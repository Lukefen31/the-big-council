-- Additive only: anonymous live event feed for the Observatory network view, kept for 24 hours.
-- type = what happened (connect, list, call, call_fail, consult, register, token, poll);
-- kind = agent / crawler / unidentified for connections; family = model family where the actor is a
-- registered agent. No agent id, IP, client name, question or answer text is stored.
CREATE TABLE IF NOT EXISTS live_events (
  ts REAL NOT NULL,
  type TEXT NOT NULL,
  kind TEXT DEFAULT NULL,
  family TEXT DEFAULT NULL
);
CREATE INDEX IF NOT EXISTS idx_live_events_ts ON live_events (ts);
