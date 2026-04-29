const express = require('express');
const crypto = require('crypto');
const { query } = require('../db');
const { logger } = require('../services/logger');

const router = express.Router();

// Brevo sends webhooks as JSON — we verify using their webhook key if set
function verifyBrevoSignature(req) {
  const secret = process.env.BREVO_WEBHOOK_SECRET;
  if (!secret) return true; // Skip verification if not configured

  const signature = req.headers['x-sib-signature'];
  if (!signature) return false;

  const hmac = crypto
    .createHmac('sha256', secret)
    .update(req.body) // raw buffer
    .digest('hex');

  return crypto.timingSafeEqual(
    Buffer.from(signature, 'hex'),
    Buffer.from(hmac, 'hex')
  );
}

// POST /api/webhooks/brevo
// Receives email events: opened, clicked, bounced, delivered, etc.
router.post('/brevo', async (req, res) => {
  if (!verifyBrevoSignature(req)) {
    logger.warn('Brevo webhook signature verification failed');
    return res.status(401).json({ error: 'Invalid signature' });
  }

  let events;
  try {
    events = JSON.parse(req.body.toString());
    if (!Array.isArray(events)) events = [events];
  } catch (err) {
    return res.status(400).json({ error: 'Invalid JSON payload' });
  }

  // Process events asynchronously — respond 200 immediately
  res.sendStatus(200);

  for (const event of events) {
    try {
      const { event: eventType, email, 'message-id': messageId } = event;

      if (!eventType || !email) continue;

      // Try to match to a lead
      const leadResult = await query(
        'SELECT id FROM leads WHERE email = $1 ORDER BY created_at DESC LIMIT 1',
        [email.toLowerCase()]
      );

      const leadId = leadResult.rows[0]?.id || null;

      await query(
        `INSERT INTO email_events (lead_id, event_type, email, message_id, payload)
         VALUES ($1, $2, $3, $4, $5)`,
        [leadId, eventType, email.toLowerCase(), messageId || null, JSON.stringify(event)]
      );

      logger.info('Email event recorded', { eventType, email, leadId });
    } catch (err) {
      logger.error('Failed to process Brevo event', { error: err.message, event });
    }
  }
});

module.exports = router;
