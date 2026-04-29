/**
 * Admin CRUD routes for client management.
 * All routes require admin authentication (Bearer JWT or X-Admin-Key).
 *
 * POST   /admin/clients          — create client + first API key
 * GET    /admin/clients          — list all clients
 * GET    /admin/clients/:id      — get client details
 * PATCH  /admin/clients/:id      — update config
 * POST   /admin/clients/:id/keys — generate a new API key
 * DELETE /admin/clients/:id/keys/:keyId — revoke a key
 * POST   /admin/auth/token       — get a short-lived admin JWT
 */

const express = require('express');
const { query } = require('../db');
const { generateApiKey } = require('../utils/apiKey');
const { authenticateAdmin, generateAdminToken } = require('../middleware/adminAuth');
const { logger } = require('../services/logger');

const router = express.Router();

// ── Auth token endpoint (no auth required) ───────────────────────────────────
// POST /admin/auth/token
// Body: { adminKey: string }
// Returns: { token: string }
router.post('/auth/token', (req, res) => {
  const { adminKey } = req.body;
  if (!adminKey || adminKey !== process.env.ADMIN_API_KEY) {
    return res.status(401).json({ error: 'Invalid admin key' });
  }
  try {
    const token = generateAdminToken({ sub: 'admin' });
    res.json({ token });
  } catch (err) {
    res.status(500).json({ error: err.message });
  }
});

// All routes below require admin auth
router.use(authenticateAdmin);

// ── POST /admin/clients ───────────────────────────────────────────────────────
router.post('/clients', async (req, res) => {
  const { name, slug, plan = 'starter', bot_config = {}, widget_config = {} } = req.body;

  if (!name || typeof name !== 'string') {
    return res.status(400).json({ error: 'name is required' });
  }

  // Derive slug if not provided
  const derivedSlug = slug ||
    name.toLowerCase().replace(/[^a-z0-9\s-]/g, '').replace(/\s+/g, '-');

  try {
    // Create client
    const clientResult = await query(
      `INSERT INTO clients (name, slug, plan, bot_config, widget_config, api_key, system_prompt)
       VALUES ($1, $2, $3, $4, $5, $6, $7)
       RETURNING id, name, slug, plan, bot_config, widget_config, created_at`,
      [
        name,
        derivedSlug,
        plan,
        JSON.stringify(bot_config),
        JSON.stringify(widget_config),
        // Legacy api_key column — set to placeholder, real keys in client_api_keys
        'legacy-placeholder-' + derivedSlug,
        bot_config.system_prompt || '',
      ]
    );

    const client = clientResult.rows[0];

    // Generate first API key
    const { rawKey, keyHash, keyPrefix } = generateApiKey();
    await query(
      `INSERT INTO client_api_keys (client_id, key_hash, key_prefix, label)
       VALUES ($1, $2, $3, $4)`,
      [client.id, keyHash, keyPrefix, 'default']
    );

    logger.info('Client created', { clientId: client.id, name: client.name });

    res.status(201).json({
      client,
      // Raw API key shown ONCE — client must save it
      apiKey: rawKey,
      apiKeyPrefix: keyPrefix,
    });
  } catch (err) {
    if (err.code === '23505') {
      return res.status(409).json({ error: 'A client with this slug already exists' });
    }
    logger.error('Failed to create client', { error: err.message });
    res.status(500).json({ error: 'Failed to create client' });
  }
});

// ── GET /admin/clients ────────────────────────────────────────────────────────
router.get('/clients', async (req, res) => {
  try {
    const result = await query(
      `SELECT id, name, slug, plan, bot_config, widget_config, active, created_at, updated_at
       FROM clients
       ORDER BY created_at DESC`
    );
    res.json({ clients: result.rows });
  } catch (err) {
    logger.error('Failed to list clients', { error: err.message });
    res.status(500).json({ error: 'Failed to list clients' });
  }
});

// ── GET /admin/clients/:id ────────────────────────────────────────────────────
router.get('/clients/:id', async (req, res) => {
  const { id } = req.params;
  try {
    const clientResult = await query(
      `SELECT id, name, slug, plan, bot_config, widget_config, active, created_at, updated_at
       FROM clients WHERE id = $1`,
      [id]
    );

    if (clientResult.rows.length === 0) {
      return res.status(404).json({ error: 'Client not found' });
    }

    const keysResult = await query(
      `SELECT id, key_prefix, label, created_at, last_used_at, revoked_at
       FROM client_api_keys
       WHERE client_id = $1
       ORDER BY created_at DESC`,
      [id]
    );

    res.json({
      client: clientResult.rows[0],
      apiKeys: keysResult.rows,
    });
  } catch (err) {
    logger.error('Failed to get client', { error: err.message, id });
    res.status(500).json({ error: 'Failed to get client' });
  }
});

// ── PATCH /admin/clients/:id ──────────────────────────────────────────────────
router.patch('/clients/:id', async (req, res) => {
  const { id } = req.params;
  const allowed = ['name', 'slug', 'plan', 'bot_config', 'widget_config', 'active'];
  const updates = Object.fromEntries(
    Object.entries(req.body).filter(([k]) => allowed.includes(k))
  );

  if (Object.keys(updates).length === 0) {
    return res.status(400).json({ error: 'No valid fields to update' });
  }

  // Serialize JSONB fields
  if (updates.bot_config) updates.bot_config = JSON.stringify(updates.bot_config);
  if (updates.widget_config) updates.widget_config = JSON.stringify(updates.widget_config);

  const setClauses = Object.keys(updates)
    .map((k, i) => `${k} = $${i + 2}`)
    .join(', ');
  const values = [id, ...Object.values(updates)];

  try {
    const result = await query(
      `UPDATE clients SET ${setClauses}, updated_at = NOW()
       WHERE id = $1
       RETURNING id, name, slug, plan, bot_config, widget_config, active, updated_at`,
      values
    );

    if (result.rows.length === 0) {
      return res.status(404).json({ error: 'Client not found' });
    }

    res.json({ client: result.rows[0] });
  } catch (err) {
    if (err.code === '23505') {
      return res.status(409).json({ error: 'Slug already taken' });
    }
    logger.error('Failed to update client', { error: err.message, id });
    res.status(500).json({ error: 'Failed to update client' });
  }
});

// ── POST /admin/clients/:id/keys ──────────────────────────────────────────────
router.post('/clients/:id/keys', async (req, res) => {
  const { id } = req.params;
  const { label = 'default' } = req.body;

  try {
    // Verify client exists
    const clientCheck = await query('SELECT id FROM clients WHERE id = $1', [id]);
    if (clientCheck.rows.length === 0) {
      return res.status(404).json({ error: 'Client not found' });
    }

    const { rawKey, keyHash, keyPrefix } = generateApiKey();
    const result = await query(
      `INSERT INTO client_api_keys (client_id, key_hash, key_prefix, label)
       VALUES ($1, $2, $3, $4)
       RETURNING id, key_prefix, label, created_at`,
      [id, keyHash, keyPrefix, label]
    );

    res.status(201).json({
      key: result.rows[0],
      // Raw key shown ONCE
      apiKey: rawKey,
    });
  } catch (err) {
    logger.error('Failed to generate API key', { error: err.message, id });
    res.status(500).json({ error: 'Failed to generate API key' });
  }
});

// ── DELETE /admin/clients/:id/keys/:keyId ─────────────────────────────────────
router.delete('/clients/:id/keys/:keyId', async (req, res) => {
  const { id, keyId } = req.params;

  try {
    const result = await query(
      `UPDATE client_api_keys
       SET revoked_at = NOW()
       WHERE id = $1 AND client_id = $2 AND revoked_at IS NULL
       RETURNING id, key_prefix, label, revoked_at`,
      [keyId, id]
    );

    if (result.rows.length === 0) {
      return res.status(404).json({ error: 'Key not found or already revoked' });
    }

    res.json({ revokedKey: result.rows[0] });
  } catch (err) {
    logger.error('Failed to revoke API key', { error: err.message, keyId });
    res.status(500).json({ error: 'Failed to revoke API key' });
  }
});

module.exports = router;
