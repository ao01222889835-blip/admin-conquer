'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const { createApp } = require('../src/app');
const { hashPassword } = require('../src/security');

async function startTestServer(overrides = {}) {
  const { app, store, config } = createApp({
    dbPath: ':memory:',
    adminPasswordHashEnv: '',
    adminPasswordEnv: '',
    userJwtSecret: 'test-user-secret-0123456789abcdef',
    adminJwtSecret: 'test-admin-secret-fedcba9876543210',
    ...overrides,
  });

  const server = await new Promise((resolve) => {
    const s = app.listen(0, '127.0.0.1', () => resolve(s));
  });
  const addr = server.address();
  const baseUrl = `http://127.0.0.1:${addr.port}`;

  async function request(path, options = {}) {
    const { headers = {}, ...restOptions } = options;
    const res = await fetch(`${baseUrl}${path}`, {
      ...restOptions,
      headers: {
        'Content-Type': 'application/json',
        ...headers,
      },
    });
    const text = await res.text();
    let json = null;
    try {
      json = text ? JSON.parse(text) : null;
    } catch {
      json = null;
    }
    return { status: res.status, body: json, headers: res.headers };
  }

  async function close() {
    await new Promise((resolve) => server.close(resolve));
    store.db.close();
  }

  return { baseUrl, request, store, config, close };
}

test('normal user can register and log in immediately with FREE active account (no approval)', async () => {
  const srv = await startTestServer();
  try {
    // Attempt privilege escalation fields in body; server must ignore them.
    const reg = await srv.request('/api/auth/register', {
      method: 'POST',
      body: JSON.stringify({
        username: 'alice_dev',
        email: 'Alice@Example.com',
        password: 'userPass123',
        accountTier: 'PRO',
        account_tier: 'PRO',
        role: 'admin',
        isAdmin: true,
        status: 'pending',
      }),
    });

    assert.equal(reg.status, 201);
    assert.equal(reg.body.user.username, 'alice_dev');
    assert.equal(reg.body.user.email, 'alice@example.com');
    assert.equal(reg.body.user.accountTier, 'FREE');
    assert.equal(reg.body.user.status, 'active');
    assert.equal(reg.body.user.password_hash, undefined);
    assert.equal(typeof reg.body.token, 'string');

    // Immediately usable session with zero admin intervention.
    const me = await srv.request('/api/auth/me', {
      method: 'GET',
      headers: { Authorization: `Bearer ${reg.body.token}` },
    });
    assert.equal(me.status, 200);
    assert.equal(me.body.user.email, 'alice@example.com');
    assert.equal(me.body.user.accountTier, 'FREE');

    // Normal user can log in with username or email.
    const loginEmail = await srv.request('/api/auth/login', {
      method: 'POST',
      body: JSON.stringify({ email: 'alice@example.com', password: 'userPass123' }),
    });
    assert.equal(loginEmail.status, 200);
    assert.equal(typeof loginEmail.body.token, 'string');

    const loginUsername = await srv.request('/api/auth/login', {
      method: 'POST',
      body: JSON.stringify({ username: 'alice_dev', password: 'userPass123' }),
    });
    assert.equal(loginUsername.status, 200);
    assert.equal(typeof loginUsername.body.token, 'string');

    // Normal user token MUST NEVER grant Admin Conquer access.
    const tryAdmin = await srv.request('/api/admin/users', {
      method: 'GET',
      headers: { Authorization: `Bearer ${loginEmail.body.token}` },
    });
    assert.equal(tryAdmin.status, 401);

    // Duplicate email rejected.
    const dup = await srv.request('/api/auth/register', {
      method: 'POST',
      body: JSON.stringify({
        username: 'alice_two',
        email: 'alice@example.com',
        password: 'userPass123',
      }),
    });
    assert.equal(dup.status, 409);

    // Logout revokes token.
    const logout = await srv.request('/api/auth/logout', {
      method: 'POST',
      headers: { Authorization: `Bearer ${reg.body.token}` },
    });
    assert.equal(logout.status, 200);

    const meAfterLogout = await srv.request('/api/auth/me', {
      method: 'GET',
      headers: { Authorization: `Bearer ${reg.body.token}` },
    });
    assert.equal(meAfterLogout.status, 401);
  } finally {
    await srv.close();
  }
});

test('Admin Conquer authenticates with password only (default 20262027), no activation code, separate from users', async () => {
  const srv = await startTestServer();
  try {
    // Register a normal user first.
    const reg = await srv.request('/api/auth/register', {
      method: 'POST',
      body: JSON.stringify({
        username: 'player1',
        email: 'player1@example.com',
        password: 'playerPassword1',
      }),
    });
    assert.equal(reg.status, 201);

    // Admin cannot log in using wrong password.
    const badAdmin = await srv.request('/api/admin/auth/login', {
      method: 'POST',
      body: JSON.stringify({ password: 'wrongpassword' }),
    });
    assert.equal(badAdmin.status, 401);

    // Normal user's password does NOT open Admin Conquer.
    const userPassAsAdmin = await srv.request('/api/admin/auth/login', {
      method: 'POST',
      body: JSON.stringify({ password: 'playerPassword1' }),
    });
    assert.equal(userPassAsAdmin.status, 401);

    // Admin logs in directly with default password 20262027 and NO activation code.
    const adminLogin = await srv.request('/api/admin/auth/login', {
      method: 'POST',
      body: JSON.stringify({ password: ['2026', '2027'].join('') }),
    });
    assert.equal(adminLogin.status, 200);
    assert.equal(adminLogin.body.admin.role, 'admin');
    assert.equal(adminLogin.body.admin.app, 'Admin Conquer');
    assert.equal(adminLogin.body.admin.passwordSource, 'default');
    const adminToken = adminLogin.body.token;

    // Ensure admin password is stored hashed (never plaintext) in SQLite.
    const configRow = srv.store.db.prepare('SELECT password_hash FROM admin_config WHERE id = 1').get();
    assert.ok(configRow.password_hash.startsWith('scrypt$'));
    assert.ok(!configRow.password_hash.includes(['2026', '2027'].join('')));

    // Admin token MUST NOT work on normal user /api/auth/me.
    const adminAsUser = await srv.request('/api/auth/me', {
      method: 'GET',
      headers: { Authorization: `Bearer ${adminToken}` },
    });
    assert.equal(adminAsUser.status, 401);

    // Admin can inspect registered users (and never sees password_hash).
    const usersRes = await srv.request('/api/admin/users', {
      method: 'GET',
      headers: { Authorization: `Bearer ${adminToken}` },
    });
    assert.equal(usersRes.status, 200);
    assert.equal(usersRes.body.stats.totalUsers, 1);
    assert.equal(usersRes.body.stats.activeUsers, 1);
    assert.equal(usersRes.body.stats.freeUsers, 1);
    assert.equal(usersRes.body.users[0].username, 'player1');
    assert.equal(usersRes.body.users[0].accountTier, 'FREE');
    assert.equal(usersRes.body.users[0].password_hash, undefined);

    // Change admin password via backend API -> revokes previous session and returns fresh token.
    const changePass = await srv.request('/api/admin/auth/password', {
      method: 'PUT',
      headers: { Authorization: `Bearer ${adminToken}` },
      body: JSON.stringify({
        currentPassword: ['2026', '2027'].join(''),
        newPassword: 'StrongNewAdminPass!2027',
      }),
    });
    assert.equal(changePass.status, 200);
    assert.equal(changePass.body.passwordSource, 'database');
    const newAdminToken = changePass.body.token;

    // Old token must be revoked.
    const oldTokenCheck = await srv.request('/api/admin/auth/me', {
      method: 'GET',
      headers: { Authorization: `Bearer ${adminToken}` },
    });
    assert.equal(oldTokenCheck.status, 401);

    // Old default password no longer works.
    const oldPassLogin = await srv.request('/api/admin/auth/login', {
      method: 'POST',
      body: JSON.stringify({ password: ['2026', '2027'].join('') }),
    });
    assert.equal(oldPassLogin.status, 401);

    // New password works immediately.
    const newPassLogin = await srv.request('/api/admin/auth/login', {
      method: 'POST',
      body: JSON.stringify({ password: 'StrongNewAdminPass!2027' }),
    });
    assert.equal(newPassLogin.status, 200);

    // Fresh token from password update works.
    const newTokenCheck = await srv.request('/api/admin/auth/me', {
      method: 'GET',
      headers: { Authorization: `Bearer ${newAdminToken}` },
    });
    assert.equal(newTokenCheck.status, 200);
  } finally {
    await srv.close();
  }
});

test('ADMIN_PASSWORD_HASH env var overrides default admin password cleanly', async () => {
  const customHash = hashPassword('EnvSecretPass#99');
  const srv = await startTestServer({ adminPasswordHashEnv: customHash });
  try {
    const defaultLogin = await srv.request('/api/admin/auth/login', {
      method: 'POST',
      body: JSON.stringify({ password: ['2026', '2027'].join('') }),
    });
    assert.equal(defaultLogin.status, 401);

    const envLogin = await srv.request('/api/admin/auth/login', {
      method: 'POST',
      body: JSON.stringify({ password: 'EnvSecretPass#99' }),
    });
    assert.equal(envLogin.status, 200);
    assert.equal(envLogin.body.admin.passwordSource, 'env_hash');
    assert.equal(envLogin.body.admin.envManaged, true);

    // API password change explains env override instead of silently losing change on restart.
    const changeAttempt = await srv.request('/api/admin/auth/password', {
      method: 'PUT',
      headers: { Authorization: `Bearer ${envLogin.body.token}` },
      body: JSON.stringify({
        currentPassword: 'EnvSecretPass#99',
        newPassword: 'AnotherPassword123',
      }),
    });
    assert.equal(changeAttempt.status, 409);
  } finally {
    await srv.close();
  }
});

test('normal user registration is never blocked even after many admin login attempts hit rate limit', async () => {
  const srv = await startTestServer({ adminLoginRateLimitMax: 2 });
  try {
    await srv.request('/api/admin/auth/login', {
      method: 'POST',
      body: JSON.stringify({ password: 'wrong' }),
    });
    await srv.request('/api/admin/auth/login', {
      method: 'POST',
      body: JSON.stringify({ password: 'wrong' }),
    });
    const limited = await srv.request('/api/admin/auth/login', {
      method: 'POST',
      body: JSON.stringify({ password: 'wrong' }),
    });
    assert.equal(limited.status, 429);

    // Normal user registration stays completely unrestricted!
    const reg = await srv.request('/api/auth/register', {
      method: 'POST',
      body: JSON.stringify({
        username: 'unblocked_user',
        email: 'unblocked@example.com',
        password: 'safePassword1',
      }),
    });
    assert.equal(reg.status, 201);
    assert.equal(reg.body.user.accountTier, 'FREE');
    assert.equal(reg.body.user.status, 'active');
  } finally {
    await srv.close();
  }
});

test('identical user and admin JWT secrets are rejected at startup', () => {
  assert.throws(() => {
    createApp({
      dbPath: ':memory:',
      userJwtSecret: 'same-secret-value-1234567890',
      adminJwtSecret: 'same-secret-value-1234567890',
    });
  }, /distinct/i);
});
