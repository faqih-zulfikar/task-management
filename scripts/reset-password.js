'use strict';
/**
 * npm run reset-password -- <username> [kataSandiBaru]
 * Tanpa kata sandi baru, dibuatkan yang acak. Semua sesi akun itu ditutup.
 */
const db = require('./db');
const store = require('../src/store');
const app = require('../src/app');

const [username, pass] = process.argv.slice(2);
if (!username) { console.error('Pakai: npm run reset-password -- <username> [kataSandiBaru]'); process.exit(1); }
if (pass && pass.length < 8) { console.error('Kata sandi minimal 8 karakter.'); process.exit(1); }
(async () => {
  db.open();
  try {
    const r = await store.tx(() => app.resetPassword(username.toLowerCase(), pass));
    console.log(`Kata sandi ${r.username}: ${r.password}`);
  } finally { await db.close(); }
})().catch(err => { console.error('Gagal: ' + db.explain(err)); process.exitCode = 1; });
