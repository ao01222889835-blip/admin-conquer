'use strict';

const { createApp } = require('./app');

const { app, config, store } = createApp();

const server = app.listen(config.port, config.host, () => {
  console.log(`Admin Conquer backend listening on http://${config.host}:${config.port}`);
  console.log(`Database path: ${config.dbPath}`);
  const adminInfo = store.getActiveAdminPasswordInfo();
  console.log(`Admin Conquer password source: ${adminInfo.source}`);
  if (adminInfo.source === 'default') {
    console.warn(
      'WARNING: Admin Conquer is running with the default initial password. ' +
      'Change it via PUT /api/admin/auth/password, npm run admin:set-password, or set ADMIN_PASSWORD_HASH in production.'
    );
  }
});

function shutdown() {
  server.close(() => {
    try {
      store.db.close();
    } catch {
      // ignore close errors during shutdown
    }
    process.exit(0);
  });
}

process.on('SIGINT', shutdown);
process.on('SIGTERM', shutdown);
