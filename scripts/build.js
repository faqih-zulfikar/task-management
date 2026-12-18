'use strict';
/**
 * npm run build
 *   1. src/ dibundel menjadi supabase/functions/task-api/app.js (untuk Edge Function)
 *   2. web/index.html diisi alamat API dan disalin ke docs/index.html (yang disajikan GitHub Pages)
 */
const fs = require('node:fs');
const path = require('node:path');
const esbuild = require('esbuild');
const { loadEnv, projectRef } = require('../src/env');

const ROOT = path.join(__dirname, '..');
const env = loadEnv();

function apiBase() {
  if (env.API_BASE) return env.API_BASE.replace(/\/+$/, '');
  const ref = projectRef(env);
  if (!ref) throw new Error('Isi SUPABASE_URL di .env.');
  return `https://${ref}.supabase.co/functions/v1/task-api`;
}

(async () => {
  await esbuild.build({
    entryPoints: [path.join(ROOT, 'src', 'edge-entry.js')],
    outfile: path.join(ROOT, 'supabase', 'functions', 'task-api', 'app.js'),
    bundle: true, platform: 'node', format: 'esm', target: 'es2022', legalComments: 'none',
    banner: { js: '// Dibuat oleh scripts/build.js dari src/. Jangan diedit langsung.\nimport { createRequire } from "node:module";\nconst require = createRequire(import.meta.url);' },
    logLevel: 'warning'
  });
  const html = fs.readFileSync(path.join(ROOT, 'web', 'index.html'), 'utf8').replace('{{API_BASE}}', () => apiBase());
  if (html.includes('{{API_BASE}}')) throw new Error('Placeholder {{API_BASE}} tidak terganti.');
  fs.mkdirSync(path.join(ROOT, 'docs'), { recursive: true });
  fs.writeFileSync(path.join(ROOT, 'docs', 'index.html'), html);
  fs.writeFileSync(path.join(ROOT, 'docs', '.nojekyll'), '');
  console.log('Build selesai: supabase/functions/task-api/app.js dan docs/index.html (API: ' + apiBase() + ')');
})().catch(err => { console.error(err.message); process.exitCode = 1; });
