/* Verbindung zu Firebase: Anmeldung, Daten und Bilder. Die App selbst steht in index.html. */
window.KZ = (() => {
  const FB = 'https://www.gstatic.com/firebasejs/13.5.1/', BASE = ['haushalte', 'unser'], BILDER = 'kz-bilder';
  const LEER = 'data:image/gif;base64,R0lGODlhAQABAAAAACH5BAEKAAEALAAAAAABAAEAAAICTAEAOw==';
  let fs, au, store, auth, user = null, fertig, install = null;
  const da = new Promise(r => fertig = r);
  const fehler = e => ({ code: { 'not-found': 'invalid_argument' }[e?.code] || String(e?.code || 'unavailable').replace(/^.*\//, '').replace(/-/g, '_'), message: e?.message || '' });

  /* ---------- Anmeldeverlauf: nur auf diesem Gerät, damit sich eine verlorene Anmeldung erklären lässt ---------- */
  const lsHol = k => { try { return localStorage.getItem(k) } catch { return null } }, lsSetz = (k, v) => { try { localStorage.setItem(k, v) } catch { } };
  const verlauf = () => { try { return JSON.parse(lsHol('kz-verlauf')) || [] } catch { return [] } }, notiz = t => lsSetz('kz-verlauf', JSON.stringify([...verlauf(), [Date.now(), t]].slice(-15)));
  let selbst = false;

  /* ---------- Anmeldeseite ---------- */
  const box = document.createElement('div');
  box.id = 'kz-tor';
  box.innerHTML = `<style>#kz-tor{position:fixed;inset:0;z-index:50;display:grid;place-items:center;padding:24px;background:var(--bg);text-align:center;overflow:auto}#kz-tor[hidden]{display:none}#kz-tor>div{display:grid;gap:16px;justify-items:center;max-width:360px}#kz-tor img{width:112px;height:112px;border-radius:28px;box-shadow:var(--clay)}#kz-tor h1{font-size:32px}#kz-tor button{min-height:52px;padding:10px 26px;border-radius:26px;background:var(--redfill);color:#fff;font-weight:800;box-shadow:var(--clay)}#kz-tor button:disabled{opacity:.6}</style><div><img src="icon-192.png" alt=""><h1>Küchenzettel</h1><p id="kz-t" role="status"></p><button type="button" id="kz-b" hidden>Mit Google anmelden</button></div>`;
  const el = id => box.querySelector('#' + id);
  function tor(text, knopf) {
    if (!box.isConnected) document.body.append(box);
    document.querySelectorAll('dialog[open]').forEach(d => d.close());
    box.hidden = !text; el('kz-t').textContent = text || ''; el('kz-b').hidden = !knopf; el('kz-b').textContent = knopf || '';
  }
  async function anmelden() {
    const b = el('kz-b'), anderes = !!user, mail = lsHol('kz-mail'); b.disabled = true;
    try {
      const p = new au.GoogleAuthProvider(); /* bekanntes Konto gleich vorschlagen */
      p.setCustomParameters(mail && !anderes ? { login_hint: mail } : { prompt: 'select_account' });
      if (user) { selbst = true; await au.signOut(auth); selbst = false }
      notiz('Google-Fenster geöffnet');
      await au.signInWithPopup(auth, p);
    } catch (e) {
      const c = e?.code || String(e?.message || e).slice(0, 80);
      if (auth.currentUser) return;
      notiz('Anmeldung fehlgeschlagen: ' + c.replace('auth/', ''));
      if (!c.includes('cancelled-popup')) tor(c.includes('popup-closed') ? 'Die Anmeldung ist nicht angekommen: Das Google-Fenster ging zu, bevor sie fertig war. Tippe noch einmal und warte, bis es sich von selbst schließt.' : c.includes('popup-blocked') ? 'Dein Browser hat das Anmeldefenster blockiert. Erlaube es und versuche es noch einmal.' : c.includes('network') ? 'Keine Verbindung. Prüfe dein Netz und versuche es noch einmal.' : c.includes('unauthorized-domain') ? 'Diese Adresse ist in Firebase noch nicht freigegeben.' : 'Die Anmeldung hat nicht geklappt. Versuche es noch einmal.', 'Mit Google anmelden');
    } finally { b.disabled = false }
  }
  el('kz-b').onclick = anmelden;

  /* ---------- Start ---------- */
  async function laden() {
    for (;;) {
      try { return await Promise.all(['app', 'auth', 'firestore'].map(n => import(FB + 'firebase-' + n + '.js'))) }
      catch { await new Promise(r => { const t = setTimeout(r, 10000); addEventListener('online', () => { clearTimeout(t); r() }, { once: true }) }) }
    }
  }
  async function start() {
    if (!window.KZ_CONFIG) return tor('Fast fertig. Es fehlt nur noch die Verbindung zu Firebase.');
    const [app, a, f] = await laden(); au = a; fs = f;
    const A = app.initializeApp(window.KZ_CONFIG);
    store = fs.initializeFirestore(A, { ignoreUndefinedProperties: true });
    auth = au.getAuth(A); auth.languageCode = 'de';
    au.onAuthStateChanged(auth, u => {
      const vorher = user; user = u;
      if (!u) {
        if (!selbst) notiz(vorher ? 'Anmeldung von Firebase beendet' : lsHol('kz-mail') ? 'Geöffnet, Anmeldung war weg' : 'Geöffnet, Speicher war leer');
        if (!vorher) tor('Melde dich an, um eure Listen und Rezepte zu sehen.', 'Mit Google anmelden'); return
      }
      if (!angemeldet) { angemeldet = true; notiz(torOffen() ? 'Angemeldet' : 'Geöffnet, noch angemeldet') }
      if (vorher && vorher.uid !== u.uid) return location.reload();
      if (gesperrt) return location.reload();
      tor(''); fertig();
    });
  }
  let gesperrt = false, angemeldet = false; const torOffen = () => box.isConnected && !box.hidden;
  const zu = () => { if (gesperrt) return; gesperrt = true; notiz('Nicht freigeschaltet: ' + (user?.email || 'unbekannt')); tor(`${user?.email || 'Dieses Konto'} ist nicht freigeschaltet. Prüfe, ob es das richtige Konto ist.`, 'Anderes Konto wählen') };
  /* Firebase lehnt gelegentlich ab, obwohl das Konto stimmt (Anmeldung noch nicht überall angekommen, Ausweis abgelaufen).
     Darum erst mit frischem Ausweis nachfragen, bevor jemand ausgesperrt wird. true: darf, false: darf nicht, null: unklar */
  let frage = null;
  const darf = () => frage ||= (async () => {
    for (let n = 0; n < 4; n++) {
      if (!user) return null;
      try { await user.getIdToken(true); await fs.getDocFromServer(pfad('settings/config')); if (n) notiz('Zugriff erst beim ' + (n + 1) + '. Versuch'); return true }
      catch (e) { if (e?.code !== 'permission-denied') return null }
      await new Promise(r => setTimeout(r, 1000 * (n + 1)));
    }
    return user ? false : null;
  })().finally(() => setTimeout(() => frage = null, 500));
  document.body.append(box); box.hidden = true; start();

  /* ---------- Daten: gleiche Form wie in der Claude-Version ---------- */
  const pfad = p => fs.doc(store, ...BASE, ...p.split('/'));
  const schreib = f => async (...a) => { if (!navigator.onLine) throw { code: 'unavailable' }; try { return await f(...a) } catch (e) { throw fehler(e) } };
  const ref = p => ({ set: schreib(d => fs.setDoc(pfad(p), d)), update: schreib(d => fs.updateDoc(pfad(p), d)), delete: schreib(() => fs.deleteDoc(pfad(p))) });
  const abfrage = (c, t = []) => ({
    orderBy: (k, r) => abfrage(c, [...t, fs.orderBy(k, r)]), limit: n => abfrage(c, [...t, fs.limit(n)]),
    onSnapshot: (ok, no) => { let ab = null, aus = false, mal = 0; const los = () => { if (!aus) ab = fs.onSnapshot(fs.query(fs.collection(store, ...BASE, c), ...t), { includeMetadataChanges: true },
      s => { if (!s.metadata.fromCache) { mal = 0; if (user && lsHol('kz-mail') !== user.email) lsSetz('kz-mail', user.email || '') } ok({ metadata: { fromCache: s.metadata.fromCache }, docs: s.docs.map(d => ({ id: d.id, data: () => d.data() })) }) },
      async e => {
        if (e?.code !== 'permission-denied') return no?.(fehler(e));
        if (aus || !user) return;
        const j = await darf(); if (aus || !user) return;
        if (j === false) { zu(); return no?.(fehler(e)) }
        if (++mal > 5) return no?.(fehler(e));
        setTimeout(los, j ? 200 : 5000);
      }) }; los(); return () => { aus = true; ab?.() } }
  });
  const db = { doc: ref, collection: c => abfrage(c) };

  /* ---------- Bilder: in der Datenbank, dazu eine Kopie im Gerät ---------- */
  const url = new Map(), laeuft = new Map(), key = id => new URL('_bild/' + encodeURIComponent(id), location.href).href;
  const merke = async (id, b) => { try { await (await caches.open(BILDER)).put(key(id), new Response(b)) } catch { } };
  function bildW(id) {
    if (url.has(id)) return Promise.resolve(url.get(id));
    if (!laeuft.has(id)) laeuft.set(id, (async () => {
      let b = null;
      try { b = await (await (await caches.open(BILDER)).match(key(id)))?.blob() } catch { }
      if (!b) { await da; const s = await fs.getDoc(pfad('bilder/' + id)); if (!s.exists()) return ''; const d = s.data(); b = new Blob([d.b.toUint8Array()], { type: d.art || 'image/jpeg' }); merke(id, b) }
      const u = URL.createObjectURL(b); url.set(id, u);
      document.querySelectorAll('img[src$="#' + CSS.escape(id) + '"]').forEach(i => i.src = u);
      return u;
    })().catch(() => '').finally(() => laeuft.delete(id)));
    return laeuft.get(id);
  }
  const bild = id => url.get(id) || (bildW(id), LEER + '#' + id);
  const assets = { upload: async b => {
    if (!navigator.onLine) throw { code: 'unavailable' };
    if (b.size > 1000000) throw { code: 'too_large' };
    const id = 'b' + Date.now().toString(36) + Math.random().toString(36).slice(2, 7);
    try { await Promise.race([fs.setDoc(pfad('bilder/' + id), { b: fs.Bytes.fromUint8Array(new Uint8Array(await b.arrayBuffer())), art: b.type || 'image/jpeg', g: b.size, t: Date.now() }), new Promise((_, n) => setTimeout(() => n({ code: 'unavailable' }), 45000))]) } catch (e) { throw fehler(e) }
    url.set(id, URL.createObjectURL(b)); merke(id, b); return { id };
  } };

  /* ---------- Rezeptseiten holen: über den kleinen Dienst bei Cloudflare ---------- */
  async function holen(adresse, signal) {
    if (!navigator.onLine) throw { code: 'offline' };
    await da; let a;
    try { a = await fetch(window.KZ_HOLER.replace(/\/+$/, '') + '/?u=' + encodeURIComponent(adresse), { headers: { Authorization: 'Bearer ' + await user.getIdToken() }, signal }) } catch (e) { throw { code: signal?.aborted ? 'cancelled' : 'dienst' } }
    if (!a.ok) { let j = {}; try { j = await a.json() } catch { } throw { code: j.fehler || 'dienst', status: j.status } }
    return a;
  }

  /* ---------- Belegter Speicher: Anzahl und Größe aller Bilder, von Firebase zusammengezählt ---------- */
  async function platz() {
    await da;
    const c = fs.collection(store, ...BASE, 'bilder'), z = async () => { const [a, b] = await Promise.all([fs.getAggregateFromServer(c, { n: fs.count(), g: fs.sum('g') }), fs.getCountFromServer(fs.query(c, fs.where('g', '>', 0)))]); return { ...a.data(), mit: b.data().count } };
    let x = await z();
    /* Bilder aus der ersten Fassung kennen ihre Größe noch nicht: einmal nachtragen */
    if (x.mit < x.n) { for (const d of (await fs.getDocs(c)).docs) if (!(d.data().g > 0)) await fs.updateDoc(d.ref, { g: d.data().b.toUint8Array().length }); x = await z() }
    return { n: x.n, g: x.g };
  }

  /* ---------- Timer-Benachrichtigung, auch bei ausgeschaltetem Bildschirm ---------- */
  const melden = (() => {
    const geht = !!(window.KZ_HOLER && 'serviceWorker' in navigator && 'PushManager' in window && 'Notification' in window);
    const ZETTEL = new URL('_timer', location.href).href, merk = (k, v) => { try { v == null ? localStorage.removeItem(k) : localStorage.setItem(k, v) } catch { } }, hol = k => { try { return localStorage.getItem(k) } catch { return null } };
    let kette = Promise.resolve(), liste = [], gesendet = '', uhr = 0, ok = true;
    const an = () => geht && hol('ek-melden') === '1' && Notification.permission === 'granted';
    const lies = async () => { try { return await (await (await caches.open('kz-timer')).match(ZETTEL))?.json() || {} } catch { return {} } };
    /* nacheinander, damit sich zwei Änderungen am Zettel nicht überholen */
    const aendere = f => kette = kette.then(async () => { const d = await lies(); await (await caches.open('kz-timer')).put(ZETTEL, new Response(JSON.stringify({ ...d, ...f(d) }))) }).catch(() => { });
    async function dienst(daten) {
      await da; if (!navigator.onLine) throw { code: 'offline' };
      let a; try { a = await fetch(window.KZ_HOLER.replace(/\/+$/, '') + '/?timer=1', { headers: { Authorization: 'Bearer ' + await user.getIdToken(), ...(daten ? { 'Content-Type': 'application/json' } : {}) }, ...(daten ? { method: 'POST', body: JSON.stringify(daten), keepalive: true } : {}) }) } catch { throw { code: 'dienst' } }
      let j = {}; try { j = await a.json() } catch { }
      if (!a.ok) throw { code: j.fehler === 'bereit' || j.fehler === 'methode' ? 'alt' : j.fehler || 'dienst' };
      return j;
    }
    const zeit = t => new Date(t).toLocaleTimeString('de-DE', { hour: '2-digit', minute: '2-digit' }), rest = ms => { const s = Math.max(0, Math.round(ms / 1000)), h = Math.floor(s / 3600), z = n => String(n).padStart(2, '0'); return (h ? h + ':' + z(Math.floor(s / 60) % 60) : Math.floor(s / 60)) + ':' + z(s % 60) };
    /* Stille Zeile oben, solange der Timer läuft. Weggewischt bleibt weggewischt, bis sich am Timer etwas ändert */
    async function zeilen() {
      const r = await navigator.serviceWorker.ready; let alt = {}; try { alt = JSON.parse(hol('ek-zeilen')) || {} } catch { } const neu = {};
      for (const t of liste) {
        if (t.rung) { if (!document.hidden) neu[t.id] = 'ab'; else { neu[t.id] = alt[t.id]; continue } if (alt[t.id] !== 'ab') (await r.getNotifications({ tag: 'timer-' + t.id })).forEach(n => n.close()); continue }
        const s = t.left != null ? 'p' + Math.round(t.left / 1000) : 'l' + t.ende; neu[t.id] = s; if (alt[t.id] === s) continue;
        await r.showNotification(t.name, { body: t.left != null ? 'Angehalten, noch ' + rest(t.left) : 'Fertig um ' + zeit(t.ende) + ' Uhr', tag: 'timer-' + t.id, data: { id: t.id }, icon: 'icon-192.png', badge: 'badge.png', lang: 'de', silent: true, requireInteraction: true });
      }
      for (const id in alt) if (!(id in neu)) (await r.getNotifications({ tag: 'timer-' + id })).forEach(n => n.close());
      merk('ek-zeilen', JSON.stringify(neu));
    }
    let zk = Promise.resolve();
    async function sende() {
      clearTimeout(uhr); if (!an()) return;
      const t = liste.filter(x => !x.rung && x.left == null).map(x => ({ id: x.id, ende: x.ende })), s = JSON.stringify(t); if (s === gesendet) return;
      try { const abo = await (await navigator.serviceWorker.ready).pushManager.getSubscription(); if (!abo) throw { code: 'abo' }; await dienst({ geraet: abo.endpoint, timer: t }); gesendet = s; ok = true; if (JSON.stringify(liste.filter(x => !x.rung && x.left == null).map(x => ({ id: x.id, ende: x.ende }))) !== s) sende() }
      catch (e) { if (t.length) { ok = false; uhr = setTimeout(sende, 20000) } }
    }
    addEventListener('online', sende); document.addEventListener('visibilitychange', () => { if (!document.hidden) sende() });
    return {
      geht, get an() { return an() }, get sicher() { return ok },
      setze(l) { liste = l; if (!geht) return; aendere(() => ({ timer: l.filter(t => !t.rung) })); if (!an()) return; zk = zk.then(zeilen).catch(() => { }); clearTimeout(uhr); uhr = setTimeout(sende, 150) },
      schon: async id => ((await lies()).gemeldet || []).includes(id),
      /* was in der Benachrichtigung getippt wurde, während die App zu war */
      async nachlesen() { const d = await lies(); if (d.aus?.length || d.auf) await aendere(() => ({ aus: [], auf: '' })); return { aus: d.aus || [], auf: d.auf || '' } },
      async ein() {
        if (await Notification.requestPermission() !== 'granted') throw { code: 'verboten' };
        const j = await dienst(), k = Uint8Array.from(atob(j.schluessel.replace(/-/g, '+').replace(/_/g, '/')), c => c.charCodeAt(0)), r = await navigator.serviceWorker.ready;
        let abo = await r.pushManager.getSubscription(); const gleich = x => { const b = new Uint8Array(x?.options?.applicationServerKey || []); return b.length === k.length && b.every((y, i) => y === k[i]) };
        if (abo && !gleich(abo)) { await abo.unsubscribe(); abo = null }
        if (!abo) try { abo = await r.pushManager.subscribe({ userVisibleOnly: true, applicationServerKey: k }) } catch (e) { console.warn('Abo', e); throw { code: 'abo' } }
        merk('ek-melden', '1'); gesendet = ''; this.setze(liste); return j;
      },
      async aus() { merk('ek-melden', null); merk('ek-zeilen', null); try { const r = await navigator.serviceWorker.ready, abo = await r.pushManager.getSubscription(); (await r.getNotifications()).forEach(n => n.close()); if (abo) { try { await dienst({ geraet: abo.endpoint, timer: [] }) } catch { } await abo.unsubscribe() } } catch { } gesendet = '' },
      stand: dienst.bind(null, null),
      async probe() { const abo = await (await navigator.serviceWorker.ready).pushManager.getSubscription(); if (!abo) throw { code: 'abo' }; await aendere(() => ({ probe: Date.now() })); await dienst({ geraet: abo.endpoint, timer: [...liste.filter(x => !x.rung && x.left == null).map(x => ({ id: x.id, ende: x.ende })), { id: 'probe', ende: Date.now() + 8000 }] }) }
    };
  })();

  /* ---------- Abmelden, Installieren ---------- */
  async function abmelden() {
    selbst = true; notiz('Selbst abgemeldet'); await melden.aus(); await au.signOut(auth);
    try { await caches.delete('kz-timer'); for (const k of Object.keys(localStorage)) if (k.startsWith('ek-')) localStorage.removeItem(k); await caches.delete(BILDER) } catch { }
    location.reload();
  }
  addEventListener('beforeinstallprompt', e => { e.preventDefault(); install = e; dispatchEvent(new Event('kz-install')) });
  addEventListener('appinstalled', () => { install = null; dispatchEvent(new Event('kz-install')) });
  if ('serviceWorker' in navigator) navigator.serviceWorker.register('sw.js').catch(() => { });
  try { navigator.storage?.persist?.() } catch { }
  return {
    use: async n => n === 'db' ? (await da, db) : n === 'assets' ? (await da, assets) : null,
    holen: window.KZ_HOLER ? holen : null, platz, melden, bild, bildW, abmelden, wer: () => user?.email || '', verlauf,
    installierbar: () => !!install, installieren: async () => { const e = install; if (!e) return; install = null; e.prompt(); await e.userChoice; dispatchEvent(new Event('kz-install')) }
  };
})();
