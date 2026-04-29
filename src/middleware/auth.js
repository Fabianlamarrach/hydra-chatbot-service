const { query } = require('../db');
const { hashApiKey } = require('../utils/apiKey');
const { logger } = require('../services/logger');

/**
 * Client API key auth middleware.
 * Validates X-Api-Key against client_api_keys table (Phase 2).
 * Falls back to clients.api_key for legacy/migrated keys.
 *
 * Sets req.client = { id, name, bot_config, widget_config }
 */
async function authenticateClient(req, res, next) {
  const rawKey = req.headers['x-api-key'] || req.query.apiKey;

  if (!rawKey) {
    return res.status(401).json({ error: 'Missing API key' });
  }

  try {
    const keyHash = hashApiKey(rawKey);

    // Primary path: look up in client_api_keys
    const keyResult = await query(
      `SELECT k.client_id, k.id as key_id,
              c.name, c.active, c.bot_config, c.widget_config
       FROM client_api_keys k
       JOIN clients c ON c.id = k.client_id
       WHERE k.key_hash = $1
         AND k.revoked_at IS NULL
         AND c.active = true`,
      [keyHash]
    );

    if (keyResult.rows.length > 0) {
      const row = keyResult.rows[0];
      req.client = {
        id: row.client_id,
        name: row.name,
        bot_config: row.bot_config || {},
        widget_config: row.widget_config || {},
      };

      // Update last_used_at asynchronously — don't block the request
      query(
        'UPDATE client_api_keys SET last_used_at = NOW() WHERE id = $1',
        [row.key_id]
      ).catch((err) =>
        logger.error('Failed to update last_used_at', { error: err.message })
      );

      return next();
    }

    // Legacy fallback: plaintext key stored in clients.api_key
    const legacyResult = await query(
      `SELECT id, name, system_prompt, bot_config, widget_config
       FROM clients
       WHERE api_key = $1 AND active = true`,
      [rawKey]
    );

    if (legacyResult.rows.length > 0) {
      const row = legacyResult.rows[0];
      req.client = {
        id: row.id,
        name: row.name,
        // If bot_config is empty, fall back to system_prompt column
        bot_config: Object.keys(row.bot_config || {}).length > 0
          ? row.bot_config
          : { system_prompt: row.system_prompt },
        widget_config: row.widget_config || {},
      };
      return next();
    }

    return res.status(401).json({ error: 'Invalid API key' });
  } catch (err) {
    logger.error('Auth middleware error', { error: err.message });
    res.status(500).json({ error: 'Internal server error' });
  }
}

module.exports = { authenticateClient };
