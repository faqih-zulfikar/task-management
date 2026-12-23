'use strict';
/**
 * npm run deploy: build, mengisi secret Edge Function, lalu mengunggah fungsi "task-api".
 * Perlu login sekali: npx supabase login (membuka browser).
 */
const { spawnSync } = require('node:child_process');
const { loadEnv, projectRef } = require('../src/env');
const { ensureBucket } = require('./bucket');

const env = loadEnv();
const ref = projectRef(env);
if (!ref) { console.error('Isi SUPABASE_URL di .env.'); process.exit(1); }
if (!env.ALLOWED_ORIGINS) { console.error('Isi ALLOWED_ORIGINS di .env.'); process.exit(1); }
if (!env.SUPABASE_SECRET_KEY) { console.error('Isi SUPABASE_SECRET_KEY di .env (dipakai untuk unggah file ke Storage).'); process.exit(1); }

function supabase(args, quiet) {
  // Dijalankan tanpa shell agar secret tidak melewati penguraian shell.
  const r = spawnSync(process.platform === 'win32' ? 'npx.cmd' : 'npx', ['supabase', ...args], { stdio: quiet ? ['ignore', 'ignore', 'inherit'] : 'inherit', shell: process.platform === 'win32' });
  if (r.status !== 0) { console.error('\nGagal: npx supabase ' + args[0] + ' ' + args[1] + '. Sudah menjalankan "npx supabase login"?'); process.exit(r.status || 1); }
}

supabase(['secrets', 'set', 'ALLOWED_ORIGINS=' + env.ALLOWED_ORIGINS, 'SUPER_ADMINS=' + (env.SUPER_ADMINS || ''), 'GOOGLE_CLIENT_ID=' + (env.GOOGLE_CLIENT_ID || ''), '--project-ref', ref], true);
supabase(['secrets', 'set', 'TASK_STORAGE_KEY=' + env.SUPABASE_SECRET_KEY, '--project-ref', ref], true);
if (env.VAPID_PRIVATE_KEY) {
  supabase(['secrets', 'set', 'VAPID_PUBLIC_KEY=' + env.VAPID_PUBLIC_KEY, 'VAPID_PRIVATE_KEY=' + env.VAPID_PRIVATE_KEY,
    'VAPID_SUBJECT=' + (env.VAPID_SUBJECT || 'https://faqih-zulfikar.github.io/task-management/'), '--project-ref', ref], true);
}
supabase(['functions', 'deploy', 'task-api', '--project-ref', ref, '--no-verify-jwt', '--use-api']);
// Setelah fungsi yang membuat tautan bertanda tangan aktif, bucket lampiran dijadikan privat.
ensureBucket(env).catch((err) => { console.error('Gagal: ' + err.message); process.exitCode = 1; });
console.log(`\nEdge Function aktif: https://${ref}.supabase.co/functions/v1/task-api`);
