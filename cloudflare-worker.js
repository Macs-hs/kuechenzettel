/* Küchenzettel, zwei Aufgaben:
   1. Holt Rezeptseiten und deren Bild ab, weil der Browser das nicht selbst darf.
   2. Weckt das Handy, wenn ein Timer abgelaufen ist, auch bei ausgeschaltetem Bildschirm.
      Dafür braucht der Dienst eine D1-Datenbank mit der Bindung DB und einen Cron-Auslöser: * * * * *
      Gespeichert werden nur die Uhrzeit und die Weck-Adresse des Geräts, keine Namen von Timern.
   Läuft bei Cloudflare. Hier steht nichts Geheimes.
   Nutzen kann ihn nur, wer zu einem Haushalt gehört: Der Dienst fragt mit der
   Anmeldung der App bei Firebase nach, ob dieses Konto die Daten lesen darf. */
const PROJEKT = 'kuechenzettel-28d64';
const SEITE = 'https://macs-hs.github.io';
const PRUEFEN = h => `https://firestore.googleapis.com/v1/projects/${PROJEKT}/databases/(default)/documents/haushalte/${h}/settings/config`;
const KOPF = {
  'Access-Control-Allow-Origin': SEITE, 'Access-Control-Allow-Headers': 'Authorization, Content-Type', 'Access-Control-Allow-Methods': 'GET, POST, OPTIONS',
  'Access-Control-Expose-Headers': 'X-Adresse', 'Access-Control-Max-Age': '86400', 'Vary': 'Origin',
  'X-Content-Type-Options': 'nosniff', 'Content-Security-Policy': "sandbox; default-src 'none'", 'Cache-Control': 'no-store'
};
const nein = (status, fehler, mehr) => new Response(JSON.stringify({ fehler, ...mehr }), { status, headers: { ...KOPF, 'Content-Type': 'application/json; charset=utf-8' } });

const gut = o => new Response(JSON.stringify(o), { headers: { ...KOPF, 'Content-Type': 'application/json; charset=utf-8' } });

/* ---------- Timer ---------- */
const warte = ms => new Promise(r => setTimeout(r, ms));
const b64 = x => btoa(typeof x === 'string' ? x : String.fromCharCode(...new Uint8Array(x))).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
const EC = { name: 'ECDSA', namedCurve: 'P-256' };
/* Nur echte Weck-Dienste der Browser, keine beliebigen Adressen */
const WECKER = /^(fcm\.googleapis\.com|updates\.push\.services\.mozilla\.com|[\w.-]+\.notify\.windows\.com|[\w.-]+\.push\.apple\.com)$/;
const tabellen = DB => DB.batch([
  DB.prepare('CREATE TABLE IF NOT EXISTS wert (k TEXT PRIMARY KEY, v TEXT)'),
  DB.prepare('CREATE TABLE IF NOT EXISTS timer (geraet TEXT, id TEXT, ende INTEGER, PRIMARY KEY (geraet, id))'),
  DB.prepare('CREATE INDEX IF NOT EXISTS nach_ende ON timer (ende)')
]);
const wert = async (DB, k) => (await DB.prepare('SELECT v FROM wert WHERE k = ?').bind(k).first())?.v;
/* Schlüsselpaar zum Ausweisen: entsteht beim ersten Mal von selbst und bleibt in der Datenbank */
async function schluessel(DB) {
  let v = await wert(DB, 'schluessel');
  if (!v) {
    const p = await crypto.subtle.generateKey(EC, true, ['sign', 'verify']);
    await DB.prepare('INSERT OR IGNORE INTO wert (k, v) VALUES (?, ?)').bind('schluessel', JSON.stringify({ privat: await crypto.subtle.exportKey('jwk', p.privateKey), offen: b64(await crypto.subtle.exportKey('raw', p.publicKey)) })).run();
    v = await wert(DB, 'schluessel');
  }
  return JSON.parse(v);
}
async function wecken(DB, geraet) {
  const s = await schluessel(DB), k = await crypto.subtle.importKey('jwk', s.privat, EC, false, ['sign']);
  const t = b64(JSON.stringify({ typ: 'JWT', alg: 'ES256' })) + '.' + b64(JSON.stringify({ aud: new URL(geraet).origin, exp: Math.floor(Date.now() / 1000) + 36000, sub: SEITE + '/kuechenzettel/' }));
  const u = b64(await crypto.subtle.sign({ name: 'ECDSA', hash: 'SHA-256' }, k, new TextEncoder().encode(t)));
  const a = await fetch(geraet, { method: 'POST', headers: { TTL: '900', Urgency: 'high', Authorization: `vapid t=${t}.${u}, k=${s.offen}` } });
  if (a.status === 404 || a.status === 410) await DB.prepare('DELETE FROM timer WHERE geraet = ?').bind(geraet).run();
  if (!a.ok) console.warn('Wecken', a.status, (await a.text()).slice(0, 200));
}
/* Wartet bis zum Ende und weckt nur, wenn der Timer dann noch genauso dasteht (nicht gelöscht, verlängert oder schon gemeldet) */
async function melden(DB, z) {
  await warte(Math.max(0, z.ende - Date.now()));
  const w = await DB.prepare('DELETE FROM timer WHERE geraet = ? AND id = ? AND ende = ? RETURNING id').bind(z.geraet, z.id, z.ende).all();
  if (w.results.length && Date.now() - z.ende < 9e5) await wecken(DB, z.geraet);
}
async function timerSetzen(anfrage, DB, ctx) {
  let d; try { d = JSON.parse((await anfrage.text()).slice(0, 20000)) } catch { return nein(400, 'daten') }
  let ort; try { ort = new URL(d.geraet) } catch { return nein(400, 'daten') }
  if (ort.protocol !== 'https:' || !WECKER.test(ort.hostname) || d.geraet.length > 1000 || !Array.isArray(d.timer)) return nein(400, 'daten');
  const jetzt = Date.now(), l = d.timer.slice(0, 20).map(t => ({ geraet: d.geraet, id: String(t.id).slice(0, 40), ende: Math.round(+t.ende) })).filter(t => t.ende > jetzt - 6e4 && t.ende < jetzt + 9e7);
  await tabellen(DB);
  await DB.batch([DB.prepare('DELETE FROM timer WHERE geraet = ?').bind(d.geraet), ...l.map(t => DB.prepare('INSERT OR REPLACE INTO timer (geraet, id, ende) VALUES (?, ?, ?)').bind(t.geraet, t.id, t.ende))]);
  /* Sehr kurze Timer gleich hier erledigen, der Cron-Auslöser könnte sie verpassen */
  for (const t of l) if (t.ende - jetzt < 20000) ctx.waitUntil(melden(DB, t));
  return gut({ ok: true, n: l.length });
}

export default {
  /* Läuft jede Minute und schaut darin alle 15 Sekunden nach, damit auch frisch gestellte Timer pünktlich sind */
  async scheduled(ereignis, env) {
    const DB = env.DB; if (!DB) return;
    const start = Date.now(), dran = new Set(), offen = [];
    await tabellen(DB);
    await DB.prepare('INSERT OR REPLACE INTO wert (k, v) VALUES (?, ?)').bind('lauf', String(start)).run();
    for (;;) {
      const r = await DB.prepare('SELECT geraet, id, ende FROM timer WHERE ende <= ? LIMIT 10').bind(Date.now() + 16000).all();
      for (const z of r.results) { const k = z.geraet + z.id + z.ende; if (!dran.has(k)) { dran.add(k); offen.push(melden(DB, z).catch(e => console.warn(e))) } }
      if (Date.now() - start > 44000) break;
      await warte(15000);
    }
    await Promise.all(offen);
  },
  async fetch(anfrage, env, ctx) {
    if (anfrage.method === 'OPTIONS') return new Response(null, { status: 204, headers: KOPF });
    if (anfrage.method !== 'GET' && anfrage.method !== 'POST') return nein(405, 'methode');
    const hier = new URL(anfrage.url), text = hier.searchParams.get('u'), timer = anfrage.method === 'POST' || hier.searchParams.has('timer');
    if (!text && !timer) return nein(400, 'bereit', { hinweis: 'Der Dienst läuft, Fassung 3.', datenbank: env?.DB ? 'verbunden' : 'fehlt' });

    const pass = anfrage.headers.get('Authorization') || '';
    if (!/^Bearer [\w-]+\.[\w-]+\.[\w-]+$/.test(pass)) return nein(401, 'konto');
    const haus = hier.searchParams.get('h') || 'unser'; if (!/^[\w-]{3,40}$/.test(haus)) return nein(400, 'adresse');
    let p;
    try { p = await fetch(PRUEFEN(haus), { headers: { Authorization: pass } }) } catch { return nein(502, 'pruefung') }
    /* 200: darf lesen. 404: darf lesen, der Eintrag fehlt nur. Alles andere: kein Zugriff */
    if (p.status === 401 || p.status === 403) return nein(403, 'konto');
    if (p.status !== 200 && p.status !== 404) return nein(502, 'pruefung');

    if (timer) {
      if (!env?.DB) return nein(501, 'speicher');
      try {
        if (anfrage.method === 'POST') return await timerSetzen(anfrage, env.DB, ctx);
        await tabellen(env.DB);
        return gut({ schluessel: (await schluessel(env.DB)).offen, lauf: Date.now() - +(await wert(env.DB, 'lauf') || 0) < 18e4 });
      } catch (e) { console.warn(e); return nein(500, 'speicher') }
    }

    let ziel;
    try { ziel = new URL(text) } catch { return nein(400, 'adresse') }
    if (!/^https?:$/.test(ziel.protocol) || ziel.username || ziel.password || ziel.port || ziel.hostname === hier.hostname || !/\.[a-z]{2,}$/i.test(ziel.hostname)) return nein(400, 'adresse');

    let a;
    try {
      a = await fetch(ziel.href, { redirect: 'follow', signal: AbortSignal.timeout(20000), headers: { 'User-Agent': 'Mozilla/5.0 (compatible; Kuechenzettel/1.0)', 'Accept': 'text/html,application/xhtml+xml,image/*;q=0.9', 'Accept-Language': 'de-DE,de;q=0.9,en;q=0.5' } });
    } catch { return nein(502, 'seite') }
    if (!a.ok) return nein(502, 'seite', { status: a.status });
    const art = a.headers.get('Content-Type') || '';
    if (!/^(text\/html|application\/xhtml\+xml|image\/(jpeg|png|webp|gif|avif))/i.test(art)) return nein(415, 'art');
    if (+a.headers.get('Content-Length') > 15e6) return nein(413, 'gross');
    return new Response(a.body, { headers: { ...KOPF, 'Content-Type': art, 'X-Adresse': a.url || ziel.href } });
  }
};
