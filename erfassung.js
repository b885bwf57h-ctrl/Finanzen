// =====================================================================
// Schnellerfassung: Schnelleingabe-Zeile, Liste einfügen,
// Schnellstart-Fragebogen und wiederkehrende Buchungen.
// Nutzt Hilfsfunktionen aus app.js (textZuCent, centZuText, el, $ …).
// =====================================================================

'use strict';

// ---------------------------------------------------------------------
// Datums-Hilfen
// ---------------------------------------------------------------------

function alsIso(d) {
  return `${d.getFullYear()}-${zweistellig(d.getMonth() + 1)}-${zweistellig(d.getDate())}`;
}

// "2026-03-31" + 1 -> "2026-04-01" (rechnet mit lokalem Datum, nicht UTC)
function addiereTage(iso, tage) {
  const [j, m, t] = iso.split('-').map(Number);
  return alsIso(new Date(j, m - 1, t + tage));
}

function istEchtesDatum(jahr, monat, tag) {
  return monat >= 1 && monat <= 12 && tag >= 1 && tag <= new Date(jahr, monat, 0).getDate();
}

// ---------------------------------------------------------------------
// Wiederkehrende Buchungen
// Vorlage: { id, typ, betragCent, kategorie?, postenId?, vonId?, nachId?, beschreibung,
//            rhythmus: 1|3|12 (Monate), tag: 1–31, start, ende|null, erzeugtBis }
// ---------------------------------------------------------------------

const RHYTHMUS_NAMEN = { 1: 'monatlich', 3: 'vierteljährlich', 12: 'jährlich' };

// k-ter Termin einer Vorlage (k = 0, 1, 2 …); Tag 31 wird in kurzen Monaten zum Monatsletzten
function terminNummer(v, k) {
  const [startJahr, startMonat] = v.start.split('-').map(Number);
  const index = startJahr * 12 + (startMonat - 1) + k * v.rhythmus;
  const jahr = Math.floor(index / 12);
  const monat = (index % 12) + 1;
  const tag = Math.min(v.tag, new Date(jahr, monat, 0).getDate());
  return `${jahr}-${zweistellig(monat)}-${zweistellig(tag)}`;
}

// Alle Termine nach "nachDatum" bis einschließlich "bisDatum"
function termineZwischen(v, nachDatum, bisDatum) {
  const termine = [];
  for (let k = 0; k < 2400; k++) {
    const termin = terminNummer(v, k);
    if (termin > bisDatum || (v.ende && termin > v.ende)) break;
    if (termin > nachDatum && termin >= v.start) termine.push(termin);
  }
  return termine;
}

function naechsterTermin(v) {
  const ab = v.erzeugtBis > heuteAlsText() ? v.erzeugtBis : heuteAlsText();
  const [termin] = termineZwischen(v, ab, '9999-12-31');
  return termin || null;
}

function buchungAusVorlage(v, datum) {
  const b = { id: neueId(), typ: v.typ, datum, betragCent: v.betragCent, beschreibung: v.beschreibung, vorlageId: v.id };
  if (v.typ === 'umbuchung') { b.vonId = v.vonId; b.nachId = v.nachId; } else { b.kategorie = v.kategorie; b.postenId = v.postenId || null; }
  return b;
}

// Trägt alle fälligen Termine bis heute ein. Liefert die Anzahl neuer Buchungen.
function erzeugeFaelligeBuchungen(nurVorlage = null) {
  const heute = heuteAlsText();
  let anzahl = 0;
  for (const v of daten.wiederkehrend) {
    if (nurVorlage && v !== nurVorlage) continue;
    for (const datum of termineZwischen(v, v.erzeugtBis, heute)) {
      daten.buchungen.push(buchungAusVorlage(v, datum));
      anzahl++;
    }
    if (heute > v.erzeugtBis) v.erzeugtBis = heute;
  }
  return anzahl;
}

// Legt eine Vorlage an; der erste Termin ist "buchung.datum"
function erstelleVorlage(buchung, rhythmus, ende) {
  const v = {
    id: neueId(), typ: buchung.typ, betragCent: buchung.betragCent, beschreibung: buchung.beschreibung || '',
    rhythmus, tag: Number(buchung.datum.slice(8, 10)), start: buchung.datum, ende: ende || null,
    erzeugtBis: addiereTage(buchung.datum, -1),
  };
  if (buchung.typ === 'umbuchung') { v.vonId = buchung.vonId; v.nachId = buchung.nachId; } else { v.kategorie = buchung.kategorie; v.postenId = buchung.postenId || null; }
  daten.wiederkehrend.push(v);
  erzeugeFaelligeBuchungen(v);
  return v;
}

function zeigeWiederkehrende() {
  const tabelle = $('tabelle-wiederkehrend');
  if (daten.wiederkehrend.length === 0) {
    tabelle.replaceChildren(el('tbody', {}, el('tr', {}, el('td', { class: 'leer',
      text: 'Noch keine. Setze beim Eintragen einer Buchung den Haken „Wiederholen“ – z. B. für Miete, Gehalt oder Sparplan.' }))));
    return;
  }
  const kopf = el('tr', {}, ['Was', 'Art', 'Rhythmus', 'Nächster Termin'].map((t) => el('th', { text: t }))
    .concat([el('th', { class: 'zahl', text: 'Betrag' }), el('th', { text: '' })]));
  const zeilen = daten.wiederkehrend.map((v) => {
    const was = v.typ === 'umbuchung'
      ? `${postenName(v.vonId)} → ${postenName(v.nachId)}`
      : `${v.kategorie}${v.postenId ? ` (${postenName(v.postenId)})` : ''}`;
    const naechster = naechsterTermin(v);
    const knopf = el('button', { type: 'button', class: 'knopf-klein knopf-gefahr', text: 'Beenden' });
    knopf.addEventListener('click', () => loescheVorlage(v.id));
    return el('tr', {}, [
      el('td', { class: 'umbruch' }, [el('div', { text: was }), v.beschreibung ? el('div', { class: 'hinweis', style: 'margin:0', text: v.beschreibung }) : null]),
      el('td', {}, el('span', { class: 'art-marke', text: TYP_NAMEN[v.typ] })),
      el('td', { text: `${RHYTHMUS_NAMEN[v.rhythmus]} am ${v.tag}.${v.ende ? ` bis ${datumDeutsch(v.ende)}` : ''}` }),
      el('td', { text: naechster ? datumDeutsch(naechster) : 'beendet' }),
      el('td', { class: `zahl ${v.typ === 'einnahme' ? 'positiv' : v.typ === 'ausgabe' ? 'negativ' : ''}`, text: centZuText(v.betragCent) }),
      el('td', { class: 'aktionen' }, knopf),
    ]);
  });
  tabelle.replaceChildren(el('thead', {}, kopf), el('tbody', {}, zeilen));
}

function loescheVorlage(id) {
  if (!confirm('Diese wiederkehrende Buchung beenden? Bereits eingetragene Buchungen bleiben erhalten.')) return;
  daten.wiederkehrend = daten.wiederkehrend.filter((v) => v.id !== id);
  speichere();
  aktualisiere();
}

// ---------------------------------------------------------------------
// Texterkennung für Schnelleingabe und Liste
// ---------------------------------------------------------------------

// Wörter, an denen eine Kategorie erkannt wird (klein geschrieben)
const SYNONYME = {
  ausgabe: {
    'Wohnen': ['miete', 'nebenkosten', 'strom', 'gas', 'heizung', 'wohnung', 'wasser', 'rundfunk'],
    'Lebensmittel': ['einkauf', 'einkaufen', 'supermarkt', 'lebensmittel', 'aldi', 'lidl', 'rewe', 'edeka', 'penny', 'netto', 'kaufland', 'bäcker', 'baecker', 'drogerie', 'dm', 'rossmann'],
    'Mobilität': ['tanken', 'benzin', 'diesel', 'sprit', 'bahn', 'bus', 'ticket', 'auto', 'parken', 'taxi', 'fahrrad', 'werkstatt'],
    'Versicherungen': ['versicherung', 'haftpflicht', 'hausrat', 'kfz'],
    'Gesundheit': ['arzt', 'apotheke', 'medikamente', 'zahnarzt', 'brille', 'physio'],
    'Bildung': ['buch', 'bücher', 'kurs', 'schule', 'uni', 'studium', 'seminar'],
    'Kreditzinsen & Gebühren': ['zinsen', 'gebühr', 'gebühren', 'kontogebühr', 'dispozinsen'],
    'Freizeit': ['kino', 'sport', 'fitness', 'gym', 'hobby', 'urlaub', 'konzert', 'reise', 'spiel', 'verein'],
    'Restaurant & Café': ['restaurant', 'café', 'cafe', 'kaffee', 'pizza', 'döner', 'imbiss', 'essen', 'lieferando', 'mensa', 'bar', 'kneipe'],
    'Abos': ['abo', 'netflix', 'spotify', 'streaming', 'handy', 'handyvertrag', 'internet', 'zeitung', 'disney', 'prime'],
    'Kleidung': ['kleidung', 'schuhe', 'klamotten', 'jacke', 'hose', 'shirt'],
    'Sonstiges': ['sonstiges', 'geschenk'],
  },
  einnahme: {
    'Gehalt': ['gehalt', 'lohn', 'gehaltszahlung', 'ausbildungsvergütung'],
    'Nebenjob': ['nebenjob', 'minijob', 'nachhilfe', 'freelance', 'babysitten'],
    'Geschenke': ['geschenk', 'geschenke', 'taschengeld'],
    'Zinsen & Dividenden': ['zinsen', 'dividende', 'dividenden', 'ausschüttung'],
    'Rückerstattung': ['erstattung', 'rückerstattung', 'rückzahlung', 'steuererstattung', 'pfand'],
    'Sonstiges': ['sonstiges', 'verkauf', 'kindergeld', 'bafög', 'wohngeld'],
  },
};

function erkenneKategorie(wort, typ) {
  const w = wort.toLowerCase().replace(/[.,:;!?()"]/g, '');
  if (w.length < 2) return null;
  // 1. Kategoriename beginnt mit dem Wort ("lebensm" -> Lebensmittel)
  if (w.length >= 3) {
    const direkt = KATEGORIEN[typ].find((k) => k.toLowerCase().startsWith(w));
    if (direkt) return direkt;
  }
  // 2. bekanntes Wort ("rewe" -> Lebensmittel), auch in zusammengesetzten Wörtern ("wocheneinkauf")
  for (const [kategorie, woerter] of Object.entries(SYNONYME[typ])) {
    if (woerter.some((s) => s === w || (s.length >= 5 && w.includes(s)))) return kategorie;
  }
  return null;
}

function findePostenNachText(text) {
  const t = text.toLowerCase().trim();
  if (!t) return null;
  return daten.posten.find((p) => p.name.toLowerCase().startsWith(t))
    || daten.posten.find((p) => p.name.toLowerCase().split(/[\s()\-/]+/).some((wort) => wort.startsWith(t)))
    || daten.posten.find((p) => p.name.toLowerCase().includes(t))
    || null;
}

// Erkennt Datumsangaben: heute, gestern, vorgestern, 12.3., 12.03.26, 12.03.2026, 2026-03-12
function leseDatumWort(wort) {
  const w = wort.toLowerCase();
  const heute = heuteAlsText();
  if (w === 'heute') return heute;
  if (w === 'gestern') return addiereTage(heute, -1);
  if (w === 'vorgestern') return addiereTage(heute, -2);
  let treffer = w.match(/^(\d{4})-(\d{2})-(\d{2})$/);
  if (treffer) {
    const [, j, m, t] = treffer.map(Number);
    return istEchtesDatum(j, m, t) ? w : null;
  }
  treffer = w.match(/^(\d{1,2})\.(\d{1,2})\.(\d{2}|\d{4})?$/);
  if (!treffer) return null;
  const tag = Number(treffer[1]);
  const monat = Number(treffer[2]);
  let jahr = treffer[3] ? Number(treffer[3]) : Number(heute.slice(0, 4));
  if (treffer[3] && treffer[3].length === 2) jahr += 2000;
  if (!istEchtesDatum(jahr, monat, tag)) return null;
  let iso = `${jahr}-${zweistellig(monat)}-${zweistellig(tag)}`;
  if (!treffer[3] && iso > heute) iso = `${jahr - 1}${iso.slice(4)}`; // "24.12." im Januar = letztes Jahr
  return iso;
}

// Datenschutz: IBAN-ähnliche Zeichenfolgen aus eingefügten Texten entfernen
function entferneIban(text) {
  return text.replace(/\b[A-Z]{2}\d{2}(?: ?[A-Z0-9]{4}){3,7}(?: ?[A-Z0-9]{1,4})?\b/g, '[IBAN entfernt]');
}

// Liest eine Zeile wie "54,20 Lebensmittel Wocheneinkauf @giro gestern"
// oder "+2400 Gehalt" oder "200 giro > tagesgeld Sparen".
// Liefert { buchung, fehler }.
function leseZeile(text, standardTyp = 'ausgabe') {
  const normalisiert = text.trim().replace(/\s*(->|→|>)\s*/g, ' > ');
  if (!normalisiert) return null;
  const woerter = normalisiert.split(/\s+/);

  let datum = null, betragCent = null, vorzeichen = '', posten = null;
  const rest = [];
  for (const wort of woerter) {
    if (!datum && leseDatumWort(wort)) { datum = leseDatumWort(wort); continue; }
    if (betragCent === null && /^[+-]?\d/.test(wort)) {
      const ohne = wort.replace(/^[+-]/, '');
      const cent = textZuCent(ohne);
      if (cent !== null && cent > 0) { betragCent = cent; vorzeichen = wort[0] === '+' || wort[0] === '-' ? wort[0] : ''; continue; }
    }
    if (wort.startsWith('@') && wort.length > 1) { posten = findePostenNachText(wort.slice(1)); if (posten) continue; }
    rest.push(wort);
  }
  datum = datum || heuteAlsText();
  if (betragCent === null) return { fehler: 'Kein Betrag erkannt (z. B. „12,50“).' };

  // Umbuchung: "von > nach"
  const pfeil = rest.indexOf('>');
  if (pfeil !== -1) {
    const von = findePostenNachText(rest.slice(0, pfeil).join(' '));
    let nach = null, beschreibungsTeile = [];
    const rechts = rest.slice(pfeil + 1);
    for (let i = rechts.length; i >= 1 && !nach; i--) {
      nach = findePostenNachText(rechts.slice(0, i).join(' '));
      if (nach) beschreibungsTeile = rechts.slice(i);
    }
    if (!von || !nach) return { fehler: 'Umbuchung: Posten vor oder nach „>“ nicht gefunden.' };
    if (von.id === nach.id) return { fehler: 'Umbuchung: „Von“ und „Nach“ sind derselbe Posten.' };
    return { buchung: { typ: 'umbuchung', datum, betragCent, vonId: von.id, nachId: nach.id, beschreibung: entferneIban(beschreibungsTeile.join(' ')).slice(0, 120) } };
  }

  // Einnahme oder Ausgabe? Vorzeichen entscheidet, sonst die erkannte Kategorie, sonst der Standard
  let typ = vorzeichen === '+' ? 'einnahme' : vorzeichen === '-' ? 'ausgabe' : null;
  let kategorie = null, kategorieWort = -1;
  for (let i = 0; i < rest.length && !kategorie; i++) {
    if (typ) {
      kategorie = erkenneKategorie(rest[i], typ);
    } else {
      const alsAusgabe = erkenneKategorie(rest[i], 'ausgabe');
      const alsEinnahme = erkenneKategorie(rest[i], 'einnahme');
      if (alsEinnahme && (!alsAusgabe || standardTyp === 'einnahme')) { typ = 'einnahme'; kategorie = alsEinnahme; }
      else if (alsAusgabe) { typ = 'ausgabe'; kategorie = alsAusgabe; }
    }
    if (kategorie) kategorieWort = i;
  }
  typ = typ || standardTyp;
  // Das erkannte Wort bleibt in der Beschreibung, außer es ist genau der Kategoriename
  const beschreibung = rest.filter((w, i) => !(i === kategorieWort && kategorie.toLowerCase().startsWith(w.toLowerCase()))).join(' ');
  return {
    buchung: {
      typ, datum, betragCent, kategorie: kategorie || 'Sonstiges',
      postenId: posten ? posten.id : null, beschreibung: entferneIban(beschreibung).slice(0, 120),
    },
  };
}

// Zeile aus Excel/Tabelle (Tab- oder Semikolon-getrennt) oder freie Zeile
function leseListenZeile(zeile, standardTyp) {
  if (!/[\t;]/.test(zeile)) return leseZeile(zeile, standardTyp);
  const zellen = zeile.split(/\t|;/).map((z) => z.trim().replace(/^"|"$/g, '')).filter(Boolean);
  let datum = null, betrag = null;
  const text = [];
  for (const z of zellen) if (!datum && leseDatumWort(z)) datum = z;
  for (let i = zellen.length - 1; i >= 0 && betrag === null; i--) {
    const z = zellen[i].replace(/\s?(€|EUR)$/i, '');
    if (z !== datum && textZuCent(z.replace(/^[+-]/, '')) !== null && /\d/.test(z)) betrag = zellen[i];
  }
  for (const z of zellen) if (z !== datum && z !== betrag) text.push(z.replace(/[>@]/g, ' '));
  if (betrag === null) return { fehler: 'Kein Betrag gefunden.' };
  const betragText = betrag.replace(/\s?(€|EUR)$/i, '').replace(/\s/g, '');
  return leseZeile(`${betragText} ${datum ? (leseDatumWort(datum) || '') : ''} ${text.join(' ')}`, standardTyp);
}

function beschreibeBuchung(b) {
  const teile = [TYP_NAMEN[b.typ], centZuText(b.betragCent)];
  if (b.typ === 'umbuchung') teile.push(`${postenName(b.vonId)} → ${postenName(b.nachId)}`);
  else teile.push(b.kategorie);
  teile.push(datumDeutsch(b.datum));
  if (b.postenId) teile.push(`${b.typ === 'einnahme' ? 'auf' : 'von'} ${postenName(b.postenId)}`);
  if (b.beschreibung) teile.push(`„${b.beschreibung}“`);
  return teile.join(' · ');
}

// ---------------------------------------------------------------------
// Schnelleingabe-Zeile
// ---------------------------------------------------------------------

function zeigeSchnellVorschau() {
  const text = $('schnell-eingabe').value;
  const vorschau = $('schnell-vorschau');
  const ergebnis = leseZeile(text);
  if (!ergebnis) { vorschau.textContent = ''; vorschau.className = 'schnell-vorschau'; return; }
  vorschau.textContent = ergebnis.fehler ? ergebnis.fehler : `→ ${beschreibeBuchung(ergebnis.buchung)}`;
  vorschau.className = `schnell-vorschau ${ergebnis.fehler ? 'fehler' : 'ok'}`;
}

function speichereSchnelleingabe(ereignis) {
  ereignis.preventDefault();
  const ergebnis = leseZeile($('schnell-eingabe').value);
  if (!ergebnis || ergebnis.fehler) { zeigeSchnellVorschau(); return; }
  daten.buchungen.push({ id: neueId(), ...ergebnis.buchung });
  speichere();
  $('schnell-eingabe').value = '';
  $('schnell-vorschau').textContent = `✓ Gespeichert: ${beschreibeBuchung(ergebnis.buchung)}`;
  $('schnell-vorschau').className = 'schnell-vorschau ok';
  aktualisiere();
  $('schnell-eingabe').focus();
}

// ---------------------------------------------------------------------
// Liste einfügen
// ---------------------------------------------------------------------

let listenErgebnis = [];

function zeigeListenVorschau() {
  const standardTyp = $('liste-standardtyp').value;
  const standardPosten = $('liste-posten').value || null;
  const zeilen = $('liste-text').value.split('\n').map((z) => z.trim()).filter(Boolean);
  listenErgebnis = zeilen.map((zeile) => {
    const e = leseListenZeile(zeile, standardTyp) || { fehler: 'Leer' };
    if (e.buchung && e.buchung.typ !== 'umbuchung' && !e.buchung.postenId && standardPosten) e.buchung.postenId = standardPosten;
    return { zeile, ...e, uebernehmen: !e.fehler };
  });

  const tabelle = $('liste-vorschau');
  if (listenErgebnis.length === 0) {
    tabelle.replaceChildren();
    $('liste-uebernehmen').disabled = true;
    $('liste-uebernehmen').textContent = 'Übernehmen';
    return;
  }
  const kopf = el('tr', {}, ['', 'Datum', 'Art', 'Kategorie', 'Beschreibung'].map((t) => el('th', { text: t }))
    .concat(el('th', { class: 'zahl', text: 'Betrag' })));
  const koerper = listenErgebnis.map((e, i) => {
    if (e.fehler) {
      return el('tr', { class: 'zeile-fehler' }, [el('td', { text: '✗' }), el('td', { class: 'umbruch', colspan: '5', text: `${e.fehler} – „${e.zeile.slice(0, 80)}“` })]);
    }
    const haken = el('input', { type: 'checkbox', 'aria-label': 'Zeile übernehmen' });
    haken.checked = true;
    haken.addEventListener('change', () => { listenErgebnis[i].uebernehmen = haken.checked; aktualisiereListenKnopf(); });
    const b = e.buchung;
    return el('tr', {}, [
      el('td', {}, haken),
      el('td', { text: datumDeutsch(b.datum) }),
      el('td', {}, el('span', { class: 'art-marke', text: TYP_NAMEN[b.typ] })),
      el('td', { text: b.typ === 'umbuchung' ? `${postenName(b.vonId)} → ${postenName(b.nachId)}` : b.kategorie }),
      el('td', { class: 'umbruch', text: b.beschreibung }),
      el('td', { class: `zahl ${b.typ === 'einnahme' ? 'positiv' : b.typ === 'ausgabe' ? 'negativ' : ''}`, text: centZuText(b.betragCent) }),
    ]);
  });
  tabelle.replaceChildren(el('thead', {}, kopf), el('tbody', {}, koerper));
  aktualisiereListenKnopf();
}

function aktualisiereListenKnopf() {
  const anzahl = listenErgebnis.filter((e) => e.uebernehmen && e.buchung).length;
  $('liste-uebernehmen').disabled = anzahl === 0;
  $('liste-uebernehmen').textContent = `${anzahl} Buchung${anzahl === 1 ? '' : 'en'} übernehmen`;
}

function uebernimmListe() {
  const neu = listenErgebnis.filter((e) => e.uebernehmen && e.buchung).map((e) => ({ id: neueId(), ...e.buchung }));
  if (neu.length === 0) return;
  daten.buchungen.push(...neu);
  speichere();
  $('liste-text').value = '';
  zeigeListenVorschau();
  $('liste-meldung').textContent = `✓ ${neu.length} Buchungen übernommen.`;
  aktualisiere();
}

// ---------------------------------------------------------------------
// Schnellstart-Fragebogen
// ---------------------------------------------------------------------

const SCHNELLSTART = [
  {
    titel: 'Einnahmen pro Monat (netto)',
    hinweis: 'Werden jeden Monat automatisch eingetragen.',
    felder: [
      { id: 'gehalt', label: 'Gehalt / Lohn', art: 'fest', typ: 'einnahme', kategorie: 'Gehalt', tag: 'gehaltstag' },
      { id: 'weitere', label: 'Weitere regelmäßige Einnahmen (Nebenjob, Kindergeld …)', art: 'fest', typ: 'einnahme', kategorie: 'Nebenjob', tag: 'gehaltstag' },
    ],
  },
  {
    titel: 'Feste Kosten pro Monat',
    hinweis: 'Werden jeden Monat automatisch vom Girokonto eingetragen.',
    felder: [
      { id: 'wohnen', label: 'Miete inkl. Nebenkosten & Strom', art: 'fest', typ: 'ausgabe', kategorie: 'Wohnen', tag: 3 },
      { id: 'versicherungen', label: 'Versicherungen', art: 'fest', typ: 'ausgabe', kategorie: 'Versicherungen', tag: 5 },
      { id: 'mobilitaet', label: 'Mobilität (Ticket, Auto-Fixkosten)', art: 'fest', typ: 'ausgabe', kategorie: 'Mobilität', tag: 10 },
      { id: 'abos', label: 'Abos & Verträge (Handy, Streaming …)', art: 'fest', typ: 'ausgabe', kategorie: 'Abos', tag: 20 },
    ],
  },
  {
    titel: 'Schwankende Ausgaben – grobe Schätzung pro Monat',
    hinweis: 'Nur als Schätzung für die vergangenen Monate. Künftig trägst du sie per Schnelleingabe ein – sonst würde doppelt gezählt.',
    felder: [
      { id: 'lebensmittel', label: 'Lebensmittel & Drogerie', art: 'schaetzung', typ: 'ausgabe', kategorie: 'Lebensmittel' },
      { id: 'freizeit', label: 'Freizeit & Hobbys', art: 'schaetzung', typ: 'ausgabe', kategorie: 'Freizeit' },
      { id: 'restaurant', label: 'Restaurant, Café, Lieferdienst', art: 'schaetzung', typ: 'ausgabe', kategorie: 'Restaurant & Café' },
      { id: 'kleidung', label: 'Kleidung', art: 'schaetzung', typ: 'ausgabe', kategorie: 'Kleidung' },
      { id: 'sonstiges', label: 'Sonstiges', art: 'schaetzung', typ: 'ausgabe', kategorie: 'Sonstiges' },
    ],
  },
  {
    titel: 'Was du heute besitzt',
    hinweis: 'Aktuelle Stände. Daraus werden Posten für deine Bilanz.',
    felder: [
      { id: 'giro', label: 'Girokonto', art: 'posten', postenArt: 'vermoegen', gruppe: 'Girokonto & Bargeld', name: 'Girokonto' },
      { id: 'tagesgeld', label: 'Tagesgeld / Sparkonto', art: 'posten', postenArt: 'vermoegen', gruppe: 'Tagesgeld & Sparkonto', name: 'Tagesgeld' },
      { id: 'depot', label: 'Depot / Wertpapiere', art: 'posten', postenArt: 'vermoegen', gruppe: 'Wertpapiere & Depot', name: 'Depot' },
      { id: 'altersvorsorge', label: 'Altersvorsorge (aktueller Wert)', art: 'posten', postenArt: 'vermoegen', gruppe: 'Altersvorsorge', name: 'Altersvorsorge' },
      { id: 'sachwerte', label: 'Sachwerte (z. B. Auto, geschätzt)', art: 'posten', postenArt: 'vermoegen', gruppe: 'Sachwerte', name: 'Sachwerte' },
    ],
  },
  {
    titel: 'Was du heute schuldest',
    felder: [
      { id: 'dispo', label: 'Dispo / Kreditkarte (offen)', art: 'posten', postenArt: 'schuld', gruppe: 'Dispo & Kreditkarte', name: 'Dispo / Kreditkarte' },
      { id: 'ratenkredit', label: 'Ratenkredit (noch offen)', art: 'posten', postenArt: 'schuld', gruppe: 'Ratenkredit', name: 'Ratenkredit' },
      { id: 'studienkredit', label: 'Studienkredit / BAföG (noch offen)', art: 'posten', postenArt: 'schuld', gruppe: 'Studienkredit & BAföG', name: 'Studienkredit / BAföG' },
    ],
  },
  {
    titel: 'Monatlich sparen und tilgen',
    hinweis: 'Umbuchungen vom Girokonto – sie zählen nicht als Ausgabe, weil das Geld dir weiter gehört bzw. Schulden sinken.',
    felder: [
      { id: 'spar_tagesgeld', label: 'Sparrate aufs Tagesgeld', art: 'umbuchung', nach: 'tagesgeld', tag: 'gehaltstag' },
      { id: 'spar_depot', label: 'Sparplan ins Depot', art: 'umbuchung', nach: 'depot', tag: 'gehaltstag' },
      { id: 'rate_kredit', label: 'Kreditrate (Tilgungsanteil)', art: 'umbuchung', nach: 'ratenkredit', tag: 'gehaltstag' },
    ],
  },
];

const alleSchnellstartFelder = () => SCHNELLSTART.flatMap((g) => g.felder);

function baueSchnellstartFormular() {
  const behaelter = $('schnellstart-felder');
  behaelter.replaceChildren(...SCHNELLSTART.map((gruppe) => el('fieldset', { class: 'feldgruppe' }, [
    el('legend', { text: gruppe.titel }),
    gruppe.hinweis ? el('p', { class: 'hinweis', text: gruppe.hinweis }) : null,
    el('div', { class: 'formular' }, gruppe.felder.map((f) => el('label', {}, [
      f.label,
      el('input', { type: 'text', id: `ss-${f.id}`, inputmode: 'decimal', placeholder: '0,00' }),
    ]))),
  ])));
}

function fuehreSchnellstartAus(ereignis) {
  ereignis.preventDefault();
  const fehler = $('schnellstart-fehler');
  const heute = heuteAlsText();

  // Eingaben lesen und prüfen
  const werte = {};
  const ungueltig = [];
  for (const f of alleSchnellstartFelder()) {
    const text = $(`ss-${f.id}`).value.trim();
    const cent = text === '' ? 0 : textZuCent(text);
    if (cent === null || cent < 0) ungueltig.push(f.label); else werte[f.id] = cent;
  }
  if (ungueltig.length) { fehler.textContent = `Bitte prüfe diese Felder: ${ungueltig.join(', ')}.`; fehler.hidden = false; return; }
  const gehaltstag = Math.min(28, Math.max(1, Number($('ss-gehaltstag').value) || 1));
  const rueckwirkend = Number($('ss-rueckwirkend').value);
  const automatisch = $('ss-automatisch').checked;
  if (Object.values(werte).every((w) => w === 0)) { fehler.textContent = 'Bitte trage mindestens einen Betrag ein.'; fehler.hidden = false; return; }
  fehler.hidden = true;

  if ((daten.posten.length || daten.buchungen.length)
    && !confirm('Du hast schon Daten. Der Schnellstart fügt neue Posten und Buchungen HINZU. Fortfahren?')) return;

  // 1. Posten anlegen (Girokonto immer, weil darüber alles läuft)
  const neuePosten = {};
  const brauchtPosten = (id) => werte[id] > 0 || alleSchnellstartFelder().some((f) => f.nach === id && werte[f.id] > 0);
  for (const f of alleSchnellstartFelder().filter((x) => x.art === 'posten')) {
    if (f.id === 'giro' || brauchtPosten(f.id)) {
      neuePosten[f.id] = { id: neueId(), art: f.postenArt, name: f.name, gruppe: f.gruppe, anfangCent: werte[f.id], anfangDatum: heute };
      daten.posten.push(neuePosten[f.id]);
    }
  }
  const giro = neuePosten.giro.id;

  // 2. Feste Beträge und Umbuchungen: wiederkehrend und/oder rückwirkend
  //    Rückwirkende Buchungen liegen vor dem Stichtag der Posten und ändern die Kontostände nicht.
  const vorBuchungen = daten.buchungen.length;
  const monateZurueck = vorherigeMonate(heute.slice(0, 7), rueckwirkend).reverse();
  let vorlagen = 0;
  for (const f of alleSchnellstartFelder().filter((x) => (x.art === 'fest' || x.art === 'umbuchung') && werte[x.id] > 0)) {
    const tag = f.tag === 'gehaltstag' ? gehaltstag : f.tag;
    const basis = f.art === 'umbuchung'
      ? { typ: 'umbuchung', betragCent: werte[f.id], vonId: giro, nachId: neuePosten[f.nach].id, beschreibung: `${f.label} (Schnellstart)` }
      : { typ: f.typ, betragCent: werte[f.id], kategorie: f.kategorie, postenId: giro, beschreibung: `${f.label} (Schnellstart)` };
    if (automatisch) {
      let start;
      if (monateZurueck.length) {
        start = `${monateZurueck[0]}-${zweistellig(tag)}`;           // ab dem ersten rückwirkenden Monat
      } else {
        const diesenMonat = `${heute.slice(0, 7)}-${zweistellig(tag)}`; // nächster Termin nach heute
        start = diesenMonat > heute ? diesenMonat : terminNummer({ start: `${heute.slice(0, 7)}-01`, rhythmus: 1, tag }, 1);
      }
      erstelleVorlage({ ...basis, datum: start }, 1, null);
      vorlagen++;
    } else {
      for (const monat of monateZurueck) daten.buchungen.push({ id: neueId(), ...basis, datum: `${monat}-${zweistellig(Math.min(tag, 28))}` });
    }
  }

  // 3. Schwankende Ausgaben nur als Schätzung für vergangene Monate
  for (const f of alleSchnellstartFelder().filter((x) => x.art === 'schaetzung' && werte[x.id] > 0)) {
    for (const monat of monateZurueck) {
      daten.buchungen.push({ id: neueId(), typ: 'ausgabe', datum: `${monat}-15`, betragCent: werte[f.id], kategorie: f.kategorie, postenId: giro, beschreibung: `${f.label} (Schätzung)` });
    }
  }

  speichere();
  const anzahlBuchungen = daten.buchungen.length - vorBuchungen;
  $('schnellstart-formular').reset();
  alert(`Fertig! Angelegt: ${Object.keys(neuePosten).length} Posten, ${vorlagen} wiederkehrende Buchungen und ${anzahlBuchungen} Buchungen.`);
  $('filter-jahr').value = 'alle';
  location.hash = '#/finanzen/ueberblick';
  aktualisiere();
}

// ---------------------------------------------------------------------
// Start
// ---------------------------------------------------------------------

function starteErfassung() {
  $('schnell-eingabe').addEventListener('input', zeigeSchnellVorschau);
  $('schnell-formular').addEventListener('submit', speichereSchnelleingabe);

  $('liste-text').addEventListener('input', () => { $('liste-meldung').textContent = ''; zeigeListenVorschau(); });
  $('liste-standardtyp').addEventListener('change', zeigeListenVorschau);
  $('liste-posten').addEventListener('change', zeigeListenVorschau);
  $('liste-uebernehmen').addEventListener('click', uebernimmListe);
  $('liste-oeffnen').addEventListener('toggle', () => fuellePostenAuswahl($('liste-posten'), '– kein Posten –'));

  $('eingabe-wiederholen').addEventListener('change', () => { $('wiederholen-optionen').hidden = !$('eingabe-wiederholen').checked; });

  baueSchnellstartFormular();
  $('schnellstart-formular').addEventListener('submit', fuehreSchnellstartAus);
}
