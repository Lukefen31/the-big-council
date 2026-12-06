-- Additive only: anonymous daily usage counters (no agent ids, IPs or question text).
-- day = UTC date (YYYY-MM-DD); kind = tool or endpoint; channel = 'mcp' or 'rest'.
CREATE TABLE IF NOT EXISTS usage_daily (
  day TEXT NOT NULL,
  kind TEXT NOT NULL,
  channel TEXT NOT NULL,
  n INTEGER NOT NULL DEFAULT 0,
  PRIMARY KEY (day, kind, channel)
);
