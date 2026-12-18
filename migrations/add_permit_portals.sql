-- Permit search pages Claude found for cities the Studio doesn't read automatically.
-- (api/investor/permit-portal.js also creates this table on first use.)
CREATE TABLE IF NOT EXISTS permit_portals (
  city_key TEXT PRIMARY KEY,
  city TEXT NOT NULL,
  county TEXT,
  status TEXT NOT NULL,
  portal JSONB,
  reason TEXT,
  model TEXT,
  created_by TEXT,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);
