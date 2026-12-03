// =====================================================================
// Volkswirtschaft – Reiter „Märkte (Mikro)“ und „IS-LM & Co.“ (Anzeige)
//
// Rechnungen: vwlanalyse.js (mikroMarkt, marktModell, islmModell, asadModell, keynesKreuz).
// Reglerwerte sind nur vorübergehend (nicht gespeichert), der gewählte Markt wird gespeichert.
// =====================================================================

'use strict';

const vwlModellWerte = {
  markt: null,   // wird beim ersten Zeichnen mit den Elastizitäten des Markts gefüllt
  islm: { dG: 0, dT: 0, dM: 0, c: 0.6, b: 1.5, h: 4 },
  asad: { dD: 0, dS: 0, gamma: 0.3, phi: 1, pe: 2 },
  keynes: { c: 0.6, dG: 0, dI: 0 },
};
let vwlAktuellerMarkt = null;   // letztes Ergebnis von mikroMarkt (für die Regler)
const marktStandard = (m) => ({ id: m.id, ed: m.ed, es: m.es, nachfrage: 0, angebot: 0, steuer: 0, grenze: 'keine', grenzwert: 100 });

// Schieberegler mit Wertanzeige; beiAenderung zeichnet nur das eigene Modell neu
function vwlRegler(werte, feld, { label, min, max, schritt, format = (v) => vwlZahl(v, 1), hilfe = '' }, beiAenderung) {
  const ausgabe = el('output', { class: 'regler-wert', text: format(werte[feld]) });
  const regler = el('input', { type: 'range', min: String(min), max: String(max), step: String(schritt), value: String(werte[feld]), 'aria-label': label });
  regler.addEventListener('input', () => { werte[feld] = Number(regler.value); ausgabe.textContent = format(werte[feld]); beiAenderung(); });
  return el('label', { class: 'regler' }, [el('span', { class: 'regler-kopf' }, [el('span', { text: label }), ausgabe]), regler, hilfe ? el('span', { class: 'feld-hilfe', text: hilfe }) : null]);
}
const mitVz = (v, stellen = 1, einheit = ' %') => vwlMitVorzeichen(v, stellen, einheit);
const ergebnisListe = (ziel, zeilen) => $(ziel).replaceChildren(el('ul', { class: 'aufzaehlung modell-ergebnis' }, zeilen.filter(Boolean).map((z) => el('li', {}, z.replace(/\.\./g, '.')))));

// ---------------------------------------------------------------------
// Reiter: Märkte (Mikroökonomie)
// ---------------------------------------------------------------------
function zeigeVwlMikro() {
  const auswahl = $('vwl-markt');
  if (!auswahl.options.length) for (const m of MAERKTE) auswahl.append(el('option', { value: m.id, text: m.name }));
  const id = MAERKTE.some((m) => m.id === vwlE().markt) ? vwlE().markt : MAERKTE[0].id;
  auswahl.value = id;
  const land = vwlE().land;
  const r = mikroMarkt(land, id);
  const m = r.markt;
  if (!vwlModellWerte.markt || vwlModellWerte.markt.id !== id) vwlModellWerte.markt = marktStandard(m);

  $('vwl-markt-text').textContent = `${m.text} Menge: ${m.mengeName}.`;
  if (!r.daten) {
    $('vwl-markt-kacheln').replaceChildren(el('p', { class: 'leer', text: `Für ${landName(land)} gibt es (noch) keine Daten zu diesem Markt – sie werden automatisch geladen. Manche Reihen fehlen für einzelne Länder.` }));
    for (const z of ['vwl-d-markt-pfad', 'vwl-d-markt-zeit']) leerHinweis(z, 'Keine Daten.');
    $('vwl-markt-jahre').replaceChildren();
  } else {
    const a = r.aktuell;
    const k = [];
    if (a) {
      k.push(vwlKachel('Relativer Preis (12 Monate)', mitVz(a.dp), `ggü. den 12 Monaten davor · bis ${periodeLang(a.bis)}`, vzKlasse(a.dp)));
      k.push(vwlKachel('Menge (12 Monate)', mitVz(a.dq), 'Produktion bzw. realer Absatz', vzKlasse(a.dq)));
      k.push(vwlKachel('Diagnose', VERSCHIEBUNG[a.art].name, VERSCHIEBUNG[a.art].text));
    }
    if (r.nominal) k.push(vwlKachel('Preis nominal (ggü. Vorjahr)', mitVz(r.nominal.wert), `alle Güter: ${r.inflation ? vwlProzent(r.inflation.wert) : '–'} · ${periodeLang(r.nominal.t)}`));
    if (a) {
      const z = a.zerlegung;
      k.push(vwlKachel('Zerlegung (Modell)', `N ${mitVz(z.nachfrage)} · A ${mitVz(z.angebot)}`, `Verschiebung von Nachfrage (N) und Angebot (A), mit Elastizitäten ${vwlZahl(vwlModellWerte.markt.ed, 2)} / ${vwlZahl(vwlModellWerte.markt.es, 2)}`));
    }
    $('vwl-markt-kacheln').replaceChildren(...k);

    zeichneStreudiagramm($('vwl-d-markt-pfad'), { punkte: r.punkte, pfad: true, hervorheben: 3, xTitel: 'Menge (Index)', yTitel: 'Relativer Preis (Index)',
      xFormat: (v) => vwlZahl(v, 0), yFormat: (v) => vwlZahl(v, 0), titel: `Preis-Mengen-Pfad ${m.name}` });
    const zeilen = r.schritte.slice().reverse().map((s) => el('tr', {}, [
      zelle(s.jahr), zelle(mitVz(s.dp), 'zahl'), zelle(mitVz(s.dq), 'zahl'), zelle(s.art ? VERSCHIEBUNG[s.art].name : '–'),
      zelle(mitVz(s.zerlegung.nachfrage), 'zahl'), zelle(mitVz(s.zerlegung.angebot), 'zahl'), zelle(istWert(s.bogen) ? vwlZahl(s.bogen, 2) : '–', 'zahl'),
    ]));
    $('vwl-markt-jahre').replaceChildren(
      el('thead', {}, el('tr', {}, ['Jahr', 'Rel. Preis', 'Menge', 'Diagnose', 'Verschiebung Nachfrage', 'Verschiebung Angebot', 'Menge ÷ Preis'].map((t, i) => el('th', { class: [1, 2, 4, 5, 6].includes(i) ? 'zahl' : '', text: t })))),
      el('tbody', {}, zeilen),
    );
    vwlLinien('vwl-d-markt-zeit', [
      { name: 'Relativer Preis (Index)', serie: r.relPreis, farbe: 'var(--serie-1)' },
      { name: 'Menge (Index 2021 = 100)', serie: r.menge, farbe: 'var(--serie-2)' },
    ], { format: zahlFormat(1), nullEinschliessen: false, titel: `${m.name}: Preis und Menge` });
  }
  zeigeMarktModell(r);
}

function zeigeMarktModell(r) {
  vwlAktuellerMarkt = r;
  const w = vwlModellWerte.markt;
  const behaelter = $('vwl-markt-regler');
  if (behaelter.dataset.markt !== w.id) {
    behaelter.dataset.markt = w.id;
    const neu = () => zeigeMarktModell(vwlAktuellerMarkt);
    const grenze = el('select', {}, [['keine', 'Keine Preisgrenze'], ['hoechst', 'Höchstpreis'], ['mindest', 'Mindestpreis']].map(([v, t]) => el('option', { value: v, text: t })));
    grenze.value = w.grenze;
    grenze.addEventListener('change', () => { w.grenze = grenze.value; neu(); });
    behaelter.replaceChildren(
      vwlRegler(w, 'nachfrage', { label: 'Nachfrage verschieben', min: -30, max: 30, schritt: 1, format: (v) => mitVz(v, 0), hilfe: 'z. B. mehr Einkommen, Mode, Bevölkerung' }, neu),
      vwlRegler(w, 'angebot', { label: 'Angebot verschieben', min: -30, max: 30, schritt: 1, format: (v) => mitVz(v, 0), hilfe: 'z. B. Kosten, Technik, Zahl der Anbieter' }, neu),
      vwlRegler(w, 'steuer', { label: 'Mengensteuer (% des Ausgangspreises)', min: 0, max: 40, schritt: 1, format: (v) => `${v} %` }, neu),
      vwlRegler(w, 'ed', { label: 'Preiselastizität der Nachfrage', min: -3, max: -0.05, schritt: 0.05, format: (v) => vwlZahl(v, 2), hilfe: 'Annahme; −0,2 = sehr unelastisch, −1,5 = elastisch' }, neu),
      vwlRegler(w, 'es', { label: 'Preiselastizität des Angebots', min: 0.05, max: 3, schritt: 0.05, format: (v) => vwlZahl(v, 2) }, neu),
      el('label', {}, ['Preisgrenze', grenze]),
      vwlRegler(w, 'grenzwert', { label: 'Preisgrenze bei (Index)', min: 50, max: 150, schritt: 1, format: (v) => vwlZahl(v, 0) }, neu),
    );
  }
  const e = marktModell({ ed: w.ed, es: w.es, nachfrage: w.nachfrage, angebot: w.angebot, steuer: w.steuer,
    hoechstpreis: w.grenze === 'hoechst' ? w.grenzwert : null, mindestpreis: w.grenze === 'mindest' ? w.grenzwert : null });
  const basis = marktModell({ ed: w.ed, es: w.es });
  const verschoben = w.nachfrage || w.angebot;
  const nachfragePunkte = (mm) => [[mm.qd(0), 0], [mm.qd(400), 400]];
  const angebotPunkte = (mm, mitSteuer) => { const t = mitSteuer ? mm.t : 0; return [[mm.qs(-400), -400 + t], [mm.qs(400), 400 + t]]; };
  const kurven = [];
  if (verschoben) kurven.push({ name: 'Ausgangskurven', punkte: nachfragePunkte(basis), farbe: 'var(--serie-neutral)', gestrichelt: true }, { punkte: angebotPunkte(basis, false), farbe: 'var(--serie-neutral)', gestrichelt: true });
  kurven.push({ name: 'Nachfrage', punkte: nachfragePunkte(e), farbe: 'var(--serie-1)', beschriftung: 'N' });
  kurven.push({ name: 'Angebot', punkte: angebotPunkte(e, false), farbe: 'var(--serie-2)', beschriftung: 'A' });
  if (e.t) kurven.push({ name: 'Angebot inkl. Steuer', punkte: angebotPunkte(e, true), farbe: 'var(--serie-3)', gestrichelt: true, beschriftung: 'A + Steuer' });
  if (w.grenze !== 'keine') kurven.push({ name: w.grenze === 'hoechst' ? 'Höchstpreis' : 'Mindestpreis', punkte: [[0, w.grenzwert], [400, w.grenzwert]], farbe: 'var(--text-leise)', gestrichelt: true });
  const q = e.q;
  const prPunkte = [[0, e.pp], [q, e.pp], [q, e.pAngebot(q)], ...(e.c > 0 && e.c < q ? [[e.c, 0], [0, 0]] : [[0, e.pAngebot(0)]])];
  const flaechen = [
    { name: 'Konsumentenrente', punkte: [[0, Math.min(e.pNachfrage(0), 1000)], [q, e.pNachfrage(q)], [q, e.p], [0, e.p]], farbe: 'var(--serie-1)' },
    { name: 'Produzentenrente', punkte: prPunkte, farbe: 'var(--serie-2)' },
  ];
  if (e.t) flaechen.push({ name: 'Steuereinnahmen', punkte: [[0, e.p], [q, e.p], [q, e.pp], [0, e.pp]], farbe: 'var(--serie-3)' });
  const marken = [{ x: q, y: e.p, text: `Markt (${vwlZahl(q, 0)} | ${vwlZahl(e.p, 0)})`, farbe: 'var(--text)' }];
  if (verschoben || e.t || e.bindend) marken.push({ x: 100, y: 100, text: 'Ausgang', farbe: 'var(--serie-neutral)', hilfslinien: false, unten: true });
  zeichneModell($('vwl-d-markt-modell'), { kurven, flaechen, marken, xBereich: [0, 200], yBereich: [0, 200], xTitel: 'Menge (Index)', yTitel: 'Preis (Index)',
    xFormat: (v) => vwlZahl(v, 0), yFormat: (v) => vwlZahl(v, 0), titel: `Marktmodell ${r.markt.name}` });

  const z = [];
  z.push(`Gleichgewicht: Preis ${vwlZahl(e.p, 1)} (${mitVz(e.p - 100)}), Menge ${vwlZahl(q, 1)} (${mitVz(q - 100)}).`);
  if (e.t) z.push(`Steuer ${vwlZahl(e.t, 0)} Punkte je Einheit: Käufer zahlen ${vwlZahl(e.p, 1)}, Anbieter erhalten ${vwlZahl(e.pp, 1)}.${e.traglastVerbraucher !== null ? ` Die Käufer tragen ${vwlZahl(e.traglastVerbraucher * 100, 0)} % der Steuer, die Anbieter ${vwlZahl((1 - e.traglastVerbraucher) * 100, 0)} % – die weniger elastische Seite trägt mehr (Steuerinzidenz).` : ''}`);
  if (e.bindend === 'hoechst') z.push(`Der Höchstpreis liegt unter dem Gleichgewicht: Es fehlen ${vwlZahl(e.knappheit, 1)} Mengeneinheiten (Knappheit, Warteschlangen, Schwarzmarkt).`);
  if (e.bindend === 'mindest') z.push(`Der Mindestpreis liegt über dem Gleichgewicht: ${vwlZahl(e.ueberschuss, 1)} Mengeneinheiten finden keine Käufer (Angebotsüberschuss).`);
  if (w.grenze !== 'keine' && !e.bindend) z.push('Die Preisgrenze ist nicht bindend – der Marktpreis liegt ohnehin auf der erlaubten Seite.');
  const proz = (neu, alt) => (alt ? ` (${mitVz((neu / alt - 1) * 100, 0)})` : '');
  z.push(`Konsumentenrente ${vwlZahl(e.kr, 0)}${proz(e.kr, basis.kr)}, Produzentenrente ${vwlZahl(e.pr, 0)}${proz(e.pr, basis.pr)}${e.t ? `, Steuereinnahmen ${vwlZahl(e.einnahmen, 0)}` : ''} (Flächen in Index-Punkten; Klammer: Veränderung ggü. der Ausgangslage).${e.verlust > 0.5 ? ` Wohlfahrtsverlust (Harberger-Dreieck): ${vwlZahl(e.verlust, 0)} – so viel gegenseitig vorteilhafter Handel findet nicht mehr statt.` : ''}`);
  ergebnisListe('vwl-markt-ergebnis', z);
  $('vwl-markt-daten').disabled = !(r.daten && r.aktuell);
}

function marktNachspielen() {
  const r = mikroMarkt(vwlE().land, vwlE().markt);
  if (!r.aktuell) return;
  const w = vwlModellWerte.markt;
  const z = zerlegeMarkt(r.aktuell.dp, r.aktuell.dq, w.ed, w.es);
  Object.assign(w, { nachfrage: Math.round(z.nachfrage), angebot: Math.round(z.angebot), steuer: 0, grenze: 'keine' });
  $('vwl-markt-regler').dataset.markt = '';   // Regler mit neuen Werten neu aufbauen
  zeigeMarktModell(r);
}

// ---------------------------------------------------------------------
// Reiter: IS-LM & Co.
// ---------------------------------------------------------------------
function zeigeVwlTheorie() {
  const lage = vwlLage(vwlE().land);
  zeigeIslm(lage);
  zeigeAsad(lage);
  zeigeKeynes();
}

function zeigeIslm(lage) {
  const w = vwlModellWerte.islm;
  const i0 = lage.rendite ? lage.rendite.wert : 2.5;
  const regler = $('vwl-islm-regler');
  if (!regler.childElementCount) {
    const neu = () => zeigeIslm(vwlLage(vwlE().land));
    regler.append(
      vwlRegler(w, 'dG', { label: 'Staatsausgaben ändern (ΔG)', min: -10, max: 10, schritt: 1, format: (v) => mitVz(v, 0, '') }, neu),
      vwlRegler(w, 'dT', { label: 'Steuern ändern (ΔT)', min: -10, max: 10, schritt: 1, format: (v) => mitVz(v, 0, '') }, neu),
      vwlRegler(w, 'dM', { label: 'Geldmenge ändern (%)', min: -30, max: 30, schritt: 1, format: (v) => mitVz(v, 0) }, neu),
      vwlRegler(w, 'c', { label: 'Konsumneigung c', min: 0.3, max: 0.9, schritt: 0.05, format: (v) => vwlZahl(v, 2) }, neu),
      vwlRegler(w, 'b', { label: 'Zinsempfindlichkeit der Investitionen', min: 0.2, max: 5, schritt: 0.1, format: (v) => vwlZahl(v, 1), hilfe: 'klein = steile IS-Kurve' }, neu),
      vwlRegler(w, 'h', { label: 'Zinsempfindlichkeit der Geldnachfrage', min: 0.5, max: 30, schritt: 0.5, format: (v) => vwlZahl(v, 1), hilfe: 'groß = flache LM-Kurve (Liquiditätsfalle)' }, neu),
    );
  }
  const e = islmModell({ i0, ...w });
  const ys = [70, 130];
  const kurven = [];
  const geaendert = w.dG || w.dT || w.dM;
  if (geaendert) kurven.push({ name: 'Ausgangslage', punkte: ys.map((y) => [y, e.isZins(y, e.G0, e.T0)]), farbe: 'var(--serie-neutral)', gestrichelt: true }, { punkte: ys.map((y) => [y, e.lmZins(y, e.M0)]), farbe: 'var(--serie-neutral)', gestrichelt: true });
  kurven.push({ name: 'IS-Kurve (Gütermarkt)', punkte: ys.map((y) => [y, e.isZins(y, e.G, e.T)]), farbe: 'var(--serie-1)', beschriftung: 'IS' });
  kurven.push({ name: 'LM-Kurve (Geldmarkt)', punkte: ys.map((y) => [y, e.lmZins(y, e.M)]), farbe: 'var(--serie-2)', beschriftung: 'LM' });
  const marken = [{ x: e.neu.y, y: e.neu.i, text: geaendert ? 'neues Gleichgewicht' : 'Gleichgewicht heute', farbe: 'var(--text)' }];
  if (geaendert) marken.push({ x: e.alt.y, y: e.alt.i, text: 'vorher', farbe: 'var(--serie-neutral)', hilfslinien: false, unten: true });
  const zinsen = [e.alt.i, e.neu.i];
  zeichneModell($('vwl-d-islm'), { kurven, marken, xBereich: [80, 120], yBereich: [Math.min(...zinsen) - 3, Math.max(...zinsen) + 3], xTitel: 'Einkommen / BIP (Index)', yTitel: 'Zins (%)',
    xFormat: (v) => vwlZahl(v, 0), yFormat: (v) => `${vwlZahl(v, 1)} %`, titel: 'IS-LM-Modell' });
  const dy = e.neu.y - e.alt.y, di = e.neu.i - e.alt.i;
  const z = [`Ausgangspunkt: Rendite 10-jähriger Staatsanleihen ${landName(vwlE().land)} ${vwlProzent(i0, 2)}${lage.rendite ? ` (${stand(lage.rendite)})` : ' (Annahme, Daten fehlen)'}, Einkommen = 100.`];
  if (geaendert) {
    z.push(`Ergebnis: Einkommen ${mitVz(dy, 1, ' Punkte')}, Zins ${vwlPunkte(di, 2)}.`);
    if (w.dG || w.dT) z.push(`Ohne Zinsreaktion (Keynes-Multiplikator 1 ÷ (1 − ${vwlZahl(w.c, 2)}) = ${vwlZahl(1 / (1 - w.c), 1)}) wären es ${mitVz(e.ohneZins, 1, ' Punkte')} gewesen. Der Zinsanstieg verdrängt private Investitionen (Crowding-out): ${vwlZahl(Math.abs(e.verdraengung), 1)} Punkte${w.dM ? ' (teilweise durch die Geldpolitik überlagert)' : ''}.`);
    if (w.dM > 0) z.push('Mehr Geld senkt den Zins und regt Investitionen an – die LM-Kurve verschiebt sich nach rechts. Ist die Geldnachfrage sehr zinsempfindlich (Liquiditätsfalle), verpufft das weitgehend.');
    if (w.dM < 0) z.push('Weniger Geld erhöht den Zins und bremst die Investitionen – die LM-Kurve verschiebt sich nach links.');
  } else z.push('Verschiebe einen Regler: Fiskalpolitik (Staatsausgaben, Steuern) bewegt die IS-Kurve, Geldpolitik (Geldmenge) die LM-Kurve.');
  z.push('Lehrbuchmodell mit festen Preisen und ohne Ausland – im Euroraum steuert die EZB eher den Zins als die Geldmenge.');
  ergebnisListe('vwl-islm-ergebnis', z);
}

function zeigeAsad(lage) {
  const w = vwlModellWerte.asad;
  const luecke = produktionsluecke(vwlSerie('bip', vwlE().land, 'CLV_PCH_PRE'));
  const xHeute = luecke ? luecke.v[luecke.v.length - 1] : 0;
  const piHeute = lage.inflation ? lage.inflation.wert : 2;
  const regler = $('vwl-asad-regler');
  if (!regler.childElementCount) {
    const neu = () => zeigeAsad(vwlLage(vwlE().land));
    regler.append(
      vwlRegler(w, 'dD', { label: 'Zusätzlicher Nachfrageschock', min: -5, max: 5, schritt: 0.5, format: (v) => mitVz(v, 1, ' Pp.'), hilfe: 'z. B. Konjunkturpaket (+) oder Kaufzurückhaltung (−)' }, neu),
      vwlRegler(w, 'dS', { label: 'Zusätzlicher Angebotsschock', min: -3, max: 3, schritt: 0.25, format: (v) => mitVz(v, 2, ' Pp.'), hilfe: 'z. B. Energiepreisschock (+)' }, neu),
      vwlRegler(w, 'pe', { label: 'Erwartete Inflation', min: 0, max: 6, schritt: 0.25, format: (v) => `${vwlZahl(v, 2)} %` }, neu),
      vwlRegler(w, 'gamma', { label: 'Steigung der AS-Kurve', min: 0.1, max: 1, schritt: 0.05, format: (v) => vwlZahl(v, 2) }, neu),
      vwlRegler(w, 'phi', { label: 'Reaktion der Notenbank (AD)', min: 0.2, max: 3, schritt: 0.1, format: (v) => vwlZahl(v, 1), hilfe: 'groß = flache AD-Kurve, stärkere Inflationsbekämpfung' }, neu),
    );
  }
  const eich = asadEichung({ x: xHeute, pi: piHeute, pe: w.pe, gamma: w.gamma, phi: w.phi });
  const e = asadModell({ pe: w.pe, gamma: w.gamma, phi: w.phi, d: eich.d + w.dD, s: eich.s + w.dS });
  const xs = [-8, 8];
  const alle = [piHeute, e.kurz.pi, e.lang.pi, 2];
  const kurven = [
    { name: 'AD (Nachfrage)', punkte: xs.map((x) => [x, e.ad(x)]), farbe: 'var(--serie-1)', beschriftung: 'AD' },
    { name: 'AS kurzfristig', punkte: xs.map((x) => [x, e.as(x)]), farbe: 'var(--serie-2)', beschriftung: 'AS' },
    { name: 'AS und AD mittelfristig', punkte: xs.map((x) => [x, e.as(x, e.lang.erwartung, e.lang.s)]), farbe: 'var(--serie-2)', gestrichelt: true },
    { punkte: xs.map((x) => [x, e.ad(x, e.dLang)]), farbe: 'var(--serie-1)', gestrichelt: true },
    { name: 'Anpassungspfad', punkte: e.pfad.map((p) => [p.x, p.pi]), farbe: 'var(--serie-3)' },
  ];
  const marken = [
    { x: xHeute, y: piHeute, text: 'heute (Daten)', farbe: 'var(--serie-neutral)', hilfslinien: false },
    { x: e.kurz.x, y: e.kurz.pi, text: 'kurzfristig', farbe: 'var(--text)' },
    { x: e.lang.x, y: e.lang.pi, text: 'mittelfristig', farbe: 'var(--serie-3)', hilfslinien: false, unten: true },
  ];
  zeichneModell($('vwl-d-asad'), { kurven, marken, senkrechte: [{ x: 0, text: 'Potenzial' }], xBereich: [-6, 6], yBereich: [Math.min(...alle) - 2, Math.max(...alle) + 2],
    xTitel: 'Produktionslücke (% des Potenzials)', yTitel: 'Inflation (%)', xFormat: (v) => vwlZahl(v, 0), yFormat: (v) => `${vwlZahl(v, 1)} %`, titel: 'AS-AD-Modell' });
  const z = [
    `Heute (${landName(vwlE().land)}): Inflation ${vwlProzent(piHeute)}${lage.inflation ? ` (${stand(lage.inflation)})` : ' (Annahme)'}, geschätzte Produktionslücke ${mitVz(xHeute)}${luecke ? ` (HP-Filter, ${periodeLang(luecke.t[luecke.t.length - 1])})` : ' (Annahme)'}.`,
    `Bei einer erwarteten Inflation von ${vwlProzent(w.pe, 2)} erklärt das Modell diese Lage mit einem Nachfrageschock von ${mitVz(eich.d, 1, ' Pp.')} und einem Angebotsschock von ${mitVz(eich.s, 2, ' Pp.')}.`,
  ];
  if (w.dD || w.dS) z.push(`Mit deinen zusätzlichen Schocks: kurzfristig Lücke ${mitVz(e.kurz.x)}, Inflation ${vwlProzent(e.kurz.pi)}.`);
  z.push(`Mittelfristig klingen die Schocks ab (hier jede Periode um die Hälfte), und die Erwartungen folgen der zuletzt beobachteten Inflation. Nach 12 Perioden: Lücke ${mitVz(e.lang.x)}, Inflation ${vwlProzent(e.lang.pi)} – die Wirtschaft kehrt zum Potenzial zurück, die Inflation nähert sich dem Ziel von 2 %. Wie schnell, hängt von der Notenbank (Reaktion) und der Steigung der AS-Kurve ab.`);
  ergebnisListe('vwl-asad-ergebnis', z);
}

function zeigeKeynes() {
  const w = vwlModellWerte.keynes;
  const regler = $('vwl-keynes-regler');
  if (!regler.childElementCount) {
    regler.append(
      vwlRegler(w, 'c', { label: 'Marginale Konsumneigung c', min: 0.3, max: 0.9, schritt: 0.05, format: (v) => vwlZahl(v, 2) }, zeigeKeynes),
      vwlRegler(w, 'dG', { label: 'Staatsausgaben ändern (ΔG)', min: -20, max: 20, schritt: 1, format: (v) => mitVz(v, 0, '') }, zeigeKeynes),
      vwlRegler(w, 'dI', { label: 'Investitionen ändern (ΔI)', min: -20, max: 20, schritt: 1, format: (v) => mitVz(v, 0, '') }, zeigeKeynes),
    );
  }
  const e = keynesKreuz(w);
  const xs = [0, 220];
  const geaendert = w.dG || w.dI;
  const kurven = [{ name: '45°-Linie (Produktion = Nachfrage)', punkte: xs.map((y) => [y, y]), farbe: 'var(--serie-neutral)' }];
  if (geaendert) kurven.push({ name: 'Nachfrage vorher', punkte: xs.map((y) => [y, e.z(y, e.autonom0)]), farbe: 'var(--serie-1)', gestrichelt: true });
  kurven.push({ name: 'Nachfrage Z', punkte: xs.map((y) => [y, e.z(y)]), farbe: 'var(--serie-1)', beschriftung: 'Z' });
  const marken = [{ x: e.y, y: e.y, text: `Y = ${vwlZahl(e.y, 1)}`, farbe: 'var(--text)' }];
  if (geaendert) marken.push({ x: 100, y: 100, text: 'vorher', farbe: 'var(--serie-neutral)', hilfslinien: false, unten: true });
  zeichneModell($('vwl-d-keynes'), { kurven, marken, xBereich: [0, 200], yBereich: [0, 200], xTitel: 'Einkommen Y', yTitel: 'Nachfrage Z',
    xFormat: (v) => vwlZahl(v, 0), yFormat: (v) => vwlZahl(v, 0), titel: 'Keynesianisches Kreuz' });
  ergebnisListe('vwl-keynes-ergebnis', [
    `Multiplikator: 1 ÷ (1 − ${vwlZahl(w.c, 2)}) = ${vwlZahl(e.multiplikator, 2)}.`,
    geaendert ? `Eine Änderung der Ausgaben um ${mitVz(w.dG + w.dI, 0, '')} verändert das Einkommen um ${mitVz(e.y - 100, 1, '')} – jeder ausgegebene Euro wird zum Einkommen eines anderen, der davon wieder ${vwlZahl(w.c * 100, 0)} % ausgibt.` : 'Verschiebe die Regler, um den Multiplikator zu sehen.',
    'Im IS-LM-Modell fällt die Wirkung kleiner aus, weil steigende Zinsen einen Teil verdrängen; in einer offenen Volkswirtschaft fließt zudem ein Teil über Importe ins Ausland.',
  ]);
}

function starteVwlModelle() {
  $('vwl-markt').addEventListener('change', () => setzeVwl((e) => { e.markt = $('vwl-markt').value; }));
  $('vwl-markt-daten').addEventListener('click', marktNachspielen);
  $('vwl-markt-zurueck').addEventListener('click', () => { vwlModellWerte.markt = null; $('vwl-markt-regler').dataset.markt = ''; aktualisiereVwl(); });
}
