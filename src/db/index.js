const { Pool } = require('pg');
const { logger } = require('../services/logger');

const pool = new Pool({
  connectionString: process.env.DATABASE_URL,
  ssl: process.env.NODE_ENV === 'production'
    ? { rejectUnauthorized: false }
    : false,
  max: 10,
  idleTimeoutMillis: 30000,
  connectionTimeoutMillis: 2000,
});

pool.on('error', (err) => {
  logger.error('Unexpected PostgreSQL pool error', { error: err.message });
});

async function query(text, params) {
  const start = Date.now();
  const result = await pool.query(text, params);
  logger.debug('DB query', { text, duration: Date.now() - start, rows: result.rowCount });
  return result;
}

async function getClient() {
  return pool.connect();
}

/**
 * Run `callback(dbClient)` inside a transaction with RLS set to `clientId`.
 *
 * Uses SET LOCAL (is_local=true) so the setting is scoped to this transaction
 * only — safe with PgBouncer in session mode.
 *
 * @param {string} clientId  UUID of the authenticated client
 * @param {Function} callback  async (dbClient) => result
 */
async function withClientTransaction(clientId, callback) {
  const dbClient = await pool.connect();
  try {
    await dbClient.query('BEGIN');
    // SET LOCAL equivalent — scoped to this transaction
    await dbClient.query(
      "SELECT set_config('app.client_id', $1, true)",
      [clientId]
    );
    const result = await callback(dbClient);
    await dbClient.query('COMMIT');
    return result;
  } catch (err) {
    await dbClient.query('ROLLBACK');
    throw err;
  } finally {
    dbClient.release();
  }
}

module.exports = { query, getClient, pool, withClientTransaction };
