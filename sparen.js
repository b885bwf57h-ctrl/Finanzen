// =====================================================================
// Bereich „Sparen“: Sparquote, Spar- und Investitionsrechner,
// Inflationsszenarien. Rechnet nominal (in Euro) und real (in heutiger
// Kaufkraft). Nutzt app.js (Geld-Hilfen, daten, el, $) und inflationsdaten.js.
//
// Begriffe (ausführlich im Reiter „Wissen“):
//   nominal  = Euro-Betrag, wie er auf dem Konto steht
//   real     = Betrag in heutiger Kaufkraft (nominal ÷ Preisanstieg)
//   Barwert  = was ein künftiger Betrag heute wert ist (abgezinst)
//   Kapitalwert = Summe aller Barwerte inkl. Anfangsausgabe
// Geldbeträge sind ganze Cent; Zinsen werden je Periode auf Cent gerundet.
// =====================================================================

'use strict';

const SPAR_GRUPPEN = new Set(['Tagesgeld & Sparkonto', 'Wertpapiere & Depot', 'Altersvorsorge']);
const KONTEN_GRUPPEN = new Set(['Girokonto & Bargeld', ...SPAR_GRUPPEN]);

// ---------------------------------------------------------------------
// Zahlen-Hilfen
// ---------------------------------------------------------------------

const zahlText = (x, nachkomma = 1) => x.toLocaleString('de-DE', { minimumFractionDigits: nachkomma, maximumFractionDigits: nachkomma });
const prozentText = (anteil, nachkomma = 1) => `${zahlText(anteil * 100, nachkomma)} %`;

// "2,5" / "2.5" / "-12" -> Zahl; ungültig -> null
function leseZahl(text) {
  const t = String(text).trim().replace(',', '.').replace('%', '');
  if (t === '' || !/^-?\d+(\.\d+)?$/.test(t)) return null;
  return Number(t);
}

// Fisher-Gleichung: aus Nominalzins und Inflation den Realzins berechnen
const realzins = (nominal, inflation) => (1 + nominal) / (1 + inflation) - 1;

// Durchschnittliche jährliche Rate (geometrisches Mittel)
function mittlereRate(raten) {
  if (raten.length === 0) return 0;
  return Math.pow(raten.reduce((p, r) => p * (1 + r), 1), 1 / raten.length) - 1;
}

// Interner Zinsfuß: der Zinssatz, bei dem der Kapitalwert genau 0 ist (Intervallhalbierung)
function internerZins(zahlungen, untergrenze = -0.99, obergrenze = 1) {
  const kapitalwert = (r) => zahlungen.reduce((s, z, t) => s + z / Math.pow(1 + r, t), 0);
  let unten = untergrenze, oben = obergrenze;
  let wertUnten = kapitalwert(unten);
  if (!Number.isFinite(wertUnten) || Math.sign(wertUnten) === Math.sign(kapitalwert(oben))) return null;
  for (let i = 0; i < 200; i++) {
    const mitte = (unten + oben) / 2;
    const wertMitte = kapitalwert(mitte);
    if (Math.sign(wertMitte) === Math.sign(wertUnten)) { unten = mitte; wertUnten = wertMitte; } else { oben = mitte; }
  }
  return (unten + oben) / 2;
}

// ---------------------------------------------------------------------
// Inflation
// ---------------------------------------------------------------------

// Vorübergehend vorgegebenes Szenario (für einzelne Berechnungen und den Szenario-Vergleich)
let szenarioVorgabe = null;

function aktuellesSzenario() {
  const id = szenarioVorgabe || daten.sparen.inflationsArt;
  return INFLATIONS_SZENARIEN.find((s) => s.id === id) || INFLATIONS_SZENARIEN.find((s) => s.id === 'prognosen');
}

// Führt eine Berechnung mit einem bestimmten Szenario aus ('global' = Einstellung im Reiter „Inflation“)
function mitSzenario(id, berechnung) {
  const vorher = szenarioVorgabe;
  szenarioVorgabe = id && id !== 'global' ? id : null;
  try { return berechnung(); } finally { szenarioVorgabe = vorher; }
}

// Jahresrate (in %) eines Szenarios für ein Kalenderjahr bzw. das t-te Jahr ab heute
function jahresrate(s, kalenderjahr, t) {
  if (s.ersteJahre && t <= s.ersteJahre.length) return s.ersteJahre[t - 1];   // Umfragen: relativ zu heute
  if (s.jahre && s.jahre[kalenderjahr] !== undefined && s.jahre[kalenderjahr] !== null) return s.jahre[kalenderjahr];
  return s.id === 'eigene' ? daten.sparen.eigeneInflation : s.danach;
}

// Inflationsrate (als Anteil, z. B. 0.025) für die Jahre 1 bis n ab heute.
// Monatsgenau: "Jahr 1" sind die nächsten 12 Monate ab dem aktuellen Monat. Liegen diese in zwei
// Kalenderjahren, werden die Prognosen beider Jahre anteilig nach Monaten gewichtet.
function inflationsPfad(n, s = aktuellesSzenario()) {
  const [heuteJahr, heuteMonat] = heuteAlsText().split('-').map(Number);
  const startIndex = heuteJahr * 12 + (heuteMonat - 1);
  const pfad = [];
  for (let t = 1; t <= n; t++) {
    let faktor = 1;
    for (let k = 0; k < 12; k++) {
      const kalenderjahr = Math.floor((startIndex + (t - 1) * 12 + k) / 12);
      faktor *= Math.pow(1 + jahresrate(s, kalenderjahr, t) / 100, 1 / 12);
    }
    pfad.push(faktor - 1);
  }
  return pfad;
}

// Preisanstieg nach einer Anzahl Monate (1 = keine Änderung)
function preisniveauNach(monate) {
  const jahre = Math.max(1, Math.ceil(monate / 12));
  const pfad = inflationsPfad(jahre);
  let niveau = 1;
  for (let i = 0; i < jahre; i++) niveau *= Math.pow(1 + pfad[i], Math.max(0, Math.min(12, monate - i * 12)) / 12);
  return niveau;
}

function pfadBeschreibung(s) {
  const pfad = inflationsPfad(4, s);
  return `nächste 12 Monate: ${prozentText(pfad[0])} · Jahr 2: ${prozentText(pfad[1])} · Jahr 3: ${prozentText(pfad[2])} · danach ${prozentText(pfad[3])}`;
}

const szenarioKurztext = () => `${aktuellesSzenario().name} (${pfadBeschreibung(aktuellesSzenario())})`;

// ---------------------------------------------------------------------
// Alter der eingebauten Daten
// ---------------------------------------------------------------------

const DATEN_VERALTET_AB_MONATEN = 3;

function datenalterMonate() {
  const [j1, m1] = INFLATION_DATENSTAND.split('-').map(Number);
  const [j2, m2] = heuteAlsText().split('-').map(Number);
  return (j2 - j1) * 12 + (m2 - m1);
}

// Warntext, wenn die Inflationsdaten veraltet sind, sonst null
function datenWarnung() {
  const alter = datenalterMonate();
  if (alter < DATEN_VERALTET_AB_MONATEN) return null;
  if (liveFrisch()) {   // livedaten.js: Messwerte und EZB-Umfragen sind aktuell, die Institutionen-Prognosen nicht
    return `Die Prognosen der Institutionen (EU, Sachverständigenrat, Bundesregierung, Gemeinschaftsdiagnose, Bundesbank) sind ${alter} Monate alt (Stand ${datumDeutsch(INFLATION_DATENSTAND)}) – sie lassen sich nicht automatisch abrufen und sollten von Hand aktualisiert werden. Inflationsrate und EZB-Umfragen sind automatisch aktuell.`;
  }
  return `Die Inflationsdaten sind ${alter} Monate alt (Stand ${datumDeutsch(INFLATION_DATENSTAND)}). Prognosen werden mehrmals im Jahr überarbeitet – die Werte sollten aktualisiert werden, bevor du dich auf die Ergebnisse verlässt.${livedaten.aktiv ? ' Die automatische Aktualisierung hat zuletzt keine Verbindung bekommen.' : ' Tipp: Im Reiter „Inflation“ lässt sich die automatische Aktualisierung einschalten.'}`;
}

function zeigeInflationsBanner() {
  const warnung = datenWarnung();
  document.querySelectorAll('.inflation-banner').forEach((banner) => {
    banner.classList.toggle('veraltet', !!warnung);
    banner.replaceChildren(
      el('span', { text: 'Gerechnet wird mit der Inflationsannahme: ' }),
      el('strong', { text: szenarioKurztext() }),
      el('span', { text: ' · ' }),
      el('a', { href: '#/sparen/inflation', text: 'ändern' }),
      warnung ? el('span', { class: 'warnzeile', text: `⚠ ${warnung}` }) : null,
    );
  });
}

// ---------------------------------------------------------------------
// Rechenkern: Sparplan / Geldanlage (monatlich)
// w: { start, rate (Cent), jahre, rendite, kosten, steuer, vergleich (Prozent) }
// ---------------------------------------------------------------------

function berechneSparplan(w) {
  const n = w.jahre;
  const pfad = inflationsPfad(n);
  const zinsMonat = Math.pow(1 + (w.rendite - w.kosten) / 100, 1 / 12) - 1;
  const vergleichMonat = Math.pow(1 + w.vergleich / 100, 1 / 12) - 1;

  let wert = w.start, wertAlternative = w.start, eingezahlt = w.start, preisniveau = 1;
  const jahre = [];
  for (let jahr = 1; jahr <= n; jahr++) {
    for (let monat = 1; monat <= 12; monat++) {
      wert = Math.round(wert * (1 + zinsMonat)) + w.rate;           // Zinseszins, dann Rate am Monatsende
      wertAlternative = Math.round(wertAlternative * (1 + vergleichMonat)) + w.rate;
      eingezahlt += w.rate;
    }
    preisniveau *= 1 + pfad[jahr - 1];
    jahre.push({ jahr, inflation: pfad[jahr - 1], eingezahlt, nominal: wert, real: Math.round(wert / preisniveau), alternative: wertAlternative });
  }

  const steuerAuf = (endwert) => Math.round(Math.max(0, endwert - eingezahlt) * w.steuer / 100);
  const steuer = steuerAuf(wert);
  const netto = wert - steuer;
  const nettoAlternative = wertAlternative - steuerAuf(wertAlternative);

  // Zahlungsströme pro Monat (aus Sicht des Sparers: Einzahlung negativ, Auszahlung positiv)
  const monate = n * 12;
  const zahlungen = [-w.start];
  for (let m = 1; m <= monate; m++) zahlungen.push(-w.rate + (m === monate ? netto : 0));
  const kapitalwert = Math.round(zahlungen.reduce((s, z, t) => s + z / Math.pow(1 + vergleichMonat, t), 0));
  const irrMonat = (w.start > 0 || w.rate > 0) ? internerZins(zahlungen) : null;
  const rendite = irrMonat === null ? null : Math.pow(1 + irrMonat, 12) - 1;
  const inflationMittel = mittlereRate(pfad);

  return {
    art: 'sparplan', jahre, eingezahlt, nominal: wert, steuer, netto, nettoAlternative,
    real: Math.round(netto / preisniveau), preisniveau, kapitalwert, rendite,
    renditeReal: rendite === null ? null : realzins(rendite, inflationMittel), inflationMittel,
  };
}

// ---------------------------------------------------------------------
// Rechenkern: Anschaffung / Investition (jährlich)
// w: { preis, nebenkosten, ertrag, kosten (Cent), jahre, wert, kalk (Prozent), inflationiert }
// ---------------------------------------------------------------------

function berechneAnschaffung(w) {
  const n = w.jahre;
  const pfad = inflationsPfad(n);
  const i = w.kalk / 100;
  const einsatz = w.preis + w.nebenkosten;
  const restwert = Math.round(w.preis * Math.pow(1 + Math.max(-100, w.wert) / 100, n));

  let preisniveau = 1, kumuliert = -einsatz;
  const zeilen = [{ jahr: 0, ertrag: 0, kosten: 0, rest: 0, zahlung: -einsatz, preisniveau: 1, real: -einsatz, abzins: 1, barwert: -einsatz, kumuliert }];
  for (let t = 1; t <= n; t++) {
    preisniveau *= 1 + pfad[t - 1];
    const faktor = w.inflationiert ? preisniveau : 1;
    const ertrag = Math.round(w.ertrag * faktor);
    const kosten = Math.round(w.kosten * faktor);
    const rest = t === n ? restwert : 0;
    const zahlung = ertrag - kosten + rest;
    const abzins = 1 / Math.pow(1 + i, t);
    const barwert = Math.round(zahlung * abzins);
    kumuliert += barwert;
    zeilen.push({ jahr: t, ertrag, kosten, rest, zahlung, preisniveau, real: Math.round(zahlung / preisniveau), abzins, barwert, kumuliert });
  }

  const kapitalwert = kumuliert;
  const annuitaetenFaktor = i === 0 ? 1 / n : (i * Math.pow(1 + i, n)) / (Math.pow(1 + i, n) - 1);
  const proJahr = Math.round(kapitalwert * annuitaetenFaktor);
  const rendite = internerZins(zeilen.map((z) => z.zahlung), -0.99, 10);
  const inflationMittel = mittlereRate(pfad);
  const amortisiert = zeilen.find((z) => z.jahr > 0 && z.kumuliert >= 0);
  const alternativeEndwert = Math.round(einsatz * Math.pow(1 + i, n));

  return {
    art: 'anschaffung', zeilen, einsatz, restwert, restwertReal: Math.round(restwert / preisniveau), preisniveau,
    kapitalwert, proJahr, rendite, renditeReal: rendite === null ? null : realzins(rendite, inflationMittel),
    inflationMittel, amortisationsjahr: amortisiert ? amortisiert.jahr : null,
    summeErtraege: zeilen.reduce((s, z) => s + z.ertrag, 0), summeKosten: zeilen.reduce((s, z) => s + z.kosten, 0),
    alternativeEndwert, alternativeEndwertReal: Math.round(alternativeEndwert / preisniveau),
  };
}

// ---------------------------------------------------------------------
// Bausparen
// Ablauf: Abschlussgebühr → Sparphase bis zum Mindestguthaben (Zuteilung) →
//         Auszahlung der Bausparsumme (Guthaben + Bauspardarlehen) → Darlehen abbezahlen.
// Verglichen wird mit: gleiche Beträge aufs Tagesgeld, dann den Rest per Bankkredit
//                      mit gleicher Monatsrate finanzieren.
// ---------------------------------------------------------------------

// Staatliche Förderung – Stand 01.12.2026, bei Änderungen der Gesetze anpassen
const BAUSPAR_FOERDERUNG = {
  praemie: {
    name: 'Wohnungsbauprämie', satz: 0.10, hoechstbetragCent: 70000, einkommensgrenze: '35.000 € (Paare 70.000 €) zu versteuerndes Einkommen',
    hinweis: 'Bei Verträgen seit 2009 nur bei Verwendung fürs Wohnen (Ausnahme: unter 25 Jahren). Jährlich beantragen.',
    quelle: 'Wohnungsbau-Prämiengesetz §§ 2a, 3', link: 'https://www.gesetze-im-internet.de/wopg/__3.html', geprueft: true,
  },
  zulage: {
    name: 'Arbeitnehmer-Sparzulage', satz: 0.09, hoechstbetragCent: 47000, einkommensgrenze: '40.000 € (Paare 80.000 €) zu versteuerndes Einkommen',
    hinweis: 'Nur für vermögenswirksame Leistungen (VL) über den Arbeitgeber. Werte laut aktuellen Ratgeberquellen – Gesetzestext konnte nicht abgerufen werden, bitte bestätigen lassen.',
    quelle: '5. Vermögensbildungsgesetz § 13', link: 'https://www.gesetze-im-internet.de/', geprueft: false,
  },
};

const barwertMonatlich = (zahlungen, zinsMonat) => zahlungen.reduce((s, z, t) => s + z / Math.pow(1 + zinsMonat, t), 0);

// Darlehen mit fester Monatsrate abbezahlen. Liefert Zahlungen pro Monat, Zinsen, Laufzeit.
function tilgeDarlehen(betrag, zinsProzent, monatsrate, entgeltProJahr = 0, maxMonate = 600) {
  const zahlungen = [];
  let rest = betrag, zinsen = 0;
  const verlauf = [];
  while (rest > 0 && zahlungen.length < maxMonate) {
    const zins = Math.round(rest * zinsProzent / 100 / 12);   // Bausparkassen/Banken: Monatszins = Jahreszins ÷ 12
    if (monatsrate <= zins) return { fehler: true };
    const zahlung = Math.min(monatsrate, rest + zins);
    rest = rest + zins - zahlung;
    zinsen += zins;
    zahlungen.push(zahlung + (zahlungen.length % 12 === 11 ? entgeltProJahr : 0));
    if (zahlungen.length % 12 === 0) verlauf.push(rest);
  }
  return { zahlungen, zinsen, monate: zahlungen.length, rest, verlauf };
}

// w: { summe, rate, entgelt (Cent), gebuehr, guthabenzins, mindest, darlehenszins, tilgung (‰),
//      vergleich, kreditzins (Prozent), darlehen, praemie, zulage, paar (ja/nein) }
function berechneBausparen(w) {
  if (w.summe <= 0) return { fehler: 'Bitte eine Bausparsumme eingeben.' };
  if (w.rate <= 0) return { fehler: 'Bitte einen monatlichen Sparbeitrag eingeben.' };
  const MAX_MONATE = 600;
  const zielGuthaben = Math.round(w.summe * w.mindest / 100);
  const gebuehr = Math.round(w.summe * w.gebuehr / 100);
  const vergleichMonat = Math.pow(1 + w.vergleich / 100, 1 / 12) - 1;
  const faktor = w.paar ? 2 : 1;

  // --- Sparphase (Bausparkassen verzinsen einfach und schreiben die Zinsen jährlich gut) ---
  let guthaben = 0, zinsenOffen = 0, zinsen = 0, entgelte = 0, eingezahlt = 0, praemie = 0, zulage = 0, sparJahr = 0;
  let alternative = gebuehr;   // Alternative: auch das Geld für die Gebühr liegt auf dem Tagesgeld
  let monat = 0;
  const jahre = [];
  const foerderung = () => {
    if (w.praemie) praemie += Math.round(Math.min(sparJahr, BAUSPAR_FOERDERUNG.praemie.hoechstbetragCent * faktor) * BAUSPAR_FOERDERUNG.praemie.satz);
    if (w.zulage) zulage += Math.round(Math.min(sparJahr, BAUSPAR_FOERDERUNG.zulage.hoechstbetragCent * faktor) * BAUSPAR_FOERDERUNG.zulage.satz);
    sparJahr = 0;
  };
  while (guthaben + praemie + zulage < zielGuthaben && monat < MAX_MONATE) {
    monat++;
    zinsenOffen += guthaben * w.guthabenzins / 100 / 12;
    guthaben += w.rate; eingezahlt += w.rate; sparJahr += w.rate;
    alternative = Math.round(alternative * (1 + vergleichMonat)) + w.rate;
    if (monat % 12 === 0) {
      const z = Math.round(zinsenOffen);
      guthaben += z - w.entgelt; zinsen += z; entgelte += w.entgelt; zinsenOffen = 0;
      foerderung();
      jahre.push({ jahr: monat / 12, phase: 'Sparphase', guthaben: guthaben + praemie + zulage, restschuld: 0, alternative });
    }
  }
  if (monat >= MAX_MONATE) return { fehler: 'Mit diesem Sparbeitrag wird das Mindestguthaben nicht innerhalb von 50 Jahren erreicht.' };
  // Bei Zuteilung: offene Zinsen und Förderung des angefangenen Jahres gutschreiben
  const zRest = Math.round(zinsenOffen);
  guthaben += zRest; zinsen += zRest;
  if (sparJahr > 0) foerderung();
  const zuteilungsMonat = monat;
  const guthabenBeiZuteilung = guthaben + praemie + zulage;

  // Zahlungen aus deiner Sicht (Monat 0 = heute): Gebühr, Sparraten
  const sparZahlungen = [-gebuehr, ...Array(zuteilungsMonat).fill(-w.rate)];
  const irrSpar = internerZins([...sparZahlungen.slice(0, -1), sparZahlungen[zuteilungsMonat] + guthabenBeiZuteilung]);
  const renditeSpar = irrSpar === null ? null : Math.pow(1 + irrSpar, 12) - 1;
  const preisniveauZuteilung = preisniveauNach(zuteilungsMonat);
  const inflationBisZuteilung = Math.pow(preisniveauZuteilung, 12 / zuteilungsMonat) - 1;

  const ergebnis = {
    art: 'bausparen', zuteilungsMonat, zielGuthaben, gebuehr, eingezahlt, zinsen, entgelte, praemie, zulage,
    guthabenBeiZuteilung, guthabenReal: Math.round(guthabenBeiZuteilung / preisniveauZuteilung),
    summeReal: Math.round(w.summe / preisniveauZuteilung), preisniveauZuteilung, alternativeBeiZuteilung: alternative,
    renditeSpar, renditeSparReal: renditeSpar === null ? null : realzins(renditeSpar, inflationBisZuteilung), jahre,
  };

  // --- Ohne Darlehen (oder Guthaben reicht schon): reine Geldanlage, Vergleich mit Tagesgeld ---
  const darlehen = w.darlehen ? Math.max(0, w.summe - guthabenBeiZuteilung) : 0;
  if (darlehen === 0) {
    ergebnis.mitDarlehen = false;
    ergebnis.vorteil = Math.round((guthabenBeiZuteilung - alternative) / Math.pow(1 + vergleichMonat, zuteilungsMonat));
    return ergebnis;
  }

  // --- Darlehensphase ---
  const monatsrate = Math.round(w.summe * w.tilgung / 1000);
  const bauspar = tilgeDarlehen(darlehen, w.darlehenszins, monatsrate, w.entgelt);
  if (bauspar.fehler) return { fehler: `Die Monatsrate von ${centZuText(monatsrate)} deckt nicht einmal die Zinsen. Bitte den Promillesatz erhöhen.` };
  const irrDarlehen = internerZins([darlehen, ...bauspar.zahlungen.map((z) => -z)]);
  bauspar.verlauf.forEach((rest, i) => jahre.push({ jahr: Math.floor(zuteilungsMonat / 12) + i + 1, phase: 'Darlehen', guthaben: 0, restschuld: rest, alternative: null }));

  // --- Alternative: Tagesgeld bis zum selben Zeitpunkt, dann Bankkredit mit gleicher Monatsrate ---
  const kostenBausparen = barwertMonatlich([...sparZahlungen, ...bauspar.zahlungen.map((z) => -z)], vergleichMonat);
  const alternativeBei = (kreditzins) => {
    const kredit = Math.max(0, w.summe - alternative);
    const ueberschuss = Math.max(0, alternative - w.summe);
    const bank = kredit > 0 ? tilgeDarlehen(kredit, kreditzins, monatsrate) : { zahlungen: [], zinsen: 0, monate: 0, rest: 0 };
    if (bank.fehler) return { kredit, abbezahlt: false, vorteil: Infinity };
    const zahlungen = [-gebuehr, ...Array(zuteilungsMonat).fill(-w.rate)];
    zahlungen[zuteilungsMonat] += ueberschuss;
    bank.zahlungen.forEach((z) => zahlungen.push(-z));
    if (bank.rest > 0) zahlungen.push(-bank.rest);            // nach 50 Jahren noch offen
    const kosten = barwertMonatlich(zahlungen, vergleichMonat);
    return { kredit, monate: bank.monate, zinsen: bank.zinsen, abbezahlt: bank.rest <= 0, vorteil: Math.round(kostenBausparen - kosten) };
  };
  const alt = alternativeBei(w.kreditzins);

  // Ab welchem Bankzins lohnt sich Bausparen? (Intervallhalbierung)
  let schwelle = null;
  if (alternativeBei(0).vorteil >= 0) schwelle = 0;
  else if (alternativeBei(20).vorteil >= 0) {
    let unten = 0, oben = 20;
    for (let i = 0; i < 40; i++) { const mitte = (unten + oben) / 2; if (alternativeBei(mitte).vorteil >= 0) oben = mitte; else unten = mitte; }
    schwelle = oben;
  }

  return {
    ...ergebnis, mitDarlehen: true, darlehen, monatsrate, darlehensMonate: bauspar.monate, darlehensZinsen: bauspar.zinsen,
    effektivzins: irrDarlehen === null ? null : Math.pow(1 + irrDarlehen, 12) - 1,
    gesamtMonate: zuteilungsMonat + bauspar.monate,
    alternative: alt, vorteil: alt.vorteil, schwelle,
  };
}

const dauerText = (monate) => {
  const j = Math.floor(monate / 12), m = monate % 12;
  return [j ? `${j} Jahr${j === 1 ? '' : 'e'}` : '', m ? `${m} Monat${m === 1 ? '' : 'e'}` : ''].filter(Boolean).join(' ') || '0 Monate';
};

// Kleine Kennzahl-Kachel mit Erklärung darunter
function kennzahl(titel, wert, erklaerung, klasse = '') {
  return el('div', { class: 'kachel' }, [
    el('span', { class: 'kachel-titel', text: titel }),
    el('span', { class: `kachel-wert ${klasse}`, text: wert }),
    erklaerung ? el('span', { class: 'kachel-erklaerung', text: erklaerung }) : null,
  ]);
}

// ---------------------------------------------------------------------
// Reiter „Sparquote“
// ---------------------------------------------------------------------

// Durchschnitt der letzten 12 Monate (nur Monate mit Buchungen)
function sparDurchschnitte() {
  const heute = heuteAlsText().slice(0, 7);
  const zeitraum = [heute, ...vorherigeMonate(heute, 11)];
  const monate = zeitraum.filter((m) => daten.buchungen.some((b) => istFluss(b) && b.datum.startsWith(m)));
  const imZeitraum = daten.buchungen.filter((b) => monate.includes(b.datum.slice(0, 7)));
  const istSpar = (id) => { const p = findePosten(id); return p && p.art === 'vermoegen' && SPAR_GRUPPEN.has(p.gruppe); };
  let gespart = 0;
  for (const b of imZeitraum.filter((x) => x.typ === 'umbuchung')) {
    if (istSpar(b.nachId) && !istSpar(b.vonId)) gespart += b.betragCent;
    if (istSpar(b.vonId) && !istSpar(b.nachId)) gespart -= b.betragCent;
  }
  const n = Math.max(1, monate.length);
  const ein = Math.round(summe(imZeitraum, 'einnahme') / n);
  const aus = Math.round(summe(imZeitraum, 'ausgabe') / n);
  return { monate: monate.length, ein, aus, cashflow: ein - aus, gespart: Math.round(gespart / n) };
}

function sparKonten() {
  return daten.posten.filter((p) => p.art === 'vermoegen' && KONTEN_GRUPPEN.has(p.gruppe));
}

function zeigeSparquote() {
  const d = sparDurchschnitte();
  const ziel = daten.sparen.zielQuote;
  if (document.activeElement !== $('sq-ziel')) $('sq-ziel').value = String(ziel).replace('.', ',');
  const zielBetrag = Math.round(d.ein * ziel / 100);
  const quoteIst = d.ein > 0 ? d.gespart / d.ein : 0;

  if (d.monate === 0) {
    $('sq-kacheln').replaceChildren(el('p', { class: 'leer', text: 'Noch keine Einnahmen und Ausgaben im Finanzstatus. Trage sie dort ein – am schnellsten über den Schnellstart.' }));
    $('sq-status').replaceChildren();
  } else {
    $('sq-kacheln').replaceChildren(
      kennzahl('Ø Einnahmen pro Monat', centZuText(d.ein), `aus den letzten ${d.monate} Monat(en) mit Buchungen`, 'positiv'),
      kennzahl('Ø Cashflow pro Monat', centZuText(d.cashflow), 'Einnahmen − Ausgaben: so viel könntest du höchstens sparen', vorzeichenKlasse(d.cashflow)),
      kennzahl(`Dein Ziel (${zahlText(ziel, 0)} %)`, centZuText(zielBetrag), 'pro Monat zur Seite legen'),
      kennzahl('Ø tatsächlich gespart', `${centZuText(d.gespart)} · ${prozentText(quoteIst, 0)}`, 'Umbuchungen auf Tagesgeld, Depot und Altersvorsorge'),
    );

    const meldungen = [];
    if (d.ein === 0) {
      meldungen.push(['hinweis', 'Keine Einnahmen erfasst', 'Ohne Einnahmen lässt sich keine Sparquote berechnen.']);
    } else if (zielBetrag > d.cashflow) {
      meldungen.push(['warnung', 'Ziel liegt über deinem Cashflow',
        `Für ${zahlText(ziel, 0)} % müsstest du ${centZuText(zielBetrag)} im Monat sparen, dein Cashflow beträgt aber nur ${centZuText(d.cashflow)}. Dafür müssten deine Ausgaben um ${centZuText(zielBetrag - d.cashflow)} sinken – im Finanzstatus unter „Auswertung“ siehst du, wo das am ehesten geht.`]);
    } else if (d.gespart >= zielBetrag) {
      meldungen.push(['gut', 'Ziel erreicht', `Du sparst im Schnitt ${centZuText(d.gespart)} – ${prozentText(quoteIst, 0)} deiner Einnahmen.`]);
    } else {
      meldungen.push(['hinweis', 'Ziel ist machbar',
        `Dein Cashflow reicht für dein Ziel. Es fehlen noch ${centZuText(zielBetrag - d.gespart)} pro Monat. Tipp: Lege im Finanzstatus eine wiederkehrende Umbuchung (z. B. Girokonto → Tagesgeld) direkt nach dem Gehaltseingang an – „erst sparen, dann ausgeben“.`]);
    }
    const ungenutzt = d.cashflow - d.gespart;
    if (ungenutzt > 0 && d.ein > 0) {
      meldungen.push(['hinweis', 'Nicht verplanter Cashflow',
        `Etwa ${centZuText(ungenutzt)} pro Monat bleiben ohne festen Zweck auf dem Girokonto. Dort gibt es meist keine Zinsen – durch die Inflation verliert dieses Geld jedes Jahr an Kaufkraft.`]);
    }
    $('sq-status').replaceChildren(...meldungen.map(([stufe, titel, text]) => el('div', { class: `tipp tipp-${stufe}` }, [el('strong', { text: titel }), el('p', { text: text })])));
  }

  // Projektion: Was wird aus dem Ziel-Sparbetrag?
  const jahre = Math.min(60, Math.max(1, Math.round(daten.sparen.jahre)));
  const startKapital = $('sq-start').checked ? sparKonten().filter((p) => SPAR_GRUPPEN.has(p.gruppe)).reduce((s, p) => s + Math.max(0, standAm(p, heuteAlsText())), 0) : 0;
  if (document.activeElement !== $('sq-jahre')) $('sq-jahre').value = String(jahre);
  if (document.activeElement !== $('sq-rendite')) $('sq-rendite').value = String(daten.sparen.rendite).replace('.', ',');
  const rate = zielBetrag > 0 ? zielBetrag : 0;
  $('sq-rate-text').textContent = rate > 0 ? centZuText(rate) : '(erst Einnahmen erfassen)';
  const e = berechneSparplan({ start: startKapital, rate, jahre, rendite: daten.sparen.rendite, kosten: 0, steuer: 0, vergleich: 0 });
  $('sq-projektion-kacheln').replaceChildren(
    kennzahl('Eingezahlt', centZuText(e.eingezahlt), startKapital ? `inkl. ${centZuText(startKapital)} Startkapital` : 'Summe deiner Sparraten'),
    kennzahl(`Kontostand in ${jahre} Jahren (nominal)`, centZuText(e.nominal), 'so viele Euro stehen dann auf dem Konto'),
    kennzahl('Kaufkraft in heutigem Geld (real)', centZuText(e.real), 'so viel könntest du davon nach heutigen Preisen kaufen', e.real < e.eingezahlt ? 'negativ' : 'positiv'),
    kennzahl('Kaufkraftverlust durch Inflation', centZuText(e.nominal - e.real), `bei Ø ${prozentText(e.inflationMittel)} Inflation pro Jahr`),
  );
  zeichneDiagramm($('sq-diagramm'), {
    art: 'linie', titel: 'Entwicklung deines Sparziels', beschriftungen: ['heute', ...e.jahre.map((j) => `Jahr ${j.jahr}`)],
    serien: [
      { name: 'Kontostand (nominal)', werte: [startKapital, ...e.jahre.map((j) => j.nominal)], farbe: 'var(--serie-1)', flaeche: true },
      { name: 'Kaufkraft (real)', werte: [startKapital, ...e.jahre.map((j) => j.real)], farbe: 'var(--serie-2)' },
      { name: 'Eingezahlt', werte: [startKapital, ...e.jahre.map((j) => j.eingezahlt)], farbe: 'var(--serie-neutral)', gestrichelt: true },
    ],
  });
  const realRendite = realzins(daten.sparen.rendite / 100, e.inflationMittel);
  $('sq-realzins').textContent = `Bei ${zahlText(daten.sparen.rendite)} % Zins und Ø ${prozentText(e.inflationMittel)} Inflation bleibt real ${prozentText(realRendite)} pro Jahr.`;

  zeigeSparKonten(jahre);
}

function zeigeSparKonten(jahre) {
  $('sq-konten-jahre').textContent = String(jahre);
  const konten = sparKonten();
  const tabelle = $('sq-konten');
  if (konten.length === 0) {
    tabelle.replaceChildren(el('tbody', {}, el('tr', {}, el('td', { class: 'leer', text: 'Keine Konten oder Anlagen. Lege sie im Finanzstatus unter „Vermögen & Schulden“ an.' }))));
    return;
  }
  const pfad = inflationsPfad(jahre);
  const preisniveau = pfad.reduce((p, r) => p * (1 + r), 1);
  const kopf = el('tr', {}, [
    el('th', { text: 'Konto / Anlage' }), el('th', { class: 'zahl', text: 'Stand heute' }), el('th', { text: 'Zins/Rendite p.a.' }),
    el('th', { class: 'zahl', text: 'Realzins (nächstes Jahr)' }), el('th', { class: 'zahl', text: 'In … Jahren (nominal)' }), el('th', { class: 'zahl', text: '… in heutiger Kaufkraft' }),
  ]);
  const zeilen = konten.map((p) => {
    const stand = standAm(p, heuteAlsText());
    const zins = daten.sparen.zinsen[p.id] ?? 0;
    const real = realzins(zins / 100, pfad[0]);
    const zukunft = Math.round(stand * Math.pow(1 + zins / 100, jahre));
    const eingabe = el('input', { type: 'text', inputmode: 'decimal', class: 'zins-eingabe', 'aria-label': `Zins für ${p.name}`, value: String(zins).replace('.', ',') });
    eingabe.addEventListener('change', () => {
      const wert = leseZahl(eingabe.value);
      if (wert === null || wert < -100 || wert > 100) { eingabe.classList.add('ungueltig'); return; }
      daten.sparen.zinsen[p.id] = wert;
      speichere();
      zeigeSparquote();
    });
    return el('tr', {}, [
      el('td', { class: 'umbruch' }, [el('div', { text: p.name }), el('div', { class: 'hinweis', style: 'margin:0', text: p.gruppe })]),
      el('td', { class: 'zahl', text: centZuText(stand) }),
      el('td', {}, [eingabe, ' %']),
      el('td', { class: `zahl ${real < 0 ? 'negativ' : 'positiv'}`, text: prozentText(real) }),
      el('td', { class: 'zahl', text: centZuText(zukunft) }),
      el('td', { class: `zahl ${zukunft / preisniveau < stand ? 'negativ' : ''}`, text: centZuText(Math.round(zukunft / preisniveau)) }),
    ]);
  });
  tabelle.replaceChildren(el('thead', {}, kopf), el('tbody', {}, zeilen));
}

// ---------------------------------------------------------------------
// Reiter „Rechner“
// ---------------------------------------------------------------------

const RECHNER_FELDER = {
  sparplan: [
    { id: 'start', label: 'Startbetrag (€)', typ: 'geld', hilfe: 'Einmalbetrag zu Beginn' },
    { id: 'rate', label: 'Monatliche Sparrate (€)', typ: 'geld' },
    { id: 'jahre', label: 'Laufzeit (Jahre)', typ: 'jahre' },
    { id: 'rendite', label: 'Erwartete Rendite / Zins p.a. (%)', typ: 'prozent', hilfe: 'vor Kosten, nicht garantiert' },
    { id: 'kosten', label: 'Laufende Kosten p.a. (%)', typ: 'prozent', hilfe: 'z. B. Fondskosten (TER), Depotgebühr' },
    { id: 'steuer', label: 'Steuer auf den Gewinn (%)', typ: 'prozent', hilfe: 'Abgeltungsteuer + Soli ≈ 26,4 %; Freibeträge und Teilfreistellung hier nicht berücksichtigt' },
    { id: 'vergleich', label: 'Vergleichszins p.a. (%)', typ: 'prozent', hilfe: 'Was das Geld sicher woanders bringen würde – damit wird abgezinst' },
  ],
  anschaffung: [
    { id: 'preis', label: 'Kaufpreis (€)', typ: 'geld' },
    { id: 'nebenkosten', label: 'Einmalige Nebenkosten (€)', typ: 'geld', hilfe: 'z. B. Aufgeld, Zulassung, Einbau' },
    { id: 'jahre', label: 'Nutzungs- bzw. Haltedauer (Jahre)', typ: 'jahre' },
    { id: 'ertrag', label: 'Erträge / Einsparungen pro Jahr (€)', typ: 'geld', hilfe: 'z. B. Einnahmen, gesparte Strom- oder Fahrtkosten' },
    { id: 'kosten', label: 'Laufende Kosten pro Jahr (€)', typ: 'geld', hilfe: 'z. B. Versicherung, Wartung, Lagerung' },
    { id: 'wert', label: 'Wertentwicklung p.a. (%)', typ: 'prozent', hilfe: 'für den Verkaufswert am Ende; Wertverlust negativ, −100 = kein Restwert' },
    { id: 'kalk', label: 'Kalkulationszins p.a. (%)', typ: 'prozent', hilfe: 'Rendite der besten Alternative – damit wird abgezinst' },
    { id: 'inflationiert', label: 'Erträge und Kosten steigen mit der Inflation', typ: 'haken' },
  ],
  bausparen: [
    { id: 'summe', label: 'Bausparsumme (€)', typ: 'geld', hilfe: 'Guthaben + späteres Darlehen zusammen' },
    { id: 'rate', label: 'Monatlicher Sparbeitrag (€)', typ: 'geld', hilfe: 'Regelsparbeitrag laut Tarif, oft 3–5 ‰ der Bausparsumme' },
    { id: 'gebuehr', label: 'Abschlussgebühr (% der Bausparsumme)', typ: 'prozent', hilfe: 'meist 1,0–1,6 %' },
    { id: 'entgelt', label: 'Kontoentgelt pro Jahr (€)', typ: 'geld', hilfe: 'Jahresentgelt laut Preisverzeichnis' },
    { id: 'guthabenzins', label: 'Guthabenzins p.a. (%)', typ: 'prozent', hilfe: 'derzeit oft 0,01–1 %' },
    { id: 'mindest', label: 'Mindestguthaben für die Zuteilung (%)', typ: 'prozent', hilfe: 'meist 30–50 % der Bausparsumme' },
    { id: 'darlehenszins', label: 'Darlehenszins p.a. (%)', typ: 'prozent', hilfe: 'wird schon bei Abschluss festgeschrieben' },
    { id: 'tilgung', label: 'Monatsrate im Darlehen (‰ der Bausparsumme)', typ: 'prozent', hilfe: 'Zins + Tilgung, oft 5–7 ‰' },
    { id: 'vergleich', label: 'Vergleich: Tagesgeldzins p.a. (%)', typ: 'prozent', hilfe: 'was das Geld in der Sparphase sonst bringen würde' },
    { id: 'kreditzins', label: 'Vergleich: Bankkredit-Zins bei Zuteilung (%)', typ: 'prozent', hilfe: 'Schätzung! Niemand kennt die Zinsen in einigen Jahren' },
    { id: 'darlehen', label: 'Bauspardarlehen in Anspruch nehmen (bauen, kaufen, modernisieren)', typ: 'haken' },
    { id: 'praemie', label: 'Wohnungsbauprämie: 10 % auf bis zu 700 € pro Jahr', typ: 'haken', hilfe: BAUSPAR_FOERDERUNG.praemie.einkommensgrenze },
    { id: 'zulage', label: 'Arbeitnehmer-Sparzulage: 9 % auf bis zu 470 € pro Jahr (nur mit VL)', typ: 'haken', hilfe: BAUSPAR_FOERDERUNG.zulage.einkommensgrenze },
    { id: 'paar', label: 'Verheiratet bzw. zusammen veranlagt (doppelte Höchstbeträge)', typ: 'haken' },
  ],
};

// Beispielannahmen – keine Prognosen. Beträge in Cent.
const RECHNER_VORLAGEN = [
  { name: 'ETF-Sparplan', art: 'sparplan', werte: { start: 0, rate: 10000, jahre: 20, rendite: 6, kosten: 0.2, steuer: 0, vergleich: 2 },
    info: 'Annahme 6 % p.a.: für breit gestreute Aktien-ETFs über lange Zeiträume denkbar, aber schwankend und nicht garantiert. Vergleich: 2 % Tagesgeld.' },
  { name: 'Tagesgeld / Festgeld', art: 'sparplan', werte: { start: 500000, rate: 0, jahre: 5, rendite: 2, kosten: 0, steuer: 0, vergleich: 0 },
    info: 'Vergleichszins 0 %: verglichen wird mit Geld, das unverzinst auf dem Girokonto liegt. Zinssatz bitte an dein Angebot anpassen.' },
  { name: 'Bausparvertrag', art: 'bausparen',
    werte: { summe: 5000000, rate: 20000, gebuehr: 1.6, entgelt: 2400, guthabenzins: 0.1, mindest: 40, darlehenszins: 2.35, tilgung: 6, vergleich: 2, kreditzins: 3.8, darlehen: true, praemie: false, zulage: false, paar: false },
    info: 'Beispielwerte, angelehnt an typische Tarife 2026 (Abschlussgebühr 1,0–1,6 %, Guthabenzins 0,01–1 %, Darlehenszins meist ca. 1,5–3,5 %). Trag die Werte aus deinem Angebot ein. Wichtig: Wann die Zuteilung wirklich kommt, hängt zusätzlich von der Bewertungszahl der Bausparkasse ab – hier wird vereinfacht mit dem Mindestguthaben gerechnet.' },
  { name: 'Gold', art: 'anschaffung', werte: { preis: 500000, nebenkosten: 15000, jahre: 10, ertrag: 0, kosten: 3000, wert: 3, kalk: 2, inflationiert: true },
    info: 'Gold bringt keine laufenden Erträge – ein Gewinn entsteht nur über den Verkaufspreis. Die Wertentwicklung von 3 % p.a. ist eine Annahme; Goldpreise schwanken stark.' },
  { name: 'Auto', art: 'anschaffung', werte: { preis: 2500000, nebenkosten: 50000, jahre: 8, ertrag: 0, kosten: 250000, wert: -12, kalk: 2, inflationiert: true },
    info: 'Ein privates Auto ist meist eine Konsumausgabe. Der Rechner zeigt, was die Nutzung pro Jahr wirklich kostet – inklusive Wertverlust und entgangener Zinsen.' },
  { name: 'Maschine / Gerät (gewerblich)', art: 'anschaffung', werte: { preis: 2000000, nebenkosten: 100000, jahre: 10, ertrag: 400000, kosten: 80000, wert: -15, kalk: 4, inflationiert: true },
    info: 'Beispiel einer gewerblichen Investition, die laufende Erträge bringt. Steuern und Abschreibungen sind nicht berücksichtigt.' },
  { name: 'Balkonkraftwerk', art: 'anschaffung', werte: { preis: 60000, nebenkosten: 0, jahre: 15, ertrag: 12000, kosten: 0, wert: -100, kalk: 2, inflationiert: true },
    info: 'Ertrag = gesparte Stromkosten (Annahme ca. 120 € pro Jahr, steigt mit der Inflation). Kein Restwert am Ende.' },
];

const STANDARD_WERTE = {
  sparplan: { start: 0, rate: 10000, jahre: 10, rendite: 3, kosten: 0, steuer: 0, vergleich: 2 },
  anschaffung: { preis: 1000000, nebenkosten: 0, jahre: 10, ertrag: 0, kosten: 0, wert: 0, kalk: 3, inflationiert: true },
  bausparen: { summe: 5000000, rate: 20000, gebuehr: 1.6, entgelt: 2400, guthabenzins: 0.1, mindest: 40, darlehenszins: 2.35, tilgung: 6, vergleich: 2, kreditzins: 3.8, darlehen: true, praemie: false, zulage: false, paar: false },
};

const BERECHNUNG = { sparplan: (w) => berechneSparplan(w), anschaffung: (w) => berechneAnschaffung(w), bausparen: (w) => berechneBausparen(w) };
const ART_NAMEN = { sparplan: 'Sparplan / Anlage', anschaffung: 'Anschaffung', bausparen: 'Bausparvertrag' };

let rechner = { art: 'sparplan', name: '', werte: { ...STANDARD_WERTE.sparplan }, info: '', inflation: 'global' };

function feldText(feld, wert) {
  if (feld.typ === 'geld') return centZuText(wert).replace(' €', '');
  return String(wert).replace('.', ',');
}

function baueRechnerFormular() {
  $('rechner-art').value = rechner.art;
  $('rechner-inflation').value = rechner.inflation || 'global';
  $('rechner-name').value = rechner.name;
  $('rechner-vorlage-info').textContent = rechner.info || '';
  $('rechner-felder').replaceChildren(...RECHNER_FELDER[rechner.art].map((f) => {
    if (f.typ === 'haken') {
      const haken = el('input', { type: 'checkbox', id: `rf-${f.id}` });
      haken.checked = !!rechner.werte[f.id];
      haken.addEventListener('change', berechneUndZeige);
      return el('label', { class: 'haken-feld breit' }, [haken, el('span', {}, [f.label, f.hilfe ? el('span', { class: 'feld-hilfe', text: ` · ${f.hilfe}` }) : null])]);
    }
    const eingabe = el('input', { type: 'text', id: `rf-${f.id}`, inputmode: 'decimal', value: feldText(f, rechner.werte[f.id]) });
    eingabe.addEventListener('input', berechneUndZeige);
    return el('label', {}, [f.label, eingabe, f.hilfe ? el('span', { class: 'feld-hilfe', text: f.hilfe }) : null]);
  }));
  berechneUndZeige();
}

// Liest das Formular; liefert { werte, fehler: [Feldnamen] }
function leseRechnerFormular() {
  const werte = {};
  const fehler = [];
  for (const f of RECHNER_FELDER[rechner.art]) {
    const eingabe = $(`rf-${f.id}`);
    if (f.typ === 'haken') { werte[f.id] = eingabe.checked; continue; }
    let wert;
    if (f.typ === 'geld') { wert = eingabe.value.trim() === '' ? 0 : textZuCent(eingabe.value); if (wert !== null && wert < 0) wert = null; }
    else if (f.typ === 'jahre') { wert = leseZahl(eingabe.value); if (wert === null || !Number.isInteger(wert) || wert < 1 || wert > 60) wert = null; }
    else {
      // Prozent: −100 % nur bei der Wertentwicklung erlaubt (= kein Restwert), sonst würde durch null geteilt
      wert = leseZahl(eingabe.value);
      if (wert !== null && (wert > 100 || wert < -100 || (wert === -100 && f.id !== 'wert'))) wert = null;
    }
    eingabe.classList.toggle('ungueltig', wert === null);
    if (wert === null) fehler.push(f.label); else werte[f.id] = wert;
  }
  return { werte, fehler };
}

function berechneUndZeige() {
  const { werte, fehler } = leseRechnerFormular();
  const ausgabe = $('rechner-ergebnis');
  if (fehler.length) {
    $('rechner-fehler').textContent = `Bitte prüfen: ${fehler.join(', ')}${fehler.some((f) => f.includes('Jahre')) ? ' (1–60 Jahre)' : ''}.`;
    $('rechner-fehler').hidden = false;
    return;
  }
  $('rechner-fehler').hidden = true;
  rechner.werte = werte;
  // Alles in dieser Berechnung nutzt die für sie gewählte Inflationsannahme
  mitSzenario(rechner.inflation, () => {
    const s = aktuellesSzenario();
    const warnung = datenWarnung();
    $('rechner-inflation-info').replaceChildren(
      el('span', { text: pfadBeschreibung(s) }),
      warnung ? el('span', { class: 'warnzeile', text: `⚠ ${warnung}` }) : null,
    );
    const e = BERECHNUNG[rechner.art](werte);
    if (e.fehler) {
      $('rechner-fehler').textContent = e.fehler;
      $('rechner-fehler').hidden = false;
      ausgabe.replaceChildren();
      return;
    }
    if (rechner.art === 'sparplan') zeigeSparplanErgebnis(ausgabe, werte, e);
    else if (rechner.art === 'anschaffung') zeigeAnschaffungsErgebnis(ausgabe, werte, e);
    else zeigeBausparErgebnis(ausgabe, werte, e);
  });
}

// Auswahlliste der Inflationsannahmen, nach Gruppen sortiert
function fuelleSzenarioAuswahl(auswahl, mitGlobal) {
  const gruppen = [...new Set(INFLATIONS_SZENARIEN.map((s) => s.gruppe))];
  const optionen = [];
  if (mitGlobal) optionen.push(el('option', { value: 'global', text: `Wie im Reiter „Inflation“ (${INFLATIONS_SZENARIEN.find((s) => s.id === daten.sparen.inflationsArt)?.name || ''})` }));
  for (const g of gruppen) {
    optionen.push(el('optgroup', { label: g }, INFLATIONS_SZENARIEN.filter((s) => s.gruppe === g).map((s) => el('option', { value: s.id, text: s.name }))));
  }
  const bisher = auswahl.value;
  auswahl.replaceChildren(...optionen);
  auswahl.value = [...auswahl.options].some((o) => o.value === bisher) ? bisher : (mitGlobal ? 'global' : daten.sparen.inflationsArt);
}

// Kennzahlen für die Liste gespeicherter Berechnungen
function listenKennwerte(e) {
  if (e.fehler) return { wert: null, real: null };
  if (e.art === 'bausparen') return { wert: e.vorteil, real: e.renditeSparReal };
  return { wert: e.kapitalwert, real: e.renditeReal };
}

function urteilBox(stufe, titel, text) {
  return el('div', { class: `urteil tipp tipp-${stufe}` }, [el('strong', { text: titel }), el('p', { text: text })]);
}

const renditeText = (r) => (r === null ? 'nicht berechenbar' : prozentText(r));

function zeigeSparplanErgebnis(ausgabe, w, e) {
  let urteil;
  if (e.renditeReal !== null && e.renditeReal < 0) {
    urteil = urteilBox('warnung', 'Verliert real an Kaufkraft',
      `Nach Kosten${w.steuer ? ', Steuern' : ''} und Inflation (Ø ${prozentText(e.inflationMittel)} pro Jahr) bleibt eine reale Rendite von ${prozentText(e.renditeReal)} pro Jahr. Du hast am Ende zwar mehr Euro, kannst dir davon aber weniger kaufen als mit dem eingezahlten Geld heute.`);
  } else if (e.kapitalwert < 0) {
    urteil = urteilBox('hinweis', 'Erhält die Kaufkraft, schlägt aber die Alternative nicht',
      `Mit dem Vergleichszins von ${zahlText(w.vergleich)} % hättest du mehr. Der Kapitalwert ist ${centZuText(e.kapitalwert)}: So viel heutiges Geld verlierst du im Vergleich.`);
  } else {
    urteil = urteilBox('gut', 'Lohnt sich',
      `Reale Rendite ${renditeText(e.renditeReal)} pro Jahr – dein Geld wächst schneller als die Preise. Gegenüber der Alternative (${zahlText(w.vergleich)} %) gewinnst du in heutigem Geld ${centZuText(e.kapitalwert)}.`);
  }

  const kacheln = el('div', { class: 'kacheln' }, [
    kennzahl('Eingezahlt', centZuText(e.eingezahlt), 'Startbetrag + alle Raten'),
    kennzahl(`Endwert nach ${w.jahre} Jahren (nominal)`, centZuText(e.netto), e.steuer ? `nach ${centZuText(e.steuer)} Steuern` : 'aufgezinst mit Zinseszins'),
    kennzahl('Endwert in heutiger Kaufkraft (real)', centZuText(e.real), 'Endwert ÷ Preisanstieg', e.real < e.eingezahlt ? 'negativ' : 'positiv'),
    kennzahl('Kaufkraftverlust durch Inflation', centZuText(e.netto - e.real), `Preise steigen um ${prozentText(e.preisniveau - 1, 0)}`),
    kennzahl('Rendite p.a. nominal / real', `${renditeText(e.rendite)} / ${renditeText(e.renditeReal)}`, 'interner Zinsfuß, nach Kosten und Steuern'),
    kennzahl('Kapitalwert (Barwert-Vorteil)', centZuText(e.kapitalwert), `gegenüber ${zahlText(w.vergleich)} % Vergleichszins, in heutigem Geld`, vorzeichenKlasse(e.kapitalwert)),
  ]);

  const diagramm = el('div', { class: 'diagramm' });
  const zeichne = () => zeichneDiagramm(diagramm, {
    art: 'linie', titel: 'Verlauf der Geldanlage', beschriftungen: ['heute', ...e.jahre.map((j) => `Jahr ${j.jahr}`)],
    serien: [
      { name: 'Wert nominal', werte: [w.start, ...e.jahre.map((j) => j.nominal)], farbe: 'var(--serie-1)', flaeche: true },
      { name: 'Wert real (Kaufkraft)', werte: [w.start, ...e.jahre.map((j) => j.real)], farbe: 'var(--serie-2)' },
      { name: `Alternative (${zahlText(w.vergleich)} %)`, werte: [w.start, ...e.jahre.map((j) => j.alternative)], farbe: 'var(--serie-3)' },
      { name: 'Eingezahlt', werte: [w.start, ...e.jahre.map((j) => j.eingezahlt)], farbe: 'var(--serie-neutral)', gestrichelt: true },
    ],
  });

  const kopf = el('tr', {}, ['Jahr', 'Inflation', 'Eingezahlt', 'Wert nominal', 'Wert real', 'Alternative'].map((t, i) => el('th', { class: i ? 'zahl' : '', text: t })));
  const zeilen = e.jahre.map((j) => el('tr', {}, [
    el('td', { text: String(j.jahr) }), el('td', { class: 'zahl', text: prozentText(j.inflation) }),
    el('td', { class: 'zahl', text: centZuText(j.eingezahlt) }), el('td', { class: 'zahl', text: centZuText(j.nominal) }),
    el('td', { class: 'zahl', text: centZuText(j.real) }), el('td', { class: 'zahl', text: centZuText(j.alternative) }),
  ]));

  const erklaerung = el('details', { class: 'erklaerung' }, [
    el('summary', { text: 'So wurde gerechnet' }),
    el('ol', {}, [
      el('li', { text: `Jeden Monat wächst das Guthaben mit ${zahlText(w.rendite - w.kosten, 2)} % p.a. (Rendite minus Kosten, als Monatszins mit Zinseszins = Aufzinsen), danach kommt die Sparrate dazu.` }),
      el('li', { text: w.steuer ? `Am Ende werden ${zahlText(w.steuer)} % Steuern auf den Gewinn (Endwert − Eingezahltes) abgezogen.` : 'Steuern sind nicht berücksichtigt (Steuersatz 0 %).' }),
      el('li', { text: `Real: Der Endwert wird durch den Preisanstieg geteilt. Mit der gewählten Inflationsannahme steigen die Preise in ${w.jahre} Jahren um ${prozentText(e.preisniveau - 1, 1)}.` }),
      el('li', { text: `Kapitalwert: Alle Einzahlungen und der Endwert werden mit dem Vergleichszins von ${zahlText(w.vergleich)} % auf heute abgezinst und addiert. Positiv = besser als die Alternative.` }),
      el('li', { text: 'Rendite (interner Zinsfuß): der Zinssatz, bei dem der Kapitalwert genau null wäre. Real = nach Abzug der durchschnittlichen Inflation (Fisher-Gleichung).' }),
    ]),
  ]);

  ausgabe.replaceChildren(urteil, kacheln, el('section', { class: 'karte' }, [el('h3', { text: 'Verlauf' }), diagramm]),
    szenarioVergleich(w),
    el('section', { class: 'karte' }, [el('h3', { text: 'Jahr für Jahr' }), el('div', { class: 'tabelle-huelle' }, el('table', { class: 'tabelle' }, [el('thead', {}, kopf), el('tbody', {}, zeilen)]))]),
    erklaerung);
  zeichne();   // erst zeichnen, wenn der Behälter auf der Seite ist (dann ist seine Breite bekannt)
}

function zeigeAnschaffungsErgebnis(ausgabe, w, e) {
  const proJahrText = centZuText(Math.abs(e.proJahr));
  let urteil;
  if (e.kapitalwert >= 0) {
    urteil = urteilBox('gut', 'Lohnt sich finanziell',
      `Kapitalwert ${centZuText(e.kapitalwert)}: In heutigem Geld bringt die Anschaffung so viel mehr als die Alternative mit ${zahlText(w.kalk)} % – das entspricht einem Vorteil von etwa ${proJahrText} pro Jahr.`);
  } else if (w.ertrag === 0) {
    urteil = urteilBox('hinweis', 'Anschaffung zum Nutzen (Konsum)',
      `Finanziell kostet dich das in heutigem Geld ${centZuText(-e.kapitalwert)} – etwa ${proJahrText} pro Jahr, inklusive Wertverlust, laufender Kosten und entgangener Zinsen. Ob es sich lohnt, hängt davon ab, was dir die Nutzung wert ist.`);
  } else {
    urteil = urteilBox('warnung', 'Lohnt sich finanziell nicht',
      `Kapitalwert ${centZuText(e.kapitalwert)}: Die Alternative mit ${zahlText(w.kalk)} % bringt in heutigem Geld mehr – rund ${proJahrText} pro Jahr.`);
  }

  const kacheln = el('div', { class: 'kacheln' }, [
    kennzahl('Einsatz heute', centZuText(e.einsatz), 'Kaufpreis + Nebenkosten'),
    kennzahl(`Verkaufswert nach ${w.jahre} Jahren`, centZuText(e.restwert), `real (heutige Kaufkraft): ${centZuText(e.restwertReal)}`),
    kennzahl('Kapitalwert', centZuText(e.kapitalwert), 'Summe aller abgezinsten Zahlungen – Vorteil gegenüber der Alternative in heutigem Geld', vorzeichenKlasse(e.kapitalwert)),
    kennzahl(e.proJahr >= 0 ? 'Vorteil pro Jahr' : 'Kosten pro Jahr', proJahrText, 'Kapitalwert gleichmäßig auf die Jahre verteilt (Annuität)', vorzeichenKlasse(e.proJahr)),
    kennzahl('Rendite p.a. nominal / real', `${renditeText(e.rendite)} / ${renditeText(e.renditeReal)}`, 'interner Zinsfuß; real = nach Inflation'),
    kennzahl('Amortisation', e.amortisationsjahr ? `nach ${e.amortisationsjahr} Jahr(en)` : 'nicht innerhalb der Laufzeit', 'ab wann die abgezinsten Rückflüsse den Einsatz decken'),
  ]);

  const diagramm = el('div', { class: 'diagramm' });
  const zeichne = () => zeichneDiagramm(diagramm, {
    art: 'balken', titel: 'Kumulierter Barwert', beschriftungen: e.zeilen.map((z) => (z.jahr === 0 ? 'heute' : `Jahr ${z.jahr}`)),
    serien: [{ name: 'Kumulierter Barwert', werte: e.zeilen.map((z) => z.kumuliert), farbe: (wert) => (wert >= 0 ? 'var(--pos)' : 'var(--neg)') }],
  });

  const kopf = el('tr', {}, ['Jahr', 'Erträge', 'Kosten', 'Verkauf', 'Zahlung nominal', 'Zahlung real', 'Abzinsfaktor', 'Barwert', 'Kumuliert']
    .map((t, i) => el('th', { class: i ? 'zahl' : '', text: t })));
  const zeilen = e.zeilen.map((z) => el('tr', {}, [
    el('td', { text: z.jahr === 0 ? 'heute' : String(z.jahr) }),
    el('td', { class: 'zahl', text: z.jahr === 0 ? '' : centZuText(z.ertrag) }),
    el('td', { class: 'zahl', text: z.jahr === 0 ? '' : centZuText(-z.kosten) }),
    el('td', { class: 'zahl', text: z.rest ? centZuText(z.rest) : '' }),
    el('td', { class: `zahl ${vorzeichenKlasse(z.zahlung)}`, text: centZuText(z.zahlung) }),
    el('td', { class: 'zahl', text: centZuText(z.real) }),
    el('td', { class: 'zahl', text: zahlText(z.abzins, 3) }),
    el('td', { class: 'zahl', text: centZuText(z.barwert) }),
    el('td', { class: `zahl ${vorzeichenKlasse(z.kumuliert)}`, text: centZuText(z.kumuliert) }),
  ]));

  const erklaerung = el('details', { class: 'erklaerung' }, [
    el('summary', { text: 'So wurde gerechnet' }),
    el('ol', {}, [
      el('li', { text: `Heute zahlst du ${centZuText(e.einsatz)}. In jedem Jahr fallen Erträge minus Kosten an${w.inflationiert ? ' – beide steigen mit der gewählten Inflation' : ' (feste Beträge)'}.` }),
      el('li', { text: `Am Ende wird zum Verkaufswert verkauft: Kaufpreis × (1 ${w.wert >= 0 ? '+' : '−'} ${zahlText(Math.abs(w.wert))} %) hoch ${w.jahre} = ${centZuText(e.restwert)} (aufgezinst bzw. Wertverlust).` }),
      el('li', { text: `Abzinsen: Jede Zahlung wird mit ${zahlText(w.kalk)} % auf heute zurückgerechnet (Barwert = Zahlung × Abzinsfaktor). Geld in der Zukunft ist weniger wert als Geld heute, weil man es in der Zwischenzeit hätte anlegen können.` }),
      el('li', { text: 'Kapitalwert = Summe aller Barwerte inkl. Einsatz. Positiv heißt: besser als die Alternative. Er ist schon in heutigem Geld – Inflation steckt über die Zahlungen und den Kalkulationszins drin.' }),
      el('li', { text: `Zum Vergleich: Hättest du ${centZuText(e.einsatz)} zu ${zahlText(w.kalk)} % angelegt, hättest du nach ${w.jahre} Jahren ${centZuText(e.alternativeEndwert)} (real ${centZuText(e.alternativeEndwertReal)}).` }),
    ]),
  ]);

  ausgabe.replaceChildren(urteil, kacheln,
    el('section', { class: 'karte' }, [el('h3', { text: 'Kumulierter Barwert – ab wann lohnt es sich?' }), diagramm]),
    szenarioVergleich(w),
    el('section', { class: 'karte' }, [el('h3', { text: 'Zahlungen Jahr für Jahr' }), el('div', { class: 'tabelle-huelle' }, el('table', { class: 'tabelle' }, [el('thead', {}, kopf), el('tbody', {}, zeilen)]))]),
    erklaerung);
  zeichne();
}

function zeigeBausparErgebnis(ausgabe, w, e) {
  const foerderung = e.praemie + e.zulage;
  let urteil;
  if (!e.mitDarlehen) {
    urteil = e.vorteil >= 0
      ? urteilBox('gut', 'Als Geldanlage besser als das Tagesgeld',
        `Bis zur Zuteilung kommst du auf ${centZuText(e.guthabenBeiZuteilung)} – in heutigem Geld ${centZuText(e.vorteil)} mehr als mit ${zahlText(w.vergleich)} % Tagesgeld${foerderung ? ', vor allem dank der staatlichen Förderung' : ''}.`)
      : urteilBox('warnung', 'Als reine Geldanlage schwächer als das Tagesgeld',
        `Wegen Abschlussgebühr, Kontoentgelt und niedrigem Guthabenzins hättest du mit ${zahlText(w.vergleich)} % Tagesgeld in heutigem Geld ${centZuText(-e.vorteil)} mehr. Ein Bausparvertrag lohnt sich meist nur, wenn man das günstige Darlehen auch nutzt.`);
  } else if (!Number.isFinite(e.vorteil)) {
    urteil = urteilBox('gut', 'Bausparen deutlich günstiger',
      `Bei ${zahlText(w.kreditzins)} % Bankzins würde die gleiche Monatsrate von ${centZuText(e.monatsrate)} nicht einmal die Zinsen eines Bankkredits decken.`);
  } else if (e.vorteil >= 0) {
    urteil = urteilBox('gut', 'Lohnt sich gegenüber Tagesgeld + Bankkredit',
      `Wenn Bankkredite bei der Zuteilung ${zahlText(w.kreditzins)} % kosten, sparst du in heutigem Geld ${centZuText(e.vorteil)}. Der Vorteil entsteht durch den heute schon festgeschriebenen Darlehenszins von ${zahlText(w.darlehenszins)} %.`);
  } else {
    urteil = urteilBox('warnung', 'Tagesgeld + Bankkredit wäre günstiger',
      `Bei ${zahlText(w.kreditzins)} % Bankzins wäre die Alternative in heutigem Geld um ${centZuText(-e.vorteil)} günstiger. Abschlussgebühr, Entgelte und der niedrige Guthabenzins wiegen den günstigen Darlehenszins nicht auf.`);
  }

  const kacheln = [
    kennzahl('Zuteilung nach (geschätzt)', dauerText(e.zuteilungsMonat), `wenn ${zahlText(w.mindest, 0)} % Mindestguthaben = ${centZuText(e.zielGuthaben)} erreicht sind`),
    kennzahl('Guthaben bei Zuteilung', centZuText(e.guthabenBeiZuteilung), `real (heutige Kaufkraft): ${centZuText(e.guthabenReal)}`),
    kennzahl('Kosten der Sparphase', centZuText(e.gebuehr + e.entgelte), `Abschlussgebühr ${centZuText(e.gebuehr)} + Entgelte ${centZuText(e.entgelte)}`, 'negativ'),
    kennzahl('Zinsen + Förderung', centZuText(e.zinsen + foerderung), `Guthabenzinsen ${centZuText(e.zinsen)}${foerderung ? `, Förderung ${centZuText(foerderung)}` : ''}`, 'positiv'),
    kennzahl('Rendite der Sparphase', `${renditeText(e.renditeSpar)} / real ${renditeText(e.renditeSparReal)}`, 'nach Gebühren und Entgelten, inkl. Förderung'),
    kennzahl('Kaufkraft der Bausparsumme', centZuText(e.summeReal), `${centZuText(w.summe)} sind bei Zuteilung nur noch so viel heutiges Geld wert`),
  ];
  if (e.mitDarlehen) {
    kacheln.push(
      kennzahl('Bauspardarlehen', centZuText(e.darlehen), `Monatsrate ${centZuText(e.monatsrate)}, abbezahlt nach ${dauerText(e.darlehensMonate)}`),
      kennzahl('Zinskosten Darlehen', centZuText(e.darlehensZinsen), `effektiv ${renditeText(e.effektivzins)} p.a. inkl. Kontoentgelt`, 'negativ'),
      kennzahl('Ab diesem Bankzins lohnt es sich', e.schwelle === null ? 'über 20 %' : e.schwelle === 0 ? 'immer' : `${zahlText(e.schwelle, 2)} %`,
        'Liegen die Kreditzinsen bei Zuteilung darüber, ist Bausparen günstiger'),
      kennzahl('Vorteil (Barwert)', Number.isFinite(e.vorteil) ? centZuText(e.vorteil) : 'sehr groß', `gegenüber Tagesgeld + Bankkredit zu ${zahlText(w.kreditzins)} %`, vorzeichenKlasse(e.vorteil)),
    );
  } else {
    kacheln.push(kennzahl('Vorteil (Barwert)', centZuText(e.vorteil), `gegenüber ${zahlText(w.vergleich)} % Tagesgeld (dort: ${centZuText(e.alternativeBeiZuteilung)})`, vorzeichenKlasse(e.vorteil)));
  }

  const diagramm = el('div', { class: 'diagramm' });
  const serien = [
    { name: 'Bauspar-Guthaben', werte: [0, ...e.jahre.map((j) => (j.phase === 'Sparphase' ? j.guthaben : null))], farbe: 'var(--serie-1)', flaeche: true },
    { name: `Tagesgeld (${zahlText(w.vergleich)} %)`, werte: [e.gebuehr, ...e.jahre.map((j) => j.alternative)], farbe: 'var(--serie-2)' },
  ];
  if (e.mitDarlehen) serien.push({ name: 'Restschuld Bauspardarlehen', werte: [null, ...e.jahre.map((j) => (j.phase === 'Darlehen' ? j.restschuld : null))], farbe: 'var(--serie-3)' });
  const zeichne = () => zeichneDiagramm(diagramm, {
    art: 'linie', titel: 'Guthaben und Restschuld', beschriftungen: ['heute', ...e.jahre.map((j) => `Jahr ${j.jahr}`)], serien,
  });

  const kopf = el('tr', {}, ['Jahr', 'Phase', 'Guthaben', 'Restschuld'].map((t, i) => el('th', { class: i > 1 ? 'zahl' : '', text: t })));
  const zeilen = e.jahre.map((j) => el('tr', {}, [
    el('td', { text: String(j.jahr) }), el('td', { text: j.phase }),
    el('td', { class: 'zahl', text: j.phase === 'Sparphase' ? centZuText(j.guthaben) : '' }),
    el('td', { class: 'zahl', text: j.phase === 'Darlehen' ? centZuText(j.restschuld) : '' }),
  ]));

  const alt = e.alternative;
  const erklaerung = el('details', { class: 'erklaerung' }, [
    el('summary', { text: 'So wurde gerechnet' }),
    el('ol', {}, [
      el('li', { text: `Zu Beginn wird die Abschlussgebühr fällig (${centZuText(e.gebuehr)}). Danach sparst du monatlich ${centZuText(w.rate)}. Die Bausparkasse verzinst das Guthaben mit ${zahlText(w.guthabenzins, 2)} % und schreibt die Zinsen jährlich gut; das Kontoentgelt wird jährlich abgezogen.` }),
      el('li', { text: `Zuteilung, sobald ${zahlText(w.mindest, 0)} % der Bausparsumme angespart sind. In der Praxis zählt zusätzlich die Bewertungszahl – die Zuteilung kann also später kommen und ist nicht garantiert.` }),
      el('li', { text: e.mitDarlehen
        ? `Dann erhältst du die volle Bausparsumme: dein Guthaben plus ${centZuText(e.darlehen)} Darlehen zu ${zahlText(w.darlehenszins)} %. Die Monatsrate beträgt ${zahlText(w.tilgung)} ‰ der Bausparsumme = ${centZuText(e.monatsrate)}.`
        : 'Das Darlehen wird nicht genutzt – das Guthaben wird ausgezahlt.' }),
      el('li', { text: e.mitDarlehen && alt
        ? `Vergleich: Dieselben Beträge (inkl. Gebühr) aufs Tagesgeld zu ${zahlText(w.vergleich)} % ergeben bei Zuteilung ${centZuText(e.alternativeBeiZuteilung)}. Der Rest (${centZuText(alt.kredit)}) wird per Bankkredit zu ${zahlText(w.kreditzins)} % mit derselben Monatsrate abbezahlt${alt.abbezahlt ? ` – in ${dauerText(alt.monate)}, Zinsen ${centZuText(alt.zinsen)}` : ''}.`
        : `Vergleich: Dieselben Beträge aufs Tagesgeld zu ${zahlText(w.vergleich)} % ergeben ${centZuText(e.alternativeBeiZuteilung)}.` }),
      el('li', { text: `Vorteil (Barwert): Alle Zahlungen beider Wege werden mit dem Tagesgeldzins auf heute abgezinst und verglichen. Positiv = Bausparen ist günstiger.` }),
      el('li', { text: `Real: Mit der gewählten Inflationsannahme steigen die Preise bis zur Zuteilung um ${prozentText(e.preisniveauZuteilung - 1)}. Deshalb kann die Bausparsumme dann weniger finanzieren als heute.` }),
      w.praemie || w.zulage ? el('li', { text: [w.praemie ? `${BAUSPAR_FOERDERUNG.praemie.name}: ${BAUSPAR_FOERDERUNG.praemie.hinweis}` : '', w.zulage ? `${BAUSPAR_FOERDERUNG.zulage.name}: ${BAUSPAR_FOERDERUNG.zulage.hinweis}` : ''].filter(Boolean).join(' ') }) : null,
    ]),
  ]);

  ausgabe.replaceChildren(urteil, el('div', { class: 'kacheln' }, kacheln),
    el('section', { class: 'karte' }, [el('h3', { text: 'Verlauf: Guthaben und Restschuld' }), diagramm]),
    szenarioVergleich(w),
    el('section', { class: 'karte' }, [el('h3', { text: 'Jahr für Jahr' }), el('div', { class: 'tabelle-huelle' }, el('table', { class: 'tabelle' }, [el('thead', {}, kopf), el('tbody', {}, zeilen)]))]),
    erklaerung);
  zeichne();
}

// ---------------------------------------------------------------------
// Szenario-Vergleich: dieselbe Berechnung mit jeder Inflationsannahme
// ---------------------------------------------------------------------

// Spalten je Rechnerart: was sich mit der Inflation ändert
const VERGLEICH_SPALTEN = {
  sparplan: [
    { titel: 'Endwert real', wert: (e) => e.real, text: centZuText },
    { titel: 'Rendite real p.a.', wert: (e) => e.renditeReal, text: renditeText },
  ],
  anschaffung: [
    { titel: 'Kapitalwert', wert: (e) => e.kapitalwert, text: centZuText, vorzeichen: true },
    { titel: 'Verkaufswert real', wert: (e) => e.restwertReal, text: centZuText },
    { titel: 'Rendite real p.a.', wert: (e) => e.renditeReal, text: renditeText },
  ],
  bausparen: [
    { titel: 'Bausparsumme real', wert: (e) => e.summeReal, text: centZuText },
    { titel: 'Guthaben real', wert: (e) => e.guthabenReal, text: centZuText },
    { titel: 'Rendite Sparphase real', wert: (e) => e.renditeSparReal, text: renditeText },
  ],
};

function szenarioVergleich(w) {
  const spalten = VERGLEICH_SPALTEN[rechner.art];
  const gewaehlt = aktuellesSzenario().id;
  const ergebnisse = INFLATIONS_SZENARIEN
    .filter((s) => s.id !== 'eigene' || s.id === gewaehlt)
    .map((s) => ({ s, e: mitSzenario(s.id, () => BERECHNUNG[rechner.art](w)) }))
    .filter(({ e }) => !e.fehler);
  const inflationMittel = (e) => (e.art === 'bausparen' ? Math.pow(e.preisniveauZuteilung, 12 / e.zuteilungsMonat) - 1 : e.inflationMittel);

  const kopf = el('tr', {}, [el('th', { text: 'Inflationsannahme' }), el('th', { class: 'zahl', text: 'Ø Inflation' }),
    ...spalten.map((sp) => el('th', { class: 'zahl', text: sp.titel }))]);
  const zeilen = ergebnisse.map(({ s, e }) => el('tr', { class: s.id === gewaehlt ? 'zeile-aktiv' : '' }, [
    el('td', { class: 'umbruch' }, [s.name, s.id === gewaehlt ? el('span', { class: 'abzeichen klein', text: 'gewählt' }) : null]),
    el('td', { class: 'zahl', text: prozentText(inflationMittel(e), 2) }),
    ...spalten.map((sp) => {
      const v = sp.wert(e);
      return el('td', { class: `zahl ${sp.vorzeichen && v !== null ? vorzeichenKlasse(v) : ''}`, text: sp.text(v) });
    }),
  ]));

  // Bandbreite der ersten Kennzahl
  const haupt = spalten[0];
  const werte = ergebnisse.map(({ e }) => haupt.wert(e)).filter((v) => v !== null && Number.isFinite(v));
  const spanne = werte.length ? `Je nach Inflationsannahme liegt „${haupt.titel}“ zwischen ${haupt.text(Math.min(...werte))} und ${haupt.text(Math.max(...werte))}.` : '';

  return el('section', { class: 'karte' }, [
    el('h3', { text: 'Was, wenn die Inflation anders kommt?' }),
    el('p', { class: 'hinweis', text: `Dieselbe Berechnung mit jeder Inflationsannahme. ${spanne} Werte ohne Inflationsbezug (z. B. der nominale Endwert) bleiben gleich.` }),
    el('div', { class: 'tabelle-huelle' }, el('table', { class: 'tabelle' }, [el('thead', {}, kopf), el('tbody', {}, zeilen)])),
  ]);
}

function speichereRechnerProjekt() {
  const name = $('rechner-name').value.trim();
  const { werte, fehler } = leseRechnerFormular();
  if (!name) { $('rechner-fehler').textContent = 'Bitte gib der Berechnung einen Namen, z. B. „Sparplan Rente“.'; $('rechner-fehler').hidden = false; return; }
  if (fehler.length) return;
  const vorhanden = daten.sparprojekte.find((p) => p.name === name && p.art === rechner.art);
  if (vorhanden) { if (!confirm(`„${name}“ gibt es schon. Überschreiben?`)) return; Object.assign(vorhanden, { werte, inflation: rechner.inflation }); }
  else daten.sparprojekte.push({ id: neueId(), art: rechner.art, name, werte, inflation: rechner.inflation });
  speichere();
  zeigeRechnerListe();
}

function zeigeRechnerListe() {
  const tabelle = $('rechner-liste');
  if (daten.sparprojekte.length === 0) {
    tabelle.replaceChildren(el('tbody', {}, el('tr', {}, el('td', { class: 'leer', text: 'Noch keine gespeicherten Berechnungen.' }))));
    return;
  }
  const kopf = el('tr', {}, [el('th', { text: 'Name' }), el('th', { text: 'Art' }), el('th', { class: 'zahl', text: 'Vorteil (Barwert)' }), el('th', { class: 'zahl', text: 'Rendite real' }), el('th', { text: '' })]);
  const zeilen = daten.sparprojekte.map((p) => {
    const werte = { ...STANDARD_WERTE[p.art], ...p.werte };
    const inflation = typeof p.inflation === 'string' ? p.inflation : 'global';
    const k = listenKennwerte(mitSzenario(inflation, () => BERECHNUNG[p.art](werte)));
    const laden = el('button', { type: 'button', class: 'knopf-klein', text: 'Öffnen' });
    laden.addEventListener('click', () => {
      rechner = { art: p.art, name: p.name, werte, info: '', inflation };
      $('rechner-inflation').value = inflation;
      baueRechnerFormular();
      $('rechner-formular').scrollIntoView({ behavior: 'smooth' });
    });
    const loeschen = el('button', { type: 'button', class: 'knopf-klein knopf-gefahr', text: 'Löschen' });
    loeschen.addEventListener('click', () => {
      if (!confirm(`„${p.name}“ löschen?`)) return;
      daten.sparprojekte = daten.sparprojekte.filter((x) => x.id !== p.id);
      speichere();
      zeigeRechnerListe();
    });
    return el('tr', {}, [
      el('td', { class: 'umbruch', text: p.name }),
      el('td', { text: ART_NAMEN[p.art] }),
      el('td', { class: `zahl ${k.wert === null ? '' : vorzeichenKlasse(k.wert)}`, text: k.wert === null ? '–' : Number.isFinite(k.wert) ? centZuText(k.wert) : 'sehr groß' }),
      el('td', { class: 'zahl', text: renditeText(k.real) }),
      el('td', { class: 'aktionen' }, [laden, loeschen]),
    ]);
  });
  tabelle.replaceChildren(el('thead', {}, kopf), el('tbody', {}, zeilen));
}

// ---------------------------------------------------------------------
// Reiter „Inflation“
// ---------------------------------------------------------------------

const verlinkt = (text, link) => el('a', { href: link, target: '_blank', rel: 'noopener noreferrer', text });
const monatJahr = (iso) => (iso.length === 7 ? `${iso.slice(5, 7)}/${iso.slice(0, 4)}` : datumDeutsch(iso));

function zeigeInflation() {
  const warnung = datenWarnung();
  $('inflation-stand').textContent = warnung
    ? `⚠ ${warnung}`
    : `Eingebaute Prognosen: Stand ${datumDeutsch(INFLATION_DATENSTAND)}. Mit „live“ markierte Zeilen werden automatisch aktualisiert.`;
  $('inflation-stand').classList.toggle('warntext', !!warnung);

  const a = INFLATION_AKTUELL;
  $('inflation-aktuell').replaceChildren(
    el('span', { class: 'kachel-titel', text: `Aktuelle Inflation in Deutschland – ${a.zeitraum}` }),
    el('span', { class: 'kachel-wert', text: `${zahlText(a.wert)} %` }),
    el('span', { class: 'kachel-erklaerung' }, [`${a.messgroesse}. Quelle: `, verlinkt(a.quelle, a.link),
      a.live ? `, automatisch abgerufen am ${datumDeutsch(a.veroeffentlicht)}` : `, ${datumDeutsch(a.veroeffentlicht)}`]),
    a.live ? el('span', { class: 'live-marke', text: 'live' }) : null,
  );

  // Auswahl der Erwartungsart, nach Gruppen
  const gruppen = [...new Set(INFLATIONS_SZENARIEN.map((s) => s.gruppe))];
  $('inflation-szenarien').replaceChildren(...gruppen.flatMap((g) => [
    el('div', { class: 'szenario-gruppe', text: g }),
    ...INFLATIONS_SZENARIEN.filter((s) => s.gruppe === g).map((s) => {
      const radio = el('input', { type: 'radio', name: 'inflationsart', value: s.id });
      radio.checked = s.id === aktuellesSzenario().id;
      radio.addEventListener('change', () => { daten.sparen.inflationsArt = s.id; speichere(); aktualisiereSparen(); });
      return el('label', { class: `szenario${radio.checked ? ' gewaehlt' : ''}` }, [
        radio,
        el('span', { class: 'szenario-text' }, [
          el('strong', { text: s.name }),
          el('span', { class: 'szenario-pfad', text: pfadBeschreibung(s) }),
          el('span', { class: 'hinweis', text: s.erklaerung }),
        ]),
      ]);
    }),
  ]));

  // Statistische Auswertung aller Erwartungen
  const zahl2 = (x) => `${zahlText(x, 2)} %`;
  const statZeile = (titel, werte) => {
    const st = statistik(werte);
    return el('tr', {}, [
      el('td', { text: titel }), el('td', { class: 'zahl', text: String(st.n) }),
      el('td', { class: 'zahl', text: zahl2(st.mittel) }), el('td', { class: 'zahl', text: zahl2(st.median) }),
      el('td', { class: 'zahl', text: st.n > 1 ? zahl2(st.sd) : '–' }),
      el('td', { class: 'zahl', text: zahl2(st.min) }), el('td', { class: 'zahl', text: zahl2(st.max) }),
    ]);
  };
  $('inflation-statistik').replaceChildren(
    el('thead', {}, el('tr', {}, ['Zeitraum', 'Werte', 'Mittelwert', 'Median', 'Standardabw.', 'Minimum', 'Maximum']
      .map((t, i) => el('th', { class: i ? 'zahl' : '', text: t })))),
    el('tbody', {}, [
      ...STATISTIK_JAHRE.map((j) => statZeile(String(j), erwartungenFuerJahr(j))),
      statZeile('langfristig (5 Jahre und mehr)', langfristigeErwartungen()),
    ]),
  );
  if (document.activeElement !== $('inflation-eigene')) $('inflation-eigene').value = String(daten.sparen.eigeneInflation).replace('.', ',');
  $('inflation-eigene-feld').hidden = aktuellesSzenario().id !== 'eigene';

  // Quellen-Tabelle
  // Jahresspalten wandern mit: laufendes Jahr und die zwei folgenden
  const j0 = new Date().getFullYear(), [ja, jb, jc] = [j0, j0 + 1, j0 + 2];
  const kopf = el('tr', {}, ['Quelle', 'Art / Messgröße', String(ja), String(jb), String(jc), 'langfristig', 'Stand'].map((t, i) => el('th', { class: i >= 2 && i <= 5 ? 'zahl' : '', text: t })));
  const wert = (x) => (x === undefined || x === null ? '–' : `${zahlText(x)} %`);
  const zeilen = INFLATION_QUELLEN.map((q) => {
    const umfrage = q.naechste12Monate !== undefined;
    return el('tr', {}, [
      el('td', { class: 'umbruch' }, [verlinkt(q.name, q.link), q.live ? el('span', { class: 'live-marke', text: 'live' }) : null]),
      el('td', { class: 'umbruch', text: `${q.art} · ${q.messgroesse}` }),
      el('td', { class: 'zahl', text: umfrage ? '' : wert(q.jahre?.[ja]) }),
      el('td', { class: 'zahl', text: umfrage ? `12 Mon.: ${wert(q.naechste12Monate)}` : wert(q.jahre?.[jb]) }),
      el('td', { class: 'zahl', text: umfrage ? (q.in3Jahren ? `3 J.: ${wert(q.in3Jahren)}` : '') : wert(q.jahre?.[jc]) }),
      el('td', { class: 'zahl', text: q.in5Jahren ? `5 J.: ${wert(q.in5Jahren)}` : q.langfristig ? `${wert(q.langfristig)} (${q.langfristigText})` : '–' }),
      el('td', { text: monatJahr(q.stand) }),
    ]);
  });
  const schnitt = el('tr', { class: 'zeile-summe' }, [
    el('td', { text: 'Durchschnitt der Deutschland-Prognosen' }), el('td', { text: 'fließt in „Prognosen der Institutionen“ ein' }),
    el('td', { class: 'zahl', text: wert(prognoseDurchschnitt(ja)) }), el('td', { class: 'zahl', text: wert(prognoseDurchschnitt(jb)) }),
    el('td', { class: 'zahl', text: wert(prognoseDurchschnitt(jc)) }), el('td', { class: 'zahl', text: '' }), el('td', { text: '' }),
  ]);
  $('inflation-quellen').replaceChildren(el('thead', {}, kopf), el('tbody', {}, [...zeilen, schnitt]));

  // Rückblick
  const jahre = Object.keys(INFLATION_HISTORIE).sort();
  const diagramm = $('inflation-historie');
  const alsProzent = (x) => `${zahlText(x)} %`;
  zeichneDiagramm(diagramm, {
    art: 'balken', titel: 'Inflationsrate in Deutschland pro Jahr', beschriftungen: jahre,
    serien: [{ name: 'Inflationsrate', werte: jahre.map((j) => INFLATION_HISTORIE[j]), farbe: 'var(--serie-1)' }],
    format: { achse: (x) => `${zahlText(x, 0)} %`, wert: alsProzent },
    referenz: { wert: 2, text: 'EZB-Ziel 2 %' },
  });
  $('inflation-historie-quelle').replaceChildren('Quelle: ', verlinkt(INFLATION_HISTORIE_QUELLE.quelle, INFLATION_HISTORIE_QUELLE.link),
    ` · Ø 10 Jahre: ${zahlText(historischerDurchschnitt())} %`,
    ...Object.entries(INFLATION_HISTORIE_HERKUNFT).map(([j, herkunft]) => ` · ${j}: ${herkunft}`));
}

// ---------------------------------------------------------------------
// Neuzeichnen & Start
// ---------------------------------------------------------------------

function aktualisiereSparen() {
  zeigeInflationsBanner();
  zeigeSparquote();
  zeigeInflation();
  fuelleSzenarioAuswahl($('rechner-inflation'), true);
  zeigeRechnerListe();
  if ($('rechner-felder').children.length) berechneUndZeige();
}

// Speichert eine Zahl aus einem Eingabefeld in die Spar-Einstellungen
function verbindeEinstellung(id, feld, pruefe) {
  $(id).addEventListener('change', () => {
    const wert = leseZahl($(id).value);
    const ok = wert !== null && pruefe(wert);
    $(id).classList.toggle('ungueltig', !ok);
    if (!ok) return;
    daten.sparen[feld] = wert;
    speichere();
    aktualisiereSparen();
  });
}

function starteSparen() {
  verbindeEinstellung('sq-ziel', 'zielQuote', (w) => w >= 0 && w <= 100);
  verbindeEinstellung('sq-jahre', 'jahre', (w) => Number.isInteger(w) && w >= 1 && w <= 60);
  verbindeEinstellung('sq-rendite', 'rendite', (w) => w >= -100 && w <= 100);
  verbindeEinstellung('inflation-eigene', 'eigeneInflation', (w) => w >= -10 && w <= 50);
  $('sq-start').addEventListener('change', zeigeSparquote);

  $('rechner-vorlagen').replaceChildren(...RECHNER_VORLAGEN.map((v) => {
    const knopf = el('button', { type: 'button', text: v.name });
    knopf.addEventListener('click', () => { rechner = { art: v.art, name: v.name, werte: { ...v.werte }, info: v.info, inflation: rechner.inflation }; baueRechnerFormular(); });
    return knopf;
  }));
  $('rechner-art').addEventListener('change', () => {
    rechner = { art: $('rechner-art').value, name: $('rechner-name').value, werte: { ...STANDARD_WERTE[$('rechner-art').value] }, info: '', inflation: rechner.inflation };
    baueRechnerFormular();
  });
  fuelleSzenarioAuswahl($('rechner-inflation'), true);
  $('rechner-inflation').addEventListener('change', () => { rechner.inflation = $('rechner-inflation').value; berechneUndZeige(); });
  $('rechner-formular').addEventListener('submit', (e) => { e.preventDefault(); speichereRechnerProjekt(); });
  baueRechnerFormular();
}
