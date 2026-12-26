'use strict';

const express = require('express');
const { hashPassword, verifyPassword, signToken, generateId } = require('../security');
const { createRateLimiter } = require('../middleware/rateLimit');
const { USER_AUDIENCE } = require('../middleware/auth');

const USERNAME_REGEX = /^[a-zA-Z0-9._-]{3,32}$/;
const EMAIL_REGEX = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

function sanitizeUser(row) {
  return {
    id: row.id,
    username: row.username,
    email: row.email,
    accountTier: row.account_tier,
    status: row.status,
    createdAt: row.created_at,
    updatedAt: row.updated_at,
  };
}

function createUserAuthRouter(store, config, authMiddleware) {
  const router = express.Router();

  const loginRateLimiter = createRateLimiter({
    windowMs: config.loginRateLimitWindowMs,
    maxAttempts: config.userLoginRateLimitMax,
    message: 'Too many user login attempts. Please wait before trying again.',
  });

  function issueUserSession(userId) {
    const tokenId = generateId(16);
    const { token, expiresAt } = signToken(
      {
        sub: userId,
        jti: tokenId,
        typ: 'user',
        aud: USER_AUDIENCE,
      },
      store.userJwtSecret,
      config.userTokenTtlSeconds
    );
    store.db.prepare(
      'INSERT INTO user_sessions (token_id, user_id, expires_at) VALUES (?, ?, ?)'
    ).run(tokenId, userId, expiresAt);
    return { token, expiresAt };
  }

  // Open self-registration: NO administrator approval, NO activation code,
  // NO restriction — every new user immediately receives an active FREE account.
  router.post('/register', (req, res) => {
    const body = req.body || {};
    const username = typeof body.username === 'string' ? body.username.trim() : '';
    const email = typeof body.email === 'string' ? body.email.trim().toLowerCase() : '';
    const password = typeof body.password === 'string' ? body.password : '';

    if (!USERNAME_REGEX.test(username)) {
      return res.status(400).json({
        error: 'Username must be 3-32 characters and contain only letters, numbers, dots, underscores, or hyphens.',
      });
    }

    if (!EMAIL_REGEX.test(email) || email.length > 254) {
      return res.status(400).json({ error: 'Please provide a valid email address.' });
    }

    if (password.length < 6 || password.length > 128) {
      return res.status(400).json({ error: 'Password must be between 6 and 128 characters.' });
    }

    const existingEmail = store.db.prepare('SELECT id FROM users WHERE email = ?').get(email);
    if (existingEmail) {
      return res.status(409).json({ error: 'An account with this email already exists.' });
    }

    const existingUsername = store.db.prepare('SELECT id FROM users WHERE username = ?').get(username);
    if (existingUsername) {
      return res.status(409).json({ error: 'That username is already taken.' });
    }

    // Explicitly enforce FREE tier and active status regardless of any extra fields sent in req.body.
    const passwordHash = hashPassword(password);
    const result = store.db.prepare(`
      INSERT INTO users (username, email, password_hash, account_tier, status)
      VALUES (?, ?, ?, 'FREE', 'active')
    `).run(username, email, passwordHash);

    const userRow = store.db.prepare(
      'SELECT id, username, email, account_tier, status, created_at, updated_at FROM users WHERE id = ?'
    ).get(Number(result.lastInsertRowid));

    const { token, expiresAt } = issueUserSession(userRow.id);

    return res.status(201).json({
      message: 'Account created with FREE tier and activated immediately.',
      user: sanitizeUser(userRow),
      token,
      expiresAt,
    });
  });

  // Normal user login using username or email + password.
  router.post('/login', loginRateLimiter, (req, res) => {
    const body = req.body || {};
    const rawIdentifier =
      typeof body.identifier === 'string' ? body.identifier
        : typeof body.email === 'string' ? body.email
          : typeof body.username === 'string' ? body.username
            : '';
    const identifier = rawIdentifier.trim();
    const password = typeof body.password === 'string' ? body.password : '';

    if (!identifier || !password) {
      return res.status(400).json({ error: 'Username or email and password are required.' });
    }

    const userRow = store.db.prepare(`
      SELECT id, username, email, password_hash, account_tier, status, created_at, updated_at
      FROM users
      WHERE email = ? OR username = ?
      LIMIT 1
    `).get(identifier.toLowerCase(), identifier);

    if (!userRow || !verifyPassword(password, userRow.password_hash)) {
      return res.status(401).json({ error: 'Invalid credentials.' });
    }

    if (userRow.status !== 'active') {
      return res.status(403).json({ error: 'Your account is currently suspended.' });
    }

    const { token, expiresAt } = issueUserSession(userRow.id);

    return res.status(200).json({
      user: sanitizeUser(userRow),
      token,
      expiresAt,
    });
  });

  router.get('/me', authMiddleware.requireUserAuth, (req, res) => {
    return res.status(200).json({
      user: sanitizeUser(req.user),
    });
  });

  router.post('/logout', authMiddleware.requireUserAuth, (req, res) => {
    store.db.prepare('DELETE FROM user_sessions WHERE token_id = ?').run(req.userSessionId);
    return res.status(200).json({ message: 'Signed out successfully.' });
  });

  return router;
}

module.exports = { createUserAuthRouter, sanitizeUser };
