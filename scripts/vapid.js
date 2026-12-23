'use strict';
/** Membuat sepasang kunci VAPID untuk notifikasi Web Push lalu menambahkannya ke .env (bila belum ada). */
const fs = require('node:fs');
const path = require('node:path');
const crypto = require('node:crypto');

const ENV_FILE = process.env.ENV_FILE || path.join(__dirname, '..', '.env');
const current = fs.existsSync(ENV_FILE) ? fs.readFileSync(ENV_FILE, 'utf8') : '';
if (/^VAPID_PRIVATE_KEY=\S+/m.test(current)) {
  console.log('Kunci VAPID sudah ada di .env. Hapus dulu bila ingin membuat ulang (semua perangkat harus mengaktifkan notifikasi lagi).');
  process.exit(0);
}
const { publicKey, privateKey } = crypto.generateKeyPairSync('ec', { namedCurve: 'prime256v1' });
const pub = publicKey.export({ format: 'jwk' }), priv = privateKey.export({ format: 'jwk' });
const raw = Buffer.concat([Buffer.from([4]), Buffer.from(pub.x, 'base64url'), Buffer.from(pub.y, 'base64url')]).toString('base64url');
const cleaned = current.replace(/^VAPID_(PUBLIC|PRIVATE)_KEY=.*\r?\n?/gm, '');
fs.writeFileSync(ENV_FILE, cleaned.replace(/\s*$/, '\n') + `VAPID_PUBLIC_KEY=${raw}\nVAPID_PRIVATE_KEY=${priv.d}\n` +
  (/^VAPID_SUBJECT=\S+/m.test(cleaned) ? '' : 'VAPID_SUBJECT=https://faqih-zulfikar.github.io/task-management/\n'));
console.log('Kunci VAPID ditambahkan ke .env. Jalankan "npm run deploy" agar server memakainya.');
