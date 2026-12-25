/* Küchenzettel: holt Rezeptseiten und deren Bild ab, weil der Browser das nicht selbst darf.
   Läuft bei Cloudflare. Hier steht nichts Geheimes.
   Nutzen kann ihn nur, wer in den Firebase-Regeln freigeschaltet ist: Der Dienst fragt mit der
   Anmeldung der App bei Firebase nach, ob dieses Konto die Daten lesen darf. */
const PROJEKT = 'kuechenzettel-28d64';
const SEITE = 'https://macs-hs.github.io';
const PRUEFEN = `https://firestore.googleapis.com/v1/projects/${PROJEKT}/databases/(default)/documents/haushalte/unser/settings/config`;
const KOPF = {
  'Access-Control-Allow-Origin': SEITE, 'Access-Control-Allow-Headers': 'Authorization', 'Access-Control-Allow-Methods': 'GET, OPTIONS',
  'Access-Control-Expose-Headers': 'X-Adresse', 'Access-Control-Max-Age': '86400', 'Vary': 'Origin',
  'X-Content-Type-Options': 'nosniff', 'Content-Security-Policy': "sandbox; default-src 'none'", 'Cache-Control': 'no-store'
};
const nein = (status, fehler, mehr) => new Response(JSON.stringify({ fehler, ...mehr }), { status, headers: { ...KOPF, 'Content-Type': 'application/json; charset=utf-8' } });

export default {
  async fetch(anfrage) {
    if (anfrage.method === 'OPTIONS') return new Response(null, { status: 204, headers: KOPF });
    if (anfrage.method !== 'GET') return nein(405, 'methode');
    const hier = new URL(anfrage.url), text = hier.searchParams.get('u');
    if (!text) return nein(400, 'bereit', { hinweis: 'Der Dienst läuft. Trage diese Adresse in der App ein.' });

    const pass = anfrage.headers.get('Authorization') || '';
    if (!/^Bearer [\w-]+\.[\w-]+\.[\w-]+$/.test(pass)) return nein(401, 'konto');
    let p;
    try { p = await fetch(PRUEFEN, { headers: { Authorization: pass } }) } catch { return nein(502, 'pruefung') }
    /* 200: darf lesen. 404: darf lesen, der Eintrag fehlt nur. Alles andere: kein Zugriff */
    if (p.status === 401 || p.status === 403) return nein(403, 'konto');
    if (p.status !== 200 && p.status !== 404) return nein(502, 'pruefung');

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
