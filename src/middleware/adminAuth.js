const jwt = require('jsonwebtoken');
const { logger } = require('../services/logger');

const ADMIN_JWT_SECRET = process.env.ADMIN_JWT_SECRET;
const ADMIN_API_KEY = process.env.ADMIN_API_KEY;

/**
 * Admin authentication middleware.
 * Accepts either:
 *   1. Bearer JWT signed with ADMIN_JWT_SECRET
 *   2. X-Admin-Key header matching ADMIN_API_KEY env var
 */
function authenticateAdmin(req, res, next) {
  const authHeader = req.headers['authorization'];
  const adminKey = req.headers['x-admin-key'];

  // Option 1: Bearer JWT
  if (authHeader && authHeader.startsWith('Bearer ')) {
    const token = authHeader.slice(7);
    if (!ADMIN_JWT_SECRET) {
      logger.error('ADMIN_JWT_SECRET not configured');
      return res.status(500).json({ error: 'Admin auth not configured' });
    }
    try {
      const payload = jwt.verify(token, ADMIN_JWT_SECRET);
      req.admin = payload;
      return next();
    } catch (err) {
      return res.status(401).json({ error: 'Invalid or expired admin token' });
    }
  }

  // Option 2: Static admin API key
  if (adminKey) {
    if (!ADMIN_API_KEY) {
      logger.error('ADMIN_API_KEY not configured');
      return res.status(500).json({ error: 'Admin auth not configured' });
    }
    if (adminKey === ADMIN_API_KEY) {
      req.admin = { role: 'admin' };
      return next();
    }
    return res.status(401).json({ error: 'Invalid admin key' });
  }

  return res.status(401).json({ error: 'Admin authentication required' });
}

/**
 * Generate a short-lived admin JWT (used by the dashboard login endpoint).
 * Call this after verifying the admin password/credentials upstream.
 */
function generateAdminToken(payload = {}) {
  if (!ADMIN_JWT_SECRET) {
    throw new Error('ADMIN_JWT_SECRET not configured');
  }
  return jwt.sign({ ...payload, role: 'admin' }, ADMIN_JWT_SECRET, {
    expiresIn: '8h',
  });
}

module.exports = { authenticateAdmin, generateAdminToken };
