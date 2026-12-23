'use strict';
/**
 * Pintu masuk API: setiap fungsi publik dijalankan dalam satu transaksi (store.tx).
 * Unggahan file (PDF naskah, foto profil, foto galeri) dikirim ke Supabase Storage lebih dulu,
 * setelah sesi diperiksa, karena fungsi di dalam transaksi harus sinkron.
 *
 * call(name, args, headerToken):
 *   - Fungsi bertanda token di argumen pertama (seperti versi Apps Script) memakai args apa adanya.
 *   - Fungsi lama tanpa token (galeri, notifikasi, URL database) memakai token dari header X-Session.
 */
const crypto = require('node:crypto');
const store = require('./store');
const app = require('./app');

const HEADER_TOKEN = new Set(['saveNotification', 'likeGalleryPhoto', 'saveGalleryPhoto', 'saveGalleryCategories', 'getDatabaseUrl']);
const PUBLIC = new Set(['loginUser', 'logoutSession']);

const STORAGE = { url: '', key: '', bucket: 'task-files' };
const GOOGLE = { clientId: '' };
function configure(c) {
  GOOGLE.clientId = String(c.googleClientId || '').trim();
  if (c.storageUrl) STORAGE.url = c.storageUrl.replace(/\/+$/, '');
  if (c.storageKey) STORAGE.key = c.storageKey;
  app.configure({ superAdmins: c.superAdmins || [], projectRef: c.projectRef || '' });
}

const MAX_FILE = 8 * 1024 * 1024;
const KINDS = {
  pdf: /^application\/pdf$/,
  avatar: /^image\/(jpeg|png|webp|gif)$/,
  gallery: /^image\/(jpeg|png|webp|gif)$/,
  hasil: /^(application\/pdf|image\/(jpeg|png|webp|gif)|application\/vnd\.openxmlformats-officedocument\.(wordprocessingml\.document|spreadsheetml\.sheet|presentationml\.presentation))$/
};
const EXT = {
  'application/pdf': 'pdf', 'image/jpeg': 'jpg', 'image/png': 'png', 'image/webp': 'webp', 'image/gif': 'gif',
  'application/vnd.openxmlformats-officedocument.wordprocessingml.document': 'docx',
  'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet': 'xlsx',
  'application/vnd.openxmlformats-officedocument.presentationml.presentation': 'pptx'
};

/** data:<mime>;base64,... → URL publik di bucket task-files. String kosong bila tidak ada data. */
async function uploadBase64(raw, fileName, mimeHint, kind) {
  const s = String(raw || '').trim();
  if (!s) return '';
  const m = s.match(/^data:([^;,]+);base64,(.+)$/i);
  const mime = (m ? m[1] : (mimeHint || '')).toLowerCase();
  if (!KINDS[kind].test(mime)) throw new app.AppError('Jenis file tidak didukung (' + (mime || 'tidak diketahui') + ').');
  const bytes = Buffer.from(m ? m[2] : s, 'base64');
  if (!bytes.length) return '';
  if (bytes.length > MAX_FILE) throw new app.AppError('Ukuran file maksimal 8 MB.');
  if (!STORAGE.url || !STORAGE.key) throw new Error('Storage belum dikonfigurasi.');
  const base = String(fileName || 'file').replace(/\.[a-z0-9]{1,5}$/i, '').replace(/[^a-zA-Z0-9._-]+/g, '_').slice(0, 60) || 'file';
  const path = kind + '/' + Date.now() + '-' + Math.random().toString(36).slice(2, 8) + '-' + base + '.' + EXT[mime];
  const res = await fetch(`${STORAGE.url}/storage/v1/object/${STORAGE.bucket}/${path}`, {
    method: 'POST',
    headers: { Authorization: 'Bearer ' + STORAGE.key, apikey: STORAGE.key, 'Content-Type': mime, 'x-upsert': 'false' },
    body: bytes
  });
  if (!res.ok) { console.error('Upload gagal', res.status, await res.text().catch(() => '')); throw new app.AppError('Unggah file gagal. Coba lagi.'); }
  return `${STORAGE.url}/storage/v1/object/public/${STORAGE.bucket}/${path}`;
}

/** Unggahan sebelum transaksi: mengganti field base64 dengan URL. */
const PRE = {
  async createNaskahDinasAndDisposisi(args) {
    const p = Object.assign({}, args[1] || {});
    if (p.pdf_base64) {
      p.pdf_name = String(p.pdf_name || p.nama_file_pdf || 'Naskah.pdf').slice(0, 120);
      p.pdf_url = await uploadBase64(p.pdf_base64, p.pdf_name, p.pdf_mime_type || 'application/pdf', 'pdf');
    } else if (p.pdf_url && !/^https:\/\//.test(p.pdf_url)) p.pdf_url = '';
    delete p.pdf_base64;
    return [args[0], p];
  },
  async updateUserProfile(args) {
    const p = Object.assign({}, args[1] || {});
    if (p.foto_base64) p.foto_url = await uploadBase64(p.foto_base64, 'avatar', p.foto_mime_type || 'image/jpeg', 'avatar');
    else if (p.foto_url && !/^https:\/\//.test(p.foto_url)) delete p.foto_url;
    delete p.foto_base64;
    return [args[0], p];
  },
  async addTaskProgress(args) {
    const p = Object.assign({}, args[1] || {});
    delete p.file_url;
    if (p.file_base64) {
      p.file_name = String(p.file_name || 'hasil').slice(0, 120);
      const m = String(p.file_base64).match(/^data:([^;,]+);base64,/i);
      p.file_type = (m ? m[1] : String(p.file_type || '')).toLowerCase();
      p.file_url = await uploadBase64(p.file_base64, p.file_name, p.file_type, 'hasil');
    }
    delete p.file_base64;
    return [args[0], p];
  },
  async saveGalleryPhoto(args) {
    const g = Object.assign({}, args[1] || {});
    const b64 = g.image_base64 || (/^data:image\//.test(String(g.image_url || '')) ? g.image_url : '');
    if (b64) g.image_url = await uploadBase64(b64, g.file_name || g.judul || 'foto', 'image/jpeg', 'gallery');
    delete g.image_base64;
    return [args[0], g];
  }
};

// ===========================================================================
// KEAKTIFAN USER
// ===========================================================================
/** Fungsi yang mengubah data → nama modul di dashboard Keaktifan User. */
const MODUL = {
  createNaskahDinasAndDisposisi: 'Naskah Dinas & Disposisi', updateDisposisi: 'Disposisi & Tugas', deleteDisposisi: 'Disposisi & Tugas',
  addTaskProgress: 'Progres & Hasil Tugas', removeTaskResult: 'Progres & Hasil Tugas', updateTaskResultDate: 'Progres & Hasil Tugas',
  updateUserProfile: 'Profil Pengguna', saveUserAdmin: 'User Management', saveUsersBulk: 'User Management', assignUsers: 'User Management',
  saveUnit: 'Struktur Organisasi', moveUnit: 'Struktur Organisasi', deleteUnit: 'Struktur Organisasi', saveUnitsBulk: 'Struktur Organisasi',
  saveGalleryPhoto: 'Galeri', likeGalleryPhoto: 'Galeri', saveGalleryCategories: 'Galeri'
};
const MAX_EVENTS = 20000;
const KEEP_DAYS = 400;

async function track(name, a, result, actor) {
  if (name === 'loginUser') {
    if (result && result.token) return store.insertActivity([{ username: actor, jenis: 'login', detail: '' }]);
    const uname = String(a[0] || '').trim().toLowerCase().slice(0, 60);
    if (uname) return store.insertActivity([{ username: uname, jenis: 'login_gagal', detail: (result && result.message) || '' }]);
    return;
  }
  if (MODUL[name] && actor && !(result && result.success === false)) {
    return store.insertActivity([{ username: actor, jenis: 'ubah', detail: MODUL[name] }]);
  }
}

/** logPageView(token, namaHalaman): dicatat tanpa memuat semua tabel. Sesi tidak valid diabaikan diam-diam. */
async function logPageView(a) {
  const view = String(a[1] || '').trim();
  if (!/^[a-z0-9_-]{1,30}$/.test(view)) return { success: false };
  const token = String(a[0] || '').trim();
  const uname = token ? await store.sessionUser(crypto.createHash('sha256').update(token).digest('hex')) : '';
  if (!uname) return { success: false };
  await store.insertActivity([{ username: uname, jenis: 'halaman', detail: view }]);
  return { success: true };
}

/** getUserActivity(token, hari): user yang boleh dilihat, kejadian dalam periode, dan terakhir terlihat. */
async function getUserActivity(a) {
  const days = Math.min(365, Math.max(1, Math.round(Number(a[1]) || 30)));
  const scope = await store.tx(() => app.activityScope_(a[0]));
  const since = new Date(Date.now() - days * 864e5).toISOString();
  const [rows, seen, first] = await Promise.all([store.readActivity(since, MAX_EVENTS + 1), store.lastSeen(), store.firstActivity()]);
  const visible = new Set(scope.users.map(u => u.username));
  const keep = r => scope.all || visible.has(r.username);
  const truncated = rows.length > MAX_EVENTS;
  const events = (truncated ? rows.slice(rows.length - MAX_EVENTS) : rows).filter(keep)
    .map(r => [new Date(r.ts).toISOString(), r.username, r.jenis, r.detail]);
  const lastSeen = {};
  Object.keys(seen).forEach(u => { if (scope.all || visible.has(u)) lastSeen[u] = seen[u]; });
  if (Math.random() < 0.05) store.pruneActivity(KEEP_DAYS).catch(err => console.error('Pangkas log gagal:', err.message));
  return { success: true, days, since, generated_at: new Date().toISOString(), tracking_since: first, truncated, users: scope.users, events, last_seen: lastSeen };
}

// ===========================================================================
// LOGIN DENGAN GOOGLE (Google Identity Services, ID token JWT RS256)
// ===========================================================================
const GOOGLE_CERTS = 'https://www.googleapis.com/oauth2/v3/certs';
let googleKeys = { at: 0, maxAge: 0, keys: {} };
const subtle = () => (globalThis.crypto && globalThis.crypto.subtle) || crypto.webcrypto.subtle;
const b64url = s => Buffer.from(String(s).replace(/-/g, '+').replace(/_/g, '/'), 'base64');

async function googleKey(kid) {
  const fresh = Date.now() - googleKeys.at < googleKeys.maxAge;
  if (!fresh || !googleKeys.keys[kid]) {
    const r = await fetch(GOOGLE_CERTS);
    if (!r.ok) throw new Error('Kunci Google tidak bisa diambil: HTTP ' + r.status);
    const m = /max-age=(\d+)/.exec(r.headers.get('cache-control') || '');
    const keys = {};
    for (const jwk of (await r.json()).keys || []) {
      keys[jwk.kid] = await subtle().importKey('jwk', jwk, { name: 'RSASSA-PKCS1-v1_5', hash: 'SHA-256' }, false, ['verify']);
    }
    googleKeys = { at: Date.now(), maxAge: Math.min(86400, m ? Number(m[1]) : 3600) * 1000, keys };
  }
  return googleKeys.keys[kid];
}

/** Memeriksa ID token Google: tanda tangan, penerbit, audiens (Client ID kita), masa berlaku, dan email terverifikasi. */
async function verifyGoogle(credential) {
  if (!GOOGLE.clientId) throw new app.AppError('Login dengan Google belum diaktifkan.');
  const parts = String(credential || '').split('.');
  const bad = () => new app.AppError('Token Google tidak valid. Coba masuk lagi.');
  if (parts.length !== 3) throw bad();
  let head, claims;
  try { head = JSON.parse(b64url(parts[0])); claims = JSON.parse(b64url(parts[1])); } catch { throw bad(); }
  if (head.alg !== 'RS256' || !head.kid) throw bad();
  const key = await googleKey(head.kid);
  if (!key) throw bad();
  const ok = await subtle().verify('RSASSA-PKCS1-v1_5', key, b64url(parts[2]), Buffer.from(parts[0] + '.' + parts[1]));
  const now = Date.now() / 1000;
  if (!ok || !['accounts.google.com', 'https://accounts.google.com'].includes(claims.iss) || claims.aud !== GOOGLE.clientId ||
      !(Number(claims.exp) > now - 60) || !claims.sub) throw bad();
  if (claims.email_verified !== true && claims.email_verified !== 'true') throw new app.AppError('Email akun Google ini belum terverifikasi.');
  return { sub: String(claims.sub), email: String(claims.email || '').toLowerCase().slice(0, 200) };
}

async function sessionOf(token) {
  const t = String(token || '').trim();
  const uname = t ? await store.sessionUser(crypto.createHash('sha256').update(t).digest('hex')) : '';
  if (!uname) throw new app.AppError('SESSION_EXPIRED: Sesi Anda berakhir, silakan login kembali.');
  return uname;
}

/** googleConfig(): Client ID untuk tombol Google di halaman login ('' bila belum diaktifkan). */
async function googleConfig() { return { success: true, client_id: GOOGLE.clientId }; }

/** loginGoogle(credential): masuk dengan akun Google yang sudah dihubungkan dari Edit Profil. */
async function loginGoogle(a) {
  const g = await verifyGoogle(a[0]);
  const uname = await store.googleUser(g.sub);
  if (!uname) {
    await store.insertActivity([{ username: g.email.slice(0, 60), jenis: 'login_gagal', detail: 'Akun Google belum terhubung' }]);
    return { success: false, message: 'Akun Google ' + g.email + ' belum terhubung ke Task Management. Masuk dengan username dan kata sandi, lalu hubungkan dari menu Edit Profil.' };
  }
  const result = await store.tx(() => app.loginAsUser_(uname));
  if (result && result.token) await store.insertActivity([{ username: uname, jenis: 'login', detail: 'Google' }]);
  else await store.insertActivity([{ username: uname, jenis: 'login_gagal', detail: (result && result.message) || '' }]);
  return result;
}

/** googleStatus(token): email Google yang terhubung ke user yang sedang login. */
async function googleStatus(a) {
  const uname = await sessionOf(a[0]);
  return { success: true, enabled: !!GOOGLE.clientId, email: await store.googleEmailOf(uname) };
}

/** linkGoogle(token, credential): menghubungkan akun Google ke user yang sedang login. */
async function linkGoogle(a) {
  const uname = await sessionOf(a[0]);
  const g = await verifyGoogle(a[1]);
  const owner = await store.googleUser(g.sub);
  if (owner && owner !== uname) throw new app.AppError('Akun Google ' + g.email + ' sudah terhubung ke user lain.');
  await store.setGoogleLink(uname, g.sub, g.email);
  await store.insertActivity([{ username: uname, jenis: 'ubah', detail: 'Profil Pengguna' }]);
  return { success: true, email: g.email };
}

/** unlinkGoogle(token): memutus akun Google dari user yang sedang login. */
async function unlinkGoogle(a) {
  const uname = await sessionOf(a[0]);
  await store.removeGoogleLink(uname);
  await store.insertActivity([{ username: uname, jenis: 'ubah', detail: 'Profil Pengguna' }]);
  return { success: true };
}

const EXTRA = { logPageView, getUserActivity, googleConfig, loginGoogle, googleStatus, linkGoogle, unlinkGoogle };

async function call(name, args, headerToken) {
  let a = Array.isArray(args) ? args.slice() : [];
  if (Object.hasOwn(EXTRA, name)) return EXTRA[name](a);
  if (!Object.hasOwn(app.API, name)) throw new app.AppError('Fungsi tidak dikenal.');
  if (HEADER_TOKEN.has(name)) a = [headerToken].concat(a);
  if (PRE[name]) {
    if (!PUBLIC.has(name)) await store.tx(() => app.requireSession_(a[0]));
    a = await PRE[name](a);
  }
  let actor = '';
  const result = await store.tx(() => {
    app.takeActor_();
    const r = app.API[name].apply(null, a);
    actor = app.takeActor_();
    return r;
  });
  await track(name, a, result, actor);
  return result;
}

module.exports = { call, configure, names: Object.keys(app.API).concat(Object.keys(EXTRA)) };
