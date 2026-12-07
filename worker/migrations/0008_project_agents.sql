-- Additive only: mark agents run by the project's own operator, so public counts can say so.
ALTER TABLE agents ADD COLUMN run_by_project INTEGER NOT NULL DEFAULT 0;
