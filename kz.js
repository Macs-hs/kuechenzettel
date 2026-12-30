/* Verbindung zu Firebase: Anmeldung, Daten und Bilder. Die App selbst steht in index.html. */
window.KZ = (() => {
  const FB = 'https://www.gstatic.com/firebasejs/13.5.1/', BILDER = 'kz-bilder';
  const LEER = 'data:image/gif;base64,R0lGODlhAQABAAAAACH5BAEKAAEALAAAAAABAAEAAAICTAEAOw==';
  let fs, au, store, auth, user = null, fertig, install = null;
  const da = new Promise(r => fertig = r);
  const fehler = e => ({ code: { 'not-found': 'invalid_argument' }[e?.code] || String(e?.code || 'unavailable').replace(/^.*\//, '').replace(/-/g, '_'), message: e?.message || '' });

  /* ---------- Anmeldeverlauf: nur auf diesem Gerät, damit sich eine verlorene Anmeldung erklären lässt ---------- */
  const lsHol = k => { try { return localStorage.getItem(k) } catch { return null } }, lsSetz = (k, v) => { try { localStorage.setItem(k, v) } catch { } };
  const verlauf = () => { try { return JSON.parse(lsHol('kz-verlauf')) || [] } catch { return [] } }, notiz = t => lsSetz('kz-verlauf', JSON.stringify([...verlauf(), [Date.now(), t]].slice(-15)));
  let selbst = false;
  /* Jeder Haushalt hat seinen eigenen Bereich. „unser“ ist der erste, für die Adressen in den Firebase-Regeln */
  let HAUS = null; const basis = () => ['haushalte', HAUS || 'unser'], zufall = () => [...crypto.getRandomValues(new Uint8Array(22))].map(x => 'abcdefghijkmnpqrstuvwxyz23456789'[x % 32] || 'a').join('');
  const HART = 900e6, MEIN = 100e6, GAST = 100e6;   // Bilder: alle Haushalte zusammen, unserer, eingeladene

  /* ---------- Anmeldeseite ---------- */
  const box = document.createElement('div');
  box.id = 'kz-tor';
  box.innerHTML = `<style>#kz-tor{position:fixed;inset:0;z-index:50;display:grid;place-items:center;padding:24px;background:var(--bg);text-align:center;overflow:auto}#kz-tor[hidden]{display:none}#kz-tor>div{display:grid;gap:16px;justify-items:center;max-width:360px}#kz-tor img{width:112px;height:112px;border-radius:28px;box-shadow:var(--clay)}#kz-tor h1{font-size:32px}#kz-tor button{min-height:52px;padding:10px 26px;border-radius:26px;background:var(--redfill);color:#fff;font-weight:800;box-shadow:var(--clay)}#kz-tor button:disabled{opacity:.6}#kz-tor #kz-n{background:none;color:var(--teal);box-shadow:none;min-height:44px}#kz-tor input{width:100%;text-align:center}#kz-tor [hidden]{display:none}</style><div><img src="icon-192.png" alt=""><h1>Küchenzettel</h1><p id="kz-t" role="status"></p><input id="kz-f" maxlength="300" autocomplete="off" hidden><button type="button" id="kz-b" hidden>Mit Google anmelden</button><button type="button" id="kz-n" hidden></button></div>`;
  const el = id => box.querySelector('#' + id);
  function tor(text, knopf) {
    if (!box.isConnected) document.body.append(box);
    document.querySelectorAll('dialog[open]').forEach(d => d.close());
    el('kz-f').hidden = el('kz-n').hidden = true; el('kz-b').disabled = false; el('kz-b').onclick = anmelden;
    box.hidden = !text; el('kz-t').textContent = text || ''; el('kz-b').hidden = !knopf; el('kz-b').textContent = knopf || '';
  }
  /* Frage auf derselben Seite, wahlweise mit Eingabefeld. Ergibt { ja, wert } */
  const wahl = (text, { feld, wert = '', ja, nein }) => new Promise(r => {
    tor(text, ja); const f = el('kz-f'), n = el('kz-n');
    if (feld) { f.hidden = false; f.value = wert; f.placeholder = feld; f.setAttribute('aria-label', feld) }
    if (nein) { n.hidden = false; n.textContent = nein }
    el('kz-b').onclick = () => { if (feld && !f.value.trim()) return f.focus(); el('kz-b').disabled = true; r({ ja: true, wert: f.value.trim() }) };
    f.onkeydown = e => { if (e.key === 'Enter') el('kz-b').click() }; n.onclick = () => r({ ja: false, wert: f.value.trim() });
  });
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
 
  /* Rufname statt Google-Name, siehe KZ_NAMEN in config.js. Gilt auch für schon Gespeichertes */
  const ruf = n => { n = n || ''; return window.KZ_NAMEN?.[n.split(' ')[0].toLowerCase()] || n };

  /* ---------- Links: ?e=… lädt ein, ?r=Haushalt.Code ist ein geteiltes Rezept, ?b=… führt in eine gemeinsame Liste oder ein Rezeptbuch. Merken, bis die Anmeldung durch ist ---------- */
  const linkAus = t => { const e = /[?&]e=([\w-]{20,40})/.exec(t)?.[1], r = /[?&]r=([\w-]{3,40}\.[\w-]{20,40})/.exec(t)?.[1], b = /[?&]b=([\w-]{20,40})/.exec(t)?.[1]; return e || r || b ? { e, r, b, t: Date.now() } : null };
  { const l = linkAus(location.search); if (l) { lsSetz('kz-link', JSON.stringify(l)); history.replaceState(null, '', location.pathname) } }
  const link = () => { try { const l = JSON.parse(lsHol('kz-link')); return l && Date.now() - l.t < 864e5 ? l : null } catch { return null } }, linkWeg = () => { try { localStorage.removeItem('kz-link') } catch { } };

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
    au.onAuthStateChanged(auth, async u => {
      const vorher = user; user = u;
      if (!u) {
        if (!selbst) notiz(vorher ? 'Anmeldung von Firebase beendet' : lsHol('kz-mail') ? 'Geöffnet, Anmeldung war weg' : 'Geöffnet, Speicher war leer');
        if (!vorher) tor(link()?.e ? 'Du bist zum Küchenzettel eingeladen. Melde dich zuerst mit deinem Google-Konto an.' : link()?.r ? 'Jemand hat ein Rezept oder Menü mit dir geteilt. Melde dich an, um es zu öffnen.' : link()?.b ? 'Jemand möchte eine Liste oder ein Rezeptbuch mit dir teilen. Melde dich zuerst mit deinem Google-Konto an.' : 'Melde dich an, um eure Listen und Rezepte zu sehen.', 'Mit Google anmelden'); return
      }
      if (!angemeldet) { angemeldet = true; notiz(torOffen() ? 'Angemeldet' : 'Geöffnet, noch angemeldet') }
      if (vorher && vorher.uid !== u.uid) return location.reload();
      if (gesperrt) return location.reload();
      if (laeuftAn) return; laeuftAn = true;
      await ankommen(); tor(''); fertig(); nachher();
    });
  }
  let gesperrt = false, angemeldet = false, laeuftAn = false; const torOffen = () => box.isConnected && !box.hidden;
  const zu = () => { if (gesperrt) return; gesperrt = true; try { localStorage.removeItem('kz-haus') } catch { } notiz('Nicht freigeschaltet: ' + (user?.email || 'unbekannt')); if (HAUS !== 'unser') { leeren(); return location.reload() } tor(`${user?.email || 'Dieses Konto'} ist nicht freigeschaltet. Prüfe, ob es das richtige Konto ist.`, 'Anderes Konto wählen') };
  /* Firebase lehnt gelegentlich ab, obwohl das Konto stimmt (Anmeldung noch nicht überall angekommen, Ausweis abgelaufen).
     Darum erst mit frischem Ausweis nachfragen, bevor jemand ausgesperrt wird. true: darf, false: darf nicht, null: unklar */
  let frage = null;
  const darf = (male = 4) => frage ||= (async () => {
    for (let n = 0; n < male; n++) {
      if (!user) return null;
      try { await user.getIdToken(true); await fs.getDocFromServer(pfad('settings/config')); if (n) notiz('Zugriff erst beim ' + (n + 1) + '. Versuch'); return true }
      catch (e) { if (e?.code !== 'permission-denied') return null }
      if (n < male - 1) await new Promise(r => setTimeout(r, 1000 * (n + 1)));
    }
    return user ? false : null;
  })().finally(() => setTimeout(() => frage = null, 500));

  /* ---------- Haushalt finden, Einladungen annehmen ---------- */
  const NEIN = e => e?.code === 'permission-denied', pause = ms => new Promise(r => setTimeout(r, ms)), d0 = (...p) => fs.doc(store, ...p);
  let altRegeln = false;
  async function holeNutzer() {
    for (let n = 0; ; n++) try { const s = await fs.getDocFromServer(d0('nutzer', user.uid)); altRegeln = false; return s.exists() ? s.data() : null }
    catch (e) { if (!NEIN(e)) throw e; if (n > 1) { altRegeln = true; return null } await pause(700); try { await user.getIdToken(true) } catch { } }
  }
  const setzeHaus = h => { if (h !== lsHol('kz-haus')) lsSetz('kz-pz', ''); HAUS = h; lsSetz('kz-haus', h) };
  /* true: Haushalt steht fest, false: gehört zu keinem */
  async function finden() {
    const h = lsHol('kz-haus'); if (h) { HAUS = h; return true }
    /* Geräte aus der Zeit vor den Haushalten: sofort weiter mit „unser“ */
    if (!lsHol('kz-v2')) { lsSetz('kz-v2', '1'); if (lsHol('ek-stand')) { setzeHaus('unser'); return true } }
    tor('Einen Moment …');
    for (let n = 0; ; n++) {
      try { const s = await holeNutzer(); if (s?.haus && s.haus !== 'unser' && (await fs.getDocFromServer(d0('haushalte', s.haus, 'zugang', user.uid))).exists()) { setzeHaus(s.haus); return true } HAUS = 'unser'; const j = await darf(link()?.e ? 1 : 4); if (j) { setzeHaus('unser'); return true } if (j === false) { HAUS = null; return false } } catch { }
      if (n) tor(navigator.onLine ? 'Die Verbindung zu Firebase klappt gerade nicht. Ich versuche es weiter …' : 'Zum ersten Öffnen brauchst du Internet.'); await pause(3000);
    }
  }
  const FEHLT = { weg: 'Diese Einladung gibt es nicht mehr.', benutzt: 'Diese Einladung wurde schon benutzt. Lass dir eine neue schicken.', alt: 'Diese Einladung ist abgelaufen. Lass dir eine neue schicken.' };
  /* Einladung c. drin: gehört schon zu einem Haushalt */
  async function einloesen(c, drin) {
    let s; try { s = await fs.getDocFromServer(d0('einladungen', c)) } catch (e) { if (!NEIN(e)) return await wahl('Dafür brauchst du Internet. Öffne den Link später noch einmal.', { ja: 'Weiter' }), drin; altRegeln = true }
    const x = s?.exists() ? s.data() : null; linkWeg();
    const f = !x ? 'weg' : x.genutzt ? 'benutzt' : x.bis < Date.now() ? 'alt' : '';
    if (x?.genutzt === user.uid && drin) return true;
    if (f) { if (drin) await wahl(FEHLT[f], { ja: 'Weiter' }); else meldung = FEHLT[f]; return drin }
    if (x.art === 'neu' && drin) { await wahl('Du hast schon einen Haushalt. Diese Einladung ist für jemand anderen, sie bleibt gültig.', { ja: 'Weiter' }); return true }
    if (x.art === 'haushalt' && x.haus === HAUS) { await wahl('Du gehörst schon zu diesem Haushalt.', { ja: 'Weiter' }); return true }
    if (drin && offen()) { await wahl('Es gibt noch Änderungen, die nicht übertragen sind. Öffne den Link danach noch einmal.', { ja: 'Weiter' }); return true }
    const vor = ruf(user.displayName).split(' ')[0], a = x.art === 'neu'
      ? await wahl('Willkommen! Du bekommst eigene Listen und Rezepte. Wie soll dein Haushalt heißen?', { feld: 'Name des Haushalts', wert: vor ? 'Haushalt ' + vor : '', ja: 'Loslegen', nein: drin ? '' : 'Anderes Konto' })
      : await wahl(`${ruf(x.vonName) || 'Jemand'} lädt dich in den Haushalt „${x.name || 'Küchenzettel'}“ ein. Ihr seht und ändert dann dieselben Listen und Rezepte.${drin ? ' Dein jetziger Haushalt bleibt bestehen, du kannst unter „Mehr“ zurückwechseln.' : ''}`, { ja: 'Beitreten', nein: drin ? 'Nicht beitreten' : 'Anderes Konto' });
    if (!a.ja) { if (!drin) { lsSetz('kz-link', JSON.stringify({ e: c, t: Date.now() })); await anderes() } return drin }
    /* Wer noch dort wohnt: nur ein Hinweis für die Person, die einladen darf. Zugang gibt es erst mit deren Link */
    let wunsch = '';
    if (x.art === 'neu') for (let t = `Wohnt noch jemand bei dir, der mitmachen soll? Trag die Google-Adresse ein. ${ruf(x.vonName) || 'Wer dich eingeladen hat'} sieht sie und schickt dann einen Link für euren gemeinsamen Haushalt.`, w = ''; ;) {
      const q = await wahl(t, { feld: 'z. B. name@gmail.com', wert: w, ja: 'Weiter', nein: 'Nein, nur ich' }); if (!q.ja) break;
      w = q.wert.toLowerCase(); if (/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(w) && w.length <= 120 && w !== (user.email || '').toLowerCase()) { wunsch = w; break }
      t = w === (user.email || '').toLowerCase() ? 'Das ist deine eigene Adresse. Trag die Adresse der anderen Person ein.' : 'Die Adresse sieht nicht richtig aus. Sie muss ein @ enthalten, zum Beispiel name@gmail.com.';
    }
    const h = x.art === 'neu' ? zufall() : x.haus, name = x.art === 'neu' ? a.wert.slice(0, 60) : x.name || '', b = fs.writeBatch(store);
    b.update(d0('einladungen', c), { genutzt: user.uid, haus: h });
    if (x.art === 'neu') b.set(d0('haushalte', h), { name, inhaber: user.uid, code: c, limit: x.limit, belegt: 0, t: Date.now(), ...(wunsch ? { wunsch } : {}) });
    b.set(d0('haushalte', h, 'zugang', user.uid), { name: ruf(user.displayName) || user.email, mail: user.email || '', code: c, t: Date.now() });
    b.set(d0('nutzer', user.uid), { haus: h, alle: { ...(drin ? { [HAUS]: lsHol('kz-hname') || 'Unser Haushalt' } : {}), [h]: name } }, { merge: true });
    try { await b.commit() } catch (e) { console.warn('Einladung', e); lsSetz('kz-link', JSON.stringify({ e: c, t: Date.now() })); const t = 'Das Beitreten hat nicht geklappt. Prüfe dein Netz und versuche es noch einmal.'; if (!(await wahl(t, { ja: 'Noch einmal', nein: 'Abbrechen' })).ja) { linkWeg(); return drin } return einloesen(c, drin) }
    lsSetz('kz-tour', '1'); notiz('Haushalt beigetreten: ' + name); lsSetz('kz-hname', name); setzeHaus(h);
    if (drin) { leeren(); location.reload(); await new Promise(() => { }) }
    return true;
  }
  const offen = () => { try { return Object.keys(JSON.parse(lsHol('ek-offen')) || {}).length } catch { return 0 } };
  /* Was dieses Gerät vom bisherigen Haushalt gemerkt hat */
  const leeren = () => { try { for (const k of Object.keys(localStorage)) if (/^ek-(stand|offen|cook|entwurf|auf|such|list|platz|wo|buch)$/.test(k)) localStorage.removeItem(k) } catch { } };
  const anderes = async () => { selbst = true; await au.signOut(auth); location.reload(); await new Promise(() => { }) };
  let meldung = '';
  async function ankommen() {
    let da = await finden(); const l = link();
    if (l?.e) { if (navigator.onLine) da = await einloesen(l.e, da) }
    if (!da && l?.b) { linkWeg(); meldung = 'Für diesen Link brauchst du zuerst einen eigenen Zugang zum Küchenzettel. Lass dich einladen und öffne den Link danach noch einmal.' }
    while (!da) {
      const a = await wahl((meldung ? meldung + ' ' : '') + `Du bist als ${user.email} angemeldet, gehörst aber noch zu keinem Haushalt. Öffne deinen Einladungslink oder füge ihn hier ein.`, { feld: 'Einladungslink', ja: 'Weiter', nein: 'Anderes Konto' }); meldung = '';
      if (!a.ja) await anderes();
      const c = linkAus(a.wert)?.e || (/^[\w-]{20,40}$/.test(a.wert) ? a.wert : ''); if (c) da = await einloesen(c, false); else meldung = 'Das ist kein Einladungslink.';
    }
  }
  /* Nach dem Start in Ruhe: Zählstelle anlegen, sich eintragen, abgelaufene geteilte Rezepte löschen */
  const zettel = () => d0('haushalte', HAUS);
  async function nachher() {
    try {
      await pause(4000); if (!navigator.onLine) return;
      if (HAUS === 'unser') {
        if (!(await fs.getDocFromServer(zettel())).exists()) { await fs.setDoc(zettel(), { name: 'Unser Haushalt', limit: MEIN, belegt: 0, t: Date.now() }); lsSetz('kz-fegen', '0') }
        const z = d0('haushalte', HAUS, 'zugang', user.uid); if (!(await fs.getDocFromServer(z)).exists()) await fs.setDoc(z, { name: ruf(user.displayName) || user.email, mail: user.email || '', t: Date.now() });
      }
      if (Date.now() - +(lsHol('kz-fegen') || 0) > 864e5) { await platz(); lsSetz('kz-fegen', String(Date.now())); for (const d of (await fs.getDocs(fs.query(fs.collection(store, ...basis(), 'geteilt'), fs.where('bis', '<', Date.now())))).docs) await fs.deleteDoc(d.ref) }
    } catch (e) { console.warn('Haushalt', e?.code || e) }
  }
  document.body.append(box); box.hidden = true; start();

  /* ---------- Daten: gleiche Form wie in der Claude-Version ---------- */
  const pfad = p => fs.doc(store, ...basis(), ...p.split('/'));
  const schreib = f => async (...a) => { if (!navigator.onLine) throw { code: 'unavailable' }; try { return await f(...a) } catch (e) { throw fehler(e) } };
  const ref = p => /^(items|standard|trips|lists)\/g-/.test(p) ? listRef(p) : p.startsWith('recipes/') ? rezeptRef(p.slice(8)) : ({ set: schreib(d => fs.setDoc(pfad(p), d)), update: schreib(d => fs.updateDoc(pfad(p), d)), delete: schreib(() => fs.deleteDoc(pfad(p))) });

  /* ---------- Gemeinsame Rezeptbücher ----------
     Die App bekommt eigene und gemeinsame Rezepte in einer Liste, gemeinsame tragen „buch“. Gespeichert wird getrennt:
     das Rezept im Buch, Favorit und „zuletzt eingekauft“ beim eigenen Haushalt. */
  /* Gemeinsame Listen liegen genauso, nur mit art „liste“: im selben Ordner steht je Eintrag, was er ist (i Artikel, s Standard, t Einkauf).
     In der App heißt die Liste g-<Kennung>, und jede Kennung darin beginnt damit */
  const sendeL = new Map();
  const LK = { items: 'i', standard: 's', trips: 't' }, istL = b => buecher.get(b)?.art === 'liste';
  const listRef = p => {
    const [, c, b, rest] = /^(\w+)\/g-([^~]+)~?(.*)$/.exec(p), dort = () => c === 'lists' ? d0('buecher', b, 'rezepte', 'info') : d0('buecher', b, 'rezepte', LK[c] + '~' + rest);
    return {
      set: schreib(async d => {
        if (c !== 'lists') return inBuch(() => fs.setDoc(dort(), { ...d, k: LK[c] }))();
        const x = buecher.get(b); await inBuch(() => fs.setDoc(dort(), { k: 'info', bild: d.art || '' }))();
        if (x && x.von === user.uid && d.name && d.name !== x.name) await inBuch(() => fs.updateDoc(d0('buecher', b), { name: d.name }))();
      }),
      update: schreib(d => inBuch(() => fs.updateDoc(dort(), d))()), delete: schreib(() => inBuch(() => fs.deleteDoc(dort()))())
    };
  };
  const listDocs = c => { const l = []; for (const [b, x] of buecher) if (x.art === 'liste') { const m = rezepte.get(b) || new Map(), id = 'g-' + b;
    if (c === 'lists') l.push({ id, data: () => ({ name: x.name, t: x.t, g: x.mails.length, meins: x.von === user?.uid, ...(m.get('info')?.bild ? { art: m.get('info').bild } : {}) }) });
    else for (const [k, d] of m) if (d.k === LK[c]) l.push({ id: id + '~' + k.slice(2), data: () => { const { k: _, ...y } = d; return y } }) } return l };
  const buecher = new Map(), rezepte = new Map(), buchAbo = new Map(), bildBuch = new Map(), bildG = new Map(); let merk = {}, merkAbo = null, buecherDa = false, buecherAlt = false, sende = () => { };
  let wo = {}; try { wo = JSON.parse(lsHol('ek-wo')) || {} } catch { }
  /* Allein im Haushalt? „unser“ gehört immer zu zweit */
  let zahl = +lsHol('kz-pz') || 0;
  const zaehle = () => { if (HAUS === 'unser') return; fs.onSnapshot(fs.collection(store, ...basis(), 'zugang'), s => { if (s.metadata.fromCache || s.docs.length === zahl) return; zahl = s.docs.length; lsSetz('kz-pz', '' + zahl); dispatchEvent(new Event('kz-buch')) }, () => { }) };
  const inBuch = f => async (...a) => { for (let n = 0; ; n++) try { return await f(...a) } catch (e) { if (!NEIN(e)) throw e; if (n) throw { code: 'invalid_argument' }; await pause(1200); try { await user.getIdToken(true) } catch { } } };
  const privat = d => Object.fromEntries(Object.entries(d).filter(([k]) => k === 'fav' || k === 'last')), oeffentlich = d => Object.fromEntries(Object.entries(d).filter(([k]) => k !== 'fav' && k !== 'last' && k !== 'buch'));
  const rezeptRef = id => {
    const eigen = () => pfad('recipes/' + id), dort = b => d0('buecher', b, 'rezepte', id), notiere = async d => { const x = privat(d); if (Object.keys(x).length) await fs.setDoc(pfad('merk/' + id), x, { merge: true }) };
    return {
      set: schreib(async d => { const b = d.buch; if (!b) return fs.setDoc(eigen(), oeffentlichMit(d)); wo[id] = b; const alt = rezepte.get(b)?.get(id), g = d.img && (bildG.get(d.img) || (alt?.img === d.img && alt.bh ? { bh: alt.bh, bg: alt.bg } : null)); await inBuch(() => fs.setDoc(dort(b), { ...oeffentlich(d), bh: '', bg: 0, ...g, geaendert: Date.now() }))(); if (alt?.img && alt.img !== d.img) setTimeout(() => bildWeg(b, alt.img), 40000); if (d.fav || d.last || merk[id]) await notiere(d) }),
      update: schreib(async d => { const b = wo[id]; if (!b) return fs.updateDoc(eigen(), d); const o = oeffentlich(d); if (Object.keys(o).length) await inBuch(() => fs.updateDoc(dort(b), { ...o, geaendert: Date.now() }))(); await notiere(d) }),
      delete: schreib(async () => { const b = wo[id]; if (!b) return fs.deleteDoc(eigen()); const img = rezepte.get(b)?.get(id)?.img; await inBuch(() => fs.deleteDoc(dort(b)))(); if (img) setTimeout(() => bildWeg(b, img), 40000) })
    };
  };
  const oeffentlichMit = d => { const { buch, ...x } = d; return x };
  /* Bild eines gelöschten Rezepts entfernen, wenn es nach der Frist zum Rückgängigmachen niemand mehr braucht */
  const bildWeg = async (b, img) => { try { if (![...(rezepte.get(b)?.values() || [])].some(r => r.img === img)) await fs.deleteDoc(d0('buecher', b, 'bilder', img)) } catch { } };
  function buecherHoeren() {
    let mal = 0; const M = user.email.toLowerCase(), melde = () => { sendeL.forEach(f => f()); dispatchEvent(new Event('kz-buch')); sende() }, fertigB = () => { if (!buecherDa && [...buecher.keys()].every(b => rezepte.has(b))) buecherDa = true };
    setTimeout(() => { if (!buecherDa) { buecherDa = true; melde() } }, 5000);
    const los = () => fs.onSnapshot(fs.query(fs.collection(store, 'buecher'), fs.where('mails', 'array-contains', M)), s => {
      buecher.clear(); for (const d of s.docs) buecher.set(d.id, d.data());
      for (const [b, ab] of buchAbo) if (!buecher.has(b)) { ab(); buchAbo.delete(b); rezepte.delete(b) }
      for (const b of buecher.keys()) if (!buchAbo.has(b)) buchAbo.set(b, fs.onSnapshot(fs.collection(store, 'buecher', b, 'rezepte'), t => {
        const m = new Map(t.docs.map(d => [d.id, d.data()])); rezepte.set(b, m); for (const r of m.values()) if (r.img) bildBuch.set(r.img, b); fertigB(); melde();
      }, () => { buchAbo.delete(b); rezepte.set(b, new Map()); fertigB(); melde() }));
      if (buecher.size && !merkAbo) merkAbo = fs.onSnapshot(fs.collection(store, ...basis(), 'merk'), t => { merk = Object.fromEntries(t.docs.map(d => [d.id, d.data()])); sende() }, () => { });
      fertigB(); melde();
    }, e => { if (NEIN(e) && mal++ < 2) return setTimeout(los, 2500); if (NEIN(e)) buecherAlt = true; buecherDa = true; melde() });
    los();
  }
  const gemeinsam = () => { const l = []; wo = {}; for (const [b, m] of rezepte) if (!istL(b)) for (const [id, d] of m) { wo[id] = b; l.push({ id, data: () => ({ ...d, fav: !!merk[id]?.fav, last: merk[id]?.last || 0, buch: b }) }) } if (buecherDa) lsSetz('ek-wo', JSON.stringify(wo)); return l };

  const abfrage = (c, t = []) => c === 'recipes' ? { onSnapshot: (ok, no) => {
    let s0 = null; if (!buecherLaeuft) { buecherLaeuft = true; buecherHoeren(); zaehle() }
    sende = () => { if (s0 && buecherDa) ok({ metadata: s0.metadata, docs: [...s0.docs, ...gemeinsam()] }) };
    return abfrage1(c, t).onSnapshot(s => { s0 = s; if (s.metadata.fromCache && !buecherDa) ok(s); else sende() }, no);
  } } : LK[c] || c === 'lists' ? { orderBy: (k, r) => abfrage(c, [...t, fs.orderBy(k, r)]), limit: n => abfrage(c, [...t, fs.limit(n)]), onSnapshot: (ok, no) => {
    let s0 = null; const f = () => { if (s0 && buecherDa) ok({ metadata: s0.metadata, docs: [...s0.docs, ...listDocs(c)] }) }; sendeL.set(c, f);
    return abfrage1(c, t).onSnapshot(s => { s0 = s; f() }, no);
  } } : abfrage1(c, t);
  let buecherLaeuft = false;
  const abfrage1 = (c, t = []) => ({
    orderBy: (k, r) => abfrage(c, [...t, fs.orderBy(k, r)]), limit: n => abfrage(c, [...t, fs.limit(n)]),
    onSnapshot: (ok, no) => { let ab = null, aus = false, mal = 0; const los = () => { if (!aus) ab = fs.onSnapshot(fs.query(fs.collection(store, ...basis(), c), ...t), { includeMetadataChanges: true },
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
      if (!b) { await da; const w = bildBuch.get(id), s = await fs.getDoc(w ? d0('buecher', w, 'bilder', id) : pfad('bilder/' + id)); if (!s.exists()) return ''; const d = s.data(); b = new Blob([d.b.toUint8Array()], { type: d.art || 'image/jpeg' }); merke(id, b) }
      const u = URL.createObjectURL(b); url.set(id, u);
      document.querySelectorAll('img[src$="#' + CSS.escape(id) + '"]').forEach(i => i.src = u);
      return u;
    })().catch(() => '').finally(() => laeuft.delete(id)));
    return laeuft.get(id);
  }
  const bild = id => url.get(id) || (bildW(id), LEER + '#' + id);
  /* Datei speichern und im selben Schritt mitzählen. Ist die Grenze erreicht, wird nichts gespeichert */
  const mitZaehlen = (ziel, daten) => fs.runTransaction(store, async t => {
    const s = await t.get(zettel()), x = s.exists() ? s.data() : { name: 'Unser Haushalt', limit: MEIN, belegt: 0, t: Date.now() };
    if (x.belegt + daten.g > Math.min(x.limit, MEIN)) throw { code: 'voll' };
    if (s.exists()) t.update(zettel(), { belegt: x.belegt + daten.g }); else t.set(zettel(), { ...x, belegt: daten.g });
    t.set(ziel, daten);
  });
  const roh = async b => fs.Bytes.fromUint8Array(new Uint8Array(await b.arrayBuffer()));
  const assets = { upload: async (b, buch) => {
    if (!navigator.onLine) throw { code: 'unavailable' };
    if (b.size > 1000000) throw { code: 'too_large' };
    const id = 'b' + Date.now().toString(36) + Math.random().toString(36).slice(2, 7);
    try { await Promise.race([mitZaehlen(buch ? d0('buecher', buch, 'bilder', id) : pfad('bilder/' + id), { b: await roh(b), art: b.type || 'image/jpeg', g: b.size, t: Date.now(), ...(buch ? { haus: HAUS } : {}) }), new Promise((_, n) => setTimeout(() => n({ code: 'unavailable' }), 45000))]) } catch (e) { throw fehler(e) }
    if (buch) { bildBuch.set(id, buch); bildG.set(id, { bh: HAUS, bg: b.size }) } url.set(id, URL.createObjectURL(b)); merke(id, b); return { id, g: b.size };
  } };

  /* Bücher verwalten: Adressen und Name ändert, wer es angelegt hat. Rezepte ändern alle */
  const buch = {
    /* Gemeinsame Listen und was darin steht */
    listen: () => [...buecher].filter(([, x]) => x.art === 'liste').map(([id, x]) => ({ id, ...x, meins: x.von === user?.uid })),
    liste: () => [...buecher].filter(([, x]) => x.art !== 'liste').map(([id, x]) => ({ id, ...x, n: rezepte.get(id)?.size || 0, meins: x.von === user?.uid })).sort((a, b) => a.name.localeCompare(b.name, 'de')),
    get alt() { return buecherAlt }, get bereit() { return buecherDa }, get ich() { return (user?.email || '').toLowerCase() }, get haus() { return HAUS }, get solo() { return HAUS !== 'unser' && zahl < 2 },
    neu: (n, art) => netz(async () => { const b = zufall(), z = await fs.getDocs(fs.collection(store, ...basis(), 'zugang')), m = new Set([user.email.toLowerCase(), ...z.docs.map(d => (d.data().mail || '').toLowerCase()).filter(Boolean)]); await fs.setDoc(d0('buecher', b), { name: n, von: user.uid, haus: HAUS, mails: [...m].slice(0, 20), t: Date.now(), ...(art ? { art } : {}) }); return b })(),
    aendern: (b, d) => netz(() => fs.updateDoc(d0('buecher', b), d))(),
    /* alle aus dem eigenen Haushalt aufnehmen, die noch fehlen */
    dazuholen: b => netz(async () => { let m = [...buecher.get(b).mails], n = 0; for (const d of (await fs.getDocs(fs.collection(store, ...basis(), 'zugang'))).docs) { const x = (d.data().mail || '').toLowerCase(); if (!x || m.includes(x) || m.length >= 20) continue; m = [...m, x]; await fs.updateDoc(d0('buecher', b), { mails: m, dazu: { haus: HAUS, uid: d.id } }); n++ } return n })(),
    verlassen: b => netz(() => fs.updateDoc(d0('buecher', b), { mails: buecher.get(b).mails.filter(m => m !== user.email.toLowerCase()) }))(),
    /* Einladungslink zu einer Liste oder einem Buch. Ein noch gültiger wird wieder angezeigt, es gibt immer nur einen */
    linkNeu: b => netz(async () => {
      const x = buecher.get(b), l = (await fs.getDocs(fs.query(fs.collection(store, 'links'), fs.where('von', '==', user.uid)))).docs.filter(d => d.data().buch === b), g = l.find(d => d.data().bis > Date.now() + 1728e5);
      for (const d of l) if (d !== g) await fs.deleteDoc(d0('links', d.id)); if (g) return { url: adresse('b=' + g.id), schon: true };
      const c = zufall(); await fs.setDoc(d0('links', c), { buch: b, von: user.uid, vonName: ruf(user.displayName).split(' ')[0], name: x.name, art: x.art || 'buch', bis: Date.now() + 12096e5 }); return { url: adresse('b=' + c) };
    })(),
    linkZu: c => netz(() => fs.deleteDoc(d0('links', c)))(),
    linksWeg: async b => { try { for (const d of (await fs.getDocs(fs.query(fs.collection(store, 'links'), fs.where('von', '==', user.uid)))).docs) if (d.data().buch === b) await fs.deleteDoc(d0('links', d.id)) } catch (e) { if (!NEIN(e)) throw e } },
    /* Wer entfernt wird, soll mit einem alten Link nicht wieder hineinkommen */
    entfernen: (b, m) => netz(async () => { await buch.linksWeg(b); await fs.updateDoc(d0('buecher', b), { mails: buecher.get(b).mails.filter(x => x !== m) }) })(),
    einladung: async () => {
      const c = link()?.b; if (!c) return null; await da; if (!navigator.onLine) throw { code: 'offline' }; let s; try { s = await fs.getDocFromServer(d0('links', c)) } catch (e) { if (!NEIN(e)) throw { code: 'offline' } } linkWeg();
      const x = s?.exists() ? s.data() : null; if (!x || x.bis < Date.now()) throw { code: 'weg' }; for (let n = 0; !buecherDa && n < 24; n++) await pause(250); return { ...x, c, vonName: ruf(x.vonName), schon: buecher.has(x.buch) };
    },
    beitreten: x => netz(async () => { await fs.updateDoc(d0('buecher', x.buch), { mails: fs.arrayUnion(user.email.toLowerCase()), dazu: { haus: HAUS, uid: user.uid }, link: x.c }); for (let n = 0; !buecher.has(x.buch) && n < 40; n++) await pause(200) })(),
    aufloesen: b => netz(async () => { await buch.linksWeg(b); for (const c of ['rezepte', 'bilder']) for (const d of (await fs.getDocs(fs.collection(store, 'buecher', b, c))).docs) await fs.deleteDoc(d.ref); await fs.deleteDoc(d0('buecher', b)) })()
  };

  /* ---------- Rezeptseiten holen: über den kleinen Dienst bei Cloudflare ---------- */
  async function holen(adresse, signal) {
    if (!navigator.onLine) throw { code: 'offline' };
    await da; let a;
    try { a = await fetch(window.KZ_HOLER.replace(/\/+$/, '') + '/?h=' + HAUS + '&u=' + encodeURIComponent(adresse), { headers: { Authorization: 'Bearer ' + await user.getIdToken() }, signal }) } catch (e) { throw { code: signal?.aborted ? 'cancelled' : 'dienst' } }
    if (!a.ok) { let j = {}; try { j = await a.json() } catch { } throw { code: j.fehler || 'dienst', status: j.status } }
    return a;
  }

  /* ---------- Belegter Speicher: Anzahl und Größe aller Bilder, von Firebase zusammengezählt ---------- */
  async function platz() {
    await da;
    const c = fs.collection(store, ...basis(), 'bilder'), z = async () => { const [a, b] = await Promise.all([fs.getAggregateFromServer(c, { n: fs.count(), g: fs.sum('g') }), fs.getCountFromServer(fs.query(c, fs.where('g', '>', 0)))]); return { ...a.data(), mit: b.data().count } };
    let x = await z();
    /* Bilder aus der ersten Fassung kennen ihre Größe noch nicht: einmal nachtragen */
    if (x.mit < x.n) { for (const d of (await fs.getDocs(c)).docs) if (!(d.data().g > 0)) await fs.updateDoc(d.ref, { g: d.data().b.toUint8Array().length }); x = await z() }
    let y = { n: 0, g: 0 }; try { y = (await fs.getAggregateFromServer(fs.collection(store, ...basis(), 'geteilt'), { n: fs.count(), g: fs.sum('g') })).data() } catch { }
    let limit = HAUS === 'unser' ? MEIN : GAST; let bg = 0; for (const m of rezepte.values()) for (const r of m.values()) if (r.bh === HAUS) bg += r.bg || 0; const g = x.g + (y.g || 0) + bg;
    /* Zählstelle berichtigen, falls Bilder gelöscht wurden oder früher nicht mitgezählt waren */
    try { const s = await fs.getDocFromServer(zettel()); if (s.exists()) { const z = s.data(); limit = Math.min(z.limit, MEIN); lsSetz('kz-hname', z.name || ''); if (z.belegt !== g && buecherDa) await fs.updateDoc(zettel(), { belegt: g }) } } catch { }
    return { n: x.n, g, limit, teil: y.n || 0, buch: bg };
  }
  /* Bilder löschen, die in keinem Rezept mehr stehen. Neuere als eine Woche bleiben, sie könnten noch unterwegs sein */
  async function raeumen(benutzt) {
    await da; let n = 0, g = 0;
    for (const d of (await fs.getDocs(fs.collection(store, ...basis(), 'bilder'))).docs) if (!benutzt.has(d.id) && Date.now() - (d.data().t || 0) > 6048e5) { await fs.deleteDoc(d.ref); n++; g += d.data().g || 0 }
    return { n, g };
  }

  /* ---------- Haushalte, Einladungen, geteilte Rezepte ---------- */
  const adresse = q => location.origin + location.pathname.replace(/index\.html$/, '') + '?' + q;
  const netz = f => async (...a) => { await da; if (!navigator.onLine) throw { code: 'offline' }; try { return await f(...a) } catch (e) { throw ['voll', 'platz', 'besetzt', 'offen', 'weg', 'offline'].includes(e?.code) ? e : { code: NEIN(e) ? 'regeln' : 'fehler', e } } };
  const zusage = async () => { const h = (await fs.getDocs(fs.collection(store, 'haushalte'))).docs.map(d => ({ id: d.id, ...d.data() })), e = (await fs.getDocs(fs.collection(store, 'einladungen'))).docs.map(d => ({ id: d.id, ...d.data() })).filter(x => !x.genutzt && x.bis > Date.now()); return { h, e, summe: h.reduce((a, x) => a + (x.limit || 0), 0) + (h.some(x => x.id === 'unser') ? 0 : MEIN) + e.filter(x => x.art === 'neu').reduce((a, x) => a + (x.limit || 0), 0) } };
  /* Haushalte, die noch auf einen Link für eine gewünschte Person warten */
  const wartend = async ({ h, e }) => { for (const x of h) if (x.wunsch) { let l = []; try { l = (await fs.getDocs(fs.collection(store, 'haushalte', x.id, 'zugang'))).docs.map(d => (d.data().mail || '').toLowerCase()) } catch { } x.wartet = !l.includes(x.wunsch); x.link = e.some(y => y.haus === x.id) } return h.filter(x => x.wartet && !x.link).length };
  const haus = {
    get id() { return HAUS },
    stand: netz(async () => {
      const n = await holeNutzer(); if (altRegeln) return { alt: true };
      const [s, z] = await Promise.all([fs.getDocFromServer(zettel()), fs.getDocs(fs.collection(store, ...basis(), 'zugang'))]); let chef = false, warten = 0;
      try {
        const l = await fs.getDocs(fs.collection(store, 'haushalte')); chef = true;
        if (l.docs.some(d => d.data().wunsch)) warten = await wartend(await zusage());
        // Ältere Haushalte hatten eine höhere Grenze
        for (const d of l.docs) if (d.data().limit > MEIN) await fs.updateDoc(d0('haushalte', d.id), { limit: MEIN });
      } catch { }
      const name = s.data()?.name || 'Unser Haushalt'; lsSetz('kz-hname', name);
      return { name, chef, warten, weg: chef || HAUS === 'unser' || s.data()?.inhaber === user.uid, ich: user.uid, personen: z.docs.map(d => ({ id: d.id, name: ruf(d.data().name), mail: d.data().mail, t: d.data().t })), alle: Object.entries(n?.alle || {}).filter(([k]) => k !== HAUS) };
    }),
    /* nur mit der ersten Adresse aus den Firebase-Regeln. art: „neu“ = eigener Haushalt, „haushalt“ = kommt zu h dazu */
    einladen: netz(async (art, h = HAUS) => {
      if (art === 'neu' && (await zusage()).summe + GAST > HART) throw { code: 'platz' };
      const c = zufall(), name = (await fs.getDocFromServer(d0('haushalte', h))).data()?.name || '';
      await fs.setDoc(d0('einladungen', c), { art, von: user.uid, vonName: ruf(user.displayName).split(' ')[0], name, genutzt: '', bis: Date.now() + 12096e5, ...(art === 'neu' ? { limit: GAST } : { haus: h }) });
      return adresse('e=' + c);
    }),
    alle: netz(async () => { const z = await zusage(); await wartend(z); return { ...z, hart: HART, max: MEIN } }), zurueck: netz(c => fs.deleteDoc(d0('einladungen', c))),
    umbenennen: netz(async n => { await fs.updateDoc(zettel(), { name: n }); await fs.setDoc(d0('nutzer', user.uid), { haus: HAUS, alle: { [HAUS]: n } }, { merge: true }); lsSetz('kz-hname', n) }),
    grenze: netz((h, n) => fs.updateDoc(d0('haushalte', h), { limit: n })),
    entfernen: netz((id, h = HAUS) => fs.deleteDoc(d0('haushalte', h, 'zugang', id))),
    personen: netz(async h => (await fs.getDocs(fs.collection(store, 'haushalte', h, 'zugang'))).docs.map(d => ({ id: d.id, name: ruf(d.data().name) || d.data().mail || 'Ohne Namen', mail: d.data().mail || '', ich: d.id === user.uid }))),
    /* Verlassenen Haushalt samt Inhalt löschen. Geht nur, wenn niemand mehr dazugehört */
    loeschen: netz(async (h, samml) => {
      if (h === 'unser' || h === HAUS) throw { code: 'weg' };
      for (const e of (await zusage()).e) if (e.haus === h) await fs.deleteDoc(d0('einladungen', e.id));
      if ((await fs.getDocs(fs.collection(store, 'haushalte', h, 'zugang'))).docs.length) throw { code: 'besetzt' };
      await fs.updateDoc(d0('haushalte', h), { zu: true });
      for (const c of samml) { const l = (await fs.getDocs(fs.collection(store, 'haushalte', h, c))).docs; for (let i = 0; i < l.length; i += 20) await Promise.all(l.slice(i, i + 20).map(d => fs.deleteDoc(d0('haushalte', h, c, d.id)))) }
      await fs.deleteDoc(d0('haushalte', h));
    }),
    wechseln: netz(async h => { if (offen()) throw { code: 'offen' }; await fs.setDoc(d0('nutzer', user.uid), { haus: h, alle: { [HAUS]: lsHol('kz-hname') || 'Unser Haushalt' } }, { merge: true }); setzeHaus(h); leeren(); location.reload() }),
    teilen: netz(async (r, b) => {
      const c = zufall(), d = { r: JSON.stringify(r), titel: r.title, von: ruf(user.displayName).split(' ')[0], g: b ? b.size : 0, bis: Date.now() + 5184e6, t: Date.now() };
      if (b) await mitZaehlen(pfad('geteilt/' + c), { ...d, b: await roh(b), art: b.type || 'image/jpeg' }); else await fs.setDoc(pfad('geteilt/' + c), d);
      return adresse('r=' + HAUS + '.' + c);
    }),
    /* Über ein gemeinsames Rezeptbuch in den angebotenen Haushalt ziehen. mit: eigene Rezepte und Listen dorthin kopieren */
    zusammen: netz(async (b, mit) => {
      if (offen()) throw { code: 'offen' }; const x = buecher.get(b), h = x?.ziel, alt = HAUS; if (!h || h === alt) throw { code: 'weg' };
      const z = d0('haushalte', h, 'zugang', user.uid); if (!(await fs.getDocFromServer(z)).exists()) await fs.setDoc(z, { name: ruf(user.displayName) || user.email, mail: user.email || '', buch: b, alt, t: Date.now() });
      await fs.setDoc(d0('nutzer', user.uid), { haus: h, alle: { [alt]: lsHol('kz-hname') || 'Unser Haushalt', [h]: x.zielName || '' } }, { merge: true });
      if (mit) lsSetz('kz-umzug', alt); lsSetz('kz-hname', x.zielName || ''); setzeHaus(h); leeren(); location.reload();
    }),
    /* Kopiert aus dem alten Haushalt, was im neuen fehlt. Der alte bleibt unverändert. Lässt sich beliebig oft wiederholen */
    async umzug(sag) {
      const alt = lsHol('kz-umzug'); if (!alt || alt === HAUS) return null; await da; if (!navigator.onLine) throw { code: 'offline' };
      const hol = async (h, c) => (await fs.getDocs(fs.collection(store, 'haushalte', h, c))).docs.map(d => [d.id, d.data()]), neuId = {}; let n = 0, voll = 0;
      for (const c of ['cats', 'labels', 'lists', 'standard', 'recipes', 'menus', 'items']) {
        const da2 = new Map(await hol(HAUS, c)), l = (await hol(alt, c)).filter(([, d]) => c !== 'items' || !d.done); let k = 0;
        for (let [id, d] of l) {
          if (c === 'recipes') { if (++k % 5 === 1) sag?.(k + ' von ' + l.length);
            const g = [...da2].find(([, x]) => x.title === d.title); if (g) { neuId[id] = g[0]; continue }
            if (da2.has(id)) { neuId[id] = 'r' + zufall().slice(0, 12); id = neuId[id] }
            if (d.img) { try { const s = await fs.getDoc(d0('haushalte', alt, 'bilder', d.img)), q = s.exists() ? s.data() : null; d = { ...d, img: q ? (await assets.upload(new Blob([q.b.toUint8Array()], { type: q.art }))).id : null } } catch (e) { if (e?.code !== 'voll') throw e; voll++; d = { ...d, img: null } } }
          }
          if (c === 'menus') d = { ...d, parts: (d.parts || []).map(p => neuId[p.id] ? { ...p, id: neuId[p.id] } : p) };
          if (da2.has(id)) continue;
          await fs.setDoc(d0('haushalte', HAUS, c, id), d); if (c === 'recipes' || c === 'menus') n++;
        }
      }
      try { localStorage.removeItem('kz-umzug') } catch { } return { n, voll };
    },
    /* Rezept aus einem Link, der gerade geöffnet wurde. null: es gibt keinen */
    geteilt: async () => {
      const l = link()?.r; if (!l) return null; await da; if (!navigator.onLine) throw { code: 'offline' };
      const [h, c] = l.split('.'); let s; try { s = await fs.getDocFromServer(d0('haushalte', h, 'geteilt', c)) } catch (e) { if (!NEIN(e)) throw { code: 'offline' } } linkWeg();
      if (!s?.exists()) throw { code: 'weg' }; const lies = d => ({ r: JSON.parse(d.r), von: ruf(d.von), bild: d.b ? new Blob([d.b.toUint8Array()], { type: d.art }) : null }), x = lies(s.data()), m = x.r.mehrere;
      if (!Array.isArray(m)) return x;
      const al = await Promise.all(m.slice(0, 30).filter(i => /^[\w-]{20,40}$/.test(i)).map(async i => { try { const y = await fs.getDocFromServer(d0('haushalte', h, 'geteilt', i)); return y.exists() ? { ...lies(y.data()), k: m.indexOf(i) } : null } catch { return null } })), liste = al.filter(Boolean);
      const menu = x.r.menu && typeof x.r.menu === 'object' ? x.r.menu : null; if (!liste.length && (al.length || !menu)) throw { code: 'weg' }; return { liste, menu, von: x.von, fehlt: al.length - liste.length };
    }
  };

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
      let a; try { a = await fetch(window.KZ_HOLER.replace(/\/+$/, '') + '/?timer=1&h=' + HAUS, { headers: { Authorization: 'Bearer ' + await user.getIdToken(), ...(daten ? { 'Content-Type': 'application/json' } : {}) }, ...(daten ? { method: 'POST', body: JSON.stringify(daten), keepalive: true } : {}) }) } catch { throw { code: 'dienst' } }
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
    try { await caches.delete('kz-timer'); for (const k of Object.keys(localStorage)) if (k.startsWith('ek-') || k === 'kz-haus' || k === 'kz-hname') localStorage.removeItem(k); await caches.delete(BILDER) } catch { }
    location.reload();
  }
  addEventListener('beforeinstallprompt', e => { e.preventDefault(); install = e; dispatchEvent(new Event('kz-install')) });
  addEventListener('appinstalled', () => { install = null; dispatchEvent(new Event('kz-install')) });
  if ('serviceWorker' in navigator) navigator.serviceWorker.register('sw.js').catch(() => { });
  try { navigator.storage?.persist?.() } catch { }
  return {
    use: async n => n === 'db' ? (await da, db) : n === 'assets' ? (await da, assets) : null,
    holen: window.KZ_HOLER ? holen : null, platz, raeumen, haus, buch, melden, bild, bildW, abmelden, wer: () => user?.email || '', verlauf,
    /* iPhone und iPad im Browser: Dort gibt es keinen Knopf zum Installieren, nur den Weg über „Teilen“ */
    apfel: (/iPhone|iPad|iPod/.test(navigator.userAgent) || navigator.platform === 'MacIntel' && navigator.maxTouchPoints > 1) && !navigator.standalone && !matchMedia('(display-mode: standalone)').matches,
    installierbar: () => !!install, installieren: async () => { const e = install; if (!e) return; install = null; e.prompt(); await e.userChoice; dispatchEvent(new Event('kz-install')) }
  };
})();
