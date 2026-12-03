// =====================================================================
// Volkswirtschaft – Oberfläche
//
// Daten: vwldaten.js (Abruf, Zwischenspeicher), Rechnungen: vwlanalyse.js.
// Hier steht nur die Anzeige. Gezeichnet wird nur der gerade offene Reiter.
// Die Markt- und Unternehmensanalyse beruht auf festen Faustregeln – keine Anlageberatung.
// =====================================================================

'use strict';

const vwlE = () => daten.vwl;
const VWL_ZEITRAEUME = ['2J', '5J', '10J', 'Max'];
const LAUFZEITEN = [['SR_3M', '3 M'], ['SR_6M', '6 M'], ['SR_1Y', '1 J'], ['SR_2Y', '2 J'], ['SR_3Y', '3 J'], ['SR_5Y', '5 J'], ['SR_7Y', '7 J'], ['SR_10Y', '10 J'], ['SR_15Y', '15 J'], ['SR_20Y', '20 J'], ['SR_30Y', '30 J']];
const WAEHRUNGEN_VWL = { USD: 'US-Dollar', GBP: 'Britisches Pfund', CHF: 'Schweizer Franken', JPY: 'Japanischer Yen', CNY: 'Chinesischer Yuan' };
const INDIZES = { DJES50I: 'Euro Stoxx 50', DJEURST: 'Euro Stoxx (breit)', S_PCOMP: 'S&P 500 (USA, in US-Dollar)' };

let okunOhneCorona = true;
let vwlKursZeitgeber = null;

function aktiverVwlReiter() {
  const [bereich, reiter] = location.hash.replace(/^#\/?/, '').split('/');
  if (bereich !== 'vwl') return null;
  return REITER.vwl.includes(reiter) ? reiter : 'ueberblick';
}

function setzeVwl(aenderung) {
  aenderung(vwlE());
  speichere();
  aktualisiereVwl();
}

const vergleichsLand = () => (vwlE().land === 'EA' ? 'DE' : 'EA');
const landName = (code) => VWL_LAENDER[code] || code;

// ---------------------------------------------------------------------
// Bausteine
// ---------------------------------------------------------------------
function vwlKachel(titel, wert, erklaerung, klasse = '') {
  return el('div', { class: 'kachel' }, [
    el('span', { class: 'kachel-titel', text: titel }),
    el('span', { class: `kachel-wert ${klasse}`, text: wert }),
    el('span', { class: 'kachel-erklaerung', text: erklaerung }),
  ]);
}
const leerHinweis = (ziel, text = 'Noch keine Daten – sie werden automatisch geladen (siehe Reiter „Daten“).') => $(ziel).replaceChildren(el('p', { class: 'leer', text }));
const vzKlasse = (x) => (istWert(x) ? (x > 0 ? 'positiv' : x < 0 ? 'negativ' : '') : '');

// Liniendiagramm aus mehreren Reihen im gewählten Zeitraum
// defs: [{ name, serie, farbe, gestrichelt }]
function vwlLinien(id, defs, { format = PROZENT_FORMAT, referenz = null, nullEinschliessen = true, titel = '', zeitraumWahl = null } = {}) {
  const start = zeitraumStart(zeitraumWahl || vwlE().zeitraum);
  const teile = defs.map((d) => schneideAb(d.serie, start));
  if (!teile.some((s) => s && s.t.length)) { leerHinweis(id); return; }
  const { t, werte } = richteAus(teile);
  zeichneDiagramm($(id), {
    art: 'linie', titel, format, referenz, nullEinschliessen, beschriftungen: t.map(periodeKurz),
    serien: defs.map((d, i) => ({ name: d.name, werte: werte[i], farbe: d.farbe, gestrichelt: d.gestrichelt })).filter((s, i) => teile[i]),
  });
}

function vwlBalken(id, defs, { format = PROZENT_FORMAT, titel = '' } = {}) {
  const start = zeitraumStart(vwlE().zeitraum);
  const teile = defs.map((d) => schneideAb(d.serie, start));
  if (!teile.some((s) => s && s.t.length)) { leerHinweis(id); return; }
  const { t, werte } = richteAus(teile);
  zeichneDiagramm($(id), {
    art: 'balken', titel, format, beschriftungen: t.map(periodeKurz),
    serien: defs.map((d, i) => ({ name: d.name, werte: werte[i], farbe: d.farbe })).filter((s, i) => teile[i]),
  });
}

function tabelle(id, kopf, zeilen, zahlenSpalten = []) {
  $(id).replaceChildren(
    el('thead', {}, el('tr', {}, kopf.map((k, i) => el('th', { class: zahlenSpalten.includes(i) ? 'zahl' : '', text: k })))),
    el('tbody', {}, zeilen),
  );
}
const zelle = (inhalt, klasse = '') => el('td', typeof inhalt === 'string' ? { class: klasse, text: inhalt } : { class: klasse }, typeof inhalt === 'string' ? [] : inhalt);

// ---------------------------------------------------------------------
// Steuerleiste (Land, Zeitraum) und Status
// ---------------------------------------------------------------------
function zeigeVwlSteuerleiste(reiter) {
  $('vwl-steuerleiste').hidden = reiter === 'daten' || reiter === 'wissen';
  const auswahl = $('vwl-land');
  if (!auswahl.options.length) for (const [code, name] of Object.entries(VWL_LAENDER)) auswahl.append(el('option', { value: code, text: name }));
  auswahl.value = vwlE().land;
  $('vwl-zeitraum-feld').hidden = reiter === 'analyse' || reiter === 'ueberblick' || reiter === 'theorie';
  document.querySelectorAll('#vwl-zeitraum button').forEach((k) => k.setAttribute('aria-pressed', String(k.dataset.zeitraum === vwlE().zeitraum)));
  const kurz = $('vwl-status-kurz');
  if (vwlLaeuft) kurz.textContent = `↻ Daten werden geladen (${vwlFortschritt.fertig} von ${vwlFortschritt.gesamt}) …`;
  else if (vwl.letzterVersuch) kurz.textContent = `Zuletzt aktualisiert: ${zeitpunktText(vwl.letzterErfolg || vwl.letzterVersuch)}`;
  else kurz.textContent = '';
  const leer = $('vwl-leer');
  leer.hidden = vwlHatDaten() || reiter === 'wissen' || reiter === 'daten';
  if (!leer.hidden) {
    leer.replaceChildren(
      el('strong', { text: vwlLaeuft ? 'Die Wirtschaftsdaten werden gerade geladen …' : 'Noch keine Wirtschaftsdaten vorhanden' }),
      el('p', { text: vwl.aktiv ? 'Die App lädt öffentliche Statistiken von Eurostat und der EZB. Das dauert beim ersten Mal etwa eine halbe Minute. Ohne Internetverbindung klappt es nicht.' : 'Die automatische Aktualisierung ist ausgeschaltet. Schalte sie im Reiter „Daten“ ein oder klicke dort auf „Jetzt aktualisieren“.' }),
    );
  }
}

// ---------------------------------------------------------------------
// Reiter: Überblick
// ---------------------------------------------------------------------
function vwlZusammenfassung(l) {
  const saetze = [];
  if (l.bipQq) {
    saetze.push(`Die Wirtschaft ${l.land === 'EA' ? 'im Euroraum' : `in ${l.landName}`} ist im ${periodeLang(l.bipQq.t)} gegenüber dem Vorquartal um ${vwlProzent(Math.abs(l.bipQq.wert))} ${l.bipQq.wert >= 0 ? 'gewachsen' : 'geschrumpft'}${l.bipVj ? ` (gegenüber dem Vorjahr ${vwlMitVorzeichen(l.bipVj.wert)})` : ''}.${l.rezession ? ' Das ist das zweite Minus-Quartal in Folge – eine technische Rezession.' : ''}`);
  }
  if (l.phase && l.esi) saetze.push(`Die Wirtschaftsstimmung (ESI ${vwlZahl(l.esi.wert)}, Durchschnitt = 100) deutet auf die Phase „${l.phase.name}“: ${l.phase.text}`);
  if (l.inflation) {
    const abstand = l.inflation.wert - 2;
    saetze.push(`Die Inflation liegt bei ${vwlProzent(l.inflation.wert)} und damit ${Math.abs(abstand) <= 0.3 ? 'nahe am' : abstand > 0 ? 'über dem' : 'unter dem'} EZB-Ziel von 2 %${l.kern ? `; ohne Energie und Lebensmittel (Kerninflation) bei ${vwlProzent(l.kern.wert)}` : ''}.`);
  }
  if (l.alq) saetze.push(`Die Arbeitslosenquote beträgt ${vwlProzent(l.alq.wert)}${istWert(l.alq.aenderung) ? ` (${vwlPunkte(l.alq.aenderung)} in 12 Monaten)` : ''}.`);
  if (l.leitzins && l.leitzins.letzteAenderung) {
    const a = l.leitzins.letzteAenderung;
    saetze.push(`Die EZB hat den Einlagesatz zuletzt am ${periodeLang(a.datum)} von ${vwlProzent(a.von, 2)} auf ${vwlProzent(a.nach, 2)} ${a.nach < a.von ? 'gesenkt' : 'erhöht'}.${istWert(l.realzinsKurz) ? ` Nach Abzug der Inflation im Euroraum ergibt das einen kurzfristigen Realzins von ${vwlMitVorzeichen(l.realzinsKurz, 2)}.` : ''}`);
  }
  if (l.kurve) saetze.push(`Die Zinsstrukturkurve ist ${l.kurve.spread < 0 ? 'invers (kurzfristige Zinsen über langfristigen – ein klassisches Rezessions-Warnsignal)' : l.kurve.spread < 0.5 ? 'flach' : 'normal (langfristige Zinsen über kurzfristigen)'}: 10 Jahre minus 3 Monate = ${vwlPunkte(l.kurve.spread, 2)}`);
  if (l.schulden) saetze.push(`Der Staat ist mit ${vwlProzent(l.schulden.wert)} des BIP verschuldet (Maastricht-Grenze: 60 %)${l.defizit ? `, der Haushaltssaldo der letzten vier Quartale beträgt ${vwlMitVorzeichen(l.defizit.wert)} des BIP (Grenze: −3 %)` : ''}.`);
  return saetze;
}

// Konjunkturindikatoren nach Früh-, Gegenwarts- und Spätindikatoren
function indikatorZeilen(l) {
  const z = [];
  const zeile = (art, name, m, wertText, aenderung, gutWennSteigt, aenderungText, schwelle = 0.05) => {
    if (!m) return;
    const richtung = !istWert(aenderung) || Math.abs(aenderung) < schwelle ? 'neutral' : (aenderung > 0) === gutWennSteigt ? 'positiv' : 'negativ';
    z.push(el('tr', {}, [zelle(art, 'leise'), zelle(name), zelle(wertText, 'zahl'), zelle(aenderungText || '–', 'zahl'), zelle(richtungMarke(richtung)), zelle(stand(m), 'leise')]));
  };
  const v = l.vertrauen;
  zeile('Früh', 'Wirtschaftsstimmung (ESI)', l.esi, l.esi && vwlZahl(l.esi.wert), l.esi && l.esi.aenderung, true, l.esi && `${vwlMitVorzeichen(l.esi.aenderung, 1, '')} (3 M.)`, 2);
  zeile('Früh', 'Vertrauen Industrie (Saldo)', v.industrie, v.industrie && vwlZahl(v.industrie.wert), v.industrie && v.industrie.aenderung, true, v.industrie && `${vwlMitVorzeichen(v.industrie.aenderung, 1, '')} (3 M.)`, 2);
  zeile('Früh', 'Vertrauen Verbraucher (Saldo)', v.verbraucher, v.verbraucher && vwlZahl(v.verbraucher.wert), v.verbraucher && v.verbraucher.aenderung, true, v.verbraucher && `${vwlMitVorzeichen(v.verbraucher.aenderung, 1, '')} (3 M.)`, 2);
  if (l.kurve) z.push(el('tr', {}, [zelle('Früh', 'leise'), zelle('Zinsstrukturkurve 10 J. − 3 M.'), zelle(vwlPunkte(l.kurve.spread, 2), 'zahl'), zelle(l.kurve.spread < 0 ? 'invers' : 'normal', 'zahl'), zelle(richtungMarke(l.kurve.spread < 0 ? 'negativ' : l.kurve.spread > 1 ? 'positiv' : 'neutral')), zelle(periodeLang(l.kurve.t), 'leise')]));
  const idx = l.stoxx50;
  if (idx && istWert(idx.sma10)) z.push(el('tr', {}, [zelle('Früh', 'leise'), zelle('Aktienmarkt (Euro Stoxx 50)'), zelle(vwlZahl(idx.wert, 0), 'zahl'), zelle(`${vwlMitVorzeichen(idx.prozent)} (12 M.)`, 'zahl'), zelle(richtungMarke(idx.wert > idx.sma10 ? 'positiv' : 'negativ')), zelle(stand(idx), 'leise')]));
  zeile('Früh', 'Geldmenge M3 Euroraum (ggü. Vorjahr)', l.m3, l.m3 && vwlMitVorzeichen(l.m3.wert), l.m3 && l.m3.aenderung, true, l.m3 && `${vwlPunkte(l.m3.aenderung)} (12 M.)`);
  zeile('Gegenwart', 'BIP real (ggü. Vorjahr)', l.bipVj, l.bipVj && vwlMitVorzeichen(l.bipVj.wert), l.bipVj && l.bipVj.wert, true, l.bipQq && `${vwlMitVorzeichen(l.bipQq.wert)} (Vorquartal)`);
  const p = l.produktion;
  zeile('Gegenwart', 'Industrieproduktion (ggü. Vorjahr)', p.industrie, p.industrie && vwlMitVorzeichen(p.industrie.wert), p.industrie && p.industrie.wert, true);
  zeile('Gegenwart', 'Bauproduktion (ggü. Vorjahr)', p.bau, p.bau && vwlMitVorzeichen(p.bau.wert), p.bau && p.bau.wert, true);
  zeile('Gegenwart', 'Einzelhandelsumsatz real (ggü. Vorjahr)', p.handel, p.handel && vwlMitVorzeichen(p.handel.wert), p.handel && p.handel.wert, true);
  zeile('Spät', 'Arbeitslosenquote', l.alq, l.alq && vwlProzent(l.alq.wert), l.alq && l.alq.aenderung, false, l.alq && `${vwlPunkte(l.alq.aenderung)} (12 M.)`);
  zeile('Spät', 'Inflation (HVPI)', l.inflation, l.inflation && vwlProzent(l.inflation.wert), l.inflation && l.inflation.aenderung, false, l.inflation && `${vwlPunkte(l.inflation.aenderung)} (12 M.)`);
  zeile('Spät', 'Kerninflation (ohne Energie, Lebensmittel)', l.kern, l.kern && vwlProzent(l.kern.wert), l.kern && l.kern.aenderung, false, l.kern && `${vwlPunkte(l.kern.aenderung)} (12 M.)`);
  zeile('Spät', 'Staatsschulden (% des BIP)', l.schulden, l.schulden && vwlProzent(l.schulden.wert), l.schulden && l.schulden.aenderung, false, l.schulden && `${vwlPunkte(l.schulden.aenderung)} (1 J.)`);
  return z;
}

function zeigeVwlUeberblick() {
  const l = vwlLage(vwlE().land);
  $('vwl-ueberblick-titel').textContent = `Wo steht die Wirtschaft ${l.land === 'EA' ? 'im Euroraum' : `in ${l.landName}`}?`;
  const k = [];
  if (l.bipVj) k.push(vwlKachel('Wirtschaftswachstum (BIP real)', vwlMitVorzeichen(l.bipVj.wert), `ggü. Vorjahr · Vorquartal ${l.bipQq ? vwlMitVorzeichen(l.bipQq.wert) : '–'} · ${stand(l.bipVj)}`, vzKlasse(l.bipVj.wert)));
  if (l.inflation) k.push(vwlKachel('Inflation (HVPI)', vwlProzent(l.inflation.wert), `Kerninflation ${l.kern ? vwlProzent(l.kern.wert) : '–'} · Ziel 2 % · ${stand(l.inflation)}`));
  if (l.alq) k.push(vwlKachel('Arbeitslosenquote', vwlProzent(l.alq.wert), `${vwlPunkte(l.alq.aenderung)} in 12 Monaten · ${stand(l.alq)}`));
  if (l.leitzins) k.push(vwlKachel('EZB-Einlagesatz', vwlProzent(l.leitzins.wert, 2), l.leitzins.letzteAenderung ? `gilt seit ${periodeLang(l.leitzins.letzteAenderung.datum)}` : ''));
  if (l.rendite) k.push(vwlKachel('Rendite Staatsanleihen 10 J.', vwlProzent(l.rendite.wert, 2), `${vwlPunkte(l.rendite.aenderung, 2)} in 12 Monaten · ${stand(l.rendite)}`));
  if (l.esi) k.push(vwlKachel('Wirtschaftsstimmung (ESI)', vwlZahl(l.esi.wert), `100 = langjähriger Durchschnitt · ${vwlMitVorzeichen(l.esi.aenderung, 1, '')} in 3 Monaten`));
  if (l.schulden) k.push(vwlKachel('Staatsschulden', vwlProzent(l.schulden.wert), `des BIP · Maastricht-Grenze 60 % · ${stand(l.schulden)}`));
  if (l.leistungsbilanz) k.push(vwlKachel('Leistungsbilanz', vwlMitVorzeichen(l.leistungsbilanz.wert), `des BIP, Schnitt 4 Quartale · ${stand(l.leistungsbilanz)}`));
  $('vwl-kacheln').replaceChildren(...k);

  const saetze = vwlZusammenfassung(l);
  const phase = l.phase;
  const stufe = !phase ? 'hinweis' : phase.id === 'aufschwung' || phase.id === 'boom' ? 'gut' : phase.id === 'tief' ? 'warnung' : 'hinweis';
  $('vwl-phase').replaceChildren(
    phase ? el('div', { class: `urteil tipp tipp-${stufe}` }, [el('strong', { text: `Konjunkturphase: ${phase.name}` }), el('p', { text: `${phase.text} Grundlage: Wirtschaftsstimmung der EU-Kommission, ${periodeLang(phase.t)}. Mehr dazu im Reiter „Modelle“ (Konjunkturuhr).` })]) : null,
    saetze.length ? el('ul', { class: 'aufzaehlung zusammenfassung' }, saetze.map((s) => el('li', { text: s }))) : el('p', { class: 'leer', text: 'Noch keine Daten.' }),
  );

  tabelle('vwl-indikatoren', ['Art', 'Indikator', 'Aktuell', 'Veränderung', 'Tendenz', 'Stand'], indikatorZeilen(l), [2, 3]);

  // Ländervergleich
  const zeilen = Object.keys(VWL_LAENDER).map((code) => {
    const x = vwlLage(code);
    const tr = el('tr', { class: code === l.land ? 'zeile-aktiv klickbar' : 'klickbar', tabindex: '0', title: `${landName(code)} auswählen` }, [
      zelle(landName(code)),
      zelle(x.bipVj ? vwlMitVorzeichen(x.bipVj.wert) : '–', `zahl ${x.bipVj ? vzKlasse(x.bipVj.wert) : ''}`),
      zelle(x.inflation ? vwlProzent(x.inflation.wert) : '–', 'zahl'),
      zelle(x.kern ? vwlProzent(x.kern.wert) : '–', 'zahl'),
      zelle(x.alq ? vwlProzent(x.alq.wert) : '–', 'zahl'),
      zelle(x.schulden ? vwlProzent(x.schulden.wert, 0) : '–', 'zahl'),
      zelle(x.defizit ? vwlMitVorzeichen(x.defizit.wert) : '–', 'zahl'),
      zelle(x.leistungsbilanz ? vwlMitVorzeichen(x.leistungsbilanz.wert) : '–', 'zahl'),
      zelle(x.rendite ? vwlProzent(x.rendite.wert, 2) : '–', 'zahl'),
      zelle(istWert(x.misery) ? vwlZahl(x.misery) : '–', 'zahl'),
      zelle(x.phase ? x.phase.name : '–'),
    ]);
    const waehle = () => setzeVwl((e) => { e.land = code; });
    tr.addEventListener('click', waehle);
    tr.addEventListener('keydown', (e) => { if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); waehle(); } });
    return tr;
  });
  tabelle('vwl-laender', ['Land', 'BIP ggü. Vorjahr', 'Inflation', 'Kerninflation', 'Arbeitslosigkeit', 'Schulden (% BIP)', 'Haushaltssaldo', 'Leistungsbilanz', 'Rendite 10 J.', 'Misery-Index', 'Konjunkturphase'], zeilen, [1, 2, 3, 4, 5, 6, 7, 8, 9]);
}

// ---------------------------------------------------------------------
// Reiter: Konjunktur
// ---------------------------------------------------------------------
function zeigeVwlKonjunktur() {
  const land = vwlE().land, vgl = vergleichsLand();
  vwlBalken('vwl-d-bip', [
    { name: 'ggü. Vorquartal', serie: vwlSerie('bip', land, 'CLV_PCH_PRE'), farbe: 'var(--serie-1)' },
    { name: 'ggü. Vorjahresquartal', serie: vwlSerie('bip', land, 'CLV_PCH_SM'), farbe: 'var(--serie-2)' },
  ], { titel: `Reales Wirtschaftswachstum ${landName(land)}` });
  vwlLinien('vwl-d-verwendung', [
    { name: 'Konsum der Haushalte', serie: vwlSerie('verwendung', land, 'P31_S14_S15'), farbe: 'var(--serie-1)' },
    { name: 'Konsum des Staates', serie: vwlSerie('verwendung', land, 'P3_S13'), farbe: 'var(--serie-2)' },
    { name: 'Investitionen (Bruttoanlage)', serie: vwlSerie('verwendung', land, 'P51G'), farbe: 'var(--serie-3)' },
  ], { titel: 'Binnennachfrage, real, Veränderung zum Vorjahr' });
  vwlLinien('vwl-d-aussenhandel', [
    { name: 'Exporte', serie: vwlSerie('verwendung', land, 'P6'), farbe: 'var(--serie-1)' },
    { name: 'Importe', serie: vwlSerie('verwendung', land, 'P7'), farbe: 'var(--serie-2)' },
  ], { titel: 'Außenhandel, real, Veränderung zum Vorjahr' });
  vwlLinien('vwl-d-alq', [
    { name: landName(land), serie: vwlSerie('arbeitslosigkeit', land), farbe: 'var(--serie-1)' },
    { name: landName(vgl), serie: vwlSerie('arbeitslosigkeit', vgl), farbe: 'var(--serie-neutral)', gestrichelt: true },
  ], { titel: 'Arbeitslosenquote' });
  vwlLinien('vwl-d-inflation', [
    { name: 'Gesamt (HVPI)', serie: vwlSerie('preise', land, 'TOTAL'), farbe: 'var(--serie-1)' },
    { name: 'Kerninflation', serie: vwlSerie('preise', land, 'TOT_X_NRG_FOOD'), farbe: 'var(--serie-2)' },
    { name: 'Energie', serie: vwlSerie('preise', land, 'NRG'), farbe: 'var(--serie-3)' },
  ], { referenz: { wert: 2, text: 'EZB-Ziel 2 %' }, titel: 'Inflation und Bestandteile' });

  const bestandteile = [['TOTAL', 'Gesamt (HVPI)'], ['TOT_X_NRG_FOOD', 'Kerninflation (ohne Energie, Lebensmittel, Alkohol, Tabak)'], ['SERV', 'Dienstleistungen'], ['IGD_NNRG', 'Industriegüter ohne Energie'], ['FOOD', 'Lebensmittel inkl. Alkohol und Tabak'], ['NRG', 'Energie']];
  tabelle('vwl-inflation-tabelle', ['Bestandteil', 'Aktuell', 'Vor 12 Monaten', 'Veränderung', 'Stand'], bestandteile.map(([code, name]) => {
    const m = messung(vwlSerie('preise', land, code), 'jahr');
    return el('tr', {}, [zelle(name), zelle(m ? vwlProzent(m.wert) : '–', 'zahl'), zelle(m && istWert(m.vorher) ? vwlProzent(m.vorher) : '–', 'zahl'), zelle(m ? vwlPunkte(m.aenderung) : '–', 'zahl'), zelle(m ? stand(m) : '', 'leise')]);
  }), [1, 2, 3]);

  vwlLinien('vwl-d-preiskette', [
    { name: 'Erzeugerpreise Industrie', serie: vwlSerie('erzeugerpreise', land), farbe: 'var(--serie-2)' },
    { name: 'Verbraucherpreise (HVPI)', serie: vwlSerie('preise', land, 'TOTAL'), farbe: 'var(--serie-1)' },
  ], { titel: 'Erzeuger- und Verbraucherpreise, Veränderung zum Vorjahr' });
  vwlLinien('vwl-d-esi', [
    { name: landName(land), serie: vwlSerie('stimmung', land, 'BS-ESI-I'), farbe: 'var(--serie-1)' },
    { name: landName(vgl), serie: vwlSerie('stimmung', vgl, 'BS-ESI-I'), farbe: 'var(--serie-neutral)', gestrichelt: true },
  ], { format: zahlFormat(1), nullEinschliessen: false, referenz: { wert: 100, text: 'Durchschnitt = 100' }, titel: 'Wirtschaftsstimmung (ESI)' });
}

// ---------------------------------------------------------------------
// Reiter: Sektoren
// ---------------------------------------------------------------------
function zeigeVwlSektoren() {
  const land = vwlE().land;
  // Wachstum der Wirtschaftsbereiche im letzten Quartal
  const gesamt = vwlSerie('wertschoepfung', land, 'CLV_PCH_SM', 'TOTAL');
  const letztes = gesamt ? gesamt.t[gesamt.t.length - 1] : null;
  $('vwl-bws-stand').textContent = letztes ? `Reale Bruttowertschöpfung, Veränderung zum Vorjahresquartal, ${periodeLang(letztes)}. Gesamtwirtschaft: ${vwlMitVorzeichen(gesamt.v[gesamt.v.length - 1])}.` : '';
  const zeilenBws = WIRTSCHAFTSBEREICHE.map((b) => {
    const s = vwlSerie('wertschoepfung', land, 'CLV_PCH_SM', b.code);
    return { name: b.name, wert: s && letztes ? wertVor(s, letztes, 0) : null };
  });
  zeichneBalkenWaagerecht($('vwl-d-bws'), { zeilen: zeilenBws, format: (v) => vwlMitVorzeichen(v), titel: 'Wachstum je Wirtschaftsbereich' });

  // Heatmap der letzten 8 Quartale
  if (gesamt) {
    const quartale = gesamt.t.slice(-8);
    const reihen = [{ code: 'TOTAL', name: 'Gesamtwirtschaft' }, ...WIRTSCHAFTSBEREICHE];
    tabelle('vwl-heatmap', ['Bereich', ...quartale.map(periodeKurz)], reihen.map((b) => {
      const s = vwlSerie('wertschoepfung', land, 'CLV_PCH_SM', b.code);
      return el('tr', {}, [zelle(b.name), ...quartale.map((q) => {
        const v = s ? wertVor(s, q, 0) : null;
        const td = zelle(istWert(v) ? vwlMitVorzeichen(v) : '–', `zahl korrelation ${istWert(v) ? (v >= 0 ? 'pos' : 'neg') : ''}`);
        if (istWert(v)) td.style.setProperty('--staerke', `${Math.round(Math.min(1, Math.abs(v) / 6) * 55)}%`);
        return td;
      })]);
    }), quartale.map((_, i) => i + 1));
  } else $('vwl-heatmap').replaceChildren();

  // Wirtschaftsstruktur: Anteil an der nominalen Wertschöpfung (letzte 4 Quartale)
  const summe4 = (code) => { const s = vwlSerie('wertschoepfung', land, 'CP_MEUR', code); return s && s.v.length >= 4 ? s.v.slice(-4).reduce((a, b) => a + b, 0) : null; };
  const basis = summe4('TOTAL');
  zeichneBalkenWaagerecht($('vwl-d-struktur'), {
    zeilen: basis ? WIRTSCHAFTSBEREICHE.filter((b) => b.code !== 'C').map((b) => ({ name: b.name, wert: istWert(summe4(b.code)) ? (summe4(b.code) / basis) * 100 : null })).sort((a, b) => (b.wert || 0) - (a.wert || 0)) : [],
    format: (v) => vwlProzent(v), nurPositiv: true, titel: 'Anteil an der Wertschöpfung',
  });

  vwlLinien('vwl-d-produktion', [
    { name: 'Industrie', serie: vorjahresrate(vwlSerie('industrie', land, 'B-D')), farbe: 'var(--serie-1)' },
    { name: 'Bau', serie: vorjahresrate(vwlSerie('bau', land)), farbe: 'var(--serie-2)' },
    { name: 'Einzelhandel (real)', serie: vorjahresrate(vwlSerie('handel', land)), farbe: 'var(--serie-3)' },
  ], { titel: 'Produktion bzw. Absatz, Veränderung zum Vorjahr' });
  vwlLinien('vwl-d-vertrauen', [
    { name: 'Industrie', serie: vwlSerie('stimmung', land, 'BS-ICI-BAL'), farbe: 'var(--serie-1)' },
    { name: 'Dienstleistungen', serie: vwlSerie('stimmung', land, 'BS-SCI-BAL'), farbe: 'var(--serie-2)' },
    { name: 'Verbraucher', serie: vwlSerie('stimmung', land, 'BS-CSMCI-BAL'), farbe: 'var(--serie-3)' },
  ], { format: zahlFormat(1), titel: 'Vertrauensindikatoren (Saldo)' });
  const l = vwlLage(land);
  tabelle('vwl-vertrauen-tabelle', ['Sektor', 'Saldo aktuell', 'Veränderung 3 Monate', 'Tendenz', 'Stand'], VERTRAUEN.map((v) => {
    const m = l.vertrauen[v.id];
    const r = !m || !istWert(m.aenderung) ? 'neutral' : m.aenderung > 2 ? 'positiv' : m.aenderung < -2 ? 'negativ' : 'neutral';
    return el('tr', {}, [zelle(v.name), zelle(m ? vwlZahl(m.wert) : '–', 'zahl'), zelle(m ? vwlMitVorzeichen(m.aenderung, 1, '') : '–', 'zahl'), zelle(richtungMarke(r)), zelle(m ? stand(m) : '', 'leise')]);
  }), [1, 2]);

  // Institutionelle Sektoren
  const k = [];
  if (l.sparquote) k.push(vwlKachel('Haushalte: Sparquote', vwlProzent(l.sparquote.wert), `${vwlPunkte(l.sparquote.aenderung)} in 1 Jahr · ${stand(l.sparquote)}`));
  if (l.einkommen) k.push(vwlKachel('Haushalte: reales Einkommen', vwlMitVorzeichen(l.einkommen.wert), `je Einwohner, ggü. Vorjahr · ${stand(l.einkommen)}`, vzKlasse(l.einkommen.wert)));
  if (l.gewinnquote) k.push(vwlKachel('Unternehmen: Gewinnquote', vwlProzent(l.gewinnquote.wert), `Anteil an der Wertschöpfung · ${stand(l.gewinnquote)}`));
  if (l.investitionsquote) k.push(vwlKachel('Unternehmen: Investitionsquote', vwlProzent(l.investitionsquote.wert), `${vwlPunkte(l.investitionsquote.aenderung)} in 1 Jahr · ${stand(l.investitionsquote)}`));
  if (l.schulden) k.push(vwlKachel('Staat: Schuldenquote', vwlProzent(l.schulden.wert), `des BIP · ${stand(l.schulden)}`));
  if (l.defizit) k.push(vwlKachel('Staat: Haushaltssaldo', vwlMitVorzeichen(l.defizit.wert), `des BIP, 4 Quartale · ${stand(l.defizit)}`, vzKlasse(l.defizit.wert)));
  if (l.leistungsbilanz) k.push(vwlKachel('Ausland: Leistungsbilanz', vwlMitVorzeichen(l.leistungsbilanz.wert), `des BIP, 4 Quartale · ${stand(l.leistungsbilanz)}`, vzKlasse(l.leistungsbilanz.wert)));
  $('vwl-sektor-kacheln').replaceChildren(...k);
  if (!k.length) leerHinweis('vwl-sektor-kacheln');

  const salden = sektorsalden(vwlSerie('defizit', land), vwlSerie('leistungsbilanz', land));
  vwlBalken('vwl-d-salden', salden ? [
    { name: 'Privater Sektor (Haushalte + Unternehmen)', serie: { t: salden.t, v: salden.privat }, farbe: 'var(--serie-1)' },
    { name: 'Staat', serie: { t: salden.t, v: salden.staat }, farbe: 'var(--serie-2)' },
    { name: 'Ausland', serie: { t: salden.t, v: salden.ausland }, farbe: 'var(--serie-3)' },
  ] : [], { titel: 'Finanzierungssalden der Sektoren in % des BIP' });
  vwlLinien('vwl-d-hhu', [
    { name: 'Sparquote der Haushalte', serie: vwlSerie('sektorkonten', land, 'SRG_S14_S15'), farbe: 'var(--serie-1)' },
    { name: 'Gewinnquote der Unternehmen', serie: vwlSerie('sektorkonten', land, 'B2G_B3G_RAT_S11'), farbe: 'var(--serie-2)' },
    { name: 'Investitionsquote der Unternehmen', serie: vwlSerie('sektorkonten', land, 'IRG_S11'), farbe: 'var(--serie-3)' },
  ], { titel: 'Haushalte und Unternehmen' });
  vwlLinien('vwl-d-schulden', [{ name: 'Schuldenquote', serie: vwlSerie('schulden', land), farbe: 'var(--serie-1)' }],
    { referenz: { wert: 60, text: 'Maastricht 60 %' }, titel: 'Staatsschulden in % des BIP' });
  vwlLinien('vwl-d-defizit', [{ name: 'Haushaltssaldo (4 Quartale)', serie: gleitenderSchnitt(vwlSerie('defizit', land), 4), farbe: 'var(--serie-1)' }],
    { referenz: { wert: -3, text: 'Maastricht −3 %' }, titel: 'Finanzierungssaldo des Staates in % des BIP' });
}

// ---------------------------------------------------------------------
// Reiter: Geld und Zinsen
// ---------------------------------------------------------------------
function zeigeVwlGeld() {
  const land = vwlE().land;
  const l = vwlLage(land);
  const k = [];
  if (l.leitzins) k.push(vwlKachel('EZB-Einlagesatz', vwlProzent(l.leitzins.wert, 2), l.leitzins.letzteAenderung ? `seit ${periodeLang(l.leitzins.letzteAenderung.datum)} · ${vwlPunkte(l.leitzins.aenderung, 2)} in 12 M.` : ''));
  if (l.hauptrefi) k.push(vwlKachel('Hauptrefinanzierungssatz', vwlProzent(l.hauptrefi.wert, 2), 'Zins für Kredite der Banken bei der EZB'));
  if (l.euribor) k.push(vwlKachel('Euribor 3 Monate', vwlProzent(l.euribor.wert, 2), `Geldmarktzins · ${stand(l.euribor)}`));
  if (l.rendite) k.push(vwlKachel(`Rendite 10 J. (${l.landName})`, vwlProzent(l.rendite.wert, 2), `${vwlPunkte(l.rendite.aenderung, 2)} in 12 M. · ${stand(l.rendite)}`));
  if (istWert(l.realzinsLang)) k.push(vwlKachel('Realzins 10 J.', vwlMitVorzeichen(l.realzinsLang, 2), 'Rendite minus aktuelle Inflation', vzKlasse(l.realzinsLang)));
  if (l.kurve) k.push(vwlKachel('Zinsabstand 10 J. − 3 M.', vwlPunkte(l.kurve.spread, 2), l.kurve.spread < 0 ? 'inverse Kurve – Warnsignal' : 'normale Kurve', vzKlasse(l.kurve.spread)));
  if (l.m3) k.push(vwlKachel('Geldmenge M3', vwlMitVorzeichen(l.m3.wert), `Euroraum, ggü. Vorjahr · ${stand(l.m3)}`));
  if (l.kredite) k.push(vwlKachel('Kredite an Private', vwlMitVorzeichen(l.kredite.wert), `Euroraum, ggü. Vorjahr · ${stand(l.kredite)}`));
  $('vwl-geld-kacheln').replaceChildren(...k);

  vwlLinien('vwl-d-zinsen', [
    { name: 'EZB-Einlagesatz', serie: vwlSerie('leitzins', 'DFR'), farbe: 'var(--serie-1)' },
    { name: `Rendite 10 J. ${landName(land)}`, serie: vwlSerie('renditen', land), farbe: 'var(--serie-2)' },
    { name: 'Inflation Euroraum', serie: vwlSerie('preise', 'EA', 'TOTAL'), farbe: 'var(--serie-3)' },
  ], { referenz: { wert: 2, text: 'Inflationsziel 2 %' }, titel: 'Zinsen und Inflation' });

  // Zinsstrukturkurve
  const kurve = (wann) => LAUFZEITEN.map(([code]) => { const s = vwlSerie('zinskurve', wann, code); return s ? s.v[s.v.length - 1] : null; });
  const heute = kurve('heute'), vorjahr = kurve('vorjahr');
  const tHeute = vwlSerie('zinskurve', 'heute', 'SR_10Y'), tVorjahr = vwlSerie('zinskurve', 'vorjahr', 'SR_10Y');
  if (heute.some(istWert)) {
    zeichneDiagramm($('vwl-d-kurve'), {
      art: 'linie', titel: 'Zinsstrukturkurve', format: { achse: PROZENT_FORMAT.achse, wert: (v) => `${vwlZahl(v, 2)} %` }, beschriftungen: LAUFZEITEN.map(([, n]) => n),
      serien: [
        { name: `heute (${tHeute ? periodeLang(tHeute.t[tHeute.t.length - 1]) : ''})`, werte: heute, farbe: 'var(--serie-1)' },
        { name: `vor einem Jahr (${tVorjahr ? periodeLang(tVorjahr.t[tVorjahr.t.length - 1]) : ''})`, werte: vorjahr, farbe: 'var(--serie-neutral)', gestrichelt: true },
      ],
    });
    const form = l.kurve ? (l.kurve.spread < 0 ? 'invers: Kurzfristige Zinsen liegen über den langfristigen. Die Märkte erwarten sinkende Zinsen – oft wegen einer erwarteten Konjunkturschwäche.' : l.kurve.spread < 0.5 ? 'flach: Kurz- und langfristige Zinsen liegen nah beieinander – ein Zeichen von Unsicherheit.' : 'normal: Wer sein Geld länger verleiht, bekommt mehr Zins (Laufzeitprämie).') : '';
    $('vwl-kurve-text').textContent = form ? `Die Kurve ist ${form}` : '';
  } else { leerHinweis('vwl-d-kurve'); $('vwl-kurve-text').textContent = ''; }

  const bund = vwlSerie('renditen', 'DE'), euribor = vwlSerie('geldmarkt', 'EURIBOR3M');
  const { t, werte } = richteAus([bund, euribor]);
  const spread = { t: [], v: [] };
  t.forEach((p, i) => { if (istWert(werte[0][i]) && istWert(werte[1][i])) { spread.t.push(p); spread.v.push(werte[0][i] - werte[1][i]); } });
  vwlLinien('vwl-d-spread', [{ name: 'Bundesanleihe 10 J. minus Euribor 3 M.', serie: spread.t.length ? spread : null, farbe: 'var(--serie-1)' }],
    { format: { achse: (v) => `${vwlZahl(v, Number.isInteger(v) ? 0 : 1)} Pp.`, wert: (v) => vwlPunkte(v, 2) }, titel: 'Zinsabstand' });

  // Renditen im Ländervergleich
  const vergleich = [...new Set(['DE', land, 'IT', 'FR'])].slice(0, 3);
  vwlLinien('vwl-d-renditen', vergleich.map((code, i) => ({ name: landName(code), serie: vwlSerie('renditen', code), farbe: `var(--serie-${i + 1})` })), { titel: 'Rendite 10-jähriger Staatsanleihen' });
  const de = messung(vwlSerie('renditen', 'DE'));
  tabelle('vwl-renditen-tabelle', ['Land', 'Rendite 10 J.', 'Abstand zu Deutschland', 'Veränderung 12 M.', 'Stand'], Object.keys(VWL_LAENDER).map((code) => {
    const m = messung(vwlSerie('renditen', code), 'jahr');
    const abstand = m && de && m.t === de.t && code !== 'DE' ? `${vwlZahl((m.wert - de.wert) * 100, 0)} Bp.` : code === 'DE' ? 'Referenz' : '–';
    return el('tr', { class: code === land ? 'zeile-aktiv' : '' }, [zelle(landName(code)), zelle(m ? vwlProzent(m.wert, 2) : '–', 'zahl'), zelle(abstand, 'zahl'), zelle(m ? vwlPunkte(m.aenderung, 2) : '–', 'zahl'), zelle(m ? stand(m) : '', 'leise')]);
  }), [1, 2, 3]);

  vwlLinien('vwl-d-geldmenge', [
    { name: 'Geldmenge M3', serie: vwlSerie('geldmenge', 'M3'), farbe: 'var(--serie-1)' },
    { name: 'Kredite an Unternehmen und Haushalte', serie: vwlSerie('geldmenge', 'KREDITE'), farbe: 'var(--serie-2)' },
  ], { titel: 'Euroraum, Veränderung zum Vorjahr' });
  vwlLinien('vwl-d-bauzinsen', [
    { name: landName(land), serie: vwlSerie('bauzinsen', land), farbe: 'var(--serie-1)' },
    { name: landName(vergleichsLand()), serie: vwlSerie('bauzinsen', vergleichsLand()), farbe: 'var(--serie-neutral)', gestrichelt: true },
  ], { titel: 'Effektivzins für neue Wohnungsbaukredite' });

  vwlLinien('vwl-d-wechselkurs', [{ name: 'US-Dollar je Euro', serie: vwlSerie('wechselkurse', 'USD'), farbe: 'var(--serie-1)' }],
    { format: { achse: (v) => vwlZahl(v, 2), wert: (v) => `${vwlZahl(v, 4)} $` }, nullEinschliessen: false, titel: 'Euro in US-Dollar' });
  tabelle('vwl-wechselkurs-tabelle', ['Währung', '1 Euro =', 'Vor 12 Monaten', 'Euro hat …', 'Stand'], Object.entries(WAEHRUNGEN_VWL).map(([code, name]) => {
    const m = messung(vwlSerie('wechselkurse', code), 'jahr');
    const p = m && istWert(m.vorher) ? (m.wert / m.vorher - 1) * 100 : null;
    return el('tr', {}, [zelle(name), zelle(m ? `${vwlZahl(m.wert, 4)} ${code}` : '–', 'zahl'), zelle(m && istWert(m.vorher) ? vwlZahl(m.vorher, 4) : '–', 'zahl'),
      zelle(istWert(p) ? `${vwlMitVorzeichen(p)} ${p >= 0 ? 'aufgewertet' : 'abgewertet'}` : '–', 'zahl'), zelle(m ? stand(m) : '', 'leise')]);
  }), [1, 2, 3]);

  // Aktienindizes, auf 100 am Beginn des Zeitraums normiert
  const start = zeitraumStart(vwlE().zeitraum);
  const normiert = Object.keys(INDIZES).map((code) => {
    const s = schneideAb(vwlSerie('aktienindizes', code), start);
    return s && s.v[0] ? { t: s.t, v: s.v.map((x) => (x / s.v[0]) * 100) } : null;
  });
  vwlLinien('vwl-d-aktien', Object.values(INDIZES).map((name, i) => ({ name, serie: normiert[i], farbe: `var(--serie-${i + 1})` })),
    { format: { achse: (v) => vwlZahl(v, 0), wert: (v) => vwlZahl(v, 1) }, nullEinschliessen: false, referenz: { wert: 100, text: 'Start = 100' }, titel: 'Aktienindizes (Start = 100)' });
  tabelle('vwl-aktien-tabelle', ['Index', 'Stand (Monatsschnitt)', '1 Jahr', '3 Jahre', '5 Jahre', 'Trend (10-Monats-Schnitt)'], Object.entries(INDIZES).map(([code, name]) => {
    const s = vwlSerie('aktienindizes', code);
    const m = messung(s);
    const seit = (j) => { if (!m) return null; const v = wertVor(s, m.t, j * 12); return istWert(v) ? (m.wert / v - 1) * 100 : null; };
    const sma = gleitenderSchnitt(s, 10);
    const trend = m && sma ? (m.wert > sma.v[sma.v.length - 1] ? 'positiv' : 'negativ') : 'neutral';
    return el('tr', {}, [zelle(name), zelle(m ? `${vwlZahl(m.wert, 0)} (${periodeKurz(m.t)})` : '–', 'zahl'), ...[1, 3, 5].map((j) => zelle(prozentMitVorzeichen(seit(j)), 'zahl')),
      zelle(m ? richtungMarke(trend) : '–')]);
  }), [1, 2, 3, 4]);
}

// ---------------------------------------------------------------------
// Reiter: Modelle
// ---------------------------------------------------------------------
function zeigeVwlModelle() {
  const land = vwlE().land, name = landName(land);
  const fmtZahl = (v) => vwlZahl(v, 1);

  // Konjunkturuhr
  const uhr = konjunkturuhr(vwlSerie('stimmung', land, 'BS-ESI-I'));
  const uhrTeil = uhr.slice(-36);
  if (uhrTeil.length) {
    zeichneStreudiagramm($('vwl-d-uhr'), {
      punkte: uhrTeil.map((p) => ({ x: p.x, y: p.y, beschriftung: periodeLang(p.t) })), pfad: true, hervorheben: 12,
      xTitel: 'Lage: Stimmung über/unter Durchschnitt', yTitel: 'Veränderung in 3 Monaten', xFormat: fmtZahl, yFormat: fmtZahl,
      quadranten: { x: 0, y: 0, texte: ['Boom', 'Aufschwung', 'Tiefphase', 'Abschwung'] }, titel: `Konjunkturuhr ${name}`,
    });
    const p = uhr[uhr.length - 1], ph = konjunkturphase(p.x, p.y);
    $('vwl-uhr-text').textContent = `Aktuell (${periodeLang(p.t)}): ${ph.name}. ${ph.text} Die Uhr läuft typischerweise gegen den Uhrzeigersinn: Aufschwung → Boom → Abschwung → Tiefphase. Gezeigt werden die letzten 36 Monate.`;
  } else { leerHinweis('vwl-d-uhr'); $('vwl-uhr-text').textContent = ''; }

  // Phillips-Kurve
  const alq = vwlSerie('arbeitslosigkeit', land), hvpi = vwlSerie('preise', land, 'TOTAL');
  const ph = phillipsPunkte(alq, hvpi);
  if (alq && hvpi && alq.v.length >= 12 && hvpi.v.length >= 12) {
    const a12 = alq.v.slice(-12).reduce((x, y) => x + y, 0) / 12, p12 = hvpi.v.slice(-12).reduce((x, y) => x + y, 0) / 12;
    ph.punkte.push({ x: a12, y: p12, beschriftung: 'letzte 12 Monate' });
  }
  if (ph.punkte.length >= 3) {
    zeichneStreudiagramm($('vwl-d-phillips'), { punkte: ph.punkte, regression: ph.regression, xTitel: 'Arbeitslosenquote (%)', yTitel: 'Inflation (%)', hervorheben: 4, titel: `Phillips-Kurve ${name}` });
    const r = ph.regression;
    $('vwl-phillips-text').textContent = r ? `Trendgerade: Inflation = ${vwlZahl(r.achse, 2)} ${r.steigung < 0 ? '−' : '+'} ${vwlZahl(Math.abs(r.steigung), 2)} × Arbeitslosenquote (R² = ${vwlZahl(r.r2, 2)}). ${r.steigung < 0 ? `Im Schnitt ging 1 Prozentpunkt mehr Arbeitslosigkeit mit ${vwlZahl(Math.abs(r.steigung), 2)} Prozentpunkten weniger Inflation einher – so, wie die Phillips-Kurve es erwartet.` : 'Die Gerade steigt – der klassische Zusammenhang ist in diesen Daten nicht zu sehen (z. B. wegen Angebotsschocks wie der Energiekrise).'} R² zeigt, wie gut die Gerade die Punkte erklärt (0 = gar nicht, 1 = perfekt). Ein Punkt je Jahr.` : '';
  } else { leerHinweis('vwl-d-phillips'); $('vwl-phillips-text').textContent = ''; }

  // Okun-Gesetz
  const ok = okunPunkte(vwlSerie('bip', land, 'CLV_PCH_SM'), alq);
  const okunPunkteGefiltert = okunOhneCorona ? ok.punkte.filter((p) => !/^202[01]/.test(p.t)) : ok.punkte;
  const okReg = regression(okunPunkteGefiltert.map((p) => [p.x, p.y]));
  $('vwl-okun-corona').checked = okunOhneCorona;
  if (okunPunkteGefiltert.length >= 3) {
    zeichneStreudiagramm($('vwl-d-okun'), { punkte: okunPunkteGefiltert, regression: okReg, xTitel: 'BIP-Wachstum ggü. Vorjahr (%)', yTitel: 'Veränderung Arbeitslosenquote (Pp.)', hervorheben: 8, titel: `Okunsches Gesetz ${name}` });
    $('vwl-okun-text').textContent = okReg ? `Okun-Koeffizient: ${vwlZahl(okReg.steigung, 2)}. Jeder Prozentpunkt mehr Wachstum senkte die Arbeitslosenquote im Schnitt um ${vwlZahl(Math.abs(okReg.steigung), 2)} Prozentpunkte. ${okReg.steigung < 0 && -okReg.achse / okReg.steigung > 0 ? `Damit die Arbeitslosigkeit gleich bleibt, braucht es rund ${vwlProzent(-okReg.achse / okReg.steigung)} Wachstum.` : okReg.steigung < 0 ? 'Laut Trendgerade sinkt die Arbeitslosigkeit hier schon bei 0 % Wachstum – ein Hinweis auf andere Einflüsse wie den demografischen Wandel (weniger Erwerbspersonen).' : ''} (R² = ${vwlZahl(okReg.r2, 2)}; ein Punkt je Quartal.) In Deutschland ist der Zusammenhang wegen Kurzarbeit und Arbeitszeitkonten schwächer als in Spanien.` : '';
  } else { leerHinweis('vwl-d-okun'); $('vwl-okun-text').textContent = ''; }

  // Produktionslücke
  const luecke = produktionsluecke(vwlSerie('bip', land, 'CLV_PCH_PRE'));
  vwlBalkenFarbig('vwl-d-luecke', luecke, 'Produktionslücke (in % des Trend-BIP)');

  // Taylor-Regel (Euroraum, da die EZB für den ganzen Euroraum entscheidet)
  const tw = vwlE().taylor;
  for (const [id, feld] of [['vwl-taylor-rstern', 'rStern'], ['vwl-taylor-a', 'gewichtInflation'], ['vwl-taylor-b', 'gewichtLuecke']]) {
    if (document.activeElement !== $(id)) $(id).value = String(tw[feld]).replace('.', ',');
  }
  const inflEA = quartalsSchnitt(vwlSerie('preise', 'EA', 'TOTAL'));
  const lueckeEA = produktionsluecke(vwlSerie('bip', 'EA', 'CLV_PCH_PRE'));
  const dfrQ = quartalsSchnitt(vwlSerie('leitzins', 'DFR'));
  const taylor = { t: [], v: [] };
  if (inflEA && lueckeEA) {
    lueckeEA.t.forEach((t, i) => {
      const pi = wertVor(inflEA, t, 0);
      const z = taylorZins({ inflation: pi, luecke: lueckeEA.v[i], rStern: tw.rStern, a: tw.gewichtInflation, b: tw.gewichtLuecke });
      if (istWert(z)) { taylor.t.push(t); taylor.v.push(z); }
    });
  }
  vwlLinien('vwl-d-taylor', [
    { name: 'Zins nach Taylor-Regel', serie: taylor.t.length ? taylor : null, farbe: 'var(--serie-2)' },
    { name: 'EZB-Einlagesatz (Quartalsschnitt)', serie: dfrQ, farbe: 'var(--serie-1)' },
  ], { titel: 'Taylor-Regel für den Euroraum' });
  if (taylor.t.length) {
    const t = taylor.t[taylor.t.length - 1];
    const pi = wertVor(inflEA, t, 0), gap = lueckeEA.v[lueckeEA.v.length - 1], ist = wertVor(dfrQ, t, 0);
    const soll = taylor.v[taylor.v.length - 1];
    tabelle('vwl-taylor-tabelle', ['Bestandteil', 'Wert'], [
      ['Neutraler Realzins r*', vwlProzent(tw.rStern, 2)],
      [`Inflation Euroraum (${periodeLang(t)})`, vwlProzent(pi, 2)],
      [`+ ${vwlZahl(tw.gewichtInflation, 2)} × (Inflation − 2 %)`, vwlMitVorzeichen(tw.gewichtInflation * (pi - 2), 2, ' Pp.')],
      [`+ ${vwlZahl(tw.gewichtLuecke, 2)} × Produktionslücke (${vwlMitVorzeichen(gap, 2)})`, vwlMitVorzeichen(tw.gewichtLuecke * gap, 2, ' Pp.')],
      ['= Zins nach Taylor-Regel', vwlProzent(soll, 2)],
      ['Tatsächlicher Einlagesatz (Quartalsschnitt)', istWert(ist) ? vwlProzent(ist, 2) : '–'],
      ['Abstand (tatsächlich − Taylor)', istWert(ist) ? vwlPunkte(ist - soll, 2) : '–'],
    ].map(([a, b], i) => el('tr', { class: i === 4 ? 'zeile-summe' : '' }, [zelle(a, 'umbruch'), zelle(b, 'zahl')])), [1]);
    $('vwl-taylor-text').textContent = istWert(ist) ? (ist < soll - 0.5 ? 'Der tatsächliche Zins liegt unter dem Taylor-Zins: Die Geldpolitik ist nach dieser Regel eher locker (expansiv).' : ist > soll + 0.5 ? 'Der tatsächliche Zins liegt über dem Taylor-Zins: Die Geldpolitik ist nach dieser Regel eher straff (restriktiv).' : 'Der tatsächliche Zins liegt nahe am Taylor-Zins.') + ' Die Produktionslücke ist eine Schätzung mit dem HP-Filter und am aktuellen Rand unsicher.' : '';
  } else { $('vwl-taylor-tabelle').replaceChildren(); $('vwl-taylor-text').textContent = ''; }

  // Misery-Index
  const misery = (code) => {
    const { t, werte } = richteAus([vwlSerie('arbeitslosigkeit', code), vwlSerie('preise', code, 'TOTAL')]);
    const s = { t: [], v: [] };
    t.forEach((p, i) => { if (istWert(werte[0][i]) && istWert(werte[1][i])) { s.t.push(p); s.v.push(werte[0][i] + werte[1][i]); } });
    return s.t.length ? s : null;
  };
  vwlLinien('vwl-d-misery', [
    { name: name, serie: misery(land), farbe: 'var(--serie-1)' },
    { name: landName(vergleichsLand()), serie: misery(vergleichsLand()), farbe: 'var(--serie-neutral)', gestrichelt: true },
  ], { format: { achse: (v) => vwlZahl(v, 0), wert: (v) => vwlZahl(v, 1) }, titel: 'Misery-Index (Arbeitslosenquote + Inflation)' });
}

// Einzelne Balkenreihe, positiv blau, negativ rot
function vwlBalkenFarbig(id, serie, titel) {
  const teil = schneideAb(serie, zeitraumStart(vwlE().zeitraum));
  if (!teil) { leerHinweis(id); return; }
  zeichneDiagramm($(id), {
    art: 'balken', titel, format: { achse: PROZENT_FORMAT.achse, wert: (v) => vwlMitVorzeichen(v, 2) }, beschriftungen: teil.t.map(periodeKurz),
    serien: [{ name: titel, werte: teil.v, farbe: (v) => (v >= 0 ? 'var(--pos)' : 'var(--neg)') }],
  });
}

// ---------------------------------------------------------------------
// Reiter: Markt- und Unternehmensanalyse
// ---------------------------------------------------------------------
const alleWerte = () => daten.watchlists.flatMap((l) => l.werte.map((w) => ({ ...w, liste: l.name })));

function fuelleZielAuswahl() {
  const auswahl = $('vwl-ziel');
  const gruppen = [];
  for (const g of ['Anlageklassen', 'Branchen']) {
    gruppen.push(el('optgroup', { label: g }, ANLAGEZIELE.filter((z) => z.gruppe === g).map((z) => el('option', { value: z.id, text: z.name }))));
  }
  gruppen.push(el('optgroup', { label: 'Länder' }, Object.entries(VWL_LAENDER).map(([code, n]) => el('option', { value: `land:${code}`, text: `Länderanalyse ${n}` }))));
  const werte = alleWerte();
  if (werte.length) gruppen.push(el('optgroup', { label: 'Deine Watchlists' }, werte.map((w) => el('option', { value: `wert:${w.id}`, text: `${w.name} (${WERT_ART_NAMEN[w.art]}, ${w.liste})` }))));
  auswahl.replaceChildren(...gruppen);
  const gueltig = [...auswahl.options].some((o) => o.value === vwlE().ziel);
  auswahl.value = gueltig ? vwlE().ziel : 'aktien';
  return auswahl.value;
}

// Standard-Zuordnung eines Watchlist-Werts zu Branche und Land
function zuordnungFuer(wert) {
  const gespeichert = vwlE().zuordnung[wert.id] || {};
  let branche = gespeichert.branche || '';
  if (!branche) {
    const profil = wert.fundamentalSymbol ? gespeicherteFundamentaldaten(wert.fundamentalSymbol) : null;
    const sektor = profil && profil.profil && profil.profil.sektor ? profil.profil.sektor.toUpperCase() : '';
    branche = SEKTOR_ZUORDNUNG[sektor] || (wert.art === 'etf' ? 'aktien' : wert.art === 'rohstoff' && /gold/i.test(wert.name) ? 'gold' : wert.art === 'aktie' ? 'industrie' : '');
  }
  const land = gespeichert.land || BOERSE_LAND[wert.boerse] || 'EA';
  return { branche, land, geraten: !gespeichert.branche };
}

function faktorTabelle(faktoren) {
  if (!faktoren.length) return el('p', { class: 'leer', text: 'Für diesen Bereich liegen noch keine Daten vor.' });
  return el('div', { class: 'tabelle-huelle' }, el('table', { class: 'tabelle' }, [
    el('thead', {}, el('tr', {}, ['Faktor', 'Wert', 'Einschätzung', 'Begründung', 'Stand'].map((t) => el('th', { text: t })))),
    el('tbody', {}, faktoren.map((f) => el('tr', {}, [zelle(f.name, 'umbruch'), zelle(f.wert), zelle(richtungMarke(f.richtung)), zelle(f.text, 'umbruch leise'), zelle(f.stand, 'leise')]))),
  ]));
}

function urteilsBox(titel, b, zusatz = '') {
  return el('div', { class: `urteil tipp tipp-${b.stufe}` }, [
    el('strong', { text: `${titel}: ${b.urteil}` }),
    el('p', { text: `${b.positiv} Faktoren mit Rückenwind, ${b.negativ} mit Gegenwind, ${b.neutral} neutral. ${zusatz}Feste Faustregeln auf Basis öffentlicher Daten – keine Anlageberatung und keine Vorhersage.` }),
  ]);
}

function chancenRisiken(faktoren) {
  const liste = (richtung) => {
    const f = faktoren.filter((x) => x.richtung === richtung);
    return f.length ? el('ul', { class: 'aufzaehlung' }, f.map((x) => el('li', {}, [el('strong', { text: `${x.name}: ` }), x.text]))) : el('p', { class: 'leer', text: 'Keine.' });
  };
  return el('div', { class: 'zweispaltig' }, [
    el('section', { class: 'karte' }, [el('h2', { text: 'Rückenwind (Chancen)' }), liste('positiv')]),
    el('section', { class: 'karte' }, [el('h2', { text: 'Gegenwind (Risiken)' }), liste('negativ')]),
  ]);
}

function steckbriefKarte(ziel, land) {
  return el('section', { class: 'karte' }, [
    el('h2', { text: `Steckbrief: ${ziel.name}${land && ziel.id !== 'land' ? ` – ${landName(land)}` : ''}` }),
    ziel.beschreibung ? el('p', { text: ziel.beschreibung }) : null,
    el('h3', { text: 'So wirkt die Volkswirtschaft darauf' }),
    el('p', { class: 'hinweis', text: ziel.theorie }),
    el('h3', { text: 'Worauf du achten solltest' }),
    el('ul', { class: 'aufzaehlung' }, ziel.hinweise.map((h) => el('li', { text: h }))),
  ]);
}

function zeigeVwlAnalyse() {
  const wahl = fuelleZielAuswahl();
  const ziel = $('vwl-analyse');
  const [art, wertId] = wahl.includes(':') ? wahl.split(':') : [null, null];
  $('vwl-zuordnung').hidden = art !== 'wert';
  $('vwl-land-hinweis').hidden = art === 'land' || art === 'wert';

  if (art === 'wert') zeigeWertAnalyse(ziel, alleWerte().find((w) => w.id === wertId));
  else {
    const land = art === 'land' ? wertId : vwlE().land;
    const b = bewerteAnlageziel(art === 'land' ? 'land' : wahl, vwlLage(land));
    ziel.replaceChildren(
      urteilsBox(art === 'land' ? `Länderanalyse ${landName(land)}` : `${b.ziel.name} (${landName(land)})`, b),
      el('section', { class: 'karte' }, [el('h2', { text: 'Die Faktoren im Einzelnen' }), faktorTabelle(b.faktoren)]),
      chancenRisiken(b.faktoren),
      steckbriefKarte(b.ziel, land),
    );
  }

  // Marktanalyse auf einen Blick
  const land = vwlE().land, lage = vwlLage(land);
  $('vwl-markt-titel').textContent = `Marktanalyse auf einen Blick – ${landName(land)}`;
  tabelle('vwl-markt-tabelle', ['Markt / Branche', 'Art', 'Rückenwind', 'Gegenwind', 'Neutral', 'Gesamtbild'], ANLAGEZIELE.map((z) => {
    const b = bewerteAnlageziel(z.id, lage);
    const richtung = b.stufe === 'gut' ? 'positiv' : b.stufe === 'warnung' ? 'negativ' : 'neutral';
    const tr = el('tr', { class: `klickbar${z.id === wahl ? ' zeile-aktiv' : ''}`, tabindex: '0', title: 'Genauer ansehen' }, [
      zelle(z.name), zelle(z.gruppe === 'Branchen' ? 'Branche' : 'Anlageklasse', 'leise'), zelle(String(b.positiv), 'zahl'), zelle(String(b.negativ), 'zahl'), zelle(String(b.neutral), 'zahl'),
      zelle([richtungMarke(richtung), el('span', { class: 'leise', text: ` ${b.urteil}` })]),
    ]);
    const waehle = () => { setzeVwl((e) => { e.ziel = z.id; }); window.scrollTo(0, 0); };
    tr.addEventListener('click', waehle);
    tr.addEventListener('keydown', (e) => { if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); waehle(); } });
    return tr;
  }), [2, 3, 4]);
}

// Drei-Säulen-Analyse eines Watchlist-Werts (auch vom Investmentplan genutzt).
// laden = true: fehlende Kurse werden im Hintergrund angefordert.
function wertAnalyse(wert, zo = zuordnungFuer(wert), laden = true) {
  const saeulen = [];
  let markt = null;
  if (zo.branche) {
    markt = bewerteAnlageziel(zo.branche, vwlLage(zo.land));
    saeulen.push(['Markt und Branche', markt]);
  }
  const kd = kurseVon(wert);
  if (!kd && laden) ladeWert(wert);
  const signale = kd ? technischeSignale(kd.serie) : [];
  const risiko = kd && kd.serie.c.length > 20 ? risikoKennzahlen(kd.serie, { tageProJahr: tageProJahr(wert), risikofrei: inv().risikofrei }) : null;
  let kennzahlen = null, pio = null, altman = null;
  if (wert.art === 'aktie') {
    const { jahre, profil } = fundamentalDaten(wert);
    if (jahre.length) {
      const letztes = jahre[jahre.length - 1];
      const berichtW = letztes.waehrung || wert.waehrung;
      const kursRoh = kd ? kd.serie.c[kd.serie.c.length - 1] : null;
      const kurs = kursRoh === null ? null : umrechnen(kursRoh, wert.waehrung || berichtW, berichtW);
      kennzahlen = fundamentalKennzahlen(jahre, { kurs, aktien: profil && profil.aktien ? profil.aktien : letztes.aktien, marktkap: profil ? profil.marktkap : null });
      pio = piotroski(jahre);
      altman = altmanZ(letztes, kennzahlen ? kennzahlen.basis.marktkap : null);
    }
  }
  const u = bewerteUnternehmen({ kennzahlen, pio, altman, signale, risiko });
  const fund = wert.art === 'aktie' ? u.fundamental : null;
  if (fund) saeulen.push(['Unternehmen (Fundamentaldaten)', fund]);
  const tech = u.technisch;
  saeulen.push(['Kurs (technische Analyse)', tech]);

  // Gesamtbild aus den Säulen
  const mitDaten = saeulen.filter(([, b]) => b.faktoren.length);
  const plus = mitDaten.filter(([, b]) => b.stufe === 'gut').length, minus = mitDaten.filter(([, b]) => b.stufe === 'warnung').length;
  const gesamt = !mitDaten.length ? { stufe: 'hinweis', text: 'Noch keine Daten' } : plus > minus ? { stufe: 'gut', text: plus === mitDaten.length ? 'alle Bereiche mit Rückenwind' : 'überwiegend Rückenwind' } : minus > plus ? { stufe: 'warnung', text: minus === mitDaten.length ? 'alle Bereiche mit Gegenwind' : 'überwiegend Gegenwind' } : { stufe: 'hinweis', text: 'gemischtes Bild' };
  gesamt.mitDaten = mitDaten.length;
  return { zo, markt, fund, tech, saeulen, gesamt, kd, risiko, signale };
}

function zeigeWertAnalyse(ziel, wert) {
  if (!wert) { ziel.replaceChildren(el('p', { class: 'leer', text: 'Dieser Wert ist nicht mehr in deinen Watchlists.' })); return; }
  const zo = zuordnungFuer(wert);
  const brancheAuswahl = $('vwl-zuordnung-branche'), landAuswahl = $('vwl-zuordnung-land');
  brancheAuswahl.replaceChildren(el('option', { value: '', text: 'keine (nur Kurs und Unternehmen)' }), ...ANLAGEZIELE.map((z) => el('option', { value: z.id, text: z.name })));
  brancheAuswahl.value = zo.branche;
  if (!landAuswahl.options.length) for (const [code, n] of Object.entries(VWL_LAENDER)) landAuswahl.append(el('option', { value: code, text: n }));
  landAuswahl.value = zo.land;
  $('vwl-zuordnung-hinweis').textContent = zo.geraten ? 'Die Branche wurde automatisch geschätzt (aus dem Sektor der Fundamentaldaten bzw. der Art des Werts). Bitte prüfen und bei Bedarf ändern.' : '';

  const { markt, fund, tech, saeulen, gesamt, kd } = wertAnalyse(wert, zo);
  const teile = [];
  teile.push(el('div', { class: `urteil tipp tipp-${gesamt.stufe}` }, [
    el('strong', { text: `${wert.name}: ${gesamt.text}` }),
    el('p', { text: `${saeulen.map(([n, b]) => `${n}: ${b.faktoren.length ? b.urteil : 'keine Daten'}`).join(' · ')}. Feste Faustregeln auf Basis öffentlicher Daten – keine Anlageberatung und keine Vorhersage.` }),
  ]));

  const saeulenKarte = (titel, b, extra = []) => el('section', { class: 'karte' }, [
    el('div', { class: 'karten-kopf' }, [el('h2', { text: titel }), b.faktoren.length ? el('span', {}, [richtungMarke(b.stufe === 'gut' ? 'positiv' : b.stufe === 'warnung' ? 'negativ' : 'neutral'), el('span', { class: 'leise', text: ` ${b.urteil}` })]) : null]),
    ...extra, faktorTabelle(b.faktoren),
  ]);
  if (markt) teile.push(saeulenKarte(`Markt und Branche: ${markt.ziel.name} (${landName(zo.land)})`, markt, [el('p', { class: 'hinweis', text: markt.ziel.theorie })]));
  else teile.push(el('section', { class: 'karte' }, [el('h2', { text: 'Markt und Branche' }), el('p', { class: 'hinweis', text: wert.art === 'krypto' ? 'Für Kryptowährungen gibt es keinen engen Zusammenhang mit Konjunkturdaten. Am ehesten wirken Zinsen und Liquidität (Geldmenge) – siehe Reiter „Geld & Zinsen“.' : 'Ordne den Wert oben einer Branche oder Anlageklasse zu, um die passenden Wirtschaftsdaten einzubeziehen.' })]));

  if (wert.art === 'aktie') {
    const knopf = el('button', { type: 'button', class: 'knopf-klein', text: 'Fundamentalanalyse öffnen' });
    knopf.addEventListener('click', () => { inv().wertId = wert.id; const l = daten.watchlists.find((x) => x.werte.some((w) => w.id === wert.id)); if (l) inv().listeId = l.id; speichere(); location.hash = '#/investieren/fundamental'; });
    teile.push(saeulenKarte('Unternehmen (Fundamentaldaten)', fund, fund.faktoren.length ? [knopf] : [
      el('p', { class: 'hinweis', text: 'Noch keine Fundamentaldaten. Lade sie im Bereich Investieren → Fundamentalanalyse (US-Unternehmen über Alpha Vantage) oder trage die Zahlen aus dem Geschäftsbericht selbst ein.' }), knopf]));
  }
  const knopfT = el('button', { type: 'button', class: 'knopf-klein', text: 'Technische Analyse öffnen' });
  knopfT.addEventListener('click', () => { inv().wertId = wert.id; const l = daten.watchlists.find((x) => x.werte.some((w) => w.id === wert.id)); if (l) inv().listeId = l.id; speichere(); location.hash = '#/investieren/technisch'; });
  teile.push(saeulenKarte('Kurs (technische Analyse)', tech, kd ? [el('p', { class: 'kleingedrucktes', text: `Letzter Kurs ${kursText(kd.serie.c[kd.serie.c.length - 1])} ${wert.waehrung} vom ${datumKurz(kd.serie.t[kd.serie.t.length - 1])}.` }), knopfT] : [ladeHinweis(wert), knopfT]));

  const alleFaktoren = saeulen.flatMap(([, b]) => b.faktoren);
  teile.push(chancenRisiken(alleFaktoren));
  if (markt) teile.push(steckbriefKarte(markt.ziel, zo.land));
  ziel.replaceChildren(...teile);
}

// ---------------------------------------------------------------------
// Reiter: Daten
// ---------------------------------------------------------------------
function zeigeVwlDatenstatus() {
  $('vwl-aktiv').checked = vwl.aktiv;
  $('vwl-jetzt').disabled = vwlLaeuft;
  $('vwl-jetzt').textContent = vwlLaeuft ? `Wird abgerufen (${vwlFortschritt.fertig} von ${vwlFortschritt.gesamt}) …` : 'Jetzt aktualisieren';
  const fehler = Object.keys(vwl.fehler).length;
  let symbol, stufe, text;
  if (vwlLaeuft) { symbol = '↻'; stufe = 'laeuft'; text = `Daten werden abgerufen: ${vwlFortschritt.fertig} von ${vwlFortschritt.gesamt} Datensätzen …`; }
  else if (!vwl.aktiv) { symbol = '–'; stufe = 'aus'; text = 'Automatische Aktualisierung ist ausgeschaltet. Es werden die zuletzt geladenen Werte angezeigt.'; }
  else if (!vwl.letzterVersuch) { symbol = '–'; stufe = 'aus'; text = 'Noch nicht abgerufen.'; }
  else if (fehler === VWL_QUELLEN.length) { symbol = '!'; stufe = 'warnung'; text = `Letzter Versuch ${zeitpunktText(vwl.letzterVersuch)} fehlgeschlagen. Es werden die zuletzt geladenen Werte angezeigt.`; }
  else if (fehler) { symbol = '!'; stufe = 'warnung'; text = `Zuletzt geprüft: ${zeitpunktText(vwl.letzterVersuch)}. ${fehler} von ${VWL_QUELLEN.length} Datensätzen waren nicht erreichbar – dort werden ältere Werte angezeigt. Die App versucht es nach 10 Minuten erneut.`; }
  else { symbol = '✓'; stufe = 'gut'; text = `Zuletzt geprüft: ${zeitpunktText(vwl.letzterVersuch)}. Die App fragt automatisch höchstens einmal pro Stunde nach.`; }
  $('vwl-status').className = `live-status live-${stufe}`;
  $('vwl-status').replaceChildren(el('span', { class: 'live-symbol', text: symbol }), el('span', { text }));

  tabelle('vwl-quellen', ['Datensatz', 'Anbieter', 'Erscheint', 'Neuester Wert', 'Abgerufen', 'Status'], VWL_QUELLEN.map((q) => {
    const ds = vwl.daten[q.id];
    const st = vwlStand(q.id);
    const status = vwl.fehler[q.id] ? el('span', { class: 'negativ', text: `Fehler: ${vwl.fehler[q.id]}` }) : ds ? el('span', { text: '✓ aktuell' }) : el('span', { class: 'leise', text: 'noch nicht geladen' });
    return el('tr', {}, [
      zelle(q.name, 'umbruch'),
      zelle([el('a', { href: vwlQuellenLink(q), target: '_blank', rel: 'noopener noreferrer', text: q.anbieter })]),
      zelle(q.takt, 'leise'), zelle(st ? periodeLang(st) : '–'), zelle(ds && ds.abgerufen ? zeitpunktText(ds.abgerufen) : '–', 'leise'), zelle([status]),
    ]);
  }));
}

// ---------------------------------------------------------------------
// Hauptmenü-Kachel, Neuzeichnen und Start
// ---------------------------------------------------------------------
function zeigeMenueVwl() {
  const ziel = $('menue-vwl-bip');
  if (!ziel) return;
  const l = vwlLage(vwlE().land);
  $('menue-vwl-bip-titel').textContent = `Wachstum ${landName(vwlE().land)}`;
  ziel.textContent = l.bipVj ? vwlMitVorzeichen(l.bipVj.wert) : '–';
  ziel.className = l.bipVj ? vzKlasse(l.bipVj.wert) : '';
  $('menue-vwl-phase').textContent = l.phase ? l.phase.name.replace(/ \(.*\)$/, '') : '–';
}

function aktualisiereVwl() {
  const reiter = aktiverVwlReiter();
  if (!reiter) return;
  zeigeVwlSteuerleiste(reiter);
  if (reiter === 'ueberblick') zeigeVwlUeberblick();
  else if (reiter === 'konjunktur') zeigeVwlKonjunktur();
  else if (reiter === 'sektoren') zeigeVwlSektoren();
  else if (reiter === 'geld') zeigeVwlGeld();
  else if (reiter === 'modelle') zeigeVwlModelle();
  else if (reiter === 'mikro') zeigeVwlMikro();          // vwlmodelle.js
  else if (reiter === 'theorie') zeigeVwlTheorie();      // vwlmodelle.js
  else if (reiter === 'analyse') zeigeVwlAnalyse();
  else if (reiter === 'daten') zeigeVwlDatenstatus();
}

const leseKomma = (text) => { const x = Number(String(text).trim().replace(',', '.')); return Number.isFinite(x) ? x : null; };

function starteVwl() {
  $('vwl-land').addEventListener('change', () => setzeVwl((e) => { e.land = $('vwl-land').value; }));
  document.querySelectorAll('#vwl-zeitraum button').forEach((k) => k.addEventListener('click', () => setzeVwl((e) => { e.zeitraum = k.dataset.zeitraum; })));
  $('vwl-ziel').addEventListener('change', () => setzeVwl((e) => { e.ziel = $('vwl-ziel').value; }));
  const zuordnen = () => {
    const id = vwlE().ziel.split(':')[1];
    if (id) setzeVwl((e) => { e.zuordnung[id] = { branche: $('vwl-zuordnung-branche').value, land: $('vwl-zuordnung-land').value }; });
  };
  $('vwl-zuordnung-branche').addEventListener('change', zuordnen);
  $('vwl-zuordnung-land').addEventListener('change', zuordnen);
  $('vwl-okun-corona').addEventListener('change', (e) => { okunOhneCorona = e.target.checked; aktualisiereVwl(); });
  for (const [id, feld] of [['vwl-taylor-rstern', 'rStern'], ['vwl-taylor-a', 'gewichtInflation'], ['vwl-taylor-b', 'gewichtLuecke']]) {
    $(id).addEventListener('change', () => {
      const x = leseKomma($(id).value);
      if (x !== null && x >= -5 && x <= 10) setzeVwl((e) => { e.taylor[feld] = x; });
      else $(id).value = String(vwlE().taylor[feld]).replace('.', ',');
    });
  }
  starteVwlModelle();   // vwlmodelle.js
  $('vwl-aktiv').addEventListener('change', (e) => setzeVwlAktiv(e.target.checked));
  $('vwl-jetzt').addEventListener('click', () => holeVwlDaten(true));

  // Nach neuen Daten bzw. geladenen Kursen neu zeichnen
  vwlBeobachter.add(() => { aktualisiereVwl(); zeigeMenueVwl(); });
  abrufBeobachter.add(() => { if (aktiverVwlReiter() === 'analyse') { clearTimeout(vwlKursZeitgeber); vwlKursZeitgeber = setTimeout(aktualisiereVwl, 300); } });
  starteVwlDaten();
}
