require('dotenv').config();
const express = require('express');
const cors = require('cors');
const helmet = require('helmet');
const rateLimit = require('express-rate-limit');
const { logger } = require('./services/logger');
const chatRoutes = require('./routes/chat');
const webhookRoutes = require('./routes/webhook');
const healthRoutes = require('./routes/health');
const adminRoutes = require('./routes/admin');

const path = require('path');

const app = express();
const PORT = process.env.PORT || 3000;

// Security middleware
app.use(helmet());
app.use(cors({
  origin: process.env.ALLOWED_ORIGINS
    ? process.env.ALLOWED_ORIGINS.split(',')
    : '*',
  methods: ['GET', 'POST', 'PATCH', 'DELETE'],
}));

// Rate limiting — 60 requests per minute per IP (widget/public routes)
const limiter = rateLimit({
  windowMs: 60 * 1000,
  max: 60,
  standardHeaders: true,
  legacyHeaders: false,
});
app.use('/api/', limiter);

// Stricter rate limit for admin routes
const adminLimiter = rateLimit({
  windowMs: 60 * 1000,
  max: 30,
  standardHeaders: true,
  legacyHeaders: false,
});
app.use('/admin/', adminLimiter);

// Body parsing
app.use(express.json({ limit: '1mb' }));
// Raw body for webhook signature verification
app.use('/api/webhooks', express.raw({ type: 'application/json' }));

// Serve widget static file
app.use('/widget', express.static(path.join(__dirname, '..', 'widget')));

// Routes
app.use('/api/chat', chatRoutes);
app.use('/api/webhooks', webhookRoutes);
app.use('/health', healthRoutes);
app.use('/admin', adminRoutes);

// 404
app.use((req, res) => {
  res.status(404).json({ error: 'Not found' });
});

// Global error handler
app.use((err, req, res, next) => {
  logger.error('Unhandled error', { error: err.message, stack: err.stack });
  res.status(500).json({ error: 'Internal server error' });
});

app.listen(PORT, () => {
  logger.info(`Hydra chatbot service listening on port ${PORT}`);
});

module.exports = app;
