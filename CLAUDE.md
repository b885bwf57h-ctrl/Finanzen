# Mein Finanzplaner – Projektinfos für Claude

## Über den Nutzer
- Programmier-Anfänger. **Immer auf Deutsch antworten** und Schritte einfach erklären
  (was gemacht wird, warum, und wie man es ausprobiert).
- Fachbegriffe kurz erklären, wenn sie das erste Mal auftauchen.

## Ziel der App
Browser-App zur privaten Finanzübersicht – **ohne Kontoverbindung**, alles wird von Hand eingetragen.
- **Hauptmenü** (Startseite) → von dort zur **Finanzübersicht**. Weitere Bereiche im Menü folgen später
  (aktuell nur Platzhalter-Kachel „Weitere Bereiche“).
- Finanzübersicht = einfache private **Bilanz**: Vermögen (Aktiva) und Schulden, daraus Nettovermögen.
- Einnahmen, Ausgaben und Cashflow (Einnahmen − Ausgaben) pro Monat/Jahr gegenüberstellen.
- Zeigen, wohin das Geld geflossen ist (Ausgaben nach Kategorie) und woher es kam.
- **Tipps & Statistiken**: lokal berechnete Faustregeln (Sparquote, Notgroschen, teure Schulden,
  Wohnkosten, Abos, Anstiege ggü. Vormonaten, 50/30/20-Check). Keine KI, kein Internet.

## Technik
- Reines HTML, CSS und JavaScript – **keine Installation, kein Build-Schritt, keine externen Bibliotheken**.
- Dateien:
  - `index.html` – Aufbau: zwei Ansichten (`#ansicht-menue`, `#ansicht-finanzen`), Finanzübersicht mit Reitern
  - `style.css` – Aussehen (Farben als CSS-Variablen, mit Dunkelmodus)
  - `app.js` – gesamte Logik (Speichern, Berechnen, Tipps, Diagramme als SVG)
- Navigation über die Adresse: `#/` = Hauptmenü, `#/finanzen/<reiter>` mit den Reitern
  `ueberblick`, `buchungen`, `posten`, `auswertung`, `daten`.
- Code-Bezeichner und Kommentare sind auf Deutsch.
- Text immer mit `textContent` einfügen (Hilfsfunktion `el`), nie mit `innerHTML`.

## Datenspeicherung (wichtig)
- Daten liegen **nur lokal** im `localStorage` des Browsers unter `finanzapp.daten.v2`.
  Nichts wird ins Internet gesendet – das soll so bleiben.
- Alte Version `finanzapp.buchungen.v1` wird beim ersten Start automatisch übernommen und nicht gelöscht.
- Daten sind an Browser + Rechner gebunden (Chrome und Safari sehen jeweils eigene Daten).
- Sicherung über „Sicherung herunterladen“ (JSON-Datei `finanzen-sicherung-DATUM.json`)
  und „Sicherung einspielen“ (versteht v1 und v2).
- **Alle Beträge in Cent als ganze Zahlen** (Skill `geld-rechnen`).
- Format:
  - Posten: `{ id, art: "vermoegen"|"schuld", name, gruppe, anfangCent, anfangDatum }`
  - Buchung: `{ id, typ, datum: "JJJJ-MM-TT", betragCent, beschreibung, ... }`
    - `einnahme` / `ausgabe`: `kategorie`, `postenId` (optional) → ändert den Stand des Postens
    - `umbuchung`: `vonId`, `nachId` (Sparen, Tilgung, Kredit aufnehmen) → zählt **nicht** als Ausgabe
    - `wertaenderung`: `postenId`, `betragCent` = Änderung (+/−), z. B. Depotkurs
  - Stand eines Postens = Anfangsbestand (ab `anfangDatum`) + Wirkung aller Buchungen bis zum Stichtag.
    Bei Schulden sinkt der offene Betrag, wenn Geld hineinfließt (Tilgung).
- Wenn sich das Format ändert: neuen Schlüssel (`v3`) verwenden und alte Daten umwandeln,
  damit keine Daten verloren gehen.

## App öffnen
- Im Finder `index.html` doppelklicken → öffnet sich im Standardbrowser.
- Oder im Terminal: `open index.html` (im Projektordner).
- Nach Code-Änderungen im Browser neu laden (Cmd + R).

## Datenschutz / GitHub
- Private Finanzdaten (Sicherungen, CSV-Exporte der Bank, `.env` usw.) dürfen **nie**
  ins Git-Repository. Die `.gitignore` schließt sie aus – beim Hinzufügen neuer
  Datei-Arten prüfen, ob sie ergänzt werden muss.
- Keine echten Finanzdaten in Code, Beispieldaten oder Commits schreiben (Skills `testdaten`,
  `datenschutz-check`).

## Ideen für später
- Weitere Bereiche im Hauptmenü
- Buchungen bearbeiten (aktuell nur hinzufügen/löschen)
- Eigene Kategorien anlegen
- CSV-Import von Kontoauszügen
- Wiederkehrende Buchungen (Miete, Gehalt, Sparplan)
- Budgets pro Kategorie (daraus genauere Spartipps)
