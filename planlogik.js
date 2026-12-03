// =====================================================================
// Investmentplan – Rechenlogik (ohne Anzeige)
//
// Der Plan entsteht aus festen, nachvollziehbaren Regeln – keine KI, keine Anlageberatung:
//   1. Ausgangslage: Zahlen aus der Befragung, sonst aus Finanzstatus und Sparen
//   2. Risikoprofil: Risikobereitschaft (Fragen) und Risikotragfähigkeit (Horizont, Einkommen);
//      es zählt der niedrigere Wert. Danach Prüfung gegen den Verlust, den man aushalten will.
//   3. Strategische Aufteilung je Profil (Lehrbuch-Musterdepots), angepasst an Vorlieben
//   4. Taktische Anpassung an die Wirtschaftslage (Volkswirtschaft) – höchstens ±3 Prozentpunkte
//   5. Einzelwerte aus den Watchlists als kleine Beimischung (Kern-Satellit), nur mit Rückenwind
//   6. Kapitalmarktannahmen aus aktuellen Daten (Zinsen, Inflation, Kursschwankung der Indizes)
//   7. Prognose mit Zufallspfaden (Monte-Carlo), Zielprüfung, Fahrplan und Hinweise
//
// Beträge in Cent (ganze Zahlen), Prozentsätze als Zahlen (z. B. 2.5).
// =====================================================================

'use strict';

// ---------------------------------------------------------------------
// Befragung: Auswahlmöglichkeiten
// ---------------------------------------------------------------------
const PLAN_SITUATIONEN = { schule: 'Schule / Ausbildung', studium: 'Studium', angestellt: 'Angestellt', beamtet: 'Verbeamtet', selbststaendig: 'Selbstständig', rente: 'In Rente / Pension', sonstiges: 'Sonstiges' };
const PLAN_HAUSHALTE = { allein: 'Allein', paar: 'Paar ohne Kinder', familie: 'Mit Kindern' };
const PLAN_SICHERHEIT = { sicher: 'Sehr sicher (z. B. Beamte, unbefristet)', mittel: 'Normal', unsicher: 'Unsicher oder schwankend' };
const PLAN_ZIELE = {
  vermoegen: 'Vermögen aufbauen', altersvorsorge: 'Altersvorsorge', immobilie: 'Eigenkapital für eine Immobilie',
  anschaffung: 'Größere Anschaffung (z. B. Auto)', kinder: 'Für Kinder vorsorgen', unabhaengigkeit: 'Finanzielle Unabhängigkeit', erhalt: 'Vermögen erhalten (Kaufkraft schützen)',
};
const PLAN_REGIONEN = { welt: 'Weltweit nach Marktgewicht', europa: 'Weltweit, Europa etwas stärker', };

// Fragen zur Risikobereitschaft: [Antworttext, Punkte]
const PLAN_RISIKOFRAGEN = [
  { id: 'erfahrung', frage: 'Welche Erfahrung hast du mit Geldanlagen?', antworten: [['Keine – bisher nur Girokonto oder Sparbuch', 0], ['Etwas – Tagesgeld, Fonds oder ein Sparplan', 1], ['Viel – ich habe selbst Aktien oder ETFs gekauft und Kursschwankungen erlebt', 2]] },
  { id: 'reaktion', frage: 'Dein Depot fällt in wenigen Monaten um 20 %. Was tust du?', antworten: [['Alles verkaufen, bevor es weiter fällt', 0], ['Einen Teil verkaufen', 1], ['Nichts – abwarten', 2], ['Nachkaufen, weil es günstiger ist', 3]] },
  { id: 'verlust', frage: 'Welchen Verlust in einem schlechten Jahr würdest du aushalten, ohne zu verkaufen?', antworten: [['Höchstens 5 %', 0], ['Bis 10 %', 1], ['Bis 20 %', 2], ['Bis 30 %', 3], ['Auch 40 % und mehr', 4]] },
  { id: 'prioritaet', frage: 'Was ist dir wichtiger?', antworten: [['Sicherheit – lieber weniger Rendite', 0], ['Ein ausgewogener Mittelweg', 1], ['Rendite – dafür nehme ich Schwankungen in Kauf', 2]] },
  { id: 'wissen', frage: 'Wie gut kennst du dich mit Aktien, ETFs und Streuung aus?', antworten: [['Kaum', 0], ['Grundlagen', 1], ['Gut', 2]] },
];
const PLAN_VERLUSTGRENZE = [5, 10, 20, 30, 45];   // Antwort „verlust“ → aushaltbarer Verlust in %

const PLAN_PROFILE = [
  null,
  { stufe: 1, name: 'Sicherheitsorientiert', text: 'Werterhalt steht im Vordergrund. Schwankungen sollen klein bleiben – dafür ist auch die erwartete Rendite gering.' },
  { stufe: 2, name: 'Konservativ', text: 'Überwiegend sichere Anlagen mit einem kleineren Aktienanteil als Renditebaustein.' },
  { stufe: 3, name: 'Ausgewogen', text: 'Etwa zur Hälfte Aktien, der Rest stabilisiert. Zwischenzeitliche Verluste von 15–20 % sind möglich.' },
  { stufe: 4, name: 'Wachstumsorientiert', text: 'Überwiegend Aktien für langfristigen Vermögensaufbau. In Krisen sind Verluste von 25–35 % möglich.' },
  { stufe: 5, name: 'Chancenorientiert', text: 'Fast nur Aktien. Höchste erwartete Rendite, aber auch Rückgänge um 40 % und mehr – nur mit langem Horizont.' },
];

// ---------------------------------------------------------------------
// Bausteine (Anlageklassen)
// ---------------------------------------------------------------------
const PLAN_KLASSEN = {
  tagesgeld: { name: 'Tagesgeld / Festgeld', rolle: 'Liquidität und Sicherheit', vwl: 'tagesgeld', land: 'DE', ter: 0,
    umsetzung: 'Tagesgeldkonto bei einer Bank mit EU-Einlagensicherung (bis 100.000 € je Bank und Person); für fest geplante Beträge auch Festgeld.',
    warum: 'Schwankt praktisch nicht und ist jederzeit verfügbar. Puffert Kursrückgänge der anderen Bausteine ab und dient als „Munition“ zum Nachkaufen.',
    risiko: 'Kaum Kursrisiko, aber Kaufkraftverlust, wenn der Zins unter der Inflation liegt.' },
  anleihen: { name: 'Anleihen (Euro-Staatsanleihen, gute Bonität)', rolle: 'Stabilisator', vwl: 'anleihen', land: 'DE', ter: 0.15,
    umsetzung: 'Breiter Renten-ETF auf Euro-Staatsanleihen mit hoher Bonität (z. B. Deutschland, Niederlande) und kurzer bis mittlerer Laufzeit – oder einzelne Bundeswertpapiere.',
    warum: 'Bringt planbare Zinserträge und schwankt deutlich weniger als Aktien. In Rezessionen steigen ihre Kurse oft, wenn die Notenbank die Zinsen senkt – das gleicht Aktienverluste teilweise aus.',
    risiko: 'Kurse fallen, wenn die Marktzinsen steigen (je länger die Laufzeit, desto stärker). Bei Staaten schwacher Bonität zusätzlich Ausfallrisiko.' },
  aktien: { name: 'Aktien weltweit (breiter Index-ETF)', rolle: 'Renditemotor', vwl: 'aktien', land: 'EA', ter: 0.2,
    umsetzung: 'Ein bis zwei breit streuende Index-ETFs, z. B. auf einen Welt-Index der Industrieländer plus Schwellenländer oder einen All-World-Index (mehrere tausend Unternehmen). Laufende Kosten (TER) möglichst unter 0,3 % p. a.',
    warum: 'Unternehmen erwirtschaften Gewinne und wachsen mit der Weltwirtschaft – über lange Zeiträume war das die rentabelste Anlageklasse. Ein Index-ETF streut über tausende Firmen, Branchen und Länder, kostet wenig und braucht keine Einzelauswahl.',
    risiko: 'Starke Schwankungen: Rückgänge um 30–50 % kamen in Krisen vor (2000–2003, 2008, 2020) und können Jahre dauern.' },
  immobilien: { name: 'Immobilien-Aktien (REIT-ETF)', rolle: 'Sachwert und Streuung', vwl: 'immobilien', land: 'DE', ter: 0.3,
    umsetzung: 'ETF auf börsennotierte Immobiliengesellschaften weltweit oder in Europa (REITs). Kleine Beimischung.',
    warum: 'Mieteinnahmen steigen langfristig oft mit der Inflation. Bringt Immobilien ins Depot, ohne ein ganzes Haus kaufen zu müssen – jederzeit handelbar und breit gestreut.',
    risiko: 'Verhält sich an der Börse ähnlich wie Aktien und reagiert empfindlich auf steigende Zinsen.' },
  gold: { name: 'Gold (physisch hinterlegt, ETC)', rolle: 'Krisenschutz', vwl: 'gold', land: 'EA', ter: 0.15,
    umsetzung: 'Börsengehandeltes Gold-Wertpapier (ETC) mit physischer Hinterlegung und Auslieferungsanspruch – oder Barren/Münzen. Nach einem Jahr Haltedauer ist der Gewinn bei physischem Gold und vielen Gold-ETCs steuerfrei (privates Veräußerungsgeschäft).',
    warum: 'Entwickelt sich oft anders als Aktien und Anleihen und war in Krisen und bei hoher Inflation häufig gefragt. Eine kleine Beimischung kann die Schwankung des Gesamtdepots senken.',
    risiko: 'Keine Zinsen oder Dividenden. Der Preis schwankt stark und kann lange seitwärts laufen; er hängt auch am US-Dollar.' },
  krypto: { name: 'Kryptowährungen (z. B. Bitcoin)', rolle: 'Spekulative Beimischung', vwl: null, land: null, ter: 0.5,
    umsetzung: 'Nur ein sehr kleiner Anteil, z. B. über ein börsengehandeltes Krypto-Wertpapier (ETP) oder eine regulierte Plattform. Nur Geld, dessen Totalverlust du verkraften kannst.',
    warum: 'Auf deinen Wunsch als kleine Beimischung. Kann sich stark anders entwickeln als die übrigen Bausteine.',
    risiko: 'Extrem schwankend (Rückgänge um 70–80 % kamen mehrfach vor), kein innerer Wert durch Erträge, regulatorische Risiken.' },
  einzelwerte: { name: 'Einzelwerte aus deiner Watchlist', rolle: 'Satellit (eigene Ideen)', vwl: null, land: null, ter: 0,
    umsetzung: 'Kleiner Anteil für eigene Ideen; jeder Wert höchstens 5 % des Depots, damit ein einzelnes Unternehmen nicht zu viel Gewicht bekommt.',
    warum: 'Ermöglicht es, die eigenen Analysen (Markt, Unternehmen, Kurs) umzusetzen, ohne den breit gestreuten Kern zu gefährden („Kern-Satellit-Strategie“).',
    risiko: 'Einzelne Unternehmen können viel stärker fallen als der Markt – bis zum Totalverlust. Höhere Ordergebühren je Kauf.' },
};
const PLAN_KLASSEN_REIHENFOLGE = ['aktien', 'einzelwerte', 'immobilien', 'anleihen', 'tagesgeld', 'gold', 'krypto'];

// Strategische Aufteilung je Profil (in %) – angelehnt an übliche Musterdepots
const PLAN_STRATEGIE = [
  null,
  { tagesgeld: 45, anleihen: 40, aktien: 10, immobilien: 0, gold: 5 },
  { tagesgeld: 25, anleihen: 40, aktien: 28, immobilien: 2, gold: 5 },
  { tagesgeld: 10, anleihen: 30, aktien: 50, immobilien: 5, gold: 5 },
  { tagesgeld: 5, anleihen: 15, aktien: 70, immobilien: 5, gold: 5 },
  { tagesgeld: 0, anleihen: 5, aktien: 85, immobilien: 5, gold: 5 },
];
const PLAN_SATELLIT = [0, 0, 0, 5, 10, 15];   // Anteil Einzelwerte je Profil (%)
const PLAN_KRYPTO = [0, 0, 0, 0, 3, 5];       // höchstens, nur auf Wunsch
const PLAN_TAKTIK_MAX = 3;                     // taktische Abweichung höchstens ±3 Prozentpunkte

// Korrelationen (Faustwerte aus langen Zeitreihen; Reihenfolge wie PLAN_KLASSEN_REIHENFOLGE)
const PLAN_KORRELATION = {
  'aktien|einzelwerte': 0.75, 'aktien|immobilien': 0.7, 'aktien|anleihen': 0.1, 'aktien|gold': 0.05, 'aktien|krypto': 0.4, 'aktien|tagesgeld': 0,
  'einzelwerte|immobilien': 0.55, 'einzelwerte|anleihen': 0.05, 'einzelwerte|gold': 0.05, 'einzelwerte|krypto': 0.35,
  'immobilien|anleihen': 0.3, 'immobilien|gold': 0.1, 'immobilien|krypto': 0.3, 'anleihen|gold': 0.2, 'anleihen|krypto': 0, 'gold|krypto': 0.15,
};
const planKorrelation = (a, b) => (a === b ? 1 : (PLAN_KORRELATION[`${a}|${b}`] ?? PLAN_KORRELATION[`${b}|${a}`] ?? 0));

// Steuer- und Rechtswerte (Deutschland, Stand 2026; aus dem Gesetz)
const PLAN_STEUER = {
  abgeltung: 26.375,            // 25 % Abgeltungsteuer + 5,5 % Solidaritätszuschlag darauf (§ 32d EStG), ohne Kirchensteuer
  pauschbetrag: 100000,         // Sparerpauschbetrag 1.000 € (§ 20 Abs. 9 EStG), Cent
  pauschbetragPaar: 200000,     // zusammen veranlagt 2.000 €
  teilfreistellungAktien: 30,   // Aktienfonds: 30 % der Erträge steuerfrei (§ 20 Abs. 1 InvStG)
  einlagensicherung: 10000000,  // 100.000 € je Bank und Kunde (§ 8 EinSiG), Cent
};

// ---------------------------------------------------------------------
// Hilfen
// ---------------------------------------------------------------------
const planBegrenze = (x, min, max) => Math.min(max, Math.max(min, x));

// Ganze Prozentzahlen, die genau 100 ergeben (größte Reste bekommen den Rest)
function verteileGanzzahlig(gewichte, summe = 100) {
  const eintraege = Object.entries(gewichte).filter(([, w]) => w > 0);
  const gesamt = eintraege.reduce((s, [, w]) => s + w, 0);
  const ergebnis = {};
  if (!gesamt) return ergebnis;
  let vergeben = 0;
  const reste = eintraege.map(([k, w]) => {
    const genau = (w / gesamt) * summe;
    ergebnis[k] = Math.floor(genau);
    vergeben += ergebnis[k];
    return [k, genau - Math.floor(genau)];
  }).sort((a, b) => b[1] - a[1]);
  for (let i = 0; i < summe - vergeben; i++) ergebnis[reste[i % reste.length][0]]++;
  return ergebnis;
}

// Zufallszahlen mit festem Startwert: gleiche Eingaben → gleiche Prognose
function planZufall(startwert) {
  let a = startwert >>> 0;
  return () => {
    a = (a + 0x6D2B79F5) >>> 0;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}
function planNormal(zufall) {   // Box-Muller
  let u = 0;
  while (u === 0) u = zufall();
  return Math.sqrt(-2 * Math.log(u)) * Math.cos(2 * Math.PI * zufall());
}
function planQuantil(sortiert, q) {
  if (!sortiert.length) return null;
  const pos = (sortiert.length - 1) * q, i = Math.floor(pos), rest = pos - i;
  return i + 1 < sortiert.length ? sortiert[i] + rest * (sortiert[i + 1] - sortiert[i]) : sortiert[i];
}

// ---------------------------------------------------------------------
// 1. Ausgangslage
// ---------------------------------------------------------------------

// Was die App schon weiß (Finanzstatus, Sparen)
function planAppWerte() {
  const heute = heuteAlsText();
  const hatPosten = daten.posten.length > 0;
  const b = hatPosten ? bilanzAm(heute) : null;
  const d = sparDurchschnitte();   // sparen.js: Durchschnitt der letzten 12 Monate mit Buchungen
  const gruppeSumme = (gruppen, art = 'vermoegen') => daten.posten.filter((p) => p.art === art && gruppen.includes(p.gruppe)).reduce((s, p) => s + standAm(p, heute), 0);
  return {
    hatPosten, hatBuchungen: d.monate > 0, monate: d.monate,
    einkommen: d.monate ? d.ein : null,
    ausgaben: d.monate ? d.aus : null,
    gespart: d.monate ? d.gespart : null,
    liquide: hatPosten ? b.liquide : null,
    depot: hatPosten ? gruppeSumme(['Wertpapiere & Depot']) : null,
    altersvorsorge: hatPosten ? gruppeSumme(['Altersvorsorge']) : null,
    schuldenTeuer: hatPosten ? b.teuer : null,
    schuldenSonst: hatPosten ? b.schulden - b.teuer : null,
    netto: hatPosten ? b.netto : null,
    zielQuote: daten.sparen.zielQuote,
  };
}

const PLAN_FINANZFELDER = ['einkommen', 'ausgaben', 'liquide', 'depot', 'altersvorsorge', 'schuldenTeuer', 'schuldenSonst'];

// Eigene Angaben haben Vorrang, sonst Werte aus der App, sonst null
function planAusgangslage(a) {
  const app = planAppWerte();
  const werte = {}, herkunft = {};
  for (const f of PLAN_FINANZFELDER) {
    if (a.finanzen[f] !== null) { werte[f] = a.finanzen[f]; herkunft[f] = 'eigene Angabe'; }
    else if (app[f] !== null) { werte[f] = app[f]; herkunft[f] = f === 'einkommen' || f === 'ausgaben' ? `Finanzstatus (Schnitt ${app.monate} Monate)` : 'Finanzstatus'; }
    else { werte[f] = null; herkunft[f] = 'unbekannt'; }
  }
  const z = (x) => x || 0;
  const verfuegbar = werte.einkommen !== null && werte.ausgaben !== null ? werte.einkommen - werte.ausgaben : (app.gespart !== null ? app.gespart : null);

  // Notgroschen: Monatsausgaben × gewünschte Monate
  const monatsausgaben = werte.ausgaben !== null ? werte.ausgaben : null;
  const notgroschenZiel = monatsausgaben !== null ? monatsausgaben * a.notgroschenMonate : null;
  const luecke = notgroschenZiel !== null ? Math.max(0, notgroschenZiel - z(werte.liquide)) : 0;
  const ueberschuss = notgroschenZiel !== null ? Math.max(0, z(werte.liquide) - notgroschenZiel) : 0;

  // Einmalbetrag: Angabe oder (Überschuss über dem Notgroschen – teure Schulden werden zuerst getilgt)
  const tilgungAusUeberschuss = Math.min(ueberschuss, z(werte.schuldenTeuer));
  const einmalVorschlag = Math.max(0, ueberschuss - tilgungAusUeberschuss);
  const einmal = a.einmalbetrag !== null ? a.einmalbetrag : einmalVorschlag;

  // Monatliche Rate: Angabe oder 80 % dessen, was im Schnitt übrig bleibt (20 % Puffer), auf 5 € gerundet
  const rateVorschlag = verfuegbar !== null && verfuegbar > 0 ? Math.floor((verfuegbar * 0.8) / 500) * 500 : 0;
  const rate = a.sparrate !== null ? a.sparrate : rateVorschlag;
  const zielQuoteBetrag = werte.einkommen ? Math.round((werte.einkommen * app.zielQuote) / 100) : null;

  // Phasen: Rate geht zuerst in teure Schulden, dann in den Notgroschen, dann in die Anlage
  const restSchuld = Math.max(0, z(werte.schuldenTeuer) - tilgungAusUeberschuss);
  const monateSchulden = restSchuld > 0 ? (rate > 0 ? Math.ceil(restSchuld / rate) : null) : 0;
  const monateNotgroschen = luecke > 0 ? (rate > 0 ? Math.ceil(luecke / rate) : null) : 0;

  return {
    app, werte, herkunft, verfuegbar, monatsausgaben, notgroschenZiel, luecke, ueberschuss, tilgungAusUeberschuss, restSchuld,
    einmal, einmalVorschlag, rate, rateVorschlag, zielQuoteBetrag, monateSchulden, monateNotgroschen,
    startwert: einmal + (a.depotEinbeziehen ? z(werte.depot) : 0),
    unbekannt: PLAN_FINANZFELDER.filter((f) => werte[f] === null),
  };
}

// ---------------------------------------------------------------------
// 2. Risikoprofil
// ---------------------------------------------------------------------
function planRisikoprofil(a, annahmen) {
  const gruende = [];
  // Risikobereitschaft aus den Antworten
  const beantwortet = PLAN_RISIKOFRAGEN.filter((f) => a.risiko[f.id] !== null);
  let punkte = 0, moeglich = 0;
  for (const f of beantwortet) { punkte += f.antworten[a.risiko[f.id]][1]; moeglich += f.antworten[f.antworten.length - 1][1]; }
  let bereitschaft;
  if (!beantwortet.length) { bereitschaft = 3; gruende.push('Die Fragen zur Risikobereitschaft sind nicht beantwortet – angenommen wird „ausgewogen“.'); }
  else {
    const anteil = punkte / moeglich;
    bereitschaft = anteil < 0.2 ? 1 : anteil < 0.4 ? 2 : anteil < 0.65 ? 3 : anteil < 0.85 ? 4 : 5;
    gruende.push(`Risikobereitschaft: ${punkte} von ${moeglich} Punkten → ${PLAN_PROFILE[bereitschaft].name}.`);
  }
  // Risikotragfähigkeit: objektive Grenzen
  let tragfaehigkeit = 5;
  const begrenze = (stufe, text) => { if (stufe < tragfaehigkeit) { tragfaehigkeit = stufe; gruende.push(text); } };
  const h = a.horizont;
  if (h < 3) begrenze(1, `Anlagehorizont unter 3 Jahren: Für Aktien zu kurz – Verluste ließen sich nicht mehr aufholen (höchstens „${PLAN_PROFILE[1].name}“).`);
  else if (h < 5) begrenze(2, `Anlagehorizont unter 5 Jahren: höchstens „${PLAN_PROFILE[2].name}“.`);
  else if (h < 8) begrenze(3, `Anlagehorizont unter 8 Jahren: höchstens „${PLAN_PROFILE[3].name}“.`);
  else if (h < 12) begrenze(4, `Anlagehorizont unter 12 Jahren: höchstens „${PLAN_PROFILE[4].name}“.`);
  if (a.ziel === 'erhalt') begrenze(2, 'Ziel „Vermögen erhalten“: Werterhalt geht vor Rendite.');
  if (a.einkommenSicher === 'unsicher') {
    const neu = Math.max(1, tragfaehigkeit - 1);
    if (neu < tragfaehigkeit) { tragfaehigkeit = neu; gruende.push('Unsicheres Einkommen: eine Stufe vorsichtiger, weil du eher auf das Geld zugreifen musst.'); }
  }
  let stufe = Math.min(bereitschaft, tragfaehigkeit);
  if (tragfaehigkeit < bereitschaft) gruende.push(`Es zählt der niedrigere Wert aus Bereitschaft und Tragfähigkeit: ${PLAN_PROFILE[stufe].name}.`);

  // Verlustprüfung: Ein schlechtes Jahr (etwa 1 von 20) darf den aushaltbaren Verlust nicht übersteigen
  const grenze = a.risiko.verlust !== null ? PLAN_VERLUSTGRENZE[a.risiko.verlust] : null;
  if (grenze !== null && annahmen) {
    while (stufe > 1) {
      const k = planKennzahlen(planStrategie(stufe, a, 0, 0).gewichte, annahmen);
      if (-k.schlechtesJahr <= grenze) break;
      gruende.push(`Mit „${PLAN_PROFILE[stufe].name}“ wäre in einem schlechten Jahr ein Verlust von etwa ${vwlZahl(-k.schlechtesJahr, 0)} % möglich – mehr als die ${grenze} %, die du aushalten möchtest. Deshalb eine Stufe vorsichtiger.`);
      stufe--;
    }
  }
  return { stufe, profil: PLAN_PROFILE[stufe], bereitschaft, tragfaehigkeit, gruende, punkte, moeglich, grenze };
}

// ---------------------------------------------------------------------
// 3. Strategische Aufteilung
// ---------------------------------------------------------------------
function planStrategie(stufe, a, satellit, krypto) {
  const w = { ...PLAN_STRATEGIE[stufe], einzelwerte: 0, krypto: 0 };
  const notizen = [];
  if (!a.pref.gold && w.gold) { w.anleihen += w.gold; notizen.push('Gold ausgeschlossen – der Anteil geht an Anleihen.'); w.gold = 0; }
  if (!a.pref.immobilien && w.immobilien) { w.aktien += w.immobilien; notizen.push('Immobilien-Aktien ausgeschlossen – der Anteil geht an Aktien.'); w.immobilien = 0; }
  if (satellit) { w.einzelwerte = satellit; w.aktien -= satellit; }
  if (krypto) { w.krypto = krypto; w.aktien -= krypto; }
  return { gewichte: w, notizen };
}

// ---------------------------------------------------------------------
// 4. Kapitalmarktannahmen aus aktuellen Daten
// ---------------------------------------------------------------------

// Jährliche Schwankung aus Monatsschlusskursen eines Index (Standardabweichung der Monatsrenditen × √12)
function planIndexVola(serie, monate = 240) {
  if (!serie || serie.v.length < 40) return null;
  const v = serie.v.slice(-monate - 1);
  const renditen = [];
  for (let i = 1; i < v.length; i++) if (istWert(v[i]) && istWert(v[i - 1]) && v[i - 1] > 0) renditen.push(Math.log(v[i] / v[i - 1]));
  if (renditen.length < 36) return null;
  return standardabweichung(renditen) * Math.sqrt(12) * 100;
}

function planAnnahmen(eigene = {}) {
  const lDE = vwlLage('DE');
  const pfad = inflationsPfad(10);   // sparen.js – gewählte Inflationsannahme
  const inflation = mittlereRate(pfad) * 100;
  const e = {};
  const setze = (k, rendite, vola, herkunft) => {
    const o = eigene[k] || {};
    e[k] = {
      rendite: istWert(o.rendite) ? o.rendite : Math.round(rendite * 10) / 10, vola: istWert(o.vola) ? o.vola : Math.round(vola * 10) / 10,
      herkunft, eigen: istWert(o.rendite) || istWert(o.vola), standardRendite: Math.round(rendite * 10) / 10, standardVola: Math.round(vola * 10) / 10,
    };
  };
  const zinsKurz = lDE.leitzins ? lDE.leitzins.wert : null;
  setze('tagesgeld', zinsKurz !== null ? Math.max(0, zinsKurz - 0.2) : 1.5, 0.5,
    zinsKurz !== null ? `EZB-Einlagesatz ${vwlProzent(zinsKurz, 2)} (${stand(lDE.leitzins)}) minus 0,2 Pp. – Tagesgeldzinsen folgen ihm` : 'Faustwert (noch keine EZB-Daten)');
  const rendite10 = lDE.rendite ? lDE.rendite.wert : null;
  setze('anleihen', rendite10 !== null ? rendite10 - 0.3 : 2.5, 5,
    rendite10 !== null ? `Rendite 10-jähriger Bundesanleihen ${vwlProzent(rendite10, 2)} (${stand(lDE.rendite)}) minus 0,3 Pp. für kürzere Laufzeiten – die heutige Rendite ist die beste Schätzung für künftige Anleiheerträge` : 'Faustwert (noch keine Renditedaten)');
  const volas = [planIndexVola(vwlSerie('aktienindizes', 'DJEURST')), planIndexVola(vwlSerie('aktienindizes', 'S_PCOMP'))].filter(istWert);
  const aktienVola = volas.length ? planBegrenze(mittelwert(volas) * 0.95, 12, 25) : 16;   // weltweite Streuung schwankt etwas weniger
  const basis = rendite10 !== null ? rendite10 : 2.5;
  setze('aktien', planBegrenze(basis + 4, 5, 9), aktienVola,
    `Sichere Rendite ${vwlProzent(basis, 1)} + Aktien-Risikoprämie 4 Pp. (langfristiger Faustwert); Schwankung aus den Monatskursen von Euro Stoxx und S&P 500 der letzten 20 Jahre${volas.length ? '' : ' (Faustwert, Indexdaten fehlen)'}`);
  setze('einzelwerte', e.aktien.rendite, 30, 'Wie Aktien, aber deutlich höhere Schwankung einzelner Unternehmen');
  setze('immobilien', e.aktien.rendite - 0.5, aktienVola * 1.15, 'Etwas unter Aktien; börsennotierte Immobilien schwanken etwas stärker als der breite Markt');
  setze('gold', inflation + 1, 15, `Erwartete Inflation ${vwlProzent(inflation, 1)} + 1 Pp. – Gold hat langfristig vor allem die Kaufkraft erhalten`);
  setze('krypto', 5, 65, 'Sehr unsicherer Annahmewert – für Kryptowährungen gibt es keine verlässliche Grundlage');
  return { klassen: e, inflation, lageDE: lDE };
}

// Erwartete Rendite, Schwankung und schlechtes Jahr eines Depots
function planKennzahlen(gewichte, annahmen) {
  const a = annahmen.klassen;
  const k = Object.keys(gewichte).filter((x) => gewichte[x] > 0);
  let rendite = 0, kosten = 0, varianz = 0;
  for (const x of k) { rendite += (gewichte[x] / 100) * a[x].rendite; kosten += (gewichte[x] / 100) * PLAN_KLASSEN[x].ter; }
  for (const x of k) for (const y of k) varianz += (gewichte[x] / 100) * (gewichte[y] / 100) * (a[x].vola / 100) * (a[y].vola / 100) * planKorrelation(x, y);
  const vola = Math.sqrt(varianz) * 100;
  const netto = rendite - kosten;
  // „Schlechtes Jahr“ ≈ 5-%-Quantil, „sehr schlechtes Jahr“ ≈ 1-%-Quantil (Normalverteilung, vereinfacht)
  return { rendite, kosten, netto, vola, schlechtesJahr: netto - 1.65 * vola, sehrSchlecht: netto - 2.33 * vola, gutesJahr: netto + 1.65 * vola, real: ((1 + netto / 100) / (1 + annahmen.inflation / 100) - 1) * 100 };
}

// ---------------------------------------------------------------------
// 5. Taktische Anpassung an die Wirtschaftslage
// ---------------------------------------------------------------------
function planTaktik(gewichte, a) {
  const anpassungen = [];
  if (!a.pref.vwlTaktik) return { gewichte: { ...gewichte }, anpassungen, aktiv: false };
  const lagen = {};
  const neu = { ...gewichte };
  for (const k of ['aktien', 'anleihen', 'tagesgeld', 'immobilien', 'gold']) {
    if (!(gewichte[k] > 0)) continue;
    const kl = PLAN_KLASSEN[k];
    lagen[kl.land] = lagen[kl.land] || vwlLage(kl.land);
    const b = bewerteAnlageziel(kl.vwl, lagen[kl.land]);
    if (!b || b.faktoren.length < 3) { anpassungen.push({ klasse: k, punkte: 0, bewertung: b, text: 'Zu wenige Wirtschaftsdaten – keine Anpassung.' }); continue; }
    const t = planBegrenze(b.punkte, -PLAN_TAKTIK_MAX, PLAN_TAKTIK_MAX);
    neu[k] = Math.max(0, gewichte[k] + t);
    anpassungen.push({ klasse: k, roh: t, bewertung: b, land: kl.land, text: '' });
  }
  // Wieder auf 100 % bringen: nur die angepassten Klassen gemeinsam skalieren, feste Beimischungen bleiben
  const fest = (neu.einzelwerte || 0) + (neu.krypto || 0);
  const beweglich = Object.keys(neu).filter((k) => k !== 'einzelwerte' && k !== 'krypto');
  const summeBeweglich = beweglich.reduce((s, k) => s + neu[k], 0);
  const skaliert = {};
  for (const k of beweglich) skaliert[k] = (neu[k] / summeBeweglich) * (100 - fest);
  const ganz = verteileGanzzahlig(skaliert, 100 - fest);
  const ergebnis = {};
  for (const k of Object.keys(neu)) ergebnis[k] = beweglich.includes(k) ? (ganz[k] || 0) : neu[k];
  // Texte nach dem Endergebnis (nach dem Ausgleich auf 100 % kann eine kleine Anpassung wieder verschwinden)
  for (const x of anpassungen) {
    if (!x.bewertung || x.text) { x.punkte = 0; continue; }
    const b = x.bewertung, d = ergebnis[x.klasse] - gewichte[x.klasse];
    x.punkte = d;
    const wind = `${b.urteil} (${b.positiv}× Rückenwind, ${b.negativ}× Gegenwind)`;
    x.text = d ? `${wind} → ${d > 0 ? '+' : '−'}${Math.abs(d)} Prozentpunkt${Math.abs(d) === 1 ? '' : 'e'}.`
      : x.roh ? `${wind} – nach dem Ausgleich der übrigen Bausteine bleibt der Anteil unverändert.` : `${wind} – keine Anpassung.`;
  }
  return { gewichte: ergebnis, anpassungen, aktiv: true };
}

// ---------------------------------------------------------------------
// 6. Einzelwerte aus den Watchlists
// ---------------------------------------------------------------------
function planEinzelwerte(a, stufe) {
  const kandidaten = [], abgelehnt = [];
  const alle = daten.watchlists.flatMap((l) => l.werte.map((w) => ({ ...w, liste: l.name })));
  for (const w of alle) {
    if (w.art === 'devisen') continue;
    const analyse = wertAnalyse(w, zuordnungFuer(w), a.pref.einzelwerte);   // volkswirtschaft.js
    const eintrag = { wert: w, analyse };
    if (w.art === 'krypto') { (a.pref.krypto ? kandidaten : abgelehnt).push({ ...eintrag, grund: a.pref.krypto ? '' : 'Kryptowährungen hast du in den Vorlieben ausgeschlossen.' }); continue; }
    if (w.art === 'etf') { abgelehnt.push({ ...eintrag, grund: 'ETF – kann als Umsetzung eines Bausteins dienen (prüfe Index und Kosten), zählt aber nicht als Einzelwert.', etf: true }); continue; }
    if (analyse.gesamt.stufe === 'warnung') abgelehnt.push({ ...eintrag, grund: `Gesamtbild: ${analyse.gesamt.text}.` });
    else if (!analyse.gesamt.mitDaten) abgelehnt.push({ ...eintrag, grund: 'Noch keine Kurs- oder Unternehmensdaten – im Bereich Investieren laden.' });
    else kandidaten.push(eintrag);
  }
  const aktienKandidaten = kandidaten.filter((k) => k.wert.art !== 'krypto')
    .sort((x, y) => (y.analyse.gesamt.stufe === 'gut') - (x.analyse.gesamt.stufe === 'gut')).slice(0, 5);
  const erlaubt = a.pref.einzelwerte && PLAN_SATELLIT[stufe] > 0;
  const anteil = erlaubt ? Math.min(PLAN_SATELLIT[stufe], aktienKandidaten.length * 5) : 0;
  const zuViel = kandidaten.filter((k) => k.wert.art !== 'krypto').slice(5);
  for (const k of zuViel) abgelehnt.push({ ...k, grund: 'Höchstens 5 Einzelwerte, damit der Satellit überschaubar bleibt.' });
  return {
    anteil, ausgewaehlt: anteil ? aktienKandidaten : [], abgelehnt, erlaubt, gesamtWerte: alle.length,
    kryptoWerte: kandidaten.filter((k) => k.wert.art === 'krypto'),
    grund: !a.pref.einzelwerte ? 'Einzelwerte hast du in den Vorlieben ausgeschlossen.' : PLAN_SATELLIT[stufe] === 0 ? `Beim Profil „${PLAN_PROFILE[stufe].name}“ sind keine Einzelwerte vorgesehen.` : !aktienKandidaten.length ? 'In deinen Watchlists gibt es (noch) keinen Einzelwert mit ausreichenden Daten und ohne Gegenwind.' : '',
  };
}

// ---------------------------------------------------------------------
// 7. Prognose (Monte-Carlo) und Zielprüfung
// ---------------------------------------------------------------------
const PLAN_PFADE = 600;
let planPrognoseZwischenspeicher = { schluessel: '', ergebnis: null };

// start, rate in Cent; ab = erster Monat mit Rate (vorher Schulden/Notgroschen); rendite, vola in % p. a. (nach Kosten)
function planPrognose({ start, rate, ab, jahre, rendite, vola, zielReal }) {
  const schluessel = JSON.stringify([start, rate, ab, jahre, rendite, vola, zielReal, aktuellesSzenario().id, heuteAlsText().slice(0, 7)]);
  if (planPrognoseZwischenspeicher.schluessel === schluessel) return planPrognoseZwischenspeicher.ergebnis;

  // Lognormal mit passendem Erwartungswert: ln(1+R) ~ N(m, s²)
  const r = rendite / 100, sig = vola / 100;
  const s2 = Math.log(1 + (sig * sig) / ((1 + r) * (1 + r)));
  const mMonat = (Math.log(1 + r) - s2 / 2) / 12, sMonat = Math.sqrt(s2 / 12);
  const pfad = inflationsPfad(jahre);
  const niveau = [1];
  for (let j = 0; j < jahre; j++) niveau.push(niveau[j] * (1 + pfad[j]));

  const zufall = planZufall(20261203);
  const jahresWerte = Array.from({ length: jahre + 1 }, () => []);
  const eingezahlt = [start];
  for (let j = 1; j <= jahre; j++) {
    let e = eingezahlt[j - 1];
    for (let m = (j - 1) * 12 + 1; m <= j * 12; m++) if (m > ab) e += rate;
    eingezahlt.push(e);
  }
  let erreicht = 0;
  const endwerte = [];
  for (let p = 0; p < PLAN_PFADE; p++) {
    let wert = start;
    jahresWerte[0].push(wert);
    for (let j = 1; j <= jahre; j++) {
      for (let m = (j - 1) * 12 + 1; m <= j * 12; m++) {
        wert = Math.round(wert * Math.exp(mMonat + sMonat * planNormal(zufall)));
        if (m > ab) wert += rate;
      }
      jahresWerte[j].push(wert);
    }
    endwerte.push(wert);
    if (zielReal && wert / niveau[jahre] >= zielReal) erreicht++;
  }
  const jahreErgebnis = jahresWerte.map((liste, j) => {
    const s = liste.sort((x, y) => x - y);
    return { jahr: j, eingezahlt: eingezahlt[j], p10: Math.round(planQuantil(s, 0.1)), p50: Math.round(planQuantil(s, 0.5)), p90: Math.round(planQuantil(s, 0.9)), niveau: niveau[j] };
  });
  const sortiert = endwerte.sort((x, y) => x - y);
  const ende = jahreErgebnis[jahre];
  const verlustWahrscheinlich = sortiert.filter((w) => w < ende.eingezahlt).length / PLAN_PFADE;
  const ergebnis = { jahre: jahreErgebnis, ende, verlustWahrscheinlich, zielWahrscheinlich: zielReal ? erreicht / PLAN_PFADE : null, pfade: PLAN_PFADE, p5: Math.round(planQuantil(sortiert, 0.05)) };
  planPrognoseZwischenspeicher = { schluessel, ergebnis };
  return ergebnis;
}

// Nötige Monatsrate, um zielReal (heutige Kaufkraft) im Mittel zu erreichen
function planNoetigeRate({ zielReal, start, ab, jahre, rendite, inflation }) {
  const realJahr = (1 + rendite / 100) / (1 + inflation / 100) - 1;
  const rm = Math.pow(1 + realJahr, 1 / 12) - 1;
  const monate = jahre * 12 - ab;
  if (monate <= 0) return null;
  const ausStart = start * Math.pow(1 + realJahr, jahre);
  const rest = zielReal - ausStart;
  if (rest <= 0) return 0;
  const faktor = rm === 0 ? monate : (Math.pow(1 + rm, monate) - 1) / rm;
  return Math.ceil(rest / faktor / 100) * 100;
}

// Steuer am Ende (vereinfacht, einmaliger Verkauf, ohne Vorabpauschale und Kirchensteuer)
function planSteuerSchaetzung(gewinn, aktienAnteil, paar) {
  if (gewinn <= 0) return 0;
  const steuerpflichtig = gewinn * (1 - (PLAN_STEUER.teilfreistellungAktien / 100) * aktienAnteil);
  const frei = paar ? PLAN_STEUER.pauschbetragPaar : PLAN_STEUER.pauschbetrag;
  return Math.round(Math.max(0, steuerpflichtig - frei) * PLAN_STEUER.abgeltung / 100);
}

// ---------------------------------------------------------------------
// Gesamter Plan
// ---------------------------------------------------------------------
function erstellePlan(planDaten) {
  const a = planDaten.antworten;
  const ausgang = planAusgangslage(a);
  const annahmen = planAnnahmen(planDaten.annahmen);
  const risiko = planRisikoprofil(a, annahmen);
  const stufe = risiko.stufe;

  const einzel = planEinzelwerte(a, stufe);
  const krypto = a.pref.krypto ? PLAN_KRYPTO[stufe] : 0;
  const strategie = planStrategie(stufe, a, einzel.anteil, krypto);
  if (a.pref.krypto && !krypto) strategie.notizen.push(`Kryptowährungen sind erst ab dem Profil „${PLAN_PROFILE[4].name}“ vorgesehen – sie sind daher nicht enthalten.`);
  const taktik = planTaktik(strategie.gewichte, a);
  const gewichte = taktik.gewichte;
  const kennzahlen = planKennzahlen(gewichte, annahmen);
  const kennzahlenStrategie = planKennzahlen(strategie.gewichte, annahmen);

  // Bausteine mit Beträgen
  const bausteine = PLAN_KLASSEN_REIHENFOLGE.filter((k) => gewichte[k] > 0).map((k) => ({
    id: k, ...PLAN_KLASSEN[k], anteil: gewichte[k], strategisch: strategie.gewichte[k], annahme: annahmen.klassen[k],
    einmal: Math.round((ausgang.startwert * gewichte[k]) / 100), rate: Math.round((ausgang.rate * gewichte[k]) / 100),
    taktik: taktik.anpassungen.find((x) => x.klasse === k) || null,
  }));
  const aktienAnteil = ((gewichte.aktien || 0) + (gewichte.einzelwerte || 0) + (gewichte.immobilien || 0)) / 100;

  // Prognose
  const ab = (ausgang.monateSchulden || 0) + (ausgang.monateNotgroschen || 0);
  const jahre = planBegrenze(a.horizont, 1, 50);
  const prognose = planPrognose({ start: ausgang.startwert, rate: ausgang.rate, ab, jahre, rendite: kennzahlen.netto, vola: kennzahlen.vola, zielReal: a.zielbetrag || null });
  const noetig = a.zielbetrag ? planNoetigeRate({ zielReal: a.zielbetrag, start: ausgang.startwert, ab, jahre, rendite: kennzahlen.netto, inflation: annahmen.inflation }) : null;
  const gewinnMitte = prognose.ende.p50 - prognose.ende.eingezahlt;
  const steuer = planSteuerSchaetzung(gewinnMitte, aktienAnteil, a.zusammenVeranlagt);

  const plan = { a, ausgang, annahmen, risiko, stufe, einzel, strategie, taktik, gewichte, kennzahlen, kennzahlenStrategie, bausteine, aktienAnteil, prognose, noetig, ab, jahre, steuer, gewinnMitte };
  plan.fahrplan = planFahrplan(plan);
  plan.hinweise = planHinweise(plan);
  plan.qualitaet = planDatenqualitaet(plan);
  return plan;
}

// ---------------------------------------------------------------------
// Fahrplan (Umsetzung Schritt für Schritt)
// ---------------------------------------------------------------------
function planFahrplan(p) {
  const s = [], g = p.ausgang, a = p.a;
  const euro = (c) => centZuText(c).replace(/,00 €$/, ' €');
  s.push({ titel: 'Absicherung prüfen', text: `Bevor du anlegst: Eine private Haftpflichtversicherung ist ein Muss${['angestellt', 'beamtet', 'selbststaendig', 'studium'].includes(a.situation) ? ', bei Berufstätigen auch eine Absicherung der Arbeitskraft (Berufsunfähigkeit)' : ''}${a.haushalt === 'familie' ? ' und für Familien eine Risikolebensversicherung' : ''}. Große Lebensrisiken kann kein Depot auffangen.` });
  if ((g.werte.schuldenTeuer || 0) > 0) {
    s.push({ titel: 'Teure Schulden tilgen', wichtig: true, text: `Dispo und Kreditkarte (${euro(g.werte.schuldenTeuer)}) kosten oft 10–15 % Zinsen – mehr, als eine Anlage sicher bringt. ${g.tilgungAusUeberschuss ? `${euro(g.tilgungAusUeberschuss)} davon aus deinem Guthaben über dem Notgroschen tilgen. ` : ''}${g.restSchuld ? (g.monateSchulden ? `Den Rest (${euro(g.restSchuld)}) mit der Sparrate in etwa ${g.monateSchulden} Monat${g.monateSchulden === 1 ? '' : 'en'} tilgen.` : `Den Rest (${euro(g.restSchuld)}) zuerst tilgen – dafür braucht es eine monatliche Sparrate.`) : ''}` });
  }
  if (g.notgroschenZiel !== null) {
    s.push({ titel: g.luecke ? 'Notgroschen aufbauen' : 'Notgroschen halten', wichtig: g.luecke > 0,
      text: g.luecke ? `Ziel: ${euro(g.notgroschenZiel)} (${a.notgroschenMonate} Monatsausgaben) auf einem Tagesgeldkonto. Es fehlen ${euro(g.luecke)} – ${g.monateNotgroschen ? `mit deiner Sparrate etwa ${g.monateNotgroschen} Monat${g.monateNotgroschen === 1 ? '' : 'e'}` : 'dafür braucht es eine Sparrate'}. Erst danach fließt die Rate in die Anlage.`
        : `Dein Notgroschen von ${euro(g.notgroschenZiel)} (${a.notgroschenMonate} Monatsausgaben) ist gedeckt. Er gehört nicht zum Anlagebetrag und bleibt auf dem Tagesgeld.` });
  } else s.push({ titel: 'Notgroschen festlegen', wichtig: true, text: 'Deine monatlichen Ausgaben sind nicht bekannt. Lege 3–6 Monatsausgaben als eiserne Reserve auf ein Tagesgeldkonto, bevor du anlegst.' });
  s.push({ titel: 'Depot eröffnen und Freistellungsauftrag stellen', text: `Ein Depot ohne Grundgebühr mit günstigen oder kostenlosen Sparplänen reicht. Beim Anbieter einen Freistellungsauftrag über ${euro(a.zusammenVeranlagt ? PLAN_STEUER.pauschbetragPaar : PLAN_STEUER.pauschbetrag)} stellen – so bleiben Erträge bis zum Sparerpauschbetrag steuerfrei.` });
  if (g.rate > 0) {
    const raten = p.bausteine.filter((b) => b.rate > 0 && b.id !== 'einzelwerte');
    const klein = raten.filter((b) => b.rate < 2500);
    s.push({ titel: 'Sparpläne einrichten', text: `Monatlich ${euro(g.rate)}${p.ab ? ` (ab Monat ${p.ab + 1}, wenn Schulden und Notgroschen erledigt sind)` : ''}: ${raten.map((b) => `${b.name} ${euro(b.rate)}`).join(' · ')}.${klein.length ? ` Sehr kleine Raten (${klein.map((b) => b.name.split(' (')[0]).join(', ')}) lassen sich auch vierteljährlich oder als jährliche Aufstockung umsetzen.` : ''}` });
  } else s.push({ titel: 'Sparrate festlegen', wichtig: true, text: 'Es ist noch keine monatliche Sparrate bekannt. Schon 25–50 € im Monat machen über viele Jahre einen großen Unterschied.' });
  if (g.einmal > 0) s.push({ titel: 'Einmalbetrag anlegen', text: `${euro(g.einmal)} nach der Ziel-Aufteilung anlegen. Statistisch war sofortiges Anlegen meist besser; wem das schwerfällt, kann den Betrag über 6–12 Monate verteilen.` });
  if (a.depotEinbeziehen && (g.werte.depot || 0) > 0) s.push({ titel: 'Bestehendes Depot einbeziehen', text: `Dein Depot (${euro(g.werte.depot)}) ist im Plan enthalten. Nicht überstürzt umschichten – Verkäufe kosten Steuern und Gebühren. Lenke neue Sparraten so, dass sich die Ziel-Aufteilung nach und nach einstellt.` });
  if (p.einzel.ausgewaehlt.length) s.push({ titel: 'Einzelwerte (Satellit)', text: `${p.einzel.anteil} % für ${p.einzel.ausgewaehlt.map((k) => k.wert.name).join(', ')} – je höchstens 5 %. Lieber selten und in größeren Beträgen kaufen, damit Ordergebühren nicht ins Gewicht fallen.` });
  s.push({ titel: 'Einmal im Jahr überprüfen (Rebalancing)', text: 'Weicht ein Baustein um mehr als 5 Prozentpunkte vom Ziel ab, wieder ausgleichen – am besten über die Sparraten statt durch Verkäufe. Den Plan bei großen Lebensänderungen (Job, Familie, Erbe) neu erstellen.' });
  return s;
}

// ---------------------------------------------------------------------
// Hinweise je nach Lage („Sonderinfos“)
// ---------------------------------------------------------------------
function planHinweise(p) {
  const h = [], a = p.a, g = p.ausgang, l = p.annahmen.lageDE;
  const euro = (c) => centZuText(c).replace(/,00 €$/, ' €');
  if (a.alter !== null && a.alter < 30 && a.horizont >= 10) h.push({ stufe: 'gut', titel: 'Zeit ist dein größter Vorteil', text: 'Wer früh anfängt, profitiert am stärksten vom Zinseszins: Erträge bringen selbst wieder Erträge. Auch kleine Raten wachsen über Jahrzehnte erheblich.' });
  if (a.situation === 'studium' || a.situation === 'schule') h.push({ stufe: 'hinweis', titel: 'Studium und Ausbildung', text: 'Zinslose Schulden wie das BAföG-Darlehen musst du nicht vorzeitig tilgen – Geld anzulegen bringt mehr. Bei BAföG zählt eigenes Vermögen allerdings bei der Bedarfsprüfung (Freibetrag beachten).' });
  if (a.situation === 'selbststaendig') h.push({ stufe: 'hinweis', titel: 'Selbstständig', text: 'Ohne gesetzliche Rentenversicherung musst du die Altersvorsorge selbst aufbauen. Ein größerer Notgroschen (6–12 Monate) fängt schwankende Einnahmen ab; Steuervorauszahlungen gehören nicht zum Anlagegeld.' });
  if (a.situation === 'rente') h.push({ stufe: 'hinweis', titel: 'Im Ruhestand', text: 'Geld, das du in den nächsten 2–3 Jahren zum Leben brauchst, sollte sicher liegen (Tagesgeld, Festgeld). Den Rest kannst du weiter breit anlegen und nach und nach entnehmen (Entnahmeplan).' });
  if (a.ziel === 'immobilie') h.push({ stufe: 'hinweis', titel: 'Eigenkapital für eine Immobilie', text: `Banken erwarten meist, dass mindestens die Kaufnebenkosten (je nach Bundesland etwa 9–15 % des Preises) aus Eigenkapital bezahlt werden, besser zusätzlich 10–20 % des Kaufpreises.${l.bauzins ? ` Bauzinsen zurzeit: ${vwlProzent(l.bauzins.wert, 2)} (${stand(l.bauzins)}).` : ''} Kurz vor dem Kauf sollte das Geld nicht mehr in Aktien stecken. Ein Bausparvertrag lässt sich im Bereich Sparen → Rechner durchrechnen.` });
  if (a.ziel === 'kinder') h.push({ stufe: 'hinweis', titel: 'Für Kinder anlegen', text: 'Ein Depot auf den Namen des Kindes nutzt dessen eigenen Sparerpauschbetrag und Grundfreibetrag – das Geld gehört dann aber rechtlich dem Kind und steht ihm mit 18 zur Verfügung. Alternativ: ein eigenes Depot der Eltern, gedanklich für das Kind.' });
  if (a.ziel === 'altersvorsorge') h.push({ stufe: 'hinweis', titel: 'Altersvorsorge', text: 'Prüfe zusätzlich die geförderten Wege: betriebliche Altersvorsorge (oft mit Arbeitgeberzuschuss) und staatlich geförderte Verträge. Ein Zuschuss vom Arbeitgeber ist eine sichere „Rendite“, die kein Depot schlägt.' });
  if (a.pref.nachhaltig) h.push({ stufe: 'hinweis', titel: 'Nachhaltig anlegen', text: 'Für die Aktien- und Anleihebausteine gibt es Varianten mit Nachhaltigkeitsfiltern (ESG bzw. SRI). Sie schließen bestimmte Branchen aus und sind dadurch weniger breit gestreut – etwas höhere Kosten und Abweichungen vom Gesamtmarkt sind möglich. Die Kriterien unterscheiden sich je Anbieter.' });
  if (a.pref.ausschuettung === 'aus') h.push({ stufe: 'hinweis', titel: 'Ausschüttende Fonds', text: 'Ausschüttende Fonds zahlen Erträge regelmäßig aus – gut, wenn du davon leben willst. Für den Vermögensaufbau sind thesaurierende (wieder anlegende) Fonds meist bequemer, weil sich der Zinseszins automatisch ergibt.' });
  if (p.kennzahlen.real < 0.5) h.push({ stufe: 'warnung', titel: 'Kaum Wachstum nach Inflation', text: `Nach Kosten und Inflation bleibt erwartungsgemäß nur ${vwlMitVorzeichen(p.kennzahlen.real)} pro Jahr. Das schützt die Kaufkraft kaum – bei längerem Horizont wäre ein höherer Aktienanteil zu überlegen.` });
  if (g.zielQuoteBetrag !== null && g.rate < g.zielQuoteBetrag) h.push({ stufe: 'hinweis', titel: 'Unter deiner Ziel-Sparquote', text: `Deine Ziel-Sparquote von ${vwlZahl(g.app.zielQuote, 0)} % entspräche ${euro(g.zielQuoteBetrag)} im Monat; geplant sind ${euro(g.rate)}.` });
  if (g.verfuegbar !== null && g.rate > g.verfuegbar) h.push({ stufe: 'warnung', titel: 'Sparrate höher als der Überschuss', text: `Im Schnitt bleiben dir ${euro(Math.max(0, g.verfuegbar))} im Monat übrig – die Sparrate von ${euro(g.rate)} ist so nicht dauerhaft möglich.` });
  if (g.werte.liquide !== null && g.werte.liquide > PLAN_STEUER.einlagensicherung) h.push({ stufe: 'hinweis', titel: 'Einlagensicherung', text: 'Guthaben bei einer Bank sind in der EU bis 100.000 € je Person gesetzlich abgesichert. Darüber hinaus auf mehrere Banken verteilen.' });
  h.push({ stufe: 'hinweis', titel: 'Steuern auf einen Blick', text: `Kapitalerträge werden mit ${vwlZahl(PLAN_STEUER.abgeltung, 3)} % besteuert (Abgeltungsteuer + Solidaritätszuschlag, ggf. Kirchensteuer). ${euro(PLAN_STEUER.pauschbetrag)} pro Jahr (zusammen veranlagt ${euro(PLAN_STEUER.pauschbetragPaar)}) sind steuerfrei. Bei Aktien-ETFs sind 30 % der Erträge steuerfrei (Teilfreistellung). Auch thesaurierende Fonds werden jährlich ein wenig besteuert (Vorabpauschale) – dafür etwas Geld auf dem Verrechnungskonto lassen.` });
  h.push({ stufe: 'hinweis', titel: 'Kosten zählen', text: `Die laufenden Kosten deines Plans liegen bei etwa ${vwlZahl(p.kennzahlen.kosten, 2)} % pro Jahr. Schon 1 % mehr Kosten kosten über 30 Jahre rund ein Viertel des Endvermögens – Index-ETFs sind deshalb der Kern.` });
  return h;
}

// Welche Daten flossen ein – und was fehlt?
function planDatenqualitaet(p) {
  const g = p.ausgang, a = p.a, l = p.annahmen.lageDE;
  const quellen = [], fehlt = [];
  if (g.app.hatPosten) quellen.push(`Finanzstatus: ${daten.posten.length} Posten (Vermögen und Schulden)`);
  if (g.app.hatBuchungen) quellen.push(`Finanzstatus: Einnahmen und Ausgaben aus ${g.app.monate} Monat${g.app.monate === 1 ? '' : 'en'}`);
  quellen.push(`Sparen: Ziel-Sparquote ${vwlZahl(daten.sparen.zielQuote, 0)} %, Inflationsannahme „${aktuellesSzenario().name}“ (Schnitt ${vwlProzent(p.annahmen.inflation)} p. a. über 10 Jahre)`);
  if (vwlHatDaten()) quellen.push(`Volkswirtschaft: Daten von Eurostat und EZB${l.bipVj ? `, BIP bis ${stand(l.bipVj)}` : ''}${l.leitzins ? `, Leitzins ${stand(l.leitzins)}` : ''}`);
  else fehlt.push('Wirtschaftsdaten (Volkswirtschaft) sind noch nicht geladen – Zinsen und Wirtschaftslage fließen nur als Faustwerte ein.');
  if (p.einzel.gesamtWerte) quellen.push(`Investieren: ${p.einzel.gesamtWerte} Watchlist-Wert${p.einzel.gesamtWerte === 1 ? '' : 'e'} mit Markt-, Unternehmens- und Kursanalyse`);
  if (g.unbekannt.length) fehlt.push(`Unbekannt: ${g.unbekannt.map((f) => PLAN_FINANZ_NAMEN[f]).join(', ')} – im Schritt „Finanzen“ ergänzen oder im Finanzstatus erfassen.`);
  if (PLAN_RISIKOFRAGEN.some((f) => a.risiko[f.id] === null)) fehlt.push('Nicht alle Fragen zur Risikobereitschaft beantwortet.');
  if (a.alter === null) fehlt.push('Alter nicht angegeben.');
  const ideal = !g.app.hatPosten && !g.app.hatBuchungen && PLAN_FINANZFELDER.every((f) => a.finanzen[f] === null);
  return { quellen, fehlt, ideal };
}

const PLAN_FINANZ_NAMEN = {
  einkommen: 'Nettoeinkommen pro Monat', ausgaben: 'Ausgaben pro Monat', liquide: 'Girokonto, Bargeld und Tagesgeld', depot: 'Depot / Wertpapiere',
  altersvorsorge: 'Altersvorsorge (aktueller Wert)', schuldenTeuer: 'Dispo und Kreditkarte', schuldenSonst: 'Sonstige Schulden (Raten-, Studienkredit …)',
};
