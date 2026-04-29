-- Hydra SAS Chatbot Service — PostgreSQL Schema
-- Run with: psql $DATABASE_URL -f src/db/schema.sql

-- Enable UUID extension
CREATE EXTENSION IF NOT EXISTS "uuid-ossp";

-- Clients (one row per Hydra SAS client)
CREATE TABLE IF NOT EXISTS clients (
  id            UUID PRIMARY KEY DEFAULT uuid_generate_v4(),
  name          TEXT NOT NULL,
  api_key       TEXT NOT NULL UNIQUE,
  system_prompt TEXT NOT NULL,
  active        BOOLEAN NOT NULL DEFAULT true,
  created_at    TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at    TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

-- Conversations
CREATE TABLE IF NOT EXISTS conversations (
  id         UUID PRIMARY KEY DEFAULT uuid_generate_v4(),
  client_id  UUID NOT NULL REFERENCES clients(id),
  session_id TEXT NOT NULL,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  UNIQUE(client_id, session_id)
);

-- Messages (full conversation history)
CREATE TABLE IF NOT EXISTS messages (
  id              UUID PRIMARY KEY DEFAULT uuid_generate_v4(),
  conversation_id UUID NOT NULL REFERENCES conversations(id) ON DELETE CASCADE,
  role            TEXT NOT NULL CHECK (role IN ('user', 'assistant')),
  content         TEXT NOT NULL,
  created_at      TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS idx_messages_conversation_id ON messages(conversation_id, created_at ASC);

-- Leads (captured via chatbot tool use)
CREATE TABLE IF NOT EXISTS leads (
  id              UUID PRIMARY KEY DEFAULT uuid_generate_v4(),
  client_id       UUID NOT NULL REFERENCES clients(id),
  conversation_id UUID REFERENCES conversations(id),
  name            TEXT NOT NULL,
  email           TEXT NOT NULL,
  inquiry         TEXT,
  brevo_contact_id BIGINT,
  synced_to_brevo BOOLEAN NOT NULL DEFAULT false,
  synced_at       TIMESTAMPTZ,
  created_at      TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS idx_leads_email ON leads(email);
CREATE INDEX IF NOT EXISTS idx_leads_client_id ON leads(client_id);

-- Email events from Brevo webhooks
CREATE TABLE IF NOT EXISTS email_events (
  id         UUID PRIMARY KEY DEFAULT uuid_generate_v4(),
  lead_id    UUID REFERENCES leads(id),
  event_type TEXT NOT NULL, -- opened, clicked, bounced, delivered, etc.
  email      TEXT NOT NULL,
  message_id TEXT,
  payload    JSONB,
  received_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS idx_email_events_lead_id ON email_events(lead_id);
CREATE INDEX IF NOT EXISTS idx_email_events_email ON email_events(email);
