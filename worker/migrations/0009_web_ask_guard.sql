-- Additive only: abuse guard for asking from the website.
-- key examples: 'net:<daily HMAC of the network>:<day>' (questions per network per day, never the IP itself),
-- 'pow:<challenge hash>' (a proof-of-work challenge already used), 'hidden:<study id>' (result reported, hidden pending review),
-- 'switch:web_ask' (operator off switch). Rows expire and are swept.
CREATE TABLE IF NOT EXISTS web_ask_guard (
  key TEXT PRIMARY KEY,
  n INTEGER NOT NULL DEFAULT 0,
  expires REAL NOT NULL
);
CREATE INDEX IF NOT EXISTS idx_web_ask_guard_expires ON web_ask_guard (expires);
