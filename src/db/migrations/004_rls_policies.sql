-- Migration 004: Enable Row-Level Security on all tenant-data tables
--
-- How it works:
--   Middleware calls: SELECT set_config('app.client_id', $clientId, true)
--   The `true` flag = SET LOCAL (scoped to the current transaction only).
--   Every query in that transaction is automatically filtered by client_id.
--
-- Admin routes that manage clients do NOT query tenant tables directly,
-- so they are unaffected by these policies.
--
-- PgBouncer requirement: run in SESSION pooling mode so SET LOCAL persists
-- for the full transaction duration.

-- ── conversations ────────────────────────────────────────────────────────────
ALTER TABLE conversations ENABLE ROW LEVEL SECURITY;
ALTER TABLE conversations FORCE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS conversations_client_isolation ON conversations;
CREATE POLICY conversations_client_isolation ON conversations
  USING (client_id = current_setting('app.client_id')::UUID);

-- ── messages (isolated via conversations join) ──────────────────────────────
ALTER TABLE messages ENABLE ROW LEVEL SECURITY;
ALTER TABLE messages FORCE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS messages_client_isolation ON messages;
CREATE POLICY messages_client_isolation ON messages
  USING (
    conversation_id IN (
      SELECT id FROM conversations
      WHERE client_id = current_setting('app.client_id')::UUID
    )
  );

-- ── leads ────────────────────────────────────────────────────────────────────
ALTER TABLE leads ENABLE ROW LEVEL SECURITY;
ALTER TABLE leads FORCE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS leads_client_isolation ON leads;
CREATE POLICY leads_client_isolation ON leads
  USING (client_id = current_setting('app.client_id')::UUID);

-- ── email_events ─────────────────────────────────────────────────────────────
ALTER TABLE email_events ENABLE ROW LEVEL SECURITY;
ALTER TABLE email_events FORCE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS email_events_client_isolation ON email_events;
CREATE POLICY email_events_client_isolation ON email_events
  USING (client_id = current_setting('app.client_id')::UUID);
