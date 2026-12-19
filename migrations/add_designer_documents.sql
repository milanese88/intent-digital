-- Designer Hub documents (proposals, contracts, guides, questionnaires, mood boards, portfolio).
-- api/designer/documents.js also creates this table on first use.
CREATE TABLE IF NOT EXISTS designer_documents (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  owner_email TEXT NOT NULL,
  kind TEXT NOT NULL,
  source TEXT NOT NULL DEFAULT 'upload',
  title TEXT NOT NULL,
  file_url TEXT,
  file_name TEXT,
  content_type TEXT,
  file_size INTEGER,
  body JSONB,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);
CREATE INDEX IF NOT EXISTS designer_documents_owner_kind ON designer_documents (lower(owner_email), kind);
