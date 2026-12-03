// =====================================================================
// Investmentplan – Oberfläche (Befragung, Bericht, Annahmen)
//
// Rechnungen: planlogik.js. Hier steht nur die Anzeige.
// Gezeichnet wird nur, wenn der Bereich offen ist.
// =====================================================================

'use strict';

const planD = () => daten.plan;
const planA = () => daten.plan.antworten;
const PLAN_SCHRITT_NAMEN = ['Über dich', 'Finanzen', 'Ziele', 'Risiko', 'Vorlieben', 'Fertig'];
let planReal = true;           // Prognose in heutiger Kaufkraft anzeigen
let planZeichneZeitgeber = null;

function aktiverPlanReiter() {
  const [bereich, reiter] = location.hash.replace(/^#\/?/, '').split('/');
  if (bereich !== 'plan') return null;
  return REITER.plan.includes(reiter) ? reiter : 'befragung';
}

function setzePlanAntwort(aenderung, neuZeichnen = false) {
  aenderung(planA());
  speichere();
  if (neuZeichnen) aktualisierePlan();
  else planLiveHinweise();
}

const planEuro = (c) => (c === null || c === undefined ? '–' : centZuText(c).replace(/,00 €$/, ' €'));
// Große, geschätzte Beträge auf ganze Euro runden
const planEuroRund = (c) => planEuro(Math.round(c / 100) * 100);
const planGeldText = (c) => (c === null ? '' : centZuText(c).replace(/ €$/, ''));

// ---------------------------------------------------------------------
// Formular-Bausteine
// ---------------------------------------------------------------------
function planFeld(label, eingabe, hilfe = '') {
  return el('label', {}, [label, eingabe, hilfe ? el('span', { class: 'feld-hilfe', text: hilfe }) : null]);
}

function planAuswahl(werte, aktuell, beiAenderung) {
  const s = el('select', {}, Object.entries(werte).map(([k, n]) => el('option', { value: k, text: n })));
  s.value = aktuell;
  s.addEventListener('change', () => beiAenderung(s.value));
  return s;
}

function planZahlFeld(wert, min, max, beiAenderung, platzhalter = '') {
  const e = el('input', { type: 'number', min: String(min), max: String(max), step: '1', inputmode: 'numeric', placeholder: platzhalter });
  if (wert !== null && wert !== undefined) e.value = String(wert);
  e.addEventListener('change', () => {
    const x = e.value.trim() === '' ? null : Number(e.value);
    if (x === null || (Number.isInteger(x) && x >= min && x <= max)) { e.classList.remove('ungueltig'); beiAenderung(x); }
    else e.classList.add('ungueltig');
  });
  return e;
}

// Geldfeld: leer = null (dann gilt der Wert aus der App bzw. der Vorschlag)
function planGeldFeld(wert, platzhalter, beiAenderung) {
  const e = el('input', { type: 'text', inputmode: 'decimal', placeholder: platzhalter });
  e.value = planGeldText(wert);
  e.addEventListener('change', () => {
    const text = e.value.trim();
    const c = text === '' ? null : textZuCent(text);
    if (text !== '' && (c === null || c < 0)) { e.classList.add('ungueltig'); return; }
    e.classList.remove('ungueltig');
    beiAenderung(c);
  });
  return e;
}

function planHaken(text, wert, beiAenderung, hilfe = '') {
  const e = el('input', { type: 'checkbox' });
  e.checked = !!wert;
  e.addEventListener('change', () => beiAenderung(e.checked));
  return el('label', { class: 'haken' }, [e, el('span', {}, [text, hilfe ? el('span', { class: 'feld-hilfe', text: hilfe }) : null])]);
}

// ---------------------------------------------------------------------
// Reiter: Befragung
// ---------------------------------------------------------------------
function zeigePlanBefragung() {
  const schritt = planD().schritt;
  $('plan-schritte').replaceChildren(...PLAN_SCHRITT_NAMEN.map((name, i) => {
    const k = el('button', { type: 'button', 'aria-current': i === schritt ? 'step' : 'false', class: i < schritt ? 'erledigt' : '' }, [el('span', { class: 'plan-schritt-nr', text: i < schritt ? '✓' : String(i + 1) }), name]);
    k.addEventListener('click', () => { planD().schritt = i; speichere(); zeigePlanBefragung(); });
    return el('li', {}, k);
  }));
  const inhalt = [planSchrittUeberDich, planSchrittFinanzen, planSchrittZiele, planSchrittRisiko, planSchrittVorlieben, planSchrittFertig][schritt]();
  $('plan-schritt-inhalt').replaceChildren(el('h2', { text: `Schritt ${schritt + 1}: ${PLAN_SCHRITT_NAMEN[schritt]}` }), ...inhalt);
  $('plan-zurueck').disabled = schritt === 0;
  $('plan-weiter').hidden = schritt === PLAN_SCHRITTE - 1;
  planLiveHinweise();
}

function planSchrittUeberDich() {
  const a = planA();
  return [
    el('p', { class: 'hinweis', text: 'Diese Angaben bestimmen, wie viel Risiko du tragen kannst und welche Hinweise der Plan gibt.' }),
    el('div', { class: 'formular' }, [
      planFeld('Alter', planZahlFeld(a.alter, 10, 110, (x) => setzePlanAntwort((p) => { p.alter = x; }), 'z. B. 25')),
      planFeld('Lebenssituation', planAuswahl(PLAN_SITUATIONEN, a.situation, (x) => setzePlanAntwort((p) => { p.situation = x; if (x === 'selbststaendig' && p.notgroschenMonate < 6) p.notgroschenMonate = 6; }))),
      planFeld('Haushalt', planAuswahl(PLAN_HAUSHALTE, a.haushalt, (x) => setzePlanAntwort((p) => { p.haushalt = x; }))),
      planFeld('Wie sicher ist dein Einkommen?', planAuswahl(PLAN_SICHERHEIT, a.einkommenSicher, (x) => setzePlanAntwort((p) => { p.einkommenSicher = x; }))),
    ]),
    planHaken('Verheiratet bzw. zusammen veranlagt', a.zusammenVeranlagt, (x) => setzePlanAntwort((p) => { p.zusammenVeranlagt = x; }), 'Doppelter Sparerpauschbetrag (2.000 € statt 1.000 €)'),
  ];
}

function planSchrittFinanzen() {
  const a = planA();
  const app = planAppWerte();
  const kennt = app.hatPosten || app.hatBuchungen;
  const felder = PLAN_FINANZFELDER.map((f) => {
    const appWert = app[f];
    const platz = appWert !== null ? `aus der App: ${planEuro(appWert)}` : 'unbekannt';
    return planFeld(PLAN_FINANZ_NAMEN[f], planGeldFeld(a.finanzen[f], platz, (c) => setzePlanAntwort((p) => { p.finanzen[f] = c; })));
  });
  const uebernehmen = el('button', { type: 'button', text: 'Meine Angaben als Posten in den Finanzstatus übernehmen' });
  uebernehmen.addEventListener('click', planFinanzenUebernehmen);
  return [
    el('div', { class: `tipp ${kennt ? 'tipp-gut' : 'tipp-hinweis'}` }, [
      el('strong', { text: kennt ? 'Die App kennt deine Finanzen schon' : 'Noch keine Daten im Finanzstatus' }),
      el('p', { text: kennt
        ? `Aus dem Finanzstatus: ${app.hatPosten ? `${daten.posten.length} Posten` : 'keine Posten'}${app.hatBuchungen ? `, Einnahmen und Ausgaben aus ${app.monate} Monat${app.monate === 1 ? '' : 'en'}` : ''}. Leere Felder nehmen diese Werte (grau angezeigt). Trag nur etwas ein, wenn es abweicht.`
        : 'Trag hier grobe Werte ein – oder lass die Felder leer: Dann erstellt der Plan einen idealisierten Plan nur aus deinen Antworten und den aktuellen Wirtschaftsdaten. Ausführlicher geht es im Finanzstatus mit dem Schnellstart.' }),
    ]),
    el('div', { class: 'formular' }, felder),
    el('h3', { text: 'Was du anlegen möchtest' }),
    el('div', { class: 'formular' }, [
      planFeld('Einmalbetrag zum Anlegen', planGeldFeld(a.einmalbetrag, 'Vorschlag wird berechnet', (c) => setzePlanAntwort((p) => { p.einmalbetrag = c; })), 'Leer = Guthaben über dem Notgroschen'),
      planFeld('Monatliche Sparrate', planGeldFeld(a.sparrate, 'Vorschlag wird berechnet', (c) => setzePlanAntwort((p) => { p.sparrate = c; })), 'Leer = 80 % deines Überschusses'),
    ]),
    planHaken('Bestehendes Depot in den Plan einbeziehen', a.depotEinbeziehen, (x) => setzePlanAntwort((p) => { p.depotEinbeziehen = x; })),
    el('div', { id: 'plan-finanz-info', class: 'plan-live' }),
    el('div', { class: 'knopfzeile' }, [uebernehmen, el('a', { href: '#/finanzen/schnellstart', class: 'knopf-link', text: 'Zum Schnellstart im Finanzstatus' })]),
    el('p', { class: 'formular-info', id: 'plan-uebernahme-meldung', role: 'status' }),
  ];
}

function planSchrittZiele() {
  const a = planA();
  return [
    el('div', { class: 'formular' }, [
      planFeld('Wofür legst du an?', planAuswahl(PLAN_ZIELE, a.ziel, (x) => setzePlanAntwort((p) => { p.ziel = x; }))),
      planFeld('Anlagehorizont (Jahre)', planZahlFeld(a.horizont, 1, 50, (x) => setzePlanAntwort((p) => { p.horizont = x === null ? 15 : x; })), 'Wann brauchst du das Geld voraussichtlich?'),
      planFeld('Zielbetrag (optional)', planGeldFeld(a.zielbetrag || null, 'z. B. 100.000', (c) => setzePlanAntwort((p) => { p.zielbetrag = c || 0; })), 'In heutiger Kaufkraft'),
      planFeld('Notgroschen (Monatsausgaben)', planZahlFeld(a.notgroschenMonate, 0, 24, (x) => setzePlanAntwort((p) => { p.notgroschenMonate = x === null ? 3 : x; })), 'Üblich: 3–6, Selbstständige 6–12'),
    ]),
    el('div', { id: 'plan-ziel-info', class: 'plan-live' }),
  ];
}

function planSchrittRisiko() {
  const a = planA();
  return [
    el('p', { class: 'hinweis', text: 'Es gibt keine richtigen oder falschen Antworten. Ehrliche Antworten verhindern, dass du in einer Krise aus Angst zum ungünstigsten Zeitpunkt verkaufst.' }),
    ...PLAN_RISIKOFRAGEN.map((f) => el('fieldset', { class: 'feldgruppe' }, [
      el('legend', { text: f.frage }),
      el('div', { class: 'plan-antworten' }, f.antworten.map(([text], i) => {
        const r = el('input', { type: 'radio', name: `plan-${f.id}`, value: String(i) });
        r.checked = a.risiko[f.id] === i;
        r.addEventListener('change', () => setzePlanAntwort((p) => { p.risiko[f.id] = i; }));
        return el('label', { class: 'haken' }, [r, el('span', { text })]);
      })),
    ])),
    el('div', { id: 'plan-risiko-info', class: 'plan-live' }),
  ];
}

function planSchrittVorlieben() {
  const a = planA(), p = a.pref;
  const anzahl = daten.watchlists.reduce((s, l) => s + l.werte.length, 0);
  const setze = (k) => (x) => setzePlanAntwort((q) => { q.pref[k] = x; });
  return [
    el('div', { class: 'formular' }, [
      planFeld('Regionen bei Aktien', planAuswahl(PLAN_REGIONEN, p.region, setze('region'))),
      planFeld('Erträge', planAuswahl({ thes: 'Wieder anlegen (thesaurierend)', aus: 'Auszahlen (ausschüttend)' }, p.ausschuettung, setze('ausschuettung'))),
    ]),
    el('div', { class: 'plan-haken-liste' }, [
      planHaken('Nachhaltig anlegen (ESG-Varianten)', p.nachhaltig, setze('nachhaltig')),
      planHaken('Gold als Beimischung', p.gold, setze('gold')),
      planHaken('Immobilien-Aktien (REITs) als Beimischung', p.immobilien, setze('immobilien')),
      planHaken('Kryptowährungen als kleine Beimischung', p.krypto, setze('krypto'), 'Nur bei wachstums- oder chancenorientiertem Profil, höchstens 3–5 %'),
      planHaken(`Einzelwerte aus meinen Watchlists einbeziehen (${anzahl} Wert${anzahl === 1 ? '' : 'e'})`, p.einzelwerte, setze('einzelwerte'), 'Nur Werte ohne Gegenwind in der Markt-, Unternehmens- und Kursanalyse'),
      planHaken('Aufteilung an die aktuelle Wirtschaftslage anpassen', p.vwlTaktik, setze('vwlTaktik'), 'Höchstens ±3 Prozentpunkte je Baustein, aus den Daten im Bereich Volkswirtschaft'),
    ]),
  ];
}

function planSchrittFertig() {
  const plan = erstellePlan(planD());
  const q = plan.qualitaet;
  const knopf = el('button', { type: 'button', class: 'knopf-primaer', text: planD().erstellt ? 'Plan neu erstellen' : 'Plan erstellen' });
  knopf.addEventListener('click', () => planErstellen(plan));
  return [
    el('p', { text: `Vorläufiges Ergebnis: Profil „${plan.risiko.profil.name}“, ${Math.round(plan.aktienAnteil * 100)} % Aktien und aktienähnliche Anlagen, erwartete Rendite nach Kosten etwa ${vwlProzent(plan.kennzahlen.netto)} pro Jahr.` }),
    q.ideal ? el('div', { class: 'tipp tipp-hinweis' }, [el('strong', { text: 'Idealisierter Plan' }), el('p', { text: 'Es liegen keine eigenen Finanzdaten vor. Der Plan beruht auf deinen Antworten, typischen Annahmen und den aktuellen Wirtschaftsdaten aus dem Internet (Eurostat, EZB).' })]) : null,
    el('h3', { text: 'Diese Daten fließen ein' }),
    el('ul', { class: 'aufzaehlung' }, q.quellen.map((t) => el('li', { text: t }))),
    q.fehlt.length ? el('h3', { text: 'Noch offen (der Plan geht trotzdem)' }) : null,
    q.fehlt.length ? el('ul', { class: 'aufzaehlung' }, q.fehlt.map((t) => el('li', { text: t }))) : null,
    el('div', { class: 'knopfzeile' }, [knopf]),
  ];
}

function planErstellen(plan) {
  const d = planD();
  d.erstellt = new Date().toISOString();
  d.gespeichert = { datum: d.erstellt, gewichte: { ...plan.gewichte }, profil: plan.stufe };
  speichere();
  location.hash = '#/plan/bericht';
}

// Kleine Live-Auswertungen unter den Schritten
function planLiveHinweise() {
  const ziel = $('plan-finanz-info') || $('plan-ziel-info') || $('plan-risiko-info');
  if (!ziel) return;
  const plan = erstellePlan(planD());
  const g = plan.ausgang;
  if (ziel.id === 'plan-finanz-info') {
    ziel.replaceChildren(el('ul', { class: 'aufzaehlung' }, [
      el('li', { text: `Monatlicher Überschuss: ${g.verfuegbar === null ? 'unbekannt' : planEuro(g.verfuegbar)}` }),
      el('li', { text: `Notgroschen-Ziel: ${g.notgroschenZiel === null ? 'unbekannt (Ausgaben fehlen)' : `${planEuro(g.notgroschenZiel)} – ${g.luecke ? `es fehlen ${planEuro(g.luecke)}` : 'gedeckt'}`}` }),
      el('li', { text: `Einmalbetrag: ${planEuro(g.einmal)}${planA().einmalbetrag === null ? ' (Vorschlag)' : ''} · Sparrate: ${planEuro(g.rate)}${planA().sparrate === null ? ' (Vorschlag)' : ''}` }),
    ]));
  } else if (ziel.id === 'plan-ziel-info') {
    const a = planA();
    ziel.replaceChildren(el('p', { class: 'hinweis', text: a.zielbetrag
      ? `Mit ${planEuro(g.rate)} im Monat erreichen etwa ${Math.round((plan.prognose.zielWahrscheinlich || 0) * 100)} % der simulierten Verläufe dein Ziel von ${planEuro(a.zielbetrag)} in ${a.horizont} Jahren.${plan.noetig ? ` Für eine Chance von etwa 50 % wären rund ${planEuro(plan.noetig)} im Monat nötig.` : ''}`
      : `Nach ${a.horizont} Jahren läge das Depot im mittleren Verlauf bei etwa ${planEuro(Math.round(plan.prognose.ende.p50 / plan.prognose.ende.niveau))} in heutiger Kaufkraft.` }));
  } else {
    const r = plan.risiko;
    ziel.replaceChildren(el('div', { class: 'tipp tipp-hinweis' }, [el('strong', { text: `Vorläufiges Risikoprofil: ${r.profil.name}` }), el('p', { text: r.profil.text })]));
  }
}

// Eigene Angaben als Posten in den Finanzstatus übernehmen
function planFinanzenUebernehmen() {
  const a = planA(), heute = heuteAlsText();
  const ziele = {
    liquide: ['vermoegen', 'Tagesgeld & Sparkonto', 'Konten (aus Investmentplan)'], depot: ['vermoegen', 'Wertpapiere & Depot', 'Depot (aus Investmentplan)'],
    altersvorsorge: ['vermoegen', 'Altersvorsorge', 'Altersvorsorge (aus Investmentplan)'], schuldenTeuer: ['schuld', 'Dispo & Kreditkarte', 'Dispo / Kreditkarte (aus Investmentplan)'],
    schuldenSonst: ['schuld', 'Sonstige Schulden', 'Sonstige Schulden (aus Investmentplan)'],
  };
  const angelegt = [], uebersprungen = [];
  for (const [f, [art, gruppe, name]] of Object.entries(ziele)) {
    if (a.finanzen[f] === null || a.finanzen[f] === 0) continue;
    const gruppen = f === 'liquide' ? [...LIQUIDE_GRUPPEN] : [gruppe];
    if (daten.posten.some((p) => p.art === art && gruppen.includes(p.gruppe))) { uebersprungen.push(PLAN_FINANZ_NAMEN[f]); continue; }
    daten.posten.push({ id: neueId(), art, name, gruppe, anfangCent: a.finanzen[f], anfangDatum: heute });
    a.finanzen[f] = null;   // ab jetzt kommt der Wert aus dem Finanzstatus
    angelegt.push(name);
  }
  speichere();
  aktualisiere();
  const m = $('plan-uebernahme-meldung');
  if (m) m.textContent = angelegt.length || uebersprungen.length
    ? `${angelegt.length ? `Angelegt: ${angelegt.join(', ')}.` : ''}${uebersprungen.length ? ` Nicht übernommen, weil es dafür schon Posten gibt: ${uebersprungen.join(', ')}.` : ''} Einnahmen und Ausgaben trägst du am besten über den Schnellstart ein.`
    : 'Es gibt keine eigenen Angaben zu Konten, Depot, Altersvorsorge oder Schulden, die übernommen werden könnten.';
}

// ---------------------------------------------------------------------
// Reiter: Plan & Bericht
// ---------------------------------------------------------------------
function planKarte(titel, kinder, einleitung = '') {
  return el('section', { class: 'karte plan-abschnitt' }, [el('h2', { text: titel }), einleitung ? el('p', { class: 'hinweis', text: einleitung }) : null, ...[].concat(kinder)]);
}
function planTabelle(kopf, zeilen, zahlenSpalten = []) {
  return el('div', { class: 'tabelle-huelle' }, el('table', { class: 'tabelle' }, [
    el('thead', {}, el('tr', {}, kopf.map((t, i) => el('th', { class: zahlenSpalten.includes(i) ? 'zahl' : '', text: t })))),
    el('tbody', {}, zeilen.map((z) => el('tr', {}, z.map((inhalt, i) => {
      const klasse = zahlenSpalten.includes(i) ? 'zahl' : i === 0 ? 'umbruch' : '';
      return typeof inhalt === 'string' ? el('td', { class: klasse, text: inhalt }) : el('td', { class: klasse }, inhalt);
    })))),
  ]));
}
const planStufeRichtung = (stufe) => (stufe === 'gut' ? 'positiv' : stufe === 'warnung' ? 'negativ' : 'neutral');

function zeigePlanBericht() {
  const ziel = $('plan-bericht');
  const d = planD();
  const p = erstellePlan(d);
  const nachher = [];   // Diagramme erst zeichnen, wenn die Behälter im Dokument sind
  const teile = [];

  // Kopf
  const drucken = el('button', { type: 'button', text: 'Drucken / als PDF speichern' });
  drucken.addEventListener('click', () => window.print());
  const aendern = el('a', { href: '#/plan/befragung', class: 'knopf-link', text: 'Antworten ändern' });
  teile.push(el('section', { class: 'karte plan-kopf' }, [
    el('div', { class: 'karten-kopf' }, [
      el('div', {}, [el('h2', { text: 'Dein Investmentplan' }),
        el('p', { class: 'leise', text: d.erstellt ? `Erstellt am ${new Date(d.erstellt).toLocaleDateString('de-DE')} · aktualisiert sich mit neuen Daten · Stand heute ${datumDeutsch(heuteAlsText())}` : 'Vorschau – noch nicht über die Befragung erstellt. Gerechnet wird mit Standardantworten.' })]),
      el('div', { class: 'knopfzeile nicht-drucken' }, [aendern, drucken]),
    ]),
    p.qualitaet.ideal ? el('div', { class: 'tipp tipp-hinweis' }, [el('strong', { text: 'Idealisierter Plan' }), el('p', { text: 'Ohne eigene Finanzdaten: Der Plan beruht auf deinen Antworten, typischen Annahmen und aktuellen Wirtschaftsdaten von Eurostat und EZB. Mit Zahlen aus dem Finanzstatus wird er persönlicher.' })]) : null,
    planAenderungSeitErstellung(p),
  ]));

  // 1. Zusammenfassung
  const e = p.prognose.ende;
  const kachel = (t, w, x, k = '') => el('div', { class: 'kachel' }, [el('span', { class: 'kachel-titel', text: t }), el('span', { class: `kachel-wert ${k}`, text: w }), el('span', { class: 'kachel-erklaerung', text: x })]);
  teile.push(planKarte('Zusammenfassung', [
    el('div', { class: 'kacheln' }, [
      kachel('Risikoprofil', p.risiko.profil.name, `Stufe ${p.stufe} von 5`),
      kachel('Aktienquote', `${Math.round(p.aktienAnteil * 100)} %`, 'inkl. Einzelwerte und Immobilien-Aktien'),
      kachel('Erwartete Rendite', `${vwlProzent(p.kennzahlen.netto)} p. a.`, `nach Kosten · real ${vwlMitVorzeichen(p.kennzahlen.real)}`),
      kachel('Schwankung', `± ${vwlZahl(p.kennzahlen.vola)} %`, `schlechtes Jahr (1 von 20): ${vwlMitVorzeichen(p.kennzahlen.schlechtesJahr, 0)}`),
      kachel('Anlage', `${planEuro(p.ausgang.startwert)} + ${planEuro(p.ausgang.rate)}/Monat`, p.ab ? `Rate ab Monat ${p.ab + 1} (vorher Schulden/Notgroschen)` : 'Einmalbetrag und Sparrate'),
      kachel(`In ${p.jahre} Jahren (Mitte)`, planEuroRund(e.p50 / e.niveau), `in heutiger Kaufkraft · nominal ${planEuroRund(e.p50)}`),
    ]),
    el('p', { class: 'plan-fliesstext', text: planZusammenfassungText(p) }),
  ]));

  // 2. Ausgangslage
  const g = p.ausgang;
  const finanzZeilen = PLAN_FINANZFELDER.map((f) => [PLAN_FINANZ_NAMEN[f], planEuro(g.werte[f]), el('span', { class: 'leise', text: g.herkunft[f] })]);
  finanzZeilen.push(['Monatlicher Überschuss', planEuro(g.verfuegbar), el('span', { class: 'leise', text: 'Einkommen − Ausgaben' })]);
  finanzZeilen.push([`Notgroschen-Ziel (${p.a.notgroschenMonate} Monatsausgaben)`, planEuro(g.notgroschenZiel), el('span', { class: 'leise', text: g.notgroschenZiel === null ? '' : g.luecke ? `es fehlen ${planEuro(g.luecke)}` : 'gedeckt' })]);
  const ausgabenBox = el('div', { class: 'plan-diagramm' });
  const kat = planAusgabenKategorien();
  teile.push(planKarte('1. Ausgangslage (Finanzstatus)', [
    planTabelle(['Posten', 'Betrag', 'Herkunft'], finanzZeilen, [1]),
    kat.length ? el('h3', { text: 'Wohin dein Geld fließt (Schnitt pro Monat, letzte 12 Monate)' }) : null,
    kat.length ? ausgabenBox : null,
    el('p', { class: 'kleingedrucktes' }, [el('a', { href: '#/finanzen/ueberblick', text: 'Finanzstatus öffnen' })]),
  ], 'Die Grundlage des Plans: was du hast, was du schuldest und was jeden Monat übrig bleibt.'));
  if (kat.length) nachher.push(() => zeichneBalkenWaagerecht(ausgabenBox, { zeilen: kat, format: (v) => planEuro(v), nurPositiv: true, titel: 'Ausgaben nach Kategorie' }));

  // 3. Risikoprofil
  const skala = el('div', { class: 'plan-skala', role: 'img', 'aria-label': `Risikoprofil Stufe ${p.stufe} von 5` }, PLAN_PROFILE.slice(1).map((pr) => el('span', { class: pr.stufe === p.stufe ? 'aktiv' : pr.stufe < p.stufe ? 'davor' : '', text: pr.name })));
  teile.push(planKarte('2. Dein Risikoprofil', [skala, el('p', { text: p.risiko.profil.text }), el('h3', { text: 'So wurde es ermittelt' }), el('ul', { class: 'aufzaehlung' }, p.risiko.gruende.map((t) => el('li', { text: t })))]));

  // 4. Aufteilung
  const aufteilungBox = el('div', { class: 'plan-diagramm' });
  const zeilen = p.bausteine.map((b) => [b.name, `${b.anteil} %`, b.strategisch === b.anteil ? `${b.strategisch} %` : `${b.strategisch} % → ${b.anteil} %`, planEuro(b.einmal), planEuro(b.rate), vwlProzent(b.annahme.rendite), vwlProzent(b.annahme.vola)]);
  teile.push(planKarte('3. Die Aufteilung', [
    aufteilungBox,
    planTabelle(['Baustein', 'Anteil', 'Strategie → mit Wirtschaftslage', 'Einmalbetrag', 'Monatlich', 'Erw. Rendite', 'Schwankung'], zeilen, [1, 3, 4, 5, 6]),
    ...p.strategie.notizen.map((t) => el('p', { class: 'hinweis', text: t })),
    el('p', { class: 'kleingedrucktes', text: `Strategische Aufteilung „${p.risiko.profil.name}“: ${vwlProzent(p.kennzahlenStrategie.netto)} erwartete Rendite, ± ${vwlZahl(p.kennzahlenStrategie.vola)} % Schwankung. Mit Anpassung an die Wirtschaftslage: ${vwlProzent(p.kennzahlen.netto)} bzw. ± ${vwlZahl(p.kennzahlen.vola)} %. Laufende Kosten etwa ${vwlZahl(p.kennzahlen.kosten, 2)} % p. a.` }),
  ], 'Wie sich dein Geld auf die Bausteine verteilt – mit Euro-Beträgen für den Einmalbetrag und die monatliche Sparrate.'));
  nachher.push(() => zeichneBalkenWaagerecht(aufteilungBox, { zeilen: p.bausteine.map((b) => ({ name: b.name, wert: b.anteil })), format: (v) => `${v} %`, nurPositiv: true, titel: 'Aufteilung in Prozent' }));

  // 5. Bausteine im Detail
  teile.push(planKarte('4. Warum diese Bausteine?', p.bausteine.map((b) => planBausteinKarte(b, p)), 'Zu jedem Baustein: welche Rolle er spielt, warum er gewählt wurde, wie man ihn umsetzt und was schiefgehen kann.'));

  // 6. Wirtschaftliches Umfeld
  teile.push(...planUmfeld(p, nachher));

  // 7. Watchlist-Analyse
  teile.push(planWatchlistAbschnitt(p));

  // 8. Prognose
  teile.push(planPrognoseAbschnitt(p, nachher));

  // 9. Fahrplan
  teile.push(planKarte('8. Dein Fahrplan', el('ol', { class: 'plan-fahrplan' }, p.fahrplan.map((s) => el('li', { class: s.wichtig ? 'wichtig' : '' }, [el('strong', { text: s.titel }), el('p', { text: s.text })]))), 'Schritt für Schritt umsetzen – in dieser Reihenfolge.'));

  // 10. Sonderinfos
  teile.push(planKarte('9. Hinweise und Sonderinfos', p.hinweise.map((h) => el('div', { class: `tipp tipp-${h.stufe}` }, [el('strong', { text: h.titel }), el('p', { text: h.text })]))));

  // 11. Übernahme in die App
  teile.push(planUebernahmeAbschnitt(p));

  // 12. Datenbasis und Grenzen
  teile.push(planKarte('Datenbasis und Grenzen', [
    el('ul', { class: 'aufzaehlung' }, p.qualitaet.quellen.map((t) => el('li', { text: t }))),
    p.qualitaet.fehlt.length ? el('ul', { class: 'aufzaehlung' }, p.qualitaet.fehlt.map((t) => el('li', { text: `Offen: ${t}` }))) : null,
    el('p', { class: 'kleingedrucktes', text: 'Dieser Plan entsteht aus festen, offen gelegten Regeln (keine künstliche Intelligenz) und nur auf diesem Rechner – deine Daten werden nirgendwohin gesendet. Er ist keine Anlageberatung und keine Empfehlung bestimmter Produkte. Renditen und Schwankungen sind Schätzungen; die Zukunft kann deutlich anders verlaufen. Steuern sind vereinfacht (ohne Kirchensteuer und Vorabpauschale).' }),
  ]));

  ziel.replaceChildren(...teile);
  for (const f of nachher) f();
}

function planZusammenfassungText(p) {
  const s = [];
  const g = p.ausgang;
  s.push(`Du bist als „${p.risiko.profil.name}“ eingestuft und planst mit einem Horizont von ${p.jahre} Jahren (Ziel: ${PLAN_ZIELE[p.a.ziel]}).`);
  const gross = [...p.bausteine].sort((x, y) => y.anteil - x.anteil);
  s.push(`Der Plan setzt zu ${gross[0].anteil} % auf ${gross[0].name}${gross[1] ? ` und zu ${gross[1].anteil} % auf ${gross[1].name}` : ''}${gross.length > 2 ? `, ergänzt um ${gross.slice(2).map((b) => `${b.name.split(' (')[0]} (${b.anteil} %)`).join(', ')}` : ''}.`);
  if (g.restSchuld || g.luecke) s.push(`Zuerst ${g.restSchuld ? 'werden teure Schulden getilgt' : ''}${g.restSchuld && g.luecke ? ' und ' : ''}${g.luecke ? 'wird der Notgroschen aufgefüllt' : ''} – danach fließt die Sparrate in die Anlage.`);
  const umgestellt = p.taktik.anpassungen.filter((x) => x.punkte);
  if (umgestellt.length) s.push(`Wegen der aktuellen Wirtschaftslage ist ${umgestellt.map((x) => `${PLAN_KLASSEN[x.klasse].name.split(' (')[0]} ${x.punkte > 0 ? 'leicht höher' : 'leicht niedriger'}`).join(', ')} gewichtet.`);
  else if (p.taktik.aktiv) s.push('Die Wirtschaftslage gibt derzeit keinen Anlass, von der Grundaufteilung abzuweichen.');
  if (p.einzel.ausgewaehlt.length) s.push(`${p.einzel.ausgewaehlt.length} Einzelwert${p.einzel.ausgewaehlt.length === 1 ? '' : 'e'} aus deinen Watchlists ${p.einzel.ausgewaehlt.length === 1 ? 'kommt' : 'kommen'} als Beimischung dazu.`);
  if (p.a.zielbetrag) s.push(`Dein Ziel von ${planEuro(p.a.zielbetrag)} erreichen etwa ${Math.round(p.prognose.zielWahrscheinlich * 100)} % der simulierten Verläufe.`);
  return s.join(' ');
}

function planAenderungSeitErstellung(p) {
  const alt = planD().gespeichert;
  if (!alt) return null;
  const diffs = PLAN_KLASSEN_REIHENFOLGE.filter((k) => (alt.gewichte[k] || 0) !== (p.gewichte[k] || 0));
  const profilGeaendert = alt.profil && alt.profil !== p.stufe;
  if (!diffs.length && !profilGeaendert) return null;
  return el('div', { class: 'tipp tipp-hinweis' }, [
    el('strong', { text: 'Seit der Erstellung hat sich die Empfehlung geändert' }),
    el('p', { text: `${profilGeaendert ? `Profil: ${PLAN_PROFILE[alt.profil].name} → ${p.risiko.profil.name}. ` : ''}${diffs.map((k) => `${PLAN_KLASSEN[k].name.split(' (')[0]}: ${alt.gewichte[k] || 0} % → ${p.gewichte[k] || 0} %`).join(' · ')}. Grund sind neue Daten (Wirtschaftslage, Finanzstatus, Watchlists) oder geänderte Antworten. Kleine Abweichungen musst du nicht sofort umsetzen – beim nächsten Rebalancing reicht es.` }),
  ]);
}

function planAusgabenKategorien() {
  const heute = heuteAlsText().slice(0, 7);
  const monate = [heute, ...vorherigeMonate(heute, 11)].filter((m) => daten.buchungen.some((b) => istFluss(b) && b.datum.startsWith(m)));
  if (!monate.length) return [];
  const summen = kategorieSummen(daten.buchungen.filter((b) => monate.includes(b.datum.slice(0, 7))), 'ausgabe');
  return [...summen.entries()].map(([name, c]) => ({ name, wert: Math.round(c / monate.length) })).sort((a, b) => b.wert - a.wert).slice(0, 8);
}

function planBausteinKarte(b, p) {
  const teile = [
    el('div', { class: 'karten-kopf' }, [el('h3', { text: `${b.name} – ${b.anteil} %` }), el('span', { class: 'abzeichen', text: b.rolle })]),
    el('p', {}, [el('strong', { text: 'Warum: ' }), b.warum]),
  ];
  const anteilText = b.id === 'einzelwerte' ? `${b.anteil} % als Satellit (Profil „${p.risiko.profil.name}“ erlaubt bis ${PLAN_SATELLIT[p.stufe]} %, je Wert höchstens 5 %).`
    : b.id === 'krypto' ? `${b.anteil} % auf deinen Wunsch – mehr ist bei diesem Risiko nicht sinnvoll.`
      : `Im Profil „${p.risiko.profil.name}“ sind ${b.strategisch} % vorgesehen.${b.taktik ? ` Wirtschaftslage: ${b.taktik.text}` : ''}`;
  teile.push(el('p', {}, [el('strong', { text: 'Warum dieser Anteil: ' }), anteilText]));
  if (b.taktik && b.taktik.bewertung && b.taktik.bewertung.faktoren.length) {
    const wichtig = b.taktik.bewertung.faktoren.filter((f) => f.richtung !== 'neutral').slice(0, 4);
    if (wichtig.length) teile.push(el('ul', { class: 'aufzaehlung' }, wichtig.map((f) => el('li', {}, [richtungMarke(f.richtung), ` ${f.name} (${f.wert}): ${f.text}`]))));
  }
  let umsetzung = b.umsetzung;
  if (b.id === 'aktien') umsetzung += p.a.pref.region === 'europa' ? ' Für einen stärkeren Europa-Anteil: etwa 70 % Welt-ETF und 30 % Europa-ETF.' : ' Nach Marktgewicht liegen gut 60 % in Nordamerika, rund 15 % in Europa und gut 10 % in Schwellenländern.';
  if ((b.id === 'aktien' || b.id === 'anleihen') && p.a.pref.nachhaltig) umsetzung += ' Auf Wunsch als ESG- bzw. SRI-Variante.';
  teile.push(el('p', {}, [el('strong', { text: 'Umsetzung: ' }), umsetzung]));
  teile.push(el('p', {}, [el('strong', { text: 'Risiko: ' }), b.risiko]));
  if (b.id === 'einzelwerte') {
    teile.push(el('ul', { class: 'plan-werte' }, p.einzel.ausgewaehlt.map((k) => {
      const kd = k.analyse.kd;
      return el('li', {}, [
        el('span', {}, [el('strong', { text: k.wert.name }), el('span', { class: 'leise', text: ` ${WERT_ART_NAMEN[k.wert.art]} · ${k.analyse.gesamt.text}` })]),
        kd ? zeichneSparkline(kd.serie.c.slice(-250)) : null,
        el('span', { class: 'zahl', text: planEuro(Math.round(b.einmal / p.einzel.ausgewaehlt.length)) }),
      ]);
    })));
  }
  teile.push(el('p', { class: 'kleingedrucktes', text: `Annahme: ${vwlProzent(b.annahme.rendite)} Rendite, ± ${vwlZahl(b.annahme.vola)} % Schwankung pro Jahr – ${b.annahme.eigen ? 'eigener Wert (Reiter „Annahmen“)' : b.annahme.herkunft}.` }));
  return el('article', { class: 'plan-baustein' }, teile);
}

function planUmfeld(p, nachher) {
  const lEA = vwlLage('EA'), lDE = p.annahmen.lageDE;
  if (!vwlHatDaten()) return [planKarte('5. Wirtschaftliches Umfeld', el('p', { class: 'leer', text: 'Die Wirtschaftsdaten werden noch geladen (Bereich Volkswirtschaft → Daten). Der Bericht ergänzt sich automatisch, sobald sie da sind.' }))];
  const saetze = vwlZusammenfassung(lDE);
  const zinsBox = el('div', { id: 'plan-d-zinsen', class: 'plan-diagramm' });
  const bipBox = el('div', { id: 'plan-d-bip', class: 'plan-diagramm' });
  const ziele = ['aktien', 'anleihen', 'tagesgeld', 'immobilien', 'gold'];
  const ampel = ziele.map((id) => {
    const land = PLAN_KLASSEN[id].land;
    const b = bewerteAnlageziel(id, land === 'EA' ? lEA : lDE);
    return [b.ziel.name, landName(land), String(b.positiv), String(b.negativ), [richtungMarke(planStufeRichtung(b.stufe)), el('span', { class: 'leise', text: ` ${b.urteil}` })]];
  });
  for (const land of ['DE', 'EA']) {
    const b = bewerteAnlageziel('land', land === 'EA' ? lEA : lDE);
    ampel.push([`Länderanalyse ${landName(land)}`, landName(land), String(b.positiv), String(b.negativ), [richtungMarke(planStufeRichtung(b.stufe)), el('span', { class: 'leise', text: ` ${b.urteil}` })]]);
  }
  nachher.push(() => vwlLinien('plan-d-zinsen', [
    { name: 'EZB-Einlagesatz', serie: vwlSerie('leitzins', 'DFR'), farbe: 'var(--serie-1)' },
    { name: 'Bundesanleihen 10 J.', serie: vwlSerie('renditen', 'DE'), farbe: 'var(--serie-2)' },
    { name: 'Inflation Deutschland', serie: vwlSerie('preise', 'DE', 'TOTAL'), farbe: 'var(--serie-3)' },
  ], { zeitraumWahl: '5J', titel: 'Zinsen und Inflation' }));
  nachher.push(() => vwlLinien('plan-d-bip', [
    { name: 'Deutschland', serie: vwlSerie('bip', 'DE', 'CLV_PCH_SM'), farbe: 'var(--serie-1)' },
    { name: 'Euroraum', serie: vwlSerie('bip', 'EA', 'CLV_PCH_SM'), farbe: 'var(--serie-2)' },
  ], { zeitraumWahl: '5J', titel: 'Wirtschaftswachstum (BIP real ggü. Vorjahr)' }));
  return [planKarte('5. Wirtschaftliches Umfeld', [
    lDE.phase ? el('div', { class: 'tipp tipp-hinweis' }, [el('strong', { text: `Konjunkturphase Deutschland: ${lDE.phase.name}` }), el('p', { text: lDE.phase.text })]) : null,
    el('p', { class: 'plan-fliesstext', text: saetze.join(' ') }),
    el('h3', { text: 'Zinsen und Inflation' }), el('p', { class: 'hinweis', text: 'Bestimmen die erwarteten Renditen von Tagesgeld und Anleihen und den Realzins (Zins minus Inflation).' }), zinsBox,
    el('h3', { text: 'Wachstum' }), bipBox,
    el('h3', { text: 'Marktampel: so steht der Wind für die Bausteine' }),
    planTabelle(['Markt', 'Daten', 'Rückenwind', 'Gegenwind', 'Gesamtbild'], ampel, [2, 3]),
    el('p', { class: 'kleingedrucktes' }, [el('a', { href: '#/vwl/analyse', text: 'Ausführliche Markt- und Unternehmensanalyse im Bereich Volkswirtschaft' })]),
  ], 'Aktuelle Daten von Eurostat und EZB – automatisch aktualisiert. Sie fließen in die Annahmen und die taktische Anpassung ein.')];
}

function planWatchlistAbschnitt(p) {
  const im = new Set(p.einzel.ausgewaehlt.map((k) => k.wert.id));
  const alle = [...p.einzel.ausgewaehlt.map((k) => ({ ...k, grund: 'Im Plan als Satellit' })), ...p.einzel.kryptoWerte.map((k) => ({ ...k, grund: p.gewichte.krypto ? 'Passt zum Krypto-Baustein' : 'Krypto ist bei deinem Profil nicht vorgesehen' })), ...p.einzel.abgelehnt];
  if (!alle.length) return planKarte('6. Deine Watchlists', [el('p', { class: 'leer', text: 'Keine Werte in deinen Watchlists. Im Bereich Investieren kannst du Aktien, ETFs und mehr beobachten – sie werden dann hier mit analysiert.' }), el('p', {}, [el('a', { href: '#/investieren/watchlists', text: 'Zu den Watchlists' })])]);
  const saeule = (a, name) => { const s = a.saeulen.find(([n]) => n.startsWith(name)); return s && s[1].faktoren.length ? [richtungMarke(planStufeRichtung(s[1].stufe))] : '–'; };
  return planKarte('6. Deine Watchlists', [
    planTabelle(['Wert', 'Markt/Branche', 'Unternehmen', 'Kurs', 'Gesamt', 'Im Plan'], alle.map((k) => [
      `${k.wert.name} (${WERT_ART_NAMEN[k.wert.art]})`, saeule(k.analyse, 'Markt'), saeule(k.analyse, 'Unternehmen'), saeule(k.analyse, 'Kurs'),
      k.analyse.gesamt.text, el('span', { class: im.has(k.wert.id) ? '' : 'leise', text: `${im.has(k.wert.id) ? '✓ ' : ''}${k.grund}` }),
    ])),
    p.einzel.grund ? el('p', { class: 'hinweis', text: p.einzel.grund }) : null,
  ], 'Jeder Wert aus deinen Watchlists, geprüft in drei Säulen: Markt und Branche (Volkswirtschaft), Unternehmen (Fundamentaldaten) und Kurs (technische Analyse).');
}

function planPrognoseAbschnitt(p, nachher) {
  const box = el('div', { class: 'plan-diagramm' });
  const pr = p.prognose, e = pr.ende;
  const umschalter = el('div', { class: 'segment nicht-drucken', role: 'group', 'aria-label': 'Darstellung' }, [['real', 'Heutige Kaufkraft'], ['nominal', 'Nominal']].map(([k, t]) => {
    const knopf = el('button', { type: 'button', 'aria-pressed': String(planReal === (k === 'real')), text: t });
    knopf.addEventListener('click', () => { planReal = k === 'real'; zeigePlanBericht(); });
    return knopf;
  }));
  const r = (c, j) => (planReal ? Math.round(c / j.niveau) : c);
  nachher.push(() => zeichneDiagramm(box, {
    art: 'linie', format: EURO_FORMAT, titel: 'Prognose des Depots',
    beschriftungen: pr.jahre.map((j) => (j.jahr === 0 ? 'heute' : `${j.jahr} J.`)),
    serien: [
      { name: 'Günstig (9 von 10 darunter)', werte: pr.jahre.map((j) => r(j.p90, j)), farbe: 'var(--serie-neutral)', gestrichelt: true },
      { name: 'Mitte (Median)', werte: pr.jahre.map((j) => r(j.p50, j)), farbe: 'var(--serie-1)' },
      { name: 'Ungünstig (1 von 10 darunter)', werte: pr.jahre.map((j) => r(j.p10, j)), farbe: 'var(--serie-neutral)', gestrichelt: true },
      { name: 'Eingezahlt', werte: pr.jahre.map((j) => r(j.eingezahlt, j)), farbe: 'var(--serie-2)' },
    ],
  }));
  const kachel = (t, w, x) => el('div', { class: 'kachel' }, [el('span', { class: 'kachel-titel', text: t }), el('span', { class: 'kachel-wert', text: w }), el('span', { class: 'kachel-erklaerung', text: x })]);
  const realText = (c) => planEuroRund(Math.round(c / e.niveau));
  return planKarte('7. Prognose: so könnte sich dein Depot entwickeln', [
    umschalter, box,
    el('div', { class: 'kacheln' }, [
      kachel('Eingezahlt', planEuroRund(e.eingezahlt), `über ${p.jahre} Jahre`),
      kachel('Mitte', planEuroRund(e.p50), `in heutiger Kaufkraft ${realText(e.p50)}`),
      kachel('Ungünstig / günstig', `${planEuroRund(e.p10)} / ${planEuroRund(e.p90)}`, '1 von 10 Verläufen liegt darunter bzw. darüber'),
      kachel('Weniger als eingezahlt', `${Math.round(pr.verlustWahrscheinlich * 100)} %`, 'der simulierten Verläufe am Ende'),
      kachel('Steuer am Ende (Mitte, geschätzt)', planEuroRund(p.steuer), `auf ${planEuroRund(Math.max(0, p.gewinnMitte))} Gewinn bei Verkauf · Teilfreistellung und Pauschbetrag berücksichtigt`),
      p.a.zielbetrag ? kachel('Ziel erreicht', `${Math.round(pr.zielWahrscheinlich * 100)} %`, `${planEuroRund(p.a.zielbetrag)} in heutiger Kaufkraft${p.noetig ? ` · für ca. 50 %: ${planEuroRund(p.noetig)}/Monat` : ''}`) : null,
    ]),
    el('p', { class: 'kleingedrucktes', text: `${pr.pfade} zufällige Verläufe mit ${vwlProzent(p.kennzahlen.netto)} erwarteter Rendite nach Kosten und ± ${vwlZahl(p.kennzahlen.vola)} % Schwankung pro Jahr; Inflation laut deiner Annahme (Schnitt ${vwlProzent(p.annahmen.inflation)}). Vor Steuern. ${p.ab ? `Die Sparrate fließt erst ab Monat ${p.ab + 1} ins Depot.` : ''}` }),
  ], 'Statt einer einzigen Zahl: eine Spanne aus vielen möglichen Zukünften (Monte-Carlo-Simulation).');
}

function planUebernahmeAbschnitt(p) {
  const meldung = el('p', { class: 'formular-info', role: 'status' });
  const knoepfe = [];
  const einkommen = p.ausgang.werte.einkommen;
  if (einkommen) {
    const quote = Math.round(((p.ausgang.rate) / einkommen) * 1000) / 10;
    const k = el('button', { type: 'button', text: `Ziel-Sparquote auf ${vwlZahl(quote)} % setzen (Sparen)` });
    k.addEventListener('click', () => { daten.sparen.zielQuote = quote; speichere(); aktualisiere(); meldung.textContent = `Die Ziel-Sparquote im Bereich Sparen ist jetzt ${vwlZahl(quote)} %.`; });
    knoepfe.push(k);
  }
  const k2 = el('button', { type: 'button', text: 'Als Sparplan im Spar-Rechner speichern' });
  k2.addEventListener('click', () => {
    const steuer = Math.round(PLAN_STEUER.abgeltung * (1 - (PLAN_STEUER.teilfreistellungAktien / 100) * p.aktienAnteil) * 10) / 10;
    const werte = { start: p.ausgang.startwert, rate: p.ausgang.rate, jahre: p.jahre, rendite: Math.round(p.kennzahlen.rendite * 10) / 10, kosten: Math.round(p.kennzahlen.kosten * 100) / 100, steuer, vergleich: Math.round(p.annahmen.klassen.tagesgeld.rendite * 10) / 10 };
    const name = 'Investmentplan';
    const vorhanden = daten.sparprojekte.find((x) => x.name === name && x.art === 'sparplan');
    if (vorhanden) vorhanden.werte = werte; else daten.sparprojekte.push({ id: neueId(), art: 'sparplan', name, werte, inflation: 'global' });
    speichere(); aktualisiere();
    meldung.textContent = 'Gespeichert unter Sparen → Rechner → „Investmentplan“ (vereinfachte Steuer mit Teilfreistellung, Vergleich mit Tagesgeld).';
  });
  knoepfe.push(k2);
  const k3 = el('a', { href: '#/plan/befragung', class: 'knopf-link', text: 'Finanzen in der Befragung ergänzen und in den Finanzstatus übernehmen' });
  knoepfe.push(k3);
  return planKarte('In die anderen Bereiche übernehmen', [el('div', { class: 'knopfzeile' }, knoepfe), meldung], 'Damit der Plan im Alltag mitläuft: Sparquote und Sparplan landen in den passenden Bereichen der App.');
}

// ---------------------------------------------------------------------
// Reiter: Annahmen
// ---------------------------------------------------------------------
function zeigePlanAnnahmen() {
  const an = planAnnahmen(planD().annahmen);
  const eingabe = (k, feld, wert, standard) => {
    const e = el('input', { type: 'text', inputmode: 'decimal', class: 'eingabe-kurz', 'aria-label': `${PLAN_KLASSEN[k].name}: ${feld === 'rendite' ? 'Rendite' : 'Schwankung'}`, placeholder: vwlZahl(standard) });
    const eigen = planD().annahmen[k] && istWert(planD().annahmen[k][feld]);
    e.value = eigen ? vwlZahl(wert) : '';
    e.addEventListener('change', () => {
      const x = e.value.trim() === '' ? null : leseKomma(e.value.replace('−', '-'));
      const grenzen = feld === 'rendite' ? [-20, 30] : [0, 150];
      if (x !== null && (x < grenzen[0] || x > grenzen[1])) { e.classList.add('ungueltig'); return; }
      const o = { ...(planD().annahmen[k] || {}) };
      if (x === null) delete o[feld]; else o[feld] = x;
      if (Object.keys(o).length) planD().annahmen[k] = o; else delete planD().annahmen[k];
      speichere(); zeigePlanAnnahmen();
    });
    return e;
  };
  const kopf = ['Baustein', 'Rendite p. a. (%)', 'Schwankung p. a. (%)', 'Kosten (TER)', 'Herleitung'];
  const zeilen = PLAN_ANNAHME_KLASSEN.map((k) => {
    const x = an.klassen[k];
    return el('tr', {}, [
      el('td', { class: 'umbruch', text: PLAN_KLASSEN[k].name }), el('td', {}, eingabe(k, 'rendite', x.rendite, x.standardRendite)), el('td', {}, eingabe(k, 'vola', x.vola, x.standardVola)),
      el('td', { class: 'zahl', text: `${vwlZahl(PLAN_KLASSEN[k].ter, 2)} %` }), el('td', { class: 'umbruch leise', text: x.herkunft }),
    ]);
  });
  $('plan-annahmen-tabelle').replaceChildren(el('thead', {}, el('tr', {}, kopf.map((t) => el('th', { text: t })))), el('tbody', {}, zeilen));
  $('plan-annahmen-info').textContent = `Erwartete Inflation (Schnitt 10 Jahre): ${vwlProzent(an.inflation)} laut deiner Annahme „${aktuellesSzenario().name}“ – änderbar unter Sparen → Inflation. Leere Felder zeigen grau den automatischen Wert.`;
  const kl = PLAN_ANNAHME_KLASSEN;
  $('plan-korrelation').replaceChildren(
    el('thead', {}, el('tr', {}, [el('th', { text: '' }), ...kl.map((k) => el('th', { class: 'zahl', text: PLAN_KLASSEN[k].name.split(' ')[0] }))])),
    el('tbody', {}, kl.map((a) => el('tr', {}, [el('td', { text: PLAN_KLASSEN[a].name.split(' (')[0] }), ...kl.map((b) => el('td', { class: 'zahl', text: vwlZahl(planKorrelation(a, b), 2) }))]))),
  );
}

// ---------------------------------------------------------------------
// Hauptmenü-Kachel, Neuzeichnen und Start
// ---------------------------------------------------------------------
function zeigeMenuePlan() {
  const z1 = $('menue-plan-profil'), z2 = $('menue-plan-aufteilung');
  if (!z1) return;
  const g = planD().gespeichert;
  if (!g) { z1.textContent = 'noch offen'; z2.textContent = '–'; return; }
  z1.textContent = g.profil ? PLAN_PROFILE[g.profil].name : '–';
  const aktien = (g.gewichte.aktien || 0) + (g.gewichte.einzelwerte || 0) + (g.gewichte.immobilien || 0);
  z2.textContent = `${aktien} % Aktien`;
}

function aktualisierePlan() {
  const reiter = aktiverPlanReiter();
  if (!reiter) return;
  if (reiter === 'befragung') zeigePlanBefragung();
  else if (reiter === 'bericht') zeigePlanBericht();
  else if (reiter === 'annahmen') zeigePlanAnnahmen();
}

function startePlan() {
  $('plan-zurueck').addEventListener('click', () => { planD().schritt = Math.max(0, planD().schritt - 1); speichere(); zeigePlanBefragung(); window.scrollTo(0, 0); });
  $('plan-weiter').addEventListener('click', () => { planD().schritt = Math.min(PLAN_SCHRITTE - 1, planD().schritt + 1); speichere(); zeigePlanBefragung(); window.scrollTo(0, 0); });
  $('plan-annahmen-zuruecksetzen').addEventListener('click', () => { planD().annahmen = {}; speichere(); zeigePlanAnnahmen(); });
  // Neue Wirtschaftsdaten oder Kurse → Bericht neu zeichnen (nicht während der Befragung, sonst verliert ein Feld den Fokus)
  const spaeter = () => { if (aktiverPlanReiter() === 'bericht' || aktiverPlanReiter() === 'annahmen') { clearTimeout(planZeichneZeitgeber); planZeichneZeitgeber = setTimeout(aktualisierePlan, 400); } };
  vwlBeobachter.add(spaeter);
  abrufBeobachter.add(spaeter);
}
