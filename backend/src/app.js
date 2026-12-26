'use strict';

const express = require('express');
const cors = require('cors');
const helmet = require('helmet');
const { loadConfig } = require('./config');
const { initDatabase } = require('./db');
const { createAuthMiddleware } = require('./middleware/auth');
const { createUserAuthRouter } = require('./routes/userAuth');
const { createAdminAuthRouter } = require('./routes/adminAuth');

function createApp(configOverrides = {}) {
  const config = loadConfig(configOverrides);
  const store = initDatabase(config);
  const authMiddleware = createAuthMiddleware(store);

  const app = express();
  app.disable('x-powered-by');
  app.use(helmet());

  const corsOptions = config.corsOrigin === '*'
    ? { origin: true }
    : { origin: config.corsOrigin.split(',').map((o) => o.trim()).filter(Boolean) };
  app.use(cors(corsOptions));
  app.use(express.json({ limit: '64kb' }));

  app.get('/api/health', (_req, res) => {
    res.status(200).json({
      status: 'ok',
      service: 'admin-conquer-backend',
      timestamp: new Date().toISOString(),
    });
  });

  // Completely separated route namespaces:
  // - /api/auth/*  -> Normal user registration (auto FREE, no approval) & login
  // - /api/admin/* -> Admin Conquer password-only auth (no activation code) & admin panel APIs
  app.use('/api/auth', createUserAuthRouter(store, config, authMiddleware));
  app.use('/api/admin', createAdminAuthRouter(store, config, authMiddleware));

  app.use((_req, res) => {
    res.status(404).json({ error: 'Endpoint not found.' });
  });

  app.use((err, _req, res, _next) => {
    if (err && err.type === 'entity.parse.failed') {
      return res.status(400).json({ error: 'Invalid JSON request body.' });
    }
    console.error('[server error]', err);
    return res.status(500).json({ error: 'Internal server error.' });
  });

  return { app, config, store };
}

module.exports = { createApp };
