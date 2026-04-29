const { query } = require('../db');
const { logger } = require('../services/logger');

// Client API key auth — each client embed has a scoped API key
async function authenticateClient(req, res, next) {
  const apiKey = req.headers['x-api-key'] || req.query.apiKey;

  if (!apiKey) {
    return res.status(401).json({ error: 'Missing API key' });
  }

  try {
    const result = await query(
      'SELECT id, name, system_prompt FROM clients WHERE api_key = $1 AND active = true',
      [apiKey]
    );

    if (result.rows.length === 0) {
      return res.status(401).json({ error: 'Invalid API key' });
    }

    req.client = result.rows[0];
    next();
  } catch (err) {
    logger.error('Auth middleware error', { error: err.message });
    res.status(500).json({ error: 'Internal server error' });
  }
}

module.exports = { authenticateClient };
