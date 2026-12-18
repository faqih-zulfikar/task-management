'use strict';
/**
 * Konfigurasi untuk skrip Node (setup, build, reset-admin). Edge Function tidak memakai file ini.
 * .env dibaca sendiri, bukan lewat process.loadEnvFile, karena loadEnvFile memotong nilai di tanda "#"
 * (kata sandi database boleh mengandung "#"). Variabel lingkungan yang sudah ada lebih diutamakan.
 */
const fs = require('node:fs');
const path = require('node:path');

const ENV_FILE = process.env.ENV_FILE || path.join(__dirname, '..', '.env');

function loadEnv() {
  let text = '';
  try { text = fs.readFileSync(ENV_FILE, 'utf8'); } catch (err) { if (err.code !== 'ENOENT') throw err; }
  const env = {};
  for (const line of text.split(/\r?\n/)) {
    const m = line.match(/^\s*([A-Z0-9_]+)\s*=(.*)$/);
    if (!m) continue;
    let v = m[2].trim();
    if (v.length > 1 && /^(["']).*\1$/.test(v)) v = v.slice(1, -1);
    env[m[1]] = v;
  }
  for (const k of Object.keys(process.env)) if (/^[A-Z0-9_]+$/.test(k)) env[k] = process.env[k];
  return env;
}

/**
 * Koneksi database dari DATABASE_URL (untuk uji lokal) atau SUPABASE_DB_URL.
 * Kata sandi boleh ditulis apa adanya (mis. mengandung "#" atau "@") atau sudah di-encode (%23).
 */
function dbConfig(env) {
  const url = env.DATABASE_URL || env.SUPABASE_DB_URL;
  if (!url) throw new Error('SUPABASE_DB_URL belum diisi di file .env.');
  const m = url.match(/^postgres(?:ql)?:\/\/([^:@/]+):(.*)@([^@/:]+)(?::(\d+))?\/([^?#]*)/);
  if (!m) throw new Error('Format SUPABASE_DB_URL tidak dikenali. Contoh: postgresql://postgres.<ref>:<kata-sandi>@aws-1-ap-south-1.pooler.supabase.com:5432/postgres');
  let password = m[2];
  try { password = decodeURIComponent(password); } catch (e) { /* dipakai apa adanya */ }
  if (/^\[.*\]$/.test(password)) throw new Error('Ganti [YOUR-PASSWORD] di SUPABASE_DB_URL dengan kata sandi database.');
  const host = m[3];
  const local = host === 'localhost' || host === '127.0.0.1';
  return { host, port: Number(m[4] || 5432), user: decodeURIComponent(m[1]), password, database: m[5] || 'postgres', ssl: local ? false : { rejectUnauthorized: false } };
}

/** Project ref Supabase, mis. "hspiwqbnzqldulkjzaqz". */
function projectRef(env) {
  if (env.SUPABASE_PROJECT_REF) return env.SUPABASE_PROJECT_REF.trim();
  const fromUrl = (env.SUPABASE_URL || '').match(/^https:\/\/([a-z0-9]+)\.supabase\.co/);
  if (fromUrl) return fromUrl[1];
  const fromDb = (env.SUPABASE_DB_URL || '').match(/\/\/postgres\.([a-z0-9]+):/);
  return fromDb ? fromDb[1] : '';
}

module.exports = { ENV_FILE, loadEnv, dbConfig, projectRef };
