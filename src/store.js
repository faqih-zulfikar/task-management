'use strict';
/**
 * Penyimpanan PostgreSQL (pengganti Google Sheets).
 *
 * Setiap tabel meniru satu sheet: kolomnya sama dengan judul kolom sheet, semuanya bertipe teks,
 * sehingga logika lama (Code.gs/Org.gs) bisa dipakai hampir apa adanya.
 *
 * tx(fn): membuka transaksi, memegang advisory lock (pengganti LockService), memuat semua tabel ke memori,
 * menjalankan fn secara SINKRON, lalu menulis hanya baris yang berubah dan COMMIT.
 * Bila fn melempar galat, semuanya dibatalkan, kecuali galat ber-flag `keep` (mis. sesi kedaluwarsa yang dihapus).
 */
const SCHEMA = 'task_mgmt';
const LOCK_ID = 1012026;

const DISPOSISI_COLS = [
  'id', 'nd_id', 'kategori_task', 'jenis_naskah', 'kode_referensi',
  'perihal', 'pengirim', 'tujuan', 'pemberi_tugas', 'tanggal_nd',
  'target_selesai', 'prioritas', 'status', 'progress',
  'pic_list_json', 'lead_pic', 'instruksi_json', 'tags_json',
  'isi_naskah', 'catatan_disposisi', 'catatan', 'riwayat_json',
  'rating_bintang', 'catatan_evaluasi',
  'rapat_hari_tanggal', 'rapat_waktu', 'rapat_tempat', 'rapat_link',
  'rapat_agenda', 'rapat_pimpinan', 'rapat_cp',
  'pdf_url', 'pdf_name', 'created_by', 'created_at', 'updated_at',
  'unit_id',
  'tanggal_mulai', 'is_rahasia', 'is_proyek', 'parent_id', 'hasil_json', 'progres_json'
];

/** Nama sheet lama → tabel. key = kolom kunci baris. */
const TABLES = {
  Users: { sql: 'users', key: 'username', cols: ['username', 'password', 'nama_lengkap', 'role', 'tim', 'status', 'is_admin', 'jargon', 'foto_url', 'updated_at', 'unit_id'] },
  Units: { sql: 'units', key: 'id', cols: ['id', 'nama_unit', 'eselon', 'parent_id', 'kepala_username', 'updated_at'] },
  NaskahDinas: {
    sql: 'naskah_dinas', key: 'id', cols: ['id', 'jenis_naskah', 'nomor_nd', 'tanggal_nd', 'perihal', 'pengirim',
      'tujuan', 'isi_ringkas', 'pdf_url', 'pdf_name', 'rapat_hari_tanggal', 'rapat_waktu', 'rapat_tempat', 'rapat_link',
      'rapat_agenda', 'rapat_pimpinan', 'rapat_cp', 'created_by', 'created_at']
  },
  Disposisi: { sql: 'disposisi', key: 'id', cols: DISPOSISI_COLS },
  Notifications: { sql: 'notifications', key: 'id', cols: ['id', 'recipient_username', 'actor_username', 'actor_name', 'disposisi_id', 'title', 'message', 'is_read', 'created_at', 'kategori'] },
  WallGroups: { sql: 'wall_groups', key: 'id', cols: ['id', 'nama_grup', 'deskripsi', 'visibilitas', 'target_tim', 'anggota_json', 'created_by', 'created_at'] },
  WallPosts: {
    sql: 'wall_posts', key: 'id', cols: ['id', 'group_id', 'author_username', 'author_name', 'author_role', 'konten', 'tag',
      'lampiran_url', 'lampiran_name', 'lampiran_type', 'likes_json', 'comments_json', 'created_at']
  },
  Gallery: { sql: 'gallery', key: 'id', cols: ['id', 'judul', 'kategori', 'tanggal_momen', 'deskripsi', 'image_url', 'likes_json', 'comments_json', 'uploaded_by', 'created_at'] },
  GalleryCategories: { sql: 'gallery_categories', key: 'id', cols: ['id', 'nama_kategori', 'updated_by', 'updated_at'] },
  Sessions: { sql: 'sessions', key: 'token_hash', cols: ['token_hash', 'username', 'expires_at', 'created_at'] }
};

const str = v => (v === undefined || v === null) ? '' : (typeof v === 'string' ? v : (typeof v === 'object' ? JSON.stringify(v) : String(v)));
const normalize = (t, row) => t.cols.map(c => str(row[c]));
const fromDb = (t, r) => Object.fromEntries(t.cols.map(c => [c, r[c] === null || r[c] === undefined ? '' : r[c]]));

let pool = null;
let cur = null;

function connect(Pool, config) {
  pool = new Pool(Object.assign({ max: 3, connectionTimeoutMillis: 10000 }, config));
  pool.on('error', err => console.error('Koneksi database terputus:', err.message));
  return pool;
}
const close = () => pool && pool.end();

async function load(client) {
  const data = {}, before = {};
  for (const [name, t] of Object.entries(TABLES)) {
    const res = await client.query(`SELECT ${t.cols.map(c => '"' + c + '"').join(', ')} FROM ${t.sql} ORDER BY seq`);
    data[name] = res.rows.map(r => fromDb(t, r));
    before[name] = new Map(data[name].map(r => [str(r[t.key]), JSON.stringify(normalize(t, r))]));
  }
  return { data, before };
}

async function flush(client, { data, before }) {
  for (const [name, t] of Object.entries(TABLES)) {
    const after = new Map();
    data[name].forEach(r => { const k = str(r[t.key]); if (k) after.set(k, normalize(t, r)); });
    for (const k of before[name].keys()) {
      if (!after.has(k)) await client.query(`DELETE FROM ${t.sql} WHERE "${t.key}" = $1`, [k]);
    }
    const cols = t.cols.map(c => '"' + c + '"').join(', ');
    const vals = t.cols.map((_, i) => '$' + (i + 1)).join(', ');
    const set = t.cols.filter(c => c !== t.key).map(c => `"${c}" = EXCLUDED."${c}"`).join(', ');
    for (const [k, row] of after) {
      if (before[name].get(k) === JSON.stringify(row)) continue;
      await client.query(`INSERT INTO ${t.sql} (${cols}) VALUES (${vals}) ON CONFLICT ("${t.key}") DO UPDATE SET ${set}`, row);
    }
  }
}

async function tx(fn) {
  const client = await pool.connect();
  let broken;
  try {
    await client.query('BEGIN');
    await client.query(`SET LOCAL search_path TO ${SCHEMA}`);
    await client.query("SET LOCAL lock_timeout = '20s'");
    await client.query('SELECT pg_advisory_xact_lock($1)', [LOCK_ID]);
    const state = await load(client);
    let result, kept = null;
    cur = state.data;
    try { result = fn(); }
    catch (err) { if (!err.keep) throw err; kept = err; }
    finally { cur = null; }
    if (result && typeof result.then === 'function') throw new Error('Fungsi transaksi harus sinkron.');
    await flush(client, state);
    await client.query('COMMIT');
    if (kept) throw kept;
    return result;
  } catch (err) {
    if (!err.keep) try { await client.query('ROLLBACK'); } catch (e) { broken = e; }
    throw err;
  } finally { client.release(broken); }
}

/** Larik baris sheet di dalam transaksi berjalan; boleh diubah langsung (push, splice, Object.assign). */
function sheet(name) {
  if (!cur) throw new Error('Akses data di luar transaksi.');
  if (!cur[name]) throw new Error('Tabel tidak dikenal: ' + name);
  return cur[name];
}
function setSheet(name, rows) { sheet(name); cur[name] = rows; }

module.exports = { SCHEMA, TABLES, connect, close, tx, sheet, setSheet };
