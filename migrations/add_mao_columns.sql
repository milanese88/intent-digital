-- ==============================================================================
-- Migration: add_mao_columns.sql
-- Description:
--   1. Stores per-property Max Allowable Offer (MAO) assumptions, calculated
--      result, and last saved timestamp on investor_properties.
--   2. Stores global MAO user defaults (including configurable 203(k) threshold)
--      on investor_profile.
--   3. Creates owner-scoped mao_history table to snapshot ARV, asking price,
--      comps_used, assumptions, and calculated MAO result with timestamps so
--      projected numbers can be compared against actual outcomes later.
--   RLS enabled, anon/authenticated revoked (API uses server service role),
--   zero test rows.
-- Target: Supabase PostgreSQL (100% idempotent)
-- ==============================================================================

ALTER TABLE investor_properties
  ADD COLUMN IF NOT EXISTS mao_assumptions jsonb NOT NULL DEFAULT '{}'::jsonb;

ALTER TABLE investor_properties
  ADD COLUMN IF NOT EXISTS mao_result jsonb NOT NULL DEFAULT '{}'::jsonb;

ALTER TABLE investor_properties
  ADD COLUMN IF NOT EXISTS mao_updated_at timestamptz;

ALTER TABLE investor_profile
  ADD COLUMN IF NOT EXISTS mao_defaults jsonb NOT NULL DEFAULT '{}'::jsonb;

CREATE TABLE IF NOT EXISTS mao_history (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  owner_email text NOT NULL,
  property_id uuid NOT NULL REFERENCES investor_properties(id) ON DELETE CASCADE,
  strategy text NOT NULL CHECK (strategy IN ('flip', 'rental', 'brrrr', 'live_in')),
  arv numeric(14, 2),
  asking_price numeric(14, 2),
  comps_used jsonb NOT NULL DEFAULT '[]'::jsonb,
  assumptions jsonb NOT NULL DEFAULT '{}'::jsonb,
  result jsonb NOT NULL DEFAULT '{}'::jsonb,
  created_at timestamptz NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS idx_mao_history_owner_property
  ON mao_history (lower(owner_email), property_id, created_at DESC);

ALTER TABLE mao_history ENABLE ROW LEVEL SECURITY;

REVOKE ALL ON mao_history FROM anon, authenticated;
