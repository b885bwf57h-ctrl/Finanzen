// =====================================================================
// Diagramme (SVG) – Balken und Linien mit Hover-Infos
//
// Gestaltungsregeln:
//   - Farben nur über CSS-Variablen (--serie-1 … --serie-3, --serie-neutral, --pos, --neg),
//     damit heller und dunkler Modus jeweils eigene, geprüfte Farbtöne bekommen.
//     Reihenfolge der Serienfarben ist fest (blau, orange, türkis) – farbenblind-sicher.
//   - Balken höchstens 24 px breit, oben (bzw. bei negativen Werten unten) 4 px abgerundet.
//   - Linien 2 px, Endpunkt mit Ring in Hintergrundfarbe, Fläche nur als leichter Hauch (10 %).
//   - Gitterlinien dünn und zurückhaltend; Achsenwerte auf „schöne“ Zahlen gerundet.
//   - Ab 2 Serien gibt es eine Legende; Texte nie in Serienfarbe.
//   - Hover/Tastatur: Fadenkreuz bzw. hervorgehobene Spalte und eine Info-Box mit allen Werten.
// Wird zur aktuellen Breite des Behälters gezeichnet (bei Größenänderung neu).
// =====================================================================

'use strict';

const NS_SVG = 'http://www.w3.org/2000/svg';

// Achsen- und Wertformat für Geldbeträge in Cent
function euroAchse(cent) {
  const euro = cent / 100;
  if (Math.abs(euro) >= 1e6) return `${(euro / 1e6).toLocaleString('de-DE', { maximumFractionDigits: 1 })} Mio. €`;
  return `${(Math.round(euro) || 0).toLocaleString('de-DE')} €`;
}
const EURO_FORMAT = { achse: euroAchse, wert: (cent) => centZuText(cent) };

// Achse mit runden Schritten (1, 2, 2,5, 5 × Zehnerpotenz)
function schoeneSkala(min, max, zielSchritte = 4) {
  if (min === max) max = min + 1;
  const roh = (max - min) / zielSchritte;
  const potenz = Math.pow(10, Math.floor(Math.log10(roh)));
  const schritt = [1, 2, 2.5, 5, 10].map((f) => f * potenz).find((s) => s >= roh);
  const unten = Math.floor(min / schritt) * schritt;
  const oben = Math.ceil(max / schritt) * schritt;
  const ticks = [];
  for (let v = unten; v <= oben + schritt / 2; v += schritt) ticks.push(Math.round(v * 1e6) / 1e6);
  return { unten, oben: Math.max(oben, unten + schritt), ticks };
}

function svgElement(eltern, tag, attribute = {}, text) {
  const e = document.createElementNS(NS_SVG, tag);
  for (const [k, v] of Object.entries(attribute)) e.setAttribute(k, v);
  if (text !== undefined) e.textContent = text;
  eltern.append(e);
  return e;
}

// Balken mit 4 px abgerundetem Datenende, gerade an der Grundlinie
function balkenPfad(x, yGrund, breite, yWert) {
  const hoehe = Math.abs(yWert - yGrund);
  const r = Math.min(4, breite / 2, hoehe);
  if (yWert <= yGrund) {   // positiv: Rundung oben
    return `M${x},${yGrund} V${yWert + r} Q${x},${yWert} ${x + r},${yWert} H${x + breite - r} Q${x + breite},${yWert} ${x + breite},${yWert + r} V${yGrund} Z`;
  }
  return `M${x},${yGrund} V${yWert - r} Q${x},${yWert} ${x + r},${yWert} H${x + breite - r} Q${x + breite},${yWert} ${x + breite},${yWert - r} V${yGrund} Z`;
}

const farbeVon = (serie, wert) => (typeof serie.farbe === 'function' ? serie.farbe(wert) : serie.farbe);
const istZahl = (w) => typeof w === 'number' && Number.isFinite(w);

function baueLegende(serien, art) {
  return el('div', { class: 'legende' }, serien.map((s) => {
    const schluessel = el('i', { class: `legende-schluessel ${art === 'linie' ? 'linie' : 'flaeche'}${s.gestrichelt ? ' gestrichelt' : ''}` });
    schluessel.style.setProperty('--farbe', farbeVon(s, 1));
    return el('span', { class: 'legende-eintrag' }, [schluessel, s.name]);
  }));
}

// optionen: { art: 'balken'|'linie', beschriftungen: [Text], serien: [{ name, werte, farbe, gestrichelt, flaeche }],
//             format: { achse, wert }, referenz: { wert, text }, titel, nullEinschliessen (Standard: true) }
function zeichneDiagramm(behaelter, optionen) {
  const { art = 'linie', beschriftungen, serien, format = EURO_FORMAT, referenz = null, titel = '', nullEinschliessen = true } = optionen;
  const breite = Math.max(300, Math.round(behaelter.clientWidth || 720));
  const hoehe = breite < 520 ? 220 : 270;
  const n = beschriftungen.length;

  // Wertebereich (immer inkl. 0) und Achse
  const alle = serien.flatMap((s) => s.werte).filter(istZahl);
  if (referenz) alle.push(referenz.wert);
  // Linien dürfen auf Wunsch ohne 0 skaliert werden (z. B. Index um 100, Wechselkurse)
  const ohneNull = !nullEinschliessen && art === 'linie' && alle.length > 0;
  const tief = ohneNull ? Math.min(...alle) : Math.min(0, ...alle);
  const hoch = ohneNull ? Math.max(...alle) : Math.max(0, ...alle);
  const skala = schoeneSkala(tief, hoch === tief ? tief + (format === EURO_FORMAT ? 10000 : 1) : hoch);
  const tickTexte = skala.ticks.map(format.achse);
  const rand = { oben: 14, rechts: 16, unten: 30, links: Math.min(120, 14 + Math.max(...tickTexte.map((t) => t.length)) * 6.6) };
  const innenB = breite - rand.links - rand.rechts;
  const innenH = hoehe - rand.oben - rand.unten;
  const y = (v) => rand.oben + ((skala.oben - v) / (skala.oben - skala.unten)) * innenH;
  const band = innenB / Math.max(n, 1);
  const x = art === 'balken'
    ? (i) => rand.links + band * i + band / 2
    : (i) => (n <= 1 ? rand.links + innenB / 2 : rand.links + 6 + (i / (n - 1)) * (innenB - 12));
  const yNull = y(Math.min(Math.max(0, skala.unten), skala.oben));

  const svg = document.createElementNS(NS_SVG, 'svg');
  svg.setAttribute('viewBox', `0 0 ${breite} ${hoehe}`);
  svg.setAttribute('width', '100%');
  svg.setAttribute('role', 'img');
  svg.setAttribute('tabindex', '0');
  svg.setAttribute('aria-label', `${titel || serien.map((s) => s.name).join(', ')}. Mit den Pfeiltasten durch die Werte gehen.`);

  // Gitter und Achsenwerte
  skala.ticks.forEach((v, i) => {
    svgElement(svg, 'line', { x1: rand.links, x2: breite - rand.rechts, y1: y(v), y2: y(v), class: v === 0 ? 'grundlinie' : 'gitter' });
    svgElement(svg, 'text', { x: rand.links - 10, y: y(v) + 4, 'text-anchor': 'end', class: 'achsentext' }, tickTexte[i]);
  });

  // Hervorhebung beim Überfahren (liegt hinter den Daten)
  const spalte = svgElement(svg, 'rect', { class: 'hover-spalte', y: rand.oben, height: innenH, width: Math.max(8, band * 0.86), rx: 6, visibility: 'hidden' });
  const fadenkreuz = svgElement(svg, 'line', { class: 'fadenkreuz', y1: rand.oben, y2: rand.oben + innenH, visibility: 'hidden' });

  // x-Beschriftung: nur so viele, wie nebeneinander passen
  const passend = Math.max(1, Math.floor(innenB / 52));
  const schritt = Math.ceil(n / passend);
  beschriftungen.forEach((b, i) => {
    if (i % schritt === 0 || (art === 'linie' && i === n - 1 && (n - 1) % schritt > schritt / 2)) {
      svgElement(svg, 'text', { x: x(i), y: hoehe - 9, 'text-anchor': 'middle', class: 'achsentext' }, b);
    }
  });

  // Referenzlinie (z. B. EZB-Ziel)
  if (referenz) {
    svgElement(svg, 'line', { x1: rand.links, x2: breite - rand.rechts, y1: y(referenz.wert), y2: y(referenz.wert), class: 'referenzlinie' });
    svgElement(svg, 'text', { x: breite - rand.rechts, y: y(referenz.wert) - 6, 'text-anchor': 'end', class: 'referenztext' }, referenz.text);
  }

  const fokusPunkte = [];
  if (art === 'balken') {
    const m = serien.length;
    const bBreite = Math.max(3, Math.min(24, (band * 0.7 - (m - 1) * 2) / m));
    const gruppe = m * bBreite + (m - 1) * 2;
    serien.forEach((s, k) => s.werte.forEach((v, i) => {
      if (!istZahl(v) || v === 0) return;
      const pfad = svgElement(svg, 'path', { d: balkenPfad(x(i) - gruppe / 2 + k * (bBreite + 2), yNull, bBreite, y(v)), class: 'balken' });
      pfad.style.fill = farbeVon(s, v);
    }));
  } else {
    serien.forEach((s) => {
      const punkte = s.werte.map((v, i) => [v, i]).filter(([v]) => istZahl(v));
      if (punkte.length === 0) return;
      const linie = punkte.map(([v, i]) => `${x(i)},${y(v)}`).join(' ');
      if (s.flaeche && punkte.length > 1) {
        const flaeche = svgElement(svg, 'path', { d: `M${x(punkte[0][1])},${yNull} L${linie.replace(/ /g, ' L')} L${x(punkte[punkte.length - 1][1])},${yNull} Z`, class: 'flaeche' });
        flaeche.style.fill = farbeVon(s, 1);
      }
      const pl = svgElement(svg, 'polyline', { points: linie, class: `linie${s.gestrichelt ? ' gestrichelt' : ''}` });
      pl.style.stroke = farbeVon(s, 1);
      const [vEnde, iEnde] = punkte[punkte.length - 1];
      const ende = svgElement(svg, 'circle', { cx: x(iEnde), cy: y(vEnde), r: 4, class: 'endpunkt' });
      ende.style.fill = farbeVon(s, vEnde);
    });
    serien.forEach((s) => {
      const p = svgElement(svg, 'circle', { r: 5, class: 'fokuspunkt', visibility: 'hidden' });
      p.style.fill = farbeVon(s, 1);
      fokusPunkte.push(p);
    });
  }

  // Info-Box (HTML) und Interaktion
  const info = el('div', { class: 'diagramm-tooltip', role: 'status', 'aria-live': 'polite' });
  info.hidden = true;
  let aktiv = -1;
  const zeige = (i) => {
    if (i < 0 || i >= n) return;
    aktiv = i;
    if (art === 'balken') {
      spalte.setAttribute('x', x(i) - Number(spalte.getAttribute('width')) / 2);
      spalte.setAttribute('visibility', 'visible');
    } else {
      fadenkreuz.setAttribute('x1', x(i)); fadenkreuz.setAttribute('x2', x(i));
      fadenkreuz.setAttribute('visibility', 'visible');
      serien.forEach((s, k) => {
        const v = s.werte[i];
        if (istZahl(v)) { fokusPunkte[k].setAttribute('cx', x(i)); fokusPunkte[k].setAttribute('cy', y(v)); fokusPunkte[k].setAttribute('visibility', 'visible'); }
        else fokusPunkte[k].setAttribute('visibility', 'hidden');
      });
    }
    info.replaceChildren(
      el('div', { class: 'tooltip-titel', text: beschriftungen[i] }),
      ...serien.filter((s) => istZahl(s.werte[i])).map((s) => {
        const punkt = el('i', { class: 'tooltip-punkt' });
        punkt.style.background = farbeVon(s, s.werte[i]);
        return el('div', { class: 'tooltip-zeile' }, [punkt, el('span', { text: s.name }), el('strong', { text: format.wert(s.werte[i]) })]);
      }),
    );
    info.hidden = false;
    const massstab = (svg.getBoundingClientRect().width || breite) / breite;
    const links = x(i) * massstab;
    const rechtsBuendig = links > (behaelter.clientWidth || breite) * 0.6;
    info.style.left = `${links}px`;
    info.style.transform = rechtsBuendig ? 'translateX(calc(-100% - 14px))' : 'translateX(14px)';
  };
  const verstecke = () => {
    aktiv = -1;
    info.hidden = true;
    spalte.setAttribute('visibility', 'hidden');
    fadenkreuz.setAttribute('visibility', 'hidden');
    fokusPunkte.forEach((p) => p.setAttribute('visibility', 'hidden'));
  };
  const indexAus = (ereignis) => {
    const r = svg.getBoundingClientRect();
    const px = ((ereignis.clientX - r.left) / r.width) * breite;
    if (art === 'balken') return Math.floor((px - rand.links) / band);
    let bester = 0;
    for (let i = 1; i < n; i++) if (Math.abs(x(i) - px) < Math.abs(x(bester) - px)) bester = i;
    return bester;
  };
  svg.addEventListener('pointermove', (e) => { const i = indexAus(e); if (i >= 0 && i < n) zeige(i); else verstecke(); });
  svg.addEventListener('pointerleave', verstecke);
  svg.addEventListener('blur', verstecke);
  svg.addEventListener('keydown', (e) => {
    if (e.key === 'ArrowRight' || e.key === 'ArrowLeft') {
      e.preventDefault();
      zeige(aktiv < 0 ? (e.key === 'ArrowRight' ? 0 : n - 1) : Math.min(n - 1, Math.max(0, aktiv + (e.key === 'ArrowRight' ? 1 : -1))));
    } else if (e.key === 'Escape') verstecke();
  });

  if (n === 0) svgElement(svg, 'text', { x: breite / 2, y: hoehe / 2, 'text-anchor': 'middle', class: 'achsentext' }, 'Noch keine Daten');
  behaelter.classList.add('diagramm');
  behaelter.replaceChildren(...[serien.length >= 2 ? baueLegende(serien, art) : null, svg, info].filter(Boolean));
}

// ---------------------------------------------------------------------
// Prozentformat (Volkswirtschaft): Achse ohne, Werte mit einer Nachkommastelle
// ---------------------------------------------------------------------
const prozentZahl = (v, stellen) => v.toLocaleString('de-DE', { minimumFractionDigits: stellen, maximumFractionDigits: stellen });
const PROZENT_FORMAT = {
  achse: (v) => `${prozentZahl(v, Math.abs(v) < 10 && !Number.isInteger(v) ? 1 : 0)} %`,
  wert: (v) => `${prozentZahl(v, 1)} %`,
};
// Für Werte ohne Einheit (Indizes, Salden, Kurse)
function zahlFormat(stellen = 1, einheit = '') {
  const e = einheit ? ` ${einheit}` : '';
  return { achse: (v) => `${v.toLocaleString('de-DE', { maximumFractionDigits: Math.abs(v) < 10 ? 2 : 0 })}${e}`, wert: (v) => `${prozentZahl(v, stellen)}${e}` };
}

// ---------------------------------------------------------------------
// Streudiagramm (Punktwolke) – z. B. Phillips-Kurve, Okun-Gesetz, Konjunkturuhr
//
// optionen: { punkte: [{ x, y, beschriftung }], xTitel, yTitel, xFormat, yFormat (Funktion → Text),
//             regression: { steigung, achse } | null, pfad: true (Punkte der Reihe nach verbinden),
//             quadranten: { x, y, texte: [oben rechts, oben links, unten links, unten rechts] },
//             hervorheben: Anzahl der jüngsten Punkte, die kräftig gezeichnet werden, titel }
// Der letzte Punkt wird immer besonders markiert und beschriftet.
// ---------------------------------------------------------------------
function zeichneStreudiagramm(behaelter, optionen) {
  const { punkte, xTitel = '', yTitel = '', xFormat = (v) => prozentZahl(v, 1), yFormat = (v) => prozentZahl(v, 1),
    regression = null, pfad = false, quadranten = null, hervorheben = 0, titel = '' } = optionen;
  const breite = Math.max(300, Math.round(behaelter.clientWidth || 720));
  const hoehe = breite < 520 ? 280 : 340;
  const n = punkte.length;
  behaelter.classList.add('diagramm');
  if (!n) { behaelter.replaceChildren(el('p', { class: 'leer', text: 'Noch keine Daten' })); return; }

  const xs = punkte.map((p) => p.x), ys = punkte.map((p) => p.y);
  if (quadranten) { xs.push(quadranten.x); ys.push(quadranten.y); }
  const polster = (min, max) => { const d = (max - min) || 1; return [min - d * 0.06, max + d * 0.06]; };
  const [xMin, xMax] = polster(Math.min(...xs), Math.max(...xs));
  const [yMin, yMax] = polster(Math.min(...ys), Math.max(...ys));
  const sx = schoeneSkala(xMin, xMax, breite < 520 ? 4 : 6), sy = schoeneSkala(yMin, yMax, 5);
  const yTexte = sy.ticks.map(yFormat);
  const rand = { oben: 16, rechts: 18, unten: 44, links: Math.min(110, 30 + Math.max(...yTexte.map((t) => t.length)) * 6.6) };
  const innenB = breite - rand.links - rand.rechts, innenH = hoehe - rand.oben - rand.unten;
  const x = (v) => rand.links + ((v - sx.unten) / (sx.oben - sx.unten)) * innenB;
  const y = (v) => rand.oben + ((sy.oben - v) / (sy.oben - sy.unten)) * innenH;

  const svg = document.createElementNS(NS_SVG, 'svg');
  svg.setAttribute('viewBox', `0 0 ${breite} ${hoehe}`);
  svg.setAttribute('width', '100%');
  svg.setAttribute('role', 'img');
  svg.setAttribute('tabindex', '0');
  svg.setAttribute('aria-label', `${titel || `${yTitel} gegen ${xTitel}`}. Mit den Pfeiltasten durch die Punkte gehen.`);

  sy.ticks.forEach((v, i) => {
    svgElement(svg, 'line', { x1: rand.links, x2: breite - rand.rechts, y1: y(v), y2: y(v), class: v === 0 ? 'grundlinie' : 'gitter' });
    svgElement(svg, 'text', { x: rand.links - 8, y: y(v) + 4, 'text-anchor': 'end', class: 'achsentext' }, yTexte[i]);
  });
  sx.ticks.forEach((v) => {
    svgElement(svg, 'line', { x1: x(v), x2: x(v), y1: rand.oben, y2: rand.oben + innenH, class: v === 0 ? 'grundlinie' : 'gitter' });
    svgElement(svg, 'text', { x: x(v), y: rand.oben + innenH + 16, 'text-anchor': 'middle', class: 'achsentext' }, xFormat(v));
  });
  svgElement(svg, 'text', { x: rand.links + innenB / 2, y: hoehe - 6, 'text-anchor': 'middle', class: 'achsentitel' }, xTitel);
  svgElement(svg, 'text', { x: 12, y: rand.oben + innenH / 2, 'text-anchor': 'middle', class: 'achsentitel', transform: `rotate(-90 12 ${rand.oben + innenH / 2})` }, yTitel);

  if (quadranten) {
    svgElement(svg, 'line', { x1: x(quadranten.x), x2: x(quadranten.x), y1: rand.oben, y2: rand.oben + innenH, class: 'referenzlinie' });
    svgElement(svg, 'line', { x1: rand.links, x2: breite - rand.rechts, y1: y(quadranten.y), y2: y(quadranten.y), class: 'referenzlinie' });
    const [orr, ol, ul, ur] = quadranten.texte;
    svgElement(svg, 'text', { x: breite - rand.rechts - 6, y: rand.oben + 14, 'text-anchor': 'end', class: 'quadrant-text' }, orr);
    svgElement(svg, 'text', { x: rand.links + 6, y: rand.oben + 14, class: 'quadrant-text' }, ol);
    svgElement(svg, 'text', { x: rand.links + 6, y: rand.oben + innenH - 8, class: 'quadrant-text' }, ul);
    svgElement(svg, 'text', { x: breite - rand.rechts - 6, y: rand.oben + innenH - 8, 'text-anchor': 'end', class: 'quadrant-text' }, ur);
  }

  if (regression) {
    const x1 = sx.unten, x2 = sx.oben;
    const clip = (v) => Math.min(sy.oben, Math.max(sy.unten, v));
    svgElement(svg, 'line', { x1: x(x1), y1: y(clip(regression.achse + regression.steigung * x1)), x2: x(x2), y2: y(clip(regression.achse + regression.steigung * x2)), class: 'regressionslinie' });
  }

  const ab = hervorheben ? Math.max(0, n - hervorheben) : n - 1;
  if (pfad && n > 1) {
    const teil = punkte.slice(Math.max(0, ab - (ab > 0 ? 1 : 0)));
    const linie = svgElement(svg, 'polyline', { points: teil.map((p) => `${x(p.x)},${y(p.y)}`).join(' '), class: 'linie pfad' });
    linie.style.stroke = 'var(--serie-1)';
  }
  punkte.forEach((p, i) => {
    const letzter = i === n - 1, kraeftig = i >= ab;
    const kreis = svgElement(svg, 'circle', { cx: x(p.x), cy: y(p.y), r: letzter ? 6 : kraeftig ? 4 : 3.2, class: letzter ? 'punkt punkt-aktuell' : kraeftig ? 'punkt punkt-neu' : 'punkt punkt-alt' });
    kreis.style.fill = letzter ? 'var(--serie-2)' : kraeftig ? 'var(--serie-1)' : 'var(--serie-neutral)';
  });
  const letzter = punkte[n - 1];
  const rechts = x(letzter.x) > rand.links + innenB * 0.7;
  svgElement(svg, 'text', { x: x(letzter.x) + (rechts ? -10 : 10), y: y(letzter.y) - 10, 'text-anchor': rechts ? 'end' : 'start', class: 'punkt-text' }, letzter.beschriftung);

  // Hover und Tastatur: nächstgelegenen Punkt zeigen
  const fokus = svgElement(svg, 'circle', { r: 8, class: 'punkt-fokus', visibility: 'hidden' });
  const info = el('div', { class: 'diagramm-tooltip', role: 'status', 'aria-live': 'polite' });
  info.hidden = true;
  let aktiv = -1;
  const zeige = (i) => {
    if (i < 0 || i >= n) return;
    aktiv = i;
    const p = punkte[i];
    fokus.setAttribute('cx', x(p.x)); fokus.setAttribute('cy', y(p.y)); fokus.setAttribute('visibility', 'visible');
    info.replaceChildren(
      el('div', { class: 'tooltip-titel', text: p.beschriftung }),
      el('div', { class: 'tooltip-zeile' }, [el('i'), el('span', { text: xTitel }), el('strong', { text: xFormat(p.x) })]),
      el('div', { class: 'tooltip-zeile' }, [el('i'), el('span', { text: yTitel }), el('strong', { text: yFormat(p.y) })]),
    );
    info.hidden = false;
    const massstab = (svg.getBoundingClientRect().width || breite) / breite;
    const links = x(p.x) * massstab;
    info.style.left = `${links}px`;
    const versatz = svg.getBoundingClientRect().top - behaelter.getBoundingClientRect().top;   // Höhe der Legende
    info.style.top = `${Math.max(0, versatz + y(p.y) * massstab - 20)}px`;
    info.style.transform = links > (behaelter.clientWidth || breite) * 0.6 ? 'translateX(calc(-100% - 14px))' : 'translateX(14px)';
  };
  const verstecke = () => { aktiv = -1; info.hidden = true; fokus.setAttribute('visibility', 'hidden'); };
  svg.addEventListener('pointermove', (e) => {
    const r = svg.getBoundingClientRect();
    const px = ((e.clientX - r.left) / r.width) * breite, py = ((e.clientY - r.top) / r.height) * hoehe;
    let bester = -1, abstand = Infinity;
    punkte.forEach((p, i) => { const d = (x(p.x) - px) ** 2 + (y(p.y) - py) ** 2; if (d < abstand) { abstand = d; bester = i; } });
    if (abstand < 40 * 40) zeige(bester); else verstecke();
  });
  svg.addEventListener('pointerleave', verstecke);
  svg.addEventListener('blur', verstecke);
  svg.addEventListener('keydown', (e) => {
    if (e.key === 'ArrowRight' || e.key === 'ArrowLeft') {
      e.preventDefault();
      zeige(aktiv < 0 ? (e.key === 'ArrowRight' ? 0 : n - 1) : Math.min(n - 1, Math.max(0, aktiv + (e.key === 'ArrowRight' ? 1 : -1))));
    } else if (e.key === 'Escape') verstecke();
  });

  const legende = el('div', { class: 'legende' }, [
    el('span', { class: 'legende-eintrag' }, [el('i', { class: 'legende-schluessel punkt', style: '--farbe: var(--serie-neutral)' }), 'ältere Werte']),
    hervorheben ? el('span', { class: 'legende-eintrag' }, [el('i', { class: 'legende-schluessel punkt', style: '--farbe: var(--serie-1)' }), 'jüngere Werte']) : null,
    el('span', { class: 'legende-eintrag' }, [el('i', { class: 'legende-schluessel punkt', style: '--farbe: var(--serie-2)' }), `aktuell (${letzter.beschriftung})`]),
    regression ? el('span', { class: 'legende-eintrag' }, [el('i', { class: 'legende-schluessel linie gestrichelt', style: '--farbe: var(--text-leise)' }), 'Trendgerade']) : null,
  ]);
  behaelter.replaceChildren(legende, svg, info);
}

// ---------------------------------------------------------------------
// Waagerechte Balken mit Nulllinie in der Mitte (positiv blau, negativ rot)
// zeilen: [{ name, wert, zusatz }], format: Funktion → Text
// ---------------------------------------------------------------------
function zeichneBalkenWaagerecht(behaelter, { zeilen, format = (v) => `${prozentZahl(v, 1)} %`, titel = '', nurPositiv = false }) {
  const gueltig = zeilen.filter((z) => istZahl(z.wert));
  behaelter.classList.add('hbalken');
  if (!gueltig.length) { behaelter.replaceChildren(el('p', { class: 'leer', text: 'Noch keine Daten' })); return; }
  const max = Math.max(...gueltig.map((z) => Math.abs(z.wert))) || 1;
  const hatNegative = !nurPositiv && gueltig.some((z) => z.wert < 0);
  behaelter.setAttribute('role', 'list');
  if (titel) behaelter.setAttribute('aria-label', titel);
  behaelter.replaceChildren(...gueltig.map((z) => {
    const balken = el('span', { class: `hbalken-balken ${z.wert < 0 ? 'neg' : 'pos'}` });
    const anteil = (Math.abs(z.wert) / max) * (hatNegative ? 50 : 100);
    balken.style.width = `${anteil}%`;
    balken.style.left = hatNegative ? (z.wert < 0 ? `${50 - anteil}%` : '50%') : '0';
    const spur = el('span', { class: `hbalken-spur${hatNegative ? ' mit-mitte' : ''}` }, balken);
    return el('div', { class: 'hbalken-zeile', role: 'listitem' }, [
      el('span', { class: 'hbalken-name', text: z.name }), spur,
      el('span', { class: 'hbalken-wert', text: `${format(z.wert)}${z.zusatz ? ` ${z.zusatz}` : ''}` }),
    ]);
  }));
}

// ---------------------------------------------------------------------
// Modelldiagramm: Kurven ökonomischer Modelle (Angebot/Nachfrage, IS-LM, AS-AD …)
// optionen: { kurven: [{ name, punkte: [[x, y], …], farbe, gestrichelt, beschriftung }],
//             flaechen: [{ name, punkte, farbe }], marken: [{ x, y, text, farbe, hilfslinien }],
//             senkrechte: [{ x, text }], xBereich: [min, max], yBereich: [min, max],
//             xTitel, yTitel, xFormat, yFormat, titel }
// Kurven werden am Rand abgeschnitten. Kein Hover – die Werte stehen in den Marken.
// ---------------------------------------------------------------------
let modellZaehler = 0;
function zeichneModell(behaelter, optionen) {
  const { kurven = [], flaechen = [], marken = [], senkrechte = [], xBereich, yBereich, xTitel = '', yTitel = '',
    xFormat = (v) => prozentZahl(v, 0), yFormat = (v) => prozentZahl(v, 1), titel = '' } = optionen;
  const breite = Math.max(300, Math.round(behaelter.clientWidth || 720));
  const hoehe = breite < 520 ? 300 : 360;
  behaelter.classList.add('diagramm');
  const sx = schoeneSkala(xBereich[0], xBereich[1], breite < 520 ? 4 : 6), sy = schoeneSkala(yBereich[0], yBereich[1], 5);
  const yTexte = sy.ticks.map(yFormat);
  const rand = { oben: 16, rechts: 24, unten: 44, links: Math.min(110, 34 + Math.max(...yTexte.map((t) => t.length)) * 6.6) };
  const innenB = breite - rand.links - rand.rechts, innenH = hoehe - rand.oben - rand.unten;
  const x = (v) => rand.links + ((v - sx.unten) / (sx.oben - sx.unten)) * innenB;
  const y = (v) => rand.oben + ((sy.oben - v) / (sy.oben - sy.unten)) * innenH;

  const svg = document.createElementNS(NS_SVG, 'svg');
  svg.setAttribute('viewBox', `0 0 ${breite} ${hoehe}`);
  svg.setAttribute('width', '100%');
  svg.setAttribute('role', 'img');
  const beschreibung = marken.map((m) => `${m.text}: ${xTitel} ${xFormat(m.x)}, ${yTitel} ${yFormat(m.y)}`).join('; ');
  svg.setAttribute('aria-label', `${titel || `${yTitel} gegen ${xTitel}`}. ${beschreibung}`);

  const clipId = `modell-clip-${++modellZaehler}`;
  const defs = svgElement(svg, 'defs');
  const clip = svgElement(defs, 'clipPath', { id: clipId });
  svgElement(clip, 'rect', { x: rand.links, y: rand.oben, width: innenB, height: innenH });

  sy.ticks.forEach((v, i) => {
    svgElement(svg, 'line', { x1: rand.links, x2: breite - rand.rechts, y1: y(v), y2: y(v), class: 'gitter' });
    svgElement(svg, 'text', { x: rand.links - 8, y: y(v) + 4, 'text-anchor': 'end', class: 'achsentext' }, yTexte[i]);
  });
  sx.ticks.forEach((v) => {
    svgElement(svg, 'line', { x1: x(v), x2: x(v), y1: rand.oben, y2: rand.oben + innenH, class: 'gitter' });
    svgElement(svg, 'text', { x: x(v), y: rand.oben + innenH + 16, 'text-anchor': 'middle', class: 'achsentext' }, xFormat(v));
  });
  svgElement(svg, 'line', { x1: rand.links, x2: rand.links, y1: rand.oben, y2: rand.oben + innenH, class: 'grundlinie' });
  svgElement(svg, 'line', { x1: rand.links, x2: breite - rand.rechts, y1: rand.oben + innenH, y2: rand.oben + innenH, class: 'grundlinie' });
  svgElement(svg, 'text', { x: rand.links + innenB / 2, y: hoehe - 6, 'text-anchor': 'middle', class: 'achsentitel' }, xTitel);
  svgElement(svg, 'text', { x: 12, y: rand.oben + innenH / 2, 'text-anchor': 'middle', class: 'achsentitel', transform: `rotate(-90 12 ${rand.oben + innenH / 2})` }, yTitel);

  const gruppe = svgElement(svg, 'g', { 'clip-path': `url(#${clipId})` });
  for (const f of flaechen) {
    if (!f.punkte || f.punkte.length < 3) continue;
    const poly = svgElement(gruppe, 'polygon', { points: f.punkte.map(([a, b]) => `${x(a)},${y(b)}`).join(' '), class: 'modell-flaeche' });
    poly.style.fill = f.farbe;
  }
  for (const s of senkrechte) {
    svgElement(gruppe, 'line', { x1: x(s.x), x2: x(s.x), y1: rand.oben, y2: rand.oben + innenH, class: 'referenzlinie' });
    if (s.text) svgElement(svg, 'text', { x: x(s.x) + 4, y: rand.oben + 12, class: 'referenztext' }, s.text);
  }
  for (const k of kurven) {
    const linie = svgElement(gruppe, 'polyline', { points: k.punkte.map(([a, b]) => `${x(a)},${y(b)}`).join(' '), class: `linie${k.gestrichelt ? ' gestrichelt' : ''}` });
    linie.style.stroke = k.farbe;
    if (k.beschriftung) {
      // Beschriftung am letzten sichtbaren Punkt
      const sichtbar = k.punkte.filter(([a, b]) => a >= sx.unten && a <= sx.oben && b >= sy.unten && b <= sy.oben);
      const p = sichtbar[sichtbar.length - 1];
      if (p) svgElement(svg, 'text', { x: Math.min(x(p[0]) + 4, breite - 4), y: y(p[1]) - 6, 'text-anchor': x(p[0]) > breite - 60 ? 'end' : 'start', class: 'punkt-text' }, k.beschriftung);
    }
  }
  for (const m of marken) {
    if (m.x < sx.unten || m.x > sx.oben || m.y < sy.unten || m.y > sy.oben) continue;
    if (m.hilfslinien !== false) {
      svgElement(svg, 'line', { x1: rand.links, x2: x(m.x), y1: y(m.y), y2: y(m.y), class: 'referenzlinie' });
      svgElement(svg, 'line', { x1: x(m.x), x2: x(m.x), y1: y(m.y), y2: rand.oben + innenH, class: 'referenzlinie' });
    }
    const kreis = svgElement(svg, 'circle', { cx: x(m.x), cy: y(m.y), r: 5.5, class: 'punkt' });
    kreis.style.fill = m.farbe || 'var(--text)';
    if (m.text) {
      const rechts = x(m.x) > rand.links + innenB * 0.75;
      svgElement(svg, 'text', { x: x(m.x) + (rechts ? -9 : 9), y: y(m.y) + (m.unten ? 16 : -9), 'text-anchor': rechts ? 'end' : 'start', class: 'punkt-text' }, m.text);
    }
  }

  const eintraege = [
    ...kurven.filter((k) => k.name).map((k) => {
      const s = el('i', { class: `legende-schluessel linie${k.gestrichelt ? ' gestrichelt' : ''}` }); s.style.setProperty('--farbe', k.farbe);
      return el('span', { class: 'legende-eintrag' }, [s, k.name]);
    }),
    ...flaechen.filter((f) => f.name).map((f) => {
      const s = el('i', { class: 'legende-schluessel flaeche modell' }); s.style.setProperty('--farbe', f.farbe);
      return el('span', { class: 'legende-eintrag' }, [s, f.name]);
    }),
  ];
  behaelter.replaceChildren(eintraege.length ? el('div', { class: 'legende' }, eintraege) : '', svg);
}
