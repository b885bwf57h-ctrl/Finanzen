// =====================================================================
// Volkswirtschaft – Daten: holt öffentliche Wirtschaftsstatistiken aus dem Internet.
//
// Quellen (alle frei, ohne Anmeldung, mit Access-Control-Allow-Origin: *):
//   - Eurostat (Statistikamt der EU): BIP, Arbeitsmarkt, Preise, Produktion,
//     Stimmung, Wirtschaftsbereiche, Sektorkonten, Staat, Leistungsbilanz, Hauspreise
//   - EZB (Europäische Zentralbank): Leitzinsen, Geldmarkt, Renditen, Zinsstrukturkurve,
//     Geldmenge, Kredite, Bauzinsen, Wechselkurse, Aktienindizes
//
// Es werden KEINE Daten des Nutzers gesendet – nur feste Abfrage-Adressen.
// Die Werte liegen in einem eigenen Zwischenspeicher (finanzapp.vwl.v1), nicht in der
// Sicherung. Ablauf wie bei den Inflationsdaten: sofort aus dem Speicher anzeigen,
// höchstens einmal pro Stunde im Hintergrund neu abrufen (nacheinander, mit Pausen).
// =====================================================================

'use strict';

const VWL_SPEICHER = 'finanzapp.vwl.v1';
const VWL_ABSTAND_MS = 60 * 60 * 1000;   // höchstens einmal pro Stunde
const VWL_PAUSE_MS = 700;                // Pause zwischen zwei Abrufen (schont die Server)
const VWL_LAENDER = { DE: 'Deutschland', EA: 'Euroraum', FR: 'Frankreich', IT: 'Italien', ES: 'Spanien', NL: 'Niederlande', AT: 'Österreich' };
const EURORAUM_CODES = ['EA', 'EA21', 'EA20'];   // Eurostat nutzt je nach Tabelle einen anderen Code
const EUROSTAT_BASIS = 'https://ec.europa.eu/eurostat/api/dissemination/statistics/1.0/data/';
const EZB_BASIS = 'https://data-api.ecb.europa.eu/service/data/';
const EUROSTAT_GEBIETE = ['DE', ...EURORAUM_CODES, 'FR', 'IT', 'ES', 'NL', 'AT'].map((g) => `geo=${g}`).join('&');
const EZB_LAENDER = 'DE+FR+IT+ES+NL+AT+U2';   // U2 = Euroraum bei der EZB

const eurostatAdresse = (tabelle, filter) => `${EUROSTAT_BASIS}${tabelle}?${EUROSTAT_GEBIETE}&${filter}`;
const ezbAdresse = (reihe, filter) => `${EZB_BASIS}${reihe}?${filter}&format=csvdata&detail=dataonly`;
const eurostatSeite = (tabelle) => `https://ec.europa.eu/eurostat/databrowser/view/${tabelle}/default/table?lang=de`;
const ezbSeite = (datensatz) => `https://data.ecb.europa.eu/data/datasets/${datensatz}`;
const ezbLand = (code) => (code === 'U2' ? 'EA' : code);

// Datum als JJJJ-MM-TT, n Tage vor heute (für die Zinskurve vor einem Jahr)
function vwlTageZurueck(tage) {
  const d = new Date(Date.now() - tage * 864e5);
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
}

// ---------------------------------------------------------------------
// Datensätze. schluessel = Merkmale, aus denen der Name einer Reihe gebildet wird
// (z. B. ['geo', 'unit'] → "DE|CLV_PCH_SM"). bereich = plausible Werte.
// ---------------------------------------------------------------------
const VWL_QUELLEN = [
  { id: 'bip', name: 'Bruttoinlandsprodukt (real, Wachstum)', anbieter: 'Eurostat', tabelle: 'namq_10_gdp', takt: 'Quartal',
    adressen: () => [eurostatAdresse('namq_10_gdp', 'unit=CLV_PCH_PRE&unit=CLV_PCH_SM&s_adj=SCA&na_item=B1GQ&sinceTimePeriod=2005-Q1')],
    schluessel: ['geo', 'unit'], bereich: [-40, 40] },
  { id: 'verwendung', name: 'BIP-Verwendung: Konsum, Staat, Investitionen, Export, Import', anbieter: 'Eurostat', tabelle: 'namq_10_gdp', takt: 'Quartal',
    adressen: () => [eurostatAdresse('namq_10_gdp', 'unit=CLV_PCH_SM&s_adj=SCA&na_item=P31_S14_S15&na_item=P3_S13&na_item=P51G&na_item=P6&na_item=P7&sinceTimePeriod=2010-Q1')],
    schluessel: ['geo', 'na_item'], bereich: [-80, 80] },
  { id: 'arbeitslosigkeit', name: 'Arbeitslosenquote (ILO, saisonbereinigt)', anbieter: 'Eurostat', tabelle: 'une_rt_m', takt: 'Monat',
    adressen: () => [eurostatAdresse('une_rt_m', 's_adj=SA&age=TOTAL&sex=T&unit=PC_ACT&sinceTimePeriod=2005-01')],
    schluessel: ['geo'], bereich: [0, 40] },
  { id: 'preise', name: 'Verbraucherpreise (HVPI) und Bestandteile', anbieter: 'Eurostat', tabelle: 'prc_hicp_minr', takt: 'Monat',
    adressen: () => [eurostatAdresse('prc_hicp_minr', 'unit=RCH_A&coicop18=TOTAL&coicop18=TOT_X_NRG_FOOD&coicop18=NRG&coicop18=FOOD&coicop18=SERV&coicop18=IGD_NNRG&sinceTimePeriod=2010-01')],
    schluessel: ['geo', 'coicop18'], bereich: [-40, 80] },
  { id: 'erzeugerpreise', name: 'Erzeugerpreise der Industrie (Inland)', anbieter: 'Eurostat', tabelle: 'sts_inppd_m', takt: 'Monat',
    adressen: () => [eurostatAdresse('sts_inppd_m', 'indic_bt=PRC_PRR_DOM&nace_r2=B-E36&s_adj=NSA&unit=PCH_SM&sinceTimePeriod=2010-01')],
    schluessel: ['geo'], bereich: [-60, 120] },
  { id: 'stimmung', name: 'Wirtschaftsstimmung (ESI) und Vertrauen je Sektor', anbieter: 'Eurostat', tabelle: 'ei_bssi_m_r2', takt: 'Monat',
    adressen: () => [eurostatAdresse('ei_bssi_m_r2', 's_adj=SA&indic=BS-ESI-I&indic=BS-ICI-BAL&indic=BS-SCI-BAL&indic=BS-CSMCI-BAL&indic=BS-RCI-BAL&indic=BS-CCI-BAL&sinceTimePeriod=2010-01')],
    schluessel: ['geo', 'indic'], bereich: [-100, 200] },
  { id: 'industrie', name: 'Produktion in der Industrie (Index 2021 = 100)', anbieter: 'Eurostat', tabelle: 'sts_inpr_m', takt: 'Monat',
    adressen: () => [eurostatAdresse('sts_inpr_m', 'indic_bt=PRD&nace_r2=B-D&nace_r2=C&s_adj=SCA&unit=I21&sinceTimePeriod=2010-01')],
    schluessel: ['geo', 'nace_r2'], bereich: [1, 1000] },
  { id: 'bau', name: 'Produktion im Baugewerbe (Index 2021 = 100)', anbieter: 'Eurostat', tabelle: 'sts_copr_m', takt: 'Monat',
    adressen: () => [eurostatAdresse('sts_copr_m', 'indic_bt=PRD&nace_r2=F&s_adj=SCA&unit=I21&sinceTimePeriod=2010-01')],
    schluessel: ['geo'], bereich: [1, 1000] },
  { id: 'handel', name: 'Einzelhandel, Absatz real (Index 2021 = 100)', anbieter: 'Eurostat', tabelle: 'sts_trtu_m', takt: 'Monat',
    adressen: () => [eurostatAdresse('sts_trtu_m', 'indic_bt=VOL_SLS&nace_r2=G47&s_adj=SCA&unit=I21&sinceTimePeriod=2010-01')],
    schluessel: ['geo'], bereich: [1, 1000] },
  { id: 'wertschoepfung', name: 'Bruttowertschöpfung nach Wirtschaftsbereichen', anbieter: 'Eurostat', tabelle: 'namq_10_a10', takt: 'Quartal',
    adressen: () => [eurostatAdresse('namq_10_a10', 'na_item=B1G&unit=CLV_PCH_SM&unit=CP_MEUR&s_adj=SCA&sinceTimePeriod=2015-Q1')],
    schluessel: ['geo', 'unit', 'nace_r2'], bereich: [-100, 5e6] },
  { id: 'sektorkonten', name: 'Sektorkonten: Haushalte und Unternehmen', anbieter: 'Eurostat', tabelle: 'nasq_10_ki', takt: 'Quartal',
    adressen: () => [eurostatAdresse('nasq_10_ki', 's_adj=SCA&na_item=SRG_S14_S15&na_item=IRG_S14_S15&na_item=B2G_B3G_RAT_S11&na_item=IRG_S11&na_item=B6G_R_HAB_2010&sinceTimePeriod=2010-Q1')],
    schluessel: ['geo', 'na_item'], bereich: [-50, 400] },
  { id: 'schulden', name: 'Staatsschulden (% des BIP)', anbieter: 'Eurostat', tabelle: 'gov_10q_ggdebt', takt: 'Quartal',
    adressen: () => [eurostatAdresse('gov_10q_ggdebt', 'na_item=GD&unit=PC_GDP&sector=S13&sinceTimePeriod=2010-Q1')],
    schluessel: ['geo'], bereich: [0, 400] },
  { id: 'defizit', name: 'Finanzierungssaldo des Staates (% des BIP)', anbieter: 'Eurostat', tabelle: 'gov_10q_ggnfa', takt: 'Quartal',
    adressen: () => [eurostatAdresse('gov_10q_ggnfa', 'na_item=B9&unit=PC_GDP&sector=S13&s_adj=SCA&sinceTimePeriod=2010-Q1')],
    schluessel: ['geo'], bereich: [-60, 60] },
  { id: 'leistungsbilanz', name: 'Leistungsbilanzsaldo (% des BIP)', anbieter: 'Eurostat', tabelle: 'bop_gdp6_q', takt: 'Quartal',
    adressen: () => [eurostatAdresse('bop_gdp6_q', 'freq=Q&bop_item=CA&stk_flow=BAL&partner=WRL_REST&partner=EXT_EA21&partner=EXT_EA20&unit=PC_GDP&s_adj=NSA&sinceTimePeriod=2010-Q1')],
    schluessel: ['geo'], bevorzugt: { partner: ['WRL_REST', 'EXT_EA21', 'EXT_EA20'] }, bereich: [-60, 60] },
  { id: 'hauspreise', name: 'Wohnimmobilienpreise (Veränderung ggü. Vorjahr)', anbieter: 'Eurostat', tabelle: 'prc_hpi_q', takt: 'Quartal',
    adressen: () => [eurostatAdresse('prc_hpi_q', 'purchase=TOTAL&unit=RCH_A&sinceTimePeriod=2010-Q1')],
    schluessel: ['geo'], bereich: [-60, 80] },
  // Mikroökonomie: Preis und Menge einzelner Märkte (Indizes)
  { id: 'mikro_preise', name: 'Märkte: Verbraucherpreise einzelner Güter (Index 2025 = 100)', anbieter: 'Eurostat', tabelle: 'prc_hicp_minr', takt: 'Monat',
    adressen: () => [eurostatAdresse('prc_hicp_minr', 'unit=I25&coicop18=TOTAL&coicop18=CP0451&coicop18=CP0722&coicop18=CP011&coicop18=CP031&coicop18=CP0711&coicop18=CP111&coicop18=CP112&sinceTimePeriod=2010-01')],
    schluessel: ['geo', 'coicop18'], bereich: [1, 1000] },
  { id: 'mikro_industrie', name: 'Märkte: Produktion Energieversorgung und Kfz (Index 2021 = 100)', anbieter: 'Eurostat', tabelle: 'sts_inpr_m', takt: 'Monat',
    adressen: () => [eurostatAdresse('sts_inpr_m', 'indic_bt=PRD&nace_r2=D35&nace_r2=C291&s_adj=SCA&unit=I21&sinceTimePeriod=2010-01')],
    schluessel: ['geo', 'nace_r2'], bereich: [1, 1000] },
  { id: 'mikro_handel', name: 'Märkte: Absatz real von Tankstellen, Lebensmittel- und Facheinzelhandel', anbieter: 'Eurostat', tabelle: 'sts_trtu_m', takt: 'Monat',
    adressen: () => [eurostatAdresse('sts_trtu_m', 'indic_bt=VOL_SLS&nace_r2=G473&nace_r2=G47_FOOD&nace_r2=G477&s_adj=SCA&unit=I21&sinceTimePeriod=2010-01')],
    schluessel: ['geo', 'nace_r2'], bereich: [1, 1000] },
  { id: 'mikro_dienste', name: 'Märkte: Umsatz real von Gastronomie und Beherbergung', anbieter: 'Eurostat', tabelle: 'sts_setu_m', takt: 'Monat',
    adressen: () => [eurostatAdresse('sts_setu_m', 'indic_bt=VOL_SLS&nace_r2=I55&nace_r2=I56&s_adj=SCA&unit=I21&sinceTimePeriod=2010-01')],
    schluessel: ['geo', 'nace_r2'], bereich: [1, 1000] },

  { id: 'leitzins', name: 'EZB-Leitzinsen (Einlagesatz, Hauptrefinanzierung)', anbieter: 'EZB', datensatz: 'FM', takt: 'bei Änderung',
    adressen: () => [ezbAdresse('FM/B.U2.EUR.4F.KR.DFR+MRR_FR.LEV', 'startPeriod=1999-01-01')],
    ezbSchluessel: (teile) => (teile[6] === 'DFR' ? 'DFR' : 'MRR'), tageweise: true, bereich: [-5, 20] },
  { id: 'geldmarkt', name: 'Geldmarktzins Euribor 3 Monate', anbieter: 'EZB', datensatz: 'FM', takt: 'Monat',
    adressen: () => [ezbAdresse('FM/M.U2.EUR.RT.MM.EURIBOR3MD_.HSTA', 'startPeriod=2005-01')],
    ezbSchluessel: () => 'EURIBOR3M', bereich: [-5, 20] },
  { id: 'renditen', name: 'Rendite 10-jähriger Staatsanleihen', anbieter: 'EZB', datensatz: 'IRS', takt: 'Monat',
    adressen: () => [ezbAdresse(`IRS/M.${EZB_LAENDER}.L.L40.CI.0000.EUR.N.Z`, 'startPeriod=2005-01')],
    ezbSchluessel: (teile) => ezbLand(teile[2]), bereich: [-5, 40] },
  { id: 'zinskurve', name: 'Zinsstrukturkurve (Staatsanleihen Euroraum, AAA)', anbieter: 'EZB', datensatz: 'YC', takt: 'täglich',
    adressen: () => {
      const reihe = 'YC/B.U2.EUR.4F.G_N_A.SV_C_YM.SR_3M+SR_6M+SR_1Y+SR_2Y+SR_3Y+SR_5Y+SR_7Y+SR_10Y+SR_15Y+SR_20Y+SR_30Y';
      return [ezbAdresse(reihe, 'lastNObservations=1'), ezbAdresse(reihe, `startPeriod=${vwlTageZurueck(375)}&endPeriod=${vwlTageZurueck(365)}`)];
    },
    ezbSchluessel: (teile, nr) => `${nr === 0 ? 'heute' : 'vorjahr'}|${teile[7]}`, tageweise: true, bereich: [-5, 30] },
  { id: 'geldmenge', name: 'Geldmenge M3 und Kredite an Unternehmen und Haushalte', anbieter: 'EZB', datensatz: 'BSI', takt: 'Monat',
    adressen: () => [ezbAdresse('BSI/M.U2.Y.V.M30.X.I.U2.2300.Z01.A', 'startPeriod=2005-01'), ezbAdresse('BSI/M.U2.Y.U.A20T.A.I.U2.2240.Z01.A', 'startPeriod=2005-01')],
    ezbSchluessel: (teile, nr) => (nr === 0 ? 'M3' : 'KREDITE'), bereich: [-30, 40] },
  { id: 'bauzinsen', name: 'Zinsen für Wohnungsbaukredite (Neugeschäft)', anbieter: 'EZB', datensatz: 'MIR', takt: 'Monat',
    adressen: () => [ezbAdresse(`MIR/M.${EZB_LAENDER}.B.A2C.AM.R.A.2250.EUR.N`, 'startPeriod=2010-01')],
    ezbSchluessel: (teile) => ezbLand(teile[2]), bereich: [-2, 30] },
  { id: 'wechselkurse', name: 'Euro-Wechselkurse (Monatsdurchschnitt)', anbieter: 'EZB', datensatz: 'EXR', takt: 'Monat',
    adressen: () => [ezbAdresse('EXR/M.USD+GBP+CHF+JPY+CNY.EUR.SP00.A', 'startPeriod=2005-01')],
    ezbSchluessel: (teile) => teile[2], bereich: [0.001, 100000] },
  { id: 'aktienindizes', name: 'Aktienindizes: Euro Stoxx 50, Euro Stoxx, S&P 500', anbieter: 'EZB', datensatz: 'FM', takt: 'Monat',
    adressen: () => [ezbAdresse('FM/M.U2+US.EUR+USD.DS.EI.DJES50I+DJEURST+S_PCOMP.HSTA', 'startPeriod=2005-01')],
    ezbSchluessel: (teile) => teile[6], bereich: [1, 1e6] },
];

const vwlQuelle = (id) => VWL_QUELLEN.find((q) => q.id === id);
const vwlQuellenLink = (q) => (q.anbieter === 'Eurostat' ? eurostatSeite(q.tabelle) : ezbSeite(q.datensatz));

// ---------------------------------------------------------------------
// Zeiträume: Monat (2026-10), Quartal (2026-Q3), Tag (2026-09-16)
// ---------------------------------------------------------------------
const istVwlTag = (t) => typeof t === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(t);
const periodeArt = (t) => (istMonat(t) ? 'M' : istQuartal(t) ? 'Q' : istVwlTag(t) ? 'D' : null);

// Laufende Nummer eines Monats/Quartals – damit lassen sich Abstände berechnen
function periodeNummer(t) {
  const j = Number(t.slice(0, 4));
  if (istMonat(t)) return j * 12 + Number(t.slice(5, 7)) - 1;
  if (istQuartal(t)) return j * 4 + Number(t.slice(6)) - 1;
  return null;
}
function periodeAusNummer(n, art) {
  if (art === 'M') return `${Math.floor(n / 12)}-${String((n % 12) + 1).padStart(2, '0')}`;
  return `${Math.floor(n / 4)}-Q${(n % 4) + 1}`;
}

// ---------------------------------------------------------------------
// Antworten lesen (reine Funktionen, ohne Internet testbar)
// ---------------------------------------------------------------------

// Eurostat JSON-stat 2.0 → { serien: { "DE|CLV_PCH_SM": { t: [...], v: [...] } }, aktualisiert }
function leseJsonStatReihen(json, quelle) {
  if (!json || !Array.isArray(json.id) || !Array.isArray(json.size) || !json.dimension || !json.value) throw new Error('unerwartetes Format');
  const ids = json.id, groessen = json.size;
  if (!ids.includes('time')) throw new Error('keine Zeitachse');
  const schritt = {};
  let s = 1;
  for (let i = ids.length - 1; i >= 0; i--) { schritt[ids[i]] = s; s *= groessen[i]; }
  const codes = (d) => Object.entries(json.dimension[d].category.index).sort((a, b) => a[1] - b[1]).map(([c]) => c);
  const zeiten = codes('time');
  const andere = ids.filter((d) => d !== 'time');
  const andereCodes = andere.map(codes);
  const kandidaten = new Map();
  const kombi = {};

  // Alle Kombinationen der Merkmale durchgehen und je Kombination eine Zeitreihe bilden
  const durchlaufe = (i, basis) => {
    if (i === andere.length) {
      const t = [], v = [];
      zeiten.forEach((z, k) => {
        const w = json.value[basis + k * schritt.time];
        if (typeof w === 'number' && Number.isFinite(w)) { t.push(z); v.push(w); }
      });
      if (!t.length) return;
      const name = quelle.schluessel.map((d) => (d === 'geo' && EURORAUM_CODES.includes(kombi.geo) ? 'EA' : kombi[d])).join('|');
      if (!kandidaten.has(name)) kandidaten.set(name, []);
      kandidaten.get(name).push({ kombi: { ...kombi }, t, v });
      return;
    }
    andereCodes[i].forEach((c, k) => { kombi[andere[i]] = c; durchlaufe(i + 1, basis + k * schritt[andere[i]]); });
  };
  durchlaufe(0, 0);

  // Fallen mehrere Reihen auf denselben Namen (Euroraum-Varianten, Partnergebiete),
  // gewinnt: bevorzugter Wert → neuester Stand → längste Reihe → Reihenfolge EA, EA21, EA20
  const rang = (k) => Object.entries(quelle.bevorzugt || {}).reduce((r, [d, liste]) => {
    const i = liste.indexOf(k.kombi[d]);
    return r * 10 + (i < 0 ? 9 : i);
  }, 0);
  const serien = {};
  for (const [name, liste] of kandidaten) {
    liste.sort((a, b) => rang(a) - rang(b)
      || (a.t[a.t.length - 1] > b.t[b.t.length - 1] ? -1 : a.t[a.t.length - 1] < b.t[b.t.length - 1] ? 1 : 0)
      || b.t.length - a.t.length
      || EURORAUM_CODES.indexOf(a.kombi.geo) - EURORAUM_CODES.indexOf(b.kombi.geo));
    serien[name] = { t: liste[0].t, v: liste[0].v };
  }
  if (!Object.keys(serien).length) throw new Error('keine Werte');
  return { serien, aktualisiert: typeof json.updated === 'string' ? json.updated.slice(0, 25) : null };
}

// EZB-CSV (eine oder mehrere Antworten) → { serien }
function leseEzbReihen(texte, quelle) {
  const gruppen = {};
  texte.forEach((text, nr) => {
    for (const z of leseEzbCsv(text)) {
      if (!z.KEY || !periodeArt(z.TIME_PERIOD)) continue;
      const wert = Number(z.OBS_VALUE);
      if (z.OBS_VALUE === '' || z.OBS_VALUE === undefined || !Number.isFinite(wert)) continue;
      const name = quelle.ezbSchluessel(z.KEY.split('.'), nr);
      (gruppen[name] = gruppen[name] || []).push([z.TIME_PERIOD, wert]);
    }
  });
  const serien = {};
  for (const [name, paare] of Object.entries(gruppen)) {
    paare.sort((a, b) => (a[0] < b[0] ? -1 : a[0] > b[0] ? 1 : 0));
    serien[name] = { t: paare.map((p) => p[0]), v: paare.map((p) => p[1]) };
  }
  if (!Object.keys(serien).length) throw new Error('keine Werte');
  return { serien, aktualisiert: null };
}

// Leitzinsen: Die EZB liefert nur die Tage, an denen sich der Zins geändert hat.
// Daraus wird zusätzlich eine Monatsreihe (Stand am Monatsende) bis heute gebildet.
function leitzinsMonatlich(aenderungen, bisMonat) {
  if (!aenderungen || !aenderungen.t.length) return null;
  const t = [], v = [];
  let k = 0, wert = null;
  const ende = periodeNummer(bisMonat);
  for (let n = periodeNummer(aenderungen.t[0].slice(0, 7)); n <= ende; n++) {
    const monat = periodeAusNummer(n, 'M');
    while (k < aenderungen.t.length && aenderungen.t[k].slice(0, 7) <= monat) wert = aenderungen.v[k++];
    t.push(monat); v.push(wert);
  }
  return { t, v };
}

function leseVwlAntworten(quelle, texte) {
  if (quelle.anbieter === 'Eurostat') return leseJsonStatReihen(JSON.parse(texte[0]), quelle);
  const ergebnis = leseEzbReihen(texte, quelle);
  if (quelle.id === 'leitzins') {
    const jetzt = new Date();
    const monat = `${jetzt.getFullYear()}-${String(jetzt.getMonth() + 1).padStart(2, '0')}`;
    for (const art of ['DFR', 'MRR']) {
      if (!ergebnis.serien[art]) continue;
      ergebnis.serien[`${art}|tage`] = ergebnis.serien[art];
      ergebnis.serien[art] = leitzinsMonatlich(ergebnis.serien[art], monat);
    }
  }
  return ergebnis;
}

// ---------------------------------------------------------------------
// Platzsparende Speicherung: Monats-/Quartalsreihen als Start + lückenlose Werteliste
// ---------------------------------------------------------------------
function packeSerie(serie) {
  const art = periodeArt(serie.t[0]);
  if (art === 'M' || art === 'Q') {
    const start = periodeNummer(serie.t[0]);
    const v = new Array(periodeNummer(serie.t[serie.t.length - 1]) - start + 1).fill(null);
    serie.t.forEach((t, i) => { v[periodeNummer(t) - start] = serie.v[i]; });
    return { s: serie.t[0], v };
  }
  return { t: serie.t.slice(), v: serie.v.slice() };
}

function entpackeSerie(p) {
  if (p.t) return { t: p.t, v: p.v };
  const art = periodeArt(p.s), start = periodeNummer(p.s);
  const t = [], v = [];
  p.v.forEach((w, i) => { if (w !== null) { t.push(periodeAusNummer(start + i, art)); v.push(w); } });
  return { t, v };
}

// ---------------------------------------------------------------------
// Zwischenspeicher (eigener Schlüssel, nicht Teil der Sicherung)
// ---------------------------------------------------------------------
const leererVwlSpeicher = () => ({ aktiv: true, letzterVersuch: null, letzterErfolg: null, fehler: {}, daten: {} });

// Prüft alles beim Laden – kaputte oder unplausible Werte werden verworfen
function bereinigeVwlSpeicher(roh) {
  const d = leererVwlSpeicher();
  if (!roh || typeof roh !== 'object') return d;
  d.aktiv = roh.aktiv !== false;
  for (const f of ['letzterVersuch', 'letzterErfolg']) if (typeof roh[f] === 'string') d[f] = roh[f].slice(0, 30);
  for (const q of VWL_QUELLEN) {
    if (roh.fehler && typeof roh.fehler[q.id] === 'string') d.fehler[q.id] = roh.fehler[q.id].slice(0, 80);
    const ds = roh.daten && roh.daten[q.id];
    if (!ds || typeof ds !== 'object' || !ds.serien || typeof ds.serien !== 'object') continue;
    const serien = {};
    for (const [name, p] of Object.entries(ds.serien).slice(0, 300)) {
      if (typeof name !== 'string' || name.length > 40 || !p || !Array.isArray(p.v) || p.v.length > 3000 || !p.v.length) continue;
      const wertOk = (w) => w === null || (typeof w === 'number' && Number.isFinite(w) && w >= q.bereich[0] && w <= q.bereich[1]);
      if (!p.v.every(wertOk)) continue;
      if (p.t) {
        if (!Array.isArray(p.t) || p.t.length !== p.v.length || !p.t.every((t) => periodeArt(t)) || p.v.includes(null)) continue;
        serien[name] = { t: p.t.slice(), v: p.v.slice() };
      } else if (istMonat(p.s) || istQuartal(p.s)) {
        serien[name] = { s: p.s, v: p.v.slice() };
      }
    }
    if (!Object.keys(serien).length) continue;
    d.daten[q.id] = {
      abgerufen: typeof ds.abgerufen === 'string' ? ds.abgerufen.slice(0, 30) : null,
      aktualisiert: typeof ds.aktualisiert === 'string' ? ds.aktualisiert.slice(0, 30) : null,
      serien,
    };
  }
  return d;
}

function ladeVwlSpeicher() {
  try { return bereinigeVwlSpeicher(JSON.parse(localStorage.getItem(VWL_SPEICHER))); } catch { return leererVwlSpeicher(); }
}

function speichereVwl() {
  try { localStorage.setItem(VWL_SPEICHER, JSON.stringify(vwl)); } catch { /* Speicher voll oder privater Modus: im Arbeitsspeicher weiterrechnen */ }
}

let vwl = ladeVwlSpeicher();
const vwlEntpackt = new Map();   // "id|name" → entpackte Reihe (schneller Zugriff)

// Zugriff auf eine Reihe, z. B. vwlSerie('bip', 'DE', 'CLV_PCH_SM') → { t: [...], v: [...] } oder null
function vwlSerie(id, ...teile) {
  const name = teile.join('|');
  const merk = `${id}|${name}`;
  if (vwlEntpackt.has(merk)) return vwlEntpackt.get(merk);
  const p = vwl.daten[id] && vwl.daten[id].serien[name];
  const serie = p ? entpackeSerie(p) : null;
  vwlEntpackt.set(merk, serie && serie.t.length ? serie : null);
  return vwlEntpackt.get(merk);
}

const vwlHatDaten = () => Object.keys(vwl.daten).length > 0;

// Neueste Periode eines Datensatzes (für die Anzeige „Stand“)
function vwlStand(id) {
  const ds = vwl.daten[id];
  if (!ds) return null;
  let neueste = null;
  for (const name of Object.keys(ds.serien)) {
    if (name.endsWith('|tage')) continue;
    const s = vwlSerie(id, name);
    if (s && (!neueste || s.t[s.t.length - 1] > neueste)) neueste = s.t[s.t.length - 1];
  }
  return neueste;
}

// ---------------------------------------------------------------------
// Abrufen
// ---------------------------------------------------------------------
let vwlLaeuft = false;
let vwlFortschritt = { fertig: 0, gesamt: VWL_QUELLEN.length };
let vwlNeuZeichnenZeitgeber = null;
const vwlBeobachter = new Set();   // Anzeige-Funktionen, die nach neuen Daten neu zeichnen
const meldeVwl = () => {
  clearTimeout(vwlNeuZeichnenZeitgeber);
  vwlNeuZeichnenZeitgeber = setTimeout(() => vwlBeobachter.forEach((f) => { try { f(); } catch (e) { console.error(e); } }), 150);
};

// Ein Datensatz: alle Adressen abrufen; die EZB-Schnittstelle ist manchmal kurz überlastet
// (Fehler 503). Ihre Fehlerseite hat keine CORS-Freigabe, der Browser meldet dann nur
// „keine Verbindung“ – deshalb bei der EZB jeden Fehler einmal nach 4 Sekunden wiederholen.
async function holeVwlQuelle(quelle) {
  const texte = [];
  for (const adresse of quelle.adressen()) {
    let text = null;
    for (const warten of [0, 4000, 10000]) {   // bis zu zwei Wiederholungen
      if (warten) await pause(warten);
      try { text = await holeText(adresse); break; }
      catch (e) {
        if ((quelle.anbieter !== 'EZB' && !/50[234]|Zeit/.test(fehlerText(e))) || warten === 10000) throw e;
      }
    }
    texte.push(text);
  }
  return leseVwlAntworten(quelle, texte);
}

// manuell = true: auch abrufen, wenn ausgeschaltet oder erst kürzlich abgerufen.
// nurIds: nur diese Datensätze abrufen (zum Nachholen fehlgeschlagener Abrufe)
async function holeVwlDaten(manuell = false, nurIds = null) {
  if (vwlLaeuft || (!vwl.aktiv && !manuell)) return;
  vwlLaeuft = true;
  const quellen = nurIds ? VWL_QUELLEN.filter((q) => nurIds.includes(q.id)) : VWL_QUELLEN;
  vwlFortschritt = { fertig: 0, gesamt: quellen.length };
  const jetzt = new Date().toISOString();
  meldeVwl();
  for (const quelle of quellen) {
    try {
      const ergebnis = await holeVwlQuelle(quelle);
      const serien = {};
      for (const [name, s] of Object.entries(ergebnis.serien)) if (s && s.t.length) serien[name] = packeSerie(s);
      // Neue Werte prüfen (gleiche Regeln wie beim Laden), erst dann übernehmen
      const geprueft = bereinigeVwlSpeicher({ daten: { [quelle.id]: { abgerufen: jetzt, aktualisiert: ergebnis.aktualisiert, serien } } }).daten[quelle.id];
      if (!geprueft) throw new Error('unplausible Werte');
      vwl.daten[quelle.id] = geprueft;
      delete vwl.fehler[quelle.id];
      vwl.letzterErfolg = jetzt;
    } catch (e) {
      vwl.fehler[quelle.id] = fehlerText(e);
    }
    for (const k of [...vwlEntpackt.keys()]) if (k.startsWith(`${quelle.id}|`)) vwlEntpackt.delete(k);
    vwlFortschritt.fertig++;
    speichereVwl();
    meldeVwl();
    await pause(VWL_PAUSE_MS);
  }
  // Erst am Ende merken: Wird die Seite mitten im Abruf geschlossen, startet er beim nächsten Öffnen neu
  if (nurIds) vwlLetztesNachholen = Date.now();   // Nachholen verschiebt den stündlichen Abruf nicht
  else vwl.letzterVersuch = jetzt;
  speichereVwl();
  vwlLaeuft = false;
  meldeVwl();
}

function vwlFaellig() {
  if (!vwl.aktiv) return false;
  if (!vwl.letzterVersuch) return true;
  return Date.now() - Date.parse(vwl.letzterVersuch) >= VWL_ABSTAND_MS;
}
// Fehlgeschlagene oder fehlende Datensätze werden schon nach 10 Minuten gezielt nachgeholt
let vwlLetztesNachholen = 0;
function vwlNachholen() {
  const zuletzt = Math.max(vwlLetztesNachholen, vwl.letzterVersuch ? Date.parse(vwl.letzterVersuch) : 0);
  if (!vwl.aktiv || !vwl.letzterVersuch || Date.now() - zuletzt < 10 * 60 * 1000) return [];
  return VWL_QUELLEN.filter((q) => vwl.fehler[q.id] || !vwl.daten[q.id]).map((q) => q.id);
}
const pruefeVwlDaten = () => {
  if (vwlFaellig()) { holeVwlDaten(); return; }
  const fehlend = vwlNachholen();
  if (fehlend.length) holeVwlDaten(false, fehlend);
};

function setzeVwlAktiv(aktiv) {
  vwl.aktiv = aktiv;
  speichereVwl();
  if (aktiv) holeVwlDaten(true);
  meldeVwl();
}

// Start: wie bei den Inflationsdaten – jetzt (falls fällig), alle 10 Minuten prüfen,
// und sobald wieder Internet da ist bzw. das Fenster wieder sichtbar wird.
function starteVwlDaten() {
  pruefeVwlDaten();
  setInterval(pruefeVwlDaten, 10 * 60 * 1000);
  window.addEventListener('online', pruefeVwlDaten);
  document.addEventListener('visibilitychange', () => { if (!document.hidden) pruefeVwlDaten(); });
}
