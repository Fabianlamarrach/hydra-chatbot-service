/**
 * Seed script: migrate Phase 1 single-tenant data to Phase 2 multi-tenant schema.
 *
 * Phase 1 had a single pilot client. This script:
 *   1. Ensures that client has a slug, plan, bot_config, widget_config
 *   2. Generates a new hyd_ API key and inserts it into client_api_keys
 *   3. Prints the new API key (save it — shown once)
 *
 * Safe to run multiple times (idempotent).
 *
 * Usage: DATABASE_URL=... node src/scripts/seed-pilot.js
 */

require('dotenv').config();
const { pool, query } = require('../db');
const { generateApiKey } = require('../utils/apiKey');
const { logger } = require('../services/logger');

async function seedPilot() {
  // Get all existing clients
  const { rows: clients } = await query(
    'SELECT id, name, slug, api_key, system_prompt, bot_config, widget_config FROM clients'
  );

  if (clients.length === 0) {
    logger.info('No clients found — nothing to seed');
    return;
  }

  for (const c of clients) {
    logger.info(`Processing client: ${c.name} (${c.id})`);

    // 1. Ensure slug
    if (!c.slug) {
      const slug = c.name.toLowerCase().replace(/[^a-z0-9\s-]/g, '').replace(/\s+/g, '-');
      await query('UPDATE clients SET slug = $1 WHERE id = $2', [slug, c.id]);
      logger.info(`  Set slug: ${slug}`);
    }

    // 2. Ensure bot_config has system_prompt
    const botConfig = c.bot_config || {};
    if (!botConfig.system_prompt && c.system_prompt) {
      botConfig.system_prompt = c.system_prompt;
      await query('UPDATE clients SET bot_config = $1 WHERE id = $2', [
        JSON.stringify(botConfig),
        c.id,
      ]);
      logger.info('  Migrated system_prompt → bot_config');
    }

    // 3. Ensure widget_config has defaults
    const widgetConfig = c.widget_config || {};
    if (!widgetConfig.bot_name) {
      widgetConfig.bot_name = c.name;
      widgetConfig.primary_color = widgetConfig.primary_color || '#2563eb';
      widgetConfig.welcome_message = widgetConfig.welcome_message || 'Hello! How can I help you today?';
      await query('UPDATE clients SET widget_config = $1 WHERE id = $2', [
        JSON.stringify(widgetConfig),
        c.id,
      ]);
      logger.info('  Set widget_config defaults');
    }

    // 4. Check if already has a non-legacy key in client_api_keys
    const { rows: existingKeys } = await query(
      `SELECT id FROM client_api_keys
       WHERE client_id = $1 AND label != 'legacy-migrated' AND revoked_at IS NULL`,
      [c.id]
    );

    if (existingKeys.length > 0) {
      logger.info(`  Already has ${existingKeys.length} active key(s) — skipping key generation`);
      continue;
    }

    // 5. Generate fresh Phase 2 API key
    const { rawKey, keyHash, keyPrefix } = generateApiKey();
    await query(
      `INSERT INTO client_api_keys (client_id, key_hash, key_prefix, label)
       VALUES ($1, $2, $3, 'pilot-seed')
       ON CONFLICT (key_hash) DO NOTHING`,
      [c.id, keyHash, keyPrefix]
    );

    // Print to stdout — operator must save this
    console.log('\n=== NEW API KEY (save this — shown once) ===');
    console.log(`Client : ${c.name} (${c.id})`);
    console.log(`API Key: ${rawKey}`);
    console.log(`Prefix : ${keyPrefix}`);
    console.log('============================================\n');
  }

  logger.info('Pilot seed complete');
}

seedPilot()
  .catch((err) => {
    logger.error('Seed failed', { error: err.message });
    process.exit(1);
  })
  .finally(() => pool.end());
