// =====================================================================
// Volkswirtschaft – Rechenlogik (ohne Oberfläche, mit Attrappen testbar)
//
//   1. Hilfen für Zeitreihen (Vorjahresrate, gleitender Durchschnitt, Ausrichten)
//   2. Modelle: Konjunkturuhr, Phillips-Kurve, Okun-Gesetz, Taylor-Regel,
//      Produktionslücke (Hodrick-Prescott-Filter), Sektorsalden
//   3. Lagebild eines Landes (alle wichtigen Kennzahlen auf einen Blick)
//   4. Markt- und Unternehmensanalyse: feste Faustregeln, KEINE Anlageberatung
// =====================================================================

'use strict';

// ---------------------------------------------------------------------
// 1. Zeitreihen
// ---------------------------------------------------------------------
// echtes Minuszeichen (−) statt Bindestrich, wie in den übrigen Anzeigen
const vwlZahl = (x, stellen = 1) => x.toLocaleString('de-DE', { minimumFractionDigits: stellen, maximumFractionDigits: stellen }).replace('-', '−');
const vwlProzent = (x, stellen = 1) => (istWert(x) ? `${vwlZahl(x, stellen)} %` : '–');
const vwlMitVorzeichen = (x, stellen = 1, einheit = ' %') => (istWert(x) ? `${x > 0 ? '+' : x < 0 ? '−' : '±'}${vwlZahl(Math.abs(x), stellen)}${einheit}` : '–');
const vwlPunkte = (x, stellen = 1) => vwlMitVorzeichen(x, stellen, ' Pp.');   // Prozentpunkte

function periodeLang(t) {
  if (!t) return '';
  if (istMonat(t)) return `${LIVE_MONATE[Number(t.slice(5, 7)) - 1]} ${t.slice(0, 4)}`;
  if (istQuartal(t)) return `${t.slice(6)}. Quartal ${t.slice(0, 4)}`;
  return `${t.slice(8, 10)}.${t.slice(5, 7)}.${t.slice(0, 4)}`;
}
function periodeKurz(t) {
  if (istMonat(t)) return `${MONATSNAMEN[Number(t.slice(5, 7)) - 1]} ${t.slice(2, 4)}`;
  if (istQuartal(t)) return `Q${t.slice(6)} ${t.slice(2, 4)}`;
  return `${t.slice(8, 10)}.${t.slice(5, 7)}.${t.slice(2, 4)}`;
}

const proJahr = (t) => (istQuartal(t) ? 4 : 12);   // Perioden je Jahr

function letzteBeobachtung(serie) {
  if (!serie || !serie.t.length) return null;
  return { t: serie.t[serie.t.length - 1], wert: serie.v[serie.v.length - 1] };
}

// Wert genau n Perioden vor der Periode t (oder null, wenn er fehlt)
function wertVor(serie, t, n) {
  if (!serie) return null;
  const ziel = periodeNummer(t) - n;
  for (let i = serie.t.length - 1; i >= 0; i--) {
    const nr = periodeNummer(serie.t[i]);
    if (nr === ziel) return serie.v[i];
    if (nr < ziel) return null;
  }
  return null;
}

// Veränderung des letzten Werts gegenüber n Perioden davor (absolut)
function veraenderungUm(serie, n) {
  const l = letzteBeobachtung(serie);
  if (!l) return null;
  const vor = wertVor(serie, l.t, n);
  return istWert(vor) ? l.wert - vor : null;
}

// Aus einer Indexreihe die Veränderung zum Vorjahr in % machen
function vorjahresrate(serie) {
  if (!serie) return null;
  const t = [], v = [];
  serie.t.forEach((p, i) => {
    const vor = wertVor(serie, p, proJahr(p));
    if (istWert(vor) && vor !== 0) { t.push(p); v.push((serie.v[i] / vor - 1) * 100); }
  });
  return t.length ? { t, v } : null;
}

// Gleitender Durchschnitt über n lückenlose Perioden
function gleitenderSchnitt(serie, n) {
  if (!serie) return null;
  const t = [], v = [];
  for (let i = n - 1; i < serie.t.length; i++) {
    if (periodeNummer(serie.t[i]) - periodeNummer(serie.t[i - n + 1]) !== n - 1) continue;
    t.push(serie.t[i]);
    v.push(serie.v.slice(i - n + 1, i + 1).reduce((a, b) => a + b, 0) / n);
  }
  return t.length ? { t, v } : null;
}

// Monatsreihe → Quartalsdurchschnitte (nur vollständige Quartale)
function quartalsSchnitt(serie) {
  if (!serie) return null;
  const summen = new Map();
  serie.t.forEach((t, i) => {
    const q = `${t.slice(0, 4)}-Q${Math.floor((Number(t.slice(5, 7)) - 1) / 3) + 1}`;
    const e = summen.get(q) || { s: 0, n: 0 };
    e.s += serie.v[i]; e.n++;
    summen.set(q, e);
  });
  const t = [], v = [];
  for (const [q, e] of summen) if (e.n === 3) { t.push(q); v.push(e.s / 3); }
  return t.length ? { t, v } : null;
}

// Jahresdurchschnitte (nur vollständige Jahre) → { 2024: 3.1, … }
function jahresSchnitte(serie) {
  const ergebnis = {};
  if (!serie) return ergebnis;
  const summen = {};
  serie.t.forEach((t, i) => { const j = t.slice(0, 4); (summen[j] = summen[j] || []).push(serie.v[i]); });
  for (const [j, werte] of Object.entries(summen)) {
    if (werte.length === proJahr(serie.t[0])) ergebnis[j] = werte.reduce((a, b) => a + b, 0) / werte.length;
  }
  return ergebnis;
}

// Mehrere Reihen auf gemeinsame Zeitachse bringen → { t, werte: [[…], […]] } (fehlende = null)
function richteAus(serien, ab = null) {
  const alle = new Set();
  for (const s of serien) if (s) s.t.forEach((t) => { if (!ab || t >= ab) alle.add(t); });
  const t = [...alle].sort();
  const werte = serien.map((s) => {
    if (!s) return t.map(() => null);
    const m = new Map(s.t.map((p, i) => [p, s.v[i]]));
    return t.map((p) => (m.has(p) ? m.get(p) : null));
  });
  return { t, werte };
}

// Erste Periode eines Zeitraums ('5J', '10J', 'Max') für Monats- bzw. Quartalsdaten
function zeitraumStart(zeitraumWahl) {
  const jahre = { '2J': 2, '5J': 5, '10J': 10 }[zeitraumWahl];
  if (!jahre) return null;
  const d = new Date();
  return `${d.getFullYear() - jahre}-${String(d.getMonth() + 1).padStart(2, '0')}`;
}
// Vergleich von Perioden unterschiedlicher Art mit einer Monatsgrenze (Quartal → erster Monat)
const periodeAlsMonat = (t) => (istQuartal(t) ? `${t.slice(0, 4)}-${String((Number(t.slice(6)) - 1) * 3 + 1).padStart(2, '0')}` : t.slice(0, 7));
function schneideAb(serie, start) {
  if (!serie || !start) return serie;
  const i = serie.t.findIndex((t) => periodeAlsMonat(t) >= start);
  return i < 0 ? null : { t: serie.t.slice(i), v: serie.v.slice(i) };
}

// Lineare Regression y = a + b·x (Kleinste Quadrate) mit Bestimmtheitsmaß R²
function regression(paare) {
  const n = paare.length;
  if (n < 3) return null;
  const mx = paare.reduce((s, p) => s + p[0], 0) / n, my = paare.reduce((s, p) => s + p[1], 0) / n;
  let sxy = 0, sxx = 0, syy = 0;
  for (const [x, y] of paare) { sxy += (x - mx) * (y - my); sxx += (x - mx) ** 2; syy += (y - my) ** 2; }
  if (!sxx) return null;
  const b = sxy / sxx;
  return { steigung: b, achse: my - b * mx, r2: syy ? (sxy * sxy) / (sxx * syy) : 0, n };
}

// ---------------------------------------------------------------------
// 2. Modelle
// ---------------------------------------------------------------------

// Konjunkturuhr nach dem Vorbild der ifo-Konjunkturuhr, hier mit dem ESI der EU-Kommission
// (langjähriger Durchschnitt = 100): x = Niveau (geglättet) − 100, y = Veränderung in 3 Monaten.
const KONJUNKTURPHASEN = {
  aufschwung: { name: 'Erholung (Aufschwung)', text: 'Die Stimmung ist noch unterdurchschnittlich, verbessert sich aber.' },
  boom: { name: 'Hochkonjunktur (Boom)', text: 'Die Stimmung ist überdurchschnittlich und steigt weiter.' },
  abschwung: { name: 'Abschwung', text: 'Die Stimmung ist noch überdurchschnittlich, verschlechtert sich aber.' },
  tief: { name: 'Abkühlung (Tiefphase)', text: 'Die Stimmung ist unterdurchschnittlich und verschlechtert sich weiter.' },
};
function konjunkturphase(x, y) {
  const id = x >= 0 ? (y >= 0 ? 'boom' : 'abschwung') : (y >= 0 ? 'aufschwung' : 'tief');
  return { id, ...KONJUNKTURPHASEN[id] };
}
function konjunkturuhr(esi) {
  const glatt = gleitenderSchnitt(esi, 3);
  if (!glatt) return [];
  const punkte = [];
  glatt.t.forEach((t, i) => {
    const vor = wertVor(glatt, t, 3);
    if (istWert(vor)) punkte.push({ t, x: glatt.v[i] - 100, y: glatt.v[i] - vor });
  });
  return punkte;
}

// Hodrick-Prescott-Filter: zerlegt eine Reihe in Trend und Schwankung.
// Löst (I + λ·D'D)·τ = y; D = zweite Differenzen. λ = 1600 ist Standard für Quartalsdaten.
function hpFilter(y, lambda = 1600) {
  const n = y.length;
  if (n < 8) return null;
  const a = Array.from({ length: n }, () => new Array(n).fill(0));
  for (let i = 0; i < n; i++) a[i][i] = 1;
  for (let k = 0; k < n - 2; k++) {
    const d = [[k, 1], [k + 1, -2], [k + 2, 1]];
    for (const [i, di] of d) for (const [j, dj] of d) a[i][j] += lambda * di * dj;
  }
  // Gauß-Elimination (Bandmatrix, n ≈ 100 → schnell genug)
  const b = y.slice();
  for (let i = 0; i < n; i++) {
    for (let r = i + 1; r < Math.min(n, i + 3); r++) {
      const f = a[r][i] / a[i][i];
      if (!f) continue;
      for (let c = i; c < Math.min(n, i + 3); c++) a[r][c] -= f * a[i][c];
      b[r] -= f * b[i];
    }
  }
  const trend = new Array(n);
  for (let i = n - 1; i >= 0; i--) {
    let s = b[i];
    for (let c = i + 1; c < Math.min(n, i + 3); c++) s -= a[i][c] * trend[c];
    trend[i] = s / a[i][i];
  }
  return trend;
}

// Produktionslücke (Schätzung): BIP-Niveau aus den Quartalsraten verketten, logarithmieren,
// HP-Trend abziehen. Ergebnis in % des Trend-BIP. Am aktuellen Rand ungenau (Randproblem des Filters).
function produktionsluecke(bipQq) {
  if (!bipQq || bipQq.t.length < 20) return null;
  // nur den jüngsten lückenlosen Abschnitt verwenden
  let start = bipQq.t.length - 1;
  while (start > 0 && periodeNummer(bipQq.t[start]) - periodeNummer(bipQq.t[start - 1]) === 1) start--;
  const t = bipQq.t.slice(start), raten = bipQq.v.slice(start);
  let niveau = 100;
  const logs = raten.map((r) => { niveau *= 1 + r / 100; return Math.log(niveau); });
  const trend = hpFilter(logs);
  if (!trend) return null;
  return { t, v: logs.map((l, i) => (l - trend[i]) * 100) };
}

// Taylor-Regel (John B. Taylor, 1993): i = r* + π + a·(π − π*) + b·Produktionslücke
function taylorZins({ inflation, luecke, rStern = 0.5, ziel = 2, a = 0.5, b = 0.5 }) {
  if (!istWert(inflation) || !istWert(luecke)) return null;
  return rStern + inflation + a * (inflation - ziel) + b * luecke;
}

// Sektorsalden (Saldenmechanik): Privat + Staat + Ausland = 0.
// Ausland = −Leistungsbilanz, Privat = Leistungsbilanz − Staatssaldo. Geglättet über 4 Quartale.
function sektorsalden(staat, leistungsbilanz) {
  const s = gleitenderSchnitt(staat, 4), l = gleitenderSchnitt(leistungsbilanz, 4);
  if (!s || !l) return null;
  const { t, werte } = richteAus([s, l]);
  const ergebnis = { t: [], staat: [], ausland: [], privat: [] };
  t.forEach((p, i) => {
    const [st, lb] = [werte[0][i], werte[1][i]];
    if (!istWert(st) || !istWert(lb)) return;
    ergebnis.t.push(p); ergebnis.staat.push(st); ergebnis.ausland.push(-lb); ergebnis.privat.push(lb - st);
  });
  return ergebnis.t.length ? ergebnis : null;
}

// Phillips-Kurve: Jahresdurchschnitte (Arbeitslosenquote, Inflation) + Regression
function phillipsPunkte(alq, inflation) {
  const a = jahresSchnitte(alq), p = jahresSchnitte(inflation);
  const punkte = Object.keys(a).filter((j) => istWert(p[j])).sort().map((j) => ({ beschriftung: j, x: a[j], y: p[j] }));
  return { punkte, regression: regression(punkte.map((q) => [q.x, q.y])) };
}

// Okun-Gesetz: BIP-Wachstum ggü. Vorjahr (x) gegen Veränderung der Arbeitslosenquote in 12 Monaten (y), je Quartal
function okunPunkte(bipVj, alq) {
  const q = quartalsSchnitt(alq);
  const punkte = [];
  if (bipVj && q) {
    bipVj.t.forEach((t, i) => {
      const jetzt = wertVor(q, t, 0), vor = wertVor(q, t, 4);
      if (istWert(jetzt) && istWert(vor)) punkte.push({ beschriftung: periodeLang(t), t, x: bipVj.v[i], y: jetzt - vor });
    });
  }
  return { punkte, regression: regression(punkte.map((p) => [p.x, p.y])) };
}

// ---------------------------------------------------------------------
// 3. Lagebild eines Landes
// ---------------------------------------------------------------------
function messung(serie, vergleichPerioden = null) {
  const l = letzteBeobachtung(serie);
  if (!l) return null;
  const m = { wert: l.wert, t: l.t, serie };
  if (vergleichPerioden) {
    const n = vergleichPerioden === 'jahr' ? proJahr(l.t) : vergleichPerioden;
    const vor = wertVor(serie, l.t, n);
    m.vorher = istWert(vor) ? vor : null;
    m.aenderung = istWert(vor) ? l.wert - vor : null;
  }
  return m;
}

const WIRTSCHAFTSBEREICHE = [
  { code: 'A', name: 'Land- und Forstwirtschaft, Fischerei' },
  { code: 'B-E', name: 'Industrie (ohne Bau)' },
  { code: 'C', name: 'davon: Verarbeitendes Gewerbe' },
  { code: 'F', name: 'Baugewerbe' },
  { code: 'G-I', name: 'Handel, Verkehr, Gastgewerbe' },
  { code: 'J', name: 'Information und Kommunikation' },
  { code: 'K', name: 'Finanz- und Versicherungsdienstleister' },
  { code: 'L', name: 'Grundstücks- und Wohnungswesen' },
  { code: 'M_N', name: 'Unternehmensdienstleister' },
  { code: 'O-Q', name: 'Öffentliche Dienste, Erziehung, Gesundheit' },
  { code: 'R-U', name: 'Sonstige Dienstleister' },
];

const VERTRAUEN = [
  { code: 'BS-ICI-BAL', id: 'industrie', name: 'Industrie' },
  { code: 'BS-SCI-BAL', id: 'dienste', name: 'Dienstleistungen' },
  { code: 'BS-CSMCI-BAL', id: 'verbraucher', name: 'Verbraucher' },
  { code: 'BS-RCI-BAL', id: 'handel', name: 'Einzelhandel' },
  { code: 'BS-CCI-BAL', id: 'bau', name: 'Bau' },
];

function vwlLage(land) {
  const s = vwlSerie;
  const lage = { land, landName: VWL_LAENDER[land] };
  lage.bipQq = messung(s('bip', land, 'CLV_PCH_PRE'));
  lage.bipVj = messung(s('bip', land, 'CLV_PCH_SM'));
  const qq = s('bip', land, 'CLV_PCH_PRE');
  lage.rezession = !!(qq && qq.v.length >= 2 && qq.v[qq.v.length - 1] < 0 && qq.v[qq.v.length - 2] < 0);
  lage.esi = messung(s('stimmung', land, 'BS-ESI-I'), 3);
  const uhr = konjunkturuhr(s('stimmung', land, 'BS-ESI-I'));
  lage.uhr = uhr;
  lage.phase = uhr.length ? { ...konjunkturphase(uhr[uhr.length - 1].x, uhr[uhr.length - 1].y), t: uhr[uhr.length - 1].t } : null;
  lage.vertrauen = {};
  for (const v of VERTRAUEN) lage.vertrauen[v.id] = messung(s('stimmung', land, v.code), 3);
  lage.alq = messung(s('arbeitslosigkeit', land), 'jahr');
  lage.inflation = messung(s('preise', land, 'TOTAL'), 'jahr');
  lage.inflation6 = messung(s('preise', land, 'TOTAL'), 6);
  lage.kern = messung(s('preise', land, 'TOT_X_NRG_FOOD'), 'jahr');
  lage.energie = messung(s('preise', land, 'NRG'), 'jahr');
  lage.lebensmittel = messung(s('preise', land, 'FOOD'), 'jahr');
  lage.dienstleistungen = messung(s('preise', land, 'SERV'), 'jahr');
  lage.industriegueter = messung(s('preise', land, 'IGD_NNRG'), 'jahr');
  lage.inflationEA = messung(s('preise', 'EA', 'TOTAL'), 'jahr');
  lage.kernEA = messung(s('preise', 'EA', 'TOT_X_NRG_FOOD'), 'jahr');
  lage.erzeugerpreise = messung(s('erzeugerpreise', land), 6);
  lage.produktion = {
    industrie: messung(vorjahresrate(s('industrie', land, 'B-D')), 3),
    bau: messung(vorjahresrate(s('bau', land)), 3),
    handel: messung(vorjahresrate(s('handel', land)), 3),
  };
  lage.bws = {};
  for (const b of WIRTSCHAFTSBEREICHE) lage.bws[b.code] = messung(s('wertschoepfung', land, 'CLV_PCH_SM', b.code), 1);

  // Geld und Zinsen
  lage.leitzins = messung(s('leitzins', 'DFR'), 'jahr');
  const tage = s('leitzins', 'DFR', 'tage');
  if (lage.leitzins && tage && tage.t.length >= 2) {
    const n = tage.t.length;
    const letzte = { datum: tage.t[n - 1], von: tage.v[n - 2], nach: tage.v[n - 1] };
    const tageHer = (Date.now() - Date.parse(letzte.datum)) / 864e5;
    lage.leitzins.letzteAenderung = letzte;
    lage.leitzins.richtung = tageHer > 400 ? 'unveraendert' : letzte.nach < letzte.von ? 'sinkend' : 'steigend';
  }
  lage.hauptrefi = messung(s('leitzins', 'MRR'));
  lage.euribor = messung(s('geldmarkt', 'EURIBOR3M'), 'jahr');
  lage.rendite = messung(s('renditen', land), 'jahr');
  lage.renditeDE = messung(s('renditen', 'DE'), 'jahr');
  if (lage.rendite && lage.renditeDE && land !== 'DE' && lage.rendite.t === lage.renditeDE.t) lage.spreadBund = lage.rendite.wert - lage.renditeDE.wert;
  const kurveHeute = (lz) => { const r = s('zinskurve', 'heute', lz); return r ? r.v[r.v.length - 1] : null; };
  const k10 = kurveHeute('SR_10Y'), k3m = kurveHeute('SR_3M'), k2 = kurveHeute('SR_2Y');
  if (istWert(k10) && istWert(k3m)) {
    lage.kurve = { lang: k10, kurz: k3m, spread: k10 - k3m, spread2: istWert(k2) ? k10 - k2 : null, t: s('zinskurve', 'heute', 'SR_10Y').t.slice(-1)[0] };
  }
  if (lage.rendite && lage.inflation) lage.realzinsLang = lage.rendite.wert - lage.inflation.wert;
  if (lage.leitzins && lage.inflationEA) lage.realzinsKurz = lage.leitzins.wert - lage.inflationEA.wert;
  lage.m3 = messung(s('geldmenge', 'M3'), 'jahr');
  lage.kredite = messung(s('geldmenge', 'KREDITE'), 'jahr');
  lage.bauzins = messung(s('bauzinsen', land), 'jahr');
  lage.hauspreise = messung(s('hauspreise', land), 1);

  // Sektoren: Staat, Ausland, Haushalte, Unternehmen
  lage.schulden = messung(s('schulden', land), 4);
  lage.defizit = messung(gleitenderSchnitt(s('defizit', land), 4), 4);
  lage.leistungsbilanz = messung(gleitenderSchnitt(s('leistungsbilanz', land), 4), 4);
  lage.sparquote = messung(s('sektorkonten', land, 'SRG_S14_S15'), 4);
  lage.gewinnquote = messung(s('sektorkonten', land, 'B2G_B3G_RAT_S11'), 4);
  lage.investitionsquote = messung(s('sektorkonten', land, 'IRG_S11'), 4);
  lage.einkommen = messung(vorjahresrate(s('sektorkonten', land, 'B6G_R_HAB_2010')), 1);

  // Märkte
  lage.eurusd = messung(s('wechselkurse', 'USD'), 'jahr');
  if (lage.eurusd && istWert(lage.eurusd.vorher)) lage.eurusd.prozent = (lage.eurusd.wert / lage.eurusd.vorher - 1) * 100;
  const index = (code) => {
    const serie = s('aktienindizes', code);
    const m = messung(serie, 'jahr');
    if (!m) return null;
    const sma10 = gleitenderSchnitt(serie, 10);
    m.sma10 = sma10 ? sma10.v[sma10.v.length - 1] : null;
    m.prozent = istWert(m.vorher) ? (m.wert / m.vorher - 1) * 100 : null;
    return m;
  };
  lage.stoxx50 = index('DJES50I');
  lage.eurostoxx = index('DJEURST');
  lage.sp500 = index('S_PCOMP');
  if (lage.inflation && lage.alq) lage.misery = lage.inflation.wert + lage.alq.wert;
  return lage;
}

// ---------------------------------------------------------------------
// 4. Markt- und Unternehmensanalyse
//
// Jede Regel liefert einen Faktor { name, wert, richtung, text, stand } oder null (Daten fehlen).
// richtung: 'positiv' = Rückenwind, 'negativ' = Gegenwind, 'neutral' = weder noch.
// ---------------------------------------------------------------------
const faktor = (name, wert, richtung, text, stand) => ({ name, wert, richtung, text, stand: stand || '' });
const stand = (m) => (m && m.t ? periodeLang(m.t) : '');

// Wirkung der Konjunkturphase je Anlage: { phase: [richtung, text] }
function fPhase(lage, wirkung) {
  if (!lage.phase) return null;
  const [richtung, text] = wirkung[lage.phase.id];
  return faktor('Konjunkturphase (Konjunkturuhr)', lage.phase.name, richtung, `${lage.phase.text} ${text}`, periodeLang(lage.phase.t));
}
const PHASE_ZYKLISCH = {
  aufschwung: ['positiv', 'In der Erholung steigen Aktien zyklischer Unternehmen historisch oft am stärksten – die Börse nimmt den Aufschwung vorweg.'],
  boom: ['neutral', 'Späte Phase: Gewinne sind hoch, vieles ist aber schon im Preis enthalten.'],
  abschwung: ['negativ', 'Wenn die Stimmung kippt, sinken meist auch die Gewinnerwartungen.'],
  tief: ['negativ', 'Unterdurchschnittliche, fallende Stimmung belastet Umsätze und Gewinne. Achtung: Die Börse dreht oft schon vor der Wirtschaft.'],
};
const PHASE_DEFENSIV = {
  aufschwung: ['neutral', 'Im Aufschwung sind konjunkturunabhängige Werte meist weniger gefragt.'],
  boom: ['neutral', 'Späte Phase: Anleger schichten oft schon in stabile Werte um.'],
  abschwung: ['positiv', 'Im Abschwung suchen Anleger Sicherheit.'],
  tief: ['positiv', 'In schwachen Phasen sind stabile, konjunkturunabhängige Anlagen gefragt.'],
};

function fBip(lage) {
  const m = lage.bipVj;
  if (!m) return null;
  const r = m.wert > 1 ? 'positiv' : m.wert < 0 ? 'negativ' : 'neutral';
  const qq = lage.bipQq ? ` Zum Vorquartal: ${vwlMitVorzeichen(lage.bipQq.wert)}.` : '';
  return faktor('Wirtschaftswachstum (BIP real, ggü. Vorjahr)', vwlMitVorzeichen(m.wert), r,
    (r === 'positiv' ? 'Die Wirtschaft wächst solide.' : r === 'negativ' ? 'Die Wirtschaftsleistung schrumpft.' : 'Die Wirtschaft wächst kaum.')
    + qq + (lage.rezession ? ' Zwei Quartale in Folge mit Rückgang – eine „technische Rezession“.' : ''), stand(m));
}

function fZinsrichtung(lage, sinkendGut, wirkungText) {
  const m = lage.leitzins;
  if (!m || !m.richtung) return null;
  const a = m.letzteAenderung;
  const wert = `${vwlProzent(m.wert, 2)} (${m.richtung === 'sinkend' ? 'gesenkt' : m.richtung === 'steigend' ? 'erhöht' : 'unverändert'} am ${periodeLang(a.datum)})`;
  let richtung = 'neutral';
  if (m.richtung === 'sinkend') richtung = sinkendGut ? 'positiv' : 'negativ';
  if (m.richtung === 'steigend') richtung = sinkendGut ? 'negativ' : 'positiv';
  const basis = m.richtung === 'unveraendert' ? 'Die EZB hat ihre Zinsen seit über einem Jahr nicht verändert.'
    : `Die letzte Zinsänderung der EZB war eine ${m.richtung === 'sinkend' ? 'Senkung' : 'Erhöhung'} von ${vwlProzent(a.von, 2)} auf ${vwlProzent(a.nach, 2)}.`;
  return faktor('Zinsrichtung der EZB (Einlagesatz)', wert, richtung, `${basis} ${wirkungText}`, periodeLang(a.datum));
}

function fZinskurve(lage, modus) {
  const k = lage.kurve;
  if (!k) return null;
  const invers = k.spread < 0, steil = k.spread > 1, flach = !invers && k.spread < 0.5;
  const texte = {
    aktien: [invers ? 'negativ' : steil ? 'positiv' : 'neutral', invers ? 'Kurzfristige Zinsen liegen über langfristigen („inverse Zinskurve“). Das ging in der Vergangenheit oft einer Rezession voraus.' : steil ? 'Normale, steile Kurve: Die Märkte erwarten Wachstum.' : flach ? 'Flache Kurve: Die Märkte sind unsicher über das künftige Wachstum.' : 'Normale Kurve mit mäßigem Abstand – kein Warnsignal, aber auch kein besonderer Rückenwind.'],
    banken: [invers ? 'negativ' : steil ? 'positiv' : 'neutral', 'Banken leihen sich kurzfristig Geld und verleihen es langfristig. Je steiler die Kurve, desto größer ihre Zinsmarge.'],
    anleihen: [steil ? 'positiv' : invers ? 'neutral' : 'neutral', steil ? 'Für längere Laufzeiten gibt es einen deutlichen Zinsaufschlag (Laufzeitprämie).' : invers ? 'Kurze Laufzeiten bringen gerade mehr Zins als lange – lange Laufzeiten lohnen nur, wenn die Zinsen fallen.' : flach ? 'Lange Laufzeiten bringen kaum mehr Zins als kurze.' : 'Lange Laufzeiten bringen einen mäßigen Zinsaufschlag.'],
    tagesgeld: [invers ? 'positiv' : steil ? 'negativ' : 'neutral', invers ? 'Kurzfristige Anlagen sind gerade vergleichsweise attraktiv.' : steil ? 'Wer Geld länger festlegt, bekommt deutlich mehr Zins – Tagesgeld hat Opportunitätskosten.' : flach ? 'Kurz- und langfristige Zinsen liegen nah beieinander.' : 'Längere Festlegung bringt etwas mehr Zins.'],
    gold: [invers ? 'positiv' : 'neutral', invers ? 'Rezessionssorgen erhöhen oft die Nachfrage nach „sicheren Häfen“ wie Gold.' : 'Kein besonderes Warnsignal der Zinskurve.'],
  }[modus];
  return faktor('Zinsstrukturkurve (10 Jahre minus 3 Monate)', vwlPunkte(k.spread, 2), texte[0], texte[1], periodeLang(k.t));
}

function fRealzins(lage, modus) {
  if (!istWert(lage.realzinsLang)) return null;
  const r = lage.realzinsLang;
  const def = {
    aktien: [r > 2 ? 'negativ' : r < 0.5 ? 'positiv' : 'neutral', r > 2 ? 'Sichere Anleihen bringen nach Inflation spürbar Rendite – Konkurrenz für Aktien.' : r < 0.5 ? 'Sichere Anleihen bringen nach Inflation kaum etwas – das macht Aktien relativ attraktiver.' : 'Mittleres Niveau.'],
    anleihen: [r > 1 ? 'positiv' : r < 0 ? 'negativ' : 'neutral', r > 1 ? 'Nach Abzug der Inflation bleibt eine echte Rendite.' : r < 0 ? 'Nach Abzug der Inflation verliert man Kaufkraft.' : 'Die Rendite gleicht die Inflation gerade so aus.'],
    gold: [r < 0.5 ? 'positiv' : r > 2 ? 'negativ' : 'neutral', 'Gold bringt keine Zinsen. Je niedriger der Realzins, desto weniger verzichtet man, wenn man Gold hält (geringe Opportunitätskosten).'],
    immobilien: [r < 1 ? 'positiv' : r > 2.5 ? 'negativ' : 'neutral', 'Niedrige Realzinsen machen Kredite günstig und Mieteinnahmen im Vergleich attraktiv.'],
    wachstum: [r > 2 ? 'negativ' : r < 0.5 ? 'positiv' : 'neutral', 'Wachstumsunternehmen verdienen ihr Geld vor allem in der Zukunft. Höhere Realzinsen drücken den heutigen Wert dieser Gewinne (Abzinsung) stärker.'],
  }[modus];
  return faktor('Realzins (Rendite 10 J. minus Inflation)', vwlMitVorzeichen(r, 2, ' %'), def[0], `${vwlProzent(lage.rendite.wert, 2)} Rendite − ${vwlProzent(lage.inflation.wert)} Inflation. ${def[1]}`, stand(lage.rendite));
}

function fInflation(lage, modus) {
  const m = lage.inflation;
  if (!m) return null;
  const tr = lage.inflation6 && istWert(lage.inflation6.aenderung) ? lage.inflation6.aenderung : null;
  const steigt = tr !== null && tr > 0.3, faellt = tr !== null && tr < -0.3;
  const trendText = tr === null ? '' : ` In den letzten 6 Monaten ${steigt ? 'gestiegen' : faellt ? 'gesunken' : 'etwa gleich geblieben'} (${vwlPunkte(tr)}).`;
  const def = {
    anleihen: [faellt ? 'positiv' : steigt ? 'negativ' : 'neutral', 'Sinkende Inflation macht Zinssenkungen wahrscheinlicher – dann steigen die Kurse bestehender Anleihen.'],
    gold: [m.wert > 3 ? 'positiv' : 'neutral', 'Bei hoher Inflation suchen viele Anleger Schutz in Sachwerten wie Gold.'],
    tagesgeld: [m.wert > 3 ? 'negativ' : 'neutral', 'Hohe Inflation frisst die Zinsen auf.'],
    konsum: [m.wert > 3 ? 'negativ' : m.wert < 2.5 ? 'positiv' : 'neutral', 'Hohe Preissteigerungen schmälern die Kaufkraft der Haushalte.'],
    aktien: [m.wert > 4 ? 'negativ' : 'neutral', 'Sehr hohe Inflation zwingt Notenbanken zu Zinserhöhungen; moderate Inflation verkraften Unternehmen meist gut.'],
  }[modus];
  return faktor('Inflation (HVPI, ggü. Vorjahr)', vwlProzent(m.wert), def[0], `${def[1]}${trendText}`, stand(m));
}

function fVertrauen(lage, id, name, text) {
  const m = lage.vertrauen[id];
  if (!m) return null;
  const tr = istWert(m.aenderung) ? m.aenderung : 0;
  const r = tr > 2 ? 'positiv' : tr < -2 ? 'negativ' : 'neutral';
  return faktor(`Vertrauen ${name} (Saldo, Veränderung 3 Monate)`, `${vwlZahl(m.wert)} (${vwlMitVorzeichen(tr, 1, '')})`, r,
    `Saldo aus positiven und negativen Antworten in der Umfrage der EU-Kommission. Entscheidend ist die Richtung: ${r === 'positiv' ? 'deutlich verbessert' : r === 'negativ' ? 'deutlich verschlechtert' : 'kaum verändert'}. ${text}`, stand(m));
}

function fProduktion(lage, id, name) {
  const m = lage.produktion[id];
  if (!m) return null;
  const r = m.wert > 1 ? 'positiv' : m.wert < -1 ? 'negativ' : 'neutral';
  return faktor(`${name} (real, ggü. Vorjahr)`, vwlMitVorzeichen(m.wert), r, r === 'positiv' ? 'Die Produktion wächst.' : r === 'negativ' ? 'Die Produktion schrumpft.' : 'Die Produktion tritt auf der Stelle.', stand(m));
}

function fWertschoepfung(lage, code) {
  const m = lage.bws[code];
  if (!m) return null;
  const name = WIRTSCHAFTSBEREICHE.find((b) => b.code === code).name;
  const r = m.wert > 1 ? 'positiv' : m.wert < -0.5 ? 'negativ' : 'neutral';
  return faktor(`Wertschöpfung ${name} (real, ggü. Vorjahr)`, vwlMitVorzeichen(m.wert), r,
    'Die Wertschöpfung misst, was der Wirtschaftsbereich tatsächlich erwirtschaftet – die Grundlage für Umsätze und Gewinne der Unternehmen.', stand(m));
}

function fAktientrend(lage) {
  const m = lage.land === 'EA' || lage.land === 'DE' ? (lage.stoxx50 || lage.eurostoxx) : (lage.eurostoxx || lage.stoxx50);
  if (!m || !istWert(m.sma10)) return null;
  const ueber = m.wert > m.sma10;
  const name = m === lage.stoxx50 ? 'Euro Stoxx 50' : 'Euro Stoxx';
  return faktor(`Markttrend ${name} (über/unter 10-Monats-Schnitt)`, `${ueber ? 'über' : 'unter'} dem Schnitt (${vwlMitVorzeichen(m.prozent)} in 12 Mon.)`, ueber ? 'positiv' : 'negativ',
    'Einfache Trendregel (nach Meb Faber): Liegt ein Index über seinem Durchschnitt der letzten 10 Monate, herrscht ein Aufwärtstrend. Gemessen wird der Euroraum-Index als Stellvertreter.', stand(m));
}

function fGewinnquote(lage) {
  const m = lage.gewinnquote;
  if (!m || !istWert(m.aenderung)) return null;
  const r = m.aenderung > 0.5 ? 'positiv' : m.aenderung < -0.5 ? 'negativ' : 'neutral';
  return faktor('Gewinnquote der Unternehmen (Veränderung 1 Jahr)', `${vwlProzent(m.wert)} (${vwlPunkte(m.aenderung)})`, r,
    'Anteil der Bruttogewinne an der Wertschöpfung nichtfinanzieller Unternehmen. Steigt sie, bleibt den Unternehmen mehr vom Erwirtschafteten.', stand(m));
}

function fKredite(lage) {
  const m = lage.kredite;
  if (!m) return null;
  const r = m.wert > 3 ? 'positiv' : m.wert < 1 ? 'negativ' : 'neutral';
  return faktor('Kreditwachstum im Euroraum (ggü. Vorjahr)', vwlMitVorzeichen(m.wert), r,
    'Wachsende Kredite an Unternehmen und Haushalte bedeuten mehr Investitionen und Konsum – und mehr Geschäft für Banken.', stand(m));
}

function fArbeitsmarkt(lage) {
  const m = lage.alq;
  if (!m || !istWert(m.aenderung)) return null;
  const r = m.aenderung < -0.2 ? 'positiv' : m.aenderung > 0.2 ? 'negativ' : 'neutral';
  return faktor('Arbeitslosenquote (Veränderung 12 Monate)', `${vwlProzent(m.wert)} (${vwlPunkte(m.aenderung)})`, r,
    r === 'positiv' ? 'Mehr Menschen haben Arbeit – das stützt Einkommen und Konsum.' : r === 'negativ' ? 'Die Arbeitslosigkeit steigt – Haushalte werden vorsichtiger.' : 'Der Arbeitsmarkt ist stabil.', stand(m));
}

function fEinkommen(lage) {
  const m = lage.einkommen;
  if (!m) return null;
  const r = m.wert > 0.5 ? 'positiv' : m.wert < 0 ? 'negativ' : 'neutral';
  return faktor('Reales verfügbares Einkommen je Einwohner (ggü. Vorjahr)', vwlMitVorzeichen(m.wert), r,
    'Was Haushalten nach Steuern und Inflation bleibt. Steigt es, kann mehr konsumiert werden.', stand(m));
}

function fSparquote(lage) {
  const m = lage.sparquote;
  if (!m || !istWert(m.aenderung)) return null;
  const r = m.aenderung < -0.5 ? 'positiv' : m.aenderung > 0.5 ? 'negativ' : 'neutral';
  return faktor('Sparquote der Haushalte (Veränderung 1 Jahr)', `${vwlProzent(m.wert)} (${vwlPunkte(m.aenderung)})`, r,
    'Sinkt die Sparquote, geben Haushalte einen größeren Teil ihres Einkommens aus. Eine steigende Sparquote zeigt Vorsicht („Angstsparen“).', stand(m));
}

function fBauzins(lage) {
  const m = lage.bauzins;
  if (!m || !istWert(m.aenderung)) return null;
  const r = m.aenderung < -0.2 ? 'positiv' : m.aenderung > 0.2 ? 'negativ' : 'neutral';
  return faktor('Bauzinsen (Wohnungsbaukredite, Veränderung 12 Monate)', `${vwlProzent(m.wert, 2)} (${vwlPunkte(m.aenderung, 2)})`, r,
    'Effektivzins für neue Wohnungsbaukredite. Sinkende Bauzinsen machen Kaufen und Bauen erschwinglicher.', stand(m));
}

function fHauspreise(lage) {
  const m = lage.hauspreise;
  if (!m) return null;
  const r = m.wert > 1 ? 'positiv' : m.wert < -1 ? 'negativ' : 'neutral';
  return faktor('Wohnimmobilienpreise (ggü. Vorjahr)', vwlMitVorzeichen(m.wert), r,
    r === 'positiv' ? 'Die Preise steigen wieder.' : r === 'negativ' ? 'Die Preise fallen.' : 'Die Preise bewegen sich seitwärts.', stand(m));
}

function fEuroDollar(lage, modus) {
  const m = lage.eurusd;
  if (!m || !istWert(m.prozent)) return null;
  const staerker = m.prozent > 3, schwaecher = m.prozent < -3;
  const def = {
    export: [schwaecher ? 'positiv' : staerker ? 'negativ' : 'neutral', 'Ein schwächerer Euro macht europäische Waren im Ausland billiger und hilft Exporteuren; ein stärkerer Euro bremst sie.'],
    gold: [staerker ? 'negativ' : schwaecher ? 'positiv' : 'neutral', 'Gold wird in US-Dollar gehandelt. Steigt der Euro, sinkt der Goldpreis in Euro gerechnet – und umgekehrt.'],
  }[modus];
  return faktor('Euro gegenüber US-Dollar (Veränderung 12 Monate)', `${vwlZahl(m.wert, 4)} $ (${vwlMitVorzeichen(m.prozent)})`, def[0], def[1], stand(m));
}

function fStaat(lage) {
  const ergebnis = [];
  if (lage.schulden) {
    const w = lage.schulden.wert;
    ergebnis.push(faktor('Staatsschuldenquote (% des BIP)', vwlProzent(w), w > 90 ? 'negativ' : w <= 60 ? 'positiv' : 'neutral',
      `Maastricht-Grenze: 60 %. ${w > 90 ? 'Hohe Schulden machen den Staat anfälliger für steigende Zinsen.' : w <= 60 ? 'Die Grenze wird eingehalten.' : 'Über der Grenze, aber noch nicht kritisch hoch.'}`, stand(lage.schulden)));
  }
  if (lage.defizit) {
    const w = lage.defizit.wert;
    ergebnis.push(faktor('Finanzierungssaldo des Staates (4 Quartale, % des BIP)', vwlMitVorzeichen(w), w < -3 ? 'negativ' : w >= -1 ? 'positiv' : 'neutral',
      `Maastricht-Grenze: Defizit höchstens 3 %. ${w < -3 ? 'Die Grenze wird überschritten.' : 'Die Grenze wird eingehalten.'}`, stand(lage.defizit)));
  }
  return ergebnis;
}

function fSpreadBund(lage) {
  if (!istWert(lage.spreadBund)) return null;
  const bp = lage.spreadBund * 100;
  return faktor('Risikoaufschlag zu Bundesanleihen (10 J.)', `${vwlZahl(bp, 0)} Basispunkte`, bp > 200 ? 'negativ' : bp < 80 ? 'positiv' : 'neutral',
    'So viel mehr Zins verlangen Anleger von diesem Staat als von Deutschland. Ein hoher Aufschlag zeigt höheres Risiko – bringt aber auch mehr Zins.', stand(lage.rendite));
}

function fLeistungsbilanz(lage) {
  const m = lage.leistungsbilanz;
  if (!m) return null;
  const r = m.wert > 0 ? 'positiv' : m.wert < -3 ? 'negativ' : 'neutral';
  return faktor('Leistungsbilanzsaldo (4 Quartale, % des BIP)', vwlMitVorzeichen(m.wert), r,
    m.wert > 0 ? 'Das Land exportiert mehr, als es importiert, und baut Auslandsvermögen auf.' : 'Das Land gibt mehr aus, als es einnimmt, und finanziert sich im Ausland.', stand(m));
}

function fKurzzins(lage) {
  const m = lage.euribor;
  if (!m || !lage.inflationEA) return null;
  const real = m.wert - lage.inflationEA.wert;
  return faktor('Realer Kurzfristzins (Euribor 3 M. minus Inflation Euroraum)', vwlMitVorzeichen(real, 2, ' %'), real > 0.5 ? 'positiv' : real < 0 ? 'negativ' : 'neutral',
    `${vwlProzent(m.wert, 2)} Euribor − ${vwlProzent(lage.inflationEA.wert)} Inflation. Tagesgeld orientiert sich am Geldmarktzins. ${real > 0 ? 'Nach Inflation bleibt etwas übrig.' : 'Nach Inflation verliert man Kaufkraft.'}`, stand(m));
}

function fEnergiepreise(lage) {
  const m = lage.energie;
  if (!m) return null;
  const r = m.wert > 2 ? 'positiv' : m.wert < -2 ? 'negativ' : 'neutral';
  return faktor('Energiepreise für Verbraucher (ggü. Vorjahr)', vwlMitVorzeichen(m.wert), r,
    'Steigende Energiepreise erhöhen die Einnahmen von Energieerzeugern und -händlern (für Versorger mit festen Tarifen gilt das nur zum Teil).', stand(m));
}

function fErzeugerpreise(lage, modus) {
  const m = lage.erzeugerpreise;
  if (!m) return null;
  const def = {
    industrie: [m.wert > 5 ? 'negativ' : m.wert < -2 ? 'negativ' : 'neutral', m.wert > 5 ? 'Stark steigende Erzeugerpreise deuten auf hohe Kosten für Vorprodukte und Energie hin.' : m.wert < -2 ? 'Fallende Erzeugerpreise zeigen schwache Nachfrage und Preisdruck.' : 'Die Preise der Industrie sind stabil.'],
    energie: [m.wert > 2 ? 'positiv' : m.wert < -2 ? 'negativ' : 'neutral', 'Erzeugerpreise enthalten auch die Energiepreise ab Werk.'],
  }[modus];
  return faktor('Erzeugerpreise der Industrie (ggü. Vorjahr)', vwlMitVorzeichen(m.wert), def[0], def[1], stand(m));
}

// ---- Anlageziele ------------------------------------------------------
const ANLAGEZIELE = [
  { id: 'aktien', gruppe: 'Anlageklassen', name: 'Aktienmarkt (breit, z. B. ETF)',
    beschreibung: 'Breit gestreute Aktien des gewählten Landes bzw. des Euroraums – zum Beispiel über einen Index-ETF.',
    theorie: 'Aktienkurse spiegeln die erwarteten Gewinne der Unternehmen, abgezinst mit dem Zins. Gute Konjunktur hebt die Gewinne, sinkende Zinsen erhöhen den heutigen Wert künftiger Gewinne. Die Börse ist ein Frühindikator: Sie reagiert meist 6–9 Monate vor der Wirtschaft.',
    hinweise: ['Breit streuen (viele Länder und Branchen) senkt das Risiko einzelner Märkte.', 'Kurzfristige Prognosen sind unzuverlässig – Aktien eignen sich für einen langen Anlagehorizont (10 Jahre und mehr).', 'Die Bewertung (z. B. KGV des Index) ist hier nicht enthalten – sie gibt es nicht frei als Daten.'],
    faktoren: (l) => [fPhase(l, PHASE_ZYKLISCH), fBip(l), fVertrauen(l, 'industrie', 'Industrie', 'Die Industrie reagiert besonders früh auf Konjunkturwenden.'), fGewinnquote(l),
      fZinsrichtung(l, true, 'Sinkende Zinsen machen Aktien im Vergleich zu Zinsanlagen attraktiver und senken die Finanzierungskosten.'), fZinskurve(l, 'aktien'), fRealzins(l, 'aktien'), fInflation(l, 'aktien'), fAktientrend(l)] },
  { id: 'anleihen', gruppe: 'Anlageklassen', name: 'Staatsanleihen',
    beschreibung: 'Anleihen des gewählten Staates mit längerer Laufzeit (rund 10 Jahre), z. B. direkt oder über einen Renten-ETF.',
    theorie: 'Steigen die Marktzinsen, fallen die Kurse bestehender Anleihen – und umgekehrt. Je länger die Laufzeit, desto stärker dieser Effekt (Duration). Anleihen gewinnen oft, wenn die Konjunktur schwächelt und die Notenbank die Zinsen senkt.',
    hinweise: ['Wer eine Anleihe bis zum Ende hält, bekommt (wenn der Staat zahlt) genau die beim Kauf vereinbarte Rendite – Kursschwankungen dazwischen spielen dann keine Rolle.', 'Höhere Zinsen bei schwächeren Staaten sind ein Ausgleich für höheres Ausfallrisiko.'],
    faktoren: (l) => [fRealzins(l, 'anleihen'), fZinsrichtung(l, true, 'Sinkende Leitzinsen ziehen meist auch die Marktzinsen nach unten – die Kurse bestehender Anleihen steigen.'), fInflation(l, 'anleihen'),
      fPhase(l, { aufschwung: ['neutral', 'In der Erholung steigen die Zinsen tendenziell.'], boom: ['negativ', 'In der Hochkonjunktur steigen oft Inflation und Zinsen – schlecht für Anleihekurse.'], abschwung: ['positiv', 'Im Abschwung fallen die Zinsen oft – gut für Anleihekurse.'], tief: ['positiv', 'In schwachen Phasen sind sichere Anleihen gefragt („Flucht in Qualität“).'] }),
      fZinskurve(l, 'anleihen'), fSpreadBund(l), ...fStaat(l)] },
  { id: 'tagesgeld', gruppe: 'Anlageklassen', name: 'Tagesgeld und Festgeld',
    beschreibung: 'Sichere Zinsanlagen bei Banken (in der EU bis 100.000 € pro Bank gesetzlich abgesichert).',
    theorie: 'Tagesgeldzinsen folgen mit etwas Verzögerung dem Leitzins der EZB. Entscheidend ist der Realzins: Zins minus Inflation. Ist er negativ, verliert das Geld trotz Zinsen an Kaufkraft.',
    hinweise: ['Ideal für den Notgroschen (3–6 Monatsausgaben) und Geld, das bald gebraucht wird.', 'Wenn Zinssenkungen erwartet werden, kann sich Festgeld mit längerer Laufzeit lohnen, um den heutigen Zins zu sichern.'],
    faktoren: (l) => [fKurzzins(l), fZinsrichtung(l, false, 'Steigende Leitzinsen bedeuten bald höhere Tagesgeldzinsen; nach Senkungen fallen sie.'), fInflation(l, 'tagesgeld'), fZinskurve(l, 'tagesgeld')] },
  { id: 'immobilien', gruppe: 'Anlageklassen', name: 'Wohnimmobilien',
    beschreibung: 'Wohnungen und Häuser – selbst genutzt oder vermietet, direkt oder über Immobilienfonds.',
    theorie: 'Immobilienpreise hängen stark von den Finanzierungskosten ab: Sinkende Bauzinsen erhöhen die Zahlungsbereitschaft. Langfristig zählen Einkommen, Bevölkerung und das Angebot an Wohnraum.',
    hinweise: ['Immobilien sind nicht schnell verkäuflich und binden viel Kapital an einem Ort.', 'Lage, Zustand und Mietrendite einer einzelnen Immobilie sind wichtiger als der Durchschnitt des Landes.'],
    faktoren: (l) => [fBauzins(l), fHauspreise(l), fRealzins(l, 'immobilien'), fArbeitsmarkt(l), fEinkommen(l),
      fProduktion(l, 'bau', 'Bauproduktion') && { ...fProduktion(l, 'bau', 'Bauproduktion'), richtung: 'neutral', text: `${fProduktion(l, 'bau', 'Bauproduktion').text} Für bestehende Immobilien zweischneidig: Wenig Neubau verknappt das Angebot und stützt die Preise, zeigt aber auch schwache Nachfrage.` }] },
  { id: 'gold', gruppe: 'Anlageklassen', name: 'Gold',
    beschreibung: 'Gold als Barren, Münzen oder über börsengehandelte Wertpapiere (ETC).',
    theorie: 'Gold bringt weder Zinsen noch Dividenden. Es ist gefragt, wenn die Realzinsen niedrig sind, die Inflation hoch ist oder Krisen drohen („sicherer Hafen“). Da es in US-Dollar gehandelt wird, spielt der Wechselkurs mit.',
    hinweise: ['Gold schwankt stark und kann lange Phasen ohne Wertzuwachs haben.', 'Viele Anleger halten Gold nur als kleine Beimischung (etwa 5–10 %) zur Streuung.'],
    faktoren: (l) => [fRealzins(l, 'gold'), fZinsrichtung(l, true, 'Sinkende Zinsen senken die Opportunitätskosten von Gold.'), fInflation(l, 'gold'), fEuroDollar(l, 'gold'),
      fPhase(l, PHASE_DEFENSIV), fZinskurve(l, 'gold')] },

  { id: 'industrie', gruppe: 'Branchen', name: 'Industrie und Maschinenbau', zyklisch: true,
    beschreibung: 'Unternehmen des verarbeitenden Gewerbes: Maschinen, Autos, Chemie, Elektrotechnik.',
    theorie: 'Die Industrie ist stark konjunkturabhängig („zyklisch“): Investitionen werden in schwachen Zeiten zuerst gestrichen. Exportlastige Industrien profitieren von einem schwachen Euro und guter Weltkonjunktur.',
    hinweise: ['Auftragseingänge und Stimmung drehen meist vor Produktion und Gewinnen.', 'Energiepreise sind für energieintensive Branchen (Chemie, Metall) besonders wichtig.'],
    faktoren: (l) => [fPhase(l, PHASE_ZYKLISCH), fProduktion(l, 'industrie', 'Industrieproduktion'), fVertrauen(l, 'industrie', 'Industrie', 'Die Industrieumfrage enthält Auftragsbestände und Produktionserwartungen.'),
      fWertschoepfung(l, 'C'), fErzeugerpreise(l, 'industrie'), fEuroDollar(l, 'export'), fZinsrichtung(l, true, 'Niedrigere Zinsen erleichtern die Finanzierung von Investitionen.')] },
  { id: 'bau', gruppe: 'Branchen', name: 'Bau und Baustoffe', zyklisch: true,
    beschreibung: 'Bauunternehmen, Baustoffhersteller und Zulieferer.',
    theorie: 'Der Bau hängt besonders stark an den Zinsen: Teurere Kredite verschieben Bauvorhaben. Er reagiert mit Verzögerung, weil Projekte lange laufen.',
    hinweise: ['Öffentliche Investitionen (Infrastruktur) können eine schwache Wohnungsbaunachfrage teilweise ausgleichen.'],
    faktoren: (l) => [fProduktion(l, 'bau', 'Bauproduktion'), fVertrauen(l, 'bau', 'Bau', 'Bauunternehmen berichten über Auftragsbestände und Beschäftigungspläne.'), fBauzins(l), fHauspreise(l),
      fWertschoepfung(l, 'F'), fZinsrichtung(l, true, 'Zinssenkungen erhöhen die Nachfrage nach Baufinanzierungen.'), fPhase(l, PHASE_ZYKLISCH)] },
  { id: 'konsum', gruppe: 'Branchen', name: 'Handel und Konsum', zyklisch: true,
    beschreibung: 'Einzelhandel, Konsumgüter, Freizeit – Unternehmen, die von den Ausgaben privater Haushalte leben.',
    theorie: 'Konsum macht über die Hälfte des BIP aus. Er hängt vom realen Einkommen, vom Arbeitsmarkt und von der Stimmung der Verbraucher ab. Bei Basiskonsum (Lebensmittel, Drogerie) ist die Nachfrage stabiler als bei Luxus und Freizeit.',
    hinweise: ['Basiskonsum gilt als defensiv, zyklischer Konsum (Autos, Reisen, Mode) als konjunkturabhängig.'],
    faktoren: (l) => [fProduktion(l, 'handel', 'Einzelhandelsumsatz'), fVertrauen(l, 'verbraucher', 'Verbraucher', 'Verbraucher schätzen ihre finanzielle Lage und größere Anschaffungen ein.'), fVertrauen(l, 'handel', 'Einzelhandel', ''),
      fEinkommen(l), fArbeitsmarkt(l), fSparquote(l), fInflation(l, 'konsum')] },
  { id: 'dienste', gruppe: 'Branchen', name: 'Dienstleistungen', zyklisch: false,
    beschreibung: 'Unternehmensdienstleister, Verkehr, Gastgewerbe, Beratung – der größte Teil der Wirtschaft.',
    theorie: 'Dienstleistungen sind weniger schwankungsanfällig als die Industrie, weil viele Leistungen laufend gebraucht werden. Sie hängen eng an Beschäftigung und Konsum.',
    hinweise: ['Der Bereich ist sehr vielfältig – die Lage einzelner Unternehmen kann stark abweichen.'],
    faktoren: (l) => [fVertrauen(l, 'dienste', 'Dienstleistungen', 'Dienstleister berichten über Geschäftslage und Nachfrage.'), fWertschoepfung(l, 'M_N'), fWertschoepfung(l, 'G-I'), fArbeitsmarkt(l), fBip(l)] },
  { id: 'banken', gruppe: 'Branchen', name: 'Banken und Versicherungen', zyklisch: true,
    beschreibung: 'Banken, Versicherer und andere Finanzdienstleister.',
    theorie: 'Banken verdienen an der Differenz zwischen kurz- und langfristigen Zinsen (Fristentransformation) und an der Kreditvergabe. In Rezessionen steigen Kreditausfälle. Versicherer profitieren von höheren Zinsen, weil sie die Beiträge anlegen.',
    hinweise: ['Bankaktien schwanken stark mit dem Zinsniveau und der Konjunktur.', 'Sehr niedrige oder negative Zinsen belasten das Geschäftsmodell von Banken.'],
    faktoren: (l) => [fZinskurve(l, 'banken'), fKredite(l),
      l.leitzins ? faktor('Zinsniveau (EZB-Einlagesatz)', vwlProzent(l.leitzins.wert, 2), l.leitzins.wert >= 1.5 ? 'positiv' : l.leitzins.wert <= 0.25 ? 'negativ' : 'neutral', 'Banken verdienen auch an den Einlagen ihrer Kunden – bei höheren Zinsen mehr.', stand(l.leitzins)) : null,
      fWertschoepfung(l, 'K'), fPhase(l, PHASE_ZYKLISCH), fArbeitsmarkt(l)] },
  { id: 'technologie', gruppe: 'Branchen', name: 'Technologie und Kommunikation', zyklisch: false, wachstum: true,
    beschreibung: 'Software, IT-Dienstleister, Telekommunikation und Medien.',
    theorie: 'Technologiewerte sind oft „Wachstumsaktien“: Ein großer Teil ihres Werts liegt in Gewinnen der fernen Zukunft. Deshalb reagieren sie empfindlich auf Zinsänderungen (lange „Duration“ der Gewinne).',
    hinweise: ['Viele große Technologieunternehmen sind in den USA notiert – die europäischen Daten zeigen hier vor allem die heimische Branche.'],
    faktoren: (l) => [fWertschoepfung(l, 'J'), fRealzins(l, 'wachstum'), fZinsrichtung(l, true, 'Sinkende Zinsen erhöhen den heutigen Wert weit in der Zukunft liegender Gewinne besonders stark.'),
      fVertrauen(l, 'dienste', 'Dienstleistungen', ''), fPhase(l, { aufschwung: ['positiv', 'Wachstumswerte profitieren oft früh in der Erholung.'], boom: ['neutral', 'Hohe Bewertungen in späten Phasen sind anfällig.'], abschwung: ['neutral', 'Gemischt: Wachstum ist gefragt, aber teuer.'], tief: ['negativ', 'In schwachen Phasen kürzen Unternehmen IT-Budgets und Werbung.'] })] },
  { id: 'energie', gruppe: 'Branchen', name: 'Energie und Versorger', zyklisch: false,
    beschreibung: 'Energieerzeuger, Netzbetreiber, Strom- und Gasversorger.',
    theorie: 'Versorger gelten als defensiv: Strom und Wärme werden immer gebraucht. Weil sie viel investieren und oft hoch verschuldet sind und hohe Dividenden zahlen, reagieren sie wie Anleihen auf Zinsen – sinkende Zinsen helfen.',
    hinweise: ['Regulierung und politische Entscheidungen (Energiewende, Preisdeckel) haben großen Einfluss.'],
    faktoren: (l) => [fEnergiepreise(l), fErzeugerpreise(l, 'energie'), fZinsrichtung(l, true, 'Versorger sind oft hoch verschuldet und zahlen hohe Dividenden – sinkende Zinsen machen sie attraktiver.'),
      fPhase(l, PHASE_DEFENSIV), fProduktion(l, 'industrie', 'Industrieproduktion (Energienachfrage)')] },
];

const LAENDER_ZIEL = {
  id: 'land', gruppe: 'Länder', name: 'Länderanalyse',
  theorie: 'Die Länderanalyse betrachtet das magische Viereck der Wirtschaftspolitik: Wachstum, stabile Preise, hohe Beschäftigung und außenwirtschaftliches Gleichgewicht – ergänzt um die Staatsfinanzen.',
  hinweise: ['Große Unternehmen eines Landes machen oft einen Großteil ihres Umsatzes im Ausland – die Börse eines Landes ist nicht gleich seine Wirtschaft.', 'Für Anleihen eines Landes zählen vor allem Staatsfinanzen und Risikoaufschlag.'],
  faktoren: (l) => [fBip(l), fPhase(l, PHASE_ZYKLISCH), fArbeitsmarkt(l),
    l.inflation ? faktor('Preisstabilität (Abstand zum EZB-Ziel von 2 %)', vwlProzent(l.inflation.wert), Math.abs(l.inflation.wert - 2) <= 1 ? 'positiv' : Math.abs(l.inflation.wert - 2) > 2 ? 'negativ' : 'neutral',
      'Die EZB strebt 2 % Inflation an. Deutlich mehr kostet Kaufkraft, deutlich weniger deutet auf schwache Nachfrage.', stand(l.inflation)) : null,
    ...fStaat(l), fSpreadBund(l), fLeistungsbilanz(l)],
};

// Faktoren auswerten → Gesamturteil
function werteFaktorenAus(faktoren) {
  const liste = faktoren.filter(Boolean);
  const pos = liste.filter((f) => f.richtung === 'positiv').length;
  const neg = liste.filter((f) => f.richtung === 'negativ').length;
  const neu = liste.length - pos - neg;
  let urteil = 'gemischt', stufe = 'hinweis';
  if (liste.length === 0) urteil = 'keine Daten';
  else if (pos >= neg + 3) { urteil = 'deutlicher Rückenwind'; stufe = 'gut'; }
  else if (pos > neg) { urteil = 'eher Rückenwind'; stufe = 'gut'; }
  else if (neg >= pos + 3) { urteil = 'deutlicher Gegenwind'; stufe = 'warnung'; }
  else if (neg > pos) { urteil = 'eher Gegenwind'; stufe = 'warnung'; }
  return { faktoren: liste, positiv: pos, negativ: neg, neutral: neu, urteil, stufe, punkte: pos - neg };
}

const anlagezielMitId = (id) => ANLAGEZIELE.find((z) => z.id === id) || null;

function bewerteAnlageziel(id, lage) {
  const ziel = id === 'land' ? LAENDER_ZIEL : anlagezielMitId(id);
  if (!ziel) return null;
  return { ziel, ...werteFaktorenAus(ziel.faktoren(lage)) };
}

// Unternehmensanalyse: Fundamentaldaten und Kurs bewerten (Ergebnisse aus analyse.js)
function bewerteUnternehmen({ kennzahlen, pio, altman, signale, risiko }) {
  const fund = [], tech = [];
  if (kennzahlen) {
    const alle = kennzahlen.gruppen.flatMap((g) => g.kennzahlen.map((k) => ({ ...k, gruppe: g.titel })));
    const wichtig = ['KGV', 'KBV', 'Free-Cashflow-Rendite', 'EBIT-Marge', 'Eigenkapitalrendite', 'Kapitalrendite', 'Eigenkapitalquote', 'Nettoschulden / EBITDA', 'Zinsdeckungsgrad', 'Umsatzwachstum 3 Jahre', 'Gewinnwachstum 3 Jahre', 'Ausschüttungsquote'];
    for (const name of wichtig) {
      const k = alle.find((x) => x.name.startsWith(name));
      if (!k || !istWert(k.wert) || !k.stufe) continue;
      const einheit = k.einheit === 'x' ? '' : ` ${k.einheit}`;
      fund.push(faktor(`${k.name} (${k.gruppe})`, `${vwlZahl(k.wert, k.einheit === 'x' ? 2 : 1)}${einheit}`,
        k.stufe === 'gut' ? 'positiv' : k.stufe === 'schwach' ? 'negativ' : 'neutral', k.text));
    }
  }
  if (pio) fund.push(faktor('Piotroski F-Score', `${pio.punkte} / ${pio.moeglich}`, pio.stufe === 'gut' ? 'positiv' : pio.stufe === 'schwach' ? 'negativ' : 'neutral', 'Neun Prüfungen zu Gewinn, Finanzierung und Effizienz – ab 7 Punkten gilt die Entwicklung als stark.'));
  if (altman) fund.push(faktor('Altman Z-Score', vwlZahl(altman.z, 2), altman.stufe === 'gut' ? 'positiv' : altman.stufe === 'schwach' ? 'negativ' : 'neutral', 'Insolvenzrisiko aus fünf Bilanzkennzahlen: über 3 gering, unter 1,8 erhöht.'));
  for (const s of signale || []) tech.push(faktor(s.name, s.wert, s.richtung, s.text));
  if (risiko) {
    tech.push(faktor('Schwankung (Volatilität)', `${vwlZahl(risiko.vola)} % p. a.`, risiko.vola > 40 ? 'negativ' : risiko.vola < 20 ? 'positiv' : 'neutral', 'Typische jährliche Schwankung. Über 40 % ist sehr riskant, unter 20 % eher ruhig.'));
    if (risiko.maxDrawdown) tech.push(faktor('Größter Rückgang im Zeitraum', vwlMitVorzeichen(risiko.maxDrawdown.wert), risiko.maxDrawdown.wert < -50 ? 'negativ' : 'neutral', 'Der höchste Verlust vom Hoch zum Tief – so viel musste man aushalten.'));
  }
  return { fundamental: werteFaktorenAus(fund), technisch: werteFaktorenAus(tech) };
}

// Branche aus dem englischen Sektor von Alpha Vantage ableiten
const SEKTOR_ZUORDNUNG = {
  TECHNOLOGY: 'technologie', 'COMMUNICATION SERVICES': 'technologie', 'FINANCIAL SERVICES': 'banken', FINANCE: 'banken', FINANCIALS: 'banken',
  INDUSTRIALS: 'industrie', MANUFACTURING: 'industrie', 'BASIC MATERIALS': 'industrie', 'CONSUMER CYCLICAL': 'konsum', 'CONSUMER DEFENSIVE': 'konsum',
  'TRADE & SERVICES': 'dienste', 'REAL ESTATE': 'immobilien', ENERGY: 'energie', UTILITIES: 'energie', 'LIFE SCIENCES': 'dienste', HEALTHCARE: 'dienste',
};
// Börsenplatz (MIC) → Land
const BOERSE_LAND = { XETR: 'DE', XFRA: 'DE', XSTU: 'DE', XMUN: 'DE', XHAM: 'DE', XBER: 'DE', XDUS: 'DE', XPAR: 'FR', XMIL: 'IT', XMAD: 'ES', XAMS: 'NL', XWBO: 'AT' };

// =====================================================================
// 5. Mikroökonomie: einzelne Märkte mit echten Daten
//
// Preis = Teilindex der Verbraucherpreise (HVPI), geteilt durch den Gesamtindex → relativer (realer) Preis.
// Menge = Produktion bzw. realer Absatz der passenden Branche (Index).
// Elastizitäten sind Annahmen in typischer Größenordnung aus Studien (kurzfristig) und lassen sich ändern.
// =====================================================================
const MAERKTE = [
  { id: 'strom', name: 'Strom', preis: 'CP0451', menge: ['mikro_industrie', 'D35'], mengeName: 'Produktion der Energieversorgung (Strom, Gas, Wärme)', ed: -0.2, es: 0.3,
    text: 'Strom wird kurzfristig kaum weniger verbraucht, wenn er teurer wird (sehr unelastische Nachfrage). Das Angebot hängt an Kraftwerken, Brennstoffpreisen, CO₂-Preisen und Wetter.' },
  { id: 'kraftstoffe', name: 'Kraftstoffe (Benzin, Diesel)', preis: 'CP0722', menge: ['mikro_handel', 'G473'], mengeName: 'Absatz der Tankstellen (real)', ed: -0.25, es: 0.6,
    text: 'Wer zur Arbeit pendelt, tankt auch bei hohen Preisen – die Nachfrage ist kurzfristig unelastisch. Der Preis folgt vor allem dem Rohölpreis (Angebotsseite) und dem Dollarkurs.' },
  { id: 'lebensmittel', name: 'Lebensmittel', preis: 'CP011', menge: ['mikro_handel', 'G47_FOOD'], mengeName: 'Absatz im Lebensmitteleinzelhandel (real)', ed: -0.3, es: 0.5,
    text: 'Grundbedarf: Die Menge ändert sich wenig. Steigende Preise kamen zuletzt vor allem von der Angebotsseite (Energie, Dünger, Ernten, Löhne).' },
  { id: 'bekleidung', name: 'Bekleidung und Schuhe', preis: 'CP031', menge: ['mikro_handel', 'G477'], mengeName: 'Absatz im Facheinzelhandel (u. a. Bekleidung, Schuhe, Apotheken; real)', ed: -0.9, es: 1.0,
    text: 'Kleidung lässt sich gut aufschieben oder ersetzen – die Nachfrage reagiert spürbar auf Preis und Einkommen. Die Mengenreihe umfasst den ganzen Facheinzelhandel und ist daher nur eine Näherung.' },
  { id: 'autos', name: 'Neue Autos', preis: 'CP0711', menge: ['mikro_industrie', 'C291'], mengeName: 'Produktion von Kraftwagen', ed: -1.0, es: 0.8,
    text: 'Autos sind langlebige Güter: Der Kauf lässt sich verschieben, die Nachfrage ist eher elastisch. Die Produktion im Inland hängt auch an Exporten und Lieferketten (z. B. Chipmangel 2021/22).' },
  { id: 'gastronomie', name: 'Restaurants und Cafés', preis: 'CP111', menge: ['mikro_dienste', 'I56'], mengeName: 'Umsatz der Gastronomie (real)', ed: -1.2, es: 1.0,
    text: 'Essen gehen ist verzichtbar – die Nachfrage reagiert deutlich auf Preise und Einkommen. Kosten treiben vor allem Löhne, Lebensmittel, Energie und die Mehrwertsteuer.' },
  { id: 'beherbergung', name: 'Hotels und Beherbergung', preis: 'CP112', menge: ['mikro_dienste', 'I55'], mengeName: 'Umsatz der Beherbergung (real)', ed: -1.0, es: 0.6,
    text: 'Die Zimmerzahl ist kurzfristig fest (unelastisches Angebot), die Nachfrage schwankt mit Reiselust, Messen und Einkommen.' },
];
const marktMitId = (id) => MAERKTE.find((m) => m.id === id) || MAERKTE[0];

// Art der Verschiebung aus der Richtung von Preis und Menge (Identifikations-Faustregel)
const VERSCHIEBUNG = {
  ruhig: { name: 'kaum Bewegung', text: 'Preis und Menge haben sich kaum verändert.' },
  nachfrage_plus: { name: 'Nachfrage gestiegen', text: 'Preis und Menge steigen zusammen – typisch für eine Verschiebung der Nachfragekurve nach rechts.' },
  nachfrage_minus: { name: 'Nachfrage gesunken', text: 'Preis und Menge fallen zusammen – typisch für eine Verschiebung der Nachfragekurve nach links.' },
  angebot_minus: { name: 'Angebot verknappt', text: 'Der Preis steigt, die Menge sinkt – typisch für eine Verschiebung der Angebotskurve nach links (z. B. höhere Kosten).' },
  angebot_plus: { name: 'Angebot ausgeweitet', text: 'Der Preis fällt, die Menge steigt – typisch für eine Verschiebung der Angebotskurve nach rechts (z. B. sinkende Kosten).' },
};
function verschiebungsArt(dp, dq, schwelle = 1) {
  if (!istWert(dp) || !istWert(dq)) return null;
  if (Math.abs(dp) < schwelle && Math.abs(dq) < schwelle) return 'ruhig';
  if (dp >= 0 && dq >= 0) return 'nachfrage_plus';
  if (dp <= 0 && dq <= 0) return 'nachfrage_minus';
  return dp > 0 ? 'angebot_minus' : 'angebot_plus';
}

// Zerlegung einer beobachteten Änderung (in %) in Verschiebung der Nachfrage- und Angebotskurve.
// Lineare Näherung in Prozent: q = ed·p + sNachfrage, q = es·p + sAngebot  →  s = q − e·p
const zerlegeMarkt = (dp, dq, ed, es) => ({ nachfrage: dq - ed * dp, angebot: dq - es * dp });

function mikroMarkt(land, id) {
  const m = marktMitId(id);
  const preis = vwlSerie('mikro_preise', land, m.preis), gesamt = vwlSerie('mikro_preise', land, 'TOTAL');
  const menge = vwlSerie(m.menge[0], land, m.menge[1]);
  if (!preis || !gesamt || !menge) return { markt: m, daten: false };
  const { t, werte } = richteAus([preis, gesamt]);
  const rt = [], rv = [];
  t.forEach((p, i) => { if (istWert(werte[0][i]) && istWert(werte[1][i]) && werte[1][i] > 0) { rt.push(p); rv.push((werte[0][i] / werte[1][i]) * 100); } });
  const relPreis = rt.length ? { t: rt, v: rv } : null;

  // Jahresschnitte: Punkte (relativer Preis, Menge) und Veränderungen
  const jp = jahresSchnitte(relPreis), jq = jahresSchnitte(menge);
  const jahre = Object.keys(jp).filter((j) => istWert(jq[j])).sort();
  const punkte = jahre.map((j) => ({ beschriftung: j, x: jq[j], y: jp[j] }));
  const schritte = [];
  for (let i = 1; i < jahre.length; i++) {
    const dp = (jp[jahre[i]] / jp[jahre[i - 1]] - 1) * 100, dq = (jq[jahre[i]] / jq[jahre[i - 1]] - 1) * 100;
    const art = verschiebungsArt(dp, dq);
    schritte.push({ jahr: jahre[i], dp, dq, art, zerlegung: zerlegeMarkt(dp, dq, m.ed, m.es), bogen: Math.abs(dp) > 0.5 ? dq / dp : null });
  }

  // Aktuell: letzte 12 Monate gegenüber den 12 Monaten davor (beide Reihen vollständig)
  let aktuell = null;
  const ausg = richteAus([relPreis, menge]);
  const voll = ausg.t.map((p, i) => [p, ausg.werte[0][i], ausg.werte[1][i]]).filter(([, a, b]) => istWert(a) && istWert(b));
  if (voll.length >= 24) {
    const letzte = voll.slice(-24);
    if (periodeNummer(letzte[23][0]) - periodeNummer(letzte[0][0]) === 23) {
      const schnitt = (liste, k) => liste.reduce((s, z) => s + z[k], 0) / liste.length;
      const dp = (schnitt(letzte.slice(12), 1) / schnitt(letzte.slice(0, 12), 1) - 1) * 100;
      const dq = (schnitt(letzte.slice(12), 2) / schnitt(letzte.slice(0, 12), 2) - 1) * 100;
      aktuell = { bis: letzte[23][0], dp, dq, art: verschiebungsArt(dp, dq), zerlegung: zerlegeMarkt(dp, dq, m.ed, m.es) };
    }
  }
  const nominal = messung(vorjahresrate(preis), 'jahr');
  const logPunkte = punkte.filter((p) => p.x > 0 && p.y > 0).map((p) => [Math.log(p.y), Math.log(p.x)]);
  return { markt: m, daten: true, preis, gesamt, menge, relPreis, punkte, schritte, aktuell, nominal, regression: regression(logPunkte), inflation: messung(vorjahresrate(gesamt), 'jahr') };
}

// Lineares Marktmodell, kalibriert auf Preis = Menge = 100 mit den Elastizitäten im Ausgangspunkt.
// Verschiebungen in % der Ausgangsmenge (waagerecht), Mengensteuer in % des Ausgangspreises (zahlen die Anbieter),
// Höchst- bzw. Mindestpreis als Preisindex (null = keiner).
function marktModell({ ed, es, nachfrage = 0, angebot = 0, steuer = 0, hoechstpreis = null, mindestpreis = null }) {
  const b = -ed, d = es;              // Steigungen (Menge je Preispunkt), da P0 = Q0 = 100
  const a = 100 + b * 100 + nachfrage, c = 100 - d * 100 + angebot;
  const t = steuer;
  const qd = (p) => a - b * p, qs = (pp) => c + d * pp;   // pp = Preis, den die Anbieter erhalten
  const gleichgewicht = (mitSteuer) => { const tt = mitSteuer ? t : 0; const p = (a - c + d * tt) / (b + d); return { p, q: qd(p), pp: p - tt }; };
  const frei = gleichgewicht(false);
  let { p, q, pp } = gleichgewicht(true);
  let knappheit = 0, ueberschuss = 0, bindend = null;
  if (hoechstpreis !== null && hoechstpreis < p) { p = hoechstpreis; pp = p - t; const angebotQ = Math.max(0, qs(pp)), nachfrageQ = Math.max(0, qd(p)); q = Math.min(angebotQ, nachfrageQ); knappheit = nachfrageQ - angebotQ; bindend = 'hoechst'; }
  else if (mindestpreis !== null && mindestpreis > p) { p = mindestpreis; pp = p - t; const angebotQ = Math.max(0, qs(pp)), nachfrageQ = Math.max(0, qd(p)); q = Math.min(angebotQ, nachfrageQ); ueberschuss = angebotQ - nachfrageQ; bindend = 'mindest'; }
  q = Math.max(0, q);

  // Renten numerisch (Kurven unterhalb von Preis 0 abgeschnitten)
  const pNachfrage = (x) => (a - x) / b, pAngebot = (x) => Math.max(0, (x - c) / d);
  const rente = (menge, f) => { let s = 0; const n = 200; for (let i = 0; i < n; i++) s += f((i + 0.5) * menge / n) * (menge / n); return s; };
  const kr = rente(q, (x) => pNachfrage(x) - p);
  const pr = rente(q, (x) => Math.max(0, pp - pAngebot(x)));
  const einnahmen = t * q;
  const kr0 = rente(frei.q, (x) => pNachfrage(x) - frei.p), pr0 = rente(frei.q, (x) => Math.max(0, frei.p - pAngebot(x)));
  const verlust = Math.max(0, (kr0 + pr0) - (kr + pr + einnahmen));
  const traglastVerbraucher = t > 0 && !bindend ? (p - frei.p) / t : null;
  return { a, b, c, d, t, p, q, pp, frei, kr, pr, einnahmen, verlust, knappheit, ueberschuss, bindend, traglastVerbraucher, pNachfrage, pAngebot, qd, qs };
}

// =====================================================================
// 6. Theoretische Makromodelle (lineare Lehrbuchfassungen, auf aktuelle Daten geeicht)
// =====================================================================

// IS-LM (Hicks/Hansen), geschlossene Volkswirtschaft. Y als Index (Ausgangslage = 100), i in %.
// IS: Y = (A + G − c·T − b·i) / (1 − c)    LM: M = k·Y − h·i
function islmModell({ i0, c = 0.6, b = 1.5, k = 0.5, h = 4, dG = 0, dT = 0, dM = 0 }) {
  const G0 = 20, T0 = 20;
  const A = (1 - c) * 100 + c * T0 - G0 + b * i0;
  const M0 = k * 100 - h * i0;
  const G = G0 + dG, T = T0 + dT, M = M0 * (1 + dM / 100);
  const loese = (g, tt, m) => { const y = (A + g - c * tt + (b * m) / h) / ((1 - c) + (b * k) / h); return { y, i: (k * y - m) / h }; };
  const alt = loese(G0, T0, M0), neu = loese(G, T, M);
  const isZins = (y, g, tt) => (A + g - c * tt - (1 - c) * y) / b;
  const lmZins = (y, m) => (k * y - m) / h;
  // Keynes-Multiplikator bei festem Zins (ohne Verdrängung)
  const ohneZins = ((dG - c * dT) / (1 - c));
  return { alt, neu, isZins, lmZins, G, T, M, G0, T0, M0, ohneZins, verdraengung: ohneZins - (neu.y - alt.y), c, b, k, h };
}

// AS-AD (mittelfristig): AS (Phillips): π = πe + γ·x + s   AD (IS + Notenbank-Regel): x = d − φ·(π − π*)
// x = Produktionslücke in %, π = Inflation in %.
function asadModell({ pe = 2, ziel = 2, gamma = 0.3, phi = 1, d = 0, s = 0, abklingen = 0.5 }) {
  const loese = (erwartung, dd, ss) => { const x = (dd - phi * (erwartung + ss - ziel)) / (1 + phi * gamma); return { x, pi: erwartung + gamma * x + ss, erwartung, s: ss }; };
  const kurz = loese(pe, d, s);
  // Anpassung über 12 Perioden: Schocks klingen ab, Erwartungen folgen der Inflation der Vorperiode (adaptiv)
  const pfad = [kurz];
  let erw = kurz.pi, faktor = 1;
  for (let n = 0; n < 12; n++) { faktor *= abklingen; const g = loese(erw, d * faktor, s * faktor); pfad.push(g); erw = g.pi; }
  const lang = pfad[pfad.length - 1];
  return { kurz, pfad, lang, as: (x, erwartung = pe, schock = s) => erwartung + gamma * x + schock, ad: (x, dd = d) => ziel + (dd - x) / phi, dLang: d * faktor };
}

// Ausgangslage aus Daten: welche Schocks erklären die heutige Kombination aus Lücke und Inflation?
const asadEichung = ({ x, pi, pe = 2, ziel = 2, gamma = 0.3, phi = 1 }) => ({ d: x + phi * (pi - ziel), s: pi - pe - gamma * x });

// Keynes-Kreuz: Z = C0 + c·(Y − T) + I + G, Gleichgewicht Y = Z. Ausgangslage Y = 100.
function keynesKreuz({ c = 0.6, dG = 0, dI = 0 }) {
  const autonom0 = (1 - c) * 100;   // so, dass Y = 100
  const autonom = autonom0 + dG + dI;
  return { c, autonom0, autonom, y0: 100, y: autonom / (1 - c), multiplikator: 1 / (1 - c), z: (y, aut = autonom) => aut + c * y };
}
