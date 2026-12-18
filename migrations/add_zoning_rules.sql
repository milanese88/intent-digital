-- Setback rules read from city codes for districts not in the typed-in library.
-- (api/investor/zoning-rules.js also creates this table on first use.)
CREATE TABLE IF NOT EXISTS zoning_rules (
  municipality TEXT NOT NULL,
  zoning_code TEXT NOT NULL,
  county TEXT,
  status TEXT NOT NULL,
  rules JSONB,
  reason TEXT,
  model TEXT,
  created_by TEXT,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  PRIMARY KEY (municipality, zoning_code)
);
