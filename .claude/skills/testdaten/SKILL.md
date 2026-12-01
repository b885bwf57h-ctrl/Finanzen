---
name: testdaten
description: Regeln für Beispiel- und Testdaten in der Finanz-App. Verwenden, sobald Beispieldaten, Testbuchungen, Demo-Inhalte, Screenshots, Platzhalter oder Beispiele in Doku, Commits und Code erzeugt oder geändert werden.
---

# Testdaten – nur erfundene Beispieldaten

## Grundregel
Beispiel- und Testdaten sind **immer frei erfunden**. Niemals echte Daten des Nutzers verwenden,
auch nicht gekürzt oder leicht verändert. Das gilt auch dann, wenn sie im Gespräch,
in einer Sicherungsdatei, einem Kontoauszug oder im Browser-Speicher zu sehen sind.

## Was das konkret heißt
- **Herkunft:** Keine Werte aus `finanzen-sicherung-*.json`, CSV-Kontoauszügen oder echten Buchungen
  übernehmen. Diese Dateien nicht öffnen, nur um daraus Beispiele zu bauen.
- **Personen und Firmen:** nur Platzhalter wie „Max Mustermann“, „Erika Musterfrau“,
  „Beispiel GmbH“, „Musterbank“. Keine echten Arbeitgeber, Vermieter oder Händler des Nutzers.
- **Beträge:** runde, typische Werte (Miete 850,00 €, Gehalt 2.400,00 €) oder Zufallswerte.
  Nicht die echten Werte des Nutzers nachbilden.
- **Bankdaten:** In Testdaten keine IBANs, Kartennummern oder Kontonummern verwenden. Wenn ein Feld
  zwingend nötig ist, nur den Platzhalter `DE00 0000 0000 0000 0000 00` nehmen.
- **Kennzeichnung:** Jede Beispielbuchung bekommt in der Beschreibung den Zusatz „(Beispiel)“.
  So sind Testdaten in der App sofort erkennbar und lassen sich später herausfiltern.
- **Format:** Beispieldaten folgen denselben Regeln wie echte Daten (siehe Skill `geld-rechnen`:
  Beträge in Cent, Datum `JJJJ-MM-TT`).
- **Echte Daten des Nutzers nie anfassen:** Beispieldaten werden nur nach Rückfrage zu vorhandenen
  Daten hinzugefügt und überschreiben sie nie.

## Wo Beispieldaten leben
- In der App: Funktion `ladeBeispieldaten()` in `app.js`.
- Für Tests oder Dokumentation: direkt im Code oder in Dateien mit `beispiel` im Namen
  (z. B. `beispiel-buchungen.json`), damit klar ist, dass sie erfunden sind.

## Vor dem Commit
Den Skill `datenschutz-check` ausführen. Er findet IBANs und Passwörter, aber keine echten Namen
oder Beträge. Darauf deshalb selbst achten.
