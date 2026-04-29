const express = require('express');
const { v4: uuidv4 } = require('uuid');
const { authenticateClient } = require('../middleware/auth');
const { chat } = require('../services/claude');
const { query } = require('../db');
const { logger } = require('../services/logger');

const router = express.Router();

router.use(authenticateClient);

// POST /api/chat
// Body: { sessionId?: string, message: string }
// Returns: { sessionId: string, reply: string }
router.post('/', async (req, res) => {
  const { message, sessionId: incomingSessionId } = req.body;

  if (!message || typeof message !== 'string' || message.trim().length === 0) {
    return res.status(400).json({ error: 'message is required' });
  }

  if (message.length > 4000) {
    return res.status(400).json({ error: 'message too long (max 4000 chars)' });
  }

  const sessionId = incomingSessionId || uuidv4();
  const clientId = req.client.id;

  try {
    // Get or create conversation record
    const convResult = await query(
      `INSERT INTO conversations (client_id, session_id)
       VALUES ($1, $2)
       ON CONFLICT (client_id, session_id) DO UPDATE SET session_id = EXCLUDED.session_id
       RETURNING id`,
      [clientId, sessionId]
    );
    const conversationId = convResult.rows[0].id;

    const reply = await chat({
      conversationId,
      clientId,
      systemPrompt: req.client.system_prompt,
      userMessage: message.trim(),
    });

    res.json({ sessionId, reply });
  } catch (err) {
    logger.error('Chat error', { error: err.message, clientId, sessionId });
    res.status(500).json({ error: 'Failed to process message' });
  }
});

module.exports = router;
