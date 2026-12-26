'use strict';

const crypto = require('node:crypto');

const SCRYPT_KEY_LENGTH = 64;
const SCRYPT_PARAMS = { N: 16384, r: 8, p: 1 };
const HASH_PREFIX = 'scrypt';

function hashPassword(password) {
  if (typeof password !== 'string' || password.length === 0) {
    throw new Error('Password must be a non-empty string.');
  }
  const salt = crypto.randomBytes(16).toString('hex');
  const derived = crypto.scryptSync(password, salt, SCRYPT_KEY_LENGTH, SCRYPT_PARAMS).toString('hex');
  return `${HASH_PREFIX}$${SCRYPT_PARAMS.N}$${SCRYPT_PARAMS.r}$${SCRYPT_PARAMS.p}$${salt}$${derived}`;
}

function isValidScryptHash(encoded) {
  if (typeof encoded !== 'string') return false;
  const parts = encoded.split('$');
  if (parts.length !== 6) return false;
  const [prefix, nStr, rStr, pStr, salt, hashHex] = parts;
  if (prefix !== HASH_PREFIX) return false;
  const n = Number.parseInt(nStr, 10);
  const r = Number.parseInt(rStr, 10);
  const p = Number.parseInt(pStr, 10);
  if (!Number.isInteger(n) || n <= 0 || !Number.isInteger(r) || r <= 0 || !Number.isInteger(p) || p <= 0) {
    return false;
  }
  return /^[0-9a-f]{16,}$/i.test(salt) && /^[0-9a-f]{64,}$/i.test(hashHex);
}

function verifyPassword(password, encodedHash) {
  if (typeof password !== 'string' || !isValidScryptHash(encodedHash)) {
    return false;
  }
  const [, nStr, rStr, pStr, salt, expectedHex] = encodedHash.split('$');
  const expectedBuf = Buffer.from(expectedHex, 'hex');
  const derivedBuf = crypto.scryptSync(password, salt, expectedBuf.length, {
    N: Number.parseInt(nStr, 10),
    r: Number.parseInt(rStr, 10),
    p: Number.parseInt(pStr, 10),
  });
  if (derivedBuf.length !== expectedBuf.length) {
    return false;
  }
  return crypto.timingSafeEqual(derivedBuf, expectedBuf);
}

function base64UrlEncode(input) {
  const buf = Buffer.isBuffer(input) ? input : Buffer.from(input, 'utf8');
  return buf.toString('base64url');
}

function base64UrlDecode(str) {
  return Buffer.from(str, 'base64url').toString('utf8');
}

function signToken(payload, secret, ttlSeconds) {
  if (!secret || secret.length < 16) {
    throw new Error('Token secret must be at least 16 characters.');
  }
  const nowSec = Math.floor(Date.now() / 1000);
  const header = { alg: 'HS256', typ: 'JWT' };
  const fullPayload = {
    ...payload,
    iat: nowSec,
    exp: nowSec + ttlSeconds,
  };
  const encodedHeader = base64UrlEncode(JSON.stringify(header));
  const encodedPayload = base64UrlEncode(JSON.stringify(fullPayload));
  const signingInput = `${encodedHeader}.${encodedPayload}`;
  const signature = crypto
    .createHmac('sha256', secret)
    .update(signingInput)
    .digest('base64url');
  return {
    token: `${signingInput}.${signature}`,
    expiresAt: fullPayload.exp * 1000,
    exp: fullPayload.exp,
  };
}

function verifyToken(token, secret, expectedType, expectedAudience) {
  if (typeof token !== 'string' || !secret) return null;
  const parts = token.split('.');
  if (parts.length !== 3) return null;

  const [encodedHeader, encodedPayload, encodedSignature] = parts;
  const signingInput = `${encodedHeader}.${encodedPayload}`;

  let header;
  let payload;
  try {
    header = JSON.parse(base64UrlDecode(encodedHeader));
    payload = JSON.parse(base64UrlDecode(encodedPayload));
  } catch {
    return null;
  }

  if (!header || header.alg !== 'HS256' || header.typ !== 'JWT') return null;

  const expectedSig = crypto
    .createHmac('sha256', secret)
    .update(signingInput)
    .digest();
  const actualSig = Buffer.from(encodedSignature, 'base64url');

  if (expectedSig.length !== actualSig.length) return null;
  if (!crypto.timingSafeEqual(expectedSig, actualSig)) return null;

  const nowSec = Math.floor(Date.now() / 1000);
  if (typeof payload.exp !== 'number' || payload.exp <= nowSec) return null;
  if (expectedType && payload.typ !== expectedType) return null;
  if (expectedAudience && payload.aud !== expectedAudience) return null;

  return payload;
}

function generateId(bytes = 16) {
  return crypto.randomBytes(bytes).toString('hex');
}

function generateSecret(bytes = 48) {
  return crypto.randomBytes(bytes).toString('hex');
}

module.exports = {
  hashPassword,
  verifyPassword,
  isValidScryptHash,
  signToken,
  verifyToken,
  generateId,
  generateSecret,
};
