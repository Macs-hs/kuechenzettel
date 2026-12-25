/* Liest ein Rezept aus einer Webseite. Grundlage sind die Rezeptangaben, die viele Seiten für Suchmaschinen mitliefern (schema.org).
   Es wird nichts geraten: Was nicht dasteht, bleibt leer. */
window.KZ_REZEPT = (html, adresse) => {
  const doc = new DOMParser().parseFromString(html, 'text/html');
  const liste = x => x == null ? [] : Array.isArray(x) ? x : [x];
  const klar = x => { let s = String(x ?? ''); for (let i = 0; i < 2 && /<[a-z\/!]|&[a-z#0-9]+;/i.test(s); i++) s = new DOMParser().parseFromString(s.replace(/<(br|\/p|\/li|\/div|\/h\d)\b[^>]*>/gi, '\n'), 'text/html').body.textContent; return s.replace(/[\u00ad\u200b\ufeff]/g, '').replace(/[^\S\n]+/g, ' ').replace(/ *\n */g, '\n').trim() };
  const zeile = x => klar(x).replace(/\s+/g, ' ').trim();
  const artIst = (o, n) => liste(o?.['@type']).some(t => String(t).replace(/^.*[/:]/, '').toLowerCase() === n);

  /* ---------- Rezept finden ---------- */
  const funde = [];
  const suche = (x, t = 0) => { if (!x || typeof x !== 'object' || t > 8) return; if (Array.isArray(x)) return x.forEach(y => suche(y, t + 1)); if (artIst(x, 'recipe')) funde.push(x); for (const v of Object.values(x)) if (v && typeof v === 'object') suche(v, t + 1) };
  for (const s of doc.querySelectorAll('script[type*="ld+json" i]')) {
    const t = s.textContent.replace(/^\s*(<!--|\/\*\s*<!\[CDATA\[\s*\*\/|<!\[CDATA\[)/, '').replace(/(-->|\/\*\s*\]\]>\s*\*\/|\]\]>)\s*$/, '').trim().replace(/;$/, '');
    for (const v of [t, t.replace(/"(?:[^"\\]|\\[^])*"/g, x => x.replace(/\r?\n/g, '\\n').replace(/[\u0000-\u001f]/g, ' '))]) try { suche(JSON.parse(v)); break } catch { }
  }
  const zutatenVon = r => liste(r.recipeIngredient ?? r.ingredients).flatMap(z => klar(typeof z === 'object' ? z?.name : z).split('\n')).map(z => z.replace(/^[-•*▢☐]\s*/, '').trim()).filter(Boolean);
  let r = funde.sort((a, b) => zutatenVon(b).length - zutatenVon(a).length)[0];
  if (!r || !zutatenVon(r).length) {
    /* ältere Seiten: dieselben Angaben direkt im Text ausgezeichnet */
    const b = doc.querySelector('[itemtype*="schema.org/Recipe" i]'), alle = n => b ? [...b.querySelectorAll(`[itemprop~="${n}"]`)] : [], w = e => e && (e.getAttribute('content') || e.getAttribute('datetime') || e.textContent), z = [...alle('recipeIngredient'), ...alle('ingredients')].map(w);
    if (!z.length) return null;
    const an = alle('recipeInstructions');
    r = { name: w(alle('name')[0]), recipeIngredient: z, recipeInstructions: an.length > 1 ? an.map(w) : an[0]?.innerHTML, recipeYield: w(alle('recipeYield')[0]), prepTime: w(alle('prepTime')[0]), cookTime: w(alle('cookTime')[0]), totalTime: w(alle('totalTime')[0]), recipeCategory: w(alle('recipeCategory')[0]), image: alle('image').map(e => e.getAttribute('src') || e.getAttribute('content') || e.getAttribute('href')).find(Boolean) };
  }

  /* ---------- Zutaten ---------- */
  const ZAHL = '(?:\\d+\\s*[½¼¾⅓⅔⅛]|\\d+\\s+\\d+\\s*/\\s*\\d+|\\d+\\s*/\\s*\\d+|\\d+(?:[.,]\\d+)?|[½¼¾⅓⅔⅛])';
  const EINHEIT = 'kg|g|gr|gramm|mg|ml|cl|dl|l|liter|el|esslöffel|tl|teelöffel|msp|messerspitzen?|prisen?|pck|pckg|pkt|pkg|packung(?:en)?|päckchen|pack|dosen?|flaschen?|bund|stück|stk|st|becher|gläser|glas|beutel|netze?|tüten?|zehen?|scheiben?|würfel|tafeln?|tassen?|köpfe|kopf|zweige?|blatt|blätter|stiele?|stangen?|handvoll|spritzer|schuss|tropfen|cm|kugeln?|portion(?:en)?|rollen?|cups?|tbsp|tsp|oz|lb';
  const MENGE = new RegExp('^((?:ca\\.?\\s*|etwa\\s*)?' + ZAHL + '(?:\\s*(?:[-–—]|bis)\\s*' + ZAHL + ')?(?:\\s*(?:gehäufte|gestrichene|geh\\.|gestr\\.)?\\s*(?:' + EINHEIT + ')(?:\\((?:n|en|e|er)\\))?(?:\\.|(?![\\p{L}\\d])))?)\\s*(.*)$', 'iu');
  const groß = s => s.charAt(0).toUpperCase() + s.slice(1);
  const zahlen = q => q.replace(/(\d)[.](\d{3})(?=\s*(g|gr|gramm|ml)\b)/i, (m, a, b) => a === '0' ? m : a + b).replace(/(\d)\.(\d)/g, '$1,$2').replace(/(\d+,\d*?[1-9])0+(?!\d)|(\d+),0+(?!\d)/g, (m, a, b) => a || b).replace(/\s*(?:[–—-]|bis)\s*(?=[\d½¼¾⅓⅔⅛])/g, '-').replace(/\s*\/\s*/g, '/').replace(/\((?:n|en|e|er)\)/g, '').replace(/(\d)\s*(kg|g|ml|l)\b/gi, '$1 $2').replace(/\bgramm\b|\bgr\b/gi, 'g').replace(/\besslöffel\b/gi, 'EL').replace(/\bteelöffel\b/gi, 'TL').replace(/\s+/g, ' ').trim();
  const zutat = t => {
    t = t.replace(/\s+/g, ' ').replace(/\s+([,.)])/g, '$1').trim();
    const m = MENGE.exec(t);
    if (m && m[2] && !/^[%°]/.test(m[2])) return { qty: zahlen(m[1]), name: groß(m[2].replace(/^[,:]\s*/, '')) };
    return { qty: '', name: groß(t.replace(/^(n\.\s?b\.|nach belieben|etwas)\s+(.+)$/i, (x, a, b) => b + ' (' + (/^etwas/i.test(a) ? 'etwas' : 'nach Belieben') + ')')) };
  };
  let zutaten = zutatenVon(r).map(t => /^[^\d]{2,60}:$/.test(t) ? { head: true, qty: '', name: t.replace(/:$/, '') } : zutat(t)).filter(z => z.name);
  /* Zwischenüberschriften wie „Teig“ stehen nur im sichtbaren Teil. Übernehmen, wenn die Anzahl genau passt */
  if (!zutaten.some(z => z.head)) for (const karte of doc.querySelectorAll('.wprm-recipe-ingredients-container, .tasty-recipes-ingredients, .mv-create-ingredients')) {
    const plan = []; for (const e of karte.querySelectorAll('.wprm-recipe-group-name, h3, h4, li')) if (e.tagName === 'LI') plan.push(null); else if (!/^zutaten\b/i.test(zeile(e.textContent)) && zeile(e.textContent)) plan.push(zeile(e.textContent).replace(/:$/, '').slice(0, 60));
    if (plan.some(Boolean) && plan.filter(x => x === null).length === zutaten.length) { let i = 0; zutaten = plan.map(p => p === null ? zutaten[i++] : { head: true, qty: '', name: p }); break }
  }

  /* ---------- Schritte ---------- */
  const teile = s => klar(s).split(/\n+/).map(x => x.replace(/^(?:schritt\s*)?\d{1,2}\s*[.):]\s+(?=\S)/i, '').trim()).filter(x => x && !/^(zubereitung|schritt\s*\d+)\s*:?$/i.test(x));
  const schritt = (x, t = 0) => {
    if (x == null || t > 5) return [];
    if (typeof x !== 'object') return teile(x);
    if (Array.isArray(x)) return x.flatMap(y => schritt(y, t + 1));
    if (x.itemListElement) { const l = schritt(liste(x.itemListElement), t + 1), n = zeile(x.name).replace(/:$/, ''); if (l.length && n && artIst(x, 'howtosection') && !/^zubereitung$/i.test(n)) l[0] = n + ': ' + l[0]; return l }
    if (x.item) return schritt(x.item, t + 1);
    return teile(x.text || x.description || x.name || '');
  };
  let schritte = schritt(r.recipeInstructions).slice(0, 60);
  /* Ein einziger langer Absatz: an Satzenden in lesbare Stücke teilen, der Wortlaut bleibt */
  if (schritte.length === 1 && schritte[0].length > 420) {
    const s = schritte[0].match(/.+?(?:(?<!\b(?:ca|min|std|bzw|evtl|ggf|geh|gestr|z|b|d|h|u|a|nr|max|inkl|sek|mind|\d))[.!?](?=\s+[A-ZÄÖÜ])|$)/giu)?.map(x => x.trim()).filter(Boolean) || schritte;
    const neu = []; for (const x of s) if (neu.length && (neu.at(-1) + x).length < 240) neu[neu.length - 1] += ' ' + x; else neu.push(x); schritte = neu;
  }

  /* ---------- Zeiten, Portionen, Ofen ---------- */
  const zeit = x => { const s = zeile(x), m = /^P(?:(\d+(?:[.,]\d+)?)D)?(?:T(?:(\d+(?:[.,]\d+)?)H)?(?:(\d+(?:[.,]\d+)?)M)?(?:(\d+(?:[.,]\d+)?)S)?)?$/i.exec(s), n = v => +String(v || 0).replace(',', '.'); if (m) return Math.round(n(m[1]) * 1440 + n(m[2]) * 60 + n(m[3]) + n(m[4]) / 60); const h = /(\d+(?:[.,]\d+)?)\s*(?:h|std|stunde)/i.exec(s), i = /(\d+)\s*min/i.exec(s); return h || i ? Math.round(n(h?.[1]) * 60 + n(i?.[1])) : 0 };
  const prep = zeit(r.prepTime), cook = zeit(r.cookTime), ges = zeit(r.totalTime), nurGes = !prep && !cook && ges > 0;
  const menge = liste(r.recipeYield ?? r.yield).map(zeile).sort((a, b) => /[a-z]/i.test(b) - /[a-z]/i.test(a)), y = menge.find(x => /\d/.test(x)) || '', port = Math.min(99, parseInt(/\d+/.exec(y)?.[0] || 0, 10)), einheit = y.replace(/^[^\d]*\d+(?:\s*[-–]\s*\d+)?\s*/, '');
  const alles = schritte.join('\n'), OU = '(?:Ober[-\\s]*(?:\\/|und|u\\.)?[-\\s]*Unterhitze|O\\s*\\/\\s*U(?:-?Hitze)?)', UM = '(?:Umluft|Heißluft)', GR = '(\\d{2,3})\\s*(?:°\\s*C?|Grad(?:\\s*Celsius)?)', vorn = m => new RegExp(GR + '\\s*\\(?\\s*' + m, 'i').exec(alles)?.[1], hint = m => new RegExp(m + '\\s*[:(]?\\s*(?:bei\\s*|auf\\s*)?' + GR, 'i').exec(alles)?.[1];
  const v = [vorn(OU), vorn(UM)], h = [hint(OU), hint(UM)], ofen = h.filter(Boolean).length > v.filter(Boolean).length ? h : v;

  /* ---------- Einordnung ---------- */
  const titel = zeile(r.name) || zeile(doc.querySelector('meta[property="og:title"]')?.content) || zeile(doc.title), kat = liste(r.recipeCategory).map(zeile).join(', '), worte = liste(r.keywords).flatMap(k => zeile(k).split(/\s*,\s*/)).map(k => k.toLowerCase());
  const GRUPPEN = [['Kuchen & Gebäck', /kuchen|gebäck|torte|\bbrot|brot\b|brötchen|plätzchen|kekse?\b|cookie|muffin|backen|backware|waffel|bread|cake/i], ['Frühstück', /frühstück|breakfast|müsli|porridge/i], ['Nachtisch', /dessert|nachtisch|nachspeise|süßspeise/i], ['Getränke', /getränk|drink|smoothie|cocktail|punsch|limonade/i], ['Snack', /snack|fingerfood|knabber/i], ['Abendessen', /abendessen|abendbrot|dinner/i], ['Mittagessen', /hauptgericht|hauptspeise|mittag|main|lunch|eintopf|auflauf|suppe|pasta|nudel/i]];
  let gruppe = ''; for (const t of [kat, titel]) { gruppe = GRUPPEN.find(([, x]) => x.test(t))?.[0] || ''; if (gruppe) break }
  const diaet = liste(r.suitableForDiet).join(' ') + ' ' + worte.filter(w => /^(vegan|vegetarisch)e?s?( rezepte?)?$/.test(w)).join(' ') + ' ' + titel;
  const ern = /vegan(?!isch)/i.test(diaet) ? 'vegan' : /vegetari/i.test(diaet) ? 'veg' : '';
  const abs = u => { if (!zeile(u)) return ''; try { const x = new URL(zeile(u), adresse); return /^https?:$/.test(x.protocol) ? x.href : '' } catch { return '' } };
  const bilder = liste(r.image).flatMap(i => typeof i === 'string' ? [{ u: i, w: 0 }] : liste(i?.url || i?.contentUrl || i?.['@id']).map(u => ({ u, w: parseInt(i.width?.value ?? i.width, 10) || 0 })));
  const bild = abs(bilder.sort((a, b) => b.w - a.w)[0]?.u || '') || (x => x ? abs(x) : '')(doc.querySelector('meta[property="og:image"]')?.content);

  return { title: titel.slice(0, 120), portions: port, einheit: /^(portion|person|serving|pers\b|p\.)/i.test(einheit) ? '' : port && einheit ? y.slice(0, 60) : '', ings: zutaten.slice(0, 100), steps: schritte, prep: nurGes ? ges : prep, cook, wait: nurGes ? 0 : Math.max(0, ges - prep - cook), nurGes, heat: +ofen[0] || 0, fan: +ofen[1] || 0, gruppe, diet: ern, bild };
};
/* Seite als Text, mit der Zeichenkodierung, die sie selbst angibt */
window.KZ_TEXT = async a => {
  const b = await a.arrayBuffer(), art = /charset=["']?([\w-]+)/i, kopf = new TextDecoder('latin1').decode(b.slice(0, 4096)), c = art.exec(a.headers.get('content-type') || '')?.[1] || art.exec(kopf)?.[1] || 'utf-8';
  try { return new TextDecoder(c).decode(b) } catch { return new TextDecoder().decode(b) }
};
