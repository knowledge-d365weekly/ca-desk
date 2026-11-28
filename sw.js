// Keeps the app working offline and shows reminder notifications.
const VERSION = 'cadesk-v1.0.0';
const SHELL = [
  './', 'index.html', 'app.css', 'manifest.webmanifest', 'icons/icon.svg', 'icons/icon-192.png',
  'vendor/pdfjs/pdf.min.js', 'vendor/pdfjs/pdf.worker.min.js', 'vendor/qrcode.js',
  'fonts/inter-latin-400-normal.woff2', 'fonts/inter-latin-500-normal.woff2', 'fonts/inter-latin-600-normal.woff2',
  'fonts/outfit-latin-600-normal.woff2', 'fonts/outfit-latin-700-normal.woff2',
  'js/app.js', 'js/config.js', 'js/util.js', 'js/gh.js', 'js/store.js', 'js/pdf.js', 'js/icons.js', 'js/plan.js',
  'js/views/connect.js', 'js/views/setup.js', 'js/views/today.js', 'js/views/syllabus.js', 'js/views/library.js',
  'js/views/reader.js', 'js/views/practice.js', 'js/views/planview.js', 'js/views/notes.js', 'js/views/revision.js',
  'js/views/settings.js', 'js/views/mentor.js', 'js/views/feedback.js', 'js/views/flow.js', 'js/views/review.js',
];
self.addEventListener('install', e => {
  e.waitUntil(caches.open(VERSION).then(c => c.addAll(SHELL)).then(() => self.skipWaiting()));
});
self.addEventListener('activate', e => {
  e.waitUntil(caches.keys().then(ks => Promise.all(ks.filter(k => k !== VERSION).map(k => caches.delete(k)))).then(() => self.clients.claim()));
});
self.addEventListener('fetch', e => {
  const u = new URL(e.request.url);
  if (e.request.method !== 'GET' || u.origin !== location.origin) return;   // GitHub API calls are never cached here
  // network first for the app files so updates arrive; cache when offline
  e.respondWith(fetch(e.request).then(r => {
    if (r.ok) { const c = r.clone(); caches.open(VERSION).then(x => x.put(e.request, c)); }
    return r;
  }).catch(() => caches.match(e.request, { ignoreSearch: true }).then(r => r || caches.match('index.html'))));
});
self.addEventListener('push', e => {
  let d = {};
  try { d = e.data.json(); } catch { d = { title: 'CA Desk', body: e.data?.text() || '' }; }
  e.waitUntil(self.registration.showNotification(d.title || 'CA Desk', {
    body: d.body || '', icon: 'icons/icon-192.png', badge: 'icons/icon-192.png', tag: d.tag || 'cadesk', data: { url: d.url || './#today' },
  }));
});
self.addEventListener('notificationclick', e => {
  e.notification.close();
  e.waitUntil(self.clients.matchAll({ type: 'window' }).then(ws => {
    const w = ws.find(x => x.url.includes(self.registration.scope));
    if (w) { w.focus(); w.navigate(e.notification.data.url); } else self.clients.openWindow(e.notification.data.url);
  }));
});
