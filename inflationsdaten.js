// =====================================================================
// Inflationsdaten mit Quellen – fest eingebaut, die App bleibt offline.
//
// DATENSTAND: 01.12.2026
// Ein Teil der Werte wird automatisch aus dem Internet aktualisiert (siehe livedaten.js):
//   aktuelle HVPI-Rate (Eurostat), EZB-Profi-Umfrage (SPF), EZB-Verbraucherumfrage (CES).
// Die übrigen Werte veralten. Bitte regelmäßig prüfen und aktualisieren, v. a.:
//   - Destatis: endgültige Inflationsrate November am 10.12.2026
//   - Bundesbank: neue Deutschland-Prognose im Dezember 2026
//   - EZB: neue Stabsprojektionen im Dezember 2026
// Nur Werte aus den Originalquellen (Pressemitteilungen, Gutachten) eintragen.
//
// VPI  = Verbraucherpreisindex (nationale Messung von Destatis)
// HVPI = Harmonisierter Verbraucherpreisindex (EU-weit vergleichbar)
// Beide unterscheiden sich meist nur um wenige Zehntel.
// =====================================================================

'use strict';

const INFLATION_DATENSTAND = '2026-12-01';

// Aktuellste gemessene Inflationsrate in Deutschland
const INFLATION_AKTUELL = {
  wert: 2.6,
  monat: '2026-11',
  zeitraum: 'November 2026 (vorläufig)',
  messgroesse: 'VPI Deutschland, ggü. Vorjahresmonat (HVPI: 2,7 %)',
  quelle: 'Statistisches Bundesamt (Destatis)',
  veroeffentlicht: '2026-11-30',
  link: 'https://www.destatis.de/DE/Presse/Pressemitteilungen/2026/11/PD26_417_611.html',
};

// Gemessene Jahresinflation in Deutschland (VPI, Jahresdurchschnitt), Destatis
const INFLATION_HISTORIE = {
  2016: 0.5, 2017: 1.5, 2018: 1.8, 2019: 1.4, 2020: 0.5,
  2021: 3.1, 2022: 6.9, 2023: 5.9, 2024: 2.2, 2025: 2.2,
};
// Jahre, die nachträglich aus Live-Daten ergänzt wurden: Jahr -> Beschreibung der Herkunft
const INFLATION_HISTORIE_HERKUNFT = {};
const INFLATION_HISTORIE_QUELLE = {
  quelle: 'Statistisches Bundesamt (Destatis), Jahresdurchschnitte',
  link: 'https://www.destatis.de/DE/Presse/Pressemitteilungen/2026/01/PD26_019_611.html',
};

// Prognosen und Umfragen. jahre: Inflationsrate in % pro Kalenderjahr.
// inDurchschnitt: fließt in den Durchschnitt der Institutionen ein (nur Deutschland-Prognosen).
const INFLATION_QUELLEN = [
  {
    id: 'eu',
    name: 'Europäische Kommission – Herbstprognose 2026',
    art: 'Prognose', messgroesse: 'HVPI Deutschland',
    jahre: { 2026: 2.9, 2027: 3.2, 2028: 2.0 },
    stand: '2026-11-17', inDurchschnitt: true,
    link: 'https://economy-finance.ec.europa.eu/economic-surveillance-eu-member-states/country-pages/germany/economic-forecast-germany_en',
  },
  {
    id: 'svr',
    name: 'Sachverständigenrat – Jahresgutachten 2026/27',
    art: 'Prognose', messgroesse: 'VPI Deutschland',
    jahre: { 2026: 2.8, 2027: 3.3 },
    stand: '2026-11', inDurchschnitt: true,
    link: 'https://www.sachverstaendigenrat-wirtschaft.de/fileadmin/dateiablage/gutachten/jg202627/JG202627_Kurzfassung.pdf',
  },
  {
    id: 'breg',
    name: 'Bundesregierung – Herbstprojektion 2026',
    art: 'Prognose', messgroesse: 'VPI Deutschland',
    jahre: { 2026: 2.7, 2027: 3.0 },
    stand: '2026-10', inDurchschnitt: true,
    link: 'https://gemeinschaftsdiagnose.de/wp-content/uploads/2026/10/GD26H_Herbstprojektion_2026_Befuerwortung-BReg.pdf',
  },
  {
    id: 'gd',
    name: 'Gemeinschaftsdiagnose Herbst 2026 (DIW, ifo, IfW, IWH, RWI)',
    art: 'Prognose', messgroesse: 'VPI Deutschland',
    jahre: { 2026: 2.8, 2027: 3.2, 2028: 2.0 },
    stand: '2026-09-24', inDurchschnitt: true,
    link: 'https://gemeinschaftsdiagnose.de/wp-content/uploads/2026/09/GD26H_PM_de.pdf',
  },
  {
    id: 'bbk',
    name: 'Deutsche Bundesbank – Deutschland-Prognose Juni 2026',
    art: 'Prognose', messgroesse: 'HVPI Deutschland',
    jahre: { 2026: 2.9, 2027: 2.7, 2028: 1.9 },
    stand: '2026-06-12', inDurchschnitt: true,
    link: 'https://www.bundesbank.de/de/presse/pressemitteilungen/deutschland-prognose-der-bundesbank-energiepreis-schock-bremst-konjunkturerholung-964728',
  },
  {
    id: 'ezb',
    name: 'EZB-Stab – Projektionen September 2026',
    art: 'Prognose', messgroesse: 'HVPI Euroraum',
    jahre: { 2026: 3.0, 2027: 2.5, 2028: 2.1 },
    stand: '2026-09', inDurchschnitt: false,
    link: 'https://www.ecb.europa.eu/press/projections/html/ecb.projections202609_ecbstaff~8e340fc69d.de.html',
  },
  {
    id: 'spf', runde: '2026-Q4',
    name: 'EZB – Umfrage unter Profi-Prognostikern (SPF), Q4 2026',
    art: 'Umfrage (Fachleute)', messgroesse: 'HVPI Euroraum',
    jahre: { 2026: 3.0, 2027: 2.6, 2028: 2.0 }, langfristig: 2.0, langfristigText: 'für 2031',
    stand: '2026-10-30', inDurchschnitt: false,
    link: 'https://www.ecb.europa.eu/stats/ecb_surveys/survey_of_professional_forecasters/html/ecb.spf2026q4.en.html',
  },
  {
    id: 'bbk_haushalte',
    name: 'Bundesbank – Online-Panel Haushalte, Oktober 2026',
    art: 'Umfrage (Haushalte)', messgroesse: 'Erwartung für die nächsten 12 Monate, Deutschland',
    naechste12Monate: 3.5,
    stand: '2026-10', inDurchschnitt: false,
    link: 'https://www.bundesbank.de/de/statistiken/konjunktur-und-preise/bundesbank-online-panel-haushalte',
  },
  {
    id: 'ces', monat: '2026-08', gebiet: 'Euroraum',
    name: 'EZB – Verbrauchererwartungen (CES), August 2026',
    art: 'Umfrage (Haushalte)', messgroesse: 'Median-Erwartung Euroraum: 12 Monate / 3 Jahre / 5 Jahre',
    naechste12Monate: 3.0, in3Jahren: 2.9, in5Jahren: 2.5,
    stand: '2026-09-18', inDurchschnitt: false,
    link: 'https://www.bundesbank.de/resource/blob/959096/d8bad57e388f664ff7daf862314b9899/472B63F073F071307366337C94F8C870/2026-09-18-verbrauchererwartungen-download.pdf',
  },
];

// ---------------------------------------------------------------------
// Berechnete Hilfswerte
// ---------------------------------------------------------------------

const rundeAufZehntel = (x) => Math.round(x * 10) / 10;

// Durchschnitt aller Deutschland-Prognosen für ein Jahr (null, wenn keine vorliegt)
function prognoseDurchschnitt(jahr) {
  const werte = INFLATION_QUELLEN.filter((q) => q.inDurchschnitt && q.jahre && q.jahre[jahr] !== undefined)
    .map((q) => q.jahre[jahr]);
  return werte.length ? rundeAufZehntel(werte.reduce((a, b) => a + b, 0) / werte.length) : null;
}

// Durchschnitt der letzten 10 gemessenen Jahre
function historischerDurchschnitt() {
  const jahre = Object.keys(INFLATION_HISTORIE).map(Number).sort((a, b) => b - a).slice(0, 10);
  return rundeAufZehntel(jahre.reduce((s, j) => s + INFLATION_HISTORIE[j], 0) / jahre.length);
}

// ---------------------------------------------------------------------
// Statistische Auswertung aller Erwartungen (Prognosen + Umfragen)
// ---------------------------------------------------------------------

// Kennzahlen einer Liste von Werten: Anzahl, Mittelwert, Median, Standardabweichung, Min, Max
function statistik(werte) {
  const n = werte.length;
  if (n === 0) return null;
  const sortiert = [...werte].sort((a, b) => a - b);
  const mittel = werte.reduce((a, b) => a + b, 0) / n;
  const median = n % 2 ? sortiert[(n - 1) / 2] : (sortiert[n / 2 - 1] + sortiert[n / 2]) / 2;
  // Stichproben-Standardabweichung (geteilt durch n − 1)
  const sd = n > 1 ? Math.sqrt(werte.reduce((s, w) => s + (w - mittel) ** 2, 0) / (n - 1)) : 0;
  return { n, mittel, median, sd, min: sortiert[0], max: sortiert[n - 1] };
}

// Alle Erwartungswerte für ein Kalenderjahr. Umfragewerte („nächste 12 Monate“, „in 3 Jahren“)
// werden dem Jahr zugeordnet, auf das sie sich vom Umfragezeitpunkt aus beziehen.
function erwartungenFuerJahr(jahr) {
  const werte = [];
  for (const q of INFLATION_QUELLEN) {
    const umfrageJahr = Number(q.stand.slice(0, 4));
    if (q.jahre && q.jahre[jahr] !== undefined) werte.push(q.jahre[jahr]);
    if (q.naechste12Monate !== undefined && jahr === umfrageJahr + 1) werte.push(q.naechste12Monate);
    if (q.in3Jahren !== undefined && jahr === umfrageJahr + 3) werte.push(q.in3Jahren);
  }
  return werte;
}

// Langfristige Erwartungen (5 Jahre und mehr)
function langfristigeErwartungen() {
  const werte = [];
  for (const q of INFLATION_QUELLEN) {
    if (q.langfristig !== undefined) werte.push(q.langfristig);
    if (q.in5Jahren !== undefined) werte.push(q.in5Jahren);
  }
  return werte;
}

// Jahre mit mindestens 2 Werten bekommen eigene Statistik, sonst gilt der langfristige Wert.
// Wird in baueSzenarien() neu bestimmt (ab dem laufenden Jahr, 5 Jahre weit).
let STATISTIK_JAHRE = [];
const rundeAufHundertstel = (x) => Math.round(x * 100) / 100;

function statistikPfad(auswahl) {
  const jahre = {};
  for (const j of STATISTIK_JAHRE) jahre[j] = rundeAufHundertstel(auswahl(statistik(erwartungenFuerJahr(j))));
  return { jahre, danach: rundeAufHundertstel(auswahl(statistik(langfristigeErwartungen()))) };
}

const quelleMitId = (id) => INFLATION_QUELLEN.find((q) => q.id === id);

// Jahre, für die mindestens eine Deutschland-Prognose vorliegt
function prognoseJahre() {
  const jahre = new Set();
  for (const q of INFLATION_QUELLEN) if (q.inDurchschnitt && q.jahre) Object.keys(q.jahre).forEach((j) => jahre.add(Number(j)));
  return [...jahre].sort((a, b) => a - b);
}

// ---------------------------------------------------------------------
// Inflations-Szenarien („Erwartungsarten“), aus denen der Nutzer wählt.
// jahre: feste Werte für bestimmte Kalenderjahre; danach gilt "danach".
// ---------------------------------------------------------------------

// Die Liste wird von baueSzenarien() gefüllt – und neu gefüllt, wenn Live-Daten eintreffen.
const INFLATIONS_SZENARIEN = [];

function erstelleSzenarien() {
  const SPF = quelleMitId('spf');
  const HAUSHALTE_DE = quelleMitId('bbk_haushalte');
  const HAUSHALTE_EZB = quelleMitId('ces');
  return [
  {
    id: 'verankert', gruppe: 'Zielwert',
    name: 'Verankert am EZB-Ziel',
    kurz: 'konstant 2,0 %',
    erklaerung: 'Die EZB strebt mittelfristig 2 % Inflation an. „Verankert“ heißt: Menschen und Unternehmen vertrauen darauf, dass die Inflation langfristig dorthin zurückkehrt – auch wenn sie gerade höher ist. Gute Annahme für lange Zeiträume.',
    jahre: {}, danach: 2.0,
  },
  {
    id: 'prognosen', gruppe: 'Prognosen und Statistik',
    name: 'Prognosen der Institutionen',
    kurz: 'Durchschnitt der Deutschland-Prognosen, danach 2,0 %',
    erklaerung: 'Mittelwert der aktuellen Prognosen von EU-Kommission, Sachverständigenrat, Bundesregierung, Gemeinschaftsdiagnose und Bundesbank für die nächsten Jahre. Danach wird angenommen, dass die Inflation zum langfristigen Erwartungswert der Fachleute (2,0 %) zurückkehrt.',
    jahre: Object.fromEntries(prognoseJahre().map((j) => [j, prognoseDurchschnitt(j)])),
    danach: SPF.langfristig,
  },
  {
    id: 'stat_mittel', gruppe: 'Prognosen und Statistik',
    name: 'Statistischer Mittelwert aller Erwartungen',
    kurz: 'arithmetisches Mittel aller Prognosen und Umfragen',
    erklaerung: 'Für jedes Jahr wird der Durchschnitt aller verfügbaren Werte gebildet – Prognosen für Deutschland und den Euroraum, Fachleute- und Haushaltsumfragen. Danach gilt der Mittelwert der langfristigen Erwartungen. Breiteste Datengrundlage.',
    ...statistikPfad((s) => s.mittel),
  },
  {
    id: 'stat_median', gruppe: 'Prognosen und Statistik',
    name: 'Median aller Erwartungen',
    kurz: 'mittlerer Wert – unempfindlich gegen Ausreißer',
    erklaerung: 'Der Median ist der Wert in der Mitte, wenn man alle Erwartungen der Größe nach sortiert: Die Hälfte liegt darüber, die Hälfte darunter. Einzelne sehr hohe oder niedrige Schätzungen verschieben ihn kaum.',
    ...statistikPfad((s) => s.median),
  },
  {
    id: 'stat_unten', gruppe: 'Prognosen und Statistik',
    name: 'Untere Bandbreite (Mittelwert − 1 Standardabweichung)',
    kurz: 'eher niedrige Inflation – optimistisch',
    erklaerung: 'Die Standardabweichung misst, wie weit die Erwartungen auseinanderliegen. Mittelwert minus eine Standardabweichung ist eine statistisch begründete „günstige“ Annahme: Bei normal verteilten Schätzungen liegen nur etwa 16 % noch darunter.',
    ...statistikPfad((s) => s.mittel - s.sd),
  },
  {
    id: 'stat_oben', gruppe: 'Prognosen und Statistik',
    name: 'Obere Bandbreite (Mittelwert + 1 Standardabweichung)',
    kurz: 'eher hohe Inflation – vorsichtig',
    erklaerung: 'Mittelwert plus eine Standardabweichung: eine statistisch begründete vorsichtige Annahme. Nur etwa 16 % der Schätzungen liegen (bei Normalverteilung) noch darüber. Gut, um zu prüfen, ob eine Geldanlage auch bei höherer Inflation noch trägt.',
    ...statistikPfad((s) => s.mittel + s.sd),
  },
  {
    id: 'profis', gruppe: 'Umfragen',
    name: 'Erwartung der Fachleute (Umfrage)',
    kurz: 'EZB-Umfrage unter Profi-Prognostikern',
    erklaerung: 'Rund 50–60 Fachleute aus Banken und Forschung werden vierteljährlich von der EZB befragt. Ihre langfristige Erwartung gilt als wichtigster Maßstab, ob Inflationserwartungen „verankert“ sind. Achtung: Werte gelten für den Euroraum.',
    jahre: { ...SPF.jahre }, danach: SPF.langfristig,
  },
  {
    id: 'haushalte', gruppe: 'Umfragen',
    name: 'Erwartung der Haushalte (Umfrage)',
    kurz: 'was Verbraucher erwarten – meist höher',
    erklaerung: `Private Haushalte schätzen die Inflation erfahrungsgemäß höher ein als Fachleute – oft geprägt von Preisen beim Einkaufen und Tanken. Grundlage: Bundesbank-Haushaltspanel (nächste 12 Monate) und EZB-Verbraucherumfrage (3 und 5 Jahre, ${HAUSHALTE_EZB.gebiet || 'Euroraum'}). Eher vorsichtige (pessimistische) Annahme.`,
    ersteJahre: [HAUSHALTE_DE.naechste12Monate, HAUSHALTE_EZB.in3Jahren, HAUSHALTE_EZB.in3Jahren],
    danach: HAUSHALTE_EZB.in5Jahren,
  },
  {
    id: 'aktuell', gruppe: 'Einfache Annahmen',
    name: 'Aktuelle Rate fortgeschrieben',
    kurz: `konstant ${String(INFLATION_AKTUELL.wert).replace('.', ',')} % (letzter Messwert)`,
    erklaerung: 'Annahme: Die zuletzt gemessene Inflationsrate bleibt einfach so. Das entspricht „adaptiven“ Erwartungen – man schließt von heute auf morgen. Für kurze Zeiträume brauchbar, langfristig meist ungenau.',
    jahre: {}, danach: INFLATION_AKTUELL.wert,
  },
  {
    id: 'rueckblick', gruppe: 'Einfache Annahmen',
    name: 'Durchschnitt der letzten 10 Jahre',
    kurz: `konstant ${String(historischerDurchschnitt()).replace('.', ',')} %`,
    erklaerung: 'Mittelwert der tatsächlichen Inflation in Deutschland der letzten zehn Jahre (Destatis; neuere Jahre ggf. automatisch als HVPI von Eurostat ergänzt). Enthält die Phase sehr niedriger Inflation vor 2020 ebenso wie die hohen Werte 2022/2023.',
    jahre: {}, danach: historischerDurchschnitt(),
  },
  {
    id: 'stress', gruppe: 'Einfache Annahmen',
    name: 'Stress-Szenario (hohe Inflation)',
    kurz: 'konstant 4,0 % – zum Durchspielen',
    erklaerung: 'Keine Prognose, sondern ein Gedankenexperiment: Was bleibt übrig, wenn die Inflation dauerhaft doppelt so hoch ist wie das EZB-Ziel („entankerte“ Erwartungen)? Hilft, Risiken einzuschätzen.',
    jahre: {}, danach: 4.0,
  },
  {
    id: 'eigene', gruppe: 'Eigene Annahme',
    name: 'Eigener Wert',
    kurz: 'selbst festlegen',
    erklaerung: 'Lege selbst fest, mit welcher jährlichen Inflation gerechnet werden soll.',
    jahre: {}, danach: null, // wird durch die Einstellung des Nutzers ersetzt
  },
  ];
}

// Berechnet Statistik-Jahre und alle Szenarien (neu) aus den aktuellen Daten
function baueSzenarien() {
  const jahr = new Date().getFullYear();
  STATISTIK_JAHRE = [0, 1, 2, 3, 4].map((i) => jahr + i).filter((j) => erwartungenFuerJahr(j).length >= 2);
  INFLATIONS_SZENARIEN.splice(0, INFLATIONS_SZENARIEN.length, ...erstelleSzenarien());
}

baueSzenarien();
