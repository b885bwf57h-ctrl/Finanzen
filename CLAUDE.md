# Mein Finanzplaner – Projektinfos für Claude

## Über den Nutzer
- Programmier-Anfänger. **Immer auf Deutsch antworten** und Schritte einfach erklären
  (was gemacht wird, warum, und wie man es ausprobiert).
- Fachbegriffe kurz erklären, wenn sie das erste Mal auftauchen.

## Ziel der App
Browser-App zur privaten Finanzplanung – **ohne Kontoverbindung**, alles wird selbst eingetragen.
- **Hauptmenü** (Startseite) mit den Bereichen **Finanzstatus**, **Sparen** und **Investieren** sowie einer
  Platzhalter-Kachel „Weitere Bereiche“ für später.
- **Finanzstatus** (früher „Finanzübersicht“): einfache private **Bilanz** (Vermögen, Schulden,
  Nettovermögen), Einnahmen/Ausgaben/Cashflow, „wohin ist das Geld geflossen“, lokal berechnete Tipps.
  Schnellerfassung: Schnellstart-Fragebogen, Schnelleingabe-Zeile, Liste einfügen, wiederkehrende Buchungen.
- **Sparen**: Ziel-Sparquote (vom Nutzer festgelegt) vs. tatsächlich gespart, Sparkonten mit Zins,
  Spar- und Investitionsrechner (Sparplan/Anlage, Anschaffungen wie Gold, Auto, Maschine, und
  **Bausparvertrag** mit Spar- und Darlehensphase, Förderung, Vergleich mit Tagesgeld + Bankkredit und
  Zinsschwelle) – nominal und real, Barwert/Kapitalwert, interner Zinsfuß, Annuität, wählbare Inflationsannahme.
  Erklärt die Begriffe verständlich (Reiter „Wissen“, „So wurde gerechnet“).
- **Investieren** – reines **Analysewerkzeug, keine Orders** (keine Depot-/Broker-Verbindung, nur lesen):
  Watchlists (mehrere), Kurse aus dem Internet (Twelve Data, Alpha Vantage, CoinGecko, EZB, eigene CSV-Datei),
  technische Analyse (Kerzenchart, SMA/EMA, Bollinger, RSI, MACD, Stochastik, ADX, OBV, Unterstützung/Widerstand,
  Pivot-Punkte, Signalübersicht, Rendite/Risiko inkl. Sharpe, Sortino, Drawdown, VaR, Beta), Fundamentalanalyse
  (Kennzahlen mit Einstufung, Piotroski F-Score, Altman Z-Score, DCF + umgekehrter DCF, Graham-Zahl, Mehrjahresverlauf,
  eigene Zahlen aus dem Geschäftsbericht), Vergleich (Wertentwicklung, Kennzahlen, Korrelationsmatrix).
- **Volkswirtschaft** (`#/vwl/…`): öffentliche Wirtschaftsdaten von Eurostat und EZB für Deutschland, Euroraum,
  Frankreich, Italien, Spanien, Niederlande, Österreich – automatisch aktualisiert (wie die Inflationsdaten).
  Reiter: Überblick (Kacheln, Konjunkturphase, Früh-/Gegenwarts-/Spätindikatoren, Ländervergleich), Konjunktur
  (BIP, Verwendung, Arbeitsmarkt, Inflation + Bestandteile, Erzeugerpreise, ESI), Sektoren (Wirtschaftsbereiche,
  Heatmap, Struktur, Produktion, Stimmung je Sektor, institutionelle Sektoren, Sektorsalden, Staat), Geld & Zinsen
  (Leitzins, Zinskurve, Zinsabstand, Renditen/Spreads, M3, Kredite, Bauzinsen, Wechselkurse, Aktienindizes),
  Modelle (Konjunkturuhr, Phillips-Kurve, Okun, HP-Produktionslücke, Taylor-Regel, Misery-Index),
  **Märkte (Mikro)** (7 Märkte mit echtem Preis-Teilindex + Menge: Pfad, Diagnose Angebots-/Nachfrageschock, Zerlegung,
  lineares Marktmodell mit Steuer, Höchst-/Mindestpreis, Renten), **IS-LM & Co.** (IS-LM, AS-AD auf heutige Daten geeicht,
  Keynes-Kreuz – Schieberegler),
  **Markt- & Unternehmensanalyse** (Anlageklassen, Branchen, Länder, Watchlist-Werte in drei Säulen: Markt/Branche,
  Fundamentaldaten, Kurs – feste Faustregeln, keine Anlageberatung), Daten (Status je Quelle), Wissen.
- **Investmentplan** (`#/plan/…`): Befragung in 6 Schritten (Über dich, Finanzen, Ziele, Risiko, Vorlieben, Fertig) →
  Plan & Bericht (Ausgangslage, Risikoprofil, Aufteilung, Begründung je Baustein, Wirtschaftsumfeld, Watchlist-Analyse,
  Monte-Carlo-Prognose, Fahrplan, Sonderinfos, Drucken/PDF), Reiter Annahmen (Kapitalmarktannahmen überschreibbar), Wissen.
  Nutzt Finanzstatus, Sparen, Investieren (Watchlists, `wertAnalyse`) und Volkswirtschaft. Ohne eigene Daten: „idealisierter Plan“.
  Übernahme in andere Bereiche: Posten (Finanzstatus), Ziel-Sparquote, Sparplan „Investmentplan“ im Rechner.
- Keine KI. Tipps und der Investmentplan sind feste, offen gelegte Faustregeln (auch, damit keine Daten das Gerät verlassen). Inflationsdaten sind eingebaut **und** werden automatisch aus dem Internet
  aktualisiert (nur öffentliche Statistiken von Eurostat/EZB, abschaltbar – siehe „Live-Daten“).

## Technik
- Reines HTML, CSS und JavaScript – **keine Installation, kein Build-Schritt, keine externen Bibliotheken**.
- Dateien (Reihenfolge der Skripte in `index.html` ist wichtig):
  - `index.html` – Aufbau: Ansichten `#ansicht-menue`, `#ansicht-finanzen`, `#ansicht-sparen`, jeweils mit Reitern
  - `style.css` – Aussehen (Farben als CSS-Variablen, mit Dunkelmodus)
  - `inflationsdaten.js` – Inflationsprognosen, Umfragen, Historie **mit Quellen**, Statistik
    (Mittelwert, Median, Standardabweichung je Jahr) und die 12 Szenarien (nach `gruppe` sortiert).
    Szenarien entstehen in `baueSzenarien()` und werden nach neuen Live-Daten neu berechnet.
  - `livedaten.js` – automatischer Abruf von Eurostat/EZB, Prüfung, Zwischenspeicher, Anzeige „Automatische Aktualisierung“
  - `effekte.js` – rein optische Effekte (Lichtkegel auf Menü-Kacheln, Tiefenwirkung im Titelbild); aus bei
    „Bewegung reduzieren“ und auf Touch-Geräten
  - `diagramme.js` – gemeinsame Diagrammfunktion `zeichneDiagramm` (Balken/Linien, Legende, Hover, Tastatur)
  - `app.js` – Kern: Speichern, Geld-Hilfen, Bilanz, Finanzstatus, Navigation, Start (`starteApp`)
  - `erfassung.js` – Schnelleingabe-Parser, Liste einfügen, Schnellstart, wiederkehrende Buchungen
  - `sparen.js` – Sparquote, Rechner (Rechenkerne `berechneSparplan`, `berechneAnschaffung`), Inflation
  - `analyse.js` – reine Rechenlogik Investieren: Indikatoren, Risiko, Signale, Fundamental-Kennzahlen, Scores, DCF
  - `marktdaten.js` – Datenanbieter (`ANBIETER`), Schlüssel, Abruf-Warteschlange mit Abständen/Tageslimits,
    Antwort-Leser (`lese…`), CSV-Import, Zwischenspeicher, EZB-Wechselkurse (`inEuro`)
  - `kursdiagramm.js` – `zeichneKursdiagramm` (Kerzen/Linie, Indikatorfelder, Fadenkreuz) und `zeichneSparkline`
  - `investieren.js` – Oberfläche Investieren (`aktualisiereInvestieren`, `starteInvestieren`)
  - `vwldaten.js` – Volkswirtschaft: Datensätze `VWL_QUELLEN` (Eurostat JSON-stat, EZB-CSV), Leser
    (`leseJsonStatReihen`, `leseEzbReihen`), platzsparende Speicherung, Abruf (`holeVwlDaten`), Zugriff `vwlSerie(id, …)`
  - `vwlanalyse.js` – reine Rechenlogik Volkswirtschaft: Zeitreihen-Hilfen, Modelle, Lagebild `vwlLage(land)`,
    Regeln der Markt-/Unternehmensanalyse (`ANLAGEZIELE`, `bewerteAnlageziel`, `bewerteUnternehmen`)
  - `volkswirtschaft.js` – Oberfläche Volkswirtschaft (`aktualisiereVwl`, `starteVwl`, `wertAnalyse` = Drei-Säulen-Analyse eines Werts)
  - `vwlmodelle.js` – Oberfläche der Reiter „Märkte (Mikro)“ und „IS-LM & Co.“ (Schieberegler, `zeichneModell`)
  - `planlogik.js` – reine Rechenlogik Investmentplan (`erstellePlan`: Ausgangslage, Risikoprofil, Strategie, Taktik ±3 Pp.,
    Einzelwerte, Annahmen aus Live-Daten, Monte-Carlo `planPrognose`, Fahrplan, Hinweise)
  - `investmentplan.js` – Oberfläche Investmentplan (`aktualisierePlan`, `startePlan`)
- Installierbare Web-App (PWA): `manifest.webmanifest`, `icons/` (180/192/512 px) und `sw.js` (Service Worker, „zuerst Netz“,
  speichert nur die App-Dateien, nie Daten oder Abrufe). Registriert nur über https (nicht bei `file://`).
  **Neue Skript-/CSS-Dateien auch in `APP_DATEIEN` in sw.js eintragen**, sonst fehlen sie offline.
- Alle Skripte teilen sich den globalen Bereich; gestartet wird über `DOMContentLoaded`.
- Navigation über die Adresse: `#/` = Hauptmenü, `#/finanzen/<reiter>`
  (`ueberblick`, `schnellstart`, `buchungen`, `posten`, `auswertung`, `daten`),
  `#/sparen/<reiter>` (`sparquote`, `rechner`, `inflation`, `wissen`),
  `#/investieren/<reiter>` (`watchlists`, `technisch`, `fundamental`, `vergleich`, `datenquellen`, `wissen`),
  `#/vwl/<reiter>` (`ueberblick`, `konjunktur`, `sektoren`, `geld`, `modelle`, `mikro`, `theorie`, `analyse`, `daten`, `wissen`),
  `#/plan/<reiter>` (`befragung`, `bericht`, `annahmen`, `wissen`).
- `diagramme.js` hat zusätzlich `zeichneStreudiagramm` (Punktwolke mit Trendgerade/Quadranten),
  `zeichneBalkenWaagerecht`, `zeichneModell` (Kurven/Flächen/Gleichgewichtspunkte ökonomischer Modelle)
  und die Option `nullEinschliessen: false` (Achse muss nicht bei 0 beginnen).
- Globale Namen müssen über alle Dateien eindeutig sein (gemeinsamer Bereich!) – sonst lädt eine Datei gar nicht.
- Code-Bezeichner und Kommentare sind auf Deutsch.
- Text immer mit `textContent` einfügen (Hilfsfunktion `el`), nie mit `innerHTML`.
- Gestaltung: alle Farben als Variablen in `style.css`, mit eigenem dunklem Modus. Diagrammfarben nur über
  `--serie-1/2/3` (blau, orange, türkis – feste, farbenblind-sichere Reihenfolge), `--serie-neutral`,
  `--pos`/`--neg` (blau ↔ rot für positiv/negativ). Statusfarben (`--status-*`) nur zusammen mit Symbol.
  Raster immer mit `minmax(0, 1fr)` bzw. `minmax(min(100%, …), 1fr)`, damit nichts überläuft.
- Design (seit 03.12.2026): Titelbild (`.held`) im Hauptmenü, Bildkacheln (`.menue-bild`), dunkle Kopfbereiche mit Bild
  (`.kopf-bild`, Bild je Ansicht über `--kopf-bild`), Animationen nur per CSS (Einblenden, Ken-Burns, Schimmer, Karten
  tauchen beim Scrollen auf via `animation-timeline: view()`). Alles in `@media (prefers-reduced-motion: reduce)` abgeschaltet.
  Bilder in `bilder/` (JPEG, mit Higgsfield erzeugt, Modell Nano Banana 2; Gratis-Tarif: GPT Image gesperrt, Guthaben aufgebraucht).
- Rechner: Inflationsannahme pro Berechnung wählbar (`rechner.inflation`, `mitSzenario()`), dazu ein
  Szenario-Vergleich mit allen Annahmen.

## Datenspeicherung (wichtig)
- Daten liegen **nur lokal** im `localStorage` des Browsers unter `finanzapp.daten.v2`.
  **Private Daten werden nie ins Internet gesendet** – das soll so bleiben. Einzige Netzwerkzugriffe: die festen
  Abfrage-Adressen in `LIVE_QUELLEN` (livedaten.js), `VWL_QUELLEN` (vwldaten.js) und `ANBIETER` (marktdaten.js), ohne Nutzerdaten, ohne
  Cookies, ohne Referrer. An Marktdaten-Anbieter gehen nur Wertpapier-Kürzel und der Schlüssel des Nutzers.
- Alte Version `finanzapp.buchungen.v1` wird beim ersten Start automatisch übernommen und nicht gelöscht.
- Sicherung über „Sicherung herunterladen“ / „Sicherung einspielen“ (versteht v1 und v2).
- **Alle Beträge in Cent als ganze Zahlen** (Skill `geld-rechnen`). Prozentsätze sind Zahlen (z. B. `2.5`).
  In Zinsrechnungen wird je Periode auf ganze Cent gerundet.
- Format (`bereinige()` in app.js prüft alles beim Laden und Import):
  - `posten`: `{ id, art: "vermoegen"|"schuld", name, gruppe, anfangCent, anfangDatum }`
    – `anfangCent` = Stand am **Ende** von `anfangDatum`; nur spätere Buchungen verändern den Stand.
  - `buchungen`: `{ id, typ, datum, betragCent, beschreibung, vorlageId? }`
    - `einnahme` / `ausgabe`: `kategorie`, `postenId` (optional)
    - `umbuchung`: `vonId`, `nachId` (Sparen, Tilgung) → zählt **nicht** als Ausgabe
    - `wertaenderung`: `postenId`, `betragCent` = Änderung (+/−)
  - `wiederkehrend`: `{ id, typ, betragCent, kategorie|vonId+nachId, postenId?, beschreibung,
    rhythmus: 1|3|12, tag, start, ende|null, erzeugtBis }` – fällige Termine werden beim Öffnen eingetragen.
  - `sparen`: `{ zielQuote, inflationsArt, eigeneInflation, rendite, jahre, zinsen: { postenId: % } }`
  - `sparprojekte`: `{ id, art: "sparplan"|"anschaffung"|"bausparen", name, werte, inflation? }`
  - `watchlists`: `{ id, name, werte: [{ id, quelle, symbol, boerse, boerseName, name, art, waehrung,
    fundamentalSymbol, manuell: [Geschäftsjahre in Mio.] }] }`; `investieren`: Einstellungen (Auswahl, Zeitraum,
    Indikatoren, DCF-Annahmen) – geprüft von `bereinigeWatchlists` / `bereinigeInvestieren` in app.js.
  - `plan`: `{ schritt, antworten: { alter, situation, haushalt, zusammenVeranlagt, einkommenSicher, finanzen: { … Cent|null },
    einmalbetrag, sparrate, depotEinbeziehen, ziel, horizont, zielbetrag, notgroschenMonate, risiko: { … 0..n|null }, pref: { … } },
    erstellt, gespeichert: { datum, gewichte, profil }, annahmen: { klasse: { rendite?, vola? } } }` – geprüft von `bereinigePlan`;
    `null` bei Finanzfeldern = Wert aus dem Finanzstatus verwenden.
  - `vwl`: `{ land, zeitraum, ziel ('aktien' | 'land:DE' | 'wert:<id>'), markt, zuordnung: { wertId: { branche, land } },
    taylor: { rStern, gewichtInflation, gewichtLuecke } }` – geprüft von `bereinigeVwl` in app.js.
  - Ausnahme von „alles in Cent“: **Marktkurse und Unternehmenszahlen sind Kommazahlen** (Kurse mit vielen
    Nachkommastellen, Bilanzwerte in Mio.). Sie sind keine Buchungen und werden nur für Verhältnisse genutzt.
- Öffentliche Marktdaten liegen **nicht** in den Finanzdaten/Sicherungen, sondern im Zwischenspeicher:
  `finanzapp.kurse.v1.<quelle|symbol|börse>`, `finanzapp.fundamental.v1.<SYMBOL>`, `finanzapp.wechselkurse.v1`,
  Zähler `finanzapp.abrufe.v1`. Bei vollem Speicher werden die ältesten Kurse gelöscht (eigene CSV-Kurse nie).
- **API-Schlüssel** nur unter `finanzapp.schluessel.v1` im Browser – nie im Code, nie in der Sicherung, nie in Git.
- Wirtschaftsdaten (Volkswirtschaft) liegen unter `finanzapp.vwl.v1` (ca. 300 KB, nicht Teil der Sicherung):
  `{ aktiv, letzterVersuch, letzterErfolg, fehler, daten: { id: { abgerufen, aktualisiert, serien } } }`;
  Monats-/Quartalsreihen gepackt als `{ s: Startperiode, v: [Werte mit null] }`, Tagesreihen als `{ t, v }`.
  Geprüft von `bereinigeVwlSpeicher()` (Plausibilitätsbereich je Datensatz).
- Live-Daten liegen getrennt unter `finanzapp.livedaten.v1` (öffentliche Werte, nicht Teil der Sicherung):
  `{ aktiv, letzterVersuch, letzterErfolg, fehler, hvpi, spf, ces }` – geprüft von `bereinigeLivedaten()`.
- Neue **optionale** Felder sind abwärtskompatibel und brauchen keinen neuen Schlüssel.
  Wenn sich die Bedeutung bestehender Felder ändert: neuer Schlüssel (`v3`) + Umwandlung der alten Daten.

## Live-Daten (automatische Aktualisierung)
- Beim Start werden zwischengespeicherte Live-Werte sofort angewendet (funktioniert offline), danach wird
  höchstens **einmal pro Stunde** im Hintergrund abgerufen (auch bei `online` / Fenster wieder sichtbar).
  Schalter und Knopf „Jetzt aktualisieren“ im Reiter Sparen → Inflation.
- Quellen (alle mit `Access-Control-Allow-Origin: *`, funktionieren also auch aus einer lokalen Datei):
  - Eurostat `prc_hicp_minr` (HVPI DE, ECOICOP 2, `coicop18=TOTAL`; Einheiten `RCH_A` und `I25`) →
    aktuelle Rate und Jahresraten (Index-Jahresdurchschnitt ÷ Vorjahr)
  - EZB `SPF/Q.U2.HICP.POINT..Q.AVG` → Profi-Umfrage (Jahre bis +2, `LT` = langfristig)
  - EZB `CES/M.DE.ALL.T.{C1120,C1220,E2020}.NUM_VAR.WM` → Median-Erwartung Haushalte Deutschland 12 M./3 J./5 J.
- Regel: Live-Werte werden nur übernommen, wenn sie **neuer** sind als die eingebauten (Monat/Runde vergleichen).
  Historie: nur abgeschlossene Jahre nach dem letzten eingebauten Jahr (dann HVPI statt VPI, gekennzeichnet).
- Nicht live verfügbar (nur PDF/Text): EU-Kommission, Sachverständigenrat, Bundesregierung, Gemeinschaftsdiagnose,
  Bundesbank, Bundesbank-Haushaltspanel, EZB-Stabsprojektionen → weiter von Hand pflegen.
- Neue Quelle hinzufügen: vorher mit `curl -H "Origin: null" -D -` prüfen, ob CORS erlaubt ist.

## Volkswirtschaft: Datenabruf (geprüft 03.12.2026)
- 27 Datensätze (4 davon für die Mikro-Märkte: `mikro_preise` HVPI-Teilindizes I25, `mikro_industrie`, `mikro_handel`,
  `mikro_dienste`), nacheinander mit 0,7 s Pause abgerufen (Erstabruf ca. 1 Minute), höchstens einmal pro Stunde
  komplett; fehlgeschlagene oder fehlende Datensätze werden nach 10 Minuten gezielt nachgeholt (`vwlNachholen`).
  `letzterVersuch` wird erst am Ende eines vollständigen Durchlaufs gesetzt.
- Eurostat: Euroraum heißt je nach Tabelle `EA`, `EA21` (seit 2026, volle Historie) oder `EA20` – es werden alle
  abgefragt und die neueste/längste Reihe als `EA` übernommen. Leistungsbilanz Euroraum: Partner `EXT_EA21`.
- EZB: Leitzinsen als Frequenz `B` (nur Änderungstage, klein) → daraus Monatsreihe. Die EZB-Schnittstelle antwortet
  gelegentlich mit 503 **ohne CORS-Kopf** (Browser meldet „keine Verbindung“) → bei EZB bis zu zwei Wiederholungen.
- Nicht verfügbar: US-Daten (FRED/BLS ohne CORS bzw. mit Anmeldung), ifo/ZEW, Index-KGVs.

## Eingebaute Daten aktualisieren
- Die Prognosen der Institutionen aktualisieren sich **nicht** selbst. Ab 3 Monaten Alter zeigt die App
  eine Warnung (`datenWarnung()` in sparen.js) im Sparen-Bereich und im Hauptmenü.
- Die Inflation wird monatsgenau gewichtet: „Jahr 1“ = die nächsten 12 Monate; Prognosen zweier
  Kalenderjahre werden anteilig gemischt (`inflationsPfad` in sparen.js).
- Inflationsdaten stehen in `inflationsdaten.js`, Datenstand in `INFLATION_DATENSTAND` (zuletzt 01.12.2026).
- Bauspar-Förderung steht in `BAUSPAR_FOERDERUNG` (sparen.js): Wohnungsbauprämie im Gesetzestext geprüft
  (§§ 2a, 3 WoPG); Arbeitnehmer-Sparzulage (9 % auf 470 €, Grenze 40.000/80.000 €) nur aus Ratgeberquellen,
  Gesetzestext (§ 13 5. VermBG) war nicht abrufbar → bei Gelegenheit prüfen.
- **Nur Originalquellen** verwenden (Destatis, Bundesbank, EZB, EU-Kommission, Sachverständigenrat,
  Gemeinschaftsdiagnose, Bundesregierung) und bei widersprüchlichen Suchergebnissen die Originalseite prüfen.
  Jede Zahl mit Quelle, Stand und Link eintragen. IWF wurde weggelassen (keine eindeutige Deutschland-Zahl).
- Anstehend (Stand 01.12.2026): Destatis endgültige Novemberrate (10.12.2026),
  Bundesbank-Prognose Dezember 2026, EZB-Projektionen Dezember 2026, jährlich die Historie ergänzen.

## Investieren: Datenanbieter (geprüft 02.12.2026)
- CORS erlaubt (funktioniert aus lokaler Datei): Twelve Data, Alpha Vantage, FMP, Finnhub, CoinGecko, EZB.
  **Kein CORS** (geht nicht): Yahoo Finance, Stooq, SEC EDGAR.
- Twelve Data: `symbol_search` geht ohne Schlüssel; `time_series` mit `mic_code`, 1300 Tage; Fehler kommen als
  `{status:"error", code}` im Inhalt. Alpha Vantage meldet Limits mit HTTP 200 und `Information`/`Note`.
- Gratis-Grenzen: Twelve Data 800/Tag, 8/Min.; Alpha Vantage 25/Tag (Fundamentalanalyse = 4 Abrufe, 7 Tage gespeichert).
- Fundamentaldaten gibt es gratis praktisch nur für US-Unternehmen; für deutsche Werte „Zahlen selbst eintragen“.

## Testen
- Normalerweise kein Browser-Automat vorhanden (nur Safari). Am 03.12.2026 lag in einem alten Notizordner
  (`/private/tmp/claude-501/s/967073871114/scratchpad/`) eine Playwright-Installation mit Chromium (`venv`, `pw`);
  damit ließen sich Bildschirmfotos und echte Abrufe testen. Der Ordner ist temporär und kann verschwunden sein. Logik lässt sich mit `osascript -l JavaScript` testen
  (Skripte laden, `localStorage`/`document` durch Attrappen ersetzen). Syntax: `osacompile -l JavaScript`.
- Für die Oberfläche gibt es eine selbst gebaute Browser-Attrappe (DOM-Nachbau in JavaScript), die
  `index.html` einliest, alle Skripte ausführt und durch alle Bereiche klickt – findet Laufzeitfehler,
  aber nicht, wie es aussieht. Die Optik muss der Nutzer im Browser prüfen.
- **Wichtig für Tests mit `osascript`:** Promise-Schritte laufen dort nur nach dem Hauptskript, nicht während
  `delay()`. Asynchrone Abläufe deshalb als `async`-Kette auf oberster Ebene starten; `setTimeout` durch eine
  Warteschlange ersetzen, die in der Kette abgearbeitet wird.
- Indikatoren wurden gegen eine unabhängige Python-Umsetzung und das RSI-Lehrbuchbeispiel geprüft (exakt 70,46;
  StockCharts zeigt 70,53 wegen gerundeter Zwischenwerte).
- Live-Daten: echte Antworten einmal mit `curl` holen und den Lesefunktionen (`leseHvpi`, `leseSpf`, `leseCes`)
  übergeben; `fetch` und `Date` im Test durch Attrappen ersetzen (offline, Fehler 503, Zukunftsdatum).

## App öffnen
- Im Finder `index.html` doppelklicken → öffnet sich im Standardbrowser.
- Oder im Terminal: `open index.html` (im Projektordner).
- Nach Code-Änderungen im Browser neu laden (Cmd + R).
- Auf dem Handy: nur über eine https-Adresse (z. B. Cloudflare Pages oder GitHub Pages), dann in Safari „Zum Home-Bildschirm“.
  Das GitHub-Repository ist **privat** – GitHub Pages ginge nur mit öffentlichem Repo oder GitHub Pro.
  Daten liegen je Gerät (und auf dem iPhone getrennt zwischen Safari und Home-Bildschirm-App) – Abgleich über Sicherungsdatei.

## Datenschutz / GitHub
- Private Finanzdaten (Sicherungen, CSV-Exporte der Bank, `.env` usw.) dürfen **nie**
  ins Git-Repository. Die `.gitignore` schließt sie aus – beim Hinzufügen neuer
  Datei-Arten prüfen, ob sie ergänzt werden muss.
- Eingefügte Listen: IBAN-ähnliche Zeichenfolgen werden automatisch entfernt (`entferneIban`).
- Keine echten Finanzdaten in Code, Beispieldaten oder Commits schreiben (Skills `testdaten`,
  `datenschutz-check`).

## Ideen für später
- Weitere Bereiche im Hauptmenü
- Investmentplan: Entnahmeplan im Ruhestand, mehrere Ziele gleichzeitig, Vergleich mit tatsächlichem Depot
- Mikro: weitere Märkte (Mieten, Arbeitsmarkt Löhne/Beschäftigung), Erzeugerpreise als Angebotsseite
- Volkswirtschaft: weitere Länder, Auftragseingänge, Lohnentwicklung, Beschäftigung, Export nach Partnerländern
- Buchungen bearbeiten (aktuell nur hinzufügen/löschen)
- Eigene Kategorien anlegen
- Budgets pro Kategorie (daraus genauere Spartipps)
- Genauere Steuerberechnung im Rechner (Sparerpauschbetrag, Teilfreistellung)
- Investieren: Depot-Übersicht (eigene Käufe erfassen, ohne Orders), Branchen-Vergleich der Kennzahlen,
  Quartalszahlen, Dividendenkalender, weitere Anbieter (z. B. FMP) als zusätzliche Bausteine
