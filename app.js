// =====================================================================
// Mein Finanzplaner – Kern der App: Speichern, Hauptmenü, Finanzstatus
//
// Weitere Dateien:
//   inflationsdaten.js – Inflationsprognosen mit Quellen
//   erfassung.js       – Schnelleingabe, Liste einfügen, Schnellstart, wiederkehrende Buchungen
//   sparen.js          – Bereich „Sparen“ (Sparquote, Rechner, Inflation, Wissen)
//
// Daten werden im "localStorage" des Browsers gespeichert, also nur
// lokal auf diesem Rechner. Es wird nichts ins Internet geschickt.
//
// Datenmodell (Version 2, um optionale Felder erweitert):
//   posten:    Vermögen oder Schulden, z. B. Girokonto, Depot, Kredit
//              { id, art: "vermoegen"|"schuld", name, gruppe, anfangCent, anfangDatum }
//              anfangCent = Stand am ENDE des Tages anfangDatum
//   buchungen: { id, typ, datum: "JJJJ-MM-TT", betragCent, beschreibung, vorlageId?, ... }
//     typ "einnahme"/"ausgabe": kategorie, postenId (optional)
//     typ "umbuchung":          vonId, nachId  (z. B. Sparen, Tilgung)
//     typ "wertaenderung":      postenId; betragCent = Änderung (+/-)
//   wiederkehrend: Vorlagen für regelmäßige Buchungen (siehe erfassung.js)
//   sparen:        Einstellungen des Sparen-Bereichs
//   sparprojekte:  gespeicherte Berechnungen aus dem Spar-Rechner
//
// Alle Geldbeträge sind ganze Cent-Zahlen (Skill "geld-rechnen").
// =====================================================================

'use strict';

const SCHLUESSEL_V2 = 'finanzapp.daten.v2';
const SCHLUESSEL_V1 = 'finanzapp.buchungen.v1'; // alte Version, wird nur gelesen

const KATEGORIEN = {
  einnahme: ['Gehalt', 'Nebenjob', 'Geschenke', 'Zinsen & Dividenden', 'Rückerstattung', 'Sonstiges'],
  ausgabe: ['Wohnen', 'Lebensmittel', 'Mobilität', 'Versicherungen', 'Gesundheit', 'Bildung',
            'Kreditzinsen & Gebühren', 'Freizeit', 'Restaurant & Café', 'Abos', 'Kleidung', 'Sonstiges'],
};

// Für den 50/30/20-Check: diese Ausgaben gelten als "notwendig", der Rest als "Wünsche"
const NOTWENDIG = new Set(['Wohnen', 'Lebensmittel', 'Mobilität', 'Versicherungen', 'Gesundheit',
                           'Bildung', 'Kreditzinsen & Gebühren']);

const GRUPPEN = {
  vermoegen: ['Girokonto & Bargeld', 'Tagesgeld & Sparkonto', 'Wertpapiere & Depot',
              'Altersvorsorge', 'Sachwerte', 'Sonstiges Vermögen'],
  schuld: ['Dispo & Kreditkarte', 'Ratenkredit', 'Studienkredit & BAföG',
           'Privat geliehen', 'Sonstige Schulden'],
};
const LIQUIDE_GRUPPEN = new Set(['Girokonto & Bargeld', 'Tagesgeld & Sparkonto']); // schnell verfügbar
const TEURE_GRUPPEN = new Set(['Dispo & Kreditkarte']);                            // hohe Zinsen

const MONATSNAMEN = ['Jan', 'Feb', 'Mär', 'Apr', 'Mai', 'Jun', 'Jul', 'Aug', 'Sep', 'Okt', 'Nov', 'Dez'];
const TYP_NAMEN = { einnahme: 'Einnahme', ausgabe: 'Ausgabe', umbuchung: 'Umbuchung', wertaenderung: 'Wertanpassung' };
const REITER = {
  finanzen: ['ueberblick', 'schnellstart', 'buchungen', 'posten', 'auswertung', 'daten'],
  sparen: ['sparquote', 'rechner', 'inflation', 'wissen'],
  investieren: ['watchlists', 'technisch', 'fundamental', 'vergleich', 'datenquellen', 'wissen'],
  vwl: ['ueberblick', 'konjunktur', 'sektoren', 'geld', 'modelle', 'mikro', 'theorie', 'analyse', 'daten', 'wissen'],
  plan: ['befragung', 'bericht', 'annahmen', 'wissen'],
};

const STANDARD_SPAREN = { zielQuote: 10, inflationsArt: 'prognosen', eigeneInflation: 2.0, rendite: 2.0, jahre: 10, zinsen: {} };

function leereDaten() {
  return { posten: [], buchungen: [], wiederkehrend: [], sparen: { ...STANDARD_SPAREN, zinsen: {} }, sparprojekte: [],
    watchlists: [], investieren: bereinigeInvestieren(null), vwl: bereinigeVwl(null), plan: bereinigePlan(null) };
}

// ---------------------------------------------------------------------
// Geld & Datum (siehe Skill "geld-rechnen")
// ---------------------------------------------------------------------

// "1.234,56" / "12,5" / "12" / "12.50" -> 123456 / 1250 / 1200 / 1250 ; ungültig -> null
function textZuCent(text) {
  let t = String(text).trim().replace(/\s|€/g, '');
  const negativ = t.startsWith('-');
  if (negativ) t = t.slice(1);
  let euro, cent = '';
  if (t.includes(',')) {                       // deutsches Format: Punkt = Tausender
    [euro, cent = ''] = t.replace(/\./g, '').split(',');
  } else if (/^\d+\.\d{1,2}$/.test(t)) {       // "12.50" -> Punkt als Komma
    [euro, cent] = t.split('.');
  } else {
    euro = t.replace(/\./g, '');               // "1.234" -> 1234 Euro
  }
  if (!/^\d+$/.test(euro) || !/^\d{0,2}$/.test(cent)) return null;
  const ergebnis = Number(euro) * 100 + Number(cent.padEnd(2, '0'));
  return negativ ? -ergebnis : ergebnis;
}

// 123456 -> "1.234,56 €"
function centZuText(cent) {
  const vorzeichen = cent < 0 ? '-' : '';
  const betrag = Math.abs(cent);
  const euro = Math.trunc(betrag / 100).toLocaleString('de-DE');
  const rest = String(betrag % 100).padStart(2, '0');
  return `${vorzeichen}${euro},${rest} €`;
}

// Gerundet ohne Cent, nur für Diagramm-Achsen: 123456 -> "1.235 €"
function centZuKurztext(cent) {
  return `${(Math.round(cent / 100) || 0).toLocaleString('de-DE')} €`;
}

// "2026-03-07" -> "07.03.2026"
function datumDeutsch(iso) {
  const [jahr, monat, tag] = iso.split('-');
  return `${tag}.${monat}.${jahr}`;
}

const zweistellig = (n) => String(n).padStart(2, '0');

function heuteAlsText() {
  const d = new Date();
  return `${d.getFullYear()}-${zweistellig(d.getMonth() + 1)}-${zweistellig(d.getDate())}`;
}

// letzter Tag eines Monats, z. B. (2026, 2) -> "2026-02-28"
function monatsende(jahr, monat) {
  const tage = new Date(Number(jahr), Number(monat), 0).getDate();
  return `${jahr}-${zweistellig(monat)}-${zweistellig(tage)}`;
}

// "2026-03" -> ["2026-02", "2026-01", "2025-12"] (bei anzahl = 3)
function vorherigeMonate(jjjjmm, anzahl) {
  let [jahr, monat] = jjjjmm.split('-').map(Number);
  const ergebnis = [];
  for (let i = 0; i < anzahl; i++) {
    monat -= 1;
    if (monat === 0) { monat = 12; jahr -= 1; }
    ergebnis.push(`${jahr}-${zweistellig(monat)}`);
  }
  return ergebnis;
}

const prozent = (anteil) => `${Math.round(anteil * 100)} %`;
const istDatum = (wert) => typeof wert === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(wert);

// ---------------------------------------------------------------------
// Speichern & Laden
// ---------------------------------------------------------------------

function neueId() {
  return Date.now().toString(36) + Math.random().toString(36).slice(2, 8);
}

// Wandelt eine Buchung aus Version 1 (betrag in Euro als Kommazahl) in Cent um.
// Einzige erlaubte Rechnung mit Kommazahlen laut Skill "geld-rechnen".
function alteBuchungUmwandeln(b) {
  if (!b || typeof b !== 'object') return b;
  const neu = { ...b, id: typeof b.id === 'string' ? b.id : neueId() };
  if (typeof b.betrag === 'number' && !('betragCent' in b)) {
    neu.betragCent = Math.round(b.betrag * 100);
    delete neu.betrag;
  }
  return neu;
}

function istGueltigerPosten(p) {
  return p && typeof p === 'object'
    && typeof p.id === 'string'
    && (p.art === 'vermoegen' || p.art === 'schuld')
    && typeof p.name === 'string' && p.name.trim() !== ''
    && typeof p.gruppe === 'string'
    && Number.isInteger(p.anfangCent)
    && istDatum(p.anfangDatum);
}

function istGueltigeBuchung(b, postenIds) {
  if (!b || typeof b !== 'object' || typeof b.id !== 'string') return false;
  if (!istDatum(b.datum) || !Number.isInteger(b.betragCent)) return false;
  switch (b.typ) {
    case 'einnahme':
    case 'ausgabe':
      return b.betragCent > 0 && typeof b.kategorie === 'string';
    case 'umbuchung':
      return b.betragCent > 0 && postenIds.has(b.vonId) && postenIds.has(b.nachId) && b.vonId !== b.nachId;
    case 'wertaenderung':
      return b.betragCent !== 0 && postenIds.has(b.postenId);
    default:
      return false;
  }
}

function istGueltigeVorlage(v, postenIds) {
  if (!v || typeof v !== 'object' || typeof v.id !== 'string') return false;
  if (!Number.isInteger(v.betragCent) || v.betragCent <= 0) return false;
  if (![1, 3, 12].includes(v.rhythmus) || !Number.isInteger(v.tag) || v.tag < 1 || v.tag > 31) return false;
  if (!istDatum(v.start) || !istDatum(v.erzeugtBis) || (v.ende !== null && !istDatum(v.ende))) return false;
  if (v.typ === 'einnahme' || v.typ === 'ausgabe') return typeof v.kategorie === 'string';
  if (v.typ === 'umbuchung') return postenIds.has(v.vonId) && postenIds.has(v.nachId) && v.vonId !== v.nachId;
  return false;
}

function bereinigeSparen(s) {
  const e = { ...STANDARD_SPAREN, zinsen: {} };
  if (!s || typeof s !== 'object') return e;
  for (const feld of ['zielQuote', 'eigeneInflation', 'rendite', 'jahre']) {
    if (Number.isFinite(s[feld])) e[feld] = s[feld];
  }
  if (typeof s.inflationsArt === 'string') e.inflationsArt = s.inflationsArt;
  if (s.zinsen && typeof s.zinsen === 'object') {
    for (const [id, wert] of Object.entries(s.zinsen)) if (Number.isFinite(wert)) e.zinsen[id] = wert;
  }
  return e;
}

// ---------------------------------------------------------------------
// Investieren: Watchlists und Einstellungen (Kurse selbst liegen NICHT hier,
// sondern als öffentliche Marktdaten im Zwischenspeicher, siehe marktdaten.js)
// ---------------------------------------------------------------------

const WERT_ARTEN = ['aktie', 'etf', 'krypto', 'rohstoff', 'devisen', 'sonstiges'];
const WERT_QUELLEN = ['twelvedata', 'alphavantage', 'coingecko', 'ezb', 'csv'];
const FUNDAMENTAL_FELDER = ['umsatz', 'bruttogewinn', 'ebit', 'ebitda', 'nettogewinn', 'zinsaufwand', 'steuern', 'vorsteuer',
  'abschreibungen', 'bilanzsumme', 'umlaufvermoegen', 'kurzfrVerb', 'verbindlichkeiten', 'eigenkapital', 'liquideMittel',
  'finanzschulden', 'gewinnruecklagen', 'aktien', 'opCashflow', 'capex', 'dividenden', 'rueckkaeufe'];

const STANDARD_INVESTIEREN = {
  listeId: null, wertId: null, zeitraum: '1J', darstellung: 'kerzen', risikofrei: 2.0, benchmarkId: null, vergleich: [],
  anzeigen: { sma20: false, sma50: true, sma200: true, ema20: false, bollinger: false, niveaus: true, volumen: true, rsi: true, macd: true, stochastik: false, adx: false },
  dcf: { wachstum: 6, jahre: 5, ewig: 2, diskont: 9 },
};

const kurzerText = (x, max = 120) => (typeof x === 'string' ? x.slice(0, max) : '');

function bereinigeManuelleJahre(liste) {
  if (!Array.isArray(liste)) return [];
  return liste.filter((j) => j && /^\d{4}-\d{2}-\d{2}$/.test(j.datum)).map((j) => {
    const e = { datum: j.datum, waehrung: kurzerText(j.waehrung, 3).toUpperCase() || 'EUR' };
    for (const f of FUNDAMENTAL_FELDER) e[f] = Number.isFinite(j[f]) ? j[f] : null;
    return e;
  }).sort((a, b) => (a.datum < b.datum ? -1 : 1)).slice(-15);
}

function bereinigeWatchlists(roh) {
  if (!Array.isArray(roh)) return [];
  return roh.filter((l) => l && typeof l.id === 'string' && typeof l.name === 'string').slice(0, 50).map((l) => ({
    id: l.id, name: kurzerText(l.name, 60) || 'Watchlist',
    werte: (Array.isArray(l.werte) ? l.werte : []).filter((w) => w && typeof w.id === 'string' && WERT_QUELLEN.includes(w.quelle)
      && typeof w.symbol === 'string' && w.symbol.length > 0).slice(0, 100).map((w) => ({
      id: w.id, quelle: w.quelle, symbol: kurzerText(w.symbol, 40), boerse: kurzerText(w.boerse, 20), boerseName: kurzerText(w.boerseName, 40),
      name: kurzerText(w.name, 120) || w.symbol, art: WERT_ARTEN.includes(w.art) ? w.art : 'sonstiges',
      waehrung: kurzerText(w.waehrung, 5), fundamentalSymbol: kurzerText(w.fundamentalSymbol, 20),
      manuell: bereinigeManuelleJahre(w.manuell),
    })),
  }));
}

function bereinigeInvestieren(roh) {
  const e = JSON.parse(JSON.stringify(STANDARD_INVESTIEREN));
  if (!roh || typeof roh !== 'object') return e;
  for (const f of ['listeId', 'wertId', 'benchmarkId']) if (typeof roh[f] === 'string') e[f] = roh[f];
  if (['1M', '3M', '6M', '1J', '2J', '5J', 'Max'].includes(roh.zeitraum)) e.zeitraum = roh.zeitraum;
  if (['kerzen', 'linie'].includes(roh.darstellung)) e.darstellung = roh.darstellung;
  if (Number.isFinite(roh.risikofrei) && roh.risikofrei > -5 && roh.risikofrei < 20) e.risikofrei = roh.risikofrei;
  if (Array.isArray(roh.vergleich)) e.vergleich = roh.vergleich.filter((x) => typeof x === 'string').slice(0, 3);
  if (roh.anzeigen && typeof roh.anzeigen === 'object') for (const k of Object.keys(e.anzeigen)) if (typeof roh.anzeigen[k] === 'boolean') e.anzeigen[k] = roh.anzeigen[k];
  if (roh.dcf && typeof roh.dcf === 'object') for (const k of Object.keys(e.dcf)) if (Number.isFinite(roh.dcf[k])) e.dcf[k] = roh.dcf[k];
  return e;
}

// ---------------------------------------------------------------------
// Volkswirtschaft: nur Einstellungen (die Wirtschaftsdaten selbst sind öffentlich und
// liegen im eigenen Zwischenspeicher, siehe vwldaten.js)
// ---------------------------------------------------------------------
const VWL_LAENDER_CODES = ['DE', 'EA', 'FR', 'IT', 'ES', 'NL', 'AT'];
const STANDARD_VWL = { land: 'DE', zeitraum: '10J', ziel: 'aktien', markt: 'strom', zuordnung: {}, taylor: { rStern: 0.5, gewichtInflation: 0.5, gewichtLuecke: 0.5 } };

function bereinigeVwl(roh) {
  const e = JSON.parse(JSON.stringify(STANDARD_VWL));
  if (!roh || typeof roh !== 'object') return e;
  if (VWL_LAENDER_CODES.includes(roh.land)) e.land = roh.land;
  if (['2J', '5J', '10J', 'Max'].includes(roh.zeitraum)) e.zeitraum = roh.zeitraum;
  if (typeof roh.ziel === 'string' && /^[a-z]+(:[A-Za-z0-9_-]{1,40})?$/.test(roh.ziel)) e.ziel = roh.ziel;
  if (typeof roh.markt === 'string' && /^[a-z]{1,20}$/.test(roh.markt)) e.markt = roh.markt;
  if (roh.zuordnung && typeof roh.zuordnung === 'object') {
    for (const [id, z] of Object.entries(roh.zuordnung).slice(0, 500)) {
      if (typeof id !== 'string' || id.length > 40 || !z || typeof z !== 'object') continue;
      e.zuordnung[id] = { branche: /^[a-z]{1,20}$/.test(z.branche) ? z.branche : '', land: VWL_LAENDER_CODES.includes(z.land) ? z.land : '' };
    }
  }
  if (roh.taylor && typeof roh.taylor === 'object') {
    for (const k of Object.keys(e.taylor)) if (Number.isFinite(roh.taylor[k]) && roh.taylor[k] >= -5 && roh.taylor[k] <= 10) e.taylor[k] = roh.taylor[k];
  }
  return e;
}

// ---------------------------------------------------------------------
// Investmentplan: Antworten der Befragung (Beträge in Cent, null = „aus der App“ bzw. unbeantwortet)
// ---------------------------------------------------------------------
const PLAN_SCHRITTE = 6;
const STANDARD_PLAN_ANTWORTEN = {
  alter: null, situation: 'angestellt', haushalt: 'allein', zusammenVeranlagt: false, einkommenSicher: 'mittel',
  finanzen: { einkommen: null, ausgaben: null, liquide: null, depot: null, altersvorsorge: null, schuldenTeuer: null, schuldenSonst: null },
  einmalbetrag: null, sparrate: null, depotEinbeziehen: true,
  ziel: 'vermoegen', horizont: 15, zielbetrag: 0, notgroschenMonate: 3,
  risiko: { erfahrung: null, reaktion: null, verlust: null, prioritaet: null, wissen: null },
  pref: { nachhaltig: false, region: 'welt', gold: true, immobilien: true, krypto: false, einzelwerte: true, ausschuettung: 'thes', vwlTaktik: true },
};
const PLAN_AUSWAHL = {
  situation: ['schule', 'studium', 'angestellt', 'beamtet', 'selbststaendig', 'rente', 'sonstiges'], haushalt: ['allein', 'paar', 'familie'],
  einkommenSicher: ['sicher', 'mittel', 'unsicher'], ziel: ['vermoegen', 'altersvorsorge', 'immobilie', 'anschaffung', 'kinder', 'unabhaengigkeit', 'erhalt'],
  region: ['welt', 'europa'], ausschuettung: ['thes', 'aus'],
};
const PLAN_RISIKO_MAX = { erfahrung: 2, reaktion: 3, verlust: 4, prioritaet: 2, wissen: 2 };
const PLAN_ANNAHME_KLASSEN = ['tagesgeld', 'anleihen', 'aktien', 'einzelwerte', 'immobilien', 'gold', 'krypto'];

function bereinigePlan(roh) {
  const a = JSON.parse(JSON.stringify(STANDARD_PLAN_ANTWORTEN));
  const e = { schritt: 0, antworten: a, erstellt: null, gespeichert: null, annahmen: {} };
  if (!roh || typeof roh !== 'object') return e;
  if (Number.isInteger(roh.schritt) && roh.schritt >= 0 && roh.schritt < PLAN_SCHRITTE) e.schritt = roh.schritt;
  if (typeof roh.erstellt === 'string' && /^\d{4}-\d{2}-\d{2}/.test(roh.erstellt)) e.erstellt = roh.erstellt.slice(0, 25);
  const r = roh.antworten && typeof roh.antworten === 'object' ? roh.antworten : {};
  const ganz = (x, min, max) => Number.isInteger(x) && x >= min && x <= max;
  const cent = (x) => Number.isInteger(x) && x >= 0 && x <= 1e13;
  if (ganz(r.alter, 10, 110)) a.alter = r.alter;
  for (const [feld, werte] of Object.entries(PLAN_AUSWAHL)) {
    if (feld === 'region' || feld === 'ausschuettung') continue;
    if (werte.includes(r[feld])) a[feld] = r[feld];
  }
  a.zusammenVeranlagt = r.zusammenVeranlagt === true;
  if (r.finanzen && typeof r.finanzen === 'object') for (const f of Object.keys(a.finanzen)) if (cent(r.finanzen[f])) a.finanzen[f] = r.finanzen[f];
  if (cent(r.einmalbetrag)) a.einmalbetrag = r.einmalbetrag;
  if (cent(r.sparrate)) a.sparrate = r.sparrate;
  if (typeof r.depotEinbeziehen === 'boolean') a.depotEinbeziehen = r.depotEinbeziehen;
  if (ganz(r.horizont, 1, 50)) a.horizont = r.horizont;
  if (cent(r.zielbetrag)) a.zielbetrag = r.zielbetrag;
  if (ganz(r.notgroschenMonate, 0, 24)) a.notgroschenMonate = r.notgroschenMonate;
  if (r.risiko && typeof r.risiko === 'object') for (const [k, max] of Object.entries(PLAN_RISIKO_MAX)) if (ganz(r.risiko[k], 0, max)) a.risiko[k] = r.risiko[k];
  if (r.pref && typeof r.pref === 'object') {
    for (const k of ['nachhaltig', 'gold', 'immobilien', 'krypto', 'einzelwerte', 'vwlTaktik']) if (typeof r.pref[k] === 'boolean') a.pref[k] = r.pref[k];
    if (PLAN_AUSWAHL.region.includes(r.pref.region)) a.pref.region = r.pref.region;
    if (PLAN_AUSWAHL.ausschuettung.includes(r.pref.ausschuettung)) a.pref.ausschuettung = r.pref.ausschuettung;
  }
  // Gespeicherte Aufteilung beim Erstellen (für „seit Erstellung geändert“)
  if (roh.gespeichert && typeof roh.gespeichert === 'object' && typeof roh.gespeichert.datum === 'string' && roh.gespeichert.gewichte && typeof roh.gespeichert.gewichte === 'object') {
    const g = {};
    for (const k of PLAN_ANNAHME_KLASSEN) if (ganz(roh.gespeichert.gewichte[k], 0, 100)) g[k] = roh.gespeichert.gewichte[k];
    e.gespeichert = { datum: roh.gespeichert.datum.slice(0, 25), gewichte: g, profil: ganz(roh.gespeichert.profil, 1, 5) ? roh.gespeichert.profil : null };
  }
  // Eigene Kapitalmarktannahmen
  if (roh.annahmen && typeof roh.annahmen === 'object') {
    for (const k of PLAN_ANNAHME_KLASSEN) {
      const x = roh.annahmen[k];
      if (!x || typeof x !== 'object') continue;
      const o = {};
      if (Number.isFinite(x.rendite) && x.rendite >= -20 && x.rendite <= 30) o.rendite = x.rendite;
      if (Number.isFinite(x.vola) && x.vola >= 0 && x.vola <= 150) o.vola = x.vola;
      if (Object.keys(o).length) e.annahmen[k] = o;
    }
  }
  return e;
}

// Prüft und repariert Daten (aus dem Speicher oder einer Sicherungsdatei).
// Versteht Version 1 (nur eine Liste von Buchungen) und Version 2.
function bereinige(roh) {
  const quelle = Array.isArray(roh) ? { posten: [], buchungen: roh } : (roh || {});
  const posten = (Array.isArray(quelle.posten) ? quelle.posten : []).filter(istGueltigerPosten);
  const ids = new Set(posten.map((p) => p.id));
  // Einnahme/Ausgabe mit gelöschtem Posten: Verknüpfung entfernen
  const ohneToteVerweise = (b) => ((b.typ === 'einnahme' || b.typ === 'ausgabe') && !ids.has(b.postenId) ? { ...b, postenId: null } : b);
  const buchungen = (Array.isArray(quelle.buchungen) ? quelle.buchungen : [])
    .map(alteBuchungUmwandeln)
    .filter((b) => istGueltigeBuchung(b, ids))
    .map(ohneToteVerweise);
  const wiederkehrend = (Array.isArray(quelle.wiederkehrend) ? quelle.wiederkehrend : [])
    .filter((v) => istGueltigeVorlage(v, ids))
    .map(ohneToteVerweise);
  const sparprojekte = (Array.isArray(quelle.sparprojekte) ? quelle.sparprojekte : [])
    .filter((p) => p && typeof p === 'object' && typeof p.id === 'string' && typeof p.name === 'string'
      && ['sparplan', 'anschaffung', 'bausparen'].includes(p.art));
  return { posten, buchungen, wiederkehrend, sparen: bereinigeSparen(quelle.sparen), sparprojekte,
    watchlists: bereinigeWatchlists(quelle.watchlists), investieren: bereinigeInvestieren(quelle.investieren),
    vwl: bereinigeVwl(quelle.vwl), plan: bereinigePlan(quelle.plan) };
}

function ladeDaten() {
  try {
    const roh = localStorage.getItem(SCHLUESSEL_V2);
    if (roh) return bereinige(JSON.parse(roh));

    // Einmalige Übernahme aus Version 1. Der alte Eintrag bleibt als Reserve erhalten.
    const alt = localStorage.getItem(SCHLUESSEL_V1);
    if (alt) {
      const umgewandelt = bereinige(JSON.parse(alt));
      localStorage.setItem(SCHLUESSEL_V2, JSON.stringify({ version: 2, ...umgewandelt }));
      return umgewandelt;
    }
  } catch (fehler) {
    console.error('Daten konnten nicht geladen werden:', fehler);
  }
  return leereDaten();
}

function speichere() {
  try {
    localStorage.setItem(SCHLUESSEL_V2, JSON.stringify({ version: 2, ...daten }));
  } catch (fehler) {
    alert('Speichern fehlgeschlagen. Bitte lade unter „Daten“ eine Sicherung herunter.');
    console.error(fehler);
  }
}

let daten = ladeDaten();

// ---------------------------------------------------------------------
// Berechnungen
// ---------------------------------------------------------------------

const findePosten = (id) => daten.posten.find((p) => p.id === id);
const istFluss = (b) => b.typ === 'einnahme' || b.typ === 'ausgabe';

function summe(liste, typ) {
  return liste.filter((b) => b.typ === typ).reduce((s, b) => s + b.betragCent, 0);
}

function kategorieSummen(liste, typ) {
  const summen = new Map();
  for (const b of liste) {
    if (b.typ === typ) summen.set(b.kategorie, (summen.get(b.kategorie) || 0) + b.betragCent);
  }
  return summen;
}

// Wie verändert eine Buchung den Stand eines Postens?
// Bei Vermögen steigt der Stand, wenn Geld hineinfließt.
// Bei Schulden sinkt der offene Betrag, wenn Geld hineinfließt (= Tilgung).
function wirkungAufPosten(b, p) {
  const rein = p.art === 'vermoegen' ? b.betragCent : -b.betragCent;
  switch (b.typ) {
    case 'einnahme': return b.postenId === p.id ? rein : 0;
    case 'ausgabe': return b.postenId === p.id ? -rein : 0;
    case 'umbuchung':
      if (b.nachId === p.id) return rein;
      if (b.vonId === p.id) return -rein;
      return 0;
    case 'wertaenderung': return b.postenId === p.id ? b.betragCent : 0;
    default: return 0;
  }
}

// Stand eines Postens am Ende des angegebenen Tages.
// Der Anfangsbestand gilt am Ende von anfangDatum und enthält alles bis dahin.
// Deshalb zählen nur Buchungen NACH anfangDatum. Vor anfangDatum ist der Stand unbekannt (0).
function standAm(p, datum) {
  if (datum < p.anfangDatum) return 0;
  let stand = p.anfangCent;
  for (const b of daten.buchungen) {
    if (b.datum > p.anfangDatum && b.datum <= datum) stand += wirkungAufPosten(b, p);
  }
  return stand;
}

function bilanzAm(datum) {
  const ergebnis = { vermoegen: 0, schulden: 0, liquide: 0, teuer: 0, netto: 0 };
  for (const p of daten.posten) {
    const stand = standAm(p, datum);
    if (p.art === 'vermoegen') {
      ergebnis.vermoegen += stand;
      if (LIQUIDE_GRUPPEN.has(p.gruppe)) ergebnis.liquide += stand;
    } else {
      ergebnis.schulden += stand;
      if (TEURE_GRUPPEN.has(p.gruppe)) ergebnis.teuer += stand;
    }
  }
  ergebnis.netto = ergebnis.vermoegen - ergebnis.schulden;
  return ergebnis;
}

function verwendungen(postenId) {
  const nutzt = (b) => b.postenId === postenId || b.vonId === postenId || b.nachId === postenId;
  return daten.buchungen.filter(nutzt).length + daten.wiederkehrend.filter(nutzt).length;
}

// Durchschnittliche Ausgaben pro Monat: dieser und die 2 Monate davor,
// gezählt werden nur Monate, in denen überhaupt etwas gebucht wurde.
function durchschnittAusgaben(jjjjmm) {
  const monate = [jjjjmm, ...vorherigeMonate(jjjjmm, 2)];
  const mitDaten = monate.filter((m) => daten.buchungen.some((b) => istFluss(b) && b.datum.startsWith(m)));
  if (mitDaten.length === 0) return 0;
  const gesamt = daten.buchungen
    .filter((b) => b.typ === 'ausgabe' && mitDaten.includes(b.datum.slice(0, 7)))
    .reduce((s, b) => s + b.betragCent, 0);
  return Math.round(gesamt / mitDaten.length);
}

// ---------------------------------------------------------------------
// Zeitraum-Filter
// ---------------------------------------------------------------------

const $ = (id) => document.getElementById(id);

function aktualisiereJahresAuswahl() {
  const auswahl = $('filter-jahr');
  const bisher = auswahl.value;
  const aktuell = heuteAlsText().slice(0, 4);
  const jahre = new Set([aktuell]);
  daten.buchungen.forEach((b) => jahre.add(b.datum.slice(0, 4)));
  daten.posten.forEach((p) => jahre.add(p.anfangDatum.slice(0, 4)));
  const sortiert = [...jahre].sort().reverse();

  auswahl.replaceChildren(
    el('option', { value: 'alle', text: 'Alle Jahre' }),
    ...sortiert.map((j) => el('option', { value: j, text: j })),
  );
  auswahl.value = sortiert.includes(bisher) || bisher === 'alle' ? bisher : aktuell;
}

// Liefert den gewählten Zeitraum und den Stichtag für die Bilanz
function zeitraum() {
  const jahr = $('filter-jahr').value;
  const monat = $('filter-monat').value;
  const heute = heuteAlsText();
  let von, bis, name;
  if (jahr === 'alle') {
    von = '0000-01-01'; bis = '9999-12-31'; name = 'gesamt';
  } else if (monat === 'alle') {
    von = `${jahr}-01-01`; bis = `${jahr}-12-31`; name = jahr;
  } else {
    von = `${jahr}-${monat}-01`; bis = monatsende(jahr, monat);
    name = `${MONATSNAMEN[Number(monat) - 1]} ${jahr}`;
  }
  // Stichtag: Ende des Zeitraums – aber nicht in der Zukunft
  const stichtag = bis < heute || von > heute ? bis : heute;
  return { von, bis, name, stichtag, monatGewaehlt: jahr !== 'alle' && monat !== 'alle' };
}

const buchungenIm = (z) => daten.buchungen.filter((b) => b.datum >= z.von && b.datum <= z.bis);

// ---------------------------------------------------------------------
// Tipps / Empfehlungen (einfache Faustregeln, alles lokal berechnet)
// ---------------------------------------------------------------------

function erzeugeEmpfehlungen(liste, z) {
  const tipps = [];
  const tipp = (stufe, titel, text) => tipps.push({ stufe, titel, text });

  const fluss = liste.filter(istFluss);
  const ein = summe(fluss, 'einnahme');
  const aus = summe(fluss, 'ausgabe');
  const cashflow = ein - aus;
  const proKategorie = kategorieSummen(fluss, 'ausgabe');
  const anzahlMonate = Math.max(1, new Set(fluss.map((b) => b.datum.slice(0, 7))).size);
  const hatPosten = daten.posten.length > 0;
  const bilanz = bilanzAm(z.stichtag);

  if (fluss.length === 0 && !hatPosten) {
    return [{ stufe: 'hinweis', titel: 'Los geht’s',
      text: 'Am schnellsten geht es mit dem „Schnellstart“: ein paar Fragen, und deine Bilanz steht. Oder trag unter „Buchungen“ einzelne Einnahmen und Ausgaben ein bzw. lade unter „Daten“ Beispieldaten.' }];
  }

  if (!hatPosten) {
    tipp('hinweis', 'Bilanz vervollständigen',
      'Lege unter „Vermögen & Schulden“ deine Konten, Ersparnisse und Kredite an. Dann siehst du dein Nettovermögen und bekommst Tipps zum Notgroschen.');
  }

  // Sparquote
  if (ein > 0) {
    const quote = cashflow / ein;
    if (cashflow < 0) {
      tipp('warnung', 'Mehr ausgegeben als eingenommen',
        `Im Zeitraum hast du ${centZuText(-cashflow)} mehr ausgegeben als eingenommen. Unter „Auswertung“ siehst du, wohin das Geld geflossen ist – dort lässt sich am ehesten sparen.`);
    } else if (quote < 0.1) {
      const fehlt = Math.round(ein / 10) - cashflow;
      const proMonat = anzahlMonate > 1 ? ` (etwa ${centZuText(Math.round(fehlt / anzahlMonate))} pro Monat)` : '';
      tipp('hinweis', 'Sparquote unter 10 %',
        `Dir bleiben ${prozent(quote)} deiner Einnahmen übrig. Als Faustregel gelten 10–20 %. Bis 10 % fehlen ${centZuText(fehlt)}${proMonat}.`);
    } else if (quote >= 0.2) {
      tipp('gut', 'Starke Sparquote', `Dir bleiben ${prozent(quote)} deiner Einnahmen übrig – mehr als die oft empfohlenen 20 %.`);
    } else {
      tipp('gut', 'Solide Sparquote', `Dir bleiben ${prozent(quote)} deiner Einnahmen übrig. Nächstes Ziel: 20 %.`);
    }
  } else if (aus > 0) {
    tipp('hinweis', 'Keine Einnahmen erfasst',
      'Im Zeitraum gibt es nur Ausgaben. Trage auch deine Einnahmen ein, damit Cashflow und Sparquote stimmen.');
  }

  // Teure Schulden
  if (bilanz.teuer > 0) {
    const reicht = bilanz.liquide >= bilanz.teuer ? ' Dein Guthaben auf Konten würde reichen, um sie auszugleichen.' : '';
    tipp('warnung', 'Dispo bzw. Kreditkarte ausgleichen',
      `Auf Dispo oder Kreditkarte sind ${centZuText(bilanz.teuer)} offen. Dafür fallen oft über 10 % Zinsen pro Jahr an – diese Schulden lohnt es sich zuerst zu tilgen.${reicht}`);
  }

  // Negatives Nettovermögen
  if (hatPosten && bilanz.netto < 0) {
    tipp('warnung', 'Schulden übersteigen das Vermögen',
      `Dein Nettovermögen liegt bei ${centZuText(bilanz.netto)}. Ein fester Tilgungsplan hilft: Lege fest, wie viel du jeden Monat per Umbuchung zurückzahlst.`);
  }

  // Notgroschen
  const schnitt = durchschnittAusgaben(z.stichtag.slice(0, 7));
  if (daten.posten.some((p) => p.art === 'vermoegen') && schnitt > 0) {
    const monate = bilanz.liquide / schnitt;
    const monateText = monate.toLocaleString('de-DE', { maximumFractionDigits: 1 });
    if (monate < 3) {
      tipp(monate < 1 ? 'warnung' : 'hinweis', 'Notgroschen aufbauen',
        `Dein schnell verfügbares Geld (${centZuText(bilanz.liquide)}) reicht für etwa ${monateText} Monate Ausgaben. Empfohlen werden 3–6 Monate, bei dir also ${centZuText(schnitt * 3)} bis ${centZuText(schnitt * 6)}.`);
    } else if (monate <= 12) {
      tipp('gut', 'Notgroschen vorhanden',
        `Dein schnell verfügbares Geld reicht für etwa ${monateText} Monate Ausgaben – empfohlen sind mindestens 3–6 Monate.`);
    } else {
      tipp('hinweis', 'Viel Geld auf Konten',
        `Dein schnell verfügbares Geld reicht für über ${Math.floor(monate)} Monate Ausgaben. Für Geld, das du lange nicht brauchst, kann sich eine Anlage mit mehr Rendite lohnen – auf dem Konto verliert es durch Inflation an Wert.`);
    }
  }

  // Wohnkosten
  const wohnen = proKategorie.get('Wohnen') || 0;
  if (ein > 0 && wohnen / ein > 0.35) {
    tipp('hinweis', 'Hohe Wohnkosten',
      `Wohnen macht ${prozent(wohnen / ein)} deiner Einnahmen aus. Als Faustregel gilt: höchstens etwa ein Drittel.`);
  }

  // Abos
  const abos = proKategorie.get('Abos') || 0;
  if (abos > 0) {
    const proMonat = Math.round(abos / anzahlMonate);
    tipp('hinweis', 'Abos prüfen',
      `Deine Abos kosten etwa ${centZuText(proMonat)} pro Monat – rund ${centZuText(proMonat * 12)} im Jahr. Nutzt du alle noch?`);
  }

  // Auswärts essen
  const restaurant = proKategorie.get('Restaurant & Café') || 0;
  const lebensmittel = proKategorie.get('Lebensmittel') || 0;
  if (restaurant >= 5000 && lebensmittel > 0 && restaurant > lebensmittel / 2) {
    tipp('hinweis', 'Auswärts essen',
      `Für Restaurant & Café hast du ${centZuText(restaurant)} ausgegeben – ${prozent(restaurant / lebensmittel)} deiner Lebensmittel-Ausgaben. Öfter selbst kochen ist ein einfacher Spar-Hebel.`);
  }

  // Größter Ausgabeposten (ohne Wohnen)
  if (aus > 0) {
    const [gross] = [...proKategorie].filter(([k]) => k !== 'Wohnen').sort((a, b) => b[1] - a[1]);
    if (gross && gross[1] / aus > 0.25) {
      tipp('hinweis', `Größter Ausgabeposten: ${gross[0]}`,
        `${gross[0]} macht ${prozent(gross[1] / aus)} deiner Ausgaben aus (${centZuText(gross[1])}). Hier lohnt ein genauer Blick.`);
    }
  }

  // Anstieg gegenüber den Vormonaten (nur wenn ein einzelner Monat gewählt ist)
  if (z.monatGewaehlt) {
    const vorher = vorherigeMonate(z.von.slice(0, 7), 3)
      .filter((m) => daten.buchungen.some((b) => istFluss(b) && b.datum.startsWith(m)));
    if (vorher.length > 0) {
      const anstiege = [];
      for (const [kategorie, wert] of proKategorie) {
        const frueher = daten.buchungen
          .filter((b) => b.typ === 'ausgabe' && b.kategorie === kategorie && vorher.includes(b.datum.slice(0, 7)))
          .reduce((s, b) => s + b.betragCent, 0);
        const schnittKat = Math.round(frueher / vorher.length);
        const mehr = wert - schnittKat;
        if (mehr >= 2000 && wert > schnittKat * 1.25) anstiege.push({ kategorie, wert, schnittKat, mehr });
      }
      anstiege.sort((a, b) => b.mehr - a.mehr).slice(0, 2).forEach((a) => {
        tipp('hinweis', `${a.kategorie}: mehr als sonst`,
          `Diesen Monat ${centZuText(a.wert)} – ${centZuText(a.mehr)} mehr als im Schnitt der Vormonate (${centZuText(a.schnittKat)}).`);
      });
    }
  }

  const reihenfolge = { warnung: 0, hinweis: 1, gut: 2 };
  return tipps.sort((a, b) => reihenfolge[a.stufe] - reihenfolge[b.stufe]);
}

// ---------------------------------------------------------------------
// Hilfsfunktion zum Erzeugen von HTML-Elementen
// (textContent statt innerHTML: eingegebener Text kann keinen Code ausführen)
// ---------------------------------------------------------------------

function el(tag, eigenschaften = {}, kinder = []) {
  const e = document.createElement(tag);
  for (const [k, v] of Object.entries(eigenschaften)) {
    if (k === 'class') e.className = v;
    else if (k === 'text') e.textContent = v;
    else e.setAttribute(k, v);
  }
  for (const kind of [].concat(kinder)) if (kind !== null && kind !== undefined) e.append(kind);
  return e;
}

const vorzeichenKlasse = (cent) => (cent > 0 ? 'positiv' : cent < 0 ? 'negativ' : '');

// ---------------------------------------------------------------------
// Anzeige: Hauptmenü
// ---------------------------------------------------------------------

function zeigeMenue() {
  const heute = heuteAlsText();
  const [j, m, t] = heute.split('-').map(Number);
  $('menue-datum').textContent = new Date(j, m - 1, t).toLocaleDateString('de-DE', { weekday: 'long', day: 'numeric', month: 'long', year: 'numeric' });
  const netto = $('menue-netto');
  if (daten.posten.length > 0) {
    const wert = bilanzAm(heute).netto;
    netto.textContent = centZuText(wert);
    netto.className = vorzeichenKlasse(wert);
  } else {
    netto.textContent = '–';
    netto.className = '';
  }
  const monat = daten.buchungen.filter((b) => istFluss(b) && b.datum.startsWith(heute.slice(0, 7)));
  const cashflow = summe(monat, 'einnahme') - summe(monat, 'ausgabe');
  const cf = $('menue-cashflow');
  cf.textContent = monat.length ? centZuText(cashflow) : '–';
  cf.className = monat.length ? vorzeichenKlasse(cashflow) : '';

  $('menue-sparquote').textContent = `${String(daten.sparen.zielQuote).replace('.', ',')} %`;
  const veraltet = datenWarnung();   // sparen.js
  $('menue-inflation-titel').textContent = `Inflation (${INFLATION_AKTUELL.zeitraum.replace(/ \(.*\)$/, '')}${INFLATION_AKTUELL.live ? ' · live' : ''})`;
  $('menue-inflation').textContent = `${String(INFLATION_AKTUELL.wert).replace('.', ',')} %${veraltet ? ' ⚠' : ''}`;
  $('menue-inflation').className = veraltet ? 'warntext' : '';
  $('menue-inflation').title = veraltet || '';
  zeigeMenueInvestieren();   // investieren.js
  zeigeMenueVwl();           // volkswirtschaft.js
  zeigeMenuePlan();          // investmentplan.js
}

// ---------------------------------------------------------------------
// Anzeige: Überblick
// ---------------------------------------------------------------------

function zeigeKennzahlen(liste) {
  const ein = summe(liste, 'einnahme');
  const aus = summe(liste, 'ausgabe');
  const cashflow = ein - aus;

  $('summe-einnahmen').textContent = centZuText(ein);
  $('summe-ausgaben').textContent = centZuText(aus);

  const cf = $('summe-cashflow');
  cf.textContent = centZuText(cashflow);
  cf.className = 'kachel-wert ' + vorzeichenKlasse(cashflow);

  const quote = $('sparquote');
  quote.textContent = ein > 0 ? prozent(cashflow / ein) : '–';
  quote.className = 'kachel-wert ' + vorzeichenKlasse(cashflow);
}

function bilanzSeite(art, stichtag) {
  const titel = art === 'vermoegen' ? 'Vermögen' : 'Schulden';
  const seite = el('div', { class: `bilanz-seite ${art === 'vermoegen' ? 'vermoegen' : 'schulden'}` }, el('h3', { text: titel }));
  const posten = daten.posten.filter((p) => p.art === art);
  let gesamt = 0;

  if (posten.length === 0) {
    seite.append(el('p', { class: 'leer', text: art === 'vermoegen' ? 'Noch kein Vermögen eingetragen.' : 'Keine Schulden eingetragen.' }));
  }
  for (const gruppe of GRUPPEN[art]) {
    const inGruppe = posten.filter((p) => p.gruppe === gruppe);
    if (inGruppe.length === 0) continue;
    seite.append(el('div', { class: 'bilanz-gruppe', text: gruppe }));
    for (const p of inGruppe) {
      const stand = standAm(p, stichtag);
      gesamt += stand;
      seite.append(el('div', { class: 'bilanz-zeile' }, [
        el('span', { text: p.name }),
        el('span', { class: 'wert', text: centZuText(stand) }),
      ]));
    }
  }
  seite.append(el('div', { class: 'bilanz-zeile bilanz-summe' }, [
    el('span', { text: `Summe ${titel}` }),
    el('span', { class: 'wert', text: centZuText(gesamt) }),
  ]));
  return seite;
}

function zeigeBilanz(z) {
  $('bilanz-stichtag').textContent = `Stand: ${datumDeutsch(z.stichtag)}`;
  const behaelter = $('bilanz');
  const bilanz = bilanzAm(z.stichtag);

  const nettoTeile = [
    el('div', {}, [
      el('strong', { text: 'Nettovermögen' }),
      el('div', { class: 'hinweis', text: 'Vermögen − Schulden = was dir wirklich gehört' }),
    ]),
    el('span', { class: `netto-wert ${vorzeichenKlasse(bilanz.netto)}`, text: centZuText(bilanz.netto) }),
  ];

  const kinder = [
    el('div', { class: 'bilanz' }, [bilanzSeite('vermoegen', z.stichtag), bilanzSeite('schuld', z.stichtag)]),
    el('div', { class: 'netto-box' }, nettoTeile),
  ];
  if (daten.posten.length === 0) {
    const link = el('a', { href: '#/finanzen/posten', text: 'Jetzt Posten anlegen →' });
    kinder.push(el('p', { class: 'hinweis', style: 'margin-top:12px' }, link));
  }
  behaelter.replaceChildren(...kinder);
}

function zeigeEmpfehlungen(liste, z) {
  const tipps = erzeugeEmpfehlungen(liste, z);
  $('empfehlungen').replaceChildren(...tipps.map((t) => el('div', { class: `tipp tipp-${t.stufe}` }, [
    el('strong', { text: t.titel }),
    el('p', { text: t.text }),
  ])));
}

function zeige503020(liste) {
  const behaelter = $('regel-503020');
  const ein = summe(liste, 'einnahme');
  if (ein === 0) {
    behaelter.replaceChildren(el('p', { class: 'leer', text: 'Für den Check braucht es Einnahmen im Zeitraum.' }));
    return;
  }
  const aus = summe(liste, 'ausgabe');
  const notwendig = liste.filter((b) => b.typ === 'ausgabe' && NOTWENDIG.has(b.kategorie)).reduce((s, b) => s + b.betragCent, 0);
  const wuensche = aus - notwendig;
  const gespart = Math.max(0, ein - aus);

  const zeilen = [
    { name: 'Notwendiges', wert: notwendig, ziel: 0.5, hoechstens: true },
    { name: 'Wünsche', wert: wuensche, ziel: 0.3, hoechstens: true },
    { name: 'Gespart / übrig', wert: gespart, ziel: 0.2, hoechstens: false },
  ].map((z) => {
    const anteil = z.wert / ein;
    const ok = z.hoechstens ? anteil <= z.ziel : anteil >= z.ziel;
    const fuellung = el('div', { class: 'balken-fuellung' });
    fuellung.style.width = `${Math.min(100, anteil * 100)}%`;
    fuellung.style.background = ok ? 'var(--status-gut)' : 'var(--status-warnung)';
    return el('div', { class: 'balken-zeile' }, [
      el('div', { class: 'balken-kopf' }, [
        el('span', {}, [
          el('span', { class: `status-symbol ${ok ? 'gut' : 'warnung'}`, 'aria-label': ok ? 'erreicht' : 'nicht erreicht', text: ok ? '✓' : '!' }),
          `${z.name} (${z.hoechstens ? 'max.' : 'min.'} ${prozent(z.ziel)})`,
        ]),
        el('span', { class: 'wert', text: `${centZuText(z.wert)} · ${prozent(anteil)}` }),
      ]),
      el('div', { class: 'balken-spur' }, fuellung),
    ]);
  });
  zeilen.push(el('p', { class: 'kleingedrucktes', text: `Als notwendig zählen: ${[...NOTWENDIG].join(', ')}.` }));
  behaelter.replaceChildren(...zeilen);
}

// ---------------------------------------------------------------------
// Anzeige: Auswertung
// ---------------------------------------------------------------------

function zeigeVerlauf() {
  const jahr = $('filter-jahr').value;
  $('verlauf-titel').textContent = jahr === 'alle' ? 'Verlauf nach Jahren' : `Verlauf ${jahr} nach Monaten`;

  const fluss = daten.buchungen.filter(istFluss);
  const abschnitte = jahr === 'alle'
    ? [...new Set(fluss.map((b) => b.datum.slice(0, 4)))].sort().map((j) => ({ name: j, praefix: j }))
    : MONATSNAMEN.map((name, i) => ({ name, praefix: `${jahr}-${zweistellig(i + 1)}` }));

  const zeilen = abschnitte.map((a) => {
    const teil = fluss.filter((b) => b.datum.startsWith(a.praefix));
    const ein = summe(teil, 'einnahme');
    const aus = summe(teil, 'ausgabe');
    return { name: a.name, ein, aus, cashflow: ein - aus };
  });

  zeichneDiagramm($('diagramm-verlauf'), {
    art: 'balken', titel: 'Einnahmen und Ausgaben', beschriftungen: zeilen.map((z) => z.name),
    serien: [
      { name: 'Einnahmen', werte: zeilen.map((z) => z.ein), farbe: 'var(--serie-1)' },
      { name: 'Ausgaben', werte: zeilen.map((z) => z.aus), farbe: 'var(--serie-2)' },
    ],
  });

  const kopf = el('tr', {}, [
    el('th', { text: jahr === 'alle' ? 'Jahr' : 'Monat' }),
    el('th', { class: 'zahl', text: 'Einnahmen' }),
    el('th', { class: 'zahl', text: 'Ausgaben' }),
    el('th', { class: 'zahl', text: 'Cashflow' }),
  ]);
  const koerper = zeilen.map((z) => el('tr', {}, [
    el('td', { text: z.name }),
    el('td', { class: 'zahl positiv', text: centZuText(z.ein) }),
    el('td', { class: 'zahl negativ', text: centZuText(z.aus) }),
    el('td', { class: 'zahl ' + vorzeichenKlasse(z.cashflow), text: centZuText(z.cashflow) }),
  ]));
  $('tabelle-verlauf').replaceChildren(el('thead', {}, kopf), el('tbody', {}, koerper));
}

function zeigeKategorien(behaelter, liste, typ) {
  const summen = kategorieSummen(liste, typ);
  const gesamt = [...summen.values()].reduce((a, b) => a + b, 0);

  if (gesamt === 0) {
    behaelter.replaceChildren(el('p', { class: 'leer', text: 'Keine Buchungen in diesem Zeitraum.' }));
    return;
  }

  const farbe = typ === 'einnahme' ? 'var(--serie-1)' : 'var(--serie-2)';
  const zeilen = [...summen.entries()]
    .sort((a, b) => b[1] - a[1])
    .map(([kategorie, wert]) => {
      const anteil = wert / gesamt;
      const fuellung = el('div', { class: 'balken-fuellung' });
      fuellung.style.width = `${anteil * 100}%`;
      fuellung.style.background = farbe;
      return el('div', { class: 'balken-zeile' }, [
        el('div', { class: 'balken-kopf' }, [
          el('span', { text: kategorie }),
          el('span', { class: 'wert', text: `${centZuText(wert)} · ${prozent(anteil)}` }),
        ]),
        el('div', { class: 'balken-spur' }, fuellung),
      ]);
    });
  behaelter.replaceChildren(...zeilen);
}

function zeigeNettoVerlauf() {
  const behaelter = $('diagramm-netto');
  if (daten.posten.length === 0) {
    behaelter.replaceChildren(el('p', { class: 'leer', text: 'Lege unter „Vermögen & Schulden“ Posten an, um die Entwicklung zu sehen.' }));
    return;
  }
  const jahr = $('filter-jahr').value;
  const heute = heuteAlsText();
  const abschnitte = [];

  if (jahr === 'alle') {
    const jahre = [...daten.buchungen.map((b) => b.datum), ...daten.posten.map((p) => p.anfangDatum)].map((d) => Number(d.slice(0, 4)));
    const erstes = Math.min(...jahre);
    for (let j = erstes; j <= Number(heute.slice(0, 4)); j++) {
      const ende = `${j}-12-31`;
      abschnitte.push({ name: String(j), stichtag: ende < heute ? ende : heute });
    }
    $('netto-titel').textContent = 'Entwicklung des Nettovermögens nach Jahren';
  } else {
    for (let m = 1; m <= 12; m++) {
      if (`${jahr}-${zweistellig(m)}-01` > heute) break;
      const ende = monatsende(jahr, m);
      abschnitte.push({ name: MONATSNAMEN[m - 1], stichtag: ende < heute ? ende : heute });
    }
    $('netto-titel').textContent = `Entwicklung des Nettovermögens ${jahr}`;
  }

  zeichneDiagramm(behaelter, {
    art: 'balken', titel: 'Nettovermögen', beschriftungen: abschnitte.map((a) => a.name),
    serien: [{ name: 'Nettovermögen', werte: abschnitte.map((a) => bilanzAm(a.stichtag).netto), farbe: (wert) => (wert >= 0 ? 'var(--pos)' : 'var(--neg)') }],
  });
}

// ---------------------------------------------------------------------
// Anzeige: Buchungen
// ---------------------------------------------------------------------

const postenName = (id) => findePosten(id)?.name ?? '–';

function zeigeBuchungsliste(liste) {
  const tabelle = $('tabelle-buchungen');
  if (liste.length === 0) {
    tabelle.replaceChildren(el('tbody', {}, el('tr', {}, el('td', { class: 'leer', text: 'Keine Buchungen in diesem Zeitraum.' }))));
    return;
  }
  const kopf = el('tr', {}, ['Datum', 'Art', 'Kategorie / Details', 'Posten', 'Beschreibung'].map((t) => el('th', { text: t }))
    .concat([el('th', { class: 'zahl', text: 'Betrag' }), el('th', { text: '' })]));

  const sortiert = [...liste].sort((a, b) => b.datum.localeCompare(a.datum));
  const zeilen = sortiert.map((b) => {
    let details, posten, betragText, betragKlasse;
    switch (b.typ) {
      case 'einnahme':
        details = b.kategorie; posten = b.postenId ? postenName(b.postenId) : '–';
        betragText = `+ ${centZuText(b.betragCent)}`; betragKlasse = 'positiv';
        break;
      case 'ausgabe':
        details = b.kategorie; posten = b.postenId ? postenName(b.postenId) : '–';
        betragText = `− ${centZuText(b.betragCent)}`; betragKlasse = 'negativ';
        break;
      case 'umbuchung':
        details = `${postenName(b.vonId)} → ${postenName(b.nachId)}`; posten = '';
        betragText = centZuText(b.betragCent); betragKlasse = '';
        break;
      default: // wertaenderung
        details = 'Stand angepasst'; posten = postenName(b.postenId);
        betragText = (b.betragCent > 0 ? '+ ' : '') + centZuText(b.betragCent); betragKlasse = '';
    }
    const knopf = el('button', { type: 'button', class: 'knopf-klein knopf-gefahr', text: 'Löschen' });
    knopf.addEventListener('click', () => loescheBuchung(b.id));
    return el('tr', {}, [
      el('td', { text: datumDeutsch(b.datum) }),
      el('td', {}, [
        el('span', { class: 'art-marke', text: TYP_NAMEN[b.typ] }),
        b.vorlageId ? el('span', { class: 'art-marke wiederkehrend', title: 'Automatisch aus einer wiederkehrenden Buchung', text: '↻' }) : null,
      ]),
      el('td', { text: details }),
      el('td', { text: posten }),
      el('td', { class: 'umbruch', text: b.beschreibung || '' }),
      el('td', { class: `zahl ${betragKlasse}`, text: betragText }),
      el('td', { class: 'aktionen' }, knopf),
    ]);
  });
  tabelle.replaceChildren(el('thead', {}, kopf), el('tbody', {}, zeilen));
}

// Auswahlliste mit allen Posten, gruppiert nach Vermögen / Schulden
function fuellePostenAuswahl(auswahl, leerText) {
  const bisher = auswahl.value;
  const kinder = [];
  if (leerText !== null) kinder.push(el('option', { value: '', text: leerText }));
  for (const [art, titel] of [['vermoegen', 'Vermögen'], ['schuld', 'Schulden']]) {
    const posten = daten.posten.filter((p) => p.art === art);
    if (posten.length) kinder.push(el('optgroup', { label: titel }, posten.map((p) => el('option', { value: p.id, text: p.name }))));
  }
  auswahl.replaceChildren(...kinder);
  if ([...auswahl.options].some((o) => o.value === bisher)) auswahl.value = bisher;
}

function fuelleKategorien() {
  const typ = $('eingabe-typ').value;
  if (!KATEGORIEN[typ]) return;
  const bisher = $('eingabe-kategorie').value;
  $('eingabe-kategorie').replaceChildren(...KATEGORIEN[typ].map((k) => el('option', { value: k, text: k })));
  if (KATEGORIEN[typ].includes(bisher)) $('eingabe-kategorie').value = bisher;
}

// Zeigt nur die Felder, die zur gewählten Buchungsart passen
function aktualisiereFormular() {
  const typ = $('eingabe-typ').value;
  document.querySelectorAll('#formular [data-fuer]').forEach((feld) => {
    feld.hidden = !feld.dataset.fuer.split(' ').includes(typ);
  });
  $('wiederholen-optionen').hidden = typ === 'wertaenderung' || !$('eingabe-wiederholen').checked;
  fuelleKategorien();
  fuellePostenAuswahl($('eingabe-posten'), '– kein Posten –');
  fuellePostenAuswahl($('eingabe-von'), null);
  fuellePostenAuswahl($('eingabe-nach'), null);
  fuellePostenAuswahl($('eingabe-wert-posten'), null);
  $('label-posten').textContent = typ === 'einnahme' ? 'Eingegangen auf (optional)' : 'Bezahlt von (optional)';

  const info = $('formular-info');
  if ((typ === 'umbuchung' && daten.posten.length < 2) || (typ === 'wertaenderung' && daten.posten.length < 1)) {
    info.textContent = `Dafür brauchst du ${typ === 'umbuchung' ? 'mindestens zwei Posten' : 'mindestens einen Posten'}. Lege sie unter „Vermögen & Schulden“ an.`;
  } else if (typ === 'umbuchung') {
    info.textContent = 'Bei einer Umbuchung wechselt Geld nur den Ort – sie zählt nicht als Ausgabe. Beispiele: Sparen (Girokonto → Tagesgeld), Kredit tilgen (Girokonto → Kredit), Kredit aufnehmen (Kredit → Girokonto).';
  } else if (typ === 'wertaenderung') {
    const p = findePosten($('eingabe-wert-posten').value);
    const datum = $('eingabe-datum').value || heuteAlsText();
    $('label-neuer-stand').textContent = p?.art === 'schuld' ? 'Neuer offener Betrag (€)' : 'Neuer Stand (€)';
    info.textContent = 'Für Werte, die sich ohne Geldbewegung ändern, z. B. Depotkurs oder Wert des Autos.'
      + (p ? ` Bisheriger Stand am ${datumDeutsch(datum)}: ${centZuText(standAm(p, datum))}.` : '');
  } else if (daten.posten.length === 0) {
    info.textContent = 'Tipp: Wenn du unter „Vermögen & Schulden“ Posten anlegst, kannst du hier wählen, von welchem Konto bezahlt wurde – der Kontostand passt sich dann automatisch an.';
  } else {
    info.textContent = '';
  }
}

// ---------------------------------------------------------------------
// Anzeige: Vermögen & Schulden (Posten verwalten)
// ---------------------------------------------------------------------

let bearbeitePostenId = null;

function zeigePostenListen() {
  const heute = heuteAlsText();
  for (const [art, tabellenId] of [['vermoegen', 'tabelle-vermoegen'], ['schuld', 'tabelle-schulden']]) {
    const tabelle = $(tabellenId);
    const posten = daten.posten.filter((p) => p.art === art);
    if (posten.length === 0) {
      tabelle.replaceChildren(el('tbody', {}, el('tr', {}, el('td', { class: 'leer', text: 'Noch keine Einträge.' }))));
      continue;
    }
    const kopf = el('tr', {}, [
      el('th', { text: 'Name' }), el('th', { text: 'Gruppe' }),
      el('th', { class: 'zahl', text: art === 'vermoegen' ? 'Stand heute' : 'Offen heute' }), el('th', { text: '' }),
    ]);
    const zeilen = posten.map((p) => {
      const bearbeiten = el('button', { type: 'button', class: 'knopf-klein', text: 'Bearbeiten' });
      bearbeiten.addEventListener('click', () => starteBearbeitung(p.id));
      const loeschen = el('button', { type: 'button', class: 'knopf-klein knopf-gefahr', text: 'Löschen' });
      loeschen.addEventListener('click', () => loeschePosten(p.id));
      return el('tr', {}, [
        el('td', { class: 'umbruch', text: p.name }),
        el('td', { text: p.gruppe }),
        el('td', { class: 'zahl', text: centZuText(standAm(p, heute)) }),
        el('td', { class: 'aktionen' }, [bearbeiten, loeschen]),
      ]);
    });
    tabelle.replaceChildren(el('thead', {}, kopf), el('tbody', {}, zeilen));
  }
}

function fuelleGruppen() {
  const art = $('posten-art').value;
  const bisher = $('posten-gruppe').value;
  $('posten-gruppe').replaceChildren(...GRUPPEN[art].map((g) => el('option', { value: g, text: g })));
  if (GRUPPEN[art].includes(bisher)) $('posten-gruppe').value = bisher;
  $('label-anfang').textContent = art === 'vermoegen' ? 'Stand (€)' : 'Offener Betrag (€)';
}

function setzePostenFormularZurueck() {
  bearbeitePostenId = null;
  $('posten-formular').reset();
  $('posten-art').disabled = false;
  $('posten-datum').value = heuteAlsText();
  $('posten-titel').textContent = 'Neuer Posten';
  $('posten-speichern').textContent = 'Posten anlegen';
  $('posten-abbrechen').hidden = true;
  $('posten-fehler').hidden = true;
  fuelleGruppen();
}

function starteBearbeitung(id) {
  const p = findePosten(id);
  if (!p) return;
  bearbeitePostenId = id;
  $('posten-art').value = p.art;
  // Die Art (Vermögen/Schulden) darf sich nicht mehr ändern, wenn Buchungen den Posten nutzen
  $('posten-art').disabled = verwendungen(id) > 0;
  fuelleGruppen();
  $('posten-gruppe').value = p.gruppe;
  $('posten-name').value = p.name;
  $('posten-anfang').value = centZuText(p.anfangCent).replace(' €', '');
  $('posten-datum').value = p.anfangDatum;
  $('posten-titel').textContent = `„${p.name}“ bearbeiten`;
  $('posten-speichern').textContent = 'Änderungen speichern';
  $('posten-abbrechen').hidden = false;
  $('posten-formular').scrollIntoView({ behavior: 'smooth', block: 'center' });
  $('posten-name').focus();
}

function speicherePosten(ereignis) {
  ereignis.preventDefault();
  const fehler = $('posten-fehler');
  const zeigeFehler = (text) => { fehler.textContent = text; fehler.hidden = false; };

  const name = $('posten-name').value.trim();
  const anfangText = $('posten-anfang').value.trim();
  const anfangCent = anfangText === '' ? 0 : textZuCent(anfangText);
  const datum = $('posten-datum').value;

  if (!name) return zeigeFehler('Bitte einen Namen eingeben, z. B. „Girokonto“.');
  if (anfangCent === null) return zeigeFehler('Bitte einen gültigen Betrag eingeben (z. B. 1.250,00).');
  if (!istDatum(datum)) return zeigeFehler('Bitte ein Datum wählen.');
  fehler.hidden = true;

  const werte = { art: $('posten-art').value, name, gruppe: $('posten-gruppe').value, anfangCent, anfangDatum: datum };
  if (bearbeitePostenId) {
    const p = findePosten(bearbeitePostenId);
    Object.assign(p, werte);
  } else {
    daten.posten.push({ id: neueId(), ...werte });
  }
  speichere();
  setzePostenFormularZurueck();
  aktualisiere();
}

function loeschePosten(id) {
  const p = findePosten(id);
  const anzahl = verwendungen(id);
  if (anzahl > 0) {
    alert(`„${p.name}“ wird in ${anzahl} Buchung(en) bzw. wiederkehrenden Buchungen verwendet. Lösche zuerst diese.`);
    return;
  }
  if (!confirm(`Posten „${p.name}“ wirklich löschen?`)) return;
  daten.posten = daten.posten.filter((x) => x.id !== id);
  if (bearbeitePostenId === id) setzePostenFormularZurueck();
  speichere();
  aktualisiere();
}

// ---------------------------------------------------------------------
// Aktionen: Buchungen
// ---------------------------------------------------------------------

function fuegeBuchungHinzu(ereignis) {
  ereignis.preventDefault();
  const fehler = $('formular-fehler');
  const zeigeFehler = (text) => { fehler.textContent = text; fehler.hidden = false; };

  const typ = $('eingabe-typ').value;
  const datum = $('eingabe-datum').value;
  const beschreibung = $('eingabe-beschreibung').value.trim();
  if (!istDatum(datum)) return zeigeFehler('Bitte ein Datum wählen.');

  let buchung;
  if (typ === 'einnahme' || typ === 'ausgabe') {
    const betragCent = textZuCent($('eingabe-betrag').value);
    if (!(betragCent > 0)) return zeigeFehler('Bitte einen gültigen Betrag größer als 0 eingeben (z. B. 12,50).');
    buchung = { typ, datum, betragCent, kategorie: $('eingabe-kategorie').value, postenId: $('eingabe-posten').value || null };
  } else if (typ === 'umbuchung') {
    const betragCent = textZuCent($('eingabe-betrag').value);
    const vonId = $('eingabe-von').value;
    const nachId = $('eingabe-nach').value;
    if (daten.posten.length < 2) return zeigeFehler('Lege zuerst mindestens zwei Posten unter „Vermögen & Schulden“ an.');
    if (!(betragCent > 0)) return zeigeFehler('Bitte einen gültigen Betrag größer als 0 eingeben (z. B. 200,00).');
    if (vonId === nachId) return zeigeFehler('„Von“ und „Nach“ müssen verschiedene Posten sein.');
    buchung = { typ, datum, betragCent, vonId, nachId };
  } else {
    const p = findePosten($('eingabe-wert-posten').value);
    if (!p) return zeigeFehler('Lege zuerst einen Posten unter „Vermögen & Schulden“ an.');
    const neuerStand = textZuCent($('eingabe-neuer-stand').value);
    if (neuerStand === null) return zeigeFehler('Bitte den neuen Stand als Betrag eingeben (z. B. 2.300,00).');
    const aenderung = neuerStand - standAm(p, datum);
    if (aenderung === 0) return zeigeFehler('Der neue Stand ist gleich dem bisherigen – es gibt nichts zu buchen.');
    buchung = { typ, datum, betragCent: aenderung, postenId: p.id };
  }
  fehler.hidden = true;

  if ($('eingabe-wiederholen').checked && typ !== 'wertaenderung') {
    // Wiederkehrende Buchung anlegen (erfassung.js); fällige Termine werden sofort eingetragen
    const ende = $('eingabe-wiederholen-bis').value || null;
    if (ende && ende < datum) return zeigeFehler('Das Enddatum liegt vor dem ersten Termin.');
    erstelleVorlage({ ...buchung, beschreibung }, Number($('eingabe-rhythmus').value), ende);
    $('eingabe-wiederholen').checked = false;
  } else {
    daten.buchungen.push({ id: neueId(), ...buchung, beschreibung });
  }
  speichere();

  $('eingabe-betrag').value = '';
  $('eingabe-neuer-stand').value = '';
  $('eingabe-beschreibung').value = '';
  aktualisiere();
  (typ === 'wertaenderung' ? $('eingabe-neuer-stand') : $('eingabe-betrag')).focus();
}

function loescheBuchung(id) {
  if (!confirm('Diese Buchung wirklich löschen?')) return;
  daten.buchungen = daten.buchungen.filter((b) => b.id !== id);
  speichere();
  aktualisiere();
}

// ---------------------------------------------------------------------
// Aktionen: Daten (Sicherung, Beispieldaten, Löschen)
// ---------------------------------------------------------------------

function exportiere() {
  const inhalt = { app: 'finanzplaner', version: 2, exportiertAm: heuteAlsText(), ...daten };
  const blob = new Blob([JSON.stringify(inhalt, null, 2)], { type: 'application/json' });
  const link = el('a', { href: URL.createObjectURL(blob), download: `finanzen-sicherung-${heuteAlsText()}.json` });
  document.body.append(link);
  link.click();
  link.remove();
  URL.revokeObjectURL(link.href);
}

function importiere(ereignis) {
  const datei = ereignis.target.files[0];
  if (!datei) return;
  const leser = new FileReader();
  leser.onload = () => {
    try {
      const roh = JSON.parse(leser.result);
      if (!Array.isArray(roh) && !(roh && Array.isArray(roh.buchungen))) throw new Error('Unbekanntes Format');
      const neu = bereinige(roh);
      const frage = `Gefunden: ${neu.posten.length} Posten und ${neu.buchungen.length} Buchungen.\n`
        + 'Deine aktuellen Daten werden dadurch ERSETZT. Fortfahren?';
      if (!confirm(frage)) return;
      daten = neu;
      speichere();
      setzePostenFormularZurueck();
      aktualisiere();
    } catch {
      alert('Die Datei konnte nicht gelesen werden. Ist es eine Sicherung aus dieser App?');
    } finally {
      ereignis.target.value = '';
    }
  };
  leser.readAsText(datei);
}

// Frei erfundene Beispieldaten (Skill "testdaten"), alle mit "(Beispiel)" gekennzeichnet
function ladeBeispieldaten() {
  const hinweis = daten.buchungen.length || daten.posten.length
    ? 'Beispieldaten werden zu deinen vorhandenen Daten HINZUGEFÜGT. Fortfahren?'
    : 'Erfundene Beispieldaten laden?';
  if (!confirm(hinweis)) return;

  const heute = heuteAlsText();
  const jahr = heute.slice(0, 4);
  const bisMonat = Number(heute.slice(5, 7));
  const start = `${Number(jahr) - 1}-12-31`; // Kontostände zum Jahreswechsel
  const zufallCent = (minCent, maxCent) => minCent + Math.floor(Math.random() * (maxCent - minCent + 1));

  const posten = {
    giro: { id: neueId(), art: 'vermoegen', name: 'Girokonto (Musterbank)', gruppe: 'Girokonto & Bargeld', anfangCent: 120000, anfangDatum: start },
    tagesgeld: { id: neueId(), art: 'vermoegen', name: 'Tagesgeld (Beispiel)', gruppe: 'Tagesgeld & Sparkonto', anfangCent: 250000, anfangDatum: start },
    depot: { id: neueId(), art: 'vermoegen', name: 'ETF-Depot (Beispiel)', gruppe: 'Wertpapiere & Depot', anfangCent: 180000, anfangDatum: start },
    kredit: { id: neueId(), art: 'schuld', name: 'Autokredit (Beispiel)', gruppe: 'Ratenkredit', anfangCent: 600000, anfangDatum: start },
  };

  const buchungen = [];
  const add = (b) => buchungen.push({ id: neueId(), ...b });

  for (let m = 1; m <= bisMonat; m++) {
    const tag = (t) => `${jahr}-${zweistellig(m)}-${zweistellig(t)}`;
    if (tag(1) > heute) break;
    const bis = (t) => tag(t) <= heute; // keine Buchungen in der Zukunft
    const ausgabe = (t, betragCent, kategorie, beschreibung) => bis(t) && add({ typ: 'ausgabe', datum: tag(t), betragCent, kategorie, postenId: posten.giro.id, beschreibung });

    add({ typ: 'einnahme', datum: tag(1), betragCent: 240000, kategorie: 'Gehalt', postenId: posten.giro.id, beschreibung: 'Gehalt Beispiel GmbH (Beispiel)' });
    if (m % 3 === 0 && bis(15)) add({ typ: 'einnahme', datum: tag(15), betragCent: zufallCent(15000, 40000), kategorie: 'Nebenjob', postenId: posten.giro.id, beschreibung: 'Nachhilfe (Beispiel)' });

    ausgabe(3, 85000, 'Wohnen', 'Miete (Beispiel)');
    ausgabe(5, 4500, 'Versicherungen', 'Haftpflicht & Hausrat (Beispiel)');
    ausgabe(8, zufallCent(25000, 38000), 'Lebensmittel', 'Einkäufe (Beispiel)');
    ausgabe(10, 6300, 'Mobilität', 'Monatsticket (Beispiel)');
    ausgabe(12, zufallCent(4000, 18000), 'Freizeit', 'Kino, Sport (Beispiel)');
    ausgabe(18, zufallCent(3000, 12000), 'Restaurant & Café', 'Essen gehen (Beispiel)');
    ausgabe(20, 1799, 'Abos', 'Streaming (Beispiel)');
    ausgabe(28, 2500, 'Kreditzinsen & Gebühren', 'Zinsen Autokredit (Beispiel)');

    if (bis(25)) {
      add({ typ: 'umbuchung', datum: tag(25), betragCent: 20000, vonId: posten.giro.id, nachId: posten.tagesgeld.id, beschreibung: 'Sparen (Beispiel)' });
      add({ typ: 'umbuchung', datum: tag(25), betragCent: 15000, vonId: posten.giro.id, nachId: posten.depot.id, beschreibung: 'ETF-Sparplan (Beispiel)' });
    }
    if (bis(28)) add({ typ: 'umbuchung', datum: tag(28), betragCent: 25000, vonId: posten.giro.id, nachId: posten.kredit.id, beschreibung: 'Kreditrate Tilgung (Beispiel)' });
    if (bis(28)) add({ typ: 'wertaenderung', datum: tag(28), betragCent: zufallCent(-6000, 9000) || 100, postenId: posten.depot.id, beschreibung: 'Kursänderung (Beispiel)' });
  }

  daten.posten.push(...Object.values(posten));
  daten.buchungen.push(...buchungen);
  speichere();
  $('filter-jahr').value = jahr;
  location.hash = '#/finanzen/ueberblick';
  aktualisiere();
}

function loescheAlles() {
  if (!confirm('ALLE Daten löschen (Posten, Buchungen, wiederkehrende Buchungen, Spar-Berechnungen, Watchlists und Einstellungen)? Das kann nicht rückgängig gemacht werden (außer mit einer Sicherung).')) return;
  daten = leereDaten();
  speichere();
  setzePostenFormularZurueck();
  aktualisiere();
}

// ---------------------------------------------------------------------
// Alles neu zeichnen & Navigation
// ---------------------------------------------------------------------

function aktualisiere() {
  aktualisiereJahresAuswahl();
  $('filter-monat').disabled = $('filter-jahr').value === 'alle';
  const z = zeitraum();
  const liste = buchungenIm(z);
  const fluss = liste.filter(istFluss);

  zeigeMenue();
  zeigeKennzahlen(fluss);
  zeigeBilanz(z);
  zeigeEmpfehlungen(liste, z);
  zeige503020(fluss);
  zeigeVerlauf();
  zeigeKategorien($('kategorien-ausgaben'), fluss, 'ausgabe');
  zeigeKategorien($('kategorien-einnahmen'), fluss, 'einnahme');
  zeigeNettoVerlauf();
  zeigeBuchungsliste(liste);
  zeigePostenListen();
  aktualisiereFormular();
  zeigeWiederkehrende();   // erfassung.js
  aktualisiereSparen();    // sparen.js
  aktualisiereInvestieren();   // investieren.js (zeichnet nur, wenn der Bereich offen ist)
  aktualisiereVwl();           // volkswirtschaft.js (zeichnet nur, wenn der Bereich offen ist)
  aktualisierePlan();          // investmentplan.js (zeichnet nur, wenn der Bereich offen ist)
}

const ANSICHTEN = { '': 'ansicht-menue', finanzen: 'ansicht-finanzen', sparen: 'ansicht-sparen', investieren: 'ansicht-investieren', vwl: 'ansicht-vwl', plan: 'ansicht-plan' };
const TITEL = { finanzen: 'Finanzstatus', sparen: 'Sparen', investieren: 'Investieren', vwl: 'Volkswirtschaft', plan: 'Investmentplan' };

// Adresse (#/, #/finanzen/<reiter> oder #/sparen/<reiter>) entscheidet, was angezeigt wird.
// So funktioniert auch der Zurück-Knopf des Browsers.
function zeigeAnsicht() {
  let [bereich, reiter] = location.hash.replace(/^#\/?/, '').split('/');
  if (!ANSICHTEN[bereich]) bereich = '';
  for (const [name, id] of Object.entries(ANSICHTEN)) $(id).hidden = name !== bereich;

  if (bereich) {
    const aktiv = REITER[bereich].includes(reiter) ? reiter : REITER[bereich][0];
    const ansicht = $(ANSICHTEN[bereich]);
    ansicht.querySelectorAll('[data-reiter]').forEach((k) => k.setAttribute('aria-selected', String(k.dataset.reiter === aktiv)));
    ansicht.querySelectorAll('[data-reiter-inhalt]').forEach((b) => { b.hidden = b.dataset.reiterInhalt !== aktiv; });
    document.title = `${TITEL[bereich]} – Mein Finanzplaner`;
  } else {
    document.title = 'Mein Finanzplaner';
  }
  aktualisiere();
  window.scrollTo(0, 0);
}

// ---------------------------------------------------------------------
// Start (erst wenn alle Skript-Dateien geladen sind)
// ---------------------------------------------------------------------

function starteApp() {
  $('eingabe-datum').value = heuteAlsText();
  setzePostenFormularZurueck();

  $('eingabe-typ').addEventListener('change', () => { $('formular-fehler').hidden = true; aktualisiereFormular(); });
  $('eingabe-datum').addEventListener('change', aktualisiereFormular);
  $('eingabe-wert-posten').addEventListener('change', aktualisiereFormular);
  $('formular').addEventListener('submit', fuegeBuchungHinzu);
  $('posten-formular').addEventListener('submit', speicherePosten);
  $('posten-art').addEventListener('change', fuelleGruppen);
  $('posten-abbrechen').addEventListener('click', setzePostenFormularZurueck);
  $('filter-jahr').addEventListener('change', aktualisiere);
  $('filter-monat').addEventListener('change', aktualisiere);
  $('knopf-export').addEventListener('click', exportiere);
  $('eingabe-import').addEventListener('change', importiere);
  $('knopf-beispiel').addEventListener('click', ladeBeispieldaten);
  $('knopf-loeschen').addEventListener('click', loescheAlles);
  document.querySelectorAll('[data-reiter]').forEach((knopf) => {
    const bereich = Object.keys(ANSICHTEN).find((b) => ANSICHTEN[b] === knopf.closest('.ansicht').id) || 'finanzen';
    knopf.addEventListener('click', () => { location.hash = `#/${bereich}/${knopf.dataset.reiter}`; });
  });
  window.addEventListener('hashchange', zeigeAnsicht);

  // Diagramme passen sich der Fensterbreite an: bei Größenänderung neu zeichnen
  let letzteBreite = window.innerWidth, zeitgeber = null;
  window.addEventListener('resize', () => {
    clearTimeout(zeitgeber);
    zeitgeber = setTimeout(() => { if (window.innerWidth !== letzteBreite) { letzteBreite = window.innerWidth; aktualisiere(); } }, 200);
  });

  starteErfassung();  // erfassung.js
  starteSparen();     // sparen.js
  starteLivedaten();  // livedaten.js – holt neue Inflationsdaten im Hintergrund
  starteInvestieren(); // investieren.js
  starteVwl();         // volkswirtschaft.js – holt Wirtschaftsdaten im Hintergrund
  startePlan();        // investmentplan.js

  // Fällige wiederkehrende Buchungen seit dem letzten Öffnen eintragen
  if (erzeugeFaelligeBuchungen() > 0) speichere();

  zeigeAnsicht();

  // Als installierbare Web-App: Offline-Speicher für die App-Dateien (nur über https, nicht als lokale Datei)
  if ('serviceWorker' in navigator && location.protocol === 'https:') {
    navigator.serviceWorker.register('sw.js').catch((fehler) => console.warn('Offline-Speicher nicht verfügbar:', fehler));
  }
}

document.addEventListener('DOMContentLoaded', starteApp);
