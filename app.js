// =====================================================================
// Finanzübersicht – die gesamte Logik der App
// Daten werden im "localStorage" des Browsers gespeichert, also nur
// lokal auf diesem Rechner. Es wird nichts ins Internet geschickt.
// =====================================================================

const SPEICHER_SCHLUESSEL = 'finanzapp.buchungen.v1';

const KATEGORIEN = {
  einnahme: ['Gehalt', 'Nebenjob', 'Geschenke', 'Zinsen & Dividenden', 'Rückerstattung', 'Sonstiges'],
  ausgabe: ['Wohnen', 'Lebensmittel', 'Mobilität', 'Freizeit', 'Restaurant & Café', 'Abos',
            'Kleidung', 'Versicherungen', 'Gesundheit', 'Bildung', 'Sparen & Investieren', 'Sonstiges'],
};

const MONATSNAMEN = ['Jan', 'Feb', 'Mär', 'Apr', 'Mai', 'Jun', 'Jul', 'Aug', 'Sep', 'Okt', 'Nov', 'Dez'];

const euro = new Intl.NumberFormat('de-DE', { style: 'currency', currency: 'EUR' });

// ---------------------------------------------------------------------
// Speichern & Laden
// ---------------------------------------------------------------------

function ladeBuchungen() {
  try {
    const roh = localStorage.getItem(SPEICHER_SCHLUESSEL);
    const daten = roh ? JSON.parse(roh) : [];
    return Array.isArray(daten) ? daten.filter(istGueltigeBuchung) : [];
  } catch (fehler) {
    console.error('Daten konnten nicht geladen werden:', fehler);
    return [];
  }
}

function speichereBuchungen() {
  try {
    localStorage.setItem(SPEICHER_SCHLUESSEL, JSON.stringify(buchungen));
  } catch (fehler) {
    alert('Speichern fehlgeschlagen. Bitte lade eine Sicherung herunter.');
    console.error(fehler);
  }
}

function istGueltigeBuchung(b) {
  return b && typeof b === 'object'
    && (b.typ === 'einnahme' || b.typ === 'ausgabe')
    && typeof b.betrag === 'number' && isFinite(b.betrag) && b.betrag > 0
    && typeof b.datum === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(b.datum)
    && typeof b.kategorie === 'string';
}

function neueId() {
  return Date.now().toString(36) + Math.random().toString(36).slice(2, 8);
}

let buchungen = ladeBuchungen();

// ---------------------------------------------------------------------
// Hilfsfunktionen
// ---------------------------------------------------------------------

const $ = (id) => document.getElementById(id);

function el(tag, eigenschaften = {}, kinder = []) {
  const e = document.createElement(tag);
  for (const [k, v] of Object.entries(eigenschaften)) {
    if (k === 'class') e.className = v;
    else if (k === 'text') e.textContent = v;
    else e.setAttribute(k, v);
  }
  for (const kind of [].concat(kinder)) e.append(kind);
  return e;
}

function heuteAlsText() {
  const d = new Date();
  const mm = String(d.getMonth() + 1).padStart(2, '0');
  const tt = String(d.getDate()).padStart(2, '0');
  return `${d.getFullYear()}-${mm}-${tt}`;
}

function datumDeutsch(iso) {
  const [j, m, t] = iso.split('-');
  return `${t}.${m}.${j}`;
}

function summiere(liste, typ) {
  return liste.filter((b) => b.typ === typ).reduce((s, b) => s + b.betrag, 0);
}

// Text wie "1.234,56" oder "12.5" in eine Zahl umwandeln
function leseBetrag(text) {
  let t = text.trim().replace(/\s|€/g, '');
  if (t.includes(',')) t = t.replace(/\./g, '').replace(',', '.');
  const zahl = Number(t);
  return isFinite(zahl) ? Math.round(zahl * 100) / 100 : NaN;
}

// ---------------------------------------------------------------------
// Zeitraum-Filter
// ---------------------------------------------------------------------

function aktualisiereJahresAuswahl() {
  const auswahl = $('filter-jahr');
  const bisher = auswahl.value;
  const jahre = new Set(buchungen.map((b) => b.datum.slice(0, 4)));
  jahre.add(String(new Date().getFullYear()));
  const sortiert = [...jahre].sort().reverse();

  auswahl.replaceChildren(
    el('option', { value: 'alle', text: 'Alle Jahre' }),
    ...sortiert.map((j) => el('option', { value: j, text: j })),
  );
  auswahl.value = sortiert.includes(bisher) || bisher === 'alle' ? bisher : String(new Date().getFullYear());
}

function gefilterteBuchungen() {
  const jahr = $('filter-jahr').value;
  const monat = $('filter-monat').value;
  return buchungen.filter((b) => {
    if (jahr !== 'alle' && b.datum.slice(0, 4) !== jahr) return false;
    if (jahr !== 'alle' && monat !== 'alle' && b.datum.slice(5, 7) !== monat) return false;
    return true;
  });
}

// ---------------------------------------------------------------------
// Anzeige: Kennzahlen
// ---------------------------------------------------------------------

function zeigeKennzahlen(liste) {
  const ein = summiere(liste, 'einnahme');
  const aus = summiere(liste, 'ausgabe');
  const cashflow = ein - aus;

  $('summe-einnahmen').textContent = euro.format(ein);
  $('summe-ausgaben').textContent = euro.format(aus);

  const cf = $('summe-cashflow');
  cf.textContent = euro.format(cashflow);
  cf.className = 'kachel-wert ' + (cashflow > 0 ? 'positiv' : cashflow < 0 ? 'negativ' : '');

  const quote = $('sparquote');
  quote.textContent = ein > 0 ? `${Math.round((cashflow / ein) * 100)} %` : '–';
  quote.className = 'kachel-wert ' + (cashflow > 0 ? 'positiv' : cashflow < 0 ? 'negativ' : '');
}

// ---------------------------------------------------------------------
// Anzeige: Verlauf (Diagramm + Tabelle)
// ---------------------------------------------------------------------

// Liefert die Zeitabschnitte für das Diagramm:
// ein Jahr gewählt -> 12 Monate; "Alle Jahre" -> ein Balken pro Jahr
function verlaufsAbschnitte() {
  const jahr = $('filter-jahr').value;
  if (jahr === 'alle') {
    const jahre = [...new Set(buchungen.map((b) => b.datum.slice(0, 4)))].sort();
    return jahre.map((j) => ({ name: j, passt: (b) => b.datum.startsWith(j) }));
  }
  return MONATSNAMEN.map((name, i) => {
    const praefix = `${jahr}-${String(i + 1).padStart(2, '0')}`;
    return { name, passt: (b) => b.datum.startsWith(praefix) };
  });
}

function zeigeVerlauf() {
  const jahr = $('filter-jahr').value;
  $('verlauf-titel').textContent = jahr === 'alle' ? 'Verlauf nach Jahren' : `Verlauf ${jahr} nach Monaten`;

  const daten = verlaufsAbschnitte().map((a) => {
    const teil = buchungen.filter(a.passt);
    const ein = summiere(teil, 'einnahme');
    const aus = summiere(teil, 'ausgabe');
    return { name: a.name, ein, aus, cashflow: ein - aus };
  });

  zeichneBalkendiagramm($('diagramm-verlauf'), daten);

  // Tabelle
  const tabelle = $('tabelle-verlauf');
  const kopf = el('tr', {}, [
    el('th', { text: jahr === 'alle' ? 'Jahr' : 'Monat' }),
    el('th', { class: 'zahl', text: 'Einnahmen' }),
    el('th', { class: 'zahl', text: 'Ausgaben' }),
    el('th', { class: 'zahl', text: 'Cashflow' }),
  ]);
  const zeilen = daten.map((d) => el('tr', {}, [
    el('td', { text: d.name }),
    el('td', { class: 'zahl positiv', text: euro.format(d.ein) }),
    el('td', { class: 'zahl negativ', text: euro.format(d.aus) }),
    el('td', { class: 'zahl ' + (d.cashflow < 0 ? 'negativ' : d.cashflow > 0 ? 'positiv' : ''), text: euro.format(d.cashflow) }),
  ]));
  tabelle.replaceChildren(el('thead', {}, kopf), el('tbody', {}, zeilen));
}

function zeichneBalkendiagramm(behaelter, daten) {
  const NS = 'http://www.w3.org/2000/svg';
  const breite = 720, hoehe = 240;
  const rand = { oben: 10, rechts: 10, unten: 28, links: 64 };
  const innenB = breite - rand.links - rand.rechts;
  const innenH = hoehe - rand.oben - rand.unten;

  const maximum = Math.max(1, ...daten.flatMap((d) => [d.ein, d.aus]));
  const y = (wert) => rand.oben + innenH - (wert / maximum) * innenH;

  const svg = document.createElementNS(NS, 'svg');
  svg.setAttribute('viewBox', `0 0 ${breite} ${hoehe}`);
  svg.setAttribute('role', 'img');
  svg.setAttribute('aria-label', 'Balkendiagramm Einnahmen und Ausgaben');

  const svgEl = (tag, attrs, text) => {
    const e = document.createElementNS(NS, tag);
    for (const [k, v] of Object.entries(attrs)) e.setAttribute(k, v);
    if (text !== undefined) e.textContent = text;
    svg.append(e);
    return e;
  };

  // Hilfslinien mit Beschriftung (0 %, 50 %, 100 % vom Maximum)
  for (const anteil of [0, 0.5, 1]) {
    const yy = y(maximum * anteil);
    svgEl('line', { x1: rand.links, x2: breite - rand.rechts, y1: yy, y2: yy, class: 'achse' });
    svgEl('text', { x: rand.links - 8, y: yy + 4, 'text-anchor': 'end', class: 'beschriftung' },
      euro.format(maximum * anteil).replace(/,00\s?€/, ' €'));
  }

  if (daten.length === 0) {
    svgEl('text', { x: breite / 2, y: hoehe / 2, 'text-anchor': 'middle', class: 'beschriftung' }, 'Noch keine Daten');
  }

  const gruppeB = innenB / Math.max(daten.length, 1);
  const balkenB = Math.min(24, gruppeB * 0.35);

  daten.forEach((d, i) => {
    const mitte = rand.links + gruppeB * i + gruppeB / 2;
    const paare = [['ein', 'balken-einnahme', mitte - balkenB - 1], ['aus', 'balken-ausgabe', mitte + 1]];
    for (const [feld, klasse, x] of paare) {
      const wert = d[feld];
      const r = svgEl('rect', {
        x, y: y(wert), width: balkenB, height: Math.max(0, rand.oben + innenH - y(wert)), rx: 2, class: klasse,
      });
      const titel = document.createElementNS(NS, 'title');
      titel.textContent = `${d.name}: ${feld === 'ein' ? 'Einnahmen' : 'Ausgaben'} ${euro.format(wert)}`;
      r.append(titel);
    }
    svgEl('text', { x: mitte, y: hoehe - 8, 'text-anchor': 'middle', class: 'beschriftung' }, d.name);
  });

  behaelter.replaceChildren(svg);
}

// ---------------------------------------------------------------------
// Anzeige: Kategorien (wohin / woher)
// ---------------------------------------------------------------------

function zeigeKategorien(behaelter, liste, typ) {
  const summen = new Map();
  for (const b of liste.filter((x) => x.typ === typ)) {
    summen.set(b.kategorie, (summen.get(b.kategorie) || 0) + b.betrag);
  }
  const gesamt = [...summen.values()].reduce((a, b) => a + b, 0);

  if (gesamt === 0) {
    behaelter.replaceChildren(el('p', { class: 'leer', text: 'Keine Buchungen in diesem Zeitraum.' }));
    return;
  }

  const farbe = typ === 'einnahme' ? 'var(--einnahme)' : 'var(--ausgabe)';
  const zeilen = [...summen.entries()]
    .sort((a, b) => b[1] - a[1])
    .map(([kategorie, summe]) => {
      const prozent = (summe / gesamt) * 100;
      const fuellung = el('div', { class: 'balken-fuellung' });
      fuellung.style.width = `${prozent}%`;
      fuellung.style.background = farbe;
      return el('div', { class: 'balken-zeile' }, [
        el('div', { class: 'balken-kopf' }, [
          el('span', { text: kategorie }),
          el('span', { class: 'wert', text: `${euro.format(summe)} · ${prozent.toFixed(0)} %` }),
        ]),
        el('div', { class: 'balken-spur' }, fuellung),
      ]);
    });
  behaelter.replaceChildren(...zeilen);
}

// ---------------------------------------------------------------------
// Anzeige: Buchungsliste
// ---------------------------------------------------------------------

function zeigeBuchungsliste(liste) {
  const tabelle = $('tabelle-buchungen');
  if (liste.length === 0) {
    tabelle.replaceChildren(el('tbody', {}, el('tr', {}, el('td', { class: 'leer', text: 'Keine Buchungen in diesem Zeitraum.' }))));
    return;
  }
  const kopf = el('tr', {}, [
    el('th', { text: 'Datum' }),
    el('th', { text: 'Kategorie' }),
    el('th', { text: 'Beschreibung' }),
    el('th', { class: 'zahl', text: 'Betrag' }),
    el('th', { text: '' }),
  ]);
  const sortiert = [...liste].sort((a, b) => b.datum.localeCompare(a.datum));
  const zeilen = sortiert.map((b) => {
    const knopf = el('button', { type: 'button', class: 'knopf-klein knopf-gefahr', text: 'Löschen' });
    knopf.addEventListener('click', () => loescheBuchung(b.id));
    const vorzeichen = b.typ === 'einnahme' ? '+' : '−';
    return el('tr', {}, [
      el('td', { text: datumDeutsch(b.datum) }),
      el('td', { text: b.kategorie }),
      el('td', { class: 'beschreibung', text: b.beschreibung || '' }),
      el('td', { class: 'zahl ' + (b.typ === 'einnahme' ? 'positiv' : 'negativ'), text: `${vorzeichen} ${euro.format(b.betrag)}` }),
      el('td', {}, knopf),
    ]);
  });
  tabelle.replaceChildren(el('thead', {}, kopf), el('tbody', {}, zeilen));
}

// ---------------------------------------------------------------------
// Alles neu zeichnen
// ---------------------------------------------------------------------

function aktualisiere() {
  aktualisiereJahresAuswahl();
  $('filter-monat').disabled = $('filter-jahr').value === 'alle';
  const liste = gefilterteBuchungen();
  zeigeKennzahlen(liste);
  zeigeVerlauf();
  zeigeKategorien($('kategorien-ausgaben'), liste, 'ausgabe');
  zeigeKategorien($('kategorien-einnahmen'), liste, 'einnahme');
  zeigeBuchungsliste(liste);
}

// ---------------------------------------------------------------------
// Aktionen
// ---------------------------------------------------------------------

function fuelleKategorien() {
  const typ = $('eingabe-typ').value;
  $('eingabe-kategorie').replaceChildren(...KATEGORIEN[typ].map((k) => el('option', { value: k, text: k })));
}

function fuegeBuchungHinzu(ereignis) {
  ereignis.preventDefault();
  const fehler = $('formular-fehler');
  const betrag = leseBetrag($('eingabe-betrag').value);
  const datum = $('eingabe-datum').value;

  if (!(betrag > 0)) {
    fehler.textContent = 'Bitte einen gültigen Betrag größer als 0 eingeben (z. B. 12,50).';
    fehler.hidden = false;
    return;
  }
  if (!datum) {
    fehler.textContent = 'Bitte ein Datum wählen.';
    fehler.hidden = false;
    return;
  }
  fehler.hidden = true;

  buchungen.push({
    id: neueId(),
    typ: $('eingabe-typ').value,
    datum,
    betrag,
    kategorie: $('eingabe-kategorie').value,
    beschreibung: $('eingabe-beschreibung').value.trim(),
  });
  speichereBuchungen();

  $('eingabe-betrag').value = '';
  $('eingabe-beschreibung').value = '';
  $('eingabe-betrag').focus();
  aktualisiere();
}

function loescheBuchung(id) {
  if (!confirm('Diese Buchung wirklich löschen?')) return;
  buchungen = buchungen.filter((b) => b.id !== id);
  speichereBuchungen();
  aktualisiere();
}

function exportiere() {
  const blob = new Blob([JSON.stringify(buchungen, null, 2)], { type: 'application/json' });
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
      const daten = JSON.parse(leser.result);
      if (!Array.isArray(daten)) throw new Error('Keine Liste');
      const gueltig = daten.filter(istGueltigeBuchung).map((b) => ({ ...b, id: b.id || neueId() }));
      if (!confirm(`${gueltig.length} Buchungen gefunden. Die aktuellen Daten werden dadurch ERSETZT. Fortfahren?`)) return;
      buchungen = gueltig;
      speichereBuchungen();
      aktualisiere();
    } catch {
      alert('Die Datei konnte nicht gelesen werden. Ist es eine Sicherung aus dieser App?');
    } finally {
      ereignis.target.value = '';
    }
  };
  leser.readAsText(datei);
}

function ladeBeispieldaten() {
  if (buchungen.length > 0 && !confirm('Beispieldaten werden zu deinen vorhandenen Daten HINZUGEFÜGT. Fortfahren?')) return;
  const jahr = new Date().getFullYear();
  const bisMonat = new Date().getMonth(); // 0-basiert
  const beispiel = [];
  const zufall = (min, max) => Math.round((min + Math.random() * (max - min)) * 100) / 100;
  for (let m = 0; m <= bisMonat; m++) {
    const mm = String(m + 1).padStart(2, '0');
    const add = (typ, tag, betrag, kategorie, beschreibung) => beispiel.push({
      id: neueId(), typ, datum: `${jahr}-${mm}-${String(tag).padStart(2, '0')}`, betrag, kategorie, beschreibung,
    });
    add('einnahme', 1, 2400, 'Gehalt', 'Monatsgehalt (Beispiel)');
    if (m % 3 === 0) add('einnahme', 15, zufall(150, 400), 'Nebenjob', 'Nachhilfe (Beispiel)');
    add('ausgabe', 3, 850, 'Wohnen', 'Miete (Beispiel)');
    add('ausgabe', 8, zufall(250, 380), 'Lebensmittel', 'Einkäufe (Beispiel)');
    add('ausgabe', 10, 49, 'Mobilität', 'Deutschlandticket (Beispiel)');
    add('ausgabe', 12, zufall(40, 180), 'Freizeit', 'Kino, Sport (Beispiel)');
    add('ausgabe', 18, zufall(30, 120), 'Restaurant & Café', 'Essen gehen (Beispiel)');
    add('ausgabe', 20, 17.99, 'Abos', 'Streaming (Beispiel)');
    add('ausgabe', 25, 300, 'Sparen & Investieren', 'ETF-Sparplan (Beispiel)');
  }
  buchungen = buchungen.concat(beispiel);
  speichereBuchungen();
  $('filter-jahr').value = String(jahr);
  aktualisiere();
}

function loescheAlles() {
  if (!confirm('ALLE Buchungen löschen? Das kann nicht rückgängig gemacht werden (außer mit einer Sicherung).')) return;
  buchungen = [];
  speichereBuchungen();
  aktualisiere();
}

// ---------------------------------------------------------------------
// Start
// ---------------------------------------------------------------------

$('eingabe-datum').value = heuteAlsText();
fuelleKategorien();

$('eingabe-typ').addEventListener('change', fuelleKategorien);
$('formular').addEventListener('submit', fuegeBuchungHinzu);
$('filter-jahr').addEventListener('change', aktualisiere);
$('filter-monat').addEventListener('change', aktualisiere);
$('knopf-export').addEventListener('click', exportiere);
$('eingabe-import').addEventListener('change', importiere);
$('knopf-beispiel').addEventListener('click', ladeBeispieldaten);
$('knopf-loeschen').addEventListener('click', loescheAlles);

aktualisiere();
