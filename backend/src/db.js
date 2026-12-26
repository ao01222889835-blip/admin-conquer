'use strict';

const fs = require('node:fs');
const path = require('node:path');
const { DatabaseSync } = require('node:sqlite');
const {
  hashPassword,
  isValidScryptHash,
  generateSecret,
} = require('./security');

function initDatabase(config) {
  if (config.dbPath !== ':memory:') {
    const dir = path.dirname(config.dbPath);
    fs.mkdirSync(dir, { recursive: true });
  }

  const db = new DatabaseSync(config.dbPath);
  db.exec('PRAGMA journal_mode = WAL;');
  db.exec('PRAGMA foreign_keys = ON;');

  // Completely separated tables:
  // - users + user_sessions: normal registered user accounts (always FREE by default, active immediately)
  // - admin_config + admin_sessions + admin_audit_logs: Admin Conquer password-only auth
  // - server_secrets: persisted auto-generated signing secrets for local dev if env vars are unset
  db.exec(`
    CREATE TABLE IF NOT EXISTS users (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      username TEXT NOT NULL UNIQUE COLLATE NOCASE,
      email TEXT NOT NULL UNIQUE COLLATE NOCASE,
      password_hash TEXT NOT NULL,
      account_tier TEXT NOT NULL DEFAULT 'FREE' CHECK (account_tier IN ('FREE', 'PRO')),
      status TEXT NOT NULL DEFAULT 'active' CHECK (status IN ('active', 'suspended')),
      created_at TEXT NOT NULL DEFAULT (datetime('now')),
      updated_at TEXT NOT NULL DEFAULT (datetime('now'))
    );

    CREATE TABLE IF NOT EXISTS user_sessions (
      token_id TEXT PRIMARY KEY,
      user_id INTEGER NOT NULL,
      expires_at INTEGER NOT NULL,
      created_at TEXT NOT NULL DEFAULT (datetime('now')),
      FOREIGN KEY (user_id) REFERENCES users(id) ON DELETE CASCADE
    );

    CREATE INDEX IF NOT EXISTS idx_user_sessions_user_id ON user_sessions(user_id);

    CREATE TABLE IF NOT EXISTS admin_config (
      id INTEGER PRIMARY KEY CHECK (id = 1),
      password_hash TEXT NOT NULL,
      updated_source TEXT NOT NULL DEFAULT 'default',
      updated_at TEXT NOT NULL DEFAULT (datetime('now'))
    );

    CREATE TABLE IF NOT EXISTS admin_sessions (
      token_id TEXT PRIMARY KEY,
      expires_at INTEGER NOT NULL,
      user_agent TEXT,
      ip TEXT,
      created_at TEXT NOT NULL DEFAULT (datetime('now'))
    );

    CREATE TABLE IF NOT EXISTS admin_audit_logs (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      event TEXT NOT NULL,
      ip TEXT,
      details TEXT,
      created_at TEXT NOT NULL DEFAULT (datetime('now'))
    );

    CREATE TABLE IF NOT EXISTS server_secrets (
      key TEXT PRIMARY KEY,
      value TEXT NOT NULL,
      created_at TEXT NOT NULL DEFAULT (datetime('now'))
    );
  `);

  // Resolve distinct signing secrets for normal users vs Admin Conquer.
  const getOrCreateSecret = (key, envValue) => {
    if (envValue) return envValue;
    const row = db.prepare('SELECT value FROM server_secrets WHERE key = ?').get(key);
    if (row && row.value) return row.value;
    const generated = generateSecret(48);
    db.prepare('INSERT INTO server_secrets (key, value) VALUES (?, ?)').run(key, generated);
    return generated;
  };

  const userJwtSecret = getOrCreateSecret('user_jwt_secret', config.userJwtSecret);
  const adminJwtSecret = getOrCreateSecret('admin_jwt_secret', config.adminJwtSecret);

  if (userJwtSecret === adminJwtSecret) {
    throw new Error('User and Admin signing secrets must never be identical.');
  }

  // Initialize server-side Admin Conquer password hash securely.
  // Priority:
  //   1. ADMIN_PASSWORD_HASH env var (recommended for production)
  //   2. ADMIN_PASSWORD env var (hashed immediately, never stored in plaintext)
  //   3. Existing DB row in admin_config (persists API/CLI password updates)
  //   4. Initial default seed (20262027) on fresh DB when no env var or DB row exists
  let adminPasswordMode = 'database';
  if (config.adminPasswordHashEnv) {
    if (!isValidScryptHash(config.adminPasswordHashEnv)) {
      throw new Error(
        'ADMIN_PASSWORD_HASH is not a valid scrypt hash. Generate one with `npm run admin:hash-password -- "<password>"`.'
      );
    }
    adminPasswordMode = 'env_hash';
  } else if (config.adminPasswordEnv) {
    const hash = hashPassword(config.adminPasswordEnv);
    db.prepare(`
      INSERT INTO admin_config (id, password_hash, updated_source, updated_at)
      VALUES (1, ?, 'env', datetime('now'))
      ON CONFLICT(id) DO UPDATE SET
        password_hash = excluded.password_hash,
        updated_source = 'env',
        updated_at = datetime('now')
    `).run(hash);
    adminPasswordMode = 'env';
  } else {
    const existing = db.prepare('SELECT password_hash, updated_source FROM admin_config WHERE id = 1').get();
    if (!existing) {
      const defaultHash = hashPassword(config.defaultAdminPassword);
      db.prepare(`
        INSERT INTO admin_config (id, password_hash, updated_source, updated_at)
        VALUES (1, ?, 'default', datetime('now'))
      `).run(defaultHash);
      adminPasswordMode = 'default';
    } else {
      adminPasswordMode = existing.updated_source || 'database';
    }
  }

  const getActiveAdminPasswordInfo = () => {
    if (config.adminPasswordHashEnv) {
      return {
        hash: config.adminPasswordHashEnv,
        source: 'env_hash',
        envManaged: true,
      };
    }
    const row = db.prepare('SELECT password_hash, updated_source, updated_at FROM admin_config WHERE id = 1').get();
    const envManaged = Boolean(config.adminPasswordEnv);
    return {
      hash: row ? row.password_hash : null,
      source: envManaged ? 'env' : (row ? row.updated_source : 'default'),
      updatedAt: row ? row.updated_at : null,
      envManaged,
    };
  };

  const logAdminEvent = (event, ip, details = null) => {
    db.prepare(
      'INSERT INTO admin_audit_logs (event, ip, details) VALUES (?, ?, ?)'
    ).run(event, ip || null, details ? JSON.stringify(details) : null);
  };

  const pruneExpiredSessions = () => {
    const now = Date.now();
    db.prepare('DELETE FROM user_sessions WHERE expires_at <= ?').run(now);
    db.prepare('DELETE FROM admin_sessions WHERE expires_at <= ?').run(now);
  };

  pruneExpiredSessions();

  return {
    db,
    userJwtSecret,
    adminJwtSecret,
    adminPasswordMode,
    getActiveAdminPasswordInfo,
    logAdminEvent,
    pruneExpiredSessions,
  };
}

module.exports = { initDatabase };
