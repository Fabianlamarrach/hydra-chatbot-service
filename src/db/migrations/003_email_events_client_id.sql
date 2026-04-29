-- Migration 003: Add client_id to email_events for RLS support
-- email_events previously only had lead_id; we denormalize client_id for RLS

ALTER TABLE email_events
  ADD COLUMN IF NOT EXISTS client_id UUID REFERENCES clients(id);

-- Backfill from leads table
UPDATE email_events ee
SET client_id = l.client_id
FROM leads l
WHERE ee.lead_id = l.id
  AND ee.client_id IS NULL;

-- Create index
CREATE INDEX IF NOT EXISTS idx_email_events_client_id ON email_events(client_id);
