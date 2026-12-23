'use strict';
/**
 * Bucket Storage "task-files" (lampiran tugas, PDF naskah, foto profil, galeri): PRIVAT.
 * File hanya bisa dibuka lewat tautan bertanda tangan yang dibuat Edge Function (src/api.js, signUrls)
 * untuk user yang sedang login, dan tautan itu kedaluwarsa.
 */
const BUCKET = 'task-files';

async function ensureBucket(env) {
  const url = (env.SUPABASE_URL || '').replace(/\/+$/, '');
  const key = env.SUPABASE_SECRET_KEY || '';
  if (!url || !key) { console.warn('SUPABASE_URL/SUPABASE_SECRET_KEY kosong: bucket Storage dilewati.'); return; }
  const headers = { Authorization: 'Bearer ' + key, apikey: key, 'Content-Type': 'application/json' };
  const body = JSON.stringify({ id: BUCKET, name: BUCKET, public: false, file_size_limit: 8 * 1024 * 1024,
    allowed_mime_types: ['application/pdf', 'image/jpeg', 'image/png', 'image/webp', 'image/gif',
    'application/vnd.openxmlformats-officedocument.wordprocessingml.document',
    'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
    'application/vnd.openxmlformats-officedocument.presentationml.presentation'] });
  const get = await fetch(`${url}/storage/v1/bucket/${BUCKET}`, { headers });
  const res = get.ok
    ? await fetch(`${url}/storage/v1/bucket/${BUCKET}`, { method: 'PUT', headers, body })
    : await fetch(`${url}/storage/v1/bucket`, { method: 'POST', headers, body });
  if (!res.ok) throw new Error('Bucket Storage gagal disiapkan: ' + res.status + ' ' + await res.text());
  console.log(`Bucket Storage "${BUCKET}" siap (privat, maks 8 MB, PDF/gambar/Office).`);
}

module.exports = { BUCKET, ensureBucket };
