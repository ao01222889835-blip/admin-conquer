'use strict';

const { hashPassword } = require('../security');

const password = process.argv[2];
if (!password || password.length < 6) {
  console.error('Usage: npm run admin:hash-password -- "<password (min 6 chars)>"');
  process.exit(1);
}

console.log(hashPassword(password));
