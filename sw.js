/* Damit die App auch ohne Netz startet. Neue Fassungen kommen beim nächsten Öffnen mit Netz von selbst. */
const APP = 'kz-app-1', FREMD = 'kz-fremd-1', BLEIBT = [APP, FREMD, 'kz-bilder'];
const DATEIEN = ['./', 'kz.js', 'rezept.js', 'config.js', 'manifest.webmanifest', 'icon-192.png', 'icon-512.png'];
self.addEventListener('install', e => e.waitUntil(caches.open(APP).then(c => c.addAll(DATEIEN.map(u => new Request(u, { cache: 'no-cache' })))).then(() => self.skipWaiting())));
self.addEventListener('activate', e => e.waitUntil(caches.keys().then(k => Promise.all(k.filter(n => n.startsWith('kz-') && !BLEIBT.includes(n)).map(n => caches.delete(n)))).then(() => self.clients.claim())));
self.addEventListener('fetch', e => {
  const r = e.request, u = new URL(r.url);
  if (r.method !== 'GET') return;
  if (u.origin === location.origin) {
    const k = r.mode === 'navigate' ? './' : r;
    e.respondWith((async () => {
      const c = await caches.open(APP), alt = await c.match(k, { ignoreSearch: true });
      const neu = fetch(r.mode === 'navigate' ? './' : r, { cache: 'no-cache' }).then(a => { if (a.ok) c.put(k, a.clone()); return a });
      if (!alt) return neu;
      neu.catch(() => { });
      return Promise.race([neu.then(a => a.ok ? a : alt, () => alt), new Promise(z => setTimeout(z, 3000, alt))]);
    })());
  } else if (/^https:\/\/(www\.gstatic\.com\/firebasejs\/|fonts\.gstatic\.com\/|fonts\.googleapis\.com\/)/.test(r.url)) {
    e.respondWith((async () => {
      const c = await caches.open(FREMD), alt = await c.match(r);
      if (alt) return alt;
      const a = await fetch(r); if (a.ok || a.type === 'opaque') c.put(r, a.clone()); return a;
    })());
  }
});
