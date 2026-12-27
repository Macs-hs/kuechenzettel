/* Damit die App auch ohne Netz startet. Neue Fassungen kommen beim nächsten Öffnen mit Netz von selbst. */
const APP = 'kz-app-1', FREMD = 'kz-fremd-1', BLEIBT = [APP, FREMD, 'kz-bilder', 'kz-timer'];
const DATEIEN = ['./', 'kz.js', 'rezept.js', 'config.js', 'manifest.webmanifest', 'icon-192.png', 'icon-512.png', 'badge.png'];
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

/* ---------- Timer: Der Dienst bei Cloudflare weckt nur, was abgelaufen ist, weiß allein dieses Gerät ---------- */
const ZETTEL = new URL('_timer', location.href).href;
const lies = async () => { try { return await (await (await caches.open('kz-timer')).match(ZETTEL))?.json() || {} } catch { return {} } };
const merke = async d => (await caches.open('kz-timer')).put(ZETTEL, new Response(JSON.stringify(d)));
const fenster = () => self.clients.matchAll({ type: 'window', includeUncontrolled: true });
const uhr = t => new Date(t).toLocaleTimeString('de-DE', { hour: '2-digit', minute: '2-digit' });
self.addEventListener('push', e => e.waitUntil((async () => {
  const d = await lies(), jetzt = Date.now(), weg = d.gemeldet || [], zeig = (t, o) => self.registration.showNotification(t, { icon: 'icon-192.png', badge: 'badge.png', lang: 'de', ...o });
  if (d.probe && jetzt - d.probe < 12e4) { await merke({ ...d, probe: 0 }); return zeig('Das klappt', { body: 'So meldet sich der Küchenzettel, wenn ein Timer abgelaufen ist.', tag: 'timer-probe', vibrate: [400, 150, 400] }) }
  const ab = (d.timer || []).filter(t => t.left == null && t.ende <= jetzt + 3000 && !weg.includes(t.id));
  /* Ist die App gerade zu sehen, klingelt sie selbst */
  if ((await fenster()).some(f => f.visibilityState === 'visible')) return;
  if (!ab.length) return zeig('Timer', { body: 'Es ist kein Timer mehr offen.', tag: 'timer-leer', silent: true });
  await merke({ ...d, gemeldet: [...weg, ...ab.map(t => t.id)].slice(-30) });
  for (const t of ab) await zeig(t.name === 'Timer' ? 'Zeit abgelaufen' : t.name + ': Zeit abgelaufen', { body: 'Um ' + uhr(t.ende) + ' Uhr', tag: 'timer-' + t.id, data: { id: t.id }, renotify: true, requireInteraction: true, vibrate: [600, 200, 600, 200, 600, 200, 900], timestamp: t.ende, actions: [{ action: 'aus', title: 'Beenden' }] });
})()));
self.addEventListener('notificationclick', e => { e.notification.close(); e.waitUntil((async () => {
  const id = e.notification.data?.id, l = await fenster();
  if (e.action === 'aus') { const d = await lies(); await merke({ ...d, aus: [...(d.aus || []), id].slice(-30) }); l.forEach(f => f.postMessage({ kz: 'timer' })); return }
  if (l.length) { l[0].postMessage({ kz: 'timer', auf: id }); return l[0].focus() }
  const d = await lies(); await merke({ ...d, auf: id }); return self.clients.openWindow('./');
})()) });
