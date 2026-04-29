const Redis = require('ioredis');
const { logger } = require('./logger');

let redis;

function getRedis() {
  if (!redis) {
    redis = new Redis(process.env.REDIS_URL, {
      maxRetriesPerRequest: 3,
      lazyConnect: true,
    });
    redis.on('error', (err) => {
      logger.error('Redis error', { error: err.message });
    });
  }
  return redis;
}

const SESSION_TTL = 60 * 30; // 30 minutes

async function getSession(sessionId) {
  try {
    const r = getRedis();
    const data = await r.get(`session:${sessionId}`);
    return data ? JSON.parse(data) : null;
  } catch (err) {
    logger.warn('Redis get failed, continuing without session cache', { error: err.message });
    return null;
  }
}

async function setSession(sessionId, data) {
  try {
    const r = getRedis();
    await r.setex(`session:${sessionId}`, SESSION_TTL, JSON.stringify(data));
  } catch (err) {
    logger.warn('Redis set failed', { error: err.message });
  }
}

async function deleteSession(sessionId) {
  try {
    const r = getRedis();
    await r.del(`session:${sessionId}`);
  } catch (err) {
    logger.warn('Redis del failed', { error: err.message });
  }
}

module.exports = { getSession, setSession, deleteSession };
