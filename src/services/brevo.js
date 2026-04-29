const https = require('https');
const { query } = require('../db');
const { logger } = require('./logger');

const BREVO_API_URL = 'https://api.brevo.com/v3';
const BREVO_API_KEY = process.env.BREVO_API_KEY;

// Brevo list IDs — set these after creating lists in Brevo dashboard
// BREVO_LIST_GENERAL: main leads list
// BREVO_LIST_NURTURE: enrolled in welcome/nurture sequence
const LIST_IDS = {
  general: parseInt(process.env.BREVO_LIST_GENERAL || '2', 10),
  nurture: parseInt(process.env.BREVO_LIST_NURTURE || '3', 10),
};

function brevoRequest(method, path, body) {
  return new Promise((resolve, reject) => {
    const data = body ? JSON.stringify(body) : undefined;
    const options = {
      hostname: 'api.brevo.com',
      path: `/v3${path}`,
      method,
      headers: {
        'api-key': BREVO_API_KEY,
        'Content-Type': 'application/json',
        Accept: 'application/json',
        ...(data ? { 'Content-Length': Buffer.byteLength(data) } : {}),
      },
    };

    const req = https.request(options, (res) => {
      let raw = '';
      res.on('data', (chunk) => { raw += chunk; });
      res.on('end', () => {
        if (res.statusCode >= 200 && res.statusCode < 300) {
          resolve(raw ? JSON.parse(raw) : {});
        } else {
          reject(new Error(`Brevo API ${res.statusCode}: ${raw}`));
        }
      });
    });

    req.on('error', reject);
    if (data) req.write(data);
    req.end();
  });
}

async function syncLeadToBrevo({ leadId, name, email, inquiry, clientId }) {
  if (!BREVO_API_KEY) {
    logger.warn('BREVO_API_KEY not set — skipping Brevo sync');
    return;
  }

  const [firstName, ...lastParts] = name.trim().split(' ');
  const lastName = lastParts.join(' ') || '';

  // Upsert contact in Brevo
  const contactPayload = {
    email,
    attributes: {
      FIRSTNAME: firstName,
      LASTNAME: lastName,
      INQUIRY: inquiry,
      SOURCE: 'chatbot',
    },
    listIds: [LIST_IDS.general, LIST_IDS.nurture],
    updateEnabled: true,
  };

  let brevoContactId;
  try {
    const result = await brevoRequest('POST', '/contacts', contactPayload);
    brevoContactId = result.id;
    logger.info('Brevo contact created/updated', { email, brevoContactId });
  } catch (err) {
    // Contact may already exist — try to get their id
    if (err.message.includes('Contact already exist')) {
      const existing = await brevoRequest('GET', `/contacts/${encodeURIComponent(email)}`);
      brevoContactId = existing.id;
      logger.info('Brevo contact already exists', { email, brevoContactId });
      // Still add to nurture list
      await brevoRequest('POST', `/contacts/lists/${LIST_IDS.nurture}/contacts/add`, {
        emails: [email],
      }).catch(() => {});
    } else {
      throw err;
    }
  }

  // Mark lead as synced in DB
  await query(
    `UPDATE leads
     SET synced_to_brevo = true, synced_at = NOW(), brevo_contact_id = $1
     WHERE id = $2`,
    [brevoContactId, leadId]
  );

  return brevoContactId;
}

async function getBrevoTemplates() {
  return brevoRequest('GET', '/smtp/templates?templateStatus=true&limit=50');
}

async function sendTransactionalEmail({ to, templateId, params }) {
  return brevoRequest('POST', '/smtp/email', {
    to: [{ email: to }],
    templateId,
    params,
  });
}

module.exports = { syncLeadToBrevo, getBrevoTemplates, sendTransactionalEmail };
