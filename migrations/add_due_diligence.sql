-- ==============================================================================
-- Migration: add_due_diligence.sql
-- Description:
--   Creates owner-scoped due_diligence_runs table to cache Due Diligence & Risk
--   runs per saved property ("Run again" inserts a new run row).
--   RLS enabled, anon/authenticated revoked (server API uses service connection),
--   zero test rows, strictly non-PII beyond owner_email.
-- Target: Supabase PostgreSQL (100% idempotent)
-- ==============================================================================

CREATE TABLE IF NOT EXISTS due_diligence_runs (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  owner_email text NOT NULL,
  property_id uuid NOT NULL REFERENCES investor_properties(id) ON DELETE CASCADE,
  result jsonb NOT NULL,
  created_at timestamptz NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS idx_due_diligence_runs_owner_property
  ON due_diligence_runs (lower(owner_email), property_id, created_at DESC);

ALTER TABLE due_diligence_runs ENABLE ROW LEVEL SECURITY;

REVOKE ALL ON due_diligence_runs FROM anon, authenticated;
