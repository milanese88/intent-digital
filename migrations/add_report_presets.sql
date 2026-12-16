-- ==============================================================================
-- Migration: add_report_presets.sql
-- Description:
--   Saved looks for the Deal Report / PDF ("Report Designer").
--   Each row is one named preset: fonts, sizes, colors, frames (settings jsonb).
--   One preset per owner can be the default; the report, Export PDF and
--   shared partner links use it.
--   RLS enabled, no access for anon/authenticated (API uses the service
--   connection), zero test rows.
-- Target: Supabase PostgreSQL (100% idempotent)
-- ==============================================================================

CREATE TABLE IF NOT EXISTS report_presets (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  owner_email text NOT NULL,
  name text NOT NULL,
  settings jsonb NOT NULL DEFAULT '{}'::jsonb,
  is_default boolean NOT NULL DEFAULT false,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS idx_report_presets_owner
  ON report_presets (lower(owner_email), created_at);

-- At most one default preset per owner
CREATE UNIQUE INDEX IF NOT EXISTS uq_report_presets_one_default
  ON report_presets (lower(owner_email))
  WHERE is_default;

ALTER TABLE report_presets ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON report_presets FROM anon, authenticated;
