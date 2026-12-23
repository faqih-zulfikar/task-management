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

// ===========================================================================
// LOG KEAKTIFAN: di luar tx, karena tabelnya bisa besar dan tidak perlu dikunci.
// ===========================================================================
/**
 * Tabel log dibuat sendiri saat pertama dipakai (sama dengan src/schema.sql), sehingga fitur ini
 * berjalan walau "npm run setup" belum dijalankan ulang. Dijalankan sekali per instance.
 */
let ensured = null;
function ensureActivity() {
  if (!ensured) {
    const stmts = [
      `CREATE TABLE IF NOT EXISTS ${SCHEMA}.activity_log (id bigserial PRIMARY KEY, ts timestamptz NOT NULL DEFAULT now(), username text NOT NULL DEFAULT '', jenis text NOT NULL DEFAULT '', detail text NOT NULL DEFAULT '')`,
      `CREATE INDEX IF NOT EXISTS activity_log_ts ON ${SCHEMA}.activity_log (ts)`,
      `CREATE INDEX IF NOT EXISTS activity_log_user_ts ON ${SCHEMA}.activity_log (username, ts)`,
      `REVOKE ALL ON ${SCHEMA}.activity_log FROM anon, authenticated`
    ];
    ensured = stmts.reduce((p, sql) => p.then(() => pool.query(sql)), Promise.resolve()).catch(err => { ensured = null; throw err; });
  }
  return ensured;
}

/** rows: [{ username, jenis, detail }]. Kegagalan mencatat tidak boleh menggagalkan permintaan. */
async function insertActivity(rows) {
  if (!pool || !rows.length) return;
  const vals = [], params = [];
  rows.forEach((r, i) => {
    vals.push(`($${i * 3 + 1}, $${i * 3 + 2}, $${i * 3 + 3})`);
    params.push(str(r.username).slice(0, 80), str(r.jenis).slice(0, 20), str(r.detail).slice(0, 200));
  });
  try { await ensureActivity(); await pool.query(`INSERT INTO ${SCHEMA}.activity_log (username, jenis, detail) VALUES ${vals.join(', ')}`, params); }
  catch (err) { console.error('Log aktivitas gagal:', err.message); }
}
/** Kejadian sejak sinceIso (urut waktu), paling banyak limit baris. */
async function readActivity(sinceIso, limit) {
  await ensureActivity();
  const res = await pool.query(
    `SELECT ts, username, jenis, detail FROM ${SCHEMA}.activity_log WHERE ts >= $1 ORDER BY ts DESC LIMIT $2`, [sinceIso, limit]);
  return res.rows.reverse();
}
/** Terakhir terlihat per user sepanjang waktu (login gagal tidak dihitung). */
async function lastSeen() {
  await ensureActivity();
  const res = await pool.query(`SELECT username, max(ts) AS ts FROM ${SCHEMA}.activity_log WHERE jenis <> 'login_gagal' GROUP BY username`);
  return Object.fromEntries(res.rows.map(r => [r.username, new Date(r.ts).toISOString()]));
}
async function firstActivity() {
  await ensureActivity();
  const res = await pool.query(`SELECT min(ts) AS ts FROM ${SCHEMA}.activity_log`);
  return res.rows[0] && res.rows[0].ts ? new Date(res.rows[0].ts).toISOString() : '';
}
/** Jumlah login gagal sebuah username sejak waktu tertentu, dihitung setelah login berhasil terakhirnya. */
async function recentLoginFailures(username, sinceIso) {
  await ensureActivity();
  const res = await pool.query(
    `SELECT count(*)::int AS n FROM ${SCHEMA}.activity_log WHERE username = $1 AND jenis = 'login_gagal' AND ts >= $2
       AND ts > COALESCE((SELECT max(ts) FROM ${SCHEMA}.activity_log WHERE username = $1 AND jenis = 'login'), '-infinity'::timestamptz)`,
    [username, sinceIso]);
  return res.rows[0] ? Number(res.rows[0].n) : 0;
}
async function pruneActivity(days) {
  await pool.query(`DELETE FROM ${SCHEMA}.activity_log WHERE ts < now() - make_interval(days => $1)`, [days]);
}
/** Username pemilik sesi yang masih berlaku, tanpa memuat semua tabel. '' bila tidak valid. */
async function sessionUser(tokenHash) {
  const res = await pool.query(`SELECT username, expires_at FROM ${SCHEMA}.sessions WHERE token_hash = $1`, [tokenHash]);
  const s = res.rows[0];
  return s && Date.parse(s.expires_at) > Date.now() ? s.username : '';
}

// ===========================================================================
// AKUN GOOGLE TERHUBUNG (login dengan Google), juga di luar tx.
// ===========================================================================
let googleEnsured = null;
function ensureGoogle() {
  if (!googleEnsured) {
    const stmts = [
      `CREATE TABLE IF NOT EXISTS ${SCHEMA}.google_links (sub text PRIMARY KEY, username text NOT NULL UNIQUE, email text NOT NULL DEFAULT '', linked_at timestamptz NOT NULL DEFAULT now())`,
      `REVOKE ALL ON ${SCHEMA}.google_links FROM anon, authenticated`
    ];
    googleEnsured = stmts.reduce((p, sql) => p.then(() => pool.query(sql)), Promise.resolve()).catch(err => { googleEnsured = null; throw err; });
  }
  return googleEnsured;
}
/** Username yang terhubung ke akun Google (sub), atau ''. */
async function googleUser(sub) {
  await ensureGoogle();
  const res = await pool.query(`SELECT username FROM ${SCHEMA}.google_links WHERE sub = $1`, [sub]);
  return res.rows[0] ? res.rows[0].username : '';
}
/** Email Google yang terhubung ke user, atau ''. */
async function googleEmailOf(username) {
  await ensureGoogle();
  const res = await pool.query(`SELECT email FROM ${SCHEMA}.google_links WHERE username = $1`, [username]);
  return res.rows[0] ? res.rows[0].email : '';
}
/** Menghubungkan (atau mengganti) akun Google milik user. */
async function setGoogleLink(username, sub, email) {
  await ensureGoogle();
  await pool.query(`DELETE FROM ${SCHEMA}.google_links WHERE username = $1 AND sub <> $2`, [username, sub]);
  await pool.query(
    `INSERT INTO ${SCHEMA}.google_links (sub, username, email) VALUES ($1, $2, $3) ON CONFLICT (sub) DO UPDATE SET email = EXCLUDED.email WHERE ${SCHEMA}.google_links.username = EXCLUDED.username`,
    [sub, username, email]);
}
async function removeGoogleLink(username) {
  await ensureGoogle();
  await pool.query(`DELETE FROM ${SCHEMA}.google_links WHERE username = $1`, [username]);
}

// ===========================================================================
// LANGGANAN WEB PUSH (per perangkat), juga di luar tx.
// ===========================================================================
let pushEnsured = null;
function ensurePush() {
  if (!pushEnsured) {
    const stmts = [
      `CREATE TABLE IF NOT EXISTS ${SCHEMA}.push_subs (endpoint text PRIMARY KEY, username text NOT NULL, p256dh text NOT NULL, auth text NOT NULL, user_agent text NOT NULL DEFAULT '', created_at timestamptz NOT NULL DEFAULT now())`,
      `CREATE INDEX IF NOT EXISTS push_subs_user ON ${SCHEMA}.push_subs (username)`,
      `REVOKE ALL ON ${SCHEMA}.push_subs FROM anon, authenticated`
    ];
    pushEnsured = stmts.reduce((p, sql) => p.then(() => pool.query(sql)), Promise.resolve()).catch(err => { pushEnsured = null; throw err; });
  }
  return pushEnsured;
}
/** Menyimpan langganan perangkat untuk user (endpoint yang sama berpindah ke user yang terakhir login). Maks 10 per user. */
async function savePushSub(username, s, userAgent) {
  await ensurePush();
  await pool.query(
    `INSERT INTO ${SCHEMA}.push_subs (endpoint, username, p256dh, auth, user_agent) VALUES ($1, $2, $3, $4, $5)
     ON CONFLICT (endpoint) DO UPDATE SET username = EXCLUDED.username, p256dh = EXCLUDED.p256dh, auth = EXCLUDED.auth, user_agent = EXCLUDED.user_agent, created_at = now()`,
    [s.endpoint, username, s.p256dh, s.auth, userAgent || '']);
  await pool.query(
    `DELETE FROM ${SCHEMA}.push_subs WHERE username = $1 AND endpoint NOT IN (SELECT endpoint FROM ${SCHEMA}.push_subs WHERE username = $1 ORDER BY created_at DESC LIMIT 10)`,
    [username]);
}
async function deletePushSub(endpoint) {
  await ensurePush();
  await pool.query(`DELETE FROM ${SCHEMA}.push_subs WHERE endpoint = $1`, [endpoint]);
}
/** Langganan milik user tertentu; usernames null = semua langganan. */
async function pushSubsFor(usernames) {
  await ensurePush();
  const res = usernames
    ? await pool.query(`SELECT endpoint, username, p256dh, auth FROM ${SCHEMA}.push_subs WHERE username = ANY($1)`, [usernames])
    : await pool.query(`SELECT endpoint, username, p256dh, auth FROM ${SCHEMA}.push_subs`);
  return res.rows;
}
async function pushSubExists(endpoint, username) {
  await ensurePush();
  const res = await pool.query(`SELECT 1 FROM ${SCHEMA}.push_subs WHERE endpoint = $1 AND username = $2`, [endpoint, username]);
  return res.rows.length > 0;
}

module.exports = {
  SCHEMA, TABLES, connect, close, tx, sheet, setSheet, insertActivity, readActivity, lastSeen, firstActivity, pruneActivity, sessionUser,
  recentLoginFailures,
  googleUser, googleEmailOf, setGoogleLink, removeGoogleLink,
  savePushSub, deletePushSub, pushSubsFor, pushSubExists
};
