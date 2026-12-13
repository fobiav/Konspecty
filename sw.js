// Сервис-воркер: оболочка приложения работает без интернета
const VER = 'kf-v10';
const SHELL = ['./', './index.html', './manifest.webmanifest', './css/app.css', './icons/icon-192.png', './icons/icon-512.png', ...['stain1','stain2','stain3','stain4','stain5','stain6','paper'].map((n) => `./img/${n}.webp`),
  ...['main', 'util', 'db', 'icons', 'themes', 'fonts', 'paper', 'covers', 'model', 'richtext', 'decor', 'objects', 'ink', 'pageview', 'editor', 'editor-input', 'editor-select', 'editor-text', 'editor-ui', 'editor-extra', 'ui', 'dialogs', 'shelf', 'print', 'backup', 'fontmaker', 'ttf', 'bgfx', 'flow', 'planner', 'planner-ui', 'sched-ui', 'crop', 'webwin'].map((n) => `./js/${n}.js`)];
const EXT = /^(fonts\.googleapis\.com|fonts\.gstatic\.com|cdnjs\.cloudflare\.com)$/;
self.addEventListener('install', (e) => { e.waitUntil(caches.open(VER).then((c) => c.addAll(SHELL)).then(() => self.skipWaiting())); });
self.addEventListener('activate', (e) => { e.waitUntil(caches.keys().then((ks) => Promise.all(ks.filter((k) => k !== VER && k !== 'kf-ext').map((k) => caches.delete(k)))).then(() => self.clients.claim())); });
self.addEventListener('fetch', (e) => {
  const u = new URL(e.request.url);
  if (e.request.method !== 'GET') return;
  if (EXT.test(u.hostname)) {
    e.respondWith(caches.open('kf-ext').then(async (c) => { const hit = await c.match(e.request); const net = fetch(e.request).then((r) => { if (r.ok || r.type === 'opaque') c.put(e.request, r.clone()); return r; }).catch(() => hit); return hit || net; }));
    return;
  }
  if (u.origin === location.origin) {
    e.respondWith(fetch(e.request).then((r) => { const cp = r.clone(); caches.open(VER).then((c) => c.put(e.request, cp)); return r; }).catch(() => caches.match(e.request).then((m) => m || caches.match('./index.html'))));
  }
});
