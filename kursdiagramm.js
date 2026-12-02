// =====================================================================
// Kursdiagramm (SVG) für die technische Analyse
//
// Aufbau: ein Hauptfeld (Kerzen oder Linie + Durchschnittslinien, Bollinger-Band,
// Unterstützungen/Widerstände) und beliebig viele Indikatorfelder darunter
// (Volumen, RSI, MACD, Stochastik …). Alle Felder teilen sich die Zeitachse.
//
// Bedienung: Fadenkreuz über alle Felder; die Legenden zeigen die Werte des Tages
// unter dem Mauszeiger (sonst des letzten Tages). Pfeiltasten gehen Tag für Tag.
//
// Farben: steigende Kerzen --pos (blau), fallende --neg (rot) – farbenblind-sicher;
// Linien nur --serie-1/2/3 und --serie-neutral. Texte immer in Textfarben.
// =====================================================================

'use strict';

const MONATE_KURZ = ['Jan', 'Feb', 'Mär', 'Apr', 'Mai', 'Jun', 'Jul', 'Aug', 'Sep', 'Okt', 'Nov', 'Dez'];

// Zahl mit passend vielen Nachkommastellen (Kurse von 0,0001 bis 100.000)
function kursText(x, stellen) {
  if (x === null || x === undefined || !Number.isFinite(x)) return '–';
  if (stellen === undefined) {
    const a = Math.abs(x);
    stellen = a >= 1000 ? 2 : a >= 1 ? 2 : a >= 0.01 ? 4 : 6;
  }
  return x.toLocaleString('de-DE', { minimumFractionDigits: stellen, maximumFractionDigits: stellen });
}

// Große Zahlen kurz: 1,2 Mio. / 3,4 Mrd.
function kurzeZahl(x) {
  if (x === null || x === undefined || !Number.isFinite(x)) return '–';
  const a = Math.abs(x);
  if (a >= 1e9) return `${(x / 1e9).toLocaleString('de-DE', { maximumFractionDigits: 1 })} Mrd.`;
  if (a >= 1e6) return `${(x / 1e6).toLocaleString('de-DE', { maximumFractionDigits: 1 })} Mio.`;
  if (a >= 1e4) return `${(x / 1e3).toLocaleString('de-DE', { maximumFractionDigits: 0 })} Tsd.`;
  return x.toLocaleString('de-DE', { maximumFractionDigits: 2 });
}

// Achse ohne Zwang zur Null (für Kurse)
function kursSkala(min, max, ziel = 5) {
  if (!Number.isFinite(min) || !Number.isFinite(max)) { min = 0; max = 1; }
  if (min === max) { const d = Math.abs(min) * 0.05 || 1; min -= d; max += d; }
  const puffer = (max - min) * 0.04;
  return schoeneSkala(min - puffer, max + puffer, ziel);   // diagramme.js
}

// Linienzug, der bei fehlenden Werten (null) unterbrochen wird
function linienPfad(werte, x, y, von, bis) {
  let d = '', offen = false;
  for (let i = von; i < bis; i++) {
    const w = werte[i];
    if (w === null || w === undefined || !Number.isFinite(w)) { offen = false; continue; }
    d += `${offen ? 'L' : 'M'}${x(i).toFixed(1)},${y(w).toFixed(1)}`;
    offen = true;
  }
  return d;
}

// optionen:
//   serie, art: 'kerzen'|'linie', waehrung,
//   overlays: [{ name, werte, farbe, gestrichelt }],
//   band: { name, oben, unten } | null,
//   niveaus: [{ wert, text }],
//   panels: [{ titel, art: 'volumen'|'linien', serien: [{ name, werte, farbe, gestrichelt }],
//              histogramm: { name, werte } | null, bereich: [min, max] | null, linien: [Werte], format }]
function zeichneKursdiagramm(behaelter, optionen) {
  const { serie, waehrung = '', overlays = [], band = null, niveaus = [], panels = [] } = optionen;
  const n = serie.t.length;
  const hatOhlc = serie.o.some((x) => x !== null) && serie.h.some((x) => x !== null);
  const art = optionen.art === 'kerzen' && hatOhlc ? 'kerzen' : 'linie';

  const breite = Math.max(320, Math.round(behaelter.clientWidth || 900));
  const schmal = breite < 560;
  const rand = { links: 8, rechts: schmal ? 56 : 70, oben: 26 };
  const innenB = breite - rand.links - rand.rechts;
  const hauptH = schmal ? 250 : 340;
  const abstand = 26;   // Platz für die Legende jedes Feldes
  const felder = [{ typ: 'haupt', y0: rand.oben, h: hauptH }];
  let y0 = rand.oben + hauptH;
  for (const p of panels) {
    const h = p.art === 'volumen' ? (schmal ? 54 : 70) : (schmal ? 76 : 96);
    y0 += abstand;
    felder.push({ typ: 'panel', panel: p, y0, h });
    y0 += h;
  }
  const xAchseY = y0 + 6;
  const hoehe = y0 + 26;
  const bandB = innenB / Math.max(n, 1);
  const x = (i) => rand.links + bandB * i + bandB / 2;

  const svg = document.createElementNS(NS_SVG, 'svg');
  svg.setAttribute('viewBox', `0 0 ${breite} ${hoehe}`);
  svg.setAttribute('width', '100%');
  svg.setAttribute('role', 'img');
  svg.setAttribute('tabindex', '0');
  svg.setAttribute('class', 'kursdiagramm');
  const erste = serie.c[0], letzte = serie.c[n - 1];
  svg.setAttribute('aria-label', n ? `Kursverlauf vom ${datumKurz(serie.t[0])} bis ${datumKurz(serie.t[n - 1])}: von ${kursText(erste)} auf ${kursText(letzte)} ${waehrung}. Mit den Pfeiltasten durch die Tage gehen.` : 'Keine Kursdaten');

  if (!n) {
    svgElement(svg, 'text', { x: breite / 2, y: hoehe / 2, 'text-anchor': 'middle', class: 'achsentext' }, 'Noch keine Kursdaten');
    behaelter.replaceChildren(svg);
    return;
  }

  // ----- Hauptfeld -----
  const haupt = felder[0];
  const alleWerte = [];
  for (let i = 0; i < n; i++) {
    alleWerte.push(serie.c[i]);
    if (art === 'kerzen') { if (serie.h[i] !== null) alleWerte.push(serie.h[i]); if (serie.l[i] !== null) alleWerte.push(serie.l[i]); }
  }
  for (const o of overlays) for (const w of o.werte) if (w !== null && Number.isFinite(w)) alleWerte.push(w);
  if (band) for (let i = 0; i < n; i++) { if (band.oben[i] !== null) alleWerte.push(band.oben[i]); if (band.unten[i] !== null) alleWerte.push(band.unten[i]); }
  const skala = kursSkala(Math.min(...alleWerte), Math.max(...alleWerte));
  const yHaupt = (v) => haupt.y0 + ((skala.oben - v) / (skala.oben - skala.unten)) * haupt.h;
  haupt.y = yHaupt; haupt.skala = skala;

  // Gitter + Achse rechts
  for (const v of skala.ticks) {
    if (v < skala.unten || v > skala.oben) continue;
    svgElement(svg, 'line', { x1: rand.links, x2: rand.links + innenB, y1: yHaupt(v), y2: yHaupt(v), class: 'gitter' });
    svgElement(svg, 'text', { x: breite - rand.rechts + 8, y: yHaupt(v) + 4, class: 'achsentext' }, kursText(v, Math.abs(skala.ticks[1] - skala.ticks[0]) < 1 ? undefined : (Math.abs(v) >= 1000 ? 0 : 2)));
  }

  // Bollinger-Band (Fläche + dünne Ränder)
  if (band) {
    let oben = '', unten = '', offen = false, start = 0;
    const flaechen = [];
    for (let i = 0; i <= n; i++) {
      const ok = i < n && band.oben[i] !== null && band.unten[i] !== null;
      if (ok && !offen) { offen = true; start = i; }
      if (!ok && offen) {
        offen = false;
        let d = `M${x(start)},${yHaupt(band.oben[start])}`;
        for (let k = start + 1; k < i; k++) d += `L${x(k)},${yHaupt(band.oben[k])}`;
        for (let k = i - 1; k >= start; k--) d += `L${x(k)},${yHaupt(band.unten[k])}`;
        flaechen.push(d + 'Z');
      }
    }
    for (const d of flaechen) svgElement(svg, 'path', { d, class: 'kd-band' });
    oben = linienPfad(band.oben, x, yHaupt, 0, n); unten = linienPfad(band.unten, x, yHaupt, 0, n);
    svgElement(svg, 'path', { d: oben, class: 'kd-bandrand' });
    svgElement(svg, 'path', { d: unten, class: 'kd-bandrand' });
  }

  // Unterstützungen / Widerstände
  for (const nv of niveaus) {
    if (nv.wert < skala.unten || nv.wert > skala.oben) continue;
    svgElement(svg, 'line', { x1: rand.links, x2: rand.links + innenB, y1: yHaupt(nv.wert), y2: yHaupt(nv.wert), class: 'kd-niveau' });
    svgElement(svg, 'text', { x: rand.links + 4, y: yHaupt(nv.wert) - 4, class: 'kd-niveautext' }, `${nv.text} ${kursText(nv.wert)}`);
  }

  // Kurs
  if (art === 'kerzen') {
    const koerperB = Math.max(1, Math.min(11, bandB * 0.66));
    const docht = { auf: '', ab: '' }, koerper = { auf: '', ab: '' };
    for (let i = 0; i < n; i++) {
      const o = serie.o[i] ?? serie.c[i], c = serie.c[i], h = serie.h[i] ?? Math.max(o, c), l = serie.l[i] ?? Math.min(o, c);
      const r = c >= o ? 'auf' : 'ab';
      const xm = x(i).toFixed(1);
      docht[r] += `M${xm},${yHaupt(h).toFixed(1)}V${yHaupt(l).toFixed(1)}`;
      const yo = yHaupt(Math.max(o, c)), yu = yHaupt(Math.min(o, c));
      koerper[r] += `M${(x(i) - koerperB / 2).toFixed(1)},${yo.toFixed(1)}h${koerperB.toFixed(1)}v${Math.max(1, yu - yo).toFixed(1)}h${(-koerperB).toFixed(1)}Z`;
    }
    svgElement(svg, 'path', { d: docht.auf, class: 'kd-docht kd-auf' });
    svgElement(svg, 'path', { d: docht.ab, class: 'kd-docht kd-ab' });
    svgElement(svg, 'path', { d: koerper.auf, class: 'kd-koerper kd-auf' });
    svgElement(svg, 'path', { d: koerper.ab, class: 'kd-koerper kd-ab' });
  } else {
    const d = linienPfad(serie.c, x, yHaupt, 0, n);
    svgElement(svg, 'path', { d: `${d}L${x(n - 1)},${haupt.y0 + haupt.h}L${x(0)},${haupt.y0 + haupt.h}Z`, class: 'kd-flaeche' });
    svgElement(svg, 'path', { d, class: 'linie kd-kurslinie' });
  }
  for (const o of overlays) {
    const p = svgElement(svg, 'path', { d: linienPfad(o.werte, x, yHaupt, 0, n), class: `linie kd-overlay${o.gestrichelt ? ' gestrichelt' : ''}` });
    p.style.stroke = o.farbe;
  }

  // Letzter Kurs als Marke an der Achse
  const yLetzt = yHaupt(letzte);
  svgElement(svg, 'line', { x1: rand.links, x2: rand.links + innenB, y1: yLetzt, y2: yLetzt, class: 'kd-letztlinie' });
  svgElement(svg, 'rect', { x: breite - rand.rechts + 2, y: yLetzt - 9, width: rand.rechts - 4, height: 18, rx: 4, class: 'kd-marke' });
  svgElement(svg, 'text', { x: breite - rand.rechts + 8, y: yLetzt + 4, class: 'kd-markentext' }, kursText(letzte));

  // ----- Indikatorfelder -----
  for (const f of felder.slice(1)) {
    const p = f.panel;
    let min, max;
    if (p.bereich) [min, max] = p.bereich;
    else {
      const werte = [];
      for (const s of p.serien || []) for (const w of s.werte) if (w !== null && Number.isFinite(w)) werte.push(w);
      if (p.histogramm) for (const w of p.histogramm.werte) if (w !== null && Number.isFinite(w)) werte.push(w);
      if (p.art === 'volumen') for (const w of serie.v) if (w !== null) werte.push(w);
      min = Math.min(0, ...werte); max = Math.max(0, ...werte);
      if (p.symmetrisch) { const a = Math.max(Math.abs(min), Math.abs(max)); min = -a; max = a; }
    }
    if (!Number.isFinite(min) || !Number.isFinite(max) || min === max) { min = 0; max = 1; }
    const y = (v) => f.y0 + ((max - v) / (max - min)) * f.h;
    f.y = y; f.min = min; f.max = max;
    svgElement(svg, 'rect', { x: rand.links, y: f.y0, width: innenB, height: f.h, class: 'kd-feld' });
    // Hilfslinien
    for (const g of p.linien || []) {
      svgElement(svg, 'line', { x1: rand.links, x2: rand.links + innenB, y1: y(g), y2: y(g), class: g === 0 ? 'grundlinie' : 'kd-hilfslinie' });
      svgElement(svg, 'text', { x: breite - rand.rechts + 8, y: y(g) + 4, class: 'achsentext' }, kursText(g, 0));
    }
    if (p.art === 'volumen') {
      const bB = Math.max(1, Math.min(11, bandB * 0.66));
      let auf = '', ab = '';
      for (let i = 0; i < n; i++) {
        const v = serie.v[i];
        if (v === null || v <= 0) continue;
        const pfad = `M${(x(i) - bB / 2).toFixed(1)},${y(0).toFixed(1)}V${y(v).toFixed(1)}h${bB.toFixed(1)}V${y(0).toFixed(1)}Z`;
        if (i > 0 && serie.c[i] < serie.c[i - 1]) ab += pfad; else auf += pfad;
      }
      svgElement(svg, 'path', { d: auf, class: 'kd-volumen kd-auf' });
      svgElement(svg, 'path', { d: ab, class: 'kd-volumen kd-ab' });
      svgElement(svg, 'text', { x: breite - rand.rechts + 8, y: f.y0 + 10, class: 'achsentext' }, kurzeZahl(max));
    } else {
      if (!p.linien) {
        svgElement(svg, 'text', { x: breite - rand.rechts + 8, y: f.y0 + 10, class: 'achsentext' }, (p.format || kursText)(max));
        svgElement(svg, 'text', { x: breite - rand.rechts + 8, y: f.y0 + f.h, class: 'achsentext' }, (p.format || kursText)(min));
      }
      if (p.histogramm) {
        const bB = Math.max(1, Math.min(9, bandB * 0.6));
        let pos = '', neg = '';
        p.histogramm.werte.forEach((v, i) => {
          if (v === null || !Number.isFinite(v)) return;
          const pfad = `M${(x(i) - bB / 2).toFixed(1)},${y(0).toFixed(1)}V${y(v).toFixed(1)}h${bB.toFixed(1)}V${y(0).toFixed(1)}Z`;
          if (v >= 0) pos += pfad; else neg += pfad;
        });
        svgElement(svg, 'path', { d: pos, class: 'kd-histo kd-auf' });
        svgElement(svg, 'path', { d: neg, class: 'kd-histo kd-ab' });
      }
      for (const s of p.serien || []) {
        const l = svgElement(svg, 'path', { d: linienPfad(s.werte, x, y, 0, n), class: `linie kd-overlay${s.gestrichelt ? ' gestrichelt' : ''}` });
        l.style.stroke = s.farbe;
      }
    }
  }

  // ----- Zeitachse: Monats- bzw. Jahresanfänge -----
  const platz = Math.max(1, Math.floor(innenB / 64));
  const wechsel = (laenge) => { const liste = []; for (let i = 1; i < n; i++) if (serie.t[i].slice(0, laenge) !== serie.t[i - 1].slice(0, laenge)) liste.push(i); return liste; };
  let marken = wechsel(7), artMarke = 'monat';
  if (marken.length > platz) { marken = marken.filter((i) => [1, 4, 7, 10].includes(Number(serie.t[i].slice(5, 7)))); artMarke = 'quartal'; }
  if (marken.length > platz) { marken = wechsel(4); artMarke = 'jahr'; }
  if (marken.length > platz) { const s = Math.ceil(marken.length / platz); marken = marken.filter((_, k) => k % s === 0); }
  for (const i of marken) {
    const [j, m] = serie.t[i].split('-');
    const text = artMarke === 'jahr' || m === '01' ? j : `${MONATE_KURZ[Number(m) - 1]}${artMarke !== 'monat' ? ` ${j.slice(2)}` : ''}`;
    svgElement(svg, 'line', { x1: x(i), x2: x(i), y1: haupt.y0, y2: y0, class: 'kd-zeitgitter' });
    svgElement(svg, 'text', { x: x(i), y: xAchseY + 12, 'text-anchor': 'middle', class: 'achsentext' }, text);
  }

  // ----- Legenden (zeigen Werte am gewählten Tag) -----
  const legenden = [];   // { feld, eintraege: [{ text-Element, wert(i) }] }
  const baueLegende = (f, eintraege) => {
    const g = svgElement(svg, 'g', { class: 'kd-legende' });
    let xPos = rand.links + 2;
    const yPos = f.y0 - 9;
    const liste = [];
    for (const e of eintraege) {
      if (e.farbe) {
        const s = svgElement(g, 'rect', { x: xPos, y: yPos - 5, width: 12, height: 3, rx: 1.5 });
        s.style.fill = e.farbe;
        xPos += 16;
      }
      const t = svgElement(g, 'text', { x: xPos, y: yPos, class: 'kd-legendentext' });
      liste.push({ t, e });
      xPos += Math.max(60, e.breite || 120);
    }
    legenden.push(liste);
  };
  const aenderung = (i) => (i > 0 && serie.c[i - 1] ? (serie.c[i] / serie.c[i - 1] - 1) * 100 : null);
  baueLegende(haupt, [
    { breite: art === 'kerzen' ? (schmal ? 220 : 330) : 170, text: (i) => {
      const ae = aenderung(i);
      const teil = art === 'kerzen' && !schmal
        ? `${datumKurz(serie.t[i])}  E ${kursText(serie.o[i])}  H ${kursText(serie.h[i])}  T ${kursText(serie.l[i])}  S ${kursText(serie.c[i])}`
        : `${datumKurz(serie.t[i])}  ${kursText(serie.c[i])} ${waehrung}`;
      return `${teil}${ae === null ? '' : `  ${ae >= 0 ? '+' : '−'}${kursText(Math.abs(ae), 2)} %`}`;
    } },
    ...overlays.map((o) => ({ farbe: o.farbe, breite: schmal ? 88 : 118, text: (i) => `${o.name} ${kursText(o.werte[i])}` })),
  ]);
  for (const f of felder.slice(1)) {
    const p = f.panel;
    const fmt = p.format || ((v) => kursText(v, 2));
    const eintraege = [{ breite: p.art === 'volumen' ? 64 : Math.max(60, p.titel.length * 6.8 + 10), text: () => p.titel }];
    if (p.art === 'volumen') eintraege.push({ breite: 90, text: (i) => kurzeZahl(serie.v[i]) });
    for (const s of p.serien || []) eintraege.push({ farbe: s.farbe, breite: schmal ? 80 : 104, text: (i) => `${s.name} ${fmt(s.werte[i])}` });
    if (p.histogramm) eintraege.push({ farbe: 'var(--serie-neutral)', breite: 104, text: (i) => `${p.histogramm.name} ${fmt(p.histogramm.werte[i])}` });
    baueLegende(f, eintraege);
  }
  const zeigeLegenden = (i) => { for (const liste of legenden) for (const { t, e } of liste) t.textContent = e.text(i); };
  zeigeLegenden(n - 1);

  // ----- Fadenkreuz -----
  const senkrecht = svgElement(svg, 'line', { y1: haupt.y0, y2: y0, class: 'fadenkreuz', visibility: 'hidden' });
  const waagerecht = svgElement(svg, 'line', { x1: rand.links, x2: rand.links + innenB, class: 'fadenkreuz kd-waagerecht', visibility: 'hidden' });
  const preisMarke = svgElement(svg, 'rect', { x: breite - rand.rechts + 2, width: rand.rechts - 4, height: 18, rx: 4, class: 'kd-marke kd-cursor', visibility: 'hidden' });
  const preisText = svgElement(svg, 'text', { x: breite - rand.rechts + 8, class: 'kd-markentext', visibility: 'hidden' });
  const datumMarke = svgElement(svg, 'rect', { y: xAchseY, width: 76, height: 18, rx: 4, class: 'kd-marke kd-cursor', visibility: 'hidden' });
  const datumText = svgElement(svg, 'text', { y: xAchseY + 13, 'text-anchor': 'middle', class: 'kd-markentext', visibility: 'hidden' });
  const fokus = svgElement(svg, 'circle', { r: 4, class: 'fokuspunkt kd-fokus', visibility: 'hidden' });

  let aktiv = -1;
  const sichtbar = (...els) => els.forEach((e) => e.setAttribute('visibility', 'visible'));
  const zeige = (i, yZeiger) => {
    if (i < 0 || i >= n) return;
    aktiv = i;
    senkrecht.setAttribute('x1', x(i)); senkrecht.setAttribute('x2', x(i));
    datumMarke.setAttribute('x', Math.min(breite - rand.rechts - 76, Math.max(0, x(i) - 38)));
    datumText.setAttribute('x', Math.min(breite - rand.rechts - 38, Math.max(38, x(i))));
    datumText.textContent = datumKurz(serie.t[i]);
    fokus.setAttribute('cx', x(i)); fokus.setAttribute('cy', yHaupt(serie.c[i]));
    sichtbar(senkrecht, datumMarke, datumText, fokus);
    // Waagerechte Linie mit Wert an der Achse, im Feld unter dem Zeiger
    const feld = yZeiger === undefined ? null : felder.find((f) => yZeiger >= f.y0 && yZeiger <= f.y0 + f.h);
    if (feld) {
      const wert = feld.typ === 'haupt' ? skala.oben - ((yZeiger - feld.y0) / feld.h) * (skala.oben - skala.unten) : feld.max - ((yZeiger - feld.y0) / feld.h) * (feld.max - feld.min);
      waagerecht.setAttribute('y1', yZeiger); waagerecht.setAttribute('y2', yZeiger);
      preisMarke.setAttribute('y', yZeiger - 9); preisText.setAttribute('y', yZeiger + 4);
      preisText.textContent = feld.panel && feld.panel.art === 'volumen' ? kurzeZahl(wert) : kursText(wert);
      sichtbar(waagerecht, preisMarke, preisText);
    } else [waagerecht, preisMarke, preisText].forEach((e) => e.setAttribute('visibility', 'hidden'));
    zeigeLegenden(i);
  };
  const verstecke = () => {
    aktiv = -1;
    [senkrecht, waagerecht, preisMarke, preisText, datumMarke, datumText, fokus].forEach((e) => e.setAttribute('visibility', 'hidden'));
    zeigeLegenden(n - 1);
  };
  const position = (e) => {
    const r = svg.getBoundingClientRect();
    return { px: ((e.clientX - r.left) / r.width) * breite, py: ((e.clientY - r.top) / r.height) * hoehe };
  };
  svg.addEventListener('pointermove', (e) => {
    const { px, py } = position(e);
    const i = Math.floor((px - rand.links) / bandB);
    if (i >= 0 && i < n && py <= y0) zeige(i, py); else verstecke();
  });
  svg.addEventListener('pointerleave', verstecke);
  svg.addEventListener('blur', verstecke);
  svg.addEventListener('keydown', (e) => {
    if (e.key === 'ArrowRight' || e.key === 'ArrowLeft') {
      e.preventDefault();
      const schritt = e.shiftKey ? 20 : 1;
      zeige(aktiv < 0 ? n - 1 : Math.min(n - 1, Math.max(0, aktiv + (e.key === 'ArrowRight' ? schritt : -schritt))));
    } else if (e.key === 'Home') { e.preventDefault(); zeige(0); }
    else if (e.key === 'End') { e.preventDefault(); zeige(n - 1); }
    else if (e.key === 'Escape') verstecke();
  });

  behaelter.classList.add('diagramm');
  behaelter.replaceChildren(svg);
}

function datumKurz(iso) {
  return iso ? `${iso.slice(8, 10)}.${iso.slice(5, 7)}.${iso.slice(0, 4)}` : '';
}

// Kleiner Verlauf (Sparkline) für Tabellen – eine Farbe, ohne Achsen
function zeichneSparkline(werte, breite = 96, hoehe = 28) {
  const svg = document.createElementNS(NS_SVG, 'svg');
  svg.setAttribute('viewBox', `0 0 ${breite} ${hoehe}`);
  svg.setAttribute('width', String(breite));
  svg.setAttribute('height', String(hoehe));
  svg.setAttribute('class', 'sparkline');
  svg.setAttribute('aria-hidden', 'true');
  const ok = werte.filter((w) => w !== null && Number.isFinite(w));
  if (ok.length < 2) return svg;
  const min = Math.min(...ok), max = Math.max(...ok);
  const x = (i) => 2 + (i / (werte.length - 1)) * (breite - 4);
  const y = (v) => 3 + ((max - v) / ((max - min) || 1)) * (hoehe - 6);
  svgElement(svg, 'path', { d: linienPfad(werte, x, y, 0, werte.length), class: 'sparkline-linie' });
  const letzter = werte.length - 1;
  svgElement(svg, 'circle', { cx: x(letzter), cy: y(werte[letzter]), r: 2.5, class: 'sparkline-punkt' });
  return svg;
}
