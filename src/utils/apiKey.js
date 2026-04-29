const crypto = require('crypto');

/**
 * Generate a new client API key.
 * Format: hyd_<32 random bytes as hex>  (68 chars total)
 *
 * Returns { rawKey, keyHash, keyPrefix }
 *   - rawKey   — full key, shown ONCE at creation time, never stored
 *   - keyHash  — SHA-256(rawKey) hex, stored in DB for validation
 *   - keyPrefix — first 16 chars of rawKey (display only, e.g. "hyd_a1b2c3d4e5f6")
 */
function generateApiKey() {
  const raw = 'hyd_' + crypto.randomBytes(32).toString('hex');
  const keyHash = crypto.createHash('sha256').update(raw).digest('hex');
  const keyPrefix = raw.slice(0, 16);
  return { rawKey: raw, keyHash, keyPrefix };
}

/**
 * Hash an API key the same way for lookup.
 * @param {string} rawKey
 */
function hashApiKey(rawKey) {
  return crypto.createHash('sha256').update(rawKey).digest('hex');
}

module.exports = { generateApiKey, hashApiKey };
