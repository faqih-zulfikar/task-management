-- Skema Task Management. Aman dijalankan berulang kali.
-- Setiap tabel meniru satu sheet di versi Google Sheets: kolom teks dengan nama yang sama.
-- seq menjaga urutan baris seperti urutan baris di sheet.
CREATE SCHEMA IF NOT EXISTS task_mgmt;
SET search_path TO task_mgmt;

CREATE TABLE IF NOT EXISTS users (seq bigserial, username text PRIMARY KEY, password text NOT NULL DEFAULT '', nama_lengkap text NOT NULL DEFAULT '', role text NOT NULL DEFAULT '', tim text NOT NULL DEFAULT '', status text NOT NULL DEFAULT '', is_admin text NOT NULL DEFAULT '', jargon text NOT NULL DEFAULT '', foto_url text NOT NULL DEFAULT '', updated_at text NOT NULL DEFAULT '', unit_id text NOT NULL DEFAULT '');
CREATE TABLE IF NOT EXISTS units (seq bigserial, id text PRIMARY KEY, nama_unit text NOT NULL DEFAULT '', eselon text NOT NULL DEFAULT '', parent_id text NOT NULL DEFAULT '', kepala_username text NOT NULL DEFAULT '', updated_at text NOT NULL DEFAULT '');
CREATE TABLE IF NOT EXISTS naskah_dinas (seq bigserial, id text PRIMARY KEY, jenis_naskah text NOT NULL DEFAULT '', nomor_nd text NOT NULL DEFAULT '', tanggal_nd text NOT NULL DEFAULT '', perihal text NOT NULL DEFAULT '', pengirim text NOT NULL DEFAULT '', tujuan text NOT NULL DEFAULT '', isi_ringkas text NOT NULL DEFAULT '', pdf_url text NOT NULL DEFAULT '', pdf_name text NOT NULL DEFAULT '', rapat_hari_tanggal text NOT NULL DEFAULT '', rapat_waktu text NOT NULL DEFAULT '', rapat_tempat text NOT NULL DEFAULT '', rapat_link text NOT NULL DEFAULT '', rapat_agenda text NOT NULL DEFAULT '', rapat_pimpinan text NOT NULL DEFAULT '', rapat_cp text NOT NULL DEFAULT '', created_by text NOT NULL DEFAULT '', created_at text NOT NULL DEFAULT '');
CREATE TABLE IF NOT EXISTS disposisi (seq bigserial, id text PRIMARY KEY, nd_id text NOT NULL DEFAULT '', kategori_task text NOT NULL DEFAULT '', jenis_naskah text NOT NULL DEFAULT '', kode_referensi text NOT NULL DEFAULT '', perihal text NOT NULL DEFAULT '', pengirim text NOT NULL DEFAULT '', tujuan text NOT NULL DEFAULT '', pemberi_tugas text NOT NULL DEFAULT '', tanggal_nd text NOT NULL DEFAULT '', target_selesai text NOT NULL DEFAULT '', prioritas text NOT NULL DEFAULT '', status text NOT NULL DEFAULT '', progress text NOT NULL DEFAULT '', pic_list_json text NOT NULL DEFAULT '', lead_pic text NOT NULL DEFAULT '', instruksi_json text NOT NULL DEFAULT '', tags_json text NOT NULL DEFAULT '', isi_naskah text NOT NULL DEFAULT '', catatan_disposisi text NOT NULL DEFAULT '', catatan text NOT NULL DEFAULT '', riwayat_json text NOT NULL DEFAULT '', rating_bintang text NOT NULL DEFAULT '', catatan_evaluasi text NOT NULL DEFAULT '', rapat_hari_tanggal text NOT NULL DEFAULT '', rapat_waktu text NOT NULL DEFAULT '', rapat_tempat text NOT NULL DEFAULT '', rapat_link text NOT NULL DEFAULT '', rapat_agenda text NOT NULL DEFAULT '', rapat_pimpinan text NOT NULL DEFAULT '', rapat_cp text NOT NULL DEFAULT '', pdf_url text NOT NULL DEFAULT '', pdf_name text NOT NULL DEFAULT '', created_by text NOT NULL DEFAULT '', created_at text NOT NULL DEFAULT '', updated_at text NOT NULL DEFAULT '', unit_id text NOT NULL DEFAULT '');
CREATE TABLE IF NOT EXISTS notifications (seq bigserial, id text PRIMARY KEY, recipient_username text NOT NULL DEFAULT '', actor_username text NOT NULL DEFAULT '', actor_name text NOT NULL DEFAULT '', disposisi_id text NOT NULL DEFAULT '', title text NOT NULL DEFAULT '', message text NOT NULL DEFAULT '', is_read text NOT NULL DEFAULT '', created_at text NOT NULL DEFAULT '');
CREATE TABLE IF NOT EXISTS wall_groups (seq bigserial, id text PRIMARY KEY, nama_grup text NOT NULL DEFAULT '', deskripsi text NOT NULL DEFAULT '', visibilitas text NOT NULL DEFAULT '', target_tim text NOT NULL DEFAULT '', anggota_json text NOT NULL DEFAULT '', created_by text NOT NULL DEFAULT '', created_at text NOT NULL DEFAULT '');
CREATE TABLE IF NOT EXISTS wall_posts (seq bigserial, id text PRIMARY KEY, group_id text NOT NULL DEFAULT '', author_username text NOT NULL DEFAULT '', author_name text NOT NULL DEFAULT '', author_role text NOT NULL DEFAULT '', konten text NOT NULL DEFAULT '', tag text NOT NULL DEFAULT '', lampiran_url text NOT NULL DEFAULT '', lampiran_name text NOT NULL DEFAULT '', lampiran_type text NOT NULL DEFAULT '', likes_json text NOT NULL DEFAULT '', comments_json text NOT NULL DEFAULT '', created_at text NOT NULL DEFAULT '');
CREATE TABLE IF NOT EXISTS gallery (seq bigserial, id text PRIMARY KEY, judul text NOT NULL DEFAULT '', kategori text NOT NULL DEFAULT '', tanggal_momen text NOT NULL DEFAULT '', deskripsi text NOT NULL DEFAULT '', image_url text NOT NULL DEFAULT '', likes_json text NOT NULL DEFAULT '', comments_json text NOT NULL DEFAULT '', uploaded_by text NOT NULL DEFAULT '', created_at text NOT NULL DEFAULT '');
CREATE TABLE IF NOT EXISTS gallery_categories (seq bigserial, id text PRIMARY KEY, nama_kategori text NOT NULL DEFAULT '', updated_by text NOT NULL DEFAULT '', updated_at text NOT NULL DEFAULT '');
CREATE TABLE IF NOT EXISTS sessions (seq bigserial, token_hash text PRIMARY KEY, username text NOT NULL DEFAULT '', expires_at text NOT NULL DEFAULT '', created_at text NOT NULL DEFAULT '');

-- Kolom tambahan (versi 2): proyek & sub-tugas, tugas rahasia, tanggal mulai, hasil kerja, log progres.
ALTER TABLE disposisi ADD COLUMN IF NOT EXISTS tanggal_mulai text NOT NULL DEFAULT '';
ALTER TABLE disposisi ADD COLUMN IF NOT EXISTS is_rahasia text NOT NULL DEFAULT '';
ALTER TABLE disposisi ADD COLUMN IF NOT EXISTS is_proyek text NOT NULL DEFAULT '';
ALTER TABLE disposisi ADD COLUMN IF NOT EXISTS parent_id text NOT NULL DEFAULT '';
ALTER TABLE disposisi ADD COLUMN IF NOT EXISTS hasil_json text NOT NULL DEFAULT '';
ALTER TABLE disposisi ADD COLUMN IF NOT EXISTS progres_json text NOT NULL DEFAULT '';
ALTER TABLE notifications ADD COLUMN IF NOT EXISTS kategori text NOT NULL DEFAULT '';

-- Log keaktifan user (versi 3): login berhasil/gagal, pembukaan halaman, perubahan data.
-- Sengaja tidak dimuat oleh store.tx (bisa besar); ditulis dan dibaca langsung oleh src/api.js.
CREATE TABLE IF NOT EXISTS activity_log (id bigserial PRIMARY KEY, ts timestamptz NOT NULL DEFAULT now(), username text NOT NULL DEFAULT '', jenis text NOT NULL DEFAULT '', detail text NOT NULL DEFAULT '');
CREATE INDEX IF NOT EXISTS activity_log_ts ON activity_log (ts);
CREATE INDEX IF NOT EXISTS activity_log_user_ts ON activity_log (username, ts);

-- Akun Google yang terhubung (login dengan Google). Satu akun Google untuk satu user, dan sebaliknya.
-- Dibaca langsung oleh src/api.js (di luar store.tx); Edge Function juga membuatnya sendiri bila belum ada.
CREATE TABLE IF NOT EXISTS google_links (sub text PRIMARY KEY, username text NOT NULL UNIQUE, email text NOT NULL DEFAULT '', linked_at timestamptz NOT NULL DEFAULT now());

-- Langganan notifikasi Web Push per perangkat. Dibaca langsung oleh src/api.js; Edge Function juga membuatnya sendiri.
CREATE TABLE IF NOT EXISTS push_subs (endpoint text PRIMARY KEY, username text NOT NULL, p256dh text NOT NULL, auth text NOT NULL, user_agent text NOT NULL DEFAULT '', created_at timestamptz NOT NULL DEFAULT now());
CREATE INDEX IF NOT EXISTS push_subs_user ON push_subs (username);

-- Tidak dibuka lewat REST API Supabase: hanya Edge Function (koneksi database langsung) yang membaca tabel ini.
REVOKE ALL ON SCHEMA task_mgmt FROM anon, authenticated;
REVOKE ALL ON ALL TABLES IN SCHEMA task_mgmt FROM anon, authenticated;
REVOKE ALL ON ALL SEQUENCES IN SCHEMA task_mgmt FROM anon, authenticated;
ALTER DEFAULT PRIVILEGES IN SCHEMA task_mgmt REVOKE ALL ON TABLES FROM anon, authenticated;
ALTER DEFAULT PRIVILEGES IN SCHEMA task_mgmt REVOKE ALL ON SEQUENCES FROM anon, authenticated;
