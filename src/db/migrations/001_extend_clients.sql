-- Migration 001: Extend clients table for multi-tenant Phase 2
-- Adds slug, plan, bot_config, widget_config columns

ALTER TABLE clients
  ADD COLUMN IF NOT EXISTS slug         TEXT,
  ADD COLUMN IF NOT EXISTS plan         TEXT NOT NULL DEFAULT 'starter',
  ADD COLUMN IF NOT EXISTS bot_config   JSONB NOT NULL DEFAULT '{}',
  ADD COLUMN IF NOT EXISTS widget_config JSONB NOT NULL DEFAULT '{}';

-- Backfill slug from name (lowercase, spaces→hyphens, strip non-alphanum)
UPDATE clients
SET slug = LOWER(REGEXP_REPLACE(REGEXP_REPLACE(name, '[^a-zA-Z0-9\s-]', '', 'g'), '\s+', '-', 'g'))
WHERE slug IS NULL;

-- Make slug NOT NULL + UNIQUE now that it is populated
ALTER TABLE clients
  ALTER COLUMN slug SET NOT NULL;

CREATE UNIQUE INDEX IF NOT EXISTS idx_clients_slug ON clients(slug);

-- Migrate existing system_prompt into bot_config for existing rows
UPDATE clients
SET bot_config = jsonb_build_object('system_prompt', system_prompt)
WHERE bot_config = '{}' AND system_prompt IS NOT NULL;

-- Backfill widget_config with sensible defaults
UPDATE clients
SET widget_config = jsonb_build_object(
  'bot_name', name,
  'primary_color', '#2563eb',
  'welcome_message', 'Hello! How can I help you today?'
)
WHERE widget_config = '{}';
