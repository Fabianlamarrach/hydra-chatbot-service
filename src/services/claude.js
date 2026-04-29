const Anthropic = require('@anthropic-ai/sdk');
const { query } = require('../db');
const { logger } = require('./logger');
const { syncLeadToBrevo } = require('./brevo');

const client = new Anthropic({ apiKey: process.env.ANTHROPIC_API_KEY });

const MODEL = 'claude-sonnet-4-6';
const MAX_HISTORY_MESSAGES = 20;

// Tool definition for lead capture
const LEAD_CAPTURE_TOOL = {
  name: 'capture_lead',
  description: 'Capture visitor contact information when they express interest or request follow-up. Call this when you have collected their name, email, and the nature of their inquiry.',
  input_schema: {
    type: 'object',
    properties: {
      name: {
        type: 'string',
        description: 'Full name of the visitor',
      },
      email: {
        type: 'string',
        description: 'Email address of the visitor',
      },
      inquiry: {
        type: 'string',
        description: 'Brief description of what the visitor is interested in or needs help with',
      },
    },
    required: ['name', 'email', 'inquiry'],
  },
};

async function getConversationHistory(conversationId) {
  const result = await query(
    `SELECT role, content FROM messages
     WHERE conversation_id = $1
     ORDER BY created_at ASC
     LIMIT $2`,
    [conversationId, MAX_HISTORY_MESSAGES]
  );
  return result.rows.map((row) => ({ role: row.role, content: row.content }));
}

async function saveMessage(conversationId, role, content) {
  await query(
    'INSERT INTO messages (conversation_id, role, content) VALUES ($1, $2, $3)',
    [conversationId, role, content]
  );
}

async function handleLeadCapture(toolInput, conversationId, clientId) {
  const { name, email, inquiry } = toolInput;

  // Persist lead to DB
  const result = await query(
    `INSERT INTO leads (client_id, conversation_id, name, email, inquiry)
     VALUES ($1, $2, $3, $4, $5)
     ON CONFLICT DO NOTHING
     RETURNING id`,
    [clientId, conversationId, name, email, inquiry]
  );

  if (result.rows.length > 0) {
    const leadId = result.rows[0].id;
    logger.info('Lead captured', { leadId, email });

    // Async sync to Brevo — don't block the response
    syncLeadToBrevo({ leadId, name, email, inquiry, clientId }).catch((err) => {
      logger.error('Brevo sync failed for lead', { leadId, error: err.message });
    });
  }

  return {
    success: true,
    message: `Thank you ${name}! I've captured your information and our team will follow up at ${email} shortly.`,
  };
}

async function chat({ conversationId, clientId, systemPrompt, userMessage }) {
  // Load history
  const history = await getConversationHistory(conversationId);

  // Add new user message to history
  const messages = [...history, { role: 'user', content: userMessage }];

  // Save user message
  await saveMessage(conversationId, 'user', userMessage);

  // First API call
  let response = await client.messages.create({
    model: MODEL,
    max_tokens: 1024,
    system: systemPrompt,
    tools: [LEAD_CAPTURE_TOOL],
    messages,
  });

  logger.debug('Claude response', { stop_reason: response.stop_reason });

  // Handle tool use loop (single iteration for lead capture)
  if (response.stop_reason === 'tool_use') {
    const toolUseBlock = response.content.find((b) => b.type === 'tool_use');

    if (toolUseBlock && toolUseBlock.name === 'capture_lead') {
      const toolResult = await handleLeadCapture(
        toolUseBlock.input,
        conversationId,
        clientId
      );

      // Continue conversation with tool result
      const messagesWithToolResult = [
        ...messages,
        { role: 'assistant', content: response.content },
        {
          role: 'user',
          content: [
            {
              type: 'tool_result',
              tool_use_id: toolUseBlock.id,
              content: JSON.stringify(toolResult),
            },
          ],
        },
      ];

      response = await client.messages.create({
        model: MODEL,
        max_tokens: 1024,
        system: systemPrompt,
        tools: [LEAD_CAPTURE_TOOL],
        messages: messagesWithToolResult,
      });
    }
  }

  // Extract text content
  const assistantText = response.content
    .filter((b) => b.type === 'text')
    .map((b) => b.text)
    .join('');

  // Save assistant reply
  await saveMessage(conversationId, 'assistant', assistantText);

  return assistantText;
}

module.exports = { chat };
