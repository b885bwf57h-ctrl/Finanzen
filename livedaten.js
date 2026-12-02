// =====================================================================
// Live-Daten: holt öffentliche Inflationsstatistiken automatisch aus dem Internet.
//
// Abgerufen werden nur feste Adressen von Eurostat und der EZB. Es werden KEINE
// Daten des Nutzers gesendet (keine Beträge, keine Buchungen). Die Server sehen
// – wie bei jedem Webseitenaufruf – nur die IP-Adresse.
//
//   1. Eurostat: HVPI Deutschland (monatliche Rate + Index für Jahresdurchschnitte)
//   2. EZB: Umfrage unter Profi-Prognostikern (SPF), Euroraum
//   3. EZB: Verbraucherumfrage (CES), Median-Erwartungen für Deutschland
//
// Die Prognosen von EU-Kommission, Sachverständigenrat, Bundesregierung,
// Gemeinschaftsdiagnose und Bundesbank gibt es nicht als Datenschnittstelle –
// sie bleiben eingebaut (inflationsdaten.js) und müssen von Hand aktualisiert werden.
//
// Ablauf: Beim Start werden die zwischengespeicherten Werte sofort angewendet
// (funktioniert auch offline). Danach wird – höchstens einmal pro Stunde – im
// Hintergrund neu abgerufen; neue Werte werden übernommen und die Ansicht neu gezeichnet.
// =====================================================================

'use strict';

const LIVE_SCHLUESSEL = 'finanzapp.livedaten.v1';
const LIVE_ABSTAND_MS = 60 * 60 * 1000;      // höchstens einmal pro Stunde abrufen
const LIVE_ZEITLIMIT_MS = 15000;             // Abbruch, wenn ein Server nicht antwortet
const LIVE_MONATE = ['Januar', 'Februar', 'März', 'April', 'Mai', 'Juni', 'Juli', 'August',
  'September', 'Oktober', 'November', 'Dezember'];

const LIVE_QUELLEN = {
  hvpi: {
    name: 'Eurostat – Inflationsrate Deutschland (HVPI)',
    url: 'https://ec.europa.eu/eurostat/api/dissemination/statistics/1.0/data/prc_hicp_minr?geo=DE&coicop18=TOTAL&unit=RCH_A&unit=I25&sinceTimePeriod=2015-01',
    link: 'https://ec.europa.eu/eurostat/databrowser/view/prc_hicp_minr/default/table?lang=de',
  },
  spf: {
    name: 'EZB – Umfrage unter Profi-Prognostikern (SPF)',
    url: 'https://data-api.ecb.europa.eu/service/data/SPF/Q.U2.HICP.POINT..Q.AVG?lastNObservations=1&format=csvdata&detail=dataonly',
    link: 'https://www.ecb.europa.eu/stats/ecb_surveys/survey_of_professional_forecasters/html/index.en.html',
  },
  ces: {
    name: 'EZB – Verbraucherumfrage (CES), Deutschland',
    url: 'https://data-api.ecb.europa.eu/service/data/CES/M.DE.ALL.T.C1120+C1220+E2020.NUM_VAR.WM?lastNObservations=1&format=csvdata&detail=dataonly',
    link: 'https://www.ecb.europa.eu/stats/ecb_surveys/consumer_exp_survey/html/index.en.html',
  },
};

// ---------------------------------------------------------------------
// Prüfen und Auslesen der Antworten (reine Funktionen, ohne Internet testbar)
// ---------------------------------------------------------------------

// Inflationsraten außerhalb dieses Bereichs gelten als Lesefehler
const plausibleRate = (x) => typeof x === 'number' && Number.isFinite(x) && x >= -10 && x <= 30;
const runde1 = (x) => Math.round(x * 10) / 10;
const istMonat = (t) => typeof t === 'string' && /^\d{4}-(0[1-9]|1[0-2])$/.test(t);
const istQuartal = (t) => typeof t === 'string' && /^\d{4}-Q[1-4]$/.test(t);

// Eurostat-Antwort (JSON-stat 2.0) → { monat, wert, schaetzung, jahre: { Jahr: Rate } }
function leseHvpi(json) {
  const dims = json && json.id, groessen = json && json.size;
  if (!Array.isArray(dims) || !Array.isArray(groessen) || !json.value) throw new Error('unerwartetes Format');
  // Position eines Wertes = Summe(Index je Dimension × Schrittweite der Dimension)
  const schritt = {};
  let s = 1;
  for (let i = dims.length - 1; i >= 0; i--) { schritt[dims[i]] = s; s *= groessen[i]; }
  const index = (dim) => json.dimension[dim].category.index;
  const zeiten = index('time'), einheiten = index('unit');
  if (einheiten.RCH_A === undefined || einheiten.I25 === undefined) throw new Error('Einheiten fehlen');
  const wert = (einheit, zeit) => {
    const pos = einheiten[einheit] * schritt.unit + zeiten[zeit] * schritt.time;
    const v = json.value[pos];
    return typeof v === 'number' ? { v, status: json.status ? json.status[pos] : undefined } : null;
  };
  const monate = Object.keys(zeiten).filter(istMonat).sort();

  // Neuester Monat mit Rate
  const neuester = [...monate].reverse().find((m) => wert('RCH_A', m));
  if (!neuester) throw new Error('keine Monatswerte');
  const letzter = wert('RCH_A', neuester);
  if (!plausibleRate(letzter.v)) throw new Error('unplausibler Wert');

  // Jahresraten aus dem Index: Durchschnitt des Jahres ÷ Durchschnitt des Vorjahres − 1
  // (nur vollständige Jahre mit allen 12 Monaten)
  const jahresmittel = (jahr) => {
    const werte = [];
    for (let m = 1; m <= 12; m++) {
      const w = wert('I25', `${jahr}-${String(m).padStart(2, '0')}`);
      if (!w) return null;
      werte.push(w.v);
    }
    return werte.reduce((a, b) => a + b, 0) / 12;
  };
  const jahre = {};
  const alleJahre = [...new Set(monate.map((m) => Number(m.slice(0, 4))))];
  for (const j of alleJahre) {
    const a = jahresmittel(j), b = jahresmittel(j - 1);
    if (a && b) {
      const rate = runde1((a / b - 1) * 100);
      if (plausibleRate(rate)) jahre[j] = rate;
    }
  }
  return { monat: neuester, wert: letzter.v, schaetzung: letzter.status === 'e' || letzter.status === 'p', jahre };
}

// EZB-CSV (detail=dataonly) → Liste von Objekten. Die Spalten enthalten hier keine Kommas.
function leseEzbCsv(text) {
  const zeilen = String(text).trim().split(/\r?\n/);
  const kopf = zeilen[0].split(',');
  if (!kopf.includes('TIME_PERIOD') || !kopf.includes('OBS_VALUE')) throw new Error('unerwartetes Format');
  return zeilen.slice(1).map((z) => {
    const zellen = z.split(',');
    return Object.fromEntries(kopf.map((k, i) => [k, zellen[i]]));
  });
}

// SPF → { runde: '2026-Q4', jahre: { 2026: 3.0, … }, langfristig, langfristigJahr }
function leseSpf(text) {
  const zeilen = leseEzbCsv(text).filter((z) => istQuartal(z.TIME_PERIOD));
  const runde = zeilen.map((z) => z.TIME_PERIOD).sort().pop();
  if (!runde) throw new Error('keine Umfragerunde');
  const rundeJahr = Number(runde.slice(0, 4));
  const ergebnis = { runde, jahre: {}, langfristig: null, langfristigJahr: null };
  for (const z of zeilen.filter((zz) => zz.TIME_PERIOD === runde)) {
    const wert = runde1(Number(z.OBS_VALUE));
    if (!plausibleRate(wert)) continue;
    if (z.FCT_HORIZON === 'LT') ergebnis.langfristig = wert;
    else if (/^\d{4}$/.test(z.FCT_HORIZON)) {
      const jahr = Number(z.FCT_HORIZON);
      if (jahr >= rundeJahr && jahr <= rundeJahr + 2) ergebnis.jahre[jahr] = wert;
      else if (jahr > rundeJahr + 2) ergebnis.langfristigJahr = Math.max(ergebnis.langfristigJahr || 0, jahr);
    }
  }
  if (ergebnis.langfristig === null || !Object.keys(ergebnis.jahre).length) throw new Error('unvollständige Umfrage');
  return ergebnis;
}

// CES → { monat, naechste12Monate, in3Jahren, in5Jahren } (neuester Monat mit allen drei Werten)
function leseCes(text) {
  const zeilen = leseEzbCsv(text).filter((z) => istMonat(z.TIME_PERIOD));
  const variable = { C1120: 'naechste12Monate', C1220: 'in3Jahren', E2020: 'in5Jahren' };
  const jeMonat = {};
  for (const z of zeilen) {
    const feld = variable[z.CES_VARIABLE];
    const wert = Number(z.OBS_VALUE);
    if (!feld || !plausibleRate(wert)) continue;
    (jeMonat[z.TIME_PERIOD] = jeMonat[z.TIME_PERIOD] || {})[feld] = wert;
  }
  const monat = Object.keys(jeMonat).sort().reverse().find((m) => Object.keys(jeMonat[m]).length === 3);
  if (!monat) throw new Error('unvollständige Umfrage');
  return { monat, ...jeMonat[monat] };
}

// ---------------------------------------------------------------------
// Zwischenspeicher (eigener Schlüssel, getrennt von den privaten Finanzdaten)
// ---------------------------------------------------------------------

function leereLivedaten() {
  return { aktiv: true, letzterVersuch: null, letzterErfolg: null, fehler: {}, hvpi: null, spf: null, ces: null };
}

// Prüft gespeicherte Werte, damit kaputte Daten die Rechnungen nicht verfälschen
function bereinigeLivedaten(roh) {
  const d = leereLivedaten();
  if (!roh || typeof roh !== 'object') return d;
  d.aktiv = roh.aktiv !== false;
  if (typeof roh.letzterVersuch === 'string') d.letzterVersuch = roh.letzterVersuch;
  if (typeof roh.letzterErfolg === 'string') d.letzterErfolg = roh.letzterErfolg;
  for (const art of ['hvpi', 'spf', 'ces']) {
    if (roh.fehler && typeof roh.fehler[art] === 'string') d.fehler[art] = roh.fehler[art].slice(0, 80);
  }
  const abgerufen = (x) => (typeof x.abgerufen === 'string' ? x.abgerufen : null);
  const h = roh.hvpi;
  if (h && istMonat(h.monat) && plausibleRate(h.wert)) {
    const jahre = {};
    for (const [j, w] of Object.entries(h.jahre || {})) if (/^\d{4}$/.test(j) && plausibleRate(w)) jahre[j] = w;
    d.hvpi = { monat: h.monat, wert: h.wert, schaetzung: !!h.schaetzung, jahre, abgerufen: abgerufen(h) };
  }
  const s = roh.spf;
  if (s && istQuartal(s.runde) && plausibleRate(s.langfristig)) {
    const jahre = {};
    for (const [j, w] of Object.entries(s.jahre || {})) if (/^\d{4}$/.test(j) && plausibleRate(w)) jahre[j] = w;
    d.spf = { runde: s.runde, jahre, langfristig: s.langfristig,
      langfristigJahr: Number.isInteger(s.langfristigJahr) ? s.langfristigJahr : null, abgerufen: abgerufen(s) };
  }
  const c = roh.ces;
  if (c && istMonat(c.monat) && [c.naechste12Monate, c.in3Jahren, c.in5Jahren].every(plausibleRate)) {
    d.ces = { monat: c.monat, naechste12Monate: c.naechste12Monate, in3Jahren: c.in3Jahren, in5Jahren: c.in5Jahren, abgerufen: abgerufen(c) };
  }
  return d;
}

function ladeLivedaten() {
  try { return bereinigeLivedaten(JSON.parse(localStorage.getItem(LIVE_SCHLUESSEL))); } catch { return leereLivedaten(); }
}

function speichereLivedaten() {
  try { localStorage.setItem(LIVE_SCHLUESSEL, JSON.stringify(livedaten)); } catch { /* z. B. privater Modus */ }
}

let livedaten = ladeLivedaten();

// ---------------------------------------------------------------------
// Anwenden: eingebaute Werte + neuere Live-Werte
// ---------------------------------------------------------------------

// Kopie der eingebauten Werte, damit Live-Daten jederzeit wieder entfernt werden können
const EINGEBAUT = JSON.parse(JSON.stringify({
  aktuell: INFLATION_AKTUELL, historie: INFLATION_HISTORIE, quellen: INFLATION_QUELLEN,
}));

function ersetzeInhalt(ziel, quelle) {
  for (const k of Object.keys(ziel)) delete ziel[k];
  Object.assign(ziel, JSON.parse(JSON.stringify(quelle)));
}

function stelleEingebauteWerteWiederHer() {
  ersetzeInhalt(INFLATION_AKTUELL, EINGEBAUT.aktuell);
  ersetzeInhalt(INFLATION_HISTORIE, EINGEBAUT.historie);
  for (const k of Object.keys(INFLATION_HISTORIE_HERKUNFT)) delete INFLATION_HISTORIE_HERKUNFT[k];
  INFLATION_QUELLEN.forEach((q, i) => ersetzeInhalt(q, EINGEBAUT.quellen[i]));
}

const monatName = (iso) => `${LIVE_MONATE[Number(iso.slice(5, 7)) - 1]} ${iso.slice(0, 4)}`;

// Welche Live-Werte gerade verwendet werden: { hvpi: true|false, spf: …, ces: … }
let liveVerwendet = { hvpi: false, spf: false, ces: false };

// Übernimmt Live-Werte nur, wenn sie NEUER sind als die eingebauten. Danach Szenarien neu berechnen.
function wendeLivedatenAn() {
  stelleEingebauteWerteWiederHer();
  liveVerwendet = { hvpi: false, spf: false, ces: false };
  const d = livedaten;

  if (d.aktiv && d.hvpi) {
    if (d.hvpi.monat > INFLATION_AKTUELL.monat) {
      Object.assign(INFLATION_AKTUELL, {
        wert: d.hvpi.wert, monat: d.hvpi.monat,
        zeitraum: `${monatName(d.hvpi.monat)}${d.hvpi.schaetzung ? ' (Schnellschätzung)' : ''}`,
        messgroesse: 'HVPI Deutschland, ggü. Vorjahresmonat',
        quelle: 'Eurostat', link: LIVE_QUELLEN.hvpi.link,
        veroeffentlicht: (d.hvpi.abgerufen || '').slice(0, 10) || INFLATION_AKTUELL.veroeffentlicht,
        live: true,
      });
      liveVerwendet.hvpi = true;
    }
    // Abgeschlossene Jahre, die in der eingebauten Historie noch fehlen, ergänzen
    const letztesEingebaut = Math.max(...Object.keys(EINGEBAUT.historie).map(Number));
    const diesesJahr = new Date().getFullYear();
    for (const [j, w] of Object.entries(d.hvpi.jahre)) {
      if (Number(j) > letztesEingebaut && Number(j) < diesesJahr) {
        INFLATION_HISTORIE[j] = w;
        INFLATION_HISTORIE_HERKUNFT[j] = 'HVPI, Eurostat (automatisch)';
        liveVerwendet.hvpi = true;
      }
    }
  }

  const spf = quelleMitId('spf');
  if (d.aktiv && d.spf && d.spf.runde > spf.runde) {
    const [jahr, quartal] = d.spf.runde.split('-Q');
    Object.assign(spf, {
      runde: d.spf.runde,
      name: `EZB – Umfrage unter Profi-Prognostikern (SPF), Q${quartal} ${jahr}`,
      jahre: { ...d.spf.jahre },
      langfristig: d.spf.langfristig,
      langfristigText: d.spf.langfristigJahr ? `für ${d.spf.langfristigJahr}` : 'langfristig',
      stand: `${jahr}-${String((Number(quartal) - 1) * 3 + 1).padStart(2, '0')}`,
      link: LIVE_QUELLEN.spf.link, live: true,
    });
    liveVerwendet.spf = true;
  }

  const ces = quelleMitId('ces');
  if (d.aktiv && d.ces && d.ces.monat > ces.monat) {
    Object.assign(ces, {
      monat: d.ces.monat, stand: d.ces.monat, gebiet: 'Deutschland',
      name: `EZB – Verbrauchererwartungen (CES), Deutschland, ${monatName(d.ces.monat)}`,
      messgroesse: 'Median-Erwartung Deutschland: 12 Monate / 3 Jahre / 5 Jahre',
      naechste12Monate: d.ces.naechste12Monate, in3Jahren: d.ces.in3Jahren, in5Jahren: d.ces.in5Jahren,
      link: LIVE_QUELLEN.ces.link, live: true,
    });
    liveVerwendet.ces = true;
  }

  baueSzenarien();
}

// ---------------------------------------------------------------------
// Abrufen
// ---------------------------------------------------------------------

async function holeText(url) {
  const abbruch = new AbortController();
  const zeitgeber = setTimeout(() => abbruch.abort(), LIVE_ZEITLIMIT_MS);
  try {
    // credentials: 'omit' – keine Cookies o. Ä. mitsenden; cache: 'no-cache' – immer beim Server nachfragen
    const antwort = await fetch(url, { signal: abbruch.signal, credentials: 'omit', cache: 'no-cache', referrerPolicy: 'no-referrer' });
    if (!antwort.ok) throw new Error(`Server antwortet mit Fehler ${antwort.status}`);
    return await antwort.text();
  } finally {
    clearTimeout(zeitgeber);
  }
}

const fehlerText = (e) => (e && e.name === 'AbortError' ? 'Zeitüberschreitung'
  : e instanceof TypeError ? 'keine Verbindung' : (e && e.message) || 'unbekannter Fehler');

let liveLaeuft = false;

// manuell = true: auch abrufen, wenn die automatische Aktualisierung aus ist oder erst kürzlich abgerufen wurde
async function holeLivedaten(manuell = false) {
  if (liveLaeuft || (!livedaten.aktiv && !manuell)) return;
  liveLaeuft = true;
  zeigeLiveStatus();
  const jetzt = new Date().toISOString();
  const leser = { hvpi: (t) => leseHvpi(JSON.parse(t)), spf: leseSpf, ces: leseCes };
  const ergebnisse = await Promise.allSettled(Object.keys(leser).map(async (art) => leser[art](await holeText(LIVE_QUELLEN[art].url))));
  livedaten.letzterVersuch = jetzt;
  livedaten.fehler = {};
  Object.keys(leser).forEach((art, i) => {
    const e = ergebnisse[i];
    if (e.status === 'fulfilled') { livedaten[art] = { ...e.value, abgerufen: jetzt }; livedaten.letzterErfolg = jetzt; }
    else livedaten.fehler[art] = fehlerText(e.reason);
  });
  livedaten = bereinigeLivedaten(livedaten);   // neue Werte noch einmal prüfen
  speichereLivedaten();
  liveLaeuft = false;
  wendeLivedatenAn();
  if (typeof aktualisiere === 'function') aktualisiere();   // app.js: alles neu zeichnen
  zeigeLiveStatus();
}

function liveFaellig() {
  if (!livedaten.aktiv) return false;
  if (!livedaten.letzterVersuch) return true;
  return Date.now() - Date.parse(livedaten.letzterVersuch) >= LIVE_ABSTAND_MS;
}

const pruefeLivedaten = () => { if (liveFaellig()) holeLivedaten(); };

// Live-Daten gelten als frisch, wenn der letzte erfolgreiche Abruf höchstens 40 Tage her ist
function liveFrisch() {
  return livedaten.aktiv && !!livedaten.letzterErfolg && Date.now() - Date.parse(livedaten.letzterErfolg) < 40 * 24 * 3600 * 1000;
}

// ---------------------------------------------------------------------
// Anzeige im Reiter „Inflation“
// ---------------------------------------------------------------------

function zeitpunktText(iso) {
  if (!iso) return 'noch nie';
  const d = new Date(iso);
  const datum = `${String(d.getDate()).padStart(2, '0')}.${String(d.getMonth() + 1).padStart(2, '0')}.${d.getFullYear()}`;
  return `${datum}, ${String(d.getHours()).padStart(2, '0')}:${String(d.getMinutes()).padStart(2, '0')} Uhr`;
}

function zeigeLiveStatus() {
  const status = document.getElementById('live-status');
  if (!status) return;
  const d = livedaten;
  document.getElementById('live-aktiv').checked = d.aktiv;
  document.getElementById('live-jetzt').disabled = liveLaeuft;
  document.getElementById('live-jetzt').textContent = liveLaeuft ? 'Wird abgerufen …' : 'Jetzt aktualisieren';

  let symbol, text, stufe;
  if (liveLaeuft) { symbol = '↻'; stufe = 'laeuft'; text = 'Daten werden gerade abgerufen …'; }
  else if (!d.aktiv) { symbol = '–'; stufe = 'aus'; text = 'Automatische Aktualisierung ist ausgeschaltet. Es werden nur die eingebauten Werte verwendet.'; }
  else if (!d.letzterVersuch) { symbol = '–'; stufe = 'aus'; text = 'Noch nicht abgerufen.'; }
  else if (Object.keys(d.fehler).length === 3) {
    symbol = '!'; stufe = 'warnung';
    text = `Letzter Versuch ${zeitpunktText(d.letzterVersuch)} fehlgeschlagen (${d.fehler.hvpi}). Es werden die zuletzt geladenen bzw. eingebauten Werte verwendet.`;
  } else {
    symbol = '✓'; stufe = 'gut';
    text = `Zuletzt geprüft: ${zeitpunktText(d.letzterVersuch)}. Die App fragt automatisch höchstens einmal pro Stunde nach.`;
  }
  status.className = `live-status live-${stufe}`;
  status.replaceChildren(el('span', { class: 'live-symbol', text: symbol }), el('span', { text }));

  // Je Quelle: was ist der neueste Stand und wird er verwendet?
  const zeile = (art, stand, verwendet) => {
    const fehler = d.fehler[art];
    let info;
    if (!d.aktiv) info = 'ausgeschaltet';
    else if (!d[art]) info = fehler ? `nicht erreichbar (${fehler})` : 'noch nicht abgerufen';
    else info = `${stand}${verwendet ? ' – wird verwendet' : ' – eingebaute Werte sind gleich aktuell'}${fehler ? ` · letzter Abruf fehlgeschlagen (${fehler})` : ''}`;
    return el('li', {}, [el('strong', {}, verlinktLive(LIVE_QUELLEN[art].name, LIVE_QUELLEN[art].link)), el('span', { text: `: ${info}` })]);
  };
  document.getElementById('live-liste').replaceChildren(
    zeile('hvpi', d.hvpi ? `${monatName(d.hvpi.monat)}: ${String(d.hvpi.wert).replace('.', ',')} %${d.hvpi.schaetzung ? ' (Schnellschätzung)' : ''}` : '', liveVerwendet.hvpi),
    zeile('spf', d.spf ? `Umfrage ${d.spf.runde.replace('-', ' ')}` : '', liveVerwendet.spf),
    zeile('ces', d.ces ? `Umfrage ${monatName(d.ces.monat)}` : '', liveVerwendet.ces),
  );
}

const verlinktLive = (text, link) => el('a', { href: link, target: '_blank', rel: 'noopener noreferrer', text });

// ---------------------------------------------------------------------
// Start (wird von starteApp in app.js aufgerufen)
// ---------------------------------------------------------------------

function starteLivedaten() {
  document.getElementById('live-aktiv').addEventListener('change', (e) => {
    livedaten.aktiv = e.target.checked;
    speichereLivedaten();
    wendeLivedatenAn();
    aktualisiere();
    zeigeLiveStatus();
    if (livedaten.aktiv) holeLivedaten(true);
  });
  document.getElementById('live-jetzt').addEventListener('click', () => holeLivedaten(true));
  zeigeLiveStatus();

  // Automatisch: jetzt (falls fällig), alle 10 Minuten prüfen, ob eine Stunde um ist,
  // und sobald wieder Internet da ist bzw. das Fenster wieder sichtbar wird.
  pruefeLivedaten();
  setInterval(pruefeLivedaten, 10 * 60 * 1000);
  window.addEventListener('online', pruefeLivedaten);
  document.addEventListener('visibilitychange', () => { if (!document.hidden) pruefeLivedaten(); });
}

// Zwischengespeicherte Werte sofort anwenden – noch bevor die Seite gezeichnet wird
wendeLivedatenAn();
