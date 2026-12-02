// =====================================================================
// Analyse – reine Rechenfunktionen für den Bereich „Investieren“
//
// Keine Oberfläche, kein Internet: alles hier lässt sich mit festen Zahlen testen.
//
// Kursreihe („serie“): { t: ['JJJJ-MM-TT', …], o: [], h: [], l: [], c: [], v: [] }
//   – aufsteigend nach Datum, gleich lange Listen, fehlende Werte = null.
//   Kurse sind Kommazahlen (keine Cent!): Es sind keine Buchungen, sondern Marktpreise mit
//   teils vielen Nachkommastellen (z. B. 0,000123 $ bei Krypto). Sie werden nur angezeigt
//   und für Verhältnisse/Prozente verwendet.
//
// Indikatoren liefern Listen gleicher Länge; solange zu wenige Daten vorliegen: null.
//
// Fundamentaldaten („jahre“): Liste von Geschäftsjahren, aufsteigend, Beträge in Mio.
//   { datum, waehrung, umsatz, bruttogewinn, ebit, ebitda, nettogewinn, zinsaufwand, steuern,
//     vorsteuer, abschreibungen, bilanzsumme, umlaufvermoegen, kurzfrVerb, verbindlichkeiten,
//     eigenkapital, liquideMittel, finanzschulden, gewinnruecklagen, aktien (Mio. Stück),
//     opCashflow, capex (Investitionen, positiv), dividenden (gezahlt, positiv), rueckkaeufe }
// =====================================================================

'use strict';

const istWert = (x) => typeof x === 'number' && Number.isFinite(x);
const teile = (a, b) => (istWert(a) && istWert(b) && b !== 0 ? a / b : null);
const mittelwert = (liste) => (liste.length ? liste.reduce((s, x) => s + x, 0) / liste.length : null);

function standardabweichung(liste) {
  if (liste.length < 2) return null;
  const m = mittelwert(liste);
  return Math.sqrt(liste.reduce((s, x) => s + (x - m) ** 2, 0) / (liste.length - 1));
}

// ---------------------------------------------------------------------
// Gleitende Durchschnitte
// ---------------------------------------------------------------------

// Einfacher gleitender Durchschnitt (SMA) über n Werte
function sma(werte, n) {
  const aus = new Array(werte.length).fill(null);
  let summe = 0, anzahl = 0;
  for (let i = 0; i < werte.length; i++) {
    if (!istWert(werte[i])) { summe = 0; anzahl = 0; continue; }   // Lücke: neu beginnen
    summe += werte[i]; anzahl++;
    if (anzahl > n) { summe -= werte[i - n]; anzahl = n; }
    if (anzahl === n) aus[i] = summe / n;
  }
  return aus;
}

// Exponentieller gleitender Durchschnitt (EMA), Start mit dem SMA der ersten n Werte
function ema(werte, n) {
  const aus = new Array(werte.length).fill(null);
  const k = 2 / (n + 1);
  let vorher = null, start = [];
  for (let i = 0; i < werte.length; i++) {
    const w = werte[i];
    if (!istWert(w)) continue;
    if (vorher === null) {
      start.push(w);
      if (start.length === n) { vorher = mittelwert(start); aus[i] = vorher; }
      continue;
    }
    vorher = w * k + vorher * (1 - k);
    aus[i] = vorher;
  }
  return aus;
}

// Wilder-Glättung (für RSI, ATR, ADX): Start = Durchschnitt, dann (alt·(n−1) + neu) / n
function wilder(werte, n, startIndex = 0) {
  const aus = new Array(werte.length).fill(null);
  let summe = 0, anzahl = 0, vorher = null;
  for (let i = startIndex; i < werte.length; i++) {
    const w = werte[i];
    if (!istWert(w)) continue;
    if (vorher === null) {
      summe += w; anzahl++;
      if (anzahl === n) { vorher = summe / n; aus[i] = vorher; }
    } else {
      vorher = (vorher * (n - 1) + w) / n;
      aus[i] = vorher;
    }
  }
  return aus;
}

// ---------------------------------------------------------------------
// Oszillatoren und Bänder
// ---------------------------------------------------------------------

// Relative Stärke (RSI) nach Wilder, 0–100
function rsi(schluss, n = 14) {
  const gewinne = schluss.map((c, i) => (i === 0 || !istWert(c) || !istWert(schluss[i - 1]) ? null : Math.max(0, c - schluss[i - 1])));
  const verluste = schluss.map((c, i) => (i === 0 || !istWert(c) || !istWert(schluss[i - 1]) ? null : Math.max(0, schluss[i - 1] - c)));
  const g = wilder(gewinne, n, 1), v = wilder(verluste, n, 1);
  return g.map((gw, i) => {
    if (gw === null || v[i] === null) return null;
    if (v[i] === 0) return gw === 0 ? 50 : 100;
    return 100 - 100 / (1 + gw / v[i]);
  });
}

// MACD (12/26/9): Differenz zweier EMAs, Signallinie, Histogramm
function macd(schluss, schnell = 12, langsam = 26, signal = 9) {
  const a = ema(schluss, schnell), b = ema(schluss, langsam);
  const linie = a.map((x, i) => (x === null || b[i] === null ? null : x - b[i]));
  const sig = ema(linie, signal);
  return { macd: linie, signal: sig, histogramm: linie.map((x, i) => (x === null || sig[i] === null ? null : x - sig[i])) };
}

// Bollinger-Bänder: SMA ± k · Standardabweichung (Grundgesamtheit, wie üblich)
function bollinger(schluss, n = 20, k = 2) {
  const mitte = sma(schluss, n);
  const oben = [], unten = [], prozentB = [];
  for (let i = 0; i < schluss.length; i++) {
    if (mitte[i] === null) { oben.push(null); unten.push(null); prozentB.push(null); continue; }
    const fenster = schluss.slice(i - n + 1, i + 1);
    const sd = Math.sqrt(fenster.reduce((s, x) => s + (x - mitte[i]) ** 2, 0) / n);
    oben.push(mitte[i] + k * sd);
    unten.push(mitte[i] - k * sd);
    prozentB.push(sd === 0 ? 0.5 : (schluss[i] - (mitte[i] - k * sd)) / (2 * k * sd));
  }
  return { mitte, oben, unten, prozentB };
}

// Wahre Spanne je Tag (True Range)
function trueRange(hoch, tief, schluss) {
  return hoch.map((h, i) => {
    if (!istWert(h) || !istWert(tief[i])) return null;
    if (i === 0 || !istWert(schluss[i - 1])) return h - tief[i];
    return Math.max(h - tief[i], Math.abs(h - schluss[i - 1]), Math.abs(tief[i] - schluss[i - 1]));
  });
}

// Average True Range (Schwankungsbreite in Kurseinheiten)
const atr = (hoch, tief, schluss, n = 14) => wilder(trueRange(hoch, tief, schluss), n);

// Stochastik: %K (geglättet) und %D
function stochastik(hoch, tief, schluss, n = 14, glaettung = 3, d = 3) {
  const roh = schluss.map((c, i) => {
    if (i < n - 1 || !istWert(c)) return null;
    const h = Math.max(...hoch.slice(i - n + 1, i + 1).filter(istWert));
    const t = Math.min(...tief.slice(i - n + 1, i + 1).filter(istWert));
    return h === t ? 50 : ((c - t) / (h - t)) * 100;
  });
  const k = sma(roh, glaettung);
  return { k, d: sma(k, d) };
}

// On-Balance-Volume: Volumen wird je nach Tagesrichtung addiert oder abgezogen
function obv(schluss, volumen) {
  let summe = 0;
  return schluss.map((c, i) => {
    if (i === 0 || !istWert(volumen[i])) return i === 0 ? 0 : summe;
    if (c > schluss[i - 1]) summe += volumen[i];
    else if (c < schluss[i - 1]) summe -= volumen[i];
    return summe;
  });
}

// ADX (Trendstärke) mit +DI / −DI nach Wilder
function adx(hoch, tief, schluss, n = 14) {
  const plusDM = [null], minusDM = [null];
  for (let i = 1; i < hoch.length; i++) {
    const hoch_ = hoch[i] - hoch[i - 1], tief_ = tief[i - 1] - tief[i];
    plusDM.push(hoch_ > tief_ && hoch_ > 0 ? hoch_ : 0);
    minusDM.push(tief_ > hoch_ && tief_ > 0 ? tief_ : 0);
  }
  const tr = trueRange(hoch, tief, schluss);
  tr[0] = null;
  const trS = wilder(tr, n, 1), pS = wilder(plusDM, n, 1), mS = wilder(minusDM, n, 1);
  const plusDI = trS.map((t, i) => (t ? (100 * pS[i]) / t : null));
  const minusDI = trS.map((t, i) => (t ? (100 * mS[i]) / t : null));
  const dx = plusDI.map((p, i) => (p === null || minusDI[i] === null || p + minusDI[i] === 0 ? null : (100 * Math.abs(p - minusDI[i])) / (p + minusDI[i])));
  return { adx: wilder(dx, n), plusDI, minusDI };
}

// ---------------------------------------------------------------------
// Rendite und Risiko
// ---------------------------------------------------------------------

const letzterWert = (liste) => { for (let i = liste.length - 1; i >= 0; i--) if (istWert(liste[i])) return liste[i]; return null; };

// Index des letzten Handelstags am oder vor einem Datum
function indexAm(t, datum) {
  let lo = 0, hi = t.length - 1, treffer = -1;
  while (lo <= hi) {
    const mitte = (lo + hi) >> 1;
    if (t[mitte] <= datum) { treffer = mitte; lo = mitte + 1; } else hi = mitte - 1;
  }
  return treffer;
}

// Datum minus Monate (Text JJJJ-MM-TT, ohne Zeitzonen-Probleme)
function datumMinusMonate(iso, monate) {
  let [j, m, tag] = iso.split('-').map(Number);
  m -= monate;
  while (m <= 0) { m += 12; j--; }
  const letzter = new Date(j, m, 0).getDate();
  return `${j}-${String(m).padStart(2, '0')}-${String(Math.min(tag, letzter)).padStart(2, '0')}`;
}

// Kursveränderung in Prozent seit X Monaten (null, wenn die Reihe nicht so weit zurückreicht)
function veraenderungSeit(serie, monate) {
  const n = serie.c.length;
  if (n < 2) return null;
  const ziel = datumMinusMonate(serie.t[n - 1], monate);
  if (serie.t[0] > ziel) return null;
  const i = indexAm(serie.t, ziel);
  return i < 0 ? null : (teile(serie.c[n - 1], serie.c[i]) - 1) * 100;
}

function veraenderungSeitJahresbeginn(serie) {
  const n = serie.c.length;
  if (n < 2) return null;
  const i = indexAm(serie.t, `${Number(serie.t[n - 1].slice(0, 4)) - 1}-12-31`);
  return i < 0 ? null : (teile(serie.c[n - 1], serie.c[i]) - 1) * 100;
}

// Tagesrenditen (einfach), Lücken übersprungen
function tagesrenditen(schluss) {
  const r = [];
  for (let i = 1; i < schluss.length; i++) if (istWert(schluss[i]) && istWert(schluss[i - 1]) && schluss[i - 1] !== 0) r.push(schluss[i] / schluss[i - 1] - 1);
  return r;
}

// Größter Verlust vom Hoch (Maximum Drawdown) mit Datum von Hoch und Tief
function maxDrawdown(serie) {
  let hoch = -Infinity, hochIdx = 0, ergebnis = { wert: 0, von: null, bis: null };
  serie.c.forEach((c, i) => {
    if (!istWert(c)) return;
    if (c > hoch) { hoch = c; hochIdx = i; }
    const dd = c / hoch - 1;
    if (dd < ergebnis.wert) ergebnis = { wert: dd, von: serie.t[hochIdx], bis: serie.t[i] };
  });
  return { ...ergebnis, wert: ergebnis.wert * 100 };
}

// Kennzahlen für Rendite und Risiko.
// tageProJahr: 252 (Börse) bzw. 365 (Krypto, Devisen am Wochenende). risikofrei in % p. a.
function risikoKennzahlen(serie, { tageProJahr = 252, risikofrei = 2 } = {}) {
  const c = serie.c, n = c.length;
  if (n < 3) return null;
  const r = tagesrenditen(c);
  const erste = c.find(istWert), letzte = letzterWert(c);
  const jahre = (Date.parse(serie.t[n - 1]) - Date.parse(serie.t[0])) / (365.25 * 864e5);
  const vola = standardabweichung(r) * Math.sqrt(tageProJahr);
  const mittel = mittelwert(r) * tageProJahr;
  const rf = risikofrei / 100;
  const negativ = r.filter((x) => x < 0);
  const abwaerts = negativ.length > 1 ? Math.sqrt(negativ.reduce((s, x) => s + x * x, 0) / negativ.length) * Math.sqrt(tageProJahr) : null;
  const sortiert = [...r].sort((a, b) => a - b);
  const cagr = jahre > 0 ? (Math.pow(letzte / erste, 1 / jahre) - 1) : null;
  // 52 Wochen
  const i52 = Math.max(0, indexAm(serie.t, datumMinusMonate(serie.t[n - 1], 12)));
  const hoch52 = Math.max(...serie.h.slice(i52).map((h, k) => (istWert(h) ? h : c[i52 + k])).filter(istWert));
  const tief52 = Math.min(...serie.l.slice(i52).map((l, k) => (istWert(l) ? l : c[i52 + k])).filter(istWert));
  return {
    gesamt: (letzte / erste - 1) * 100,
    cagr: cagr === null ? null : cagr * 100,
    jahre,
    vola: vola * 100,
    sharpe: vola ? (mittel - rf) / vola : null,
    sortino: abwaerts ? (mittel - rf) / abwaerts : null,
    maxDrawdown: maxDrawdown(serie),
    var95: sortiert.length >= 20 ? sortiert[Math.floor(sortiert.length * 0.05)] * 100 : null,   // historisch, 1 Tag
    besterTag: sortiert.length ? sortiert[sortiert.length - 1] * 100 : null,
    schlechtesterTag: sortiert.length ? sortiert[0] * 100 : null,
    anteilPositiv: r.length ? (r.filter((x) => x > 0).length / r.length) * 100 : null,
    hoch52, tief52,
    abstandHoch52: (letzte / hoch52 - 1) * 100,
  };
}

// Tagesrenditen zweier Reihen an gemeinsamen Tagen (für Beta und Korrelation)
function gemeinsameRenditen(a, b) {
  const posB = new Map(b.t.map((t, i) => [t, i]));
  const ra = [], rb = [];
  let vorher = null;
  a.t.forEach((t, i) => {
    const j = posB.get(t);
    if (j === undefined || !istWert(a.c[i]) || !istWert(b.c[j])) return;
    if (vorher) { ra.push(a.c[i] / a.c[vorher[0]] - 1); rb.push(b.c[j] / b.c[vorher[1]] - 1); }
    vorher = [i, j];
  });
  return [ra, rb];
}

function korrelation(a, b) {
  const [ra, rb] = gemeinsameRenditen(a, b);
  if (ra.length < 20) return null;
  const ma = mittelwert(ra), mb = mittelwert(rb);
  let cov = 0, va = 0, vb = 0;
  for (let i = 0; i < ra.length; i++) { cov += (ra[i] - ma) * (rb[i] - mb); va += (ra[i] - ma) ** 2; vb += (rb[i] - mb) ** 2; }
  return va && vb ? cov / Math.sqrt(va * vb) : null;
}

// Beta von a gegenüber Vergleichswert b (z. B. einem Index-ETF)
function beta(a, b) {
  const [ra, rb] = gemeinsameRenditen(a, b);
  if (ra.length < 20) return null;
  const ma = mittelwert(ra), mb = mittelwert(rb);
  let cov = 0, vb = 0;
  for (let i = 0; i < ra.length; i++) { cov += (ra[i] - ma) * (rb[i] - mb); vb += (rb[i] - mb) ** 2; }
  return vb ? cov / vb : null;
}

// Klassische Pivot-Punkte aus dem letzten Handelstag
function pivotpunkte(serie) {
  const i = serie.c.length - 1;
  const h = istWert(serie.h[i]) ? serie.h[i] : serie.c[i], l = istWert(serie.l[i]) ? serie.l[i] : serie.c[i], c = serie.c[i];
  const p = (h + l + c) / 3;
  return { p, r1: 2 * p - l, s1: 2 * p - h, r2: p + (h - l), s2: p - (h - l) };
}

// Unterstützungen und Widerstände: markante Hochs/Tiefs (lokale Extrempunkte) nahe am Kurs
function unterstuetzungWiderstand(serie, fenster = 10, anzahl = 3) {
  const c = serie.c, n = c.length, kurs = letzterWert(c);
  const hochs = [], tiefs = [];
  const H = serie.h.map((h, i) => (istWert(h) ? h : c[i])), L = serie.l.map((l, i) => (istWert(l) ? l : c[i]));
  for (let i = fenster; i < n - fenster; i++) {
    const bereichH = H.slice(i - fenster, i + fenster + 1), bereichL = L.slice(i - fenster, i + fenster + 1);
    if (H[i] === Math.max(...bereichH)) hochs.push(H[i]);
    if (L[i] === Math.min(...bereichL)) tiefs.push(L[i]);
  }
  // Nahe beieinanderliegende Niveaus (±1,5 %) zusammenfassen
  const buendeln = (liste) => {
    const gruppen = [];
    for (const w of liste.sort((a, b) => a - b)) {
      const g = gruppen.find((x) => Math.abs(x.wert / w - 1) < 0.015);
      if (g) { g.wert = (g.wert * g.anzahl + w) / (g.anzahl + 1); g.anzahl++; } else gruppen.push({ wert: w, anzahl: 1 });
    }
    return gruppen;
  };
  const alle = buendeln([...hochs, ...tiefs]);
  return {
    widerstaende: alle.filter((g) => g.wert > kurs).sort((a, b) => a.wert - b.wert).slice(0, anzahl),
    unterstuetzungen: alle.filter((g) => g.wert < kurs).sort((a, b) => b.wert - a.wert).slice(0, anzahl),
  };
}

// ---------------------------------------------------------------------
// Signale: verständliche Zusammenfassung der technischen Lage
// ---------------------------------------------------------------------

// Liefert eine Liste von Signalen { name, wert, richtung: 'positiv'|'negativ'|'neutral', text }
function technischeSignale(serie) {
  const c = serie.c, n = c.length;
  const signale = [];
  if (n < 30) return signale;
  const kurs = c[n - 1];
  const fmt = (x, s = 1) => x.toLocaleString('de-DE', { minimumFractionDigits: s, maximumFractionDigits: s });

  const s50 = sma(c, 50), s200 = sma(c, 200);
  if (s200[n - 1] !== null) {
    const abstand = (kurs / s200[n - 1] - 1) * 100;
    signale.push({ name: 'Langfristiger Trend (200-Tage-Linie)', wert: `${abstand >= 0 ? '+' : ''}${fmt(abstand)} %`,
      richtung: abstand > 0 ? 'positiv' : 'negativ',
      text: abstand > 0 ? 'Der Kurs liegt über dem Durchschnitt der letzten 200 Tage – langfristiger Aufwärtstrend.'
        : 'Der Kurs liegt unter dem Durchschnitt der letzten 200 Tage – langfristiger Abwärtstrend.' });
  }
  if (s50[n - 1] !== null && s200[n - 1] !== null) {
    // Letzte Kreuzung der 50- und 200-Tage-Linie suchen
    let kreuz = null;
    for (let i = n - 1; i > 0 && kreuz === null; i--) {
      if (s50[i - 1] === null || s200[i - 1] === null) break;
      const jetzt = s50[i] > s200[i], vorher = s50[i - 1] > s200[i - 1];
      if (jetzt !== vorher) kreuz = { golden: jetzt, datum: serie.t[i], tage: n - 1 - i };
    }
    const oben = s50[n - 1] > s200[n - 1];
    signale.push({ name: '50- gegen 200-Tage-Linie', wert: oben ? '50 > 200' : '50 < 200', richtung: oben ? 'positiv' : 'negativ',
      text: (oben ? 'Mittelfristiger Trend über dem langfristigen.' : 'Mittelfristiger Trend unter dem langfristigen.')
        + (kreuz && kreuz.tage <= 60 ? ` Vor ${kreuz.tage} Handelstagen gab es ein ${kreuz.golden ? '„Golden Cross“ (Kaufsignal-Klassiker)' : '„Death Cross“ (Verkaufssignal-Klassiker)'}.` : '') });
  }

  const r = rsi(c)[n - 1];
  if (r !== null) {
    signale.push({ name: 'RSI (14 Tage)', wert: fmt(r, 0), richtung: r > 70 ? 'negativ' : r < 30 ? 'positiv' : 'neutral',
      text: r > 70 ? 'Über 70: „überkauft“ – nach starkem Anstieg ist ein Rücksetzer wahrscheinlicher.'
        : r < 30 ? 'Unter 30: „überverkauft“ – nach starkem Rückgang ist eine Gegenbewegung wahrscheinlicher.'
          : 'Zwischen 30 und 70: weder überkauft noch überverkauft.' });
  }

  const m = macd(c);
  if (m.histogramm[n - 1] !== null) {
    const h = m.histogramm[n - 1], hVor = m.histogramm[n - 2];
    const kreuzung = hVor !== null && Math.sign(h) !== Math.sign(hVor);
    signale.push({ name: 'MACD (12/26/9)', wert: h > 0 ? 'über Signallinie' : 'unter Signallinie', richtung: h > 0 ? 'positiv' : 'negativ',
      text: (h > 0 ? 'Das kurzfristige Momentum ist stärker als das längerfristige (positiv).' : 'Das kurzfristige Momentum ist schwächer als das längerfristige (negativ).')
        + (kreuzung ? ' Die Linien haben sich gerade gekreuzt.' : '') });
  }

  const b = bollinger(c);
  if (b.prozentB[n - 1] !== null) {
    const pb = b.prozentB[n - 1];
    signale.push({ name: 'Bollinger-Bänder (20, 2)', wert: `%B ${fmt(pb, 2)}`, richtung: pb > 1 ? 'negativ' : pb < 0 ? 'positiv' : 'neutral',
      text: pb > 1 ? 'Kurs über dem oberen Band – ungewöhnlich hoch im Vergleich zu den letzten 20 Tagen.'
        : pb < 0 ? 'Kurs unter dem unteren Band – ungewöhnlich niedrig im Vergleich zu den letzten 20 Tagen.'
          : 'Kurs innerhalb der Bänder – normale Schwankung.' });
  }

  const st = stochastik(serie.h.map((h, i) => (istWert(h) ? h : c[i])), serie.l.map((l, i) => (istWert(l) ? l : c[i])), c);
  if (st.k[n - 1] !== null) {
    const k = st.k[n - 1];
    signale.push({ name: 'Stochastik (14, 3)', wert: fmt(k, 0), richtung: k > 80 ? 'negativ' : k < 20 ? 'positiv' : 'neutral',
      text: k > 80 ? 'Über 80: Kurs nahe am oberen Ende der 14-Tage-Spanne (überkauft).'
        : k < 20 ? 'Unter 20: Kurs nahe am unteren Ende der 14-Tage-Spanne (überverkauft).' : 'Im mittleren Bereich der 14-Tage-Spanne.' });
  }

  const a = adx(serie.h.map((h, i) => (istWert(h) ? h : c[i])), serie.l.map((l, i) => (istWert(l) ? l : c[i])), c);
  if (a.adx[n - 1] !== null) {
    const staerke = a.adx[n - 1], auf = a.plusDI[n - 1] > a.minusDI[n - 1];
    signale.push({ name: 'ADX (Trendstärke)', wert: fmt(staerke, 0), richtung: staerke < 20 ? 'neutral' : auf ? 'positiv' : 'negativ',
      text: staerke < 20 ? 'Unter 20: kein ausgeprägter Trend – Seitwärtsphase.'
        : `${staerke > 40 ? 'Sehr starker' : 'Ausgeprägter'} ${auf ? 'Aufwärts' : 'Abwärts'}trend (+DI ${auf ? '>' : '<'} −DI).` });
  }

  const mom = veraenderungSeit(serie, 12);
  if (mom !== null) {
    signale.push({ name: 'Momentum 12 Monate', wert: `${mom >= 0 ? '+' : ''}${fmt(mom)} %`, richtung: mom > 0 ? 'positiv' : 'negativ',
      text: 'Kursentwicklung der letzten 12 Monate. Studien zeigen: Gewinner der Vergangenheit laufen oft noch eine Weile weiter (Momentum-Effekt).' });
  }
  return signale;
}

function signalZusammenfassung(signale) {
  const zaehle = (r) => signale.filter((s) => s.richtung === r).length;
  const pos = zaehle('positiv'), neg = zaehle('negativ'), neu = zaehle('neutral');
  let urteil = 'gemischt';
  if (pos >= neg + 3) urteil = 'überwiegend positiv';
  else if (pos > neg) urteil = 'eher positiv';
  else if (neg >= pos + 3) urteil = 'überwiegend negativ';
  else if (neg > pos) urteil = 'eher negativ';
  return { positiv: pos, negativ: neg, neutral: neu, urteil };
}

// ---------------------------------------------------------------------
// Fundamentalanalyse
// ---------------------------------------------------------------------

// Wachstumsrate pro Jahr (CAGR) zwischen zwei positiven Werten
function cagr(start, ende, jahre) {
  if (!istWert(start) || !istWert(ende) || start <= 0 || ende <= 0 || jahre <= 0) return null;
  return (Math.pow(ende / start, 1 / jahre) - 1) * 100;
}

const freierCashflow = (j) => (istWert(j.opCashflow) ? j.opCashflow - (istWert(j.capex) ? Math.abs(j.capex) : 0) : null);
const nettoschulden = (j) => (istWert(j.finanzschulden) ? j.finanzschulden - (j.liquideMittel || 0) : null);

// Bewertung einer Kennzahl nach Faustregel: grenzen = [gut, mittel], hoeherBesser
function einstufen(wert, gut, mittel, hoeherBesser = true) {
  if (!istWert(wert)) return null;
  if (hoeherBesser) return wert >= gut ? 'gut' : wert >= mittel ? 'mittel' : 'schwach';
  return wert <= gut ? 'gut' : wert <= mittel ? 'mittel' : 'schwach';
}

// Alle Kennzahlen aus den Geschäftsjahren und dem aktuellen Kurs.
// markt: { kurs, aktien (Mio., optional – sonst aus dem letzten Jahr) }
function fundamentalKennzahlen(jahre, markt = {}) {
  if (!jahre.length) return null;
  const j = jahre[jahre.length - 1], v = jahre.length > 1 ? jahre[jahre.length - 2] : null;
  const aktien = istWert(markt.aktien) ? markt.aktien : j.aktien;
  const kurs = markt.kurs;
  const marktkap = istWert(kurs) && istWert(aktien) ? kurs * aktien : (istWert(markt.marktkap) ? markt.marktkap : null);
  const fcf = freierCashflow(j);
  const netto = nettoschulden(j);
  const ev = istWert(marktkap) ? marktkap + (netto || 0) : null;
  const eps = teile(j.nettogewinn, aktien);
  const bvps = teile(j.eigenkapital, aktien);
  const steuerquote = teile(j.steuern, j.vorsteuer);
  const nopat = istWert(j.ebit) ? j.ebit * (1 - Math.min(0.5, Math.max(0, steuerquote ?? 0.25))) : null;
  const investiert = istWert(j.eigenkapital) ? j.eigenkapital + (j.finanzschulden || 0) - (j.liquideMittel || 0) : null;
  const ebitda = istWert(j.ebitda) ? j.ebitda : (istWert(j.ebit) && istWert(j.abschreibungen) ? j.ebit + j.abschreibungen : null);
  const n = jahre.length;
  const wachstum = (feld, jahreZurueck) => (n > jahreZurueck ? cagr(jahre[n - 1 - jahreZurueck][feld], j[feld], jahreZurueck) : null);
  const prozent = (x) => (x === null ? null : x * 100);

  const k = (name, wert, einheit, stufe, text) => ({ name, wert, einheit, stufe, text });
  return {
    basis: { datum: j.datum, waehrung: j.waehrung, kurs, aktien, marktkap, ev, eps, bvps, fcf, netto, ebitda },
    gruppen: [
      { titel: 'Bewertung', hinweis: 'Wie teuer ist die Aktie im Verhältnis zu Gewinn, Vermögen und Cashflow? Niedriger = günstiger.', kennzahlen: [
        k('KGV (Kurs-Gewinn-Verhältnis)', eps > 0 ? kurs / eps : null, 'x', eps > 0 ? einstufen(kurs / eps, 15, 25, false) : (eps !== null ? 'schwach' : null),
          eps !== null && eps <= 0 ? 'Kein Gewinn im letzten Jahr – KGV nicht sinnvoll.' : 'Wie viele Jahresgewinne kostet die Aktie? Unter 15 gilt als günstig, über 25 als teuer (stark branchenabhängig).'),
        k('KBV (Kurs-Buchwert-Verhältnis)', bvps > 0 ? kurs / bvps : null, 'x', bvps > 0 ? einstufen(kurs / bvps, 1.5, 4, false) : null,
          'Kurs im Verhältnis zum Eigenkapital je Aktie. Unter 1 heißt: Die Börse bewertet das Unternehmen unter seinem Buchwert.'),
        k('KUV (Kurs-Umsatz-Verhältnis)', teile(marktkap, j.umsatz), 'x', einstufen(teile(marktkap, j.umsatz), 1.5, 4, false),
          'Börsenwert im Verhältnis zum Umsatz – nützlich, wenn (noch) kein Gewinn vorhanden ist.'),
        k('EV/EBITDA', ebitda > 0 ? teile(ev, ebitda) : null, 'x', ebitda > 0 ? einstufen(teile(ev, ebitda), 10, 15, false) : null,
          'Unternehmenswert (inkl. Schulden) im Verhältnis zum operativen Ergebnis vor Abschreibungen. Gut vergleichbar zwischen Firmen mit unterschiedlicher Verschuldung.'),
        k('Free-Cashflow-Rendite', prozent(teile(fcf, marktkap)), '%', einstufen(prozent(teile(fcf, marktkap)), 5, 2),
          'Freier Cashflow (Geld, das nach Investitionen übrig bleibt) im Verhältnis zum Börsenwert. Über 5 % gilt als attraktiv.'),
        k('Dividendenrendite', prozent(teile(j.dividenden, marktkap)), '%', null,
          'Gezahlte Dividenden im Verhältnis zum Börsenwert. Hoch ist nicht automatisch gut – sie muss auch verdient werden (siehe Ausschüttungsquote).'),
      ] },
      { titel: 'Profitabilität', hinweis: 'Wie viel Gewinn bleibt vom Umsatz bzw. vom eingesetzten Kapital?', kennzahlen: [
        k('Bruttomarge', prozent(teile(j.bruttogewinn, j.umsatz)), '%', einstufen(prozent(teile(j.bruttogewinn, j.umsatz)), 40, 20),
          'Umsatz minus direkte Herstellkosten. Hohe Bruttomargen deuten auf Preissetzungsmacht hin.'),
        k('EBIT-Marge', prozent(teile(j.ebit, j.umsatz)), '%', einstufen(prozent(teile(j.ebit, j.umsatz)), 15, 5),
          'Operatives Ergebnis (vor Zinsen und Steuern) je Euro Umsatz.'),
        k('Nettomarge', prozent(teile(j.nettogewinn, j.umsatz)), '%', einstufen(prozent(teile(j.nettogewinn, j.umsatz)), 10, 3),
          'Was nach allen Kosten, Zinsen und Steuern vom Umsatz übrig bleibt.'),
        k('Eigenkapitalrendite (ROE)', j.eigenkapital > 0 ? prozent(teile(j.nettogewinn, j.eigenkapital)) : null, '%', j.eigenkapital > 0 ? einstufen(prozent(teile(j.nettogewinn, j.eigenkapital)), 15, 8) : null,
          'Gewinn im Verhältnis zum Eigenkapital. Über 15 % gilt als stark – aber Vorsicht: hohe Schulden treiben den ROE künstlich nach oben.'),
        k('Gesamtkapitalrendite (ROA)', prozent(teile(j.nettogewinn, j.bilanzsumme)), '%', einstufen(prozent(teile(j.nettogewinn, j.bilanzsumme)), 7, 3),
          'Gewinn im Verhältnis zur Bilanzsumme – wie effizient das gesamte Vermögen eingesetzt wird.'),
        k('Kapitalrendite (ROIC)', investiert > 0 ? prozent(teile(nopat, investiert)) : null, '%', investiert > 0 ? einstufen(prozent(teile(nopat, investiert)), 12, 6) : null,
          'Operativer Gewinn nach Steuern im Verhältnis zum investierten Kapital (Eigenkapital + Nettoschulden). Liegt sie dauerhaft über den Kapitalkosten (~8 %), schafft das Unternehmen Wert.'),
      ] },
      { titel: 'Finanzielle Stabilität', hinweis: 'Kann das Unternehmen schwierige Zeiten überstehen?', kennzahlen: [
        k('Eigenkapitalquote', prozent(teile(j.eigenkapital, j.bilanzsumme)), '%', einstufen(prozent(teile(j.eigenkapital, j.bilanzsumme)), 40, 20),
          'Anteil des Eigenkapitals an der Bilanzsumme. Je höher, desto unabhängiger von Banken.'),
        k('Verschuldungsgrad (Finanzschulden/EK)', j.eigenkapital > 0 ? teile(j.finanzschulden, j.eigenkapital) : null, 'x', j.eigenkapital > 0 ? einstufen(teile(j.finanzschulden, j.eigenkapital), 0.5, 1.5, false) : null,
          'Finanzschulden im Verhältnis zum Eigenkapital. Unter 0,5 gilt als solide.'),
        k('Nettoschulden / EBITDA', ebitda > 0 ? teile(netto, ebitda) : null, 'x', ebitda > 0 ? einstufen(teile(netto, ebitda), 1.5, 3, false) : null,
          'In wie vielen Jahren könnte das Unternehmen seine Schulden aus dem operativen Ergebnis zurückzahlen? Negativ = mehr Cash als Schulden.'),
        k('Liquidität 3. Grades (Current Ratio)', teile(j.umlaufvermoegen, j.kurzfrVerb), 'x', einstufen(teile(j.umlaufvermoegen, j.kurzfrVerb), 1.5, 1),
          'Kurzfristiges Vermögen im Verhältnis zu kurzfristigen Schulden. Unter 1 kann es bei Zahlungen eng werden.'),
        k('Zinsdeckungsgrad', j.zinsaufwand > 0 ? teile(j.ebit, j.zinsaufwand) : null, 'x', j.zinsaufwand > 0 ? einstufen(teile(j.ebit, j.zinsaufwand), 8, 3) : null,
          'Wie oft deckt das operative Ergebnis die Zinsen? Unter 3 wird es riskant.'),
      ] },
      { titel: 'Wachstum', hinweis: 'Durchschnittliches Wachstum pro Jahr (CAGR).', kennzahlen: [
        k('Umsatzwachstum 3 Jahre', wachstum('umsatz', 3), '% p. a.', einstufen(wachstum('umsatz', 3), 8, 0), 'Durchschnittliches jährliches Umsatzwachstum der letzten 3 Jahre.'),
        k('Umsatzwachstum 5 Jahre', wachstum('umsatz', 5), '% p. a.', einstufen(wachstum('umsatz', 5), 8, 0), 'Durchschnittliches jährliches Umsatzwachstum der letzten 5 Jahre.'),
        k('Gewinnwachstum 3 Jahre', wachstum('nettogewinn', 3), '% p. a.', einstufen(wachstum('nettogewinn', 3), 8, 0), 'Nur berechenbar, wenn Anfangs- und Endgewinn positiv sind.'),
        k('Umsatz ggü. Vorjahr', v ? prozent(teile(j.umsatz, v.umsatz) - 1) : null, '%', v ? einstufen(prozent(teile(j.umsatz, v.umsatz) - 1), 8, 0) : null, 'Veränderung im letzten Geschäftsjahr.'),
      ] },
      { titel: 'Dividende und Cashflow', hinweis: 'Wird die Ausschüttung auch verdient?', kennzahlen: [
        k('Ausschüttungsquote (vom Gewinn)', j.nettogewinn > 0 && istWert(j.dividenden) ? prozent(teile(j.dividenden, j.nettogewinn)) : null, '%', j.nettogewinn > 0 && istWert(j.dividenden) ? einstufen(prozent(teile(j.dividenden, j.nettogewinn)), 60, 90, false) : null,
          'Anteil des Gewinns, der als Dividende ausgezahlt wird. Über 90 % ist auf Dauer kaum durchzuhalten.'),
        k('Dividende gedeckt durch freien Cashflow', fcf > 0 && j.dividenden > 0 ? teile(fcf, j.dividenden) : null, 'x', fcf > 0 && j.dividenden > 0 ? einstufen(teile(fcf, j.dividenden), 1.5, 1) : null,
          'Wie oft der freie Cashflow die Dividende abdeckt. Unter 1 wird die Dividende aus der Substanz bezahlt.'),
        k('Cash-Conversion (op. Cashflow / Gewinn)', j.nettogewinn > 0 ? teile(j.opCashflow, j.nettogewinn) : null, 'x', j.nettogewinn > 0 ? einstufen(teile(j.opCashflow, j.nettogewinn), 1, 0.8) : null,
          'Wird der Buchgewinn auch zu echtem Geld? Werte um oder über 1 sprechen für eine hohe Gewinnqualität.'),
      ] },
    ],
  };
}

// Piotroski F-Score (0–9): neun Ja/Nein-Prüfungen zu Gewinn, Finanzierung und Effizienz
function piotroski(jahre) {
  if (jahre.length < 2) return null;
  const j = jahre[jahre.length - 1], v = jahre[jahre.length - 2];
  const roa = (x) => teile(x.nettogewinn, x.bilanzsumme);
  const schuldenQuote = (x) => teile(x.finanzschulden ?? 0, x.bilanzsumme);
  const liquiditaet = (x) => teile(x.umlaufvermoegen, x.kurzfrVerb);
  const brutto = (x) => teile(x.bruttogewinn, x.umsatz);
  const umschlag = (x) => teile(x.umsatz, x.bilanzsumme);
  const pruefe = (name, a, b, vergleich, text) => ({ name, erfuellt: istWert(a) && (b === undefined || istWert(b)) ? vergleich(a, b) : null, text });
  const kriterien = [
    pruefe('Gewinn positiv', j.nettogewinn, undefined, (a) => a > 0, 'Das Unternehmen hat im letzten Jahr Gewinn gemacht.'),
    pruefe('Operativer Cashflow positiv', j.opCashflow, undefined, (a) => a > 0, 'Aus dem Geschäft fließt Geld zu.'),
    pruefe('Gesamtkapitalrendite gestiegen', roa(j), roa(v), (a, b) => a > b, 'Das Vermögen wird effizienter eingesetzt als im Vorjahr.'),
    pruefe('Cashflow höher als Gewinn', j.opCashflow, j.nettogewinn, (a, b) => a > b, 'Hinweis auf hohe Gewinnqualität (wenig Buchungstricks).'),
    pruefe('Verschuldung gesunken', schuldenQuote(j), schuldenQuote(v), (a, b) => a <= b, 'Anteil der Finanzschulden an der Bilanzsumme ist nicht gestiegen.'),
    pruefe('Liquidität gestiegen', liquiditaet(j), liquiditaet(v), (a, b) => a > b, 'Kurzfristige Zahlungsfähigkeit hat sich verbessert.'),
    pruefe('Keine neuen Aktien ausgegeben', j.aktien, v.aktien, (a, b) => a <= b * 1.005, 'Die Aktionäre wurden nicht verwässert.'),
    pruefe('Bruttomarge gestiegen', brutto(j), brutto(v), (a, b) => a > b, 'Das Unternehmen verdient pro Umsatz-Euro mehr.'),
    pruefe('Kapitalumschlag gestiegen', umschlag(j), umschlag(v), (a, b) => a > b, 'Mit dem gleichen Vermögen wird mehr Umsatz erzielt.'),
  ];
  const bewertet = kriterien.filter((k) => k.erfuellt !== null);
  const punkte = bewertet.filter((k) => k.erfuellt).length;
  return { punkte, moeglich: bewertet.length, kriterien,
    stufe: bewertet.length < 7 ? null : punkte >= 7 ? 'gut' : punkte >= 4 ? 'mittel' : 'schwach' };
}

// Altman Z-Score (Insolvenzrisiko, ursprünglich für Industrieunternehmen)
function altmanZ(jahr, marktkap) {
  const j = jahr;
  const a = teile(j.umlaufvermoegen - j.kurzfrVerb, j.bilanzsumme);
  const b = teile(j.gewinnruecklagen, j.bilanzsumme);
  const c = teile(j.ebit, j.bilanzsumme);
  const d = teile(marktkap, j.verbindlichkeiten);
  const e = teile(j.umsatz, j.bilanzsumme);
  if ([a, b, c, d, e].some((x) => x === null)) return null;
  const z = 1.2 * a + 1.4 * b + 3.3 * c + 0.6 * d + 1.0 * e;
  return { z, stufe: z > 2.99 ? 'gut' : z >= 1.81 ? 'mittel' : 'schwach',
    text: z > 2.99 ? 'Sichere Zone: geringes Insolvenzrisiko.' : z >= 1.81 ? 'Graue Zone: keine eindeutige Aussage.' : 'Gefährdete Zone: erhöhtes Insolvenzrisiko.' };
}

// Discounted-Cashflow-Modell (DCF): heutiger Wert aller künftigen freien Cashflows.
// p: { fcf (Mio.), wachstum (% p. a. in Phase 1), jahre (Phase 1), ewig (% p. a. danach), diskont (% p. a.),
//      nettoschulden (Mio.), aktien (Mio.) }
function dcf(p) {
  const g = p.wachstum / 100, ge = p.ewig / 100, r = p.diskont / 100;
  if (!(r > ge) || !istWert(p.fcf) || !(p.aktien > 0)) return null;
  const zahlungen = [];
  let fcf = p.fcf, barwertSumme = 0;
  for (let t = 1; t <= p.jahre; t++) {
    fcf *= 1 + g;
    const barwert = fcf / Math.pow(1 + r, t);
    barwertSumme += barwert;
    zahlungen.push({ jahr: t, fcf, barwert });
  }
  const endwert = (fcf * (1 + ge)) / (r - ge);                 // Gordon-Wachstumsformel
  const endwertBar = endwert / Math.pow(1 + r, p.jahre);
  const unternehmenswert = barwertSumme + endwertBar;
  const eigenkapitalwert = unternehmenswert - (p.nettoschulden || 0);
  return { zahlungen, barwertSumme, endwert, endwertBar, unternehmenswert, eigenkapitalwert,
    wertJeAktie: eigenkapitalwert / p.aktien, anteilEndwert: (endwertBar / unternehmenswert) * 100 };
}

// Umgekehrter DCF: Welches Wachstum (Phase 1) steckt im aktuellen Kurs? (Halbierungsverfahren)
function umgekehrterDcf(p, kurs) {
  const wert = (g) => { const e = dcf({ ...p, wachstum: g }); return e ? e.wertJeAktie : null; };
  let lo = -50, hi = 100;
  const wLo = wert(lo), wHi = wert(hi);
  if (wLo === null || wHi === null || kurs < wLo || kurs > wHi) return null;
  for (let i = 0; i < 100; i++) {
    const m = (lo + hi) / 2;
    if (wert(m) < kurs) lo = m; else hi = m;
  }
  return (lo + hi) / 2;
}

// Graham-Zahl: Obergrenze für einen „fairen“ Preis nach Benjamin Graham (KGV 15 × KBV 1,5)
function grahamZahl(eps, bvps) {
  return eps > 0 && bvps > 0 ? Math.sqrt(22.5 * eps * bvps) : null;
}
