'use strict';

const { verifyToken } = require('../security');

const USER_AUDIENCE = 'app:user';
const ADMIN_AUDIENCE = 'app:admin-conquer';

function extractBearerToken(req) {
  const authHeader = req.headers.authorization;
  if (!authHeader || typeof authHeader !== 'string') return null;
  const match = authHeader.match(/^Bearer\s+(.+)$/i);
  return match ? match[1].trim() : null;
}

function createAuthMiddleware(store) {
  function requireUserAuth(req, res, next) {
    const token = extractBearerToken(req);
    if (!token) {
      return res.status(401).json({ error: 'Authentication required.' });
    }

    const payload = verifyToken(token, store.userJwtSecret, 'user', USER_AUDIENCE);
    if (!payload || !payload.jti || !payload.sub) {
      return res.status(401).json({ error: 'Invalid or expired user token.' });
    }

    const session = store.db.prepare(
      'SELECT token_id, user_id, expires_at FROM user_sessions WHERE token_id = ? AND user_id = ?'
    ).get(payload.jti, payload.sub);

    if (!session || session.expires_at <= Date.now()) {
      return res.status(401).json({ error: 'User session expired or revoked.' });
    }

    const user = store.db.prepare(
      'SELECT id, username, email, account_tier, status, created_at, updated_at FROM users WHERE id = ?'
    ).get(session.user_id);

    if (!user) {
      return res.status(401).json({ error: 'User account not found.' });
    }

    if (user.status !== 'active') {
      return res.status(403).json({ error: 'User account is currently suspended.' });
    }

    req.user = user;
    req.userSessionId = session.token_id;
    return next();
  }

  function requireAdminAuth(req, res, next) {
    const token = extractBearerToken(req);
    if (!token) {
      return res.status(401).json({ error: 'Administrator authentication required.' });
    }

    const payload = verifyToken(token, store.adminJwtSecret, 'admin', ADMIN_AUDIENCE);
    if (!payload || !payload.jti) {
      return res.status(401).json({ error: 'Invalid or expired administrator token.' });
    }

    const session = store.db.prepare(
      'SELECT token_id, expires_at, created_at FROM admin_sessions WHERE token_id = ?'
    ).get(payload.jti);

    if (!session || session.expires_at <= Date.now()) {
      return res.status(401).json({ error: 'Administrator session expired or revoked.' });
    }

    req.admin = {
      role: 'admin',
      app: 'Admin Conquer',
      sessionId: session.token_id,
      expiresAt: session.expires_at,
      createdAt: session.created_at,
    };
    return next();
  }

  return {
    requireUserAuth,
    requireAdminAuth,
    USER_AUDIENCE,
    ADMIN_AUDIENCE,
  };
}

module.exports = { createAuthMiddleware, USER_AUDIENCE, ADMIN_AUDIENCE };
