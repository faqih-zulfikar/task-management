/* Service worker Task Management. Versi: 20261223063636 (diganti otomatis oleh scripts/build.js). */
const CACHE = 'tm-20261223063636';
const SHELL = ['./', './index.html', './manifest.webmanifest', './icons/icon-192.png', './icons/icon-512.png', './icons/apple-touch-icon.png', './icons/favicon-32.png'];
// Pustaka dari CDN yang dibutuhkan halaman: disimpan agar aplikasi tetap terbuka cepat/offline.
const CDN = /^https:\/\/(cdn\.tailwindcss\.com|cdnjs\.cloudflare\.com|fonts\.googleapis\.com|fonts\.gstatic\.com)\//;

self.addEventListener('install', e => {
  e.waitUntil(caches.open(CACHE).then(c => c.addAll(SHELL)).then(() => self.skipWaiting()));
});

self.addEventListener('activate', e => {
  e.waitUntil(caches.keys()
    .then(keys => Promise.all(keys.filter(k => k.startsWith('tm-') && k !== CACHE).map(k => caches.delete(k))))
    .then(() => self.clients.claim()));
});

self.addEventListener('fetch', e => {
  const req = e.request;
  if (req.method !== 'GET') return;
  const url = new URL(req.url);

  // Halaman & aset aplikasi: ambil versi terbaru dari jaringan, pakai simpanan bila offline.
  if (url.origin === self.location.origin) {
    e.respondWith(fetch(req).then(res => {
      if (res.ok) { const copy = res.clone(); caches.open(CACHE).then(c => c.put(req, copy)); }
      return res;
    }).catch(() => caches.match(req).then(r => r || (req.mode === 'navigate' ? caches.match('./index.html') : Response.error()))));
    return;
  }

  // Pustaka CDN: pakai simpanan dulu, perbarui di belakang layar.
  if (CDN.test(req.url)) {
    e.respondWith(caches.open(CACHE).then(c => c.match(req).then(hit => {
      const net = fetch(req).then(res => { if (res.ok || res.type === 'opaque') c.put(req, res.clone()); return res; }).catch(() => hit);
      return hit || net;
    })));
  }
  // Selain itu (API Supabase, file Storage) tidak disentuh: data selalu langsung dari server.
});

// ---------------------------------------------------------------------------
// Notifikasi Web Push: isi dikirim server (src/webpush.js) sudah terenkripsi.
// ---------------------------------------------------------------------------
self.addEventListener('push', e => {
  let d = {};
  try { d = e.data ? e.data.json() : {}; } catch (err) { d = { body: e.data ? e.data.text() : '' }; }
  const title = d.title || 'Task Management';
  e.waitUntil(Promise.all([
    self.registration.showNotification(title, {
      body: d.body || '', tag: d.tag || undefined, renotify: !!d.tag,
      icon: './icons/icon-192.png', data: { task: d.task || '' }, lang: 'id'
    }),
    // Halaman yang sedang terbuka langsung memperbarui lonceng notifikasi.
    self.clients.matchAll({ type: 'window', includeUncontrolled: true }).then(list => list.forEach(c => c.postMessage({ type: 'push-sync' })))
  ]));
});

self.addEventListener('notificationclick', e => {
  e.notification.close();
  const task = (e.notification.data && e.notification.data.task) || '';
  const url = new URL(task ? './?view=disposisi&task=' + encodeURIComponent(task) : './', self.registration.scope).href;
  e.waitUntil(self.clients.matchAll({ type: 'window', includeUncontrolled: true }).then(list => {
    const open = list.find(c => c.url.startsWith(self.registration.scope));
    if (open) {
      open.postMessage({ type: 'open-task', task });
      return open.focus();
    }
    return self.clients.openWindow(url);
  }));
});
