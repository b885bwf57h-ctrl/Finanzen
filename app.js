// =====================================================================
// Mein Finanzplaner – die gesamte Logik der App
//
// Daten werden im "localStorage" des Browsers gespeichert, also nur
// lokal auf diesem Rechner. Es wird nichts ins Internet geschickt.
//
// Datenmodell (Version 2):
//   posten:    Vermögen oder Schulden, z. B. Girokonto, Depot, Kredit
//              { id, art: "vermoegen"|"schuld", name, gruppe, anfangCent, anfangDatum }
//   buchungen: { id, typ, datum: "JJJJ-MM-TT", betragCent, beschreibung, ... }
//     typ "einnahme"/"ausgabe": kategorie, postenId (optional)
//     typ "umbuchung":          vonId, nachId  (z. B. Sparen, Tilgung)
//     typ "wertaenderung":      postenId; betragCent = Änderung (+/-)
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
const REITER = ['ueberblick', 'buchungen', 'posten', 'auswertung', 'daten'];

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

// Prüft und repariert Daten (aus dem Speicher oder einer Sicherungsdatei).
// Versteht Version 1 (nur eine Liste von Buchungen) und Version 2.
function bereinige(roh) {
  const quelle = Array.isArray(roh) ? { posten: [], buchungen: roh } : (roh || {});
  const posten = (Array.isArray(quelle.posten) ? quelle.posten : []).filter(istGueltigerPosten);
  const ids = new Set(posten.map((p) => p.id));
  const buchungen = (Array.isArray(quelle.buchungen) ? quelle.buchungen : [])
    .map(alteBuchungUmwandeln)
    .filter((b) => istGueltigeBuchung(b, ids))
    .map((b) => {
      // Einnahme/Ausgabe mit gelöschtem Posten: Verknüpfung entfernen
      if ((b.typ === 'einnahme' || b.typ === 'ausgabe') && !ids.has(b.postenId)) return { ...b, postenId: null };
      return b;
    });
  return { posten, buchungen };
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
  return { posten: [], buchungen: [] };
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

// Stand eines Postens am Ende des angegebenen Tages
function standAm(p, datum) {
  let stand = p.anfangDatum <= datum ? p.anfangCent : 0;
  for (const b of daten.buchungen) {
    if (b.datum <= datum) stand += wirkungAufPosten(b, p);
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
  return daten.buchungen.filter((b) => b.postenId === postenId || b.vonId === postenId || b.nachId === postenId).length;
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
      text: 'Trage unter „Buchungen“ deine ersten Einnahmen und Ausgaben ein oder lade unter „Daten“ Beispieldaten. Danach erscheinen hier Auswertungen und Tipps.' }];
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
    fuellung.style.background = ok ? 'var(--einnahme)' : 'var(--warnung)';
    return el('div', { class: 'balken-zeile' }, [
      el('div', { class: 'balken-kopf' }, [
        el('span', { text: `${z.name} (${z.hoechstens ? 'max.' : 'min.'} ${prozent(z.ziel)})` }),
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

// Balkendiagramm als SVG. abschnitte: [{ name, werte: [cent, ...] }]
// serien: [{ titel, klasse }] – klasse darf auch eine Funktion (wert -> klasse) sein
function zeichneBalkendiagramm(behaelter, abschnitte, serien) {
  const NS = 'http://www.w3.org/2000/svg';
  const breite = 720, hoehe = 240;
  const rand = { oben: 10, rechts: 10, unten: 28, links: 72 };
  const innenB = breite - rand.links - rand.rechts;
  const innenH = hoehe - rand.oben - rand.unten;

  const alleWerte = abschnitte.flatMap((a) => a.werte);
  let maximum = Math.max(0, ...alleWerte);
  const minimum = Math.min(0, ...alleWerte);
  if (maximum === minimum) maximum = 10000;
  const y = (wert) => rand.oben + ((maximum - wert) / (maximum - minimum)) * innenH;

  const svg = document.createElementNS(NS, 'svg');
  svg.setAttribute('viewBox', `0 0 ${breite} ${hoehe}`);
  svg.setAttribute('role', 'img');
  svg.setAttribute('aria-label', serien.map((s) => s.titel).join(' und '));

  const svgEl = (tag, attrs, text, eltern = svg) => {
    const e = document.createElementNS(NS, tag);
    for (const [k, v] of Object.entries(attrs)) e.setAttribute(k, v);
    if (text !== undefined) e.textContent = text;
    eltern.append(e);
    return e;
  };

  // Hilfslinien mit Beschriftung
  const linien = minimum < 0 ? [maximum, 0, minimum] : [maximum, maximum / 2, 0];
  for (const wert of linien) {
    const yy = y(wert);
    svgEl('line', { x1: rand.links, x2: breite - rand.rechts, y1: yy, y2: yy, class: wert === 0 ? 'nulllinie' : 'achse' });
    svgEl('text', { x: rand.links - 8, y: yy + 4, 'text-anchor': 'end', class: 'beschriftung' }, centZuKurztext(wert));
  }

  if (abschnitte.length === 0) {
    svgEl('text', { x: breite / 2, y: hoehe / 2, 'text-anchor': 'middle', class: 'beschriftung' }, 'Noch keine Daten');
  }

  const gruppeB = innenB / Math.max(abschnitte.length, 1);
  const balkenB = Math.min(24, (gruppeB * 0.7) / serien.length);

  abschnitte.forEach((a, i) => {
    const mitte = rand.links + gruppeB * i + gruppeB / 2;
    const start = mitte - (balkenB * serien.length + (serien.length - 1) * 2) / 2;
    a.werte.forEach((wert, s) => {
      const klasse = typeof serien[s].klasse === 'function' ? serien[s].klasse(wert) : serien[s].klasse;
      const r = svgEl('rect', {
        x: start + s * (balkenB + 2), y: Math.min(y(wert), y(0)),
        width: balkenB, height: Math.abs(y(wert) - y(0)), rx: 2, class: klasse,
      });
      svgEl('title', {}, `${a.name}: ${serien[s].titel} ${centZuText(wert)}`, r);
    });
    svgEl('text', { x: mitte, y: hoehe - 8, 'text-anchor': 'middle', class: 'beschriftung' }, a.name);
  });

  behaelter.replaceChildren(svg);
}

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

  zeichneBalkendiagramm($('diagramm-verlauf'),
    zeilen.map((z) => ({ name: z.name, werte: [z.ein, z.aus] })),
    [{ titel: 'Einnahmen', klasse: 'balken-einnahme' }, { titel: 'Ausgaben', klasse: 'balken-ausgabe' }]);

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

  const farbe = typ === 'einnahme' ? 'var(--einnahme)' : 'var(--ausgabe)';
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

  zeichneBalkendiagramm(behaelter,
    abschnitte.map((a) => ({ name: a.name, werte: [bilanzAm(a.stichtag).netto] })),
    [{ titel: 'Nettovermögen', klasse: (wert) => (wert >= 0 ? 'balken-einnahme' : 'balken-ausgabe') }]);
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
      el('td', {}, el('span', { class: 'art-marke', text: TYP_NAMEN[b.typ] })),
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
    alert(`„${p.name}“ wird in ${anzahl} Buchung(en) verwendet. Lösche zuerst diese Buchungen.`);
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

  daten.buchungen.push({ id: neueId(), ...buchung, beschreibung });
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
  const start = `${jahr}-01-01`;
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
  if (!confirm('ALLE Posten und Buchungen löschen? Das kann nicht rückgängig gemacht werden (außer mit einer Sicherung).')) return;
  daten = { posten: [], buchungen: [] };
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
}

// Adresse (#/ oder #/finanzen/<reiter>) entscheidet, was angezeigt wird.
// So funktioniert auch der Zurück-Knopf des Browsers.
function zeigeAnsicht() {
  const [bereich, reiter] = location.hash.replace(/^#\/?/, '').split('/');
  const inFinanzen = bereich === 'finanzen';
  $('ansicht-menue').hidden = inFinanzen;
  $('ansicht-finanzen').hidden = !inFinanzen;

  if (inFinanzen) {
    const aktiv = REITER.includes(reiter) ? reiter : 'ueberblick';
    document.querySelectorAll('[data-reiter]').forEach((k) => k.setAttribute('aria-selected', String(k.dataset.reiter === aktiv)));
    document.querySelectorAll('[data-reiter-inhalt]').forEach((b) => { b.hidden = b.dataset.reiterInhalt !== aktiv; });
    document.title = 'Finanzübersicht – Mein Finanzplaner';
  } else {
    document.title = 'Mein Finanzplaner';
  }
  aktualisiere();
  window.scrollTo(0, 0);
}

// ---------------------------------------------------------------------
// Start
// ---------------------------------------------------------------------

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
  knopf.addEventListener('click', () => { location.hash = `#/finanzen/${knopf.dataset.reiter}`; });
});
window.addEventListener('hashchange', zeigeAnsicht);

zeigeAnsicht();
