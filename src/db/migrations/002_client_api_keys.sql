-- Migration 002: Per-client API key table
-- Supports multiple keys per client, key rotation, and revocation.
-- Full API keys are shown only at creation time; we store SHA-256 hash.

CREATE TABLE IF NOT EXISTS client_api_keys (
  id           UUID PRIMARY KEY DEFAULT uuid_generate_v4(),
  client_id    UUID NOT NULL REFERENCES clients(id) ON DELETE CASCADE,
  key_hash     TEXT NOT NULL UNIQUE,   -- SHA-256(full_key), hex-encoded
  key_prefix   TEXT NOT NULL,          -- first 12 chars of the raw key (display only)
  label        TEXT,
  created_at   TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  last_used_at TIMESTAMPTZ,
  revoked_at   TIMESTAMPTZ
);

CREATE INDEX IF NOT EXISTS idx_client_api_keys_client_id   ON client_api_keys(client_id);
CREATE INDEX IF NOT EXISTS idx_client_api_keys_key_hash    ON client_api_keys(key_hash);

-- Migrate existing client API keys from the clients.api_key column.
-- We store the key as-is as the hash is not available, so we use the raw key
-- as an interim measure. The seed-pilot script will handle proper key generation.
INSERT INTO client_api_keys (client_id, key_hash, key_prefix, label)
SELECT
  id,
  -- Use the existing key directly as the "hash" for legacy keys
  -- (legacy keys are short and were stored plaintext; mark them for rotation)
  encode(sha256(api_key::bytea), 'hex'),
  LEFT(api_key, 12),
  'legacy-migrated'
FROM clients
WHERE api_key IS NOT NULL
ON CONFLICT (key_hash) DO NOTHING;
