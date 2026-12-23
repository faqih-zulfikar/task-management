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
- **Administrasi**: menu berisi **User Management** (struktur organisasi, pegawai, hak akses) dan **Keaktifan User**. Keaktifan User hanya untuk Super Admin, Kapus/Eselon I, SPV/Kabid, dan Admin Bidang, dan hanya menampilkan user dalam cakupan mereka. Isinya: user aktif, total login, perubahan data, login gagal, grafik login dan perubahan data per hari, heatmap jam aktif, status keaktifan (aktif ≤7 hari, kurang aktif 8–30 hari, tidak aktif >30 hari, belum pernah), halaman paling sering dibuka, perubahan per modul, tabel per user, dan ekspor CSV. Datanya dari tabel `activity_log`, yang diisi server saat login (berhasil atau gagal), saat halaman dibuka, dan saat data disimpan. Tabel ini tidak dimuat bersama tabel lain, jadi tidak memperlambat aplikasi; log lebih dari 400 hari dipangkas otomatis. Aktivitas sebelum fitur ini dipasang tidak tercatat.
- **Kaleidoskop**: laporan per tahun, semester, triwulan, atau bulan, berisi angka kunci, linimasa kegiatan, produk dan prototipe, galeri momen, serta apresiasi. Bisa dicetak atau disimpan sebagai PDF dari browser.

## Notifikasi di HP dan laptop (Web Push)

Notifikasi yang masuk ke lonceng (tugas baru, progres, perubahan status, dan lainnya) juga bisa muncul di layar perangkat walau aplikasi tertutup. Tiap user mengaktifkannya per perangkat di **Edit Profil → Notifikasi di Perangkat Ini**, lengkap dengan tombol **Kirim Uji**. Menekan notifikasi membuka tugas terkait. Tugas rahasia tetap hanya bertuliskan "Tugas rahasia".

| Perangkat | Syarat |
|---|---|
| Android | Chrome, Edge, Firefox, atau Samsung Internet |
| iPhone/iPad | iOS 16.4 ke atas, aplikasi **dipasang ke Layar Utama** lalu dibuka dari ikonnya |
| Laptop | Chrome, Edge, Firefox, atau Safari |

Hanya versi GitHub Pages yang bisa, karena Web Push butuh service worker di alamat situs. Di versi Blogspot, bagian ini berisi tautan ke versi GitHub.

Cara kerjanya: browser mendaftarkan langganan ke tabel `push_subs` (dibuat sendiri oleh Edge Function). Setiap kali server membuat notifikasi lonceng, Edge Function mengirim Web Push terenkripsi (RFC 8291, kunci VAPID) ke perangkat penerima, kecuali perangkat pembuatnya. Langganan yang sudah tidak berlaku dihapus otomatis. Saat logout, perangkat itu dilepas dari akun; saat login lagi, langganan yang sudah diizinkan dipasang ke akun yang login. Pengirimannya ada di `src/webpush.js`, tanpa Firebase dan tanpa pustaka tambahan.

Kunci VAPID dibuat sekali dengan `npm run vapid` (menambah `VAPID_PUBLIC_KEY` dan `VAPID_PRIVATE_KEY` ke `.env`), lalu `npm run deploy`. Jangan mengganti kunci tanpa alasan: semua perangkat harus mengaktifkan notifikasi lagi.

## Login dengan Google

Selain username dan kata sandi, user bisa masuk dengan akun Google (Gmail). Akun Google tidak membuat user baru: user masuk dulu dengan username dan kata sandi, lalu menekan **Hubungkan** di **Edit Profil → Login dengan Google**. Setelah itu tombol Google di halaman login bisa dipakai. Satu akun Google hanya untuk satu user. Akun bisa diputus dari tempat yang sama.

Server memeriksa ID token Google (tanda tangan dengan kunci publik Google, penerbit, Client ID, masa berlaku, dan email terverifikasi) sebelum membuat sesi. Hubungan akun disimpan di tabel `google_links`, yang dibuat sendiri oleh Edge Function bila belum ada. Login lewat Google tercatat di Keaktifan User.

Cara mengaktifkan (sekali):

1. Di [Google Cloud Console](https://console.cloud.google.com/apis/credentials), buat **OAuth client ID** bertipe **Web application**. Isi **Authorized JavaScript origins** dengan `https://faqih-zulfikar.github.io`, `https://task-kita.blogspot.com`, dan `http://localhost:8080`. Redirect URI tidak perlu.
2. Isi `GOOGLE_CLIENT_ID` di `.env` dengan Client ID tersebut (bukan Client secret), lalu jalankan `npm run deploy`.

Selama `GOOGLE_CLIENT_ID` kosong, tombol Google tidak tampil.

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
| `npm run build:blogger` | Membuat `dist/app.html` dan `dist/tema-blogger.xml` untuk versi Blogspot, tanpa mengunggah |
| `npm run vapid` | Membuat kunci VAPID untuk notifikasi Web Push (sekali) |
| `npm run siapkan` | Build versi Blogspot, lalu mengunggah halaman, foto latar login, dan ikon ke bucket `task-web` |

## Versi Blogspot

Alamat: https://task-kita.blogspot.com/. Database, akun, dan Edge Function `task-api` sama dengan versi GitHub Pages, jadi data yang diubah di satu versi langsung terlihat di versi lain.

| Bagian | Tempat |
|---|---|
| Tema pemuat | Blogger (`dist/tema-blogger.xml`, sumber `blogger/tema-blogger.xml`) |
| Halaman aplikasi, manifest PWA, foto latar, ikon | Supabase Storage, bucket publik `task-web` (dibuat dari `web/` oleh `scripts/blogger.js`) |

Sumber halamannya tetap `web/index.html`. Saat build, `scripts/blogger.js` mengubahnya khusus untuk Blogspot:

- Tema warna Portal Menu: **Default** (biru tua dan emas), **Gelap**, **Bumi**, **ICS** (sidebar biru melayang dan garis emas) dan **Barbie** (pink). Fontnya Plus Jakarta Sans. Pilihan tema ada di **Edit Profil** (klik kartu profil di sidebar, atau **Lainnya → Edit Profil Saya** di HP) dan di bawah form login. Pilihan lama `pink`, `dark`, dan `rainbow` otomatis dipindah ke Barbie, Gelap, dan Default.
- Latar halaman login memakai `blogger/login-bg.jpg`. Untuk mengganti foto, timpa file itu lalu jalankan `npm run siapkan`. Nama file di bucket memuat sidik isinya, jadi browser langsung memakai foto baru.
- Bisa dipasang sebagai aplikasi (PWA), dengan tombol **Pasang Aplikasi** yang sama seperti versi GitHub. Manifest dibuat dari `web/manifest.webmanifest` dengan alamat mutlak (`start_url` dan `scope` di blog, ikon di bucket), lalu disimpan di bucket karena Blogger tidak bisa menyajikan file sendiri. Blogger juga tidak bisa menyajikan service worker, jadi versi ini tidak punya tampilan offline: tanpa sinyal, aplikasi menampilkan halaman gagal muat. Chrome dan Edge tidak lagi mewajibkan service worker untuk memasang aplikasi. Alamat blog bisa diganti lewat `BLOG_URL` di `.env`.

Pemasangan pertama:

1. Pastikan `ALLOWED_ORIGINS` di `.env` memuat `https://task-kita.blogspot.com`, lalu jalankan `npm run deploy`.
2. Jalankan `npm run siapkan`.
3. Buat blog `task-kita` di Blogger. Buka **Tema → panah di samping Sesuaikan → Edit HTML**, ganti seluruh isinya dengan `dist/tema-blogger.xml`, lalu simpan. Bila ada pilihan tema seluler, pilih **Desktop**.

Setiap kali `web/index.html` berubah, jalankan `npm run siapkan` (untuk Blogspot) dan `npm run build` lalu push `docs/` (untuk GitHub Pages). Tema Blogger perlu ditempel ulang hanya bila `SUPABASE_URL` berubah. Bila build Blogspot gagal dengan pesan "ditemukan 0 kali", bagian `web/index.html` yang diubah oleh `scripts/blogger.js` sudah berganti bentuk: sesuaikan teks pencariannya di skrip itu.

## Mengubah aplikasi

- **Tampilan** ada di `web/index.html`. Setelah diubah, jalankan `npm run build`, lalu commit dan push `docs/`. Untuk versi Blogspot, jalankan juga `npm run siapkan`.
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
- Lampiran disimpan di Supabase Storage (bucket privat dengan tautan bertanda tangan, maks 8 MB, PDF, gambar, dan Office), menggantikan Google Drive.

## Keamanan

- Tabel ada di schema `task_mgmt` dan akses peran `anon`/`authenticated` dicabut, jadi tidak terbuka lewat REST API Supabase. Hanya Edge Function yang membacanya.
- Edge Function hanya menerima permintaan dari alamat di `ALLOWED_ORIGINS`.
- Kata sandi disimpan dengan scrypt. Token sesi disimpan di database dalam bentuk hash, berlaku 6 jam, dan diperpanjang selama ada aktivitas. Di browser, token hanya ada di sessionStorage tab itu.
- Setelah 10 kali gagal login dalam 15 menit, username itu dikunci sementara selama 15 menit. Percobaan saat terkunci tidak memperpanjang kunci.
- Mengganti kata sandi menutup sesi di perangkat lain. Admin yang mengganti kata sandi atau menonaktifkan akun menutup semua sesi akun itu.
- Notifikasi hanya dibuat server. Klien tidak bisa mengirim notifikasi sendiri.
- `.env` dan `private/` berisi rahasia dan tidak boleh di-commit (sudah ada di `.gitignore`).
- Bucket `task-files` (lampiran, PDF naskah, foto profil, galeri) privat. Database menyimpan alamat penanda file, dan setiap jawaban Edge Function menggantinya dengan tautan bertanda tangan yang berlaku 12 jam, hanya untuk data yang memang boleh dilihat user tersebut. Lampiran yang dihapus di aplikasi, atau milik tugas yang dihapus, juga dihapus dari Storage. Bucket dijadikan privat oleh `npm run deploy` (`scripts/bucket.js`).
- Halaman memakai Content-Security-Policy: skrip hanya dari situs sendiri, Tailwind, cdnjs, dan Google Sign-In; koneksi hanya ke Supabase dan Google. pdf.js dan SheetJS dikunci dengan SRI, Tailwind dikunci ke versi 3.4.17, dan pdf.js dijalankan dengan `isEvalSupported: false` (CVE-2024-4367). Bila menambah layanan luar, daftarkan di tag CSP di `web/index.html`.
- Proyek Supabase gratis dijeda bila tidak dipakai 7 hari. Aktifkan lagi dari dasbor Supabase bila aplikasi tidak bisa login.
