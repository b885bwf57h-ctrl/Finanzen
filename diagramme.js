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
//             format: { achse, wert }, referenz: { wert, text }, titel }
function zeichneDiagramm(behaelter, optionen) {
  const { art = 'linie', beschriftungen, serien, format = EURO_FORMAT, referenz = null, titel = '' } = optionen;
  const breite = Math.max(300, Math.round(behaelter.clientWidth || 720));
  const hoehe = breite < 520 ? 220 : 270;
  const n = beschriftungen.length;

  // Wertebereich (immer inkl. 0) und Achse
  const alle = serien.flatMap((s) => s.werte).filter(istZahl);
  if (referenz) alle.push(referenz.wert);
  const tief = Math.min(0, ...alle);
  const hoch = Math.max(0, ...alle);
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
