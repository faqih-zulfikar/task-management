# Task Management: From Idea to Impact

Aplikasi disposisi naskah dinas, penugasan tim, Hall of Fame, dan galeri. Bisa dipakai banyak tim dalam satu hirarki Eselon I–IV. Ini versi pindahan dari Google Apps Script + Google Sheets.

| Bagian | Tempat |
|---|---|
| Halaman (tampilan) | GitHub Pages, dari folder `docs/` |
| Logika (login, hak akses hirarki, tugas, struktur) | Supabase Edge Function `task-api` |
| Data | PostgreSQL Supabase, schema `task_mgmt` |
| Lampiran PDF dan foto | Supabase Storage, bucket `task-files` |

Halaman memanggil `https://<project-ref>.supabase.co/functions/v1/task-api/<fungsi>`. Nama fungsi dan bentuk jawabannya sama dengan versi Apps Script, jadi tampilan tidak perlu diubah.

## Fitur utama

- **My Task**: tugas yang ditugaskan ke Anda, tugas yang Anda berikan, dan task pribadi. Tampil per hari atau minggu dan dikelompokkan menjadi terlambat, jatuh tempo, dan menunggu reviu.
- **Disposisi & Tugas**: Kanban, Daftar, Kalender, dan Gantt chart. Bisa disaring per tim (Eselon IV), jenis, ditugaskan ke saya atau saya berikan, proyek, dan rahasia.
- **Proyek**: tugas yang kompleks bisa ditandai sebagai proyek lalu dipecah menjadi sub-tugas (satu tingkat). Progres proyek adalah rata-rata sub-tugasnya.
- **Progres & hasil**: PIC melaporkan catatan progres dan melampirkan file atau gambar hasil (PDF, gambar, Word, Excel, PowerPoint, maks 8 MB).
- **Prioritas High**: PIC menerima popup saat membuka aplikasi.
- **Analisis beban kerja**: per pegawai, per tim (Eselon IV), per area (Eselon III), dan per Eselon II.
- **Kaleidoskop**: laporan per tahun, semester, triwulan, atau bulan, berisi angka kunci, linimasa kegiatan, produk dan prototipe, galeri momen, serta apresiasi. Bisa dicetak atau disimpan sebagai PDF dari browser.

## Aplikasi (PWA)

Halaman ini bisa dipasang sebagai aplikasi di HP maupun laptop.

- **Android / Chrome / Edge**: tekan tombol **Pasang Aplikasi** di menu samping (di HP: menu **Lainnya**), atau menu browser ⋮ lalu **Pasang aplikasi**.
- **iPhone / iPad**: buka di Safari, tekan **Bagikan**, lalu **Tambahkan ke Layar Utama**.

Setelah terpasang, aplikasi terbuka di jendela sendiri dan tampilannya tetap terbuka walau sinyal hilang. Data tugas tetap perlu koneksi, karena selalu diambil langsung dari server. Tekan lama ikon aplikasi untuk pintasan ke My Task atau Disposisi.

File PWA ada di `web/manifest.webmanifest`, `web/sw.js`, dan `web/icons/`. Setiap `npm run build` membuat versi cache baru, sehingga pengguna otomatis mendapat tampilan terbaru.

## Hak akses tugas

| Peran | Melihat | Mengubah |
|---|---|---|
| Pemberi tugas (pembuat) dan atasan yang membawahi tugas | Ya | Semua: status termasuk Close, prioritas, tanggal, PIC, catatan disposisi, penilaian bintang, hapus |
| PIC / Lead | Ya | Status sampai Done, progres, laporan progres dan lampiran hasil, sub-tugas untuk proyeknya |
| Anggota lain di Eselon III yang sama | Ya | Tidak (hanya melihat) |
| Tugas **rahasia** | Hanya pemberi tugas dan PIC, termasuk atasan dan Super Admin tidak dapat membuka | Sesuai peran di atas |

Tugas rahasia tetap dihitung dalam analisis beban kerja sebagai "Tugas rahasia" tanpa judul dan isi, dan tidak dimuat di Kaleidoskop. Riwayat perubahan ditulis oleh server, sehingga tidak bisa dipalsukan dari browser.

## Pemasangan pertama

Perlu Node.js 22 atau lebih baru.

1. Pasang dependensi: `npm install`
2. Salin `.env.example` menjadi `.env`, lalu isi. Isi `ALLOWED_ORIGINS` dengan alamat GitHub Pages, misalnya `https://<username>.github.io`.
3. Buat tabel, bucket, dan akun bawaan: `npm run setup`. Kata sandi awal tiap akun ditulis ke `private/kata-sandi-awal.txt`. Folder itu tidak ikut di-commit. Bagikan kata sandinya lewat saluran pribadi, lalu hapus file tersebut.
4. Unggah Edge Function: `npx supabase login` (cukup sekali), lalu `npm run deploy`.
5. Commit dan push ke GitHub. Di repo, buka **Settings > Pages**, pilih **Deploy from a branch**, branch `main`, folder `/docs`.

## Perintah

| Perintah | Kegunaan |
|---|---|
| `npm run setup` | Membuat atau melengkapi schema, tabel, bucket, dan data bawaan. Aman diulang |
| `npm run build` | Membuat `supabase/functions/task-api/app.js` dan `docs/index.html` |
| `npm run deploy` | Build, mengisi secret, lalu mengunggah Edge Function |
| `npm run serve` | Menyajikan `docs/` di `http://localhost:8080` untuk uji lokal |
| `npm run reset-password -- <username> [kataSandi]` | Mengatur ulang kata sandi satu akun. Tanpa kata sandi, dibuatkan yang acak |

## Mengubah aplikasi

- **Tampilan** ada di `web/index.html`. Setelah diubah, jalankan `npm run build`, lalu commit dan push `docs/`.
- **Logika** ada di `src/app.js`. Setelah diubah, jalankan `npm run deploy`. Halaman tidak perlu di-push ulang.
- Jangan mengedit `docs/index.html` dan `supabase/functions/task-api/app.js` secara langsung. Keduanya dibuat ulang oleh build.

## Susunan

| File | Isi |
|---|---|
| `web/index.html` | Halaman aplikasi, ditambah bridge `google.script.run` → Edge Function |
| `src/app.js` | Logika dari `Code.gs` + `Org.gs`: login, hirarki Eselon I–IV, tugas, notifikasi, struktur, galeri |
| `src/api.js` | Pintu masuk: pemeriksaan sesi, unggah file ke Storage, transaksi |
| `src/store.js` | Transaksi PostgreSQL. Setiap tabel meniru satu sheet lama |
| `src/schema.sql` | Definisi tabel |
| `supabase/functions/task-api/index.ts` | Edge Function: CORS, batas ukuran, pemanggilan `src/api.js` |

## Perbedaan dari versi Apps Script

- Semua fungsi wajib login. Di versi lama, like galeri, unggah foto galeri, kategori galeri, dan notifikasi bisa dipanggil tanpa sesi.
- Kata sandi disimpan dengan scrypt bersalt. Hash SHA-256 lama tetap diterima dan otomatis diganti saat login berikutnya. Kata sandi teks biasa tidak lagi diterima.
- Akun bawaan mendapat kata sandi acak, bukan kata sandi bersama, karena halaman dan repo bersifat publik.
- Pesan login gagal sama untuk username tidak dikenal dan kata sandi salah.
- Pengguna baru yang dibuat tanpa kata sandi mendapat kata sandi acak. Sebelumnya kata sandinya "pusakti".
- Tombol **Database** membuka Table Editor Supabase (khusus Kapus, SPV/Kabid, dan Admin Bidang), menggantikan tautan Spreadsheet.
- Lampiran disimpan di Supabase Storage (publik lewat tautan, maks 8 MB, hanya PDF dan gambar), menggantikan Google Drive.

## Keamanan

- Tabel ada di schema `task_mgmt` dan akses peran `anon`/`authenticated` dicabut, jadi tidak terbuka lewat REST API Supabase. Hanya Edge Function yang membacanya.
- Edge Function hanya menerima permintaan dari alamat di `ALLOWED_ORIGINS`.
- Token sesi disimpan di database dalam bentuk hash, berlaku 6 jam, dan diperpanjang selama ada aktivitas.
- `.env` dan `private/` berisi rahasia dan tidak boleh di-commit (sudah ada di `.gitignore`).
- File di bucket `task-files` bisa dibuka siapa pun yang tahu tautannya, sama seperti berbagi "siapa saja yang memiliki link" di Google Drive. Nama filenya acak, jadi tidak bisa ditebak.
- Proyek Supabase gratis dijeda bila tidak dipakai 7 hari. Aktifkan lagi dari dasbor Supabase bila aplikasi tidak bisa login.
