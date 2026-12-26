'use strict';

const path = require('node:path');
const dotenv = require('dotenv');

dotenv.config({ path: path.resolve(process.cwd(), '.env') });

// Initial server-side default used ONLY to seed a fresh database when no env var
// (ADMIN_PASSWORD_HASH / ADMIN_PASSWORD) or persisted DB hash exists.
// Never store or bundle this value in the Android APK.
const DEFAULT_ADMIN_PASSWORD = process.env.DEFAULT_ADMIN_PASSWORD || '20262027';

function parseIntEnv(name, fallback) {
  const raw = process.env[name];
  if (raw === undefined || raw === '') return fallback;
  const parsed = Number.parseInt(raw, 10);
  if (!Number.isFinite(parsed) || parsed <= 0) {
    throw new Error(`Invalid positive integer for ${name}: ${raw}`);
  }
  return parsed;
}

function loadConfig(overrides = {}) {
  const userJwtSecret = overrides.userJwtSecret ?? (process.env.USER_JWT_SECRET || '');
  const adminJwtSecret = overrides.adminJwtSecret ?? (process.env.ADMIN_JWT_SECRET || '');

  if (userJwtSecret && adminJwtSecret && userJwtSecret === adminJwtSecret) {
    throw new Error('USER_JWT_SECRET and ADMIN_JWT_SECRET must be distinct values.');
  }

  return {
    port: overrides.port ?? parseIntEnv('PORT', 3000),
    host: overrides.host ?? (process.env.HOST || '0.0.0.0'),
    dbPath: overrides.dbPath ?? (process.env.DB_PATH || path.resolve(process.cwd(), 'data', 'app.sqlite')),
    corsOrigin: overrides.corsOrigin ?? (process.env.CORS_ORIGIN || '*'),
    userJwtSecret,
    adminJwtSecret,
    userTokenTtlSeconds: overrides.userTokenTtlSeconds ?? parseIntEnv('USER_TOKEN_TTL_SECONDS', 60 * 60 * 24 * 7),
    adminTokenTtlSeconds: overrides.adminTokenTtlSeconds ?? parseIntEnv('ADMIN_TOKEN_TTL_SECONDS', 60 * 60 * 4),
    adminPasswordHashEnv: overrides.adminPasswordHashEnv ?? (process.env.ADMIN_PASSWORD_HASH || ''),
    adminPasswordEnv: overrides.adminPasswordEnv ?? (process.env.ADMIN_PASSWORD || ''),
    defaultAdminPassword: overrides.defaultAdminPassword ?? DEFAULT_ADMIN_PASSWORD,
    loginRateLimitWindowMs: overrides.loginRateLimitWindowMs ?? parseIntEnv('LOGIN_RATE_LIMIT_WINDOW_MS', 15 * 60 * 1000),
    userLoginRateLimitMax: overrides.userLoginRateLimitMax ?? parseIntEnv('USER_LOGIN_RATE_LIMIT_MAX', 30),
    adminLoginRateLimitMax: overrides.adminLoginRateLimitMax ?? parseIntEnv('ADMIN_LOGIN_RATE_LIMIT_MAX', 10),
  };
}

module.exports = { loadConfig, DEFAULT_ADMIN_PASSWORD };
