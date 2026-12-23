'use strict';
/**
 * npm run build
 *   1. src/ dibundel menjadi supabase/functions/task-api/app.js (untuk Edge Function)
 *   2. web/index.html diisi alamat API, diberi tampilan Portal Menu (scripts/portal-look.js, sama dengan
 *      versi Blogspot), lalu disalin ke docs/index.html (yang disajikan GitHub Pages),
 *      bersama manifest, ikon, dan service worker PWA
 */
const fs = require('node:fs');
const path = require('node:path');
const esbuild = require('esbuild');
const { loadEnv, projectRef } = require('../src/env');
const { applyPortalLook, bgName, BG_FILE } = require('./portal-look');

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
  let html = fs.readFileSync(path.join(ROOT, 'web', 'index.html'), 'utf8').replace('{{API_BASE}}', () => apiBase());
  if (html.includes('{{API_BASE}}')) throw new Error('Placeholder {{API_BASE}} tidak terganti.');
  // Tampilan sama dengan versi Blogspot: tema Portal Menu dan login berlatar foto.
  const bg = bgName();
  html = applyPortalLook(html, bg);
  fs.mkdirSync(path.join(ROOT, 'docs'), { recursive: true });
  fs.readdirSync(path.join(ROOT, 'docs')).filter(f => /^login-bg-.*\.jpg$/.test(f) && f !== bg).forEach(f => fs.unlinkSync(path.join(ROOT, 'docs', f)));
  fs.copyFileSync(BG_FILE, path.join(ROOT, 'docs', bg));
  fs.writeFileSync(path.join(ROOT, 'docs', 'index.html'), html);
  fs.writeFileSync(path.join(ROOT, 'docs', '.nojekyll'), '');
  // Aset PWA: manifest, ikon, dan service worker (nama cache diganti tiap build agar pengguna mendapat versi baru).
  const buildId = new Date().toISOString().replace(/[-:T]/g, '').slice(0, 14);
  fs.copyFileSync(path.join(ROOT, 'web', 'manifest.webmanifest'), path.join(ROOT, 'docs', 'manifest.webmanifest'));
  fs.writeFileSync(path.join(ROOT, 'docs', 'sw.js'), fs.readFileSync(path.join(ROOT, 'web', 'sw.js'), 'utf8').split('{{BUILD_ID}}').join(buildId));
  fs.mkdirSync(path.join(ROOT, 'docs', 'icons'), { recursive: true });
  fs.readdirSync(path.join(ROOT, 'web', 'icons')).filter(f => /\.(png|svg)$/.test(f))
    .forEach(f => fs.copyFileSync(path.join(ROOT, 'web', 'icons', f), path.join(ROOT, 'docs', 'icons', f)));
  console.log('Build selesai: supabase/functions/task-api/app.js dan docs/index.html (API: ' + apiBase() + ')');
})().catch(err => { console.error(err.message); process.exitCode = 1; });
