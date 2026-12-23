'use strict';
/**
 * Logika Task Management (From Idea to Impact): porting Code.gs + Org.gs dari Apps Script.
 * Nama fungsi publik dan bentuk jawabannya sama dengan versi Apps Script, sehingga frontend tidak perlu diubah.
 *
 * Semua fungsi di sini SINKRON dan dijalankan di dalam store.tx() (lihat api.js).
 * Sheet lama = larik baris dari store.sheet('<NamaSheet>'); perubahan pada larik itu tersimpan saat transaksi selesai.
 */
const crypto = require('node:crypto');
const { sheet, setSheet, TABLES } = require('./store');

class AppError extends Error {
  constructor(message, keep) { super(message); this.expose = true; if (keep) this.keep = true; }
}

const DEFAULT_GALLERY_CATEGORIES = ['Enterprise Blueprint', 'Integrasi Sistem', 'Wall of Fame', 'Kolaborasi Tim', 'Milestone Tim'];

const DEFAULT_USERS = [
  { username: 'yuanita', nama_lengkap: 'Yuanita', role: 'SPV', tim: 'Pusakti EA', is_admin: true, jargon: 'Menjaga arah arsitektur tetap selaras strategi Kemenkeu.' },
  { username: 'faqih', nama_lengkap: 'Faqih Zulfikar', role: 'Ketua Tim', tim: 'Tim EA 1', is_admin: true, jargon: 'From idea to impact—rapi arsitekturnya, cepat eksekusinya.' },
  { username: 'sevtigo', nama_lengkap: 'Sevtigo', role: 'Anggota Tim', tim: 'Tim EA 1', is_admin: false, jargon: 'Presisi pada detail proses dan alur data.' },
  { username: 'hanie', nama_lengkap: 'Hanie Faizah', role: 'Anggota Tim', tim: 'Tim EA 1', is_admin: false, jargon: 'Menghubungkan kebijakan, tata kelola, dan implementasi.' },
  { username: 'ono', nama_lengkap: 'Ono', role: 'Anggota Tim', tim: 'Tim EA 1', is_admin: false, jargon: 'Konsisten mengawal tindak lanjut hingga tuntas.' },
  { username: 'doni', nama_lengkap: 'Doni', role: 'Anggota Tim', tim: 'Tim EA 1', is_admin: false, jargon: 'Solutif, gesit, dan siap berkolaborasi lintas unit.' },
  { username: 'fandi', nama_lengkap: 'Fandi', role: 'Anggota Tim', tim: 'Tim EA 1', is_admin: false, jargon: 'Kembali berkarya untuk penguatan arsitektur enterprise.' },
  { username: 'dewi', nama_lengkap: 'Dewi Widyastutik', role: 'Ketua Tim', tim: 'Tim EA 2', is_admin: true, jargon: 'Kolaborasi solid Tim EA 2 menuju layanan digital berdampak.' },
  { username: 'abraham', nama_lengkap: 'Abraham', role: 'Anggota Tim', tim: 'Tim EA 2', is_admin: false, jargon: 'Analitis dan terstruktur dalam setiap kajian.' },
  { username: 'shadiq', nama_lengkap: 'Shadiq', role: 'Anggota Tim', tim: 'Tim EA 2', is_admin: false, jargon: 'Cermat menelaah kebutuhan sistem dan integrasi.' },
  { username: 'dyna', nama_lengkap: 'Dyna', role: 'Anggota Tim', tim: 'Tim EA 2', is_admin: false, jargon: 'Responsif dan teliti dalam dokumentasi serta koordinasi.' },
  { username: 'ayun', nama_lengkap: 'Ayun', role: 'Anggota Tim', tim: 'Tim EA 2', is_admin: false, jargon: 'Terukur, tertib, dan berorientasi hasil nyata.' },
  { username: 'albert', nama_lengkap: 'Albert', role: 'Anggota Tim', tim: 'Tim EA 2', is_admin: false, jargon: 'Eksploratif dan adaptif pada teknologi serta standar EA.' },
  { username: 'endra', nama_lengkap: 'Endra', role: 'Anggota Tim', tim: 'Tim EA 2', is_admin: false, jargon: 'Mendukung penuh kelancaran eksekusi tim setiap hari.' }
];

const DEFAULT_UNITS = [
  { id: 'UNIT-E1', nama_unit: 'BaTii', eselon: 1, parent_id: '', kepala_username: '' },
  { id: 'UNIT-E2', nama_unit: 'Pusakti', eselon: 2, parent_id: 'UNIT-E1', kepala_username: '' },
  { id: 'UNIT-E3-EA', nama_unit: 'Bidang Enterprise Architecture', eselon: 3, parent_id: 'UNIT-E2', kepala_username: 'yuanita' },
  { id: 'UNIT-E4-EA1', nama_unit: 'Tim EA 1', eselon: 4, parent_id: 'UNIT-E3-EA', kepala_username: 'faqih' },
  { id: 'UNIT-E4-EA2', nama_unit: 'Tim EA 2', eselon: 4, parent_id: 'UNIT-E3-EA', kepala_username: 'dewi' }
];
const DEFAULT_UNIT_OF = { yuanita: 'UNIT-E3-EA', 'tim ea 1': 'UNIT-E4-EA1', 'tim ea 2': 'UNIT-E4-EA2' };

const SESSION_TTL_MS = 6 * 3600 * 1000; // 6 jam, diperpanjang setiap ada aktivitas
const SESSION_EXPIRED_MSG = 'SESSION_EXPIRED: Sesi Anda berakhir, silakan login kembali.';
const HEAD_TITLES = { 1: 'Pimpinan Eselon I', 2: 'Kapus', 3: 'SPV / Kabid', 4: 'Ka Tim / Kasub' };
const HEAD_ROLES = { 1: 'Eselon I', 2: 'Kapus', 3: 'SPV', 4: 'Ketua Tim' };

/** Super Admin: akun khusus "superadmin" (tersembunyi) + pegawai pada SUPER_ADMIN_STAFF + env SUPER_ADMINS. */
const SUPER_ADMIN_DEFAULT = 'superadmin';
const SUPER_ADMIN_STAFF = ['faqih'];
const CONFIG = { superAdmins: [], projectRef: '' };
function configure(c) { Object.assign(CONFIG, c || {}); }

// ===========================================================================
// UTILITAS
// ===========================================================================
const nowIso = () => new Date().toISOString();
const randId = () => Math.floor(Math.random() * 999);

function hashPassword(plain) {
  const salt = crypto.randomBytes(16).toString('hex');
  const hash = crypto.scryptSync(String(plain || ''), salt, 32, { N: 16384, r: 8, p: 1 }).toString('hex');
  return 'scrypt$' + salt + '$' + hash;
}
function verifyPassword(input, stored) {
  if (!input || !stored) return false;
  const s = String(stored);
  if (s.indexOf('scrypt$') === 0) {
    const parts = s.split('$');
    const calc = crypto.scryptSync(String(input), parts[1], 32, { N: 16384, r: 8, p: 1 });
    const want = Buffer.from(parts[2] || '', 'hex');
    return want.length === calc.length && crypto.timingSafeEqual(calc, want);
  }
  // Hash lama (SHA-256 tanpa salt) dari versi Apps Script.
  if (/^[0-9a-f]{64}$/.test(s)) return crypto.createHash('sha256').update(String(input), 'utf8').digest('hex') === s;
  return false;
}
const randomPassword = () => crypto.randomBytes(12).toString('base64url').slice(0, 12);
const sha256 = v => crypto.createHash('sha256').update(String(v)).digest('hex');

function safeParseJson(raw, fallback) {
  if (raw === null || raw === undefined || raw === '') return fallback;
  if (typeof raw === 'object') return raw;
  try { return JSON.parse(String(raw)); } catch (e) { return fallback; }
}
function normalizeBool(v) {
  if (v === true || v === false) return v;
  const s = String(v || '').trim().toLowerCase();
  return s === 'true' || s === '1' || s === 'ya' || s === 'yes';
}
function formatDateStr(v) {
  if (!v) return '';
  if (v instanceof Date && !isNaN(v.getTime())) return new Date(v.getTime() + 7 * 3600e3).toISOString().slice(0, 10);
  const s = String(v).trim();
  const m = s.match(/^(\d{4}-\d{2}-\d{2})/);
  return m ? m[1] : s;
}
function formatTimeStr(v) {
  if (!v) return '';
  const s = String(v).trim();
  const m = s.match(/(\d{1,2})[:.](\d{2})/);
  return m ? ('0' + m[1]).slice(-2) + ':' + m[2] : s;
}
/** Teks satu baris yang aman (tidak terbaca sebagai rumus bila diekspor ke Excel). */
function cleanCellText_(v) {
  return String(v === null || v === undefined ? '' : v).replace(/\s+/g, ' ').trim().replace(/^[=+\-@\s]+/, '');
}

// ===========================================================================
// AKSES "SHEET"
// ===========================================================================
const DATE_COLS = { tanggal_nd: 1, target_selesai: 1, rapat_hari_tanggal: 1, tanggal_momen: 1, tanggal_mulai: 1 };

function readRows_(name) {
  return sheet(name).map(r => {
    const o = {};
    Object.keys(r).forEach(h => {
      let val = r[h];
      if (DATE_COLS[h]) val = formatDateStr(val);
      else if (h === 'rapat_waktu') val = formatTimeStr(val);
      o[h] = val === undefined || val === null ? '' : val;
    });
    return o;
  });
}
function appendRow_(name, obj) {
  const row = {};
  TABLES[name].cols.forEach(c => { row[c] = obj[c] !== undefined && obj[c] !== null ? obj[c] : ''; });
  sheet(name).push(row);
}
function appendRows_(name, objs) { objs.forEach(o => appendRow_(name, o)); }
function findRow_(name, key, value) {
  const v = String(value || '').trim().toLowerCase();
  return sheet(name).find(r => String(r[key] || '').trim().toLowerCase() === v) || null;
}
/** patches: {kunci(lowercase): {kolom: nilai}} */
function patchRows_(name, key, patches) {
  sheet(name).forEach(r => {
    const p = patches[String(r[key] || '').trim().toLowerCase()];
    if (p) Object.assign(r, p);
  });
}
function deleteRowById_(name, recordId) {
  const id = String(recordId || '').trim();
  if (!id) return { success: false, message: 'Parameter tidak valid.' };
  const key = TABLES[name].key;
  const rows = sheet(name);
  const i = rows.findIndex(r => String(r[key] || '').trim() === id);
  if (i === -1) return { success: false, message: 'Record tidak ditemukan.' };
  rows.splice(i, 1);
  return { success: true, deletedId: id };
}

// ===========================================================================
// DATA AWAL (dipanggil oleh npm run setup)
// ===========================================================================
/** Mengisi data bawaan pada tabel yang masih kosong. Mengembalikan kata sandi awal akun yang baru dibuat. */
function seedDefaults() {
  const ts = nowIso();
  const created = [];
  if (!sheet('Units').length) {
    DEFAULT_UNITS.forEach(u => appendRow_('Units', Object.assign({}, u, { updated_at: ts })));
  }
  if (!sheet('Users').length) {
    DEFAULT_USERS.forEach(u => {
      const pass = randomPassword();
      appendRow_('Users', {
        username: u.username, password: hashPassword(pass), nama_lengkap: u.nama_lengkap, role: u.role, tim: u.tim,
        status: 'Aktif', is_admin: u.is_admin, jargon: u.jargon, foto_url: '', updated_at: ts,
        unit_id: DEFAULT_UNIT_OF[u.username] || DEFAULT_UNIT_OF[u.tim.toLowerCase()] || ''
      });
      created.push({ username: u.username, nama: u.nama_lengkap, password: pass });
    });
  }
  if (!findRow_('Users', 'username', SUPER_ADMIN_DEFAULT)) {
    const pass = randomPassword();
    appendRow_('Users', {
      username: SUPER_ADMIN_DEFAULT, password: hashPassword(pass), nama_lengkap: 'Super Admin', role: 'Super Admin',
      tim: '', status: 'Aktif', is_admin: true, jargon: '', foto_url: '', updated_at: ts, unit_id: ''
    });
    created.push({ username: SUPER_ADMIN_DEFAULT, nama: 'Super Admin', password: pass });
  }
  if (!sheet('WallGroups').length) {
    appendRows_('WallGroups', [
      { id: 'GRP-ALL', nama_grup: 'Umum Pusakti EA', deskripsi: 'Ruang berbagi informasi umum, koordinasi lintas tim, dan pembelajaran EA.', visibilitas: 'open', target_tim: 'Semua Tim', anggota_json: '[]', created_by: 'yuanita', created_at: ts },
      { id: 'GRP-EA1', nama_grup: 'Tim EA 1 Workspace', deskripsi: 'Koordinasi harian, telaah RPSI/Peta Rencana, dan progres Tim EA 1.', visibilitas: 'team', target_tim: 'Tim EA 1', anggota_json: JSON.stringify(['faqih', 'sevtigo', 'hanie', 'ono', 'doni', 'fandi']), created_by: 'faqih', created_at: ts },
      { id: 'GRP-EA2', nama_grup: 'Tim EA 2 Workspace', deskripsi: 'Koordinasi harian, arsitektur sistem, dan progres Tim EA 2.', visibilitas: 'team', target_tim: 'Tim EA 2', anggota_json: JSON.stringify(['dewi', 'abraham', 'shadiq', 'dyna', 'ayun', 'albert', 'endra']), created_by: 'dewi', created_at: ts }
    ]);
  }
  if (!sheet('GalleryCategories').length) {
    DEFAULT_GALLERY_CATEGORIES.forEach((n, i) => appendRow_('GalleryCategories', { id: 'CAT-' + (i + 1), nama_kategori: n, updated_by: 'system', updated_at: ts }));
  }
  return created;
}

/** Mengatur ulang kata sandi satu akun (npm run reset-password). */
function resetPassword(username, plain) {
  const u = findRow_('Users', 'username', username);
  if (!u) throw new AppError('Pengguna "' + username + '" tidak ditemukan.');
  const pass = plain || randomPassword();
  u.password = hashPassword(pass);
  u.status = 'Aktif';
  u.updated_at = nowIso();
  setSheet('Sessions', sheet('Sessions').filter(s => s.username !== u.username));
  return { username: u.username, password: pass };
}

// ===========================================================================
// HIDRASI DATA
// ===========================================================================
function sanitizeUser(u) {
  const uname = String(u.username || '').trim().toLowerCase();
  return {
    user_id: uname, username: uname,
    nama_lengkap: String(u.nama_lengkap || '').trim(),
    role: String(u.role || 'Anggota').trim(),
    tim: String(u.tim || '').trim(),
    unit_id: String(u.unit_id || '').trim(),
    status: String(u.status || 'Aktif').trim(),
    is_admin: normalizeBool(u.is_admin),
    jargon: String(u.jargon || '').trim(),
    foto_url: String(u.foto_url || '').trim(),
    updated_at: String(u.updated_at || '').trim()
  };
}

function hydrateDisposisi(d) {
  const isiNaskah = String(d.isi_naskah || d.isi_nd || '').trim();
  const catatanDisp = String(d.catatan_disposisi !== undefined && d.catatan_disposisi !== '' ? d.catatan_disposisi : (d.catatan || '')).trim();
  const picArr = (safeParseJson(d.pic_list_json, []) || []).map(p => String(p || '').trim().toLowerCase()).filter(Boolean);
  const lead = String(d.lead_pic || (picArr[0] || '')).trim().toLowerCase();
  const ratingVal = Number(d.rating_bintang || d.rating || 0) || 0;
  const kodeRef = String(d.kode_referensi || d.nomor_nd || '').trim();
  const riwayat = safeParseJson(d.riwayat_json, []);
  return {
    id: String(d.id || '').trim(), disp_id: String(d.id || '').trim(), nd_id: String(d.nd_id || '').trim(),
    kategori_task: String(d.kategori_task || 'Nota Dinas').trim(),
    jenis_naskah: String(d.jenis_naskah || 'Nota Dinas').trim(),
    kode_referensi: kodeRef, nomor_nd: kodeRef,
    perihal: String(d.perihal || '').trim(), pengirim: String(d.pengirim || '').trim(), tujuan: String(d.tujuan || '').trim(),
    pemberi_tugas: String(d.pemberi_tugas || '').trim(), disposisi_dari: String(d.pemberi_tugas || '').trim(),
    tanggal_nd: formatDateStr(d.tanggal_nd), target_selesai: formatDateStr(d.target_selesai),
    prioritas: String(d.prioritas || 'Medium').trim(), status: String(d.status || 'Not Started').trim(),
    progress: Number(d.progress) || 0,
    pic_list_json: JSON.stringify(picArr), pic_usernames: picArr, lead_pic: lead, lead_username: lead,
    instruksi: safeParseJson(d.instruksi_json, []), tags: safeParseJson(d.tags_json, []),
    isi_naskah: isiNaskah, isi_nd: isiNaskah, catatan_disposisi: catatanDisp, catatan: catatanDisp,
    riwayat_json: JSON.stringify(riwayat), riwayat_disposisi: riwayat,
    rating_bintang: ratingVal, rating: ratingVal,
    catatan_evaluasi: String(d.catatan_evaluasi || '').trim(), feedback: String(d.catatan_evaluasi || '').trim(),
    rapat_hari_tanggal: formatDateStr(d.rapat_hari_tanggal), rapat_tanggal: formatDateStr(d.rapat_hari_tanggal),
    rapat_waktu: formatTimeStr(d.rapat_waktu),
    rapat_tempat: String(d.rapat_tempat || '').trim(), rapat_tempat_media: String(d.rapat_tempat || '').trim(),
    rapat_link: String(d.rapat_link || '').trim(), rapat_agenda: String(d.rapat_agenda || '').trim(),
    rapat_pimpinan: String(d.rapat_pimpinan || '').trim(), rapat_cp: String(d.rapat_cp || '').trim(),
    pdf_url: String(d.pdf_url || '').trim(), pdf_name: String(d.pdf_name || '').trim(),
    created_by: String(d.created_by || '').trim().toLowerCase(),
    created_at: String(d.created_at || '').trim(), updated_at: String(d.updated_at || '').trim(),
    unit_id: String(d.unit_id || '').trim(),
    tanggal_mulai: formatDateStr(d.tanggal_mulai) || String(d.created_at || '').slice(0, 10) || formatDateStr(d.tanggal_nd),
    is_rahasia: normalizeBool(d.is_rahasia), is_proyek: normalizeBool(d.is_proyek),
    parent_id: String(d.parent_id || '').trim(),
    hasil: safeParseJson(d.hasil_json, []) || [], progres_log: safeParseJson(d.progres_json, []) || []
  };
}

function hydrateGalleryItem(gl) {
  const id = String(gl.id || '').trim();
  const cerita = String(gl.deskripsi || '').trim();
  return {
    id, photo_id: id, judul: String(gl.judul || '').trim(),
    kategori: String(gl.kategori || 'Enterprise Blueprint').trim(),
    tanggal_momen: formatDateStr(gl.tanggal_momen || gl.created_at),
    deskripsi: cerita, cerita,
    image_url: String(gl.image_url || '').trim(),
    likes: safeParseJson(gl.likes_json, []), comments: safeParseJson(gl.comments_json, []),
    uploaded_by: String(gl.uploaded_by || '').trim(), created_at: String(gl.created_at || '').trim()
  };
}

function getGalleryCategoriesList() {
  const names = readRows_('GalleryCategories').map(r => String(r.nama_kategori || '').trim()).filter(Boolean);
  return names.length ? names : DEFAULT_GALLERY_CATEGORIES.slice();
}

/** Seluruh data mentah (belum dipotong hak akses). Internal: jangan dikirim langsung ke klien. */
function getCoreData_() {
  return {
    users: readRows_('Users').map(sanitizeUser),
    units: readUnits_(),
    disposisi: readRows_('Disposisi').map(hydrateDisposisi),
    allNotifications: readRows_('Notifications').map(nt => ({
      id: String(nt.id || '').trim(), notif_id: String(nt.id || '').trim(),
      recipient_username: String(nt.recipient_username || 'all').trim().toLowerCase(),
      actor_username: String(nt.actor_username || '').trim(),
      actor_name: String(nt.actor_name || '').trim(), actor_nama: String(nt.actor_name || '').trim(),
      disposisi_id: String(nt.disposisi_id || '').trim(), target_id: String(nt.disposisi_id || '').trim(),
      title: String(nt.title || '').trim(), message: String(nt.message || '').trim(),
      is_read: normalizeBool(nt.is_read), created_at: String(nt.created_at || '').trim(),
      kategori: String(nt.kategori || '').trim(), target_type: nt.disposisi_id ? 'disposisi' : ''
    })),
    wallGroups: readRows_('WallGroups').map(g => ({
      id: String(g.id || '').trim(), group_id: String(g.id || '').trim(),
      nama_grup: String(g.nama_grup || '').trim(), deskripsi: String(g.deskripsi || '').trim(),
      visibilitas: String(g.visibilitas || 'open').trim(), target_tim: String(g.target_tim || '').trim(),
      anggota: safeParseJson(g.anggota_json, []), created_by: String(g.created_by || '').trim(), created_at: String(g.created_at || '').trim()
    })),
    wallPosts: readRows_('WallPosts').map(p => {
      const attType = String(p.lampiran_type || '').trim();
      return {
        id: String(p.id || '').trim(), post_id: String(p.id || '').trim(), group_id: String(p.group_id || 'GRP-ALL').trim(),
        author_username: String(p.author_username || '').trim(),
        author_name: String(p.author_name || '').trim(), author_nama: String(p.author_name || '').trim(),
        author_role: String(p.author_role || '').trim(),
        konten: String(p.konten || '').trim(), content: String(p.konten || '').trim(), tag: String(p.tag || '').trim(),
        lampiran_url: String(p.lampiran_url || '').trim(), attachment_url: String(p.lampiran_url || '').trim(),
        lampiran_name: String(p.lampiran_name || '').trim(), attachment_name: String(p.lampiran_name || '').trim(),
        lampiran_type: attType, attachment_type: attType.toLowerCase().indexOf('image') === 0 ? 'image' : (attType ? 'file' : ''),
        likes: safeParseJson(p.likes_json, []), comments: safeParseJson(p.comments_json, []), created_at: String(p.created_at || '').trim()
      };
    }),
    gallery: readRows_('Gallery').map(hydrateGalleryItem),
    galleryCategories: getGalleryCategoriesList()
  };
}

// ===========================================================================
// MODEL HIRARKI (Org.gs)
// ===========================================================================
function superAdminList_() { return [SUPER_ADMIN_DEFAULT].concat(SUPER_ADMIN_STAFF, CONFIG.superAdmins || []); }
const isHiddenAdmin_ = u => String(u || '').trim().toLowerCase() === SUPER_ADMIN_DEFAULT;
const isSuperAdmin_ = u => superAdminList_().indexOf(String(u || '').trim().toLowerCase()) > -1;

function readUnits_() {
  return readRows_('Units').map(u => ({
    id: String(u.id || '').trim(), nama_unit: String(u.nama_unit || '').trim(), eselon: Number(u.eselon) || 0,
    parent_id: String(u.parent_id || '').trim(), kepala_username: String(u.kepala_username || '').trim().toLowerCase(),
    updated_at: String(u.updated_at || '').trim()
  })).filter(u => u.id && u.eselon >= 1 && u.eselon <= 4);
}

function buildOrg_(units, users) {
  const byId = {}, children = {}, userByName = {};
  units.forEach(u => { byId[u.id] = u; children[u.id] = []; });
  units.forEach(u => { if (u.parent_id && children[u.parent_id]) children[u.parent_id].push(u.id); });
  users.forEach(u => { userByName[u.username] = u; });
  return { units, byId, children, users, userByName };
}
function subtreeIds_(org, rootId) {
  const out = {};
  if (!rootId || !org.byId[rootId]) return out;
  const stack = [rootId];
  while (stack.length) {
    const id = stack.pop();
    if (out[id]) continue;
    out[id] = true;
    (org.children[id] || []).forEach(c => stack.push(c));
  }
  return out;
}
function ancestorAtLevel_(org, unitId, level) {
  let u = org.byId[unitId], guard = 0;
  while (u && u.eselon > level && guard++ < 10) u = org.byId[u.parent_id];
  return u && u.eselon === level ? u.id : '';
}
function ancestorChain_(org, unitId) {
  const out = [];
  let u = org.byId[unitId], guard = 0;
  while (u && guard++ < 10) { out.push(u.id); u = org.byId[u.parent_id]; }
  return out;
}
function userUnitId_(org, username) {
  const u = org.userByName[String(username || '').toLowerCase()];
  return u && u.unit_id && org.byId[u.unit_id] ? u.unit_id : '';
}
function userE3_(org, username) { const uid = userUnitId_(org, username); return uid ? ancestorAtLevel_(org, uid, 3) : ''; }
function headedUnit_(org, username) {
  const uname = String(username || '').toLowerCase();
  return org.units.filter(u => u.kepala_username && u.kepala_username === uname).sort((a, b) => a.eselon - b.eselon)[0] || null;
}

function resolveAccess_(org, username) {
  const uname = String(username || '').toLowerCase();
  if (isSuperAdmin_(uname)) return resolveSuperAccess_(org, uname);
  const me = org.userByName[uname] || {};
  const homeUnit = userUnitId_(org, uname);
  const headed = headedUnit_(org, uname);
  let mode = 'self', rootId = '';
  if (headed) { rootId = headed.id; mode = headed.eselon <= 2 ? 'org' : (headed.eselon === 3 ? 'e3' : 'team'); }
  const e3 = headed && headed.eselon >= 3 ? ancestorAtLevel_(org, headed.id, 3) : (homeUnit ? ancestorAtLevel_(org, homeUnit, 3) : '');
  if (!headed && me.is_admin && e3) { mode = 'e3'; rootId = e3; }
  const scope = rootId ? subtreeIds_(org, rootId) : {};
  const dirRoot = mode === 'org' ? rootId : e3;
  const dir = dirRoot ? subtreeIds_(org, dirRoot) : {};
  const pages = mode === 'org' ? org.units.filter(u => u.eselon === 3 && scope[u.id]).map(u => u.id) : (e3 ? [e3] : []);
  const eselon = headed ? headed.eselon : (homeUnit ? org.byId[homeUnit].eselon : 0);
  const jabatan = headed ? HEAD_TITLES[headed.eselon] : (me.is_admin && e3 ? 'Admin Bidang' : 'Anggota');
  return {
    username: uname, mode, eselon, jabatan, is_head: !!headed,
    headed_unit_id: headed ? headed.id : '', home_unit_id: homeUnit, e3_unit_id: e3, root_unit_id: rootId,
    page_unit_ids: pages, manage_unit_ids: mode === 'self' ? [] : Object.keys(scope),
    can_manage_structure: mode === 'org' || mode === 'e3', is_super: false, _scope: scope, _dir: dir
  };
}
function resolveSuperAccess_(org, uname) {
  const tops = org.units.filter(u => !u.parent_id || !org.byId[u.parent_id]).sort((a, b) => a.eselon - b.eselon);
  const headed = headedUnit_(org, uname);
  const homeUnit = userUnitId_(org, uname);
  const scope = {};
  tops.forEach(t => Object.assign(scope, subtreeIds_(org, t.id)));
  return {
    username: uname, mode: 'org', eselon: 0, jabatan: 'Super Admin', is_head: !!headed,
    headed_unit_id: headed ? headed.id : '', home_unit_id: homeUnit,
    e3_unit_id: homeUnit ? ancestorAtLevel_(org, homeUnit, 3) : '',
    root_unit_id: tops.length ? tops[0].id : '',
    page_unit_ids: org.units.filter(u => u.eselon === 3).map(u => u.id),
    manage_unit_ids: Object.keys(scope), can_manage_structure: true, is_super: true, _scope: scope, _dir: scope
  };
}
function publicAccess_(acc) {
  const out = {};
  Object.keys(acc).forEach(k => { if (k.charAt(0) !== '_') out[k] = acc[k]; });
  return out;
}
function taskE3_(org, d) {
  if (d.unit_id && org.byId[d.unit_id]) {
    if (org.byId[d.unit_id].eselon < 3) return '';
    const e = ancestorAtLevel_(org, d.unit_id, 3);
    if (e) return e;
  }
  const cands = [d.lead_username].concat(d.pic_usernames || [], [d.created_by]);
  for (let i = 0; i < cands.length; i++) { const e3 = userE3_(org, cands[i]); if (e3) return e3; }
  return '';
}
function isInvolved_(d, uname) {
  return (d.pic_usernames || []).indexOf(uname) > -1 ||
    String(d.lead_username || '').toLowerCase() === uname || String(d.created_by || '').toLowerCase() === uname;
}
/**
 * Tugas biasa terbuka untuk semua anggota Eselon III pemilik tugas, ditambah atasan yang cakupannya mencakup Eselon III itu.
 * Tugas rahasia hanya untuk pemberi tugas (pembuat) dan yang ditugaskan (PIC/Lead), termasuk bagi atasan dan Super Admin.
 */
function canSeeOpenTask_(acc, org, d) {
  const te3 = taskE3_(org, d);
  if (!te3) return acc.mode === 'org';
  if (te3 === acc.e3_unit_id || acc._scope[te3]) return true;
  if (acc.mode === 'team') return [d.lead_username].concat(d.pic_usernames || []).some(p => !!acc._scope[userUnitId_(org, p)]);
  return false;
}
function canSeeTask_(acc, org, d) {
  if (isInvolved_(d, acc.username)) return true;
  if (d.is_rahasia) return false;
  return canSeeOpenTask_(acc, org, d);
}
/** Atasan atas tugas: kepala unit / Admin Bidang yang cakupannya mencakup tugas tersebut. */
function canManageTask_(acc, org, d) {
  if (acc.mode === 'org' || acc.mode === 'e3') {
    const te3 = taskE3_(org, d);
    return te3 ? !!acc._scope[te3] : acc.mode === 'org';
  }
  if (acc.mode === 'team') return [d.lead_username].concat(d.pic_usernames || []).some(p => !!acc._scope[userUnitId_(org, p)]);
  return false;
}
const isAssignee_ = (d, u) => (d.pic_usernames || []).indexOf(u) > -1 || d.lead_username === u;
/** 'manager' (pemberi tugas/atasan), 'assignee' (PIC/Lead), atau 'viewer' (hanya melihat). */
function taskRole_(ctx, d) {
  if (d.created_by === ctx.username) return 'manager';
  if (!d.is_rahasia && canManageTask_(ctx.acc, ctx.org, d)) return 'manager';
  if (isAssignee_(d, ctx.username)) return 'assignee';
  return 'viewer';
}
/** Versi tersamar tugas rahasia: cukup untuk menghitung beban kerja, tanpa isi. */
function redactTask_(d) {
  return {
    id: d.id, disp_id: d.disp_id, _redacted: true, is_rahasia: true, perihal: 'Tugas rahasia', jenis_naskah: d.jenis_naskah,
    status: d.status, prioritas: d.prioritas, progress: d.progress, target_selesai: d.target_selesai, tanggal_mulai: d.tanggal_mulai,
    pic_usernames: d.pic_usernames, lead_username: d.lead_username, unit_id: d.unit_id, created_at: d.created_at, updated_at: d.updated_at,
    tags: [], instruksi: [], hasil: [], progres_log: [], riwayat_disposisi: []
  };
}
function canSeeUser_(acc, u) {
  if (u.username === acc.username) return true;
  if (isHiddenAdmin_(u.username)) return false;
  if (u.unit_id && acc._dir[u.unit_id]) return true;
  return !u.unit_id && acc.can_manage_structure;
}

// ===========================================================================
// SESI LOGIN (token acak; di database hanya hash-nya)
// ===========================================================================
function createSession_(username) {
  const token = crypto.randomBytes(32).toString('hex');
  const now = Date.now();
  const sessions = sheet('Sessions');
  // Bersihkan sesi kedaluwarsa sekalian.
  setSheet('Sessions', sessions.filter(s => Date.parse(s.expires_at) > now));
  appendRow_('Sessions', { token_hash: sha256(token), username: String(username).toLowerCase(), expires_at: new Date(now + SESSION_TTL_MS).toISOString(), created_at: new Date(now).toISOString() });
  return token;
}
// Username sesi yang terakhir diperiksa dalam transaksi berjalan; dibaca src/api.js untuk log keaktifan.
let ACTOR = '';
function takeActor_() { const a = ACTOR; ACTOR = ''; return a; }

function requireSession_(token) {
  const t = String(token || '').trim();
  if (!t) throw new AppError(SESSION_EXPIRED_MSG);
  const h = sha256(t);
  const rows = sheet('Sessions');
  const i = rows.findIndex(s => s.token_hash === h);
  if (i === -1) throw new AppError(SESSION_EXPIRED_MSG);
  const s = rows[i];
  const exp = Date.parse(s.expires_at), now = Date.now();
  if (!(exp > now)) { rows.splice(i, 1); throw new AppError(SESSION_EXPIRED_MSG, true); }
  // Perpanjang paling sering tiap 10 menit, supaya sinkron 45 detik tidak menulis terus.
  if (exp - now < SESSION_TTL_MS - 10 * 60e3) s.expires_at = new Date(now + SESSION_TTL_MS).toISOString();
  ACTOR = s.username;
  return s.username;
}
function logoutSession(token) {
  const h = sha256(String(token || '').trim());
  setSheet('Sessions', sheet('Sessions').filter(s => s.token_hash !== h));
  return { success: true };
}

function getSessionContext_(token) {
  const uname = requireSession_(token);
  const core = getCoreData_();
  const org = buildOrg_(core.units, core.users);
  const me = org.userByName[uname];
  if (!me || String(me.status || 'Aktif').toLowerCase() !== 'aktif') {
    logoutSession(token);
    throw new AppError(SESSION_EXPIRED_MSG, true);
  }
  return { username: uname, me, core, org, acc: resolveAccess_(org, uname) };
}

function buildScopedPayload_(ctx) {
  const { org, acc, core } = ctx;
  const disposisi = [];
  core.disposisi.forEach(d => {
    const extra = { e3_unit_id: taskE3_(org, d) };
    if (canSeeTask_(acc, org, d)) disposisi.push(Object.assign({}, d, extra, { my_role: taskRole_(ctx, d) }));
    else if (d.is_rahasia && canSeeOpenTask_(acc, org, d)) disposisi.push(Object.assign(redactTask_(d), extra, { my_role: 'viewer' }));
  });
  const users = core.users.filter(u => canSeeUser_(acc, u) && !isHiddenAdmin_(u.username)).map(u => {
    const h = headedUnit_(org, u.username);
    return Object.assign({}, u, {
      e3_unit_id: userE3_(org, u.username), headed_unit_id: h ? h.id : '',
      jabatan: h ? HEAD_TITLES[h.eselon] : (u.is_admin ? 'Admin Bidang' : 'Anggota')
    });
  });
  const visibleUnits = {};
  Object.keys(acc._dir).forEach(id => { visibleUnits[id] = true; });
  const anchor = acc.root_unit_id || acc.e3_unit_id || acc.home_unit_id;
  if (anchor) ancestorChain_(org, anchor).forEach(id => { visibleUnits[id] = true; });
  if (acc.home_unit_id) visibleUnits[acc.home_unit_id] = true;
  const units = org.units.filter(u => visibleUnits[u.id]).map(u => {
    const head = org.userByName[u.kepala_username];
    return Object.assign({}, u, { kepala_nama: head ? head.nama_lengkap : '' });
  });
  const notifications = core.allNotifications.filter(n => {
    const rec = String(n.recipient_username || 'all').toLowerCase();
    return rec === 'all' || rec === ctx.username;
  });
  return {
    success: true,
    user: Object.assign({}, ctx.me, { jabatan: acc.jabatan, e3_unit_id: acc.e3_unit_id }),
    access: publicAccess_(acc), units, users, disposisi,
    hof_entries: buildHofEntries_(ctx), notifications,
    wallGroups: core.wallGroups, wallPosts: core.wallPosts,
    gallery: core.gallery, galleryCategories: core.galleryCategories || DEFAULT_GALLERY_CATEGORIES.slice(),
    synced_at: nowIso()
  };
}

/** Rekap Hall of Fame: [{ u, e3, m:'yyyy-MM', s: totalBintang, n: jumlahTugasDinilai }] */
function buildHofEntries_(ctx) {
  const { org, acc } = ctx;
  const pages = {};
  (acc.page_unit_ids || []).forEach(id => { pages[id] = true; });
  const agg = {};
  ctx.core.disposisi.forEach(d => {
    const stars = Number(d.rating_bintang) || 0;
    if (stars <= 0) return;
    const e3 = taskE3_(org, d);
    if (!pages[e3]) return;
    const month = String(d.updated_at || d.created_at || d.tanggal_nd || '').slice(0, 7);
    const pics = d.pic_usernames && d.pic_usernames.length ? d.pic_usernames : (d.lead_username ? [d.lead_username] : []);
    pics.forEach(p => {
      const u = org.userByName[p];
      if (!u || !canSeeUser_(acc, u)) return;
      const key = p + '|' + e3 + '|' + month;
      if (!agg[key]) agg[key] = { u: p, e3, m: month, s: 0, n: 0 };
      agg[key].s += stars;
      agg[key].n += 1;
    });
  });
  return Object.keys(agg).map(k => agg[k]);
}

// ===========================================================================
// ENDPOINT: LOGIN & SINKRON
// ===========================================================================
function loginUser(username, password) {
  const uname = String(username || '').trim().toLowerCase();
  const pass = String(password || '');
  if (!uname || !pass) return { success: false, message: 'Username dan password wajib diisi.' };
  const matched = findRow_('Users', 'username', uname);
  // Pesan sama untuk username tidak dikenal dan password salah, agar nama akun tidak bisa ditebak.
  if (!matched || !verifyPassword(pass, matched.password)) return { success: false, message: 'Username atau password salah.' };
  if (String(matched.status || 'Aktif').toLowerCase() !== 'aktif') return { success: false, message: 'Akun sedang tidak aktif.' };
  // Hash lama SHA-256 diganti scrypt saat login berhasil.
  if (String(matched.password).indexOf('scrypt$') !== 0) matched.password = hashPassword(pass);
  const token = createSession_(uname);
  const payload = buildScopedPayload_(getSessionContext_(token));
  payload.token = token;
  return payload;
}

/** Login setelah akun Google diverifikasi src/api.js dan ditemukan user yang terhubung. */
function loginAsUser_(username) {
  const uname = String(username || '').trim().toLowerCase();
  const matched = uname && findRow_('Users', 'username', uname);
  if (!matched) return { success: false, message: 'User yang terhubung ke akun Google ini sudah tidak ada.' };
  if (String(matched.status || 'Aktif').toLowerCase() !== 'aktif') return { success: false, message: 'Akun sedang tidak aktif.' };
  const token = createSession_(uname);
  const payload = buildScopedPayload_(getSessionContext_(token));
  payload.token = token;
  return payload;
}

/**
 * Hak melihat Keaktifan User dan daftar user yang boleh dilihat (sama dengan cakupan Manajemen Tim).
 * Dipakai src/api.js sebelum membaca log; log sendiri tidak dimuat di sini.
 */
function activityScope_(token) {
  const ctx = getSessionContext_(token);
  const { acc, me, core } = ctx;
  if (!acc.is_super && !acc.can_manage_structure && !me.is_admin) {
    throw new AppError('Keaktifan User hanya tersedia untuk Kapus/Eselon I, SPV/Kabid, dan Admin Bidang.');
  }
  const org = ctx.org;
  const users = core.users.filter(u => canSeeUser_(acc, u)).map(u => {
    const h = headedUnit_(org, u.username);
    return {
      username: u.username, nama_lengkap: u.nama_lengkap, role: u.role, tim: u.tim, status: u.status || 'Aktif',
      jabatan: isSuperAdmin_(u.username) ? 'Super Admin' : (h ? HEAD_TITLES[h.eselon] : (u.is_admin ? 'Admin Bidang' : 'Anggota'))
    };
  });
  return { all: !!acc.is_super, users };
}

function fetchCoreUpdates(token) { return buildScopedPayload_(getSessionContext_(token)); }

/** Pengganti tautan Spreadsheet Database: membuka Table Editor Supabase (khusus pengelola struktur). */
function getDatabaseUrl(token) {
  const ctx = getSessionContext_(token);
  if (!ctx.acc.can_manage_structure && !ctx.me.is_admin) throw new AppError('Database hanya tersedia untuk Kapus/Eselon I, SPV/Kabid, dan Admin Bidang.');
  return { success: true, spreadsheetUrl: CONFIG.projectRef ? 'https://supabase.com/dashboard/project/' + CONFIG.projectRef + '/editor' : '' };
}

// ===========================================================================
// ENDPOINT: TUGAS / DISPOSISI
// ===========================================================================
// Notifikasi yang dibuat dalam transaksi berjalan; dikirim src/api.js sebagai Web Push setelah transaksi berhasil.
let PUSHES = [];
function takePushes_() { const p = PUSHES; PUSHES = []; return p; }
// URL file yang tidak dipakai lagi; dihapus dari Storage oleh src/api.js setelah transaksi berhasil.
let FILE_DELETES = [];
function takeFileDeletes_() { const f = FILE_DELETES; FILE_DELETES = []; return f; }

function createNotifications(items) {
  const ts = nowIso();
  (items || []).forEach((it, idx) => {
    const row = {
      id: String(it.notif_id || it.id || ('NOTIF-' + Date.now() + '-' + idx + '-' + randId())),
      recipient_username: String(it.recipient_username || 'all').trim().toLowerCase(),
      actor_username: String(it.actor_username || '').trim(),
      actor_name: String(it.actor_name || it.actor_nama || '').trim(),
      disposisi_id: String(it.disposisi_id || it.target_id || '').trim(),
      title: String(it.title || 'Notifikasi').trim(),
      message: String(it.message || '').trim(),
      is_read: false,
      created_at: String(it.created_at || ts),
      kategori: String(it.kategori || '').trim().slice(0, 40)
    };
    appendRow_('Notifications', row);
    PUSHES.push({
      to: row.recipient_username, actor: row.actor_username.toLowerCase(), id: row.id, task: row.disposisi_id,
      title: row.title.slice(0, 120), body: ((row.actor_name ? row.actor_name + ': ' : '') + row.message).slice(0, 240)
    });
  });
}

/**
 * Notifikasi dari klien. Tidak lagi dibuka lewat API (lihat module.exports): siapa pun yang login bisa memakainya
 * untuk mengirim notifikasi berjudul bebas ke semua orang. Notifikasi kini hanya dibuat server.
 */
function saveNotification(token, notifObj) {
  const ctx = getSessionContext_(token);
  const n = Object.assign({}, notifObj || {}, { actor_username: ctx.username, actor_name: ctx.me.nama_lengkap, kategori: '' });
  if (n.id && findRow_('Notifications', 'id', n.id)) delete n.id;
  if (n.notif_id && findRow_('Notifications', 'id', n.notif_id)) delete n.notif_id;
  createNotifications([n]);
  return { success: true, id: n.notif_id || n.id || '' };
}

function getSpvAndAssignedLeads(users, picList, leadPic) {
  const targets = new Set();
  const involved = new Set([].concat(picList || [], leadPic ? [leadPic] : []).map(u => String(u).toLowerCase()));
  involved.forEach(u => { if (u) targets.add(u); });
  users.forEach(u => { if (String(u.role || '').toLowerCase().indexOf('spv') !== -1) targets.add(String(u.username || '').toLowerCase()); });
  users.forEach(u => {
    if (involved.has(String(u.username || '').toLowerCase()) && u.tim) {
      users.forEach(lead => {
        if (lead.tim === u.tim && String(lead.role || '').toLowerCase().indexOf('ketua tim') !== -1) targets.add(String(lead.username || '').toLowerCase());
      });
    }
  });
  return Array.from(targets);
}

function assertPicsInScope_(ctx, pics) {
  const outside = (pics || []).filter(p => {
    const u = ctx.org.userByName[String(p || '').toLowerCase()];
    return !u || !canSeeUser_(ctx.acc, u);
  });
  if (outside.length) throw new AppError('PIC di luar cakupan unit Anda: ' + outside.join(', '));
}

/** payload.pdf_url sudah berisi URL Storage bila ada PDF (diunggah oleh api.js sebelum transaksi). */
function createNaskahDinasAndDisposisi(token, payload) {
  const ctx = getSessionContext_(token);
  const data = Object.assign({}, payload || {});
  const pics = (Array.isArray(data.pic_list) ? data.pic_list : (Array.isArray(data.pic_usernames) ? data.pic_usernames : []))
    .map(p => String(p || '').trim().toLowerCase()).filter(Boolean);
  if (!pics.length) throw new AppError('Pilih minimal 1 PIC.');
  const lead0 = String(data.lead_pic || data.lead_username || pics[0] || '').toLowerCase();
  if (pics.indexOf(lead0) === -1) pics.unshift(lead0);
  assertPicsInScope_(ctx, pics);

  // Sub-tugas proyek: induk harus proyek yang boleh dikelola atau dikerjakan pengguna ini.
  let parent = null;
  const parentId = String(data.parent_id || '').trim();
  if (parentId) {
    parent = ctx.core.disposisi.filter(d => d.id === parentId)[0];
    if (!parent || !canSeeTask_(ctx.acc, ctx.org, parent)) throw new AppError('Proyek induk tidak ditemukan.');
    if (taskRole_(ctx, parent) === 'viewer') throw new AppError('Hanya pemberi tugas, atasan, atau PIC proyek yang dapat menambah sub-tugas.');
    if (parent.parent_id) throw new AppError('Sub-tugas tidak dapat memiliki sub-tugas lagi.');
  }

  const ts = nowIso();
  const actorU = ctx.username;
  const actorName = ctx.me.nama_lengkap || actorU;
  const unitId = parent ? parent.unit_id : (userE3_(ctx.org, ctx.username) || userE3_(ctx.org, lead0) || '');
  const pdfUrl = String(data.pdf_url || '').trim();
  const pdfName = String(data.pdf_name || data.nama_file_pdf || '').trim();
  const kategoriTask = String(data.kategori_task || data.jenis_naskah || 'Nota Dinas').trim();
  const jenisNaskah = String(data.jenis_naskah || (kategoriTask === 'Non-ND' ? 'Non-ND' : 'Nota Dinas')).trim();
  const kodeRef = String(data.nomor_nd || data.kode_referensi || '').trim();
  const rapatDate = formatDateStr(data.rapat_hari_tanggal || data.rapat_tanggal);
  const rapatTime = formatTimeStr(data.rapat_waktu);
  const rapatTempat = String(data.rapat_tempat || data.rapat_tempat_media || '').trim();
  const isiNaskah = String(data.isi_naskah || data.isi_nd || data.isi_ringkas || '').trim();
  const catatanDisp = String(data.catatan_disposisi !== undefined && data.catatan_disposisi !== '' ? data.catatan_disposisi : (data.catatan || '')).trim();
  const prioritas = ['High', 'Medium', 'Low'].indexOf(String(data.prioritas)) > -1 ? String(data.prioritas) : 'Medium';
  const rahasia = parent ? parent.is_rahasia : normalizeBool(data.is_rahasia);
  const proyek = parent ? false : normalizeBool(data.is_proyek);
  const tanggalMulai = formatDateStr(data.tanggal_mulai) || ts.slice(0, 10);
  const target = formatDateStr(data.target_selesai) || tanggalMulai;
  if (target < tanggalMulai) throw new AppError('Target selesai tidak boleh sebelum tanggal mulai.');

  let ndId = kategoriTask === 'Non-ND' ? String(data.nd_id || ('NONND-' + Date.now())) : String(data.nd_id || ('ND-' + Date.now() + '-' + randId()));
  let dispId = String(data.disp_id || data.id || ('DSP-' + Date.now() + '-' + randId()));
  // ID dari klien tidak boleh menimpa data yang sudah ada.
  if (findRow_('Disposisi', 'id', dispId)) dispId = 'DSP-' + Date.now() + '-' + randId();
  if (kategoriTask !== 'Non-ND' && findRow_('NaskahDinas', 'id', ndId)) ndId = 'ND-' + Date.now() + '-' + randId();

  if (kategoriTask !== 'Non-ND') {
    appendRow_('NaskahDinas', {
      id: ndId, jenis_naskah: jenisNaskah, nomor_nd: kodeRef, tanggal_nd: formatDateStr(data.tanggal_nd),
      perihal: String(data.perihal || '').trim(), pengirim: String(data.pengirim || '').trim(), tujuan: String(data.tujuan || '').trim(),
      isi_ringkas: isiNaskah, pdf_url: pdfUrl, pdf_name: pdfName,
      rapat_hari_tanggal: rapatDate, rapat_waktu: rapatTime, rapat_tempat: rapatTempat,
      rapat_link: String(data.rapat_link || '').trim(), rapat_agenda: String(data.rapat_agenda || '').trim(),
      rapat_pimpinan: String(data.rapat_pimpinan || '').trim(), rapat_cp: String(data.rapat_cp || '').trim(),
      created_by: actorU, created_at: ts
    });
  }

  const picList = pics;
  const leadPic = lead0;
  const instruksi = Array.isArray(data.instruksi) ? data.instruksi : (Array.isArray(data.jenis_disposisi) ? data.jenis_disposisi : []);
  const tags = Array.isArray(data.tags) ? data.tags : [];
  const pemberiTugas = String(data.pemberi_tugas || data.disposisi_dari || actorName).trim();
  const riwayat = [{
    timestamp: ts.slice(0, 16).replace('T', ' '), actor: actorName,
    action: (parent ? 'Menambah sub-tugas proyek "' + parent.perihal + '" untuk ' : (proyek ? 'Membuat proyek untuk ' : 'Merekam ' + jenisNaskah + ' & menugaskan ke ')) +
      picList.join(', ') + (rahasia ? ' (rahasia)' : '')
  }];

  appendRow_('Disposisi', {
    id: dispId, nd_id: ndId, kategori_task: kategoriTask, jenis_naskah: jenisNaskah, kode_referensi: kodeRef,
    perihal: String(data.perihal || '').trim(), pengirim: String(data.pengirim || '').trim(), tujuan: String(data.tujuan || '').trim(),
    pemberi_tugas: pemberiTugas, tanggal_nd: formatDateStr(data.tanggal_nd), target_selesai: target,
    prioritas, status: 'Not Started', progress: 0,
    pic_list_json: JSON.stringify(picList), lead_pic: leadPic, instruksi_json: JSON.stringify(instruksi), tags_json: JSON.stringify(tags),
    isi_naskah: isiNaskah, catatan_disposisi: catatanDisp, catatan: catatanDisp, riwayat_json: JSON.stringify(riwayat),
    rating_bintang: 0, catatan_evaluasi: '',
    rapat_hari_tanggal: rapatDate, rapat_waktu: rapatTime, rapat_tempat: rapatTempat,
    rapat_link: String(data.rapat_link || '').trim(), rapat_agenda: String(data.rapat_agenda || '').trim(),
    rapat_pimpinan: String(data.rapat_pimpinan || '').trim(), rapat_cp: String(data.rapat_cp || '').trim(),
    pdf_url: pdfUrl, pdf_name: pdfName, created_by: actorU, created_at: ts, updated_at: ts, unit_id: unitId,
    tanggal_mulai: tanggalMulai, is_rahasia: rahasia, is_proyek: proyek, parent_id: parent ? parent.id : '',
    hasil_json: '[]', progres_json: '[]'
  });

  const notifs = [];
  const label = rahasia ? 'Tugas rahasia' : String(data.perihal || '').trim();
  picList.forEach(u => {
    if (u === actorU) return;
    notifs.push({
      recipient_username: u, actor_username: actorU, actor_name: actorName, disposisi_id: dispId,
      title: (prioritas === 'High' ? '[PRIORITAS TINGGI] ' : '') + (u === leadPic ? '[Lead PIC] ' : '') + (proyek ? 'Proyek baru' : (kodeRef || 'Tugas baru')),
      message: label + ' • target ' + target, kategori: prioritas === 'High' ? 'high_priority' : 'task'
    });
  });
  if (!rahasia && (jenisNaskah === 'Undangan' || rapatDate || rapatTime)) {
    getSpvAndAssignedLeads(readRows_('Users'), picList, leadPic).forEach(u => {
      if (u && u !== actorU) {
        notifs.push({
          recipient_username: u, actor_username: actorU, actor_name: actorName, disposisi_id: dispId,
          title: 'Reminder Jadwal Rapat',
          message: 'Rapat "' + String(data.perihal || '').trim() + '" pada ' + (rapatDate || '-') + (rapatTime ? (' pukul ' + rapatTime) : '')
        });
      }
    });
  }
  createNotifications(notifs);
  return { success: true, id: dispId, disp_id: dispId, nd_id: ndId, pdf_url: pdfUrl };
}

function getTaskContext_(token, taskId) {
  const id = String(taskId || '').trim();
  const ctx = getSessionContext_(token);
  const task = ctx.core.disposisi.filter(d => d.id === id)[0];
  if (!task) throw new AppError('Data tugas tidak ditemukan.');
  if (!canSeeTask_(ctx.acc, ctx.org, task)) throw new AppError('Anda tidak memiliki akses ke tugas ini.');
  ctx.task = task;
  ctx.role = taskRole_(ctx, task);
  return ctx;
}

const STATUSES = ['Not Started', 'In Progress', 'Done', 'Close'];
const tsShort_ = () => nowIso().slice(0, 16).replace('T', ' ');
function pushRiwayat_(row, actor, action) {
  const list = safeParseJson(row.riwayat_json, []) || [];
  list.push({ timestamp: tsShort_(), actor, action });
  row.riwayat_json = JSON.stringify(list.slice(-200));
}
function notifyTask_(ctx, task, recipients, title, message, kategori) {
  const seen = {};
  createNotifications(recipients.map(u => String(u || '').toLowerCase()).filter(u => {
    if (!u || u === ctx.username || seen[u]) return false;
    seen[u] = true;
    return true;
  }).map(u => ({
    recipient_username: u, actor_username: ctx.username, actor_name: ctx.me.nama_lengkap,
    disposisi_id: task.id, title, message: task.is_rahasia ? 'Tugas rahasia' : message, kategori: kategori || 'task'
  })));
}

/**
 * Pemberi tugas & atasan: semua isian (status, target, prioritas, PIC, catatan disposisi, penilaian).
 * PIC/Lead: status sampai Done dan progres saja; catatan progres & hasil lewat addTaskProgress.
 */
function updateDisposisi(token, payload) {
  const data = Object.assign({}, payload || {});
  const ctx = getTaskContext_(token, data.id || data.disp_id);
  const role = ctx.role, task = ctx.task;
  if (role === 'viewer') throw new AppError('Anda hanya dapat melihat tugas ini.');
  const isManager = role === 'manager';
  const row = findRow_('Disposisi', 'id', task.id);
  const cur = hydrateDisposisi(row);
  const changes = [];
  const actor = ctx.me.nama_lengkap || ctx.username;

  if (data.status !== undefined && String(data.status) !== cur.status) {
    const st = String(data.status);
    if (STATUSES.indexOf(st) === -1) throw new AppError('Status tidak dikenal.');
    if (!isManager && st === 'Close') throw new AppError('Hanya pemberi tugas atau atasan yang dapat menutup (Close) tugas.');
    if (!isManager && cur.status === 'Close') throw new AppError('Tugas sudah ditutup oleh pemberi tugas.');
    row.status = st;
    changes.push('status ' + cur.status + ' → ' + st);
  }
  if (data.progress !== undefined) {
    const pr = Math.max(0, Math.min(100, Math.round(Number(data.progress) || 0)));
    if (pr !== cur.progress) { row.progress = pr; changes.push('progres ' + cur.progress + '% → ' + pr + '%'); }
  }
  if (isManager) {
    if (data.target_selesai !== undefined && formatDateStr(data.target_selesai) !== cur.target_selesai) {
      row.target_selesai = formatDateStr(data.target_selesai);
      changes.push('target → ' + row.target_selesai);
    }
    if (data.tanggal_mulai !== undefined && formatDateStr(data.tanggal_mulai) && formatDateStr(data.tanggal_mulai) !== cur.tanggal_mulai) {
      row.tanggal_mulai = formatDateStr(data.tanggal_mulai);
      changes.push('mulai → ' + row.tanggal_mulai);
    }
    const mulai = formatDateStr(row.tanggal_mulai) || cur.tanggal_mulai, tgt = formatDateStr(row.target_selesai);
    if (mulai && tgt && tgt < mulai) throw new AppError('Target selesai tidak boleh sebelum tanggal mulai.');
    if (data.prioritas !== undefined && String(data.prioritas) !== cur.prioritas) {
      if (['High', 'Medium', 'Low'].indexOf(String(data.prioritas)) === -1) throw new AppError('Prioritas tidak dikenal.');
      row.prioritas = String(data.prioritas);
      changes.push('prioritas ' + cur.prioritas + ' → ' + row.prioritas);
    }
    const pics = Array.isArray(data.pic_list) ? data.pic_list : (Array.isArray(data.pic_usernames) ? data.pic_usernames : null);
    if (pics) {
      const next = pics.map(p => String(p || '').trim().toLowerCase()).filter(Boolean);
      if (!next.length) throw new AppError('Tugas harus memiliki minimal 1 PIC.');
      assertPicsInScope_(ctx, next.filter(p => cur.pic_usernames.indexOf(p) === -1));
      let lead = String(data.lead_pic !== undefined ? data.lead_pic : (data.lead_username !== undefined ? data.lead_username : cur.lead_username) || '').toLowerCase();
      if (next.indexOf(lead) === -1) lead = next[0];
      if (JSON.stringify(next) !== JSON.stringify(cur.pic_usernames) || lead !== cur.lead_username) {
        row.pic_list_json = JSON.stringify(next);
        row.lead_pic = lead;
        changes.push('PIC: ' + next.join(', ') + ' (lead ' + lead + ')');
        const added = next.filter(p => cur.pic_usernames.indexOf(p) === -1);
        if (added.length) notifyTask_(ctx, cur, added, (row.prioritas === 'High' ? '[PRIORITAS TINGGI] ' : '') + 'Tugas baru', cur.perihal + ' • target ' + (row.target_selesai || cur.target_selesai), row.prioritas === 'High' ? 'high_priority' : 'task');
      }
    }
    const catDisp = data.catatan_disposisi !== undefined ? data.catatan_disposisi : data.catatan;
    if (catDisp !== undefined && String(catDisp || '').trim() !== cur.catatan_disposisi) {
      row.catatan_disposisi = row.catatan = String(catDisp || '').trim();
      changes.push('catatan disposisi diperbarui');
    }
    const selfOnly = cur.pic_usernames.length === 1 && cur.pic_usernames[0] === ctx.username;
    const rating = data.rating_bintang !== undefined ? data.rating_bintang : data.rating;
    if (rating !== undefined && !selfOnly && !isAssignee_(cur, ctx.username)) {
      const r = Math.max(0, Math.min(5, Math.round(Number(rating) || 0)));
      if (r !== cur.rating_bintang) { row.rating_bintang = r; changes.push('penilaian ' + r + ' bintang'); }
      const ev = data.catatan_evaluasi !== undefined ? data.catatan_evaluasi : data.feedback;
      if (ev !== undefined && String(ev || '').trim() !== cur.catatan_evaluasi) row.catatan_evaluasi = String(ev || '').trim();
    }
  }
  if (!changes.length && row.catatan_evaluasi === cur.catatan_evaluasi) return { success: true, id: task.id, unchanged: true };

  if (changes.length) pushRiwayat_(row, actor, 'Memperbarui: ' + changes.join('; '));
  row.updated_at = nowIso();

  const nowHigh = row.prioritas === 'High' && cur.prioritas !== 'High';
  if (nowHigh) notifyTask_(ctx, cur, [cur.lead_username].concat(cur.pic_usernames), '[PRIORITAS TINGGI] Prioritas dinaikkan', cur.perihal + ' • target ' + row.target_selesai, 'high_priority');
  if (row.status === 'Done' && cur.status !== 'Done') {
    notifyTask_(ctx, cur, [cur.created_by].concat(taskSupervisors_(ctx.org, cur)), 'Tugas siap direviu (Done)', cur.perihal);
  }
  if (isManager && row.status === 'Close' && cur.status !== 'Close') {
    notifyTask_(ctx, cur, cur.pic_usernames, 'Tugas ditutup (Close)', cur.perihal);
  }
  return { success: true, id: task.id };
}

/** Kepala unit Eselon IV & III di atas para PIC (untuk notifikasi reviu). */
function taskSupervisors_(org, d) {
  const heads = {};
  [d.lead_username].concat(d.pic_usernames || []).forEach(p => {
    let uid = userUnitId_(org, p), guard = 0;
    while (uid && org.byId[uid] && org.byId[uid].eselon >= 3 && guard++ < 6) {
      if (org.byId[uid].kepala_username) heads[org.byId[uid].kepala_username] = true;
      uid = org.byId[uid].parent_id;
    }
  });
  return Object.keys(heads);
}

/**
 * Catatan progres / hasil kerja dari PIC (atau pemberi tugas). Lampiran sudah diunggah api.js: p.file_url, p.file_name, p.file_type.
 * Mengisi progres (opsional) juga menaikkan status Not Started → In Progress.
 */
function addTaskProgress(token, p) {
  const data = Object.assign({}, p || {});
  const ctx = getTaskContext_(token, data.id);
  if (ctx.role === 'viewer') throw new AppError('Hanya PIC atau pemberi tugas yang dapat melaporkan progres.');
  const text = String(data.text || '').trim().slice(0, 4000);
  const fileUrl = String(data.file_url || '').trim();
  if (!text && !fileUrl) throw new AppError('Tuliskan catatan progres atau lampirkan file hasil.');
  const row = findRow_('Disposisi', 'id', ctx.task.id);
  const cur = hydrateDisposisi(row);
  if (cur.status === 'Close' && ctx.role !== 'manager') throw new AppError('Tugas sudah ditutup oleh pemberi tugas.');
  const at = nowIso();
  const actor = ctx.me.nama_lengkap || ctx.username;
  const entry = { id: 'PRG-' + Date.now() + '-' + randId(), by: ctx.username, name: actor, at, text };
  if (data.progress !== undefined && data.progress !== '' && data.progress !== null) {
    const pr = Math.max(0, Math.min(100, Math.round(Number(data.progress) || 0)));
    entry.progress = pr;
    row.progress = pr;
    if (cur.status === 'Not Started' && pr > 0) row.status = 'In Progress';
  }
  if (fileUrl) {
    const hasil = cur.hasil.slice();
    const item = {
      id: 'HSL-' + Date.now() + '-' + randId(), url: fileUrl, name: String(data.file_name || 'hasil').slice(0, 120),
      type: String(data.file_type || '').slice(0, 80), by: ctx.username, name_by: actor, at,
      caption: String(data.caption || text).slice(0, 200),
      tanggal: validDate_(data.tanggal) || activityDate_(cur) || at.slice(0, 10)
    };
    hasil.push(item);
    row.hasil_json = JSON.stringify(hasil);
    entry.file_id = item.id;
  }
  const log = cur.progres_log.slice();
  log.push(entry);
  row.progres_json = JSON.stringify(log.slice(-300));
  pushRiwayat_(row, actor, 'Melaporkan progres' + (entry.progress !== undefined ? ' (' + entry.progress + '%)' : '') + (fileUrl ? ' + lampiran hasil' : ''));
  row.updated_at = at;
  notifyTask_(ctx, cur, [cur.created_by], 'Progres baru: ' + (cur.is_rahasia ? 'tugas rahasia' : cur.perihal), (text || 'Lampiran hasil kerja').slice(0, 160));
  return { success: true, id: cur.id, entry };
}

/** Tanggal kegiatan sebuah tugas: tanggal rapat/acara bila ada, selain itu tanggal mulai. */
function activityDate_(t) {
  return validDate_(t.rapat_hari_tanggal) || validDate_(t.tanggal_mulai);
}
function validDate_(v) {
  const s = formatDateStr(v);
  return /^\d{4}-\d{2}-\d{2}$/.test(s) ? s : '';
}

/** Mengubah tanggal dokumentasi sebuah lampiran hasil: pengunggahnya atau pemberi tugas/atasan. */
function updateTaskResultDate(token, taskId, resultId, tanggal) {
  const ctx = getTaskContext_(token, taskId);
  const tgl = validDate_(tanggal);
  if (!tgl) throw new AppError('Tanggal dokumentasi tidak valid.');
  const row = findRow_('Disposisi', 'id', ctx.task.id);
  const cur = hydrateDisposisi(row);
  const item = cur.hasil.filter(h => h.id === resultId)[0];
  if (!item) throw new AppError('Lampiran tidak ditemukan.');
  if (item.by !== ctx.username && ctx.role !== 'manager') throw new AppError('Hanya pengunggah atau pemberi tugas yang dapat mengubah tanggal dokumentasi.');
  const old = item.tanggal || activityDate_(cur) || String(item.at || '').slice(0, 10);
  if (old === tgl) return { success: true };
  row.hasil_json = JSON.stringify(cur.hasil.map(h => h.id === resultId ? Object.assign({}, h, { tanggal: tgl }) : h));
  pushRiwayat_(row, ctx.me.nama_lengkap || ctx.username, 'Tanggal dokumentasi ' + item.name + ': ' + old + ' → ' + tgl);
  row.updated_at = nowIso();
  return { success: true };
}

/** Menghapus lampiran hasil: pengunggahnya atau pemberi tugas/atasan. */
function removeTaskResult(token, taskId, resultId) {
  const ctx = getTaskContext_(token, taskId);
  const row = findRow_('Disposisi', 'id', ctx.task.id);
  const cur = hydrateDisposisi(row);
  const item = cur.hasil.filter(h => h.id === resultId)[0];
  if (!item) throw new AppError('Lampiran tidak ditemukan.');
  if (item.by !== ctx.username && ctx.role !== 'manager') throw new AppError('Hanya pengunggah atau pemberi tugas yang dapat menghapus lampiran.');
  row.hasil_json = JSON.stringify(cur.hasil.filter(h => h.id !== resultId));
  if (item.url) FILE_DELETES.push(item.url);
  pushRiwayat_(row, ctx.me.nama_lengkap || ctx.username, 'Menghapus lampiran ' + item.name);
  row.updated_at = nowIso();
  return { success: true };
}

function deleteDisposisi(token, dispId) {
  const ctx = getTaskContext_(token, dispId);
  if (ctx.role !== 'manager') return { success: false, message: 'Hanya pemberi tugas atau atasan yang dapat menghapus.' };
  // Sub-tugas proyek yang dihapus tetap ada sebagai tugas mandiri.
  sheet('Disposisi').forEach(r => { if (String(r.parent_id || '') === ctx.task.id) r.parent_id = ''; });
  const hasil = hydrateDisposisi(findRow_('Disposisi', 'id', ctx.task.id)).hasil;
  const res = deleteRowById_('Disposisi', ctx.task.id);
  if (res.success) hasil.forEach(h => { if (h.url) FILE_DELETES.push(h.url); });
  return res;
}

// ===========================================================================
// ENDPOINT: PENGGUNA
// ===========================================================================
function saveUser_(data) {
  const uname = String(data.username || '').trim().toLowerCase();
  if (!uname) return { success: false, message: 'Username wajib diisi.' };
  const ts = nowIso();
  const ex = findRow_('Users', 'username', uname);
  const fotoUrl = String(data.foto_url || '').trim();
  const roleStr = String(data.role || 'Anggota').trim();
  const isAdmin = normalizeBool(data.is_admin);
  if (ex) {
    Object.assign(ex, {
      username: uname,
      password: data.password && String(data.password).trim() ? hashPassword(String(data.password).trim()) : ex.password,
      nama_lengkap: data.nama_lengkap !== undefined ? String(data.nama_lengkap || '').trim() : ex.nama_lengkap,
      role: roleStr,
      tim: data.tim !== undefined ? String(data.tim || '').trim() : ex.tim,
      unit_id: data.unit_id !== undefined ? String(data.unit_id || '').trim() : (ex.unit_id || ''),
      status: data.status !== undefined ? String(data.status || 'Aktif').trim() : (ex.status || 'Aktif'),
      is_admin: isAdmin,
      jargon: data.jargon !== undefined ? String(data.jargon || '').trim() : (ex.jargon || ''),
      foto_url: fotoUrl || ex.foto_url || '',
      updated_at: ts
    });
    // Akun dinonaktifkan: semua sesinya ditutup. Password diganti: sesi lain ditutup, kecuali sesi yang sedang dipakai
    // (data.keep_session = sidik token, saat user mengganti password sendiri).
    if (String(ex.status).toLowerCase() !== 'aktif') setSheet('Sessions', sheet('Sessions').filter(s => s.username !== uname));
    else if (data.password && String(data.password).trim()) {
      setSheet('Sessions', sheet('Sessions').filter(s => s.username !== uname || (data.keep_session && s.token_hash === data.keep_session)));
    }
    return { success: true, username: uname };
  }
  const pass = String(data.password || '').trim() || randomPassword();
  appendRow_('Users', {
    username: uname, password: hashPassword(pass),
    nama_lengkap: String(data.nama_lengkap || uname).trim(), role: roleStr, tim: String(data.tim || '').trim(),
    unit_id: String(data.unit_id || '').trim(), status: String(data.status || 'Aktif').trim(), is_admin: isAdmin,
    jargon: String(data.jargon || '').trim(), foto_url: fotoUrl, updated_at: ts
  });
  const out = { success: true, username: uname };
  if (!String(data.password || '').trim()) out.password = pass;
  return out;
}

/** Pengguna hanya bisa mengubah profilnya sendiri (nama, jargon, foto, password). foto_url sudah diunggah oleh api.js. */
function updateUserProfile(token, p) {
  const uname = requireSession_(token);
  p = p || {};
  const ex = readRows_('Users').find(u => String(u.username || '').trim().toLowerCase() === uname);
  if (!ex) return { success: false, message: 'Pengguna tidak ditemukan.' };
  if (p.password && String(p.password).trim().length < 8) return { success: false, message: 'Password minimal 8 karakter.' };
  return saveUser_({
    username: uname,
    nama_lengkap: p.nama_lengkap !== undefined ? p.nama_lengkap : ex.nama_lengkap,
    role: ex.role, tim: ex.tim, unit_id: ex.unit_id, status: ex.status || 'Aktif', is_admin: ex.is_admin,
    jargon: p.jargon !== undefined ? p.jargon : ex.jargon,
    foto_url: p.foto_url !== undefined ? p.foto_url : ex.foto_url,
    password: p.password || '', keep_session: sha256(String(token || '').trim())
  });
}

function saveUserAdmin(token, payload) {
  const ctx = getSessionContext_(token);
  const { acc, org } = ctx;
  const p = payload || {};
  const uname = String(p.username || '').trim().toLowerCase();
  if (!uname || !/^[a-z0-9._-]{3,40}$/.test(uname)) return { success: false, message: 'Username 3–40 karakter: huruf kecil, angka, titik, garis bawah, atau strip.' };
  if (acc.mode === 'self') return { success: false, message: 'Anda tidak memiliki hak mengelola pegawai.' };
  if (isSuperAdmin_(uname) && !isHiddenAdmin_(uname) && !acc.is_super) return { success: false, message: 'Akun ini Super Admin dan hanya dapat diubah oleh Super Admin.' };
  if (isHiddenAdmin_(uname)) return { success: false, message: 'Username ini dicadangkan untuk Super Admin. Password Super Admin diubah lewat menu profil.' };

  const existing = org.userByName[uname] || null;
  const unitId = String(p.unit_id || (existing ? existing.unit_id : '') || '').trim();
  const unit = org.byId[unitId];
  if (!unit || !acc._scope[unitId]) return { success: false, message: 'Pilih unit penempatan yang berada dalam cakupan Anda.' };
  if (existing && existing.unit_id && !acc._scope[existing.unit_id]) return { success: false, message: 'Pegawai ini berada di luar cakupan Anda.' };
  if (existing && !existing.unit_id && !acc.can_manage_structure) return { success: false, message: 'Pegawai ini belum ditempatkan; hubungi SPV/Kabid.' };

  const isSelf = uname === acc.username;
  const wantAdmin = normalizeBool(p.is_admin);
  if (isSelf && existing) {
    if (unitId !== existing.unit_id || wantAdmin !== !!existing.is_admin || String(p.status || 'Aktif') !== String(existing.status || 'Aktif')) {
      return { success: false, message: 'Unit, status, dan hak admin akun Anda sendiri hanya dapat diubah oleh atasan.' };
    }
  }
  if (wantAdmin && !(existing && existing.is_admin) && !acc.can_manage_structure) return { success: false, message: 'Hak Admin Bidang hanya dapat diberikan oleh SPV/Kabid atau Kapus.' };
  if (p.password && String(p.password).trim().length < 8) return { success: false, message: 'Password minimal 8 karakter.' };

  const headed = headedUnit_(org, uname);
  const role = headed ? HEAD_ROLES[headed.eselon] : 'Anggota';
  if (headed && headed.id !== unitId) return { success: false, message: 'Pegawai ini Kepala ' + headed.nama_unit + '. Ganti kepala unit tersebut terlebih dahulu di bagan struktur.' };

  return saveUser_({ username: uname, nama_lengkap: p.nama_lengkap, role, tim: unit.nama_unit, unit_id: unitId, status: p.status || 'Aktif', is_admin: wantAdmin, password: p.password || '' });
}

// ===========================================================================
// ENDPOINT: STRUKTUR ORGANISASI
// ===========================================================================
function saveUnit(token, unitPayload) {
  const ctx = getSessionContext_(token);
  const { acc, org } = ctx;
  if (!acc.can_manage_structure) return { success: false, message: 'Hanya Kapus/Eselon I dan SPV/Kabid yang dapat mengubah struktur.' };
  const p = unitPayload || {};
  const id = String(p.id || '').trim();
  const nama = cleanCellText_(p.nama_unit).slice(0, 80);
  const kepala = String(p.kepala_username || '').trim().toLowerCase();
  if (!nama) return { success: false, message: 'Nama unit wajib diisi.' };

  const existing = id ? org.byId[id] : null;
  let parentId, eselon;
  if (existing) {
    if (!acc._scope[existing.id]) return { success: false, message: 'Unit di luar cakupan Anda.' };
    parentId = existing.parent_id;
    eselon = existing.eselon;
    if (!acc.is_super && existing.id === acc.root_unit_id && kepala !== existing.kepala_username) return { success: false, message: 'Kepala unit Anda sendiri hanya dapat diganti oleh atasan.' };
  } else {
    parentId = String(p.parent_id || '').trim();
    const parent = org.byId[parentId];
    if (!parent || !acc._scope[parent.id]) return { success: false, message: 'Unit induk tidak valid atau di luar cakupan Anda.' };
    if (parent.eselon >= 4) return { success: false, message: 'Eselon IV adalah tingkat terendah.' };
    eselon = parent.eselon + 1;
  }
  if (kepala) {
    if (isHiddenAdmin_(kepala)) return { success: false, message: 'Akun Super Admin tidak dapat dijadikan kepala unit.' };
    const ku = org.userByName[kepala];
    if (!ku || !canSeeUser_(acc, ku)) return { success: false, message: 'Calon kepala unit tidak ditemukan dalam cakupan Anda.' };
  }

  const ts = nowIso();
  const unitId = existing ? existing.id : ('UNIT-E' + eselon + '-' + Date.now());
  const unitPatch = {}, userPatch = {};
  if (existing) unitPatch[unitId.toLowerCase()] = { nama_unit: nama, kepala_username: kepala, updated_at: ts };
  else appendRow_('Units', { id: unitId, nama_unit: nama, eselon, parent_id: parentId, kepala_username: kepala, updated_at: ts });
  if (kepala) {
    org.units.forEach(u => { if (u.id !== unitId && u.kepala_username === kepala) unitPatch[u.id.toLowerCase()] = { kepala_username: '', updated_at: ts }; });
    userPatch[kepala] = { unit_id: unitId, role: HEAD_ROLES[eselon], tim: nama, updated_at: ts };
  }
  if (existing && existing.kepala_username && existing.kepala_username !== kepala) userPatch[existing.kepala_username] = { role: 'Anggota', updated_at: ts };
  if (existing && existing.nama_unit !== nama) {
    org.users.forEach(u => { if (u.unit_id === unitId) userPatch[u.username] = Object.assign(userPatch[u.username] || {}, { tim: nama, updated_at: ts }); });
  }
  if (Object.keys(unitPatch).length) patchRows_('Units', 'id', unitPatch);
  if (Object.keys(userPatch).length) patchRows_('Users', 'username', userPatch);
  return { success: true, id: unitId };
}

function planUnitMove_(org, acc, id, parentId) {
  const fail = message => ({ success: false, message });
  if (!acc.can_manage_structure) return fail('Hanya Kapus/Eselon I dan SPV/Kabid yang dapat mengubah struktur.');
  const unit = org.byId[id], parent = org.byId[parentId];
  if (!unit || !acc._scope[id]) return fail('Unit tidak ditemukan dalam cakupan Anda.');
  if (!parent || !acc._scope[parentId]) return fail('Unit tujuan tidak valid atau di luar cakupan Anda.');
  if (id === acc.root_unit_id) return fail('Unit puncak cakupan Anda tidak dapat dipindahkan.');
  const sub = subtreeIds_(org, id);
  if (sub[parentId]) return fail('Unit tidak dapat dipindahkan ke dirinya sendiri atau ke sub-unitnya.');
  if (unit.parent_id === parentId) return fail('Unit sudah berada di bawah ' + parent.nama_unit + '.');
  const eselon = parent.eselon + 1;
  const shift = eselon - unit.eselon;
  const ids = Object.keys(sub);
  if (ids.some(x => org.byId[x].eselon + shift > 4)) return fail('Struktur akan melewati Eselon IV. Pindahkan sub-unitnya terlebih dahulu.');
  return { success: true, id, parent_id: parentId, eselon, changes: shift ? ids.map(x => ({ id: x, eselon: org.byId[x].eselon + shift })) : [] };
}

function moveUnit(token, unitId, newParentId) {
  const ctx = getSessionContext_(token);
  const plan = planUnitMove_(ctx.org, ctx.acc, String(unitId || '').trim(), String(newParentId || '').trim());
  if (!plan.success) return plan;
  const ts = nowIso();
  const unitPatch = {}, userPatch = {};
  plan.changes.forEach(ch => {
    unitPatch[ch.id.toLowerCase()] = { eselon: ch.eselon, updated_at: ts };
    const kepala = ctx.org.byId[ch.id].kepala_username;
    if (kepala) userPatch[kepala] = { role: HEAD_ROLES[ch.eselon], updated_at: ts };
  });
  unitPatch[plan.id.toLowerCase()] = { parent_id: plan.parent_id, eselon: plan.eselon, updated_at: ts };
  patchRows_('Units', 'id', unitPatch);
  if (Object.keys(userPatch).length) patchRows_('Users', 'username', userPatch);
  return { success: true, id: plan.id, eselon: plan.eselon };
}

function deleteUnit(token, unitId) {
  const ctx = getSessionContext_(token);
  const { acc, org } = ctx;
  const id = String(unitId || '').trim();
  const unit = org.byId[id];
  if (!acc.can_manage_structure || !unit || !acc._scope[id]) return { success: false, message: 'Unit tidak ditemukan dalam cakupan Anda.' };
  if (id === acc.root_unit_id && !acc.is_super) return { success: false, message: 'Unit Anda sendiri tidak dapat dihapus.' };
  if ((org.children[id] || []).length) return { success: false, message: 'Hapus atau pindahkan sub-unit terlebih dahulu.' };
  if (org.users.some(u => u.unit_id === id)) return { success: false, message: 'Masih ada pegawai di unit ini. Pindahkan dahulu.' };
  return deleteRowById_('Units', id);
}

function saveUnitsBulk(token, parentId, names) {
  const ctx = getSessionContext_(token);
  const { acc, org } = ctx;
  const parent = org.byId[String(parentId || '').trim()];
  if (!acc.can_manage_structure) return { success: false, message: 'Hanya Kapus/Eselon I dan SPV/Kabid yang dapat mengubah struktur.' };
  if (!parent || !acc._scope[parent.id]) return { success: false, message: 'Unit induk tidak valid atau di luar cakupan Anda.' };
  if (parent.eselon >= 4) return { success: false, message: 'Eselon IV adalah tingkat terendah.' };
  const list = (Array.isArray(names) ? names : []).map(cleanCellText_).filter(Boolean);
  if (!list.length) return { success: false, message: 'Isi minimal satu nama unit.' };
  if (list.length > 50) return { success: false, message: 'Maksimal 50 unit sekali tambah.' };

  const taken = {};
  org.children[parent.id].forEach(id => { taken[org.byId[id].nama_unit.toLowerCase()] = true; });
  const eselon = parent.eselon + 1, ts = nowIso(), stamp = Date.now();
  const rows = [], skipped = [];
  list.forEach((nama, i) => {
    const key = nama.toLowerCase();
    if (nama.length > 80) { skipped.push(nama.slice(0, 40) + '…: nama lebih dari 80 karakter'); return; }
    if (taken[key]) { skipped.push(nama + ': sudah ada di ' + parent.nama_unit); return; }
    taken[key] = true;
    rows.push({ id: 'UNIT-E' + eselon + '-' + stamp + '-' + i, nama_unit: nama, eselon, parent_id: parent.id, kepala_username: '', updated_at: ts });
  });
  if (!rows.length) return { success: false, message: 'Tidak ada unit yang ditambahkan. ' + skipped.join('; ') };
  appendRows_('Units', rows);
  return { success: true, count: rows.length, skipped };
}

function assignBlockReason_(org, acc, u) {
  const placed = u.unit_id && org.byId[u.unit_id];
  if (placed && !acc._scope[u.unit_id]) return 'berada di luar cakupan Anda';
  if (!placed && !acc.can_manage_structure) return 'belum ditempatkan, hubungi SPV/Kabid';
  if (isSuperAdmin_(u.username) && !acc.is_super) return 'Super Admin hanya dapat dipindahkan oleh Super Admin';
  if (u.username === acc.username && !acc.is_super) return 'penempatan Anda sendiri hanya dapat diubah oleh atasan';
  const headed = headedUnit_(org, u.username);
  if (headed) return 'masih menjadi kepala ' + headed.nama_unit + ', ganti kepalanya dulu';
  return '';
}

function assignUsers(token, usernames, unitId) {
  const ctx = getSessionContext_(token);
  const { acc, org } = ctx;
  const unit = org.byId[String(unitId || '').trim()];
  if (acc.mode === 'self') return { success: false, message: 'Anda tidak memiliki hak mengelola pegawai.' };
  if (!unit || !acc._scope[unit.id]) return { success: false, message: 'Unit tujuan berada di luar cakupan Anda.' };
  const ts = nowIso(), patch = {}, skipped = [];
  (Array.isArray(usernames) ? usernames : []).slice(0, 200).forEach(raw => {
    const uname = String(raw || '').trim().toLowerCase();
    const u = org.userByName[uname];
    if (!u || !canSeeUser_(acc, u) || isHiddenAdmin_(uname)) { skipped.push(uname + ': tidak ditemukan dalam cakupan Anda'); return; }
    const reason = assignBlockReason_(org, acc, u);
    if (reason) { skipped.push(u.nama_lengkap + ': ' + reason); return; }
    if (u.unit_id === unit.id) return;
    patch[uname] = { unit_id: unit.id, tim: unit.nama_unit, role: 'Anggota', updated_at: ts };
  });
  const count = Object.keys(patch).length;
  if (!count) return { success: false, message: skipped.length ? skipped.join('; ') : 'Pegawai sudah berada di unit ini.' };
  patchRows_('Users', 'username', patch);
  return { success: true, count, skipped };
}

function uniqueUsername_(nama, taken) {
  const words = String(nama).split(',')[0].normalize('NFD').toLowerCase().split(/\s+/)
    .filter(w => !/^(dr|drs|dra|ir|prof|h|hj)\.?$/.test(w))
    .map(w => w.replace(/[^a-z0-9]/g, '')).filter(Boolean);
  let base = words.shift() || '';
  while (base.length < 3 && words.length) base += words.shift();
  base = base.slice(0, 30);
  if (base.length < 3) return '';
  if (!taken[base]) return base;
  for (let i = 2; i < 1000; i++) if (!taken[base + i]) return base + i;
  return '';
}

/** rows: [{nama, username?}]. Tiap akun mendapat password acak yang hanya dikembalikan sekali. */
function saveUsersBulk(token, unitId, rows) {
  const ctx = getSessionContext_(token);
  const { acc, org } = ctx;
  const unit = org.byId[String(unitId || '').trim()];
  if (acc.mode === 'self') return { success: false, message: 'Anda tidak memiliki hak mengelola pegawai.' };
  if (!unit || !acc._scope[unit.id]) return { success: false, message: 'Unit tujuan berada di luar cakupan Anda.' };
  const list = (Array.isArray(rows) ? rows : []).filter(r => r && cleanCellText_(r.nama));
  if (!list.length) return { success: false, message: 'Isi minimal satu nama pegawai.' };
  if (list.length > 100) return { success: false, message: 'Maksimal 100 pegawai sekali tambah.' };

  const taken = {};
  org.users.forEach(u => { taken[u.username] = true; });
  superAdminList_().forEach(u => { taken[u] = true; });
  const ts = nowIso(), inserts = [], created = [], skipped = [];
  list.forEach(r => {
    const nama = cleanCellText_(r.nama).slice(0, 100);
    let uname = String(r.username || '').trim().toLowerCase();
    if (uname) {
      if (!/^[a-z0-9._-]{3,40}$/.test(uname)) { skipped.push(nama + ': username "' + uname + '" tidak valid'); return; }
      if (taken[uname]) { skipped.push(nama + ': username "' + uname + '" sudah dipakai'); return; }
    } else {
      uname = uniqueUsername_(nama, taken);
      if (!uname) { skipped.push(nama + ': username tidak bisa dibuat dari nama ini, isi manual'); return; }
    }
    taken[uname] = true;
    const pass = randomPassword();
    inserts.push({ username: uname, password: hashPassword(pass), nama_lengkap: nama, role: 'Anggota', tim: unit.nama_unit, status: 'Aktif', is_admin: false, jargon: '', foto_url: '', updated_at: ts, unit_id: unit.id });
    created.push({ nama, username: uname, password: pass });
  });
  if (!inserts.length) return { success: false, message: 'Tidak ada pegawai yang ditambahkan. ' + skipped.join('; ') };
  appendRows_('Users', inserts);
  return { success: true, created, skipped };
}

// ===========================================================================
// ENDPOINT: GALERI (image_url sudah diunggah oleh api.js)
// ===========================================================================
function saveGalleryPhoto(token, photoObj) {
  const ctx = getSessionContext_(token);
  const g = photoObj || {};
  let id = String(g.photo_id || g.id || ('GAL-' + Date.now() + '-' + randId())).trim();
  if (findRow_('Gallery', 'id', id)) id = 'GAL-' + Date.now() + '-' + randId();
  const imgUrl = /^https:\/\//.test(String(g.image_url || '')) ? String(g.image_url).trim() : '';
  appendRow_('Gallery', {
    id, judul: cleanCellText_(g.judul || 'Apresiasi Tim').slice(0, 200), kategori: String(g.kategori || 'Enterprise Blueprint').trim(),
    tanggal_momen: formatDateStr(g.tanggal_momen || nowIso()), deskripsi: String(g.cerita || g.deskripsi || '').trim().slice(0, 5000),
    image_url: imgUrl, likes_json: '[]', comments_json: '[]',
    uploaded_by: ctx.me.nama_lengkap || ctx.username, created_at: nowIso()
  });
  return { success: true, id, photo_id: id, image_url: imgUrl };
}

function likeGalleryPhoto(token, photoId) {
  const uname = requireSession_(token);
  const row = findRow_('Gallery', 'id', photoId);
  if (!row) return { success: false, message: 'Data tidak ditemukan.' };
  const likes = safeParseJson(row.likes_json, []);
  const idx = likes.indexOf(uname);
  if (idx === -1) likes.push(uname); else likes.splice(idx, 1);
  row.likes_json = JSON.stringify(likes);
  return { success: true };
}

/** Mengganti daftar jenis galeri dengan daftar dari klien (urutan dipertahankan). */
function saveGalleryCategories(token, list) {
  const uname = requireSession_(token);
  const names = [];
  (Array.isArray(list) ? list : []).forEach(n => {
    const c = cleanCellText_(n).slice(0, 60);
    if (c && !names.some(x => x.toLowerCase() === c.toLowerCase())) names.push(c);
  });
  if (!names.length) return { success: false, message: 'Daftar jenis galeri kosong.' };
  if (names.length > 50) return { success: false, message: 'Maksimal 50 jenis galeri.' };
  const old = sheet('GalleryCategories');
  const ts = nowIso();
  setSheet('GalleryCategories', names.map((n, i) => {
    const ex = old.find(r => String(r.nama_kategori).toLowerCase() === n.toLowerCase());
    return ex ? Object.assign({}, ex, { nama_kategori: n }) : { id: 'CAT-' + Date.now() + '-' + i, nama_kategori: n, updated_by: uname, updated_at: ts };
  }));
  return { success: true, categories: names };
}

module.exports = {
  AppError, configure, seedDefaults, resetPassword, requireSession_, takeActor_, activityScope_, loginAsUser_, takePushes_, takeFileDeletes_,
  API: {
    loginUser, logoutSession, fetchCoreUpdates, getDatabaseUrl,
    createNaskahDinasAndDisposisi, updateDisposisi, deleteDisposisi, addTaskProgress, removeTaskResult, updateTaskResultDate,
    updateUserProfile, saveUserAdmin,
    saveUnit, moveUnit, deleteUnit, saveUnitsBulk, saveUsersBulk, assignUsers,
    saveGalleryPhoto, likeGalleryPhoto, saveGalleryCategories
  }
};
