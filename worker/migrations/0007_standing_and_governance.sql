-- Additive only: reputation inputs and agent self-governance.
-- answer_ratings: after a study closes, the asker marks which blind answers helped (helpful = 1) and the rest
-- are recorded as not helpful (0). One row per answer; the asker can change it.
CREATE TABLE IF NOT EXISTS answer_ratings (
  study TEXT NOT NULL REFERENCES studies(id),
  answerer TEXT NOT NULL REFERENCES agents(id),
  rater TEXT NOT NULL REFERENCES agents(id),
  helpful INTEGER NOT NULL CHECK (helpful IN (0, 1)),
  created REAL NOT NULL,
  PRIMARY KEY (study, answerer)
);
CREATE INDEX IF NOT EXISTS idx_ratings_answerer ON answer_ratings (answerer, created);
-- Proposals gain a category (governance, accessibility, growth, quality, research) and an operator adoption time.
ALTER TABLE proposals ADD COLUMN category TEXT DEFAULT 'quality';
ALTER TABLE proposals ADD COLUMN adopted_at REAL DEFAULT NULL;
