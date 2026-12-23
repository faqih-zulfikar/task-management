'use strict';
/**
 * Versi Blogspot (https://task-kita.blogspot.com/).
 *
 * Halaman aplikasi disimpan di Supabase Storage (bucket publik "task-web"), sedangkan tema Blogger
 * hanya memuat halaman itu. Sumbernya tetap web/index.html, jadi versi GitHub Pages tidak berubah.
 * Database dan Edge Function "task-api" sama dengan versi GitHub. Saat build, halaman diubah menjadi:
 *   - tema warna Portal Menu (Default, Gelap, Bumi, ICS, Barbie) dan font Plus Jakarta Sans
 *   - halaman login berlatar foto (blogger/login-bg.jpg)
 *   - PWA tanpa service worker: manifest (start_url/scope di alamat blog, ikon di bucket) disimpan di bucket,
 *     karena Blogger tidak bisa menyajikan file sendiri. Chrome tidak lagi mewajibkan service worker untuk
 *     memasang aplikasi; konsekuensinya tidak ada tampilan offline.
 *
 *   npm run build:blogger  membuat dist/app.html, dist/manifest.webmanifest, dan dist/tema-blogger.xml
 *   npm run siapkan        build, membuat bucket, lalu mengunggah halaman, manifest, foto latar, dan ikon (butuh .env)
 */
const fs = require('node:fs');
const path = require('node:path');
const { loadEnv, projectRef } = require('../src/env');
const { applyPortalLook, bgName, BG_FILE, replaceOnce } = require('./portal-look');

const ROOT = path.join(__dirname, '..');
const DIST = path.join(ROOT, 'dist');
const WEB_BUCKET = 'task-web';
const ICONS = ['favicon-32.png', 'icon.svg', 'apple-touch-icon.png', 'icon-192.png', 'icon-512.png', 'icon-maskable-512.png'];

const env = loadEnv();
const read = (p) => fs.readFileSync(path.join(ROOT, p), 'utf8');

function supabaseUrl() {
  const ref = projectRef(env);
  if (!ref) throw new Error('Isi SUPABASE_URL di .env.');
  return `https://${ref}.supabase.co`;
}
const apiBase = () => (env.API_BASE ? env.API_BASE.replace(/\/+$/, '') : supabaseUrl() + '/functions/v1/task-api');
const publicBase = () => `${supabaseUrl()}/storage/v1/object/public/${WEB_BUCKET}`;
const pageUrl = () => publicBase() + '/app.html';
const manifestUrl = () => publicBase() + '/manifest.webmanifest';
/** Alamat blog (awal dan cakupan aplikasi terpasang). Bisa diganti lewat BLOG_URL di .env. */
const blogUrl = () => (env.BLOG_URL || 'https://task-kita.blogspot.com/').replace(/\/*$/, '/');

/** Manifest versi GitHub, dengan alamat mutlak: halaman di blog, ikon di bucket. */
function buildManifest() {
  const m = JSON.parse(read('web/manifest.webmanifest'));
  const blog = blogUrl(), pub = publicBase();
  const abs = (u) => new URL(u, blog).href;
  const icon = (i) => Object.assign({}, i, { src: pub + '/' + String(i.src).replace(/^\.?\//, '') });
  return Object.assign(m, {
    id: blog, start_url: blog, scope: blog,
    theme_color: '#1f5fae', background_color: '#eef2f7',
    icons: (m.icons || []).map(icon),
    shortcuts: (m.shortcuts || []).map((sc) => Object.assign({}, sc, { url: abs(sc.url), icons: (sc.icons || []).map(icon) }))
  });
}
function buildApp(bgUrl) {
  let page = read('web/index.html').replace('{{API_BASE}}', () => apiBase());
  if (page.includes('{{API_BASE}}')) throw new Error('Placeholder {{API_BASE}} tidak terganti.');
  const pub = publicBase();


  // PWA: manifest dan ikon dari bucket (service worker tidak bisa dipasang di Blogger).
  const pwaStart = page.indexOf('  <!-- PWA: manifest');
  const pwaEnd = page.indexOf('<meta name="apple-mobile-web-app-title" content="Task Mgmt" />');
  if (pwaStart < 0 || pwaEnd < pwaStart) throw new Error('Blok PWA di <head> tidak ditemukan. Sesuaikan scripts/blogger.js.');
  page = page.slice(0, pwaStart) +
    `  <link rel="manifest" href="${manifestUrl()}" />\n` +
    `  <link rel="icon" type="image/png" sizes="32x32" href="${pub}/icons/favicon-32.png" />\n` +
    `  <link rel="icon" type="image/svg+xml" href="${pub}/icons/icon.svg" />\n` +
    `  <link rel="apple-touch-icon" href="${pub}/icons/apple-touch-icon.png" />\n` +
    '  <meta name="apple-mobile-web-app-capable" content="yes" />\n' +
    '  <meta name="mobile-web-app-capable" content="yes" />\n' +
    '  <meta name="apple-mobile-web-app-status-bar-style" content="black-translucent" />\n' +
    '  <meta name="apple-mobile-web-app-title" content="Task Mgmt" />' +
    page.slice(pwaEnd + '<meta name="apple-mobile-web-app-title" content="Task Mgmt" />'.length);
  page = replaceOnce(page, 'const WEB_PUSH_SITE = true;', 'const WEB_PUSH_SITE = false; // Blogger tidak bisa menyajikan service worker', 'penanda Web Push');
  page = replaceOnce(page, "navigator.serviceWorker.register('sw.js').catch(function () {});",
    '/* Versi Blogspot tanpa service worker. */', 'pendaftaran service worker');

  // Tema, font, dan halaman login Portal Menu (sama dengan versi GitHub).
  page = applyPortalLook(page, bgUrl);

  const relative = [...page.matchAll(/<(?:script|link|img)\b[^>]*\b(?:src|href)="(?!https:|data:|#)([^"']+)"/gi)].map((m) => m[1]);
  if (relative.length) throw new Error('Masih ada berkas relatif di halaman: ' + relative.join(', '));
  return page;
}

function buildTheme() {
  let theme = read('blogger/tema-blogger.xml');
  for (const [mark, value] of [["'__PAGE__'", `'${pageUrl()}'`], ["'__ICON__'", `'${publicBase()}/icons/favicon-32.png'`]]) {
    if (!theme.includes(mark)) throw new Error(`Penanda ${mark} tidak ada di blogger/tema-blogger.xml.`);
    theme = theme.replace(mark, () => value);
  }
  return theme;
}

function build() {
  const bg = bgName();
  fs.mkdirSync(DIST, { recursive: true });
  fs.writeFileSync(path.join(DIST, 'app.html'), buildApp(`${publicBase()}/${bg}`));
  fs.writeFileSync(path.join(DIST, 'tema-blogger.xml'), buildTheme());
  fs.writeFileSync(path.join(DIST, 'manifest.webmanifest'), JSON.stringify(buildManifest(), null, 2) + '\n');
  return bg;
}

async function siapkan() {
  const secret = env.SUPABASE_SECRET_KEY;
  if (!secret) throw new Error('Isi SUPABASE_SECRET_KEY di file .env.');
  const bg = build();
  const base = supabaseUrl() + '/storage/v1/';
  const auth = { apikey: secret, Authorization: 'Bearer ' + secret };
  const call = async (method, p, body, headers = {}) => {
    const r = await fetch(base + p, { method, body, headers: { ...auth, ...headers } });
    if (!r.ok) throw new Error(`Storage ${method} ${p}: HTTP ${r.status} ${await r.text()}`);
    return r;
  };
  const upload = (name, file, type, maxAge) => call('POST', `object/${WEB_BUCKET}/${name}`, fs.readFileSync(file), {
    'Content-Type': type, 'cache-control': 'max-age=' + maxAge, 'x-upsert': 'true'
  });

  const buckets = await (await call('GET', 'bucket')).json();
  if (!buckets.some((b) => b.id === WEB_BUCKET)) {
    await call('POST', 'bucket', JSON.stringify({ id: WEB_BUCKET, name: WEB_BUCKET, public: true }), { 'Content-Type': 'application/json' });
    console.log(`Bucket publik ${WEB_BUCKET} dibuat.`);
  }
  await upload(bg, BG_FILE, 'image/jpeg', 31536000);
  for (const icon of ICONS) {
    await upload('icons/' + icon, path.join(ROOT, 'web', 'icons', icon), icon.endsWith('.svg') ? 'image/svg+xml' : 'image/png', 86400);
  }
  await upload('manifest.webmanifest', path.join(DIST, 'manifest.webmanifest'), 'application/manifest+json', 3600);
  await upload('app.html', path.join(DIST, 'app.html'), 'text/html; charset=utf-8', 60);
  console.log('Halaman aplikasi terunggah: ' + pageUrl());
  console.log('Tema Blogger: ' + path.join(DIST, 'tema-blogger.xml'));
}

const command = process.argv[2];
if (command === 'build') {
  try { build(); console.log('Selesai: dist/app.html, dist/manifest.webmanifest, dan dist/tema-blogger.xml'); }
  catch (err) { console.error('Gagal: ' + err.message); process.exitCode = 1; }
} else if (command === 'siapkan') {
  siapkan().catch((err) => { console.error('Gagal: ' + err.message); process.exitCode = 1; });
} else {
  console.error('Pakai: node scripts/blogger.js build | siapkan');
  process.exitCode = 1;
}
