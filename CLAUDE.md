# Finanzübersicht – Projektinfos für Claude

## Über den Nutzer
- Programmier-Anfänger. **Immer auf Deutsch antworten** und Schritte einfach erklären
  (was gemacht wird, warum, und wie man es ausprobiert).
- Fachbegriffe kurz erklären, wenn sie das erste Mal auftauchen.

## Ziel der App
Browser-App zur privaten Finanzübersicht:
- Einnahmen und Ausgaben erfassen
- Einnahmen, Ausgaben und Cashflow (Einnahmen − Ausgaben) gegenüberstellen, pro Monat/Jahr
- Zeigen, wohin das Geld geflossen ist (Ausgaben nach Kategorie) und woher es kam

## Technik
- Reines HTML, CSS und JavaScript – **keine Installation, kein Build-Schritt, keine externen Bibliotheken**.
- Dateien:
  - `index.html` – Aufbau der Seite
  - `style.css` – Aussehen (Farben als CSS-Variablen, mit Dunkelmodus)
  - `app.js` – gesamte Logik (Speichern, Berechnen, Diagramme als SVG)
- Code-Bezeichner und Kommentare sind auf Deutsch.

## Datenspeicherung (wichtig)
- Daten liegen **nur lokal** im `localStorage` des Browsers unter dem Schlüssel
  `finanzapp.buchungen.v1`. Nichts wird ins Internet gesendet – das soll so bleiben.
- Daten sind an Browser + Rechner gebunden (Chrome und Safari sehen jeweils eigene Daten).
- Sicherung über „Sicherung herunterladen“ (JSON-Datei `finanzen-sicherung-DATUM.json`)
  und „Sicherung einspielen“.
- Format einer Buchung:
  `{ id, typ: "einnahme"|"ausgabe", datum: "JJJJ-MM-TT", betrag: Zahl > 0, kategorie, beschreibung }`
- Wenn sich das Format ändert: neuen Schlüssel (`v2`) verwenden und alte Daten umwandeln,
  damit keine Daten verloren gehen.

## App öffnen
- Im Finder `index.html` doppelklicken → öffnet sich im Standardbrowser.
- Oder im Terminal: `open index.html` (im Projektordner).
- Nach Code-Änderungen im Browser neu laden (Cmd + R).

## Datenschutz / GitHub
- Private Finanzdaten (Sicherungen, CSV-Exporte der Bank, `.env` usw.) dürfen **nie**
  ins Git-Repository. Die `.gitignore` schließt sie aus – beim Hinzufügen neuer
  Datei-Arten prüfen, ob sie ergänzt werden muss.
- Keine echten Finanzdaten in Code, Beispieldaten oder Commits schreiben.

## Ideen für später
- Buchungen bearbeiten (aktuell nur hinzufügen/löschen)
- Eigene Kategorien anlegen
- CSV-Import von Kontoauszügen
- Wiederkehrende Buchungen (Miete, Gehalt)
- Budgets pro Kategorie
