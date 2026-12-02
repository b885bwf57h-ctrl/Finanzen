// =====================================================================
// Marktdaten – Datenanbieter, Schlüssel, Zwischenspeicher und Abruf-Warteschlange
//
// Anbieter (alle erlauben Abrufe aus einer lokal geöffneten Datei, „CORS“):
//   - Twelve Data   : Kurse für Aktien, ETFs, Devisen, Gold/Silber, Krypto (Schlüssel nötig, gratis 800/Tag)
//   - Alpha Vantage : Kurse und Fundamentaldaten (Schlüssel nötig, gratis nur 25 Abrufe/Tag)
//   - CoinGecko     : Kryptowährungen (ohne Schlüssel)
//   - EZB           : Wechselkurse (ohne Schlüssel)
//   - CSV-Datei     : eigener Kursverlauf (z. B. von der Börsenseite) – funktioniert immer
//
// Datenschutz:
//   - Die Schlüssel stehen nur im Browser (eigener Speicherplatz, NICHT in der Sicherungsdatei,
//     nie im Code). Sie werden nur an den jeweiligen Anbieter geschickt.
//   - An die Anbieter gehen nur das Kürzel des Wertpapiers und der Schlüssel – keine Beträge,
//     keine Buchungen. (Der Anbieter sieht damit, welche Wertpapiere abgefragt werden.)
//   - Es werden keine Orders ausgeführt: Die App kann nur lesen, nie handeln.
// =====================================================================

'use strict';

const SPEICHER_SCHLUESSEL = 'finanzapp.schluessel.v1';     // { twelvedata, alphavantage }
const SPEICHER_ZAEHLER = 'finanzapp.abrufe.v1';            // { datum, twelvedata: n, … }
const SPEICHER_KURSE = 'finanzapp.kurse.v1.';              // + Wert-Schlüssel
const SPEICHER_FUNDAMENTAL = 'finanzapp.fundamental.v1.';  // + Symbol
const SPEICHER_WECHSELKURSE = 'finanzapp.wechselkurse.v1';

const ANBIETER = {
  twelvedata: {
    name: 'Twelve Data', schluessel: true, abstandMs: 8000, tagesLimit: 800,
    anmeldung: 'https://twelvedata.com/register',
    text: 'Kurse für Aktien und ETFs weltweit (u. a. XETRA, NYSE, NASDAQ), Devisen, Gold/Silber und Krypto. Gratis: 800 Abrufe pro Tag, 8 pro Minute.',
  },
  alphavantage: {
    name: 'Alpha Vantage', schluessel: true, abstandMs: 1500, tagesLimit: 25,
    anmeldung: 'https://www.alphavantage.co/support/#api-key',
    text: 'Fundamentaldaten (Gewinn- und Verlustrechnung, Bilanz, Cashflow) vor allem für US-Unternehmen, außerdem Kurse. Gratis: nur 25 Abrufe pro Tag – eine Fundamentalanalyse braucht 4 Abrufe.',
  },
  coingecko: {
    name: 'CoinGecko', schluessel: false, abstandMs: 2500, tagesLimit: null,
    anmeldung: 'https://www.coingecko.com/',
    text: 'Kryptowährungen in Euro, ohne Anmeldung. Kursverlauf der letzten 365 Tage (Schlusskurse).',
  },
  ezb: {
    name: 'Europäische Zentralbank', schluessel: false, abstandMs: 300, tagesLimit: null,
    anmeldung: 'https://data.ecb.europa.eu/',
    text: 'Offizielle Euro-Referenzkurse für Devisen, ohne Anmeldung. Ein Wert pro Arbeitstag.',
  },
  csv: {
    name: 'CSV-Datei', schluessel: false, abstandMs: 0, tagesLimit: null, anmeldung: null,
    text: 'Eigener Kursverlauf als Datei (Datum, Eröffnung, Hoch, Tief, Schluss, Volumen). Funktioniert für jedes Wertpapier und ohne Internet.',
  },
};

// Wie lange abgerufene Daten als aktuell gelten
const KURSE_GUELTIG_MS = { twelvedata: 60 * 60 * 1000, alphavantage: 24 * 3600 * 1000, coingecko: 60 * 60 * 1000, ezb: 6 * 3600 * 1000, csv: Infinity };
const FUNDAMENTAL_GUELTIG_MS = 7 * 24 * 3600 * 1000;

// ---------------------------------------------------------------------
// Kleine Speicher-Hilfen (Fehler, z. B. im privaten Modus, werden abgefangen)
// ---------------------------------------------------------------------

function leseSpeicher(schluessel, ersatz = null) {
  try { const roh = localStorage.getItem(schluessel); return roh ? JSON.parse(roh) : ersatz; } catch { return ersatz; }
}

// Speichert; ist der Speicher voll, werden die ältesten zwischengespeicherten Kurse gelöscht
function schreibeSpeicher(schluessel, wert) {
  const text = JSON.stringify(wert);
  for (let versuch = 0; versuch < 30; versuch++) {
    try { localStorage.setItem(schluessel, text); return true; } catch {
      if (!loescheAeltestenKurs(schluessel)) return false;
    }
  }
  return false;
}

function loescheAeltestenKurs(ausser) {
  let aeltester = null, zeit = Infinity;
  try {
    for (let i = 0; i < localStorage.length; i++) {
      const k = localStorage.key(i);
      if (!k || k === ausser || !(k.startsWith(SPEICHER_KURSE) || k.startsWith(SPEICHER_FUNDAMENTAL))) continue;
      if (k.startsWith(SPEICHER_KURSE + 'csv|')) continue;   // eigene CSV-Daten nie automatisch löschen
      const e = leseSpeicher(k);
      const t = e && e.abgerufen ? Date.parse(e.abgerufen) : 0;
      if (t < zeit) { zeit = t; aeltester = k; }
    }
    if (aeltester) { localStorage.removeItem(aeltester); return true; }
  } catch { /* nichts zu tun */ }
  return false;
}

// Belegter Speicher der Marktdaten in KB (für die Anzeige)
function speicherBelegung() {
  let kurse = 0, fundamental = 0, anzahl = 0;
  try {
    for (let i = 0; i < localStorage.length; i++) {
      const k = localStorage.key(i);
      const groesse = (localStorage.getItem(k) || '').length * 2 / 1024;
      if (k.startsWith(SPEICHER_KURSE)) { kurse += groesse; anzahl++; } else if (k.startsWith(SPEICHER_FUNDAMENTAL)) fundamental += groesse;
    }
  } catch { /* ignorieren */ }
  return { kurse, fundamental, anzahl };
}

function loescheMarktdatenSpeicher() {
  try {
    const weg = [];
    for (let i = 0; i < localStorage.length; i++) {
      const k = localStorage.key(i);
      if ((k.startsWith(SPEICHER_KURSE) && !k.startsWith(SPEICHER_KURSE + 'csv|')) || k.startsWith(SPEICHER_FUNDAMENTAL) || k === SPEICHER_WECHSELKURSE) weg.push(k);
    }
    weg.forEach((k) => localStorage.removeItem(k));
    kursCache.clear();
  } catch { /* ignorieren */ }
}

// ---------------------------------------------------------------------
// Schlüssel und Abruf-Zähler
// ---------------------------------------------------------------------

function leseSchluessel() {
  const s = leseSpeicher(SPEICHER_SCHLUESSEL, {}) || {};
  return { twelvedata: typeof s.twelvedata === 'string' ? s.twelvedata : '', alphavantage: typeof s.alphavantage === 'string' ? s.alphavantage : '' };
}

function setzeSchluessel(anbieter, wert) {
  const s = leseSchluessel();
  s[anbieter] = String(wert || '').trim().replace(/[^A-Za-z0-9_-]/g, '');   // nur übliche Zeichen
  schreibeSpeicher(SPEICHER_SCHLUESSEL, s);
}

const hatSchluessel = (anbieter) => !ANBIETER[anbieter].schluessel || !!leseSchluessel()[anbieter];

const heuteIso = () => { const d = new Date(); return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`; };

function abrufeHeute() {
  const z = leseSpeicher(SPEICHER_ZAEHLER, {}) || {};
  return z.datum === heuteIso() ? z : { datum: heuteIso() };
}

function zaehleAbruf(anbieter) {
  const z = abrufeHeute();
  z[anbieter] = (z[anbieter] || 0) + 1;
  schreibeSpeicher(SPEICHER_ZAEHLER, z);
}

// ---------------------------------------------------------------------
// Warteschlange: hält die Abstände je Anbieter ein (Gratis-Zugänge sind begrenzt)
// ---------------------------------------------------------------------

const warteschlangen = {};   // anbieter -> Promise der letzten Anfrage
const letzterAbruf = {};     // anbieter -> Zeitpunkt
let wartendeAbrufe = 0;
const abrufBeobachter = new Set();   // Funktionen, die bei Änderungen informiert werden
const meldeAbrufStatus = () => abrufBeobachter.forEach((f) => { try { f(wartendeAbrufe); } catch { /* ignorieren */ } });

const pause = (ms) => new Promise((r) => setTimeout(r, ms));

class AbrufFehler extends Error {
  constructor(text, art = 'fehler') { super(text); this.art = art; }   // art: 'limit' | 'schluessel' | 'nichtgefunden' | 'netz' | 'fehler'
}

function abrufen(anbieter, url, { alsJson = true } = {}) {
  const a = ANBIETER[anbieter];
  if (a.tagesLimit && (abrufeHeute()[anbieter] || 0) >= a.tagesLimit) {
    return Promise.reject(new AbrufFehler(`Tageslimit von ${a.name} erreicht (${a.tagesLimit} Abrufe). Morgen geht es weiter – bis dahin werden gespeicherte Daten genutzt.`, 'limit'));
  }
  wartendeAbrufe++; meldeAbrufStatus();
  const vorher = warteschlangen[anbieter] || Promise.resolve();
  const auftrag = vorher.catch(() => {}).then(async () => {
    const warten = (letzterAbruf[anbieter] || 0) + a.abstandMs - Date.now();
    if (warten > 0) await pause(warten);
    letzterAbruf[anbieter] = Date.now();
    zaehleAbruf(anbieter);
    const abbruch = new AbortController();
    const zeitgeber = setTimeout(() => abbruch.abort(), 30000);
    let antwort;
    try {
      antwort = await fetch(url, { signal: abbruch.signal, credentials: 'omit', referrerPolicy: 'no-referrer' });
    } catch (e) {
      throw new AbrufFehler(e && e.name === 'AbortError' ? `${a.name} antwortet nicht (Zeitüberschreitung).` : `Keine Verbindung zu ${a.name}. Besteht eine Internetverbindung?`, 'netz');
    } finally { clearTimeout(zeitgeber); }
    if (antwort.status === 429) throw new AbrufFehler(`${a.name}: zu viele Abrufe in kurzer Zeit. Bitte etwas warten.`, 'limit');
    if (antwort.status === 401 || antwort.status === 403) throw new AbrufFehler(`${a.name}: Schlüssel fehlt oder ist ungültig.`, 'schluessel');
    if (antwort.status === 404) throw new AbrufFehler(`${a.name}: nicht gefunden.`, 'nichtgefunden');
    if (!antwort.ok) throw new AbrufFehler(`${a.name} meldet einen Fehler (${antwort.status}).`);
    const text = await antwort.text();
    if (!alsJson) return text;
    let json;
    try { json = JSON.parse(text); } catch { throw new AbrufFehler(`${a.name} hat eine unerwartete Antwort geschickt.`); }
    pruefeAnbieterAntwort(anbieter, json);
    return json;
  }).finally(() => { wartendeAbrufe--; meldeAbrufStatus(); });
  warteschlangen[anbieter] = auftrag;
  return auftrag;
}

// Manche Anbieter melden Fehler im Inhalt statt per Statuscode
function pruefeAnbieterAntwort(anbieter, json) {
  if (anbieter === 'twelvedata' && json && json.status === 'error') {
    const t = String(json.message || '');
    if (json.code === 429 || /credits|limit/i.test(t)) throw new AbrufFehler('Twelve Data: Abrufgrenze erreicht. Bitte eine Minute warten.', 'limit');
    if (json.code === 401 || /api ?key/i.test(t)) throw new AbrufFehler('Twelve Data: Schlüssel fehlt oder ist ungültig.', 'schluessel');
    if (json.code === 404 || /not found|symbol/i.test(t)) throw new AbrufFehler('Twelve Data: Wertpapier nicht gefunden oder im Gratis-Zugang nicht enthalten.', 'nichtgefunden');
    throw new AbrufFehler(`Twelve Data: ${t.slice(0, 160)}`);
  }
  if (anbieter === 'alphavantage' && json && typeof json === 'object') {
    const info = json.Information || json.Note;
    if (info) {
      if (/premium/i.test(info)) throw new AbrufFehler('Alpha Vantage: Diese Abfrage ist nur im kostenpflichtigen Zugang enthalten.', 'limit');
      if (/api ?key|demo/i.test(info) && !/rate limit|requests per day/i.test(info)) throw new AbrufFehler('Alpha Vantage: Schlüssel fehlt oder ist ungültig.', 'schluessel');
      throw new AbrufFehler('Alpha Vantage: Abrufgrenze erreicht (gratis 25 pro Tag).', 'limit');
    }
    if (json['Error Message']) throw new AbrufFehler('Alpha Vantage: Wertpapier nicht gefunden.', 'nichtgefunden');
  }
}

// ---------------------------------------------------------------------
// Antworten lesen (reine Funktionen – ohne Internet testbar)
// ---------------------------------------------------------------------

const zahlOderNull = (x) => {
  if (x === null || x === undefined || x === '' || x === 'None' || x === '-') return null;
  const n = Number(x);
  return Number.isFinite(n) ? n : null;
};
const leereSerie = () => ({ t: [], o: [], h: [], l: [], c: [], v: [] });

// Sortiert nach Datum, entfernt doppelte Tage (letzter gewinnt) und Tage ohne Schlusskurs
function ordneSerie(zeilen) {
  const jeTag = new Map();
  for (const z of zeilen) if (z && /^\d{4}-\d{2}-\d{2}$/.test(z.t) && zahlOderNull(z.c) !== null && z.c > 0) jeTag.set(z.t, z);
  const s = leereSerie();
  for (const t of [...jeTag.keys()].sort()) {
    const z = jeTag.get(t);
    s.t.push(t); s.o.push(zahlOderNull(z.o)); s.h.push(zahlOderNull(z.h)); s.l.push(zahlOderNull(z.l)); s.c.push(zahlOderNull(z.c)); s.v.push(zahlOderNull(z.v));
  }
  return s;
}

function leseTwelveDataReihe(json) {
  if (!json || !Array.isArray(json.values)) throw new AbrufFehler('Twelve Data: keine Kursdaten erhalten.');
  const serie = ordneSerie(json.values.map((w) => ({ t: String(w.datetime).slice(0, 10), o: w.open, h: w.high, l: w.low, c: Number(w.close), v: w.volume })));
  const m = json.meta || {};
  return { serie, info: { waehrung: m.currency || null, boerse: m.mic_code || m.exchange || null, typ: m.type || null } };
}

function leseAlphaVantageReihe(json) {
  const daten = json && (json['Time Series (Daily)'] || json['Time Series (Digital Currency Daily)']);
  if (!daten) throw new AbrufFehler('Alpha Vantage: keine Kursdaten erhalten.');
  const serie = ordneSerie(Object.entries(daten).map(([t, w]) => ({ t, o: w['1. open'], h: w['2. high'], l: w['3. low'], c: Number(w['4. close']), v: w['5. volume'] })));
  return { serie, info: {} };
}

function leseCoinGeckoReihe(json) {
  if (!json || !Array.isArray(json.prices)) throw new AbrufFehler('CoinGecko: keine Kursdaten erhalten.');
  const volumen = new Map((json.total_volumes || []).map(([ms, v]) => [isoAusMs(ms), v]));
  const serie = ordneSerie(json.prices.map(([ms, c]) => ({ t: isoAusMs(ms), o: null, h: null, l: null, c, v: volumen.get(isoAusMs(ms)) ?? null })));
  return { serie, info: { waehrung: 'EUR' } };
}

function isoAusMs(ms) {
  const d = new Date(ms);   // UTC-Tag verwenden (CoinGecko liefert Tageswerte um 00:00 UTC)
  return `${d.getUTCFullYear()}-${String(d.getUTCMonth() + 1).padStart(2, '0')}-${String(d.getUTCDate()).padStart(2, '0')}`;
}

// EZB-CSV: OBS_VALUE = Einheiten der Fremdwährung je 1 Euro (z. B. 1,08 USD)
function leseEzbReihe(text) {
  const zeilen = String(text).trim().split(/\r?\n/);
  const kopf = zeilen[0].split(',');
  const iT = kopf.indexOf('TIME_PERIOD'), iW = kopf.indexOf('OBS_VALUE');
  if (iT < 0 || iW < 0) throw new AbrufFehler('EZB: unerwartete Antwort.');
  const serie = ordneSerie(zeilen.slice(1).map((z) => { const s = z.split(','); return { t: s[iT], o: null, h: null, l: null, c: Number(s[iW]), v: null }; }));
  return { serie, info: {} };
}

// Alle aktuellen Euro-Referenzkurse → { USD: 1.08, … } (veraltete Währungen > 30 Tage werden weggelassen)
function leseEzbWechselkurse(text) {
  const zeilen = String(text).trim().split(/\r?\n/);
  const kopf = zeilen[0].split(',');
  const iC = kopf.indexOf('CURRENCY'), iT = kopf.indexOf('TIME_PERIOD'), iW = kopf.indexOf('OBS_VALUE');
  const kurse = {}; let neuestes = '';
  const werte = zeilen.slice(1).map((z) => z.split(','));
  for (const s of werte) if (s[iT] > neuestes) neuestes = s[iT];
  const grenze = Date.parse(neuestes) - 30 * 864e5;
  for (const s of werte) {
    const w = Number(s[iW]);
    if (/^[A-Z]{3}$/.test(s[iC]) && w > 0 && Date.parse(s[iT]) >= grenze) kurse[s[iC]] = w;
  }
  return { kurse, stand: neuestes };
}

// Zerlegt eine CSV-Zeile; Trennzeichen innerhalb von "…" gehören zum Wert ("" = ein Anführungszeichen)
function zerlegeCsvZeile(zeile, trenner) {
  const zellen = [];
  let aktuell = '', inAnfuehrung = false;
  for (let i = 0; i < zeile.length; i++) {
    const z = zeile[i];
    if (z === '"') {
      if (inAnfuehrung && zeile[i + 1] === '"') { aktuell += '"'; i++; } else inAnfuehrung = !inAnfuehrung;
    } else if (z === trenner && !inAnfuehrung) { zellen.push(aktuell); aktuell = ''; } else aktuell += z;
  }
  zellen.push(aktuell);
  return zellen;
}

// Eigene CSV-Datei mit Kursverlauf. Versteht deutsche und englische Spaltennamen,
// Trennzeichen ; , oder Tab, Datum TT.MM.JJJJ oder JJJJ-MM-TT, Zahlen „1.234,56“ oder „1,234.56“.
function leseCsvKurse(text) {
  const zeilen = String(text).replace(/^﻿/, '').split(/\r?\n/).filter((z) => z.trim());
  if (zeilen.length < 3) throw new Error('Die Datei enthält zu wenige Zeilen.');
  const trenner = [';', '\t', ','].map((t) => [t, zerlegeCsvZeile(zeilen[0], t).length]).sort((a, b) => b[1] - a[1])[0][0];
  const zelle = (z) => zerlegeCsvZeile(z, trenner).map((x) => x.trim());
  const kopf = zelle(zeilen[0]).map((k) => k.toLowerCase());
  const finde = (...namen) => kopf.findIndex((k) => namen.some((n) => k === n || k.startsWith(n)));
  const sp = {
    t: finde('datum', 'date', 'zeit', 'time'),
    o: finde('eröffnung', 'erster', 'open', 'eröffnungskurs', 'start'),
    h: finde('hoch', 'high', 'tageshoch', 'max'),
    l: finde('tief', 'low', 'tagestief', 'min'),
    c: finde('schluss', 'schlusskurs', 'close', 'letzter', 'kurs', 'adj close', 'price', 'preis'),
    v: finde('volumen', 'volume', 'umsatz', 'stück'),
  };
  if (sp.t < 0 || sp.c < 0) throw new Error('Spalten „Datum“ und „Schluss“ (bzw. „Date“ und „Close“) wurden nicht gefunden.');
  // Zahlformat erkennen: Kommt in den Schlusskursen „,“ als letztes Trennzeichen vor → deutsches Format
  const proben = zeilen.slice(1, 30).map((z) => zelle(z)[sp.c] || '');
  const deutsch = proben.some((p) => /,\d{1,}$/.test(p) && !/\.\d+$/.test(p));
  const zahl = (x) => {
    if (x === undefined || x === '') return null;
    let s = String(x).replace(/\s|€|\$/g, '');
    s = deutsch ? s.replace(/\./g, '').replace(',', '.') : s.replace(/,/g, '');
    return zahlOderNull(s);
  };
  const datum = (x) => {
    let m = String(x).match(/^(\d{1,2})\.(\d{1,2})\.(\d{2,4})/);
    if (m) { const j = m[3].length === 2 ? `20${m[3]}` : m[3]; return `${j}-${m[2].padStart(2, '0')}-${m[1].padStart(2, '0')}`; }
    m = String(x).match(/^(\d{4})-(\d{2})-(\d{2})/);
    if (m) return `${m[1]}-${m[2]}-${m[3]}`;
    m = String(x).match(/^(\d{1,2})\/(\d{1,2})\/(\d{4})/);   // US: MM/TT/JJJJ
    if (m) return `${m[3]}-${m[1].padStart(2, '0')}-${m[2].padStart(2, '0')}`;
    return null;
  };
  const serie = ordneSerie(zeilen.slice(1).map((z) => {
    const s = zelle(z);
    return { t: datum(s[sp.t]), o: sp.o >= 0 ? zahl(s[sp.o]) : null, h: sp.h >= 0 ? zahl(s[sp.h]) : null, l: sp.l >= 0 ? zahl(s[sp.l]) : null, c: zahl(s[sp.c]), v: sp.v >= 0 ? zahl(s[sp.v]) : null };
  }));
  if (serie.t.length < 2) throw new Error('Es wurden keine gültigen Kurszeilen gefunden.');
  return { serie, info: {} };
}

// Suche
const ART_AUS_TWELVEDATA = { 'Common Stock': 'aktie', 'Preferred Stock': 'aktie', 'American Depositary Receipt': 'aktie', 'Depositary Receipt': 'aktie', 'REIT': 'aktie', ETF: 'etf', 'Mutual Fund': 'etf', ETC: 'rohstoff', 'Physical Currency': 'devisen', 'Digital Currency': 'krypto' };

function leseTwelveDataSuche(json) {
  return (json && Array.isArray(json.data) ? json.data : []).map((d) => ({
    quelle: 'twelvedata', symbol: d.symbol, boerse: d.mic_code || '', boerseName: d.exchange || '', name: d.instrument_name || d.symbol,
    art: ART_AUS_TWELVEDATA[d.instrument_type] || 'sonstiges', typText: d.instrument_type || '', waehrung: d.currency || '', land: d.country || '',
  }));
}

function leseCoinGeckoSuche(json) {
  return (json && Array.isArray(json.coins) ? json.coins : []).slice(0, 15).map((c) => ({
    quelle: 'coingecko', symbol: c.id, boerse: '', boerseName: 'CoinGecko', name: `${c.name} (${c.symbol})`, art: 'krypto',
    typText: c.market_cap_rank ? `Rang ${c.market_cap_rank} nach Marktwert` : 'Kryptowährung', waehrung: 'EUR', land: '',
  }));
}

function leseAlphaVantageSuche(json) {
  return (json && Array.isArray(json.bestMatches) ? json.bestMatches : []).map((m) => ({
    quelle: 'alphavantage', symbol: m['1. symbol'], boerse: '', boerseName: m['4. region'] || '', name: m['2. name'],
    art: /etf/i.test(m['3. type']) ? 'etf' : 'aktie', typText: m['3. type'] || '', waehrung: m['8. currency'] || '', land: m['4. region'] || '',
  }));
}

// Alpha-Vantage-Fundamentaldaten → einheitliches Format (Beträge in Mio., aufsteigend nach Jahr)
function leseAlphaVantageFundamental({ overview, income, balance, cash }) {
  if (!income || !Array.isArray(income.annualReports) || !income.annualReports.length) {
    throw new AbrufFehler('Alpha Vantage: keine Fundamentaldaten für dieses Kürzel (oft nur für US-Unternehmen verfügbar).', 'nichtgefunden');
  }
  const mio = (x) => { const n = zahlOderNull(x); return n === null ? null : n / 1e6; };
  const nachDatum = (liste) => new Map((liste || []).map((r) => [r.fiscalDateEnding, r]));
  const bil = nachDatum(balance && balance.annualReports), cf = nachDatum(cash && cash.annualReports);
  const summe = (...xs) => (xs.every((x) => x === null) ? null : xs.reduce((s, x) => s + (x || 0), 0));
  const jahre = income.annualReports.map((g) => {
    const b = bil.get(g.fiscalDateEnding) || {}, c = cf.get(g.fiscalDateEnding) || {};
    const fin = mio(b.shortLongTermDebtTotal) ?? summe(mio(b.shortTermDebt), mio(b.longTermDebt));
    return {
      datum: g.fiscalDateEnding, waehrung: g.reportedCurrency || null,
      umsatz: mio(g.totalRevenue), bruttogewinn: mio(g.grossProfit), ebit: mio(g.operatingIncome) ?? mio(g.ebit), ebitda: mio(g.ebitda),
      nettogewinn: mio(g.netIncome), zinsaufwand: mio(g.interestExpense), steuern: mio(g.incomeTaxExpense), vorsteuer: mio(g.incomeBeforeTax),
      abschreibungen: mio(g.depreciationAndAmortization),
      bilanzsumme: mio(b.totalAssets), umlaufvermoegen: mio(b.totalCurrentAssets), kurzfrVerb: mio(b.totalCurrentLiabilities),
      verbindlichkeiten: mio(b.totalLiabilities), eigenkapital: mio(b.totalShareholderEquity),
      liquideMittel: mio(b.cashAndShortTermInvestments) ?? mio(b.cashAndCashEquivalentsAtCarryingValue),
      finanzschulden: fin, gewinnruecklagen: mio(b.retainedEarnings), aktien: mio(b.commonStockSharesOutstanding),
      opCashflow: mio(c.operatingCashflow), capex: mio(c.capitalExpenditures) === null ? null : Math.abs(mio(c.capitalExpenditures)),
      dividenden: mio(c.dividendPayout) === null ? null : Math.abs(mio(c.dividendPayout)),
      rueckkaeufe: mio(c.paymentsForRepurchaseOfCommonStock),
    };
  }).sort((a, b) => (a.datum < b.datum ? -1 : 1));
  const o = overview || {};
  const profil = {
    name: o.Name || null, beschreibung: o.Description || null, sektor: o.Sector || null, branche: o.Industry || null,
    land: o.Country || null, boerse: o.Exchange || null, waehrung: o.Currency || null, webseite: o.OfficialSite || null,
    marktkap: mio(o.MarketCapitalization), aktien: mio(o.SharesOutstanding), beta: zahlOderNull(o.Beta),
    kgvForward: zahlOderNull(o.ForwardPE), peg: zahlOderNull(o.PEGRatio), analystenziel: zahlOderNull(o.AnalystTargetPrice),
    analysten: ['AnalystRatingStrongBuy', 'AnalystRatingBuy', 'AnalystRatingHold', 'AnalystRatingSell', 'AnalystRatingStrongSell'].map((k) => zahlOderNull(o[k]) ?? 0),
    dividendeJeAktie: zahlOderNull(o.DividendPerShare), letztesQuartal: o.LatestQuarter || null,
  };
  return { profil, jahre: jahre.slice(-10) };
}

// ---------------------------------------------------------------------
// Kurse laden (Zwischenspeicher → Anbieter)
// ---------------------------------------------------------------------

const kursCache = new Map();   // Schlüssel -> Eintrag (schneller als jedes Mal JSON lesen)

const kursSchluessel = (w) => `${w.quelle}|${w.symbol}|${w.boerse || ''}`;

function gespeicherteKurse(wert) {
  const k = kursSchluessel(wert);
  if (kursCache.has(k)) return kursCache.get(k);
  const e = leseSpeicher(SPEICHER_KURSE + k);
  if (e && e.serie && Array.isArray(e.serie.t)) { kursCache.set(k, e); return e; }
  return null;
}

function speichereKurse(wert, eintrag) {
  const k = kursSchluessel(wert);
  kursCache.set(k, eintrag);
  schreibeSpeicher(SPEICHER_KURSE + k, eintrag);
}

function kurseVeraltet(wert) {
  const e = gespeicherteKurse(wert);
  if (!e) return true;
  return Date.now() - Date.parse(e.abgerufen) > (KURSE_GUELTIG_MS[wert.quelle] ?? 3600e3);
}

// Fünf Jahre zurück (für EZB)
const vorJahren = (n) => { const d = new Date(); return `${d.getFullYear() - n}-${String(d.getMonth() + 1).padStart(2, '0')}-01`; };

function kursUrl(wert) {
  const s = leseSchluessel();
  const e = encodeURIComponent;
  switch (wert.quelle) {
    case 'twelvedata':
      return `https://api.twelvedata.com/time_series?symbol=${e(wert.symbol)}${wert.boerse ? `&mic_code=${e(wert.boerse)}` : ''}&interval=1day&outputsize=1300&apikey=${e(s.twelvedata)}`;
    case 'alphavantage':
      return `https://www.alphavantage.co/query?function=TIME_SERIES_DAILY&symbol=${e(wert.symbol)}&outputsize=full&apikey=${e(s.alphavantage)}`;
    case 'coingecko':
      return `https://api.coingecko.com/api/v3/coins/${e(wert.symbol)}/market_chart?vs_currency=eur&days=365&interval=daily`;
    case 'ezb':
      return `https://data-api.ecb.europa.eu/service/data/EXR/D.${e(wert.symbol)}.EUR.SP00.A?startPeriod=${vorJahren(5)}&format=csvdata&detail=dataonly`;
    default: return null;
  }
}

// Lädt Kurse neu vom Anbieter (CSV-Werte können nur per Datei aktualisiert werden)
async function ladeKurse(wert) {
  if (wert.quelle === 'csv') {
    const e = gespeicherteKurse(wert);
    if (!e) throw new AbrufFehler('Für diesen Wert ist noch keine CSV-Datei eingelesen.', 'nichtgefunden');
    return e;
  }
  if (!hatSchluessel(wert.quelle)) throw new AbrufFehler(`Für ${ANBIETER[wert.quelle].name} fehlt noch ein Schlüssel (Reiter „Datenquellen“).`, 'schluessel');
  let ergebnis;
  if (wert.quelle === 'twelvedata') ergebnis = leseTwelveDataReihe(await abrufen('twelvedata', kursUrl(wert)));
  else if (wert.quelle === 'alphavantage') {
    try { ergebnis = leseAlphaVantageReihe(await abrufen('alphavantage', kursUrl(wert))); } catch (f) {
      if (f.art !== 'limit' || !/kostenpflichtig/.test(f.message)) throw f;
      // Gratis-Zugang: nur die letzten 100 Tage
      ergebnis = leseAlphaVantageReihe(await abrufen('alphavantage', kursUrl(wert).replace('outputsize=full', 'outputsize=compact')));
    }
  } else if (wert.quelle === 'coingecko') ergebnis = leseCoinGeckoReihe(await abrufen('coingecko', kursUrl(wert)));
  else if (wert.quelle === 'ezb') ergebnis = leseEzbReihe(await abrufen('ezb', kursUrl(wert), { alsJson: false }));
  else throw new AbrufFehler('Unbekannte Datenquelle.');
  if (ergebnis.serie.t.length < 2) throw new AbrufFehler('Zu wenige Kursdaten erhalten.');
  const eintrag = { abgerufen: new Date().toISOString(), info: ergebnis.info, serie: ergebnis.serie };
  speichereKurse(wert, eintrag);
  return eintrag;
}

// CSV-Datei als Kursquelle übernehmen
function speichereCsvKurse(wert, text) {
  const { serie } = leseCsvKurse(text);
  const eintrag = { abgerufen: new Date().toISOString(), info: {}, serie };
  speichereKurse(wert, eintrag);
  return eintrag;
}

// ---------------------------------------------------------------------
// Suche
// ---------------------------------------------------------------------

async function sucheWerte(quelle, begriff) {
  const q = encodeURIComponent(begriff.trim());
  if (!q) return [];
  if (quelle === 'twelvedata') {
    // Die Suche von Twelve Data funktioniert auch ohne Schlüssel
    const s = leseSchluessel().twelvedata;
    return leseTwelveDataSuche(await abrufen('twelvedata', `https://api.twelvedata.com/symbol_search?symbol=${q}&outputsize=30${s ? `&apikey=${encodeURIComponent(s)}` : ''}`));
  }
  if (quelle === 'coingecko') return leseCoinGeckoSuche(await abrufen('coingecko', `https://api.coingecko.com/api/v3/search?query=${q}`));
  if (quelle === 'alphavantage') {
    if (!hatSchluessel('alphavantage')) throw new AbrufFehler('Für Alpha Vantage fehlt noch ein Schlüssel.', 'schluessel');
    return leseAlphaVantageSuche(await abrufen('alphavantage', `https://www.alphavantage.co/query?function=SYMBOL_SEARCH&keywords=${q}&apikey=${encodeURIComponent(leseSchluessel().alphavantage)}`));
  }
  return [];
}

// Feste Auswahl für Devisen (EZB) und Edelmetalle (Twelve Data)
const SCHNELLAUSWAHL = [
  { quelle: 'twelvedata', symbol: 'XAU/USD', boerse: '', name: 'Gold (Feinunze in US-Dollar)', art: 'rohstoff', waehrung: 'USD' },
  { quelle: 'twelvedata', symbol: 'XAG/USD', boerse: '', name: 'Silber (Feinunze in US-Dollar)', art: 'rohstoff', waehrung: 'USD' },
  { quelle: 'ezb', symbol: 'USD', boerse: '', name: 'Euro in US-Dollar (EUR/USD)', art: 'devisen', waehrung: 'USD' },
  { quelle: 'ezb', symbol: 'CHF', boerse: '', name: 'Euro in Schweizer Franken (EUR/CHF)', art: 'devisen', waehrung: 'CHF' },
  { quelle: 'ezb', symbol: 'GBP', boerse: '', name: 'Euro in Britischen Pfund (EUR/GBP)', art: 'devisen', waehrung: 'GBP' },
  { quelle: 'ezb', symbol: 'JPY', boerse: '', name: 'Euro in Japanischen Yen (EUR/JPY)', art: 'devisen', waehrung: 'JPY' },
  { quelle: 'coingecko', symbol: 'bitcoin', boerse: '', name: 'Bitcoin (BTC)', art: 'krypto', waehrung: 'EUR' },
  { quelle: 'coingecko', symbol: 'ethereum', boerse: '', name: 'Ethereum (ETH)', art: 'krypto', waehrung: 'EUR' },
];

// ---------------------------------------------------------------------
// Fundamentaldaten (Alpha Vantage, 4 Abrufe, 7 Tage zwischengespeichert)
// ---------------------------------------------------------------------

function gespeicherteFundamentaldaten(symbol) {
  return symbol ? leseSpeicher(SPEICHER_FUNDAMENTAL + symbol.toUpperCase()) : null;
}

function fundamentalVeraltet(symbol) {
  const e = gespeicherteFundamentaldaten(symbol);
  return !e || Date.now() - Date.parse(e.abgerufen) > FUNDAMENTAL_GUELTIG_MS;
}

async function ladeFundamentaldaten(symbol) {
  if (!hatSchluessel('alphavantage')) throw new AbrufFehler('Für Fundamentaldaten wird ein Schlüssel von Alpha Vantage benötigt (Reiter „Datenquellen“).', 'schluessel');
  const frei = ANBIETER.alphavantage.tagesLimit - (abrufeHeute().alphavantage || 0);
  if (frei < 4) throw new AbrufFehler(`Für eine Fundamentalanalyse sind 4 Abrufe nötig, heute sind nur noch ${Math.max(0, frei)} frei.`, 'limit');
  const s = encodeURIComponent(leseSchluessel().alphavantage), sym = encodeURIComponent(symbol.toUpperCase());
  const url = (f) => `https://www.alphavantage.co/query?function=${f}&symbol=${sym}&apikey=${s}`;
  const income = await abrufen('alphavantage', url('INCOME_STATEMENT'));
  if (!income.annualReports) throw new AbrufFehler('Alpha Vantage: keine Fundamentaldaten für dieses Kürzel (oft nur für US-Unternehmen verfügbar).', 'nichtgefunden');
  const [overview, balance, cash] = [await abrufen('alphavantage', url('OVERVIEW')), await abrufen('alphavantage', url('BALANCE_SHEET')), await abrufen('alphavantage', url('CASH_FLOW'))];
  const daten = leseAlphaVantageFundamental({ overview, income, balance, cash });
  const eintrag = { abgerufen: new Date().toISOString(), symbol: symbol.toUpperCase(), ...daten };
  schreibeSpeicher(SPEICHER_FUNDAMENTAL + symbol.toUpperCase(), eintrag);
  return eintrag;
}

// ---------------------------------------------------------------------
// Wechselkurse (EZB) – für die Umrechnung in Euro
// ---------------------------------------------------------------------

// Hundertstel-Währungen: Kurse in Pence/Cent (z. B. London „GBX“)
const UNTEREINHEITEN = { GBX: ['GBP', 100], GBp: ['GBP', 100], ZAc: ['ZAR', 100], ILA: ['ILS', 100] };

function gespeicherteWechselkurse() { return leseSpeicher(SPEICHER_WECHSELKURSE); }

async function ladeWechselkurse(erzwingen = false) {
  const e = gespeicherteWechselkurse();
  if (!erzwingen && e && Date.now() - Date.parse(e.abgerufen) < 12 * 3600e3) return e;
  const text = await abrufen('ezb', 'https://data-api.ecb.europa.eu/service/data/EXR/D..EUR.SP00.A?lastNObservations=1&format=csvdata&detail=dataonly', { alsJson: false });
  const neu = { abgerufen: new Date().toISOString(), ...leseEzbWechselkurse(text) };
  schreibeSpeicher(SPEICHER_WECHSELKURSE, neu);
  return neu;
}

// Betrag in Fremdwährung → Euro (null, wenn Kurs unbekannt)
function inEuro(betrag, waehrung, kurse = gespeicherteWechselkurse()) {
  if (betrag === null || betrag === undefined || !waehrung) return null;
  if (waehrung === 'EUR') return betrag;
  let w = waehrung, faktor = 1;
  if (UNTEREINHEITEN[w]) { [w, faktor] = UNTEREINHEITEN[w]; }
  const k = kurse && kurse.kurse && kurse.kurse[w];
  return k ? betrag / faktor / k : null;
}
