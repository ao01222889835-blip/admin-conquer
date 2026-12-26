'use strict';

const express = require('express');
const { hashPassword, verifyPassword, signToken, generateId } = require('../security');
const { createRateLimiter } = require('../middleware/rateLimit');
const { ADMIN_AUDIENCE } = require('../middleware/auth');
const { sanitizeUser } = require('./userAuth');

function createAdminAuthRouter(store, config, authMiddleware) {
  const router = express.Router();

  const adminLoginRateLimiter = createRateLimiter({
    windowMs: config.loginRateLimitWindowMs,
    maxAttempts: config.adminLoginRateLimitMax,
    message: 'Too many administrator login attempts. Please wait before trying again.',
  });

  function issueAdminSession(req) {
    const tokenId = generateId(24);
    const { token, expiresAt } = signToken(
      {
        sub: 'admin-conquer',
        jti: tokenId,
        typ: 'admin',
        aud: ADMIN_AUDIENCE,
        role: 'admin',
      },
      store.adminJwtSecret,
      config.adminTokenTtlSeconds
    );
    store.db.prepare(
      'INSERT INTO admin_sessions (token_id, expires_at, user_agent, ip) VALUES (?, ?, ?, ?)'
    ).run(
      tokenId,
      expiresAt,
      typeof req.headers['user-agent'] === 'string' ? req.headers['user-agent'].slice(0, 255) : null,
      req.ip || null
    );
    return { token, expiresAt, tokenId };
  }

  // Separate Admin Conquer login: password ONLY, NO activation code required.
  // Never checks or creates normal user accounts.
  router.post('/auth/login', adminLoginRateLimiter, (req, res) => {
    const body = req.body || {};
    const password = typeof body.password === 'string' ? body.password : '';

    if (!password) {
      return res.status(400).json({ error: 'Administrator password is required.' });
    }

    const activeInfo = store.getActiveAdminPasswordInfo();
    if (!activeInfo.hash || !verifyPassword(password, activeInfo.hash)) {
      store.logAdminEvent('admin_login_failed', req.ip);
      return res.status(401).json({ error: 'Invalid administrator password.' });
    }

    const { token, expiresAt } = issueAdminSession(req);
    store.logAdminEvent('admin_login_success', req.ip, { source: activeInfo.source });

    return res.status(200).json({
      token,
      expiresAt,
      admin: {
        role: 'admin',
        app: 'Admin Conquer',
        passwordSource: activeInfo.source,
        envManaged: activeInfo.envManaged,
      },
    });
  });

  router.get('/auth/me', authMiddleware.requireAdminAuth, (req, res) => {
    const activeInfo = store.getActiveAdminPasswordInfo();
    return res.status(200).json({
      admin: {
        role: req.admin.role,
        app: req.admin.app,
        expiresAt: req.admin.expiresAt,
        passwordSource: activeInfo.source,
        envManaged: activeInfo.envManaged,
      },
    });
  });

  router.post('/auth/logout', authMiddleware.requireAdminAuth, (req, res) => {
    store.db.prepare('DELETE FROM admin_sessions WHERE token_id = ?').run(req.admin.sessionId);
    store.logAdminEvent('admin_logout', req.ip);
    return res.status(200).json({ message: 'Administrator signed out successfully.' });
  });

  // Update the server-side Admin Conquer password securely (revokes old admin sessions).
  router.put('/auth/password', authMiddleware.requireAdminAuth, (req, res) => {
    const body = req.body || {};
    const currentPassword = typeof body.currentPassword === 'string' ? body.currentPassword : '';
    const newPassword = typeof body.newPassword === 'string' ? body.newPassword : '';

    if (!currentPassword || !newPassword) {
      return res.status(400).json({ error: 'Current password and new password are required.' });
    }

    if (newPassword.length < 6 || newPassword.length > 128) {
      return res.status(400).json({ error: 'New administrator password must be between 6 and 128 characters.' });
    }

    const activeInfo = store.getActiveAdminPasswordInfo();
    if (!activeInfo.hash || !verifyPassword(currentPassword, activeInfo.hash)) {
      store.logAdminEvent('admin_password_change_failed', req.ip, { reason: 'bad_current_password' });
      return res.status(401).json({ error: 'Current administrator password is incorrect.' });
    }

    if (activeInfo.envManaged) {
      return res.status(409).json({
        error: 'Administrator password is currently managed by server environment variables (ADMIN_PASSWORD or ADMIN_PASSWORD_HASH). Update the environment variable and restart the server.',
      });
    }

    const newHash = hashPassword(newPassword);
    store.db.prepare(`
      UPDATE admin_config
      SET password_hash = ?, updated_source = 'database', updated_at = datetime('now')
      WHERE id = 1
    `).run(newHash);

    // Revoke all previous admin sessions and issue a fresh token for the caller.
    store.db.prepare('DELETE FROM admin_sessions').run();
    const { token, expiresAt } = issueAdminSession(req);
    store.logAdminEvent('admin_password_changed', req.ip);

    return res.status(200).json({
      message: 'Administrator password updated. Previous admin sessions have been revoked.',
      token,
      expiresAt,
      passwordSource: 'database',
    });
  });

  // Admin Conquer dashboard endpoint: inspect registered users & stats.
  router.get('/users', authMiddleware.requireAdminAuth, (req, res) => {
    const search = typeof req.query.search === 'string' ? req.query.search.trim() : '';

    const stats = store.db.prepare(`
      SELECT
        COUNT(*) AS totalUsers,
        SUM(CASE WHEN status = 'active' THEN 1 ELSE 0 END) AS activeUsers,
        SUM(CASE WHEN account_tier = 'FREE' THEN 1 ELSE 0 END) AS freeUsers
      FROM users
    `).get();

    let rows;
    if (search) {
      const pattern = `%${search}%`;
      rows = store.db.prepare(`
        SELECT id, username, email, account_tier, status, created_at, updated_at
        FROM users
        WHERE username LIKE ? OR email LIKE ?
        ORDER BY id DESC
        LIMIT 200
      `).all(pattern, pattern);
    } else {
      rows = store.db.prepare(`
        SELECT id, username, email, account_tier, status, created_at, updated_at
        FROM users
        ORDER BY id DESC
        LIMIT 200
      `).all();
    }

    return res.status(200).json({
      stats: {
        totalUsers: Number(stats?.totalUsers || 0),
        activeUsers: Number(stats?.activeUsers || 0),
        freeUsers: Number(stats?.freeUsers || 0),
      },
      users: rows.map(sanitizeUser),
    });
  });

  return router;
}

module.exports = { createAdminAuthRouter };
