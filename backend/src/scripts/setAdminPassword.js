'use strict';

const { loadConfig } = require('../config');
const { initDatabase } = require('../db');
const { hashPassword } = require('../security');

const newPassword = process.argv[2];
if (!newPassword || newPassword.length < 6) {
  console.error('Usage: npm run admin:set-password -- "<new-password (min 6 chars)>"');
  process.exit(1);
}

const config = loadConfig();
const store = initDatabase(config);

if (config.adminPasswordHashEnv || config.adminPasswordEnv) {
  console.error(
    'Note: ADMIN_PASSWORD_HASH or ADMIN_PASSWORD is set in the environment and overrides the database password on startup.'
  );
  console.error('Unset those env vars to use the database-stored password, or update them directly.');
  store.db.close();
  process.exit(1);
}

const hash = hashPassword(newPassword);
store.db.prepare(`
  UPDATE admin_config
  SET password_hash = ?, updated_source = 'database', updated_at = datetime('now')
  WHERE id = 1
`).run(hash);
store.db.prepare('DELETE FROM admin_sessions').run();
store.logAdminEvent('admin_password_changed_cli', 'cli');
store.db.close();

console.log('Admin Conquer password updated in database and all existing admin sessions revoked.');
