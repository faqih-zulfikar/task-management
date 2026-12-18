'use strict';
/**
 * npm run setup: membuat schema task_mgmt, tabel, bucket Storage "task-files", dan data bawaan. Aman dijalankan ulang.
 * Kata sandi awal akun yang baru dibuat disimpan di private/kata-sandi-awal.txt (tidak ikut di-commit).
 */
const fs = require('node:fs');
const path = require('node:path');
const db = require('./db');
const store = require('../src/store');
const app = require('../src/app');
const { loadEnv } = require('../src/env');

const env = loadEnv();
const BUCKET = 'task-files';

async function ensureBucket() {
  const url = (env.SUPABASE_URL || '').replace(/\/+$/, '');
  const key = env.SUPABASE_SECRET_KEY || '';
  if (!url || !key) { console.warn('SUPABASE_URL/SUPABASE_SECRET_KEY kosong: bucket Storage dilewati.'); return; }
  const headers = { Authorization: 'Bearer ' + key, apikey: key, 'Content-Type': 'application/json' };
  const body = JSON.stringify({ id: BUCKET, name: BUCKET, public: true, file_size_limit: 8 * 1024 * 1024,
    allowed_mime_types: ['application/pdf', 'image/jpeg', 'image/png', 'image/webp', 'image/gif',
    'application/vnd.openxmlformats-officedocument.wordprocessingml.document',
    'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
    'application/vnd.openxmlformats-officedocument.presentationml.presentation'] });
  const get = await fetch(`${url}/storage/v1/bucket/${BUCKET}`, { headers });
  const res = get.ok
    ? await fetch(`${url}/storage/v1/bucket/${BUCKET}`, { method: 'PUT', headers, body })
    : await fetch(`${url}/storage/v1/bucket`, { method: 'POST', headers, body });
  if (!res.ok) throw new Error('Bucket Storage gagal dibuat: ' + res.status + ' ' + await res.text());
  console.log(`Bucket Storage "${BUCKET}" siap (publik, maks 8 MB, PDF/gambar/Office).`);
}

(async () => {
  const pool = db.open();
  try {
    await pool.query(fs.readFileSync(path.join(__dirname, '..', 'src', 'schema.sql'), 'utf8'));
    console.log('Schema "task_mgmt" dan tabel siap.');
    const created = await store.tx(() => app.seedDefaults());
    await ensureBucket();
    if (created.length) {
      const dir = path.join(__dirname, '..', 'private');
      fs.mkdirSync(dir, { recursive: true });
      const file = path.join(dir, 'kata-sandi-awal.txt');
      const lines = ['Kata sandi awal Task Management (' + new Date().toISOString() + ')', 'Bagikan ke masing-masing pengguna lewat saluran pribadi, lalu hapus file ini.', '']
        .concat(created.map(c => c.username.padEnd(12) + c.password + '   ' + c.nama));
      fs.appendFileSync(file, lines.join('\n') + '\n\n');
      console.log(`${created.length} akun baru dibuat. Kata sandi awalnya ada di private/kata-sandi-awal.txt`);
    } else {
      console.log('Data bawaan sudah ada; tidak ada akun baru.');
    }
  } finally { await db.close(); }
})().catch(err => { console.error('Setup gagal: ' + db.explain(err)); process.exitCode = 1; });
