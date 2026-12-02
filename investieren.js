// =====================================================================
// Investieren – Watchlists, technische und fundamentale Analyse, Vergleich
//
// WICHTIG: reines Analysewerkzeug. Es gibt KEINE Order-Funktion und keine
// Verbindung zu einem Depot oder Broker – die App kann nur Daten lesen.
//
// Aufbau: Rechenlogik in analyse.js, Datenabruf in marktdaten.js,
// Kursdiagramm in kursdiagramm.js. Hier steht nur die Oberfläche.
// =====================================================================

'use strict';

const ZEITRAUM_MONATE = { '1M': 1, '3M': 3, '6M': 6, '1J': 12, '2J': 24, '5J': 60, Max: Infinity };
const WERT_ART_NAMEN = { aktie: 'Aktie', etf: 'ETF/Fonds', krypto: 'Krypto', rohstoff: 'Rohstoff', devisen: 'Devisen', sonstiges: 'Sonstiges' };
const QUELLEN_NAMEN = { twelvedata: 'Aktien, ETFs, Gold/Silber (Twelve Data)', alphavantage: 'Aktien USA (Alpha Vantage)', coingecko: 'Kryptowährungen (CoinGecko)', ezb: 'Devisen (EZB)', csv: 'Eigene CSV-Datei' };
const US_BOERSEN = ['XNYS', 'XNGS', 'XNAS', 'XNCM', 'XNMS', 'XASE', 'ARCX', 'BATS', 'IEXG'];
const DEVISEN = { USD: 'US-Dollar', CHF: 'Schweizer Franken', GBP: 'Britisches Pfund', JPY: 'Japanischer Yen', CNY: 'Chinesischer Yuan',
  CAD: 'Kanadischer Dollar', AUD: 'Australischer Dollar', SEK: 'Schwedische Krone', NOK: 'Norwegische Krone', DKK: 'Dänische Krone',
  PLN: 'Polnischer Złoty', CZK: 'Tschechische Krone', HUF: 'Ungarischer Forint', TRY: 'Türkische Lira', INR: 'Indische Rupie',
  KRW: 'Südkoreanischer Won', HKD: 'Hongkong-Dollar', SGD: 'Singapur-Dollar', BRL: 'Brasilianischer Real', MXN: 'Mexikanischer Peso',
  ZAR: 'Südafrikanischer Rand', NZD: 'Neuseeland-Dollar' };

const inv = () => daten.investieren;
const tageProJahr = (wert) => (wert.art === 'krypto' ? 365 : 252);

function aktiveListe() {
  return daten.watchlists.find((l) => l.id === inv().listeId) || daten.watchlists[0] || null;
}
function aktiverWert() {
  const l = aktiveListe();
  if (!l || !l.werte.length) return null;
  return l.werte.find((w) => w.id === inv().wertId) || l.werte[0];
}
const findeWert = (id) => { for (const l of daten.watchlists) { const w = l.werte.find((x) => x.id === id); if (w) return w; } return null; };

function aktiverInvestierenReiter() {
  const [bereich, reiter] = location.hash.replace(/^#\/?/, '').split('/');
  if (bereich !== 'investieren') return null;
  return REITER.investieren.includes(reiter) ? reiter : 'watchlists';
}

// ---------------------------------------------------------------------
// Formatierung
// ---------------------------------------------------------------------

function prozentMitVorzeichen(x, stellen = 1) {
  if (x === null || x === undefined || !Number.isFinite(x)) return el('span', { class: 'leise', text: '–' });
  const text = `${x > 0 ? '+' : x < 0 ? '−' : '±'}${kursText(Math.abs(x), stellen)} %`;
  return el('span', { class: x > 0 ? 'positiv' : x < 0 ? 'negativ' : '', text });
}
const zahlOderStrich = (x, stellen = 2, einheit = '') => (x === null || x === undefined || !Number.isFinite(x) ? '–' : `${kursText(x, stellen)}${einheit}`);

function mioText(x, waehrung = '') {
  if (x === null || x === undefined || !Number.isFinite(x)) return '–';
  const a = Math.abs(x);
  const text = a >= 1000 ? `${kursText(x / 1000, 1)} Mrd.` : `${kursText(x, a >= 100 ? 0 : 1)} Mio.`;
  return `${text}${waehrung ? ` ${waehrung}` : ''}`;
}

const STUFEN = { gut: ['✓', 'solide'], mittel: ['●', 'mittel'], schwach: ['!', 'schwach'] };
function einstufungMarke(stufe) {
  if (!stufe) return el('span', { class: 'leise', text: '–' });
  const [symbol, text] = STUFEN[stufe];
  return el('span', { class: `einstufung ${stufe}` }, [el('i', { text: symbol, 'aria-hidden': 'true' }), text]);
}
const RICHTUNGEN = { positiv: ['▲', 'positiv'], negativ: ['▼', 'negativ'], neutral: ['●', 'neutral'] };
function richtungMarke(richtung) {
  const [symbol, text] = RICHTUNGEN[richtung];
  return el('span', { class: `signal-marke ${richtung}` }, [el('i', { text: symbol, 'aria-hidden': 'true' }), text]);
}

function zeitpunktKurz(iso) {
  if (!iso) return '–';
  const d = new Date(iso);
  const heute = new Date();
  const uhr = `${String(d.getHours()).padStart(2, '0')}:${String(d.getMinutes()).padStart(2, '0')}`;
  if (d.toDateString() === heute.toDateString()) return `heute ${uhr}`;
  return `${String(d.getDate()).padStart(2, '0')}.${String(d.getMonth() + 1).padStart(2, '0')}.${d.getFullYear()} ${uhr}`;
}

// Betrag zwischen zwei Währungen umrechnen (über Euro, EZB-Kurse); null, wenn unbekannt
function umrechnen(betrag, von, nach) {
  if (!von || !nach || von === nach) return betrag;
  const euro = inEuro(betrag, von);
  if (euro === null) return null;
  if (nach === 'EUR') return euro;
  const k = gespeicherteWechselkurse();
  let w = nach, faktor = 1;
  if (UNTEREINHEITEN[w]) [w, faktor] = UNTEREINHEITEN[w];
  return k && k.kurse[w] ? euro * k.kurse[w] * faktor : null;
}

// ---------------------------------------------------------------------
// Hintergrund-Laden der Kurse
// ---------------------------------------------------------------------

const ladeZustand = new Map();   // wertId -> 'laedt' | { fehler, art }
let neuZeichnenZeitgeber = null;
const neuZeichnenBald = () => { clearTimeout(neuZeichnenZeitgeber); neuZeichnenZeitgeber = setTimeout(aktualisiereInvestieren, 120); };

function ladeWert(wert, erzwingen = false) {
  if (!wert || wert.quelle === 'csv' || ladeZustand.get(wert.id) === 'laedt') return;
  const bisher = ladeZustand.get(wert.id);
  if (!erzwingen && (!kurseVeraltet(wert) || (bisher && bisher.fehler))) return;   // Fehler nicht ständig wiederholen
  if (!hatSchluessel(wert.quelle)) {
    ladeZustand.set(wert.id, { fehler: `Schlüssel für ${ANBIETER[wert.quelle].name} fehlt (Reiter „Datenquellen“).`, art: 'schluessel' });
    return;
  }
  ladeZustand.set(wert.id, 'laedt');
  ladeKurse(wert)
    .then((e) => {
      ladeZustand.delete(wert.id);
      if (!wert.waehrung && e.info && e.info.waehrung) { wert.waehrung = e.info.waehrung; speichere(); }
    })
    .catch((f) => ladeZustand.set(wert.id, { fehler: f.message, art: f.art }))
    .finally(neuZeichnenBald);
}

function ladeListe(liste, erzwingen = false) {
  if (liste) liste.werte.forEach((w) => ladeWert(w, erzwingen));
}

let wechselkurseGeladen = false;
function ladeWechselkurseEinmal() {
  if (wechselkurseGeladen) return;
  wechselkurseGeladen = true;
  ladeWechselkurse().then(neuZeichnenBald).catch(() => { /* ohne Umrechnung weiter */ });
}

const kurseVon = (wert) => { const e = wert && gespeicherteKurse(wert); return e && e.serie.t.length ? e : null; };

// Ausschnitt einer Reihe (Index ab dem der Zeitraum beginnt)
function startIndex(serie, zeitraum) {
  const monate = ZEITRAUM_MONATE[zeitraum];
  if (!Number.isFinite(monate)) return 0;
  const i = indexAm(serie.t, datumMinusMonate(serie.t[serie.t.length - 1], monate));
  return Math.max(0, i);
}
const schneide = (serie, ab) => ({ t: serie.t.slice(ab), o: serie.o.slice(ab), h: serie.h.slice(ab), l: serie.l.slice(ab), c: serie.c.slice(ab), v: serie.v.slice(ab) });

// Hinweiszeile für einen Wert ohne Daten
function ladeHinweis(wert) {
  const z = ladeZustand.get(wert.id);
  if (z === 'laedt') return el('p', { class: 'hinweis', text: `Kurse für ${wert.name} werden geladen …` });
  if (z && z.fehler) return el('div', { class: 'tipp tipp-hinweis' }, [el('strong', { text: 'Keine Kursdaten' }), el('p', { text: z.fehler })]);
  if (wert.quelle === 'csv') return el('p', { class: 'hinweis', text: 'Für diesen Wert wurde noch keine CSV-Datei eingelesen.' });
  return el('p', { class: 'hinweis', text: 'Noch keine Kursdaten geladen.' });
}

// =====================================================================
// Reiter: Watchlists
// =====================================================================

function zeigeWatchlistAuswahl() {
  const auswahl = $('wl-auswahl');
  const liste = aktiveListe();
  auswahl.replaceChildren(...daten.watchlists.map((l) => el('option', { value: l.id, text: `${l.name} (${l.werte.length})` })));
  if (liste) auswahl.value = liste.id;
  auswahl.disabled = !liste;
  $('wl-umbenennen').disabled = !liste;
  $('wl-loeschen').disabled = !liste;
  $('wl-alle-laden').disabled = !liste || !liste.werte.length;
}

function zeigeWatchlist() {
  zeigeWatchlistAuswahl();
  const liste = aktiveListe();
  const tabelle = $('wl-tabelle');
  $('wl-hinzufuegen-karte').hidden = !liste;
  if (!liste) {
    tabelle.replaceChildren(el('tbody', {}, el('tr', {}, el('td', { class: 'leer', text: 'Lege zuerst eine Watchlist an (Knopf „Neue Watchlist“).' }))));
    return;
  }
  ladeListe(liste);
  const kopf = el('tr', {}, ['', 'Wert', 'Art', 'Kurs', 'Tag', '1 Monat', '1 Jahr', 'RSI', 'Trend', 'Stand', ''].map((t, i) => el('th', { class: i >= 3 && i <= 7 ? 'zahl' : '', text: t })));
  const zeilen = liste.werte.map((w) => {
    const e = kurseVon(w);
    const z = ladeZustand.get(w.id);
    const name = el('td', { class: 'umbruch' }, [
      el('strong', { text: w.name }),
      el('div', { class: 'kleiner', text: `${w.symbol}${w.boerseName ? ` · ${w.boerseName}` : w.boerse ? ` · ${w.boerse}` : ''} · ${ANBIETER[w.quelle].name}` }),
    ]);
    const aktionen = el('td', { class: 'aktionen' }, [
      knopfKlein('Chart', () => { inv().wertId = w.id; speichere(); location.hash = '#/investieren/technisch'; }, `Technische Analyse für ${w.name}`),
      w.art === 'aktie' ? knopfKlein('Bilanz', () => { inv().wertId = w.id; speichere(); location.hash = '#/investieren/fundamental'; }, `Fundamentalanalyse für ${w.name}`) : null,
      w.quelle !== 'csv' ? knopfKlein('↻', () => { ladeWert(w, true); zeigeWatchlist(); }, `Kurse von ${w.name} neu laden`) : null,
      knopfKlein('✕', () => entferneWert(liste, w), `${w.name} aus der Watchlist entfernen`, 'knopf-gefahr'),
    ]);
    if (!e) {
      const text = z === 'laedt' ? 'wird geladen …' : z && z.fehler ? z.fehler : w.quelle === 'csv' ? 'keine CSV-Daten' : 'noch nicht geladen';
      return el('tr', {}, [el('td', {}), name, el('td', {}, el('span', { class: 'art-marke', text: WERT_ART_NAMEN[w.art] })),
        el('td', { colspan: '7', class: `umbruch ${z && z.fehler ? 'negativ' : 'leise'}`, text }), aktionen]);
    }
    const s = e.serie, n = s.c.length, kurs = s.c[n - 1];
    const tag = n > 1 ? (kurs / s.c[n - 2] - 1) * 100 : null;
    const r = rsi(s.c)[n - 1];
    const s200 = sma(s.c, 200)[n - 1];
    const ab = startIndex(s, '3M');
    const euro = w.waehrung && w.waehrung !== 'EUR' && w.art !== 'devisen' ? inEuro(kurs, w.waehrung) : null;
    return el('tr', {}, [
      el('td', {}, zeichneSparkline(s.c.slice(ab))),
      name,
      el('td', {}, el('span', { class: 'art-marke', text: WERT_ART_NAMEN[w.art] })),
      el('td', { class: 'zahl' }, [el('strong', { text: `${kursText(kurs)} ${w.waehrung || ''}`.trim() }), euro !== null ? el('div', { class: 'kleiner', text: `≈ ${kursText(euro)} €` }) : null]),
      el('td', { class: 'zahl' }, prozentMitVorzeichen(tag, 2)),
      el('td', { class: 'zahl' }, prozentMitVorzeichen(veraenderungSeit(s, 1))),
      el('td', { class: 'zahl' }, prozentMitVorzeichen(veraenderungSeit(s, 12))),
      el('td', { class: 'zahl', text: r === null ? '–' : kursText(r, 0), title: r > 70 ? 'überkauft' : r < 30 ? 'überverkauft' : '' }),
      el('td', {}, s200 === null ? el('span', { class: 'leise', text: '–' }) : richtungMarke(kurs > s200 ? 'positiv' : 'negativ')),
      el('td', { class: 'kleiner', text: `${datumKurz(s.t[n - 1])}${z === 'laedt' ? ' ↻' : ''}`, title: `abgerufen ${zeitpunktKurz(e.abgerufen)}` }),
      aktionen,
    ]);
  });
  if (!zeilen.length) zeilen.push(el('tr', {}, el('td', { colspan: '11', class: 'leer', text: 'Diese Watchlist ist noch leer. Füge unten Werte hinzu.' })));
  tabelle.replaceChildren(el('thead', {}, kopf), el('tbody', {}, zeilen));
  $('wl-legende').textContent = 'Trend: ▲ Kurs über der 200-Tage-Linie (Aufwärtstrend), ▼ darunter. RSI über 70 = überkauft, unter 30 = überverkauft.';
}

function knopfKlein(text, aktion, titel, extra = '') {
  const k = el('button', { type: 'button', class: `knopf-klein ${extra}`.trim(), text, title: titel || text, 'aria-label': titel || text });
  k.addEventListener('click', aktion);
  return k;
}

function neueWatchlist() {
  const name = (prompt('Name der neuen Watchlist:', daten.watchlists.length ? 'Neue Watchlist' : 'Meine Watchlist') || '').trim();
  if (!name) return;
  const liste = { id: neueId(), name: name.slice(0, 60), werte: [] };
  daten.watchlists.push(liste);
  inv().listeId = liste.id;
  speichere();
  aktualisiereInvestieren();
}

function benenneWatchlistUm() {
  const l = aktiveListe();
  if (!l) return;
  const name = (prompt('Neuer Name:', l.name) || '').trim();
  if (!name) return;
  l.name = name.slice(0, 60);
  speichere();
  aktualisiereInvestieren();
}

function loescheWatchlist() {
  const l = aktiveListe();
  if (!l || !confirm(`Watchlist „${l.name}“ mit ${l.werte.length} Werten löschen?`)) return;
  daten.watchlists = daten.watchlists.filter((x) => x !== l);
  inv().listeId = daten.watchlists[0] ? daten.watchlists[0].id : null;
  speichere();
  aktualisiereInvestieren();
}

function entferneWert(liste, wert) {
  if (!confirm(`${wert.name} aus „${liste.name}“ entfernen?`)) return;
  liste.werte = liste.werte.filter((w) => w !== wert);
  if (inv().wertId === wert.id) inv().wertId = null;
  speichere();
  aktualisiereInvestieren();
}

function fuegeWertHinzu(treffer) {
  const liste = aktiveListe();
  if (!liste) return;
  if (liste.werte.some((w) => w.quelle === treffer.quelle && w.symbol === treffer.symbol && (w.boerse || '') === (treffer.boerse || ''))) {
    $('wl-meldung').textContent = `${treffer.name} ist bereits in dieser Watchlist.`;
    return;
  }
  const istUs = treffer.quelle === 'alphavantage' || US_BOERSEN.includes(treffer.boerse);
  const wert = {
    id: neueId(), quelle: treffer.quelle, symbol: treffer.symbol, boerse: treffer.boerse || '', boerseName: treffer.boerseName || '',
    name: treffer.name || treffer.symbol, art: treffer.art || 'sonstiges', waehrung: treffer.waehrung || '',
    fundamentalSymbol: treffer.art === 'aktie' && istUs ? treffer.symbol.replace(/\..*$/, '') : '', manuell: [],
  };
  liste.werte.push(wert);
  speichere();
  $('wl-meldung').textContent = `${wert.name} wurde hinzugefügt.`;
  ladeWert(wert, true);
  aktualisiereInvestieren();
}

// ----- Suche -----
let sucheLaeuft = false;

function zeigeSuchFelder() {
  const q = $('wl-quelle').value;
  $('wl-suche-feld').hidden = q === 'csv';
  $('wl-csv-feld').hidden = q !== 'csv';
  $('wl-suche').placeholder = q === 'coingecko' ? 'z. B. Bitcoin, Solana' : q === 'ezb' ? 'z. B. Dollar, CHF' : 'Name oder Kürzel, z. B. SAP, Apple, MSCI World';
  const fehlt = ANBIETER[q].schluessel && !hatSchluessel(q) && q !== 'twelvedata';
  $('wl-quellen-hinweis').textContent = fehlt
    ? `Für ${ANBIETER[q].name} wird ein kostenloser Schlüssel benötigt (Reiter „Datenquellen“).`
    : q === 'twelvedata' && !hatSchluessel('twelvedata') ? 'Suchen geht ohne Schlüssel – zum Laden der Kurse brauchst du einen kostenlosen Twelve-Data-Schlüssel (Reiter „Datenquellen“).' : ANBIETER[q].text;
  $('wl-ergebnisse').replaceChildren();
}

async function suche(ereignis) {
  ereignis.preventDefault();
  if (sucheLaeuft) return;
  const quelle = $('wl-quelle').value, begriff = $('wl-suche').value.trim();
  const ausgabe = $('wl-ergebnisse');
  if (!begriff) return;
  let treffer = [];
  if (quelle === 'ezb') {
    const b = begriff.toLowerCase();
    treffer = Object.entries(DEVISEN).filter(([code, name]) => code.toLowerCase().includes(b) || name.toLowerCase().includes(b))
      .map(([code, name]) => ({ quelle: 'ezb', symbol: code, boerse: '', boerseName: 'EZB-Referenzkurs', name: `Euro in ${name} (EUR/${code})`, art: 'devisen', waehrung: code, typText: 'Devisen' }));
  } else {
    sucheLaeuft = true;
    ausgabe.replaceChildren(el('p', { class: 'hinweis', text: 'Suche läuft …' }));
    try { treffer = await sucheWerte(quelle, begriff); } catch (f) {
      ausgabe.replaceChildren(el('p', { class: 'fehler', text: f.message }));
      sucheLaeuft = false;
      return;
    }
    sucheLaeuft = false;
  }
  if (!treffer.length) { ausgabe.replaceChildren(el('p', { class: 'hinweis', text: 'Nichts gefunden. Tipp: Kürzel (z. B. „SAP“) oder englischen Namen versuchen.' })); return; }
  // Deutsche und US-Börsen nach oben
  const rang = (t) => (t.land === 'Germany' ? 0 : t.land === 'United States' ? 1 : 2);
  treffer.sort((a, b) => rang(a) - rang(b));
  ausgabe.replaceChildren(el('div', { class: 'tabelle-huelle' }, el('table', { class: 'tabelle' }, [
    el('thead', {}, el('tr', {}, ['Name', 'Kürzel', 'Börse', 'Art', 'Währung', ''].map((t) => el('th', { text: t })))),
    el('tbody', {}, treffer.slice(0, 25).map((t) => el('tr', {}, [
      el('td', { class: 'umbruch', text: t.name }), el('td', { text: t.symbol }), el('td', { text: [t.boerseName, t.land].filter(Boolean).join(' · ') }),
      el('td', { text: t.typText || WERT_ART_NAMEN[t.art] }), el('td', { text: t.waehrung }),
      el('td', { class: 'aktionen' }, knopfKlein('+ Hinzufügen', () => fuegeWertHinzu(t), `${t.name} hinzufügen`)),
    ]))),
  ])));
}

function csvHinzufuegen(ereignis) {
  ereignis.preventDefault();
  const datei = $('wl-csv-datei').files[0];
  const name = $('wl-csv-name').value.trim();
  const meldung = $('wl-meldung');
  if (!datei || !name) { meldung.textContent = 'Bitte Namen eingeben und eine CSV-Datei auswählen.'; return; }
  const leser = new FileReader();
  leser.onload = () => {
    const wert = { id: neueId(), quelle: 'csv', symbol: `${name.slice(0, 30)}-${neueId().slice(-4)}`, boerse: '', boerseName: 'CSV-Datei',
      name: name.slice(0, 120), art: $('wl-csv-art').value, waehrung: $('wl-csv-waehrung').value.trim().toUpperCase().slice(0, 3) || 'EUR', fundamentalSymbol: '', manuell: [] };
    try {
      const e = speichereCsvKurse(wert, String(leser.result));
      aktiveListe().werte.push(wert);
      speichere();
      meldung.textContent = `${wert.name}: ${e.serie.t.length} Kurstage eingelesen (${datumKurz(e.serie.t[0])} bis ${datumKurz(e.serie.t[e.serie.t.length - 1])}).`;
      $('wl-csv-formular').reset();
      aktualisiereInvestieren();
    } catch (f) { meldung.textContent = `Datei konnte nicht gelesen werden: ${f.message}`; }
  };
  leser.readAsText(datei);
}

function zeigeSchnellauswahl() {
  $('wl-schnell').replaceChildren(...SCHNELLAUSWAHL.map((t) => {
    const k = el('button', { type: 'button', class: 'knopf-klein', text: t.name });
    k.addEventListener('click', () => fuegeWertHinzu({ ...t, boerseName: ANBIETER[t.quelle].name }));
    return k;
  }));
}

function zeigeAbrufStatus(wartend = wartendeAbrufe) {
  const status = $('wl-status');
  if (!status) return;
  status.textContent = wartend > 0 ? `↻ ${wartend} Abruf${wartend === 1 ? '' : 'e'} in der Warteschlange – die Gratis-Zugänge erlauben nur wenige Abrufe pro Minute.` : '';
}

// =====================================================================
// Reiter: Technische Analyse
// =====================================================================

function fuelleWertAuswahl(auswahl) {
  const liste = aktiveListe();
  const w = aktiverWert();
  auswahl.replaceChildren(...(liste ? liste.werte : []).map((x) => el('option', { value: x.id, text: `${x.name} (${x.symbol})` })));
  if (w) auswahl.value = w.id;
  auswahl.disabled = !w;
}

function zeigeTechnisch() {
  fuelleWertAuswahl($('ta-wert'));
  document.querySelectorAll('#ta-zeitraum button').forEach((k) => k.setAttribute('aria-pressed', String(k.dataset.zeitraum === inv().zeitraum)));
  document.querySelectorAll('#ta-darstellung button').forEach((k) => k.setAttribute('aria-pressed', String(k.dataset.darstellung === inv().darstellung)));
  document.querySelectorAll('#ta-optionen input').forEach((c) => { c.checked = !!inv().anzeigen[c.dataset.anzeige]; });
  const wert = aktiverWert();
  const bereiche = ['ta-kacheln', 'ta-diagramm', 'ta-signale', 'ta-risiko', 'ta-niveaus'];
  if (!wert) {
    $('ta-inhalt').hidden = true;
    $('ta-leer').hidden = false;
    $('ta-leer').replaceChildren(el('p', { class: 'hinweis', text: 'Lege im Reiter „Watchlists“ eine Watchlist an und füge Werte hinzu – dann kannst du sie hier analysieren.' }));
    return;
  }
  ladeWert(wert);
  ladeWechselkurseEinmal();
  const e = kurseVon(wert);
  $('ta-inhalt').hidden = !e;
  $('ta-leer').hidden = !!e;
  if (!e) { $('ta-leer').replaceChildren(ladeHinweis(wert)); bereiche.forEach((id) => $(id).replaceChildren()); return; }

  const s = e.serie, n = s.c.length, kurs = s.c[n - 1];
  $('ta-stand').textContent = `${ANBIETER[wert.quelle].name} · letzter Kurstag ${datumKurz(s.t[n - 1])} · abgerufen ${zeitpunktKurz(e.abgerufen)} · ${n} Kurstage geladen`;
  $('ta-neu-laden').hidden = wert.quelle === 'csv';
  const ohneOhlc = !s.o.some((x) => x !== null);
  $('ta-darstellung').hidden = ohneOhlc;

  // Indikatoren auf der ganzen Reihe berechnen, dann den Zeitraum ausschneiden
  const a = inv().anzeigen;
  const hoch = s.h.map((h, i) => (h ?? s.c[i])), tief = s.l.map((l, i) => (l ?? s.c[i]));
  const ab = startIndex(s, inv().zeitraum);
  const teil = (liste) => liste.slice(ab);
  const overlays = [];
  if (a.sma20) overlays.push({ name: 'SMA 20', werte: teil(sma(s.c, 20)), farbe: 'var(--serie-neutral)' });
  if (a.ema20) overlays.push({ name: 'EMA 20', werte: teil(ema(s.c, 20)), farbe: 'var(--serie-neutral)', gestrichelt: true });
  if (a.sma50) overlays.push({ name: 'SMA 50', werte: teil(sma(s.c, 50)), farbe: 'var(--serie-2)' });
  if (a.sma200) overlays.push({ name: 'SMA 200', werte: teil(sma(s.c, 200)), farbe: 'var(--serie-3)' });
  const boll = a.bollinger ? bollinger(s.c) : null;
  const panels = [];
  if (a.volumen && s.v.some((v) => v)) panels.push({ titel: 'Volumen', art: 'volumen' });
  if (a.rsi) panels.push({ titel: 'RSI 14', serien: [{ name: 'RSI', werte: teil(rsi(s.c)), farbe: 'var(--serie-1)' }], bereich: [0, 100], linien: [30, 70], format: (v) => kursText(v, 1) });
  if (a.macd) {
    const m = macd(s.c);
    panels.push({ titel: 'MACD 12/26/9', serien: [{ name: 'MACD', werte: teil(m.macd), farbe: 'var(--serie-1)' }, { name: 'Signal', werte: teil(m.signal), farbe: 'var(--serie-2)' }],
      histogramm: { name: 'Histo', werte: teil(m.histogramm) }, symmetrisch: true, linien: [0] });
  }
  if (a.stochastik) {
    const st = stochastik(hoch, tief, s.c);
    panels.push({ titel: 'Stochastik 14/3', serien: [{ name: '%K', werte: teil(st.k), farbe: 'var(--serie-1)' }, { name: '%D', werte: teil(st.d), farbe: 'var(--serie-2)', gestrichelt: true }], bereich: [0, 100], linien: [20, 80], format: (v) => kursText(v, 1) });
  }
  if (a.adx) {
    const x = adx(hoch, tief, s.c);
    panels.push({ titel: 'ADX 14', serien: [{ name: 'ADX', werte: teil(x.adx), farbe: 'var(--serie-1)' }, { name: '+DI', werte: teil(x.plusDI), farbe: 'var(--serie-3)' }, { name: '−DI', werte: teil(x.minusDI), farbe: 'var(--serie-2)' }], bereich: [0, 60], linien: [20, 40], format: (v) => kursText(v, 1) });
  }
  const sr = unterstuetzungWiderstand(s);
  const niveaus = a.niveaus ? [...sr.widerstaende.slice(0, 2).map((g) => ({ wert: g.wert, text: 'Widerstand' })), ...sr.unterstuetzungen.slice(0, 2).map((g) => ({ wert: g.wert, text: 'Unterstützung' }))] : [];
  zeichneKursdiagramm($('ta-diagramm'), {
    serie: schneide(s, ab), art: inv().darstellung, waehrung: wert.waehrung, overlays, panels, niveaus,
    band: boll ? { name: 'Bollinger', oben: teil(boll.oben), unten: teil(boll.unten) } : null,
  });

  // Kennzahl-Kacheln
  const rk = risikoKennzahlen(s, { tageProJahr: tageProJahr(wert), risikofrei: inv().risikofrei });
  const tag = n > 1 ? (kurs / s.c[n - 2] - 1) * 100 : null;
  const kachel = (titel, wertInhalt, erklaerung) => el('div', { class: 'kachel' }, [el('span', { class: 'kachel-titel', text: titel }), el('span', { class: 'kachel-wert' }, wertInhalt), el('span', { class: 'kachel-erklaerung', text: erklaerung })]);
  $('ta-kacheln').replaceChildren(
    kachel(`Kurs (${datumKurz(s.t[n - 1])})`, `${kursText(kurs)} ${wert.waehrung}`, ''),
    kachel('Veränderung zum Vortag', prozentMitVorzeichen(tag, 2), n > 1 ? `Vortag: ${kursText(s.c[n - 2])}` : ''),
    kachel('52-Wochen-Spanne', `${kursText(rk.tief52)} – ${kursText(rk.hoch52)}`, `${kursText(Math.abs(rk.abstandHoch52), 1)} % unter dem Hoch`),
    kachel('Schwankung (Volatilität)', `${kursText(rk.vola, 1)} % p. a.`, 'Wie stark der Kurs typischerweise im Jahr schwankt'),
    kachel('Größter Rückgang', prozentMitVorzeichen(rk.maxDrawdown.wert), rk.maxDrawdown.von ? `vom ${datumKurz(rk.maxDrawdown.von)} bis ${datumKurz(rk.maxDrawdown.bis)}` : ''),
  );
  zeigeSignale(s);
  zeigeRisiko(wert, s);
  zeigeNiveaus(s, sr);
}

function zeigeSignale(s) {
  const signale = technischeSignale(s);
  const ziel = $('ta-signale');
  if (!signale.length) { ziel.replaceChildren(el('p', { class: 'hinweis', text: 'Für Signale werden mindestens 30 Kurstage benötigt.' })); return; }
  const z = signalZusammenfassung(signale);
  const stufe = z.urteil.includes('positiv') ? 'gut' : z.urteil.includes('negativ') ? 'warnung' : 'hinweis';
  ziel.replaceChildren(
    el('div', { class: `urteil tipp tipp-${stufe}` }, [
      el('strong', { text: `Technisches Gesamtbild: ${z.urteil}` }),
      el('p', { text: `${z.positiv} positive, ${z.negativ} negative und ${z.neutral} neutrale Signale. Technische Signale beschreiben die bisherige Kursbewegung – sie sagen die Zukunft nicht voraus und sind keine Kauf- oder Verkaufsempfehlung.` }),
    ]),
    el('div', { class: 'tabelle-huelle' }, el('table', { class: 'tabelle' }, [
      el('thead', {}, el('tr', {}, ['Indikator', 'Wert', 'Einschätzung', 'Was bedeutet das?'].map((t, i) => el('th', { class: i === 1 ? 'zahl' : '', text: t })))),
      el('tbody', {}, signale.map((sg) => el('tr', {}, [el('td', { text: sg.name }), el('td', { class: 'zahl', text: sg.wert }), el('td', {}, richtungMarke(sg.richtung)), el('td', { class: 'umbruch', text: sg.text })]))),
    ])),
  );
}

function zeigeRisiko(wert, s) {
  const liste = aktiveListe();
  const bench = $('ta-benchmark');
  const kandidaten = liste.werte.filter((w) => w.id !== wert.id);
  bench.replaceChildren(el('option', { value: '', text: '– kein Vergleichswert –' }), ...kandidaten.map((w) => el('option', { value: w.id, text: w.name })));
  bench.value = kandidaten.some((w) => w.id === inv().benchmarkId) ? inv().benchmarkId : '';
  if (document.activeElement !== $('ta-risikofrei')) $('ta-risikofrei').value = kursText(inv().risikofrei, 1);

  const ab = startIndex(s, inv().zeitraum);
  const teil = schneide(s, ab);
  const r = risikoKennzahlen(teil, { tageProJahr: tageProJahr(wert), risikofrei: inv().risikofrei });
  const bw = findeWert(bench.value), be = bw && kurseVon(bw);
  const zeile = (name, inhalt, text) => el('tr', {}, [el('td', { text: name }), el('td', { class: 'zahl' }, inhalt), el('td', { class: 'umbruch leise', text })]);
  const perf = [['1 Monat', 1], ['3 Monate', 3], ['6 Monate', 6], ['1 Jahr', 12], ['3 Jahre', 36], ['5 Jahre', 60]];
  const zeilen = [
    ...perf.map(([name, m]) => zeile(`Kursentwicklung ${name}`, prozentMitVorzeichen(veraenderungSeit(s, m)), '')),
    zeile('Seit Jahresbeginn', prozentMitVorzeichen(veraenderungSeitJahresbeginn(s)), ''),
  ];
  if (r) {
    zeilen.push(
      zeile(`Rendite pro Jahr (CAGR, ${inv().zeitraum})`, prozentMitVorzeichen(r.jahre >= 0.9 ? r.cagr : null), 'Durchschnittlicher jährlicher Wertzuwachs im gewählten Zeitraum (ab 1 Jahr).'),
      zeile('Volatilität', `${kursText(r.vola, 1)} % p. a.`, 'Schwankungsbreite pro Jahr. Aktien ~15–30 %, Krypto oft 50–80 %.'),
      zeile('Sharpe-Quote', zahlOderStrich(r.sharpe), `Mehrertrag über dem sicheren Zins (${kursText(inv().risikofrei, 1)} %) je Einheit Risiko. Über 1 gilt als gut.`),
      zeile('Sortino-Quote', zahlOderStrich(r.sortino), 'Wie Sharpe, berücksichtigt aber nur Schwankungen nach unten.'),
      zeile('Größter Rückgang (Max. Drawdown)', prozentMitVorzeichen(r.maxDrawdown.wert), 'Stärkster Verlust vom Hoch bis zum Tief im Zeitraum.'),
      zeile('Value at Risk (95 %, 1 Tag)', prozentMitVorzeichen(r.var95, 2), 'An 95 % der Tage war der Verlust kleiner als dieser Wert (historisch).'),
      zeile('Bester / schlechtester Tag', `${kursText(r.besterTag, 2)} % / ${kursText(r.schlechtesterTag, 2)} %`, ''),
      zeile('Anteil Tage mit Gewinn', `${kursText(r.anteilPositiv, 0)} %`, ''),
    );
  }
  if (be) {
    const bt = schneide(be.serie, startIndex(be.serie, inv().zeitraum));
    zeilen.push(
      zeile(`Beta gegenüber ${bw.name}`, zahlOderStrich(beta(teil, bt)), 'Beta 1 = schwankt wie der Vergleichswert; 1,5 = 50 % stärker; unter 1 = ruhiger.'),
      zeile(`Korrelation mit ${bw.name}`, zahlOderStrich(korrelation(teil, bt)), '+1 = bewegen sich immer gleich, 0 = unabhängig, −1 = immer entgegengesetzt.'),
    );
  }
  $('ta-risiko').replaceChildren(el('thead', {}, el('tr', {}, ['Kennzahl', 'Wert', 'Erklärung'].map((t, i) => el('th', { class: i === 1 ? 'zahl' : '', text: t })))), el('tbody', {}, zeilen));
}

function zeigeNiveaus(s, sr) {
  const p = pivotpunkte(s);
  const kurs = s.c[s.c.length - 1];
  const abstand = (w) => ` (${w > kurs ? '+' : '−'}${kursText(Math.abs(w / kurs - 1) * 100, 1)} %)`;
  const zeile = (name, w, text) => el('tr', {}, [el('td', { text: name }), el('td', { class: 'zahl', text: `${kursText(w)}${abstand(w)}` }), el('td', { class: 'umbruch leise', text })]);
  $('ta-niveaus').replaceChildren(
    el('thead', {}, el('tr', {}, ['Marke', 'Kurs (Abstand)', 'Erklärung'].map((t, i) => el('th', { class: i === 1 ? 'zahl' : '', text: t })))),
    el('tbody', {}, [
      ...sr.widerstaende.slice().reverse().map((g) => zeile('Widerstand', g.wert, `Hier ist der Kurs ${g.anzahl}× an einem Hoch oder Tief umgekehrt.`)),
      ...sr.unterstuetzungen.map((g) => zeile('Unterstützung', g.wert, `Hier ist der Kurs ${g.anzahl}× an einem Hoch oder Tief umgekehrt.`)),
      zeile('Pivot-Punkt', p.p, 'Mittelwert aus Hoch, Tief und Schluss des letzten Tages – kurzfristige Orientierung.'),
      zeile('Pivot R1 / R2', p.r1, `R2: ${kursText(p.r2)}`), zeile('Pivot S1 / S2', p.s1, `S2: ${kursText(p.s2)}`),
    ]),
  );
}

// =====================================================================
// Reiter: Fundamentalanalyse
// =====================================================================

// Jahre aus Alpha Vantage und eigenen Eingaben zusammenführen (eigene Eingabe gewinnt)
function fundamentalDaten(wert) {
  const av = wert.fundamentalSymbol ? gespeicherteFundamentaldaten(wert.fundamentalSymbol) : null;
  const jeDatum = new Map();
  if (av) for (const j of av.jahre) jeDatum.set(j.datum, { ...j, quelle: 'Alpha Vantage' });
  for (const j of wert.manuell || []) jeDatum.set(j.datum, { ...j, quelle: 'eigene Eingabe' });
  const jahre = [...jeDatum.values()].sort((a, b) => (a.datum < b.datum ? -1 : 1));
  return { jahre, profil: av ? av.profil : null, abgerufen: av ? av.abgerufen : null };
}

let fundamentalLaedt = false, fundamentalFehler = '';

async function ladeFundamentalFuer(wert) {
  const symbol = $('fa-symbol').value.trim().toUpperCase();
  if (!symbol) { fundamentalFehler = 'Bitte ein Kürzel eingeben (z. B. AAPL, MSFT, IBM).'; zeigeFundamental(); return; }
  wert.fundamentalSymbol = symbol.slice(0, 20);
  speichere();
  fundamentalLaedt = true; fundamentalFehler = '';
  zeigeFundamental();
  try { await ladeFundamentaldaten(symbol); } catch (f) { fundamentalFehler = f.message; }
  fundamentalLaedt = false;
  zeigeFundamental();
}

function zeigeFundamental() {
  fuelleWertAuswahl($('fa-wert'));
  const wert = aktiverWert();
  $('fa-inhalt').hidden = !wert;
  if (!wert) { $('fa-status').textContent = 'Füge zuerst im Reiter „Watchlists“ eine Aktie hinzu.'; return; }
  if (document.activeElement !== $('fa-symbol')) $('fa-symbol').value = wert.fundamentalSymbol || '';
  $('fa-laden').disabled = fundamentalLaedt;
  $('fa-laden').textContent = fundamentalLaedt ? 'Wird geladen (4 Abrufe) …' : 'Fundamentaldaten laden';
  const { jahre, profil, abgerufen } = fundamentalDaten(wert);
  const frei = ANBIETER.alphavantage.tagesLimit - (abrufeHeute().alphavantage || 0);
  $('fa-status').replaceChildren(
    fundamentalFehler ? el('span', { class: 'negativ', text: `${fundamentalFehler} ` }) : null,
    abgerufen ? `Alpha-Vantage-Daten vom ${zeitpunktKurz(abgerufen)} (werden 7 Tage gespeichert). ` : '',
    hatSchluessel('alphavantage') ? `Heute noch ${Math.max(0, frei)} von 25 Alpha-Vantage-Abrufen frei.` : 'Für automatische Fundamentaldaten wird ein kostenloser Alpha-Vantage-Schlüssel benötigt (Reiter „Datenquellen“). Alternativ unten selbst eintragen.',
  );
  zeigeManuelleJahre(wert);
  const bereiche = ['fa-profil', 'fa-kacheln', 'fa-kennzahlen', 'fa-verlauf', 'fa-jahre', 'fa-scores', 'fa-bewertung'];
  if (wert.art !== 'aktie' && !jahre.length) {
    bereiche.forEach((id) => $(id).replaceChildren());
    $('fa-ergebnis').hidden = true;
    $('fa-keine').hidden = false;
    $('fa-keine').textContent = `${wert.name} ist ${WERT_ART_NAMEN[wert.art] === 'ETF/Fonds' ? 'ein ETF/Fonds' : `als „${WERT_ART_NAMEN[wert.art]}“ eingeordnet`}. Eine Fundamentalanalyse (Bilanz, Gewinn, Cashflow) gibt es nur für einzelne Unternehmen. Nutze die technische Analyse und den Vergleich.`;
    return;
  }
  $('fa-keine').hidden = !!jahre.length;
  $('fa-keine').textContent = 'Noch keine Fundamentaldaten. Lade sie über Alpha Vantage (US-Unternehmen) oder trage die Zahlen aus dem Geschäftsbericht unten selbst ein (z. B. für deutsche Unternehmen).';
  $('fa-ergebnis').hidden = !jahre.length;
  if (!jahre.length) return;

  // Kurs in Berichtswährung
  const letztes = jahre[jahre.length - 1];
  const kd = kurseVon(wert);
  const berichtW = letztes.waehrung || wert.waehrung;
  const kursRoh = kd ? kd.serie.c[kd.serie.c.length - 1] : null;
  const kurs = kursRoh === null ? null : umrechnen(kursRoh, wert.waehrung || berichtW, berichtW);
  const aktien = profil && profil.aktien ? profil.aktien : letztes.aktien;
  const fk = fundamentalKennzahlen(jahre, { kurs, aktien, marktkap: profil ? profil.marktkap : null });
  if (!kd) ladeWert(wert);

  zeigeProfil(wert, profil, kursRoh, kurs, berichtW);
  const pio = piotroski(jahre);
  const alt = altmanZ(letztes, fk.basis.marktkap);
  const kachel = (titel, inhalt, text) => el('div', { class: 'kachel' }, [el('span', { class: 'kachel-titel', text: titel }), el('span', { class: 'kachel-wert' }, inhalt), el('span', { class: 'kachel-erklaerung' }, text)]);
  const finde = (name) => fk.gruppen.flatMap((g) => g.kennzahlen).find((k) => k.name.startsWith(name));
  $('fa-kacheln').replaceChildren(
    kachel('Börsenwert', mioText(fk.basis.marktkap, berichtW), `${kursText(aktien || 0, 1)} Mio. Aktien`),
    kachel('KGV', zahlOderStrich(finde('KGV').wert, 1), einstufungMarke(finde('KGV').stufe)),
    kachel('Eigenkapitalrendite', zahlOderStrich(finde('Eigenkapitalrendite').wert, 1, ' %'), einstufungMarke(finde('Eigenkapitalrendite').stufe)),
    kachel('Piotroski F-Score', pio ? `${pio.punkte} / ${pio.moeglich}` : '–', einstufungMarke(pio && pio.stufe)),
    kachel('Altman Z-Score', alt ? kursText(alt.z, 2) : '–', einstufungMarke(alt && alt.stufe)),
  );

  // Kennzahlen-Gruppen
  $('fa-kennzahlen').replaceChildren(...fk.gruppen.map((g) => el('section', { class: 'kennzahl-gruppe' }, [
    el('h3', { text: g.titel }), el('p', { class: 'hinweis', text: g.hinweis }),
    el('div', { class: 'tabelle-huelle' }, el('table', { class: 'tabelle' }, [
      el('thead', {}, el('tr', {}, ['Kennzahl', 'Wert', 'Einschätzung', 'Erklärung'].map((t, i) => el('th', { class: i === 1 ? 'zahl' : '', text: t })))),
      el('tbody', {}, g.kennzahlen.map((k) => el('tr', {}, [
        el('td', { text: k.name }), el('td', { class: 'zahl', text: zahlOderStrich(k.wert, k.einheit === 'x' ? 2 : 1, k.einheit === 'x' ? '' : ` ${k.einheit}`) }),
        el('td', {}, einstufungMarke(k.stufe)), el('td', { class: 'umbruch leise', text: k.text }),
      ]))),
    ])),
  ])));

  // Mehrjahresverlauf
  zeichneDiagramm($('fa-verlauf'), {
    art: 'balken', titel: 'Umsatz, Nettogewinn und freier Cashflow', beschriftungen: jahre.map((j) => j.datum.slice(0, 4)),
    serien: [
      { name: 'Umsatz', werte: jahre.map((j) => j.umsatz), farbe: 'var(--serie-1)' },
      { name: 'Nettogewinn', werte: jahre.map((j) => j.nettogewinn), farbe: 'var(--serie-2)' },
      { name: 'Freier Cashflow', werte: jahre.map(freierCashflow), farbe: 'var(--serie-3)' },
    ],
    format: { achse: (x) => mioText(x), wert: (x) => mioText(x, berichtW) },
  });
  zeigeJahresTabelle(jahre, berichtW);
  zeigeScores(pio, alt);
  zeigeBewertung(jahre, fk, kurs, berichtW);
}

function zeigeProfil(wert, profil, kursRoh, kurs, berichtW) {
  const teile_ = [];
  if (profil) {
    teile_.push(el('p', { class: 'profil-zeile' }, [el('strong', { text: profil.name || wert.name }), ` · ${[profil.sektor, profil.branche, profil.land].filter(Boolean).join(' · ')}`]));
    if (profil.beschreibung) teile_.push(el('details', { class: 'erklaerung' }, [el('summary', { text: 'Unternehmensbeschreibung (englisch)' }), el('p', { class: 'hinweis', text: profil.beschreibung })]));
    const summe = profil.analysten.reduce((a, b) => a + b, 0);
    if (summe > 0) {
      const [sk, k, h, v, sv] = profil.analysten;
      teile_.push(el('p', { class: 'hinweis', text: `Analysten (${summe}): ${sk + k}× kaufen, ${h}× halten, ${v + sv}× verkaufen${profil.analystenziel ? ` · mittleres Kursziel ${kursText(profil.analystenziel)} ${profil.waehrung || ''}` : ''}. Analystenmeinungen sind keine Garantie und liegen oft daneben.` }));
    }
  }
  if (kursRoh !== null && wert.waehrung && berichtW && wert.waehrung !== berichtW) {
    teile_.push(el('p', { class: 'hinweis', text: kurs === null
      ? `Achtung: Kurs in ${wert.waehrung}, Bericht in ${berichtW} – Wechselkurs noch nicht geladen, Bewertungskennzahlen fehlen deshalb.`
      : `Kurs ${kursText(kursRoh)} ${wert.waehrung} wurde für die Kennzahlen in ${kursText(kurs)} ${berichtW} (Berichtswährung) umgerechnet (EZB-Kurs).` }));
  }
  $('fa-profil').replaceChildren(...teile_);
}

const JAHRES_ZEILEN = [
  ['Umsatz', 'umsatz'], ['Bruttogewinn', 'bruttogewinn'], ['EBIT (operatives Ergebnis)', 'ebit'], ['EBITDA', 'ebitda'], ['Nettogewinn', 'nettogewinn'],
  ['Operativer Cashflow', 'opCashflow'], ['Investitionen (Capex)', 'capex'], ['Freier Cashflow', null], ['Dividenden gezahlt', 'dividenden'],
  ['Bilanzsumme', 'bilanzsumme'], ['Eigenkapital', 'eigenkapital'], ['Finanzschulden', 'finanzschulden'], ['Liquide Mittel', 'liquideMittel'],
  ['Aktien (Mio. Stück)', 'aktien'],
];

function zeigeJahresTabelle(jahre, waehrung) {
  const letzte = jahre.slice(-6);
  $('fa-jahre').replaceChildren(
    el('thead', {}, el('tr', {}, [el('th', { text: `Mio. ${waehrung || ''}` }), ...letzte.map((j) => el('th', { class: 'zahl', text: j.datum.slice(0, 4), title: `Geschäftsjahr bis ${datumKurz(j.datum)} · ${j.quelle}` }))])),
    el('tbody', {}, JAHRES_ZEILEN.map(([name, feld]) => el('tr', {}, [
      el('td', { text: name }),
      ...letzte.map((j) => { const w = feld ? j[feld] : freierCashflow(j); return el('td', { class: `zahl ${w < 0 ? 'negativ' : ''}`, text: w === null || w === undefined ? '–' : kursText(w, feld === 'aktien' ? 1 : 0) }); }),
    ]))),
  );
}

function zeigeScores(pio, alt) {
  const ziel = $('fa-scores');
  const inhalt = [];
  if (pio) {
    inhalt.push(el('h3', { text: `Piotroski F-Score: ${pio.punkte} von ${pio.moeglich} Punkten` }),
      el('p', { class: 'hinweis', text: 'Neun einfache Prüfungen, ob sich das Unternehmen gegenüber dem Vorjahr verbessert hat. 7–9 Punkte gelten als stark, 0–3 als schwach.' }),
      el('ul', { class: 'pruefliste' }, pio.kriterien.map((k) => el('li', { class: k.erfuellt === null ? 'offen' : k.erfuellt ? 'ja' : 'nein' }, [
        el('i', { text: k.erfuellt === null ? '?' : k.erfuellt ? '✓' : '✕', 'aria-hidden': 'true' }),
        el('span', {}, [el('strong', { text: k.name }), el('span', { class: 'leise', text: ` – ${k.erfuellt === null ? 'Daten fehlen' : k.text}` })]),
      ]))));
  }
  if (alt) {
    inhalt.push(el('h3', { text: `Altman Z-Score: ${kursText(alt.z, 2)}` }),
      el('p', { class: 'hinweis' }, [einstufungMarke(alt.stufe), ` ${alt.text} Über 2,99 sicher, 1,81–2,99 Graubereich, darunter gefährdet. Gilt für Industrieunternehmen – für Banken, Versicherungen und Immobilienfirmen nicht aussagekräftig.`]));
  }
  if (!inhalt.length) inhalt.push(el('p', { class: 'hinweis', text: 'Für die Scores werden mindestens zwei Geschäftsjahre benötigt.' }));
  ziel.replaceChildren(...inhalt);
}

function zeigeBewertung(jahre, fk, kurs, waehrung) {
  const p = inv().dcf;
  for (const [id, feld] of [['dcf-wachstum', 'wachstum'], ['dcf-jahre', 'jahre'], ['dcf-ewig', 'ewig'], ['dcf-diskont', 'diskont']]) {
    if (document.activeElement !== $(id)) $(id).value = kursText(p[feld], feld === 'jahre' ? 0 : 1);
  }
  // Basis: Durchschnitt des freien Cashflows der letzten 3 Jahre (glättet Ausreißer)
  const fcfs = jahre.slice(-3).map(freierCashflow).filter((x) => x !== null);
  const basis = fcfs.length ? fcfs.reduce((a, b) => a + b, 0) / fcfs.length : null;
  const aktien = fk.basis.aktien;
  const ausgabe = $('fa-bewertung');
  const zeilen = [];
  const zeile = (name, inhalt, text) => el('tr', {}, [el('td', { text: name }), el('td', { class: 'zahl' }, inhalt), el('td', { class: 'umbruch leise', text })]);
  const sicherheit = (fair) => (kurs && fair ? prozentMitVorzeichen((fair / kurs - 1) * 100) : '–');
  if (basis === null || basis <= 0 || !aktien) {
    zeilen.push(zeile('DCF-Modell', '–', basis !== null && basis <= 0 ? 'Der freie Cashflow ist negativ – ein DCF-Modell ist dann nicht sinnvoll.' : 'Es fehlen freier Cashflow oder Aktienanzahl.'));
  } else {
    const params = { fcf: basis, wachstum: p.wachstum, jahre: p.jahre, ewig: p.ewig, diskont: p.diskont, nettoschulden: fk.basis.netto || 0, aktien };
    const e = dcf(params);
    if (!e) zeilen.push(zeile('DCF-Modell', '–', 'Der Diskontsatz muss größer sein als das ewige Wachstum.'));
    else {
      zeilen.push(
        zeile('Freier Cashflow (Ø 3 Jahre, Basis)', mioText(basis, waehrung), 'Startwert der Rechnung.'),
        zeile(`Barwert der Cashflows Jahr 1–${p.jahre}`, mioText(e.barwertSumme, waehrung), 'Künftige Cashflows auf heute abgezinst.'),
        zeile('Barwert des Endwerts', mioText(e.endwertBar, waehrung), `${kursText(e.anteilEndwert, 0)} % des Gesamtwerts – je höher, desto stärker hängt das Ergebnis an den Annahmen für „danach“.`),
        zeile('− Nettoschulden', mioText(fk.basis.netto || 0, waehrung), 'Schulden minus Cash gehören den Gläubigern, nicht den Aktionären.'),
        zeile('Fairer Wert je Aktie (DCF)', el('strong', { text: `${kursText(e.wertJeAktie)} ${waehrung}` }), ''),
        zeile('Abstand zum aktuellen Kurs', sicherheit(e.wertJeAktie), kurs ? `Kurs: ${kursText(kurs)} ${waehrung}. Positiv = Modell sieht die Aktie unter ihrem Wert („Sicherheitsmarge“).` : 'Kurs noch nicht geladen.'),
      );
      if (kurs) {
        const g = umgekehrterDcf(params, kurs);
        zeilen.push(zeile('Im Kurs eingepreistes Wachstum', g === null ? '–' : `${kursText(g, 1)} % p. a.`,
          `Umgekehrter DCF: So stark müsste der freie Cashflow ${p.jahre} Jahre lang wachsen, damit der heutige Kurs fair ist. Realistisch?`));
      }
    }
  }
  const graham = grahamZahl(fk.basis.eps, fk.basis.bvps);
  zeilen.push(zeile('Graham-Zahl', graham ? `${kursText(graham)} ${waehrung}` : '–', graham ? 'Obergrenze nach Benjamin Graham: √(22,5 × Gewinn je Aktie × Buchwert je Aktie). Sehr vorsichtig, passt kaum zu Wachstumsfirmen.' : 'Nur bei positivem Gewinn und Eigenkapital.'));
  if (graham) zeilen.push(zeile('Abstand Graham-Zahl zum Kurs', sicherheit(graham), ''));
  ausgabe.replaceChildren(el('thead', {}, el('tr', {}, ['Bewertung', 'Ergebnis', 'Erklärung'].map((t, i) => el('th', { class: i === 1 ? 'zahl' : '', text: t })))), el('tbody', {}, zeilen));
}

// ----- Eigene Fundamentaldaten -----
const MANUELLE_FELDER = [
  ['umsatz', 'Umsatz'], ['bruttogewinn', 'Bruttogewinn'], ['ebit', 'EBIT (operatives Ergebnis)'], ['abschreibungen', 'Abschreibungen'],
  ['zinsaufwand', 'Zinsaufwand'], ['vorsteuer', 'Ergebnis vor Steuern'], ['steuern', 'Ertragsteuern'], ['nettogewinn', 'Nettogewinn (Konzernergebnis)'],
  ['bilanzsumme', 'Bilanzsumme'], ['umlaufvermoegen', 'Umlaufvermögen'], ['kurzfrVerb', 'Kurzfristige Verbindlichkeiten'], ['verbindlichkeiten', 'Verbindlichkeiten gesamt'],
  ['eigenkapital', 'Eigenkapital'], ['gewinnruecklagen', 'Gewinnrücklagen'], ['liquideMittel', 'Liquide Mittel'], ['finanzschulden', 'Finanzschulden'],
  ['opCashflow', 'Operativer Cashflow'], ['capex', 'Investitionen (Capex)'], ['dividenden', 'Gezahlte Dividenden'], ['aktien', 'Aktienanzahl (Mio. Stück)'],
];

function baueManuellesFormular() {
  $('fm-felder').replaceChildren(...MANUELLE_FELDER.map(([feld, name]) => el('label', {}, [name, el('input', { type: 'text', inputmode: 'decimal', 'data-feld': feld, placeholder: 'Mio.' })])));
}

// "12.345,6" oder "12345.6" → Zahl
function leseMioZahl(text) {
  let t = String(text).trim().replace(/\s/g, '');
  if (!t) return null;
  if (t.includes(',')) t = t.replace(/\./g, '').replace(',', '.');
  else if (/^-?\d{1,3}(\.\d{3})+$/.test(t)) t = t.replace(/\./g, '');   // „70.000“ = siebzigtausend (deutscher Tausenderpunkt)
  const n = Number(t);
  return Number.isFinite(n) ? n : NaN;
}

function speichereManuellesJahr(ereignis) {
  ereignis.preventDefault();
  const wert = aktiverWert();
  if (!wert) return;
  const datum = $('fm-datum').value;
  const meldung = $('fm-meldung');
  if (!/^\d{4}-\d{2}-\d{2}$/.test(datum)) { meldung.textContent = 'Bitte das Ende des Geschäftsjahres als Datum angeben.'; return; }
  const jahr = { datum, waehrung: ($('fm-waehrung').value.trim().toUpperCase() || 'EUR').slice(0, 3) };
  const falsch = [];
  document.querySelectorAll('#fm-felder input').forEach((inp) => {
    const n = leseMioZahl(inp.value);
    inp.classList.toggle('ungueltig', Number.isNaN(n));
    if (Number.isNaN(n)) falsch.push(inp.dataset.feld);
    jahr[inp.dataset.feld] = Number.isNaN(n) ? null : n;
  });
  if (falsch.length) { meldung.textContent = 'Einige Felder enthalten keine gültige Zahl (rot markiert).'; return; }
  wert.manuell = bereinigeManuelleJahre([...(wert.manuell || []).filter((j) => j.datum !== datum), jahr]);
  speichere();
  meldung.textContent = `Geschäftsjahr ${datumKurz(datum)} gespeichert.`;
  zeigeFundamental();
}

function zeigeManuelleJahre(wert) {
  const liste = wert.manuell || [];
  $('fm-liste').replaceChildren(...(liste.length ? [el('div', { class: 'tabelle-huelle' }, el('table', { class: 'tabelle' }, [
    el('thead', {}, el('tr', {}, ['Geschäftsjahr bis', 'Währung', 'Umsatz', 'Nettogewinn', ''].map((t, i) => el('th', { class: i >= 2 && i <= 3 ? 'zahl' : '', text: t })))),
    el('tbody', {}, liste.map((j) => el('tr', {}, [
      el('td', { text: datumKurz(j.datum) }), el('td', { text: j.waehrung }), el('td', { class: 'zahl', text: mioText(j.umsatz) }), el('td', { class: 'zahl', text: mioText(j.nettogewinn) }),
      el('td', { class: 'aktionen' }, [
        knopfKlein('Bearbeiten', () => fuelleManuellesFormular(j), `Geschäftsjahr ${datumKurz(j.datum)} bearbeiten`),
        knopfKlein('✕', () => { wert.manuell = wert.manuell.filter((x) => x !== j); speichere(); zeigeFundamental(); }, `Geschäftsjahr ${datumKurz(j.datum)} löschen`, 'knopf-gefahr'),
      ]),
    ]))),
  ]))] : [el('p', { class: 'hinweis', text: 'Noch keine eigenen Zahlen eingetragen.' })]));
}

function fuelleManuellesFormular(j) {
  $('fm-datum').value = j.datum;
  $('fm-waehrung').value = j.waehrung;
  document.querySelectorAll('#fm-felder input').forEach((inp) => { const w = j[inp.dataset.feld]; inp.value = w === null || w === undefined ? '' : String(w).replace('.', ','); });
  $('fm-details').open = true;
}

// =====================================================================
// Reiter: Vergleich
// =====================================================================

function zeigeVergleich() {
  const liste = aktiveListe();
  const auswahl = $('vg-auswahl');
  if (!liste || liste.werte.length < 1) {
    auswahl.replaceChildren(el('p', { class: 'hinweis', text: 'Füge zuerst Werte zu einer Watchlist hinzu.' }));
    ['vg-diagramm', 'vg-tabelle', 'vg-korrelation'].forEach((id) => $(id).replaceChildren());
    return;
  }
  ladeListe(liste);
  document.querySelectorAll('#vg-zeitraum button').forEach((k) => k.setAttribute('aria-pressed', String(k.dataset.zeitraum === inv().zeitraum)));
  let gewaehlt = inv().vergleich.filter((id) => liste.werte.some((w) => w.id === id));
  if (!gewaehlt.length) gewaehlt = liste.werte.slice(0, 3).map((w) => w.id);
  auswahl.replaceChildren(...liste.werte.map((w) => {
    const c = el('input', { type: 'checkbox' });
    c.checked = gewaehlt.includes(w.id);
    c.disabled = !c.checked && gewaehlt.length >= 3;
    c.addEventListener('change', () => {
      inv().vergleich = c.checked ? [...gewaehlt, w.id].slice(0, 3) : gewaehlt.filter((x) => x !== w.id);
      speichere();
      zeigeVergleich();
    });
    return el('label', { class: 'haken-feld' }, [c, w.name]);
  }));

  // Prozentuale Entwicklung ab Beginn des Zeitraums (alle starten bei 0 %)
  const farben = ['var(--serie-1)', 'var(--serie-2)', 'var(--serie-3)'];
  const reihen = gewaehlt.map(findeWert).filter(Boolean).map((w) => ({ w, e: kurseVon(w) })).filter((x) => x.e);
  const daten_ = reihen.map(({ e }) => schneide(e.serie, startIndex(e.serie, inv().zeitraum)));
  const start = daten_.length ? daten_.map((s) => s.t[0]).sort().pop() : null;   // spätester gemeinsamer Start
  const tage = [...new Set(daten_.flatMap((s) => s.t.filter((t) => t >= start)))].sort();
  const serien = reihen.map(({ w }, k) => {
    const s = daten_[k];
    const basis = s.c[Math.max(0, indexAm(s.t, start))];
    return { name: w.name, farbe: farben[k], werte: tage.map((t) => { const i = indexAm(s.t, t); return i < 0 ? null : (s.c[i] / basis - 1) * 100; }) };
  });
  const prozent = (x) => `${x > 0 ? '+' : x < 0 ? '−' : ''}${kursText(Math.abs(x), Math.abs(x) >= 100 ? 0 : 1)} %`;
  if (serien.length) {
    zeichneDiagramm($('vg-diagramm'), { art: 'linie', titel: 'Wertentwicklung im Vergleich', beschriftungen: tage.map(datumKurz), serien, format: { achse: prozent, wert: prozent } });
  } else $('vg-diagramm').replaceChildren(el('p', { class: 'hinweis', text: 'Für die gewählten Werte sind noch keine Kurse geladen.' }));

  // Kennzahlen aller Werte der Watchlist
  const bw = findeWert(inv().benchmarkId), be = bw && kurseVon(bw);
  const bt = be ? schneide(be.serie, startIndex(be.serie, inv().zeitraum)) : null;
  const kopf = ['Wert', `Entwicklung (${inv().zeitraum})`, 'Rendite p. a.', 'Volatilität', 'Sharpe', 'Max. Rückgang', bw ? `Beta zu ${bw.name}` : 'Beta'];
  const zeilen = liste.werte.map((w) => {
    const e = kurseVon(w);
    if (!e) return el('tr', {}, [el('td', { text: w.name }), el('td', { colspan: '6', class: 'leise', text: ladeZustand.get(w.id) === 'laedt' ? 'wird geladen …' : 'keine Kursdaten' })]);
    const s = schneide(e.serie, startIndex(e.serie, inv().zeitraum));
    const r = risikoKennzahlen(s, { tageProJahr: tageProJahr(w), risikofrei: inv().risikofrei });
    if (!r) return el('tr', {}, [el('td', { text: w.name }), el('td', { colspan: '6', class: 'leise', text: 'zu wenige Daten' })]);
    return el('tr', {}, [el('td', { text: w.name }), el('td', { class: 'zahl' }, prozentMitVorzeichen(r.gesamt)), el('td', { class: 'zahl' }, prozentMitVorzeichen(r.jahre >= 0.9 ? r.cagr : null)),
      el('td', { class: 'zahl', text: `${kursText(r.vola, 1)} %` }), el('td', { class: 'zahl', text: zahlOderStrich(r.sharpe) }),
      el('td', { class: 'zahl' }, prozentMitVorzeichen(r.maxDrawdown.wert)), el('td', { class: 'zahl', text: bt && w !== bw ? zahlOderStrich(beta(s, bt)) : '–' })]);
  });
  $('vg-tabelle').replaceChildren(el('thead', {}, el('tr', {}, kopf.map((t, i) => el('th', { class: i ? 'zahl' : '', text: t })))), el('tbody', {}, zeilen));

  // Korrelationsmatrix
  const mitDaten = liste.werte.map((w) => ({ w, e: kurseVon(w) })).filter((x) => x.e).slice(0, 12);
  if (mitDaten.length < 2) { $('vg-korrelation').replaceChildren(el('tbody', {}, el('tr', {}, el('td', { class: 'leer', text: 'Für die Korrelation werden mindestens zwei Werte mit Kursdaten benötigt.' })))); return; }
  const ausschnitte = mitDaten.map(({ e }) => schneide(e.serie, startIndex(e.serie, inv().zeitraum)));
  $('vg-korrelation').replaceChildren(
    el('thead', {}, el('tr', {}, [el('th', {}), ...mitDaten.map(({ w }, i) => el('th', { class: 'zahl', text: String(i + 1), title: w.name }))])),
    el('tbody', {}, mitDaten.map(({ w }, i) => el('tr', {}, [
      el('td', { text: `${i + 1}. ${w.name}` }),
      ...mitDaten.map((_, j) => {
        const k = i === j ? 1 : korrelation(ausschnitte[i], ausschnitte[j]);
        const zelle = el('td', { class: 'zahl korrelation', text: k === null ? '–' : kursText(k, 2) });
        if (k !== null) zelle.style.setProperty('--staerke', `${Math.round(Math.abs(k) * 45)}%`), zelle.classList.add(k >= 0 ? 'pos' : 'neg');
        return zelle;
      }),
    ]))),
  );
}

// =====================================================================
// Reiter: Datenquellen
// =====================================================================

function baueDatenquellen() {
  $('dq-anbieter').replaceChildren(...['twelvedata', 'alphavantage', 'coingecko', 'ezb'].map((id) => {
    const a = ANBIETER[id];
    const teile_ = [
      el('div', { class: 'karten-kopf' }, [el('h3', { text: a.name }), el('span', { class: 'kleiner', id: `dq-nutzung-${id}` })]),
      el('p', { class: 'hinweis', text: a.text }),
    ];
    if (a.schluessel) {
      const eingabe = el('input', { type: 'password', id: `dq-schluessel-${id}`, autocomplete: 'off', spellcheck: 'false', placeholder: 'Schlüssel einfügen' });
      eingabe.value = leseSchluessel()[id];
      const meldung = el('p', { class: 'kleiner', id: `dq-meldung-${id}` });
      const speichern = el('button', { type: 'button', class: 'knopf-primaer', text: 'Speichern' });
      speichern.addEventListener('click', () => {
        setzeSchluessel(id, eingabe.value);
        eingabe.value = leseSchluessel()[id];
        ladeZustand.clear();
        meldung.textContent = eingabe.value ? 'Gespeichert (nur in diesem Browser).' : 'Schlüssel entfernt.';
        aktualisiereInvestieren();
      });
      const zeigen = el('button', { type: 'button', text: 'Anzeigen' });
      zeigen.addEventListener('click', () => { eingabe.type = eingabe.type === 'password' ? 'text' : 'password'; zeigen.textContent = eingabe.type === 'password' ? 'Anzeigen' : 'Verbergen'; });
      teile_.push(
        el('div', { class: 'schluessel-zeile' }, [el('label', {}, ['Persönlicher Schlüssel (API-Key)', eingabe]), el('div', { class: 'knopfgruppe' }, [zeigen, speichern])]),
        el('p', { class: 'kleiner' }, ['Noch keinen? ', el('a', { href: a.anmeldung, target: '_blank', rel: 'noopener noreferrer', text: `Kostenlos bei ${a.name} registrieren` }), ' – danach den Schlüssel hier einfügen.']),
        meldung,
      );
    } else teile_.push(el('p', { class: 'kleiner' }, ['Keine Anmeldung nötig. ', el('a', { href: a.anmeldung, target: '_blank', rel: 'noopener noreferrer', text: 'Webseite des Anbieters' })]));
    return el('section', { class: 'karte' }, teile_);
  }));
}

function zeigeDatenquellen() {
  const z = abrufeHeute();
  for (const id of ['twelvedata', 'alphavantage', 'coingecko', 'ezb']) {
    const a = ANBIETER[id];
    const ziel = $(`dq-nutzung-${id}`);
    if (!ziel) continue;
    const status = a.schluessel ? (hatSchluessel(id) ? '✓ Schlüssel hinterlegt' : '! kein Schlüssel') : '✓ bereit';
    ziel.textContent = `${status} · heute ${z[id] || 0}${a.tagesLimit ? ` von ${a.tagesLimit}` : ''} Abrufe`;
  }
  const b = speicherBelegung();
  $('dq-speicher').textContent = `Zwischengespeichert: Kurse von ${b.anzahl} Werten (${kursText(b.kurse, 0)} KB), Fundamentaldaten ${kursText(b.fundamental, 0)} KB. Eigene CSV-Daten werden beim Leeren nicht gelöscht.`;
}

// =====================================================================
// Neuzeichnen & Start
// =====================================================================

function aktualisiereInvestieren() {
  const reiter = aktiverInvestierenReiter();
  if (!reiter) return;
  // Gültige Auswahl sicherstellen
  const liste = aktiveListe();
  if (liste && inv().listeId !== liste.id) inv().listeId = liste.id;
  zeigeAbrufStatus();
  $('inv-schluessel-hinweis').hidden = hatSchluessel('twelvedata') || reiter === 'datenquellen' || reiter === 'wissen';
  if (reiter === 'watchlists') zeigeWatchlist();
  else if (reiter === 'technisch') zeigeTechnisch();
  else if (reiter === 'fundamental') zeigeFundamental();
  else if (reiter === 'vergleich') zeigeVergleich();
  else if (reiter === 'datenquellen') zeigeDatenquellen();
}

function setzeEinstellung(aenderung) {
  aenderung(inv());
  speichere();
  aktualisiereInvestieren();
}

function zeigeMenueInvestieren() {
  const ziel = $('menue-watchlists');
  if (!ziel) return;
  const anzahl = daten.watchlists.reduce((s, l) => s + l.werte.length, 0);
  ziel.textContent = daten.watchlists.length ? `${daten.watchlists.length} / ${anzahl}` : '–';
  $('menue-datenquelle').textContent = hatSchluessel('twelvedata') ? 'verbunden' : 'Schlüssel fehlt';
}

function starteInvestieren() {
  $('wl-neu').addEventListener('click', neueWatchlist);
  $('wl-umbenennen').addEventListener('click', benenneWatchlistUm);
  $('wl-loeschen').addEventListener('click', loescheWatchlist);
  $('wl-auswahl').addEventListener('change', () => setzeEinstellung((e) => { e.listeId = $('wl-auswahl').value; e.wertId = null; }));
  $('wl-alle-laden').addEventListener('click', () => { ladeListe(aktiveListe(), true); aktualisiereInvestieren(); });
  $('wl-quelle').addEventListener('change', zeigeSuchFelder);
  $('wl-such-formular').addEventListener('submit', suche);
  $('wl-csv-formular').addEventListener('submit', csvHinzufuegen);
  zeigeSchnellauswahl();
  zeigeSuchFelder();

  for (const id of ['ta-wert', 'fa-wert']) $(id).addEventListener('change', () => { fundamentalFehler = ''; setzeEinstellung((e) => { e.wertId = $(id).value; }); });
  document.querySelectorAll('#ta-zeitraum button, #vg-zeitraum button').forEach((k) => k.addEventListener('click', () => setzeEinstellung((e) => { e.zeitraum = k.dataset.zeitraum; })));
  document.querySelectorAll('#ta-darstellung button').forEach((k) => k.addEventListener('click', () => setzeEinstellung((e) => { e.darstellung = k.dataset.darstellung; })));
  document.querySelectorAll('#ta-optionen input').forEach((c) => c.addEventListener('change', () => setzeEinstellung((e) => { e.anzeigen[c.dataset.anzeige] = c.checked; })));
  $('ta-benchmark').addEventListener('change', () => setzeEinstellung((e) => { e.benchmarkId = $('ta-benchmark').value || null; }));
  $('ta-risikofrei').addEventListener('change', () => {
    const w = leseZahl($('ta-risikofrei').value);
    const ok = w !== null && w > -5 && w < 20;
    $('ta-risikofrei').classList.toggle('ungueltig', !ok);
    if (ok) setzeEinstellung((e) => { e.risikofrei = w; });
  });
  $('ta-neu-laden').addEventListener('click', () => { ladeWert(aktiverWert(), true); aktualisiereInvestieren(); });

  $('fa-formular').addEventListener('submit', (e) => { e.preventDefault(); ladeFundamentalFuer(aktiverWert()); });
  const dcfGrenzen = { 'dcf-wachstum': ['wachstum', -30, 60], 'dcf-jahre': ['jahre', 1, 20], 'dcf-ewig': ['ewig', -2, 5], 'dcf-diskont': ['diskont', 1, 30] };
  for (const [id, [feld, min, max]] of Object.entries(dcfGrenzen)) {
    $(id).addEventListener('change', () => {
      const w = leseZahl($(id).value);
      const ok = w !== null && w >= min && w <= max && (feld !== 'jahre' || Number.isInteger(w));
      $(id).classList.toggle('ungueltig', !ok);
      if (ok) setzeEinstellung((e) => { e.dcf[feld] = w; });
    });
  }
  baueManuellesFormular();
  $('fm-formular').addEventListener('submit', speichereManuellesJahr);

  baueDatenquellen();
  $('dq-leeren').addEventListener('click', () => {
    if (!confirm('Zwischengespeicherte Kurse und Fundamentaldaten löschen? Sie werden bei Bedarf neu abgerufen (zählt gegen die Tageslimits).')) return;
    loescheMarktdatenSpeicher();
    ladeZustand.clear();
    aktualisiereInvestieren();
  });
  abrufBeobachter.add(zeigeAbrufStatus);
}
