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
const store = require('./store');
const app = require('./app');

const HEADER_TOKEN = new Set(['saveNotification', 'likeGalleryPhoto', 'saveGalleryPhoto', 'saveGalleryCategories', 'getDatabaseUrl']);
const PUBLIC = new Set(['loginUser', 'logoutSession']);

const STORAGE = { url: '', key: '', bucket: 'task-files' };
function configure(c) {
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

async function call(name, args, headerToken) {
  if (!Object.hasOwn(app.API, name)) throw new app.AppError('Fungsi tidak dikenal.');
  let a = Array.isArray(args) ? args.slice() : [];
  if (HEADER_TOKEN.has(name)) a = [headerToken].concat(a);
  if (PRE[name]) {
    if (!PUBLIC.has(name)) await store.tx(() => app.requireSession_(a[0]));
    a = await PRE[name](a);
  }
  return store.tx(() => app.API[name].apply(null, a));
}

module.exports = { call, configure, names: Object.keys(app.API) };
