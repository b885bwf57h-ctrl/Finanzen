# Mein Finanzplaner – Projektinfos für Claude

## Über den Nutzer
- Programmier-Anfänger. **Immer auf Deutsch antworten** und Schritte einfach erklären
  (was gemacht wird, warum, und wie man es ausprobiert).
- Fachbegriffe kurz erklären, wenn sie das erste Mal auftauchen.

## Ziel der App
Browser-App zur privaten Finanzplanung – **ohne Kontoverbindung**, alles wird selbst eingetragen.
- **Hauptmenü** (Startseite) mit den Bereichen **Finanzstatus** und **Sparen** sowie einer
  Platzhalter-Kachel „Weitere Bereiche“ für später.
- **Finanzstatus** (früher „Finanzübersicht“): einfache private **Bilanz** (Vermögen, Schulden,
  Nettovermögen), Einnahmen/Ausgaben/Cashflow, „wohin ist das Geld geflossen“, lokal berechnete Tipps.
  Schnellerfassung: Schnellstart-Fragebogen, Schnelleingabe-Zeile, Liste einfügen, wiederkehrende Buchungen.
- **Sparen**: Ziel-Sparquote (vom Nutzer festgelegt) vs. tatsächlich gespart, Sparkonten mit Zins,
  Spar- und Investitionsrechner (Sparplan/Anlage, Anschaffungen wie Gold, Auto, Maschine, und
  **Bausparvertrag** mit Spar- und Darlehensphase, Förderung, Vergleich mit Tagesgeld + Bankkredit und
  Zinsschwelle) – nominal und real, Barwert/Kapitalwert, interner Zinsfuß, Annuität, wählbare Inflationsannahme.
  Erklärt die Begriffe verständlich (Reiter „Wissen“, „So wurde gerechnet“).
- Keine KI. Tipps sind feste Faustregeln. Inflationsdaten sind eingebaut **und** werden automatisch aus dem Internet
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
  - `diagramme.js` – gemeinsame Diagrammfunktion `zeichneDiagramm` (Balken/Linien, Legende, Hover, Tastatur)
  - `app.js` – Kern: Speichern, Geld-Hilfen, Bilanz, Finanzstatus, Navigation, Start (`starteApp`)
  - `erfassung.js` – Schnelleingabe-Parser, Liste einfügen, Schnellstart, wiederkehrende Buchungen
  - `sparen.js` – Sparquote, Rechner (Rechenkerne `berechneSparplan`, `berechneAnschaffung`), Inflation
- Alle Skripte teilen sich den globalen Bereich; gestartet wird über `DOMContentLoaded`.
- Navigation über die Adresse: `#/` = Hauptmenü, `#/finanzen/<reiter>`
  (`ueberblick`, `schnellstart`, `buchungen`, `posten`, `auswertung`, `daten`),
  `#/sparen/<reiter>` (`sparquote`, `rechner`, `inflation`, `wissen`).
- Code-Bezeichner und Kommentare sind auf Deutsch.
- Text immer mit `textContent` einfügen (Hilfsfunktion `el`), nie mit `innerHTML`.
- Gestaltung: alle Farben als Variablen in `style.css`, mit eigenem dunklem Modus. Diagrammfarben nur über
  `--serie-1/2/3` (blau, orange, türkis – feste, farbenblind-sichere Reihenfolge), `--serie-neutral`,
  `--pos`/`--neg` (blau ↔ rot für positiv/negativ). Statusfarben (`--status-*`) nur zusammen mit Symbol.
  Raster immer mit `minmax(0, 1fr)` bzw. `minmax(min(100%, …), 1fr)`, damit nichts überläuft.
- Rechner: Inflationsannahme pro Berechnung wählbar (`rechner.inflation`, `mitSzenario()`), dazu ein
  Szenario-Vergleich mit allen Annahmen.

## Datenspeicherung (wichtig)
- Daten liegen **nur lokal** im `localStorage` des Browsers unter `finanzapp.daten.v2`.
  **Private Daten werden nie ins Internet gesendet** – das soll so bleiben. Einzige Netzwerkzugriffe: die festen
  Abfrage-Adressen in `LIVE_QUELLEN` (livedaten.js), ohne Nutzerdaten, ohne Cookies, ohne Referrer.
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

## Testen
- Kein Browser-Automat vorhanden (nur Safari). Logik lässt sich mit `osascript -l JavaScript` testen
  (Skripte laden, `localStorage`/`document` durch Attrappen ersetzen). Syntax: `osacompile -l JavaScript`.
- Für die Oberfläche gibt es eine selbst gebaute Browser-Attrappe (DOM-Nachbau in JavaScript), die
  `index.html` einliest, alle Skripte ausführt und durch alle Bereiche klickt – findet Laufzeitfehler,
  aber nicht, wie es aussieht. Die Optik muss der Nutzer im Browser prüfen.
- Live-Daten: echte Antworten einmal mit `curl` holen und den Lesefunktionen (`leseHvpi`, `leseSpf`, `leseCes`)
  übergeben; `fetch` und `Date` im Test durch Attrappen ersetzen (offline, Fehler 503, Zukunftsdatum).

## App öffnen
- Im Finder `index.html` doppelklicken → öffnet sich im Standardbrowser.
- Oder im Terminal: `open index.html` (im Projektordner).
- Nach Code-Änderungen im Browser neu laden (Cmd + R).

## Datenschutz / GitHub
- Private Finanzdaten (Sicherungen, CSV-Exporte der Bank, `.env` usw.) dürfen **nie**
  ins Git-Repository. Die `.gitignore` schließt sie aus – beim Hinzufügen neuer
  Datei-Arten prüfen, ob sie ergänzt werden muss.
- Eingefügte Listen: IBAN-ähnliche Zeichenfolgen werden automatisch entfernt (`entferneIban`).
- Keine echten Finanzdaten in Code, Beispieldaten oder Commits schreiben (Skills `testdaten`,
  `datenschutz-check`).

## Ideen für später
- Weitere Bereiche im Hauptmenü
- Buchungen bearbeiten (aktuell nur hinzufügen/löschen)
- Eigene Kategorien anlegen
- Budgets pro Kategorie (daraus genauere Spartipps)
- Genauere Steuerberechnung im Rechner (Sparerpauschbetrag, Teilfreistellung)
