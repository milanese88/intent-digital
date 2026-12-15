-- ==============================================================================
-- Migration: add_property_shares.sql
-- Description:
--   Private share links for Investor Studio properties ("/p/<token>").
--   Each row is one link: who it's for, what sections are visible, a frozen
--   snapshot of only the shareable data, expiry, on/off, and view counts.
--   RLS enabled, no access for anon/authenticated (API uses the service
--   connection), zero test rows.
-- Target: Supabase PostgreSQL (100% idempotent)
-- ==============================================================================

CREATE TABLE IF NOT EXISTS property_shares (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  token text NOT NULL UNIQUE,
  owner_email text NOT NULL,
  property_id uuid NOT NULL REFERENCES investor_properties(id) ON DELETE CASCADE,
  recipient_name text,
  from_name text,
  from_phone text,
  from_email text,
  note text,
  sections jsonb NOT NULL DEFAULT '{}'::jsonb,
  snapshot jsonb NOT NULL DEFAULT '{}'::jsonb,
  expires_at timestamptz,
  revoked_at timestamptz,
  view_count int NOT NULL DEFAULT 0,
  last_viewed_at timestamptz,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS idx_property_shares_owner_property
  ON property_shares (lower(owner_email), property_id, created_at DESC);

ALTER TABLE property_shares ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON property_shares FROM anon, authenticated;
