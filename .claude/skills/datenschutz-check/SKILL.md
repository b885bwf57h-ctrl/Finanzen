---
name: datenschutz-check
description: Datenschutz-Prüfung vor jedem Git-Commit oder Push. Immer verwenden, bevor `git commit` oder `git push` ausgeführt wird oder wenn der Nutzer „speichern“, „committen“ oder „hochladen“ sagt. Prüft, dass keine echten Kontodaten, IBANs, Kartennummern, Passwörter oder privaten Datendateien im Projekt landen.
---

# Datenschutz-Check vor jedem Commit

Diese App verwaltet private Finanzen. Nichts davon darf in Git oder auf GitHub landen.

## Ablauf (vor JEDEM `git commit` und `git push`)

1. Dateien vormerken wie geplant (`git add …`).
2. Prüfskript ausführen:
   ```bash
   bash .claude/skills/datenschutz-check/pruefen.sh
   ```
   Das Skript prüft alle Dateien, die im Repository landen würden. Dateien, die durch `.gitignore`
   ausgeschlossen sind, prüft es nicht.
3. **Ergebnis auswerten:**
   - `✅ Keine Auffälligkeiten`: Commit ausführen.
   - `❌ …`: **Nicht committen.** Jeden Fund selbst ansehen und dem Nutzer auf Deutsch erklären,
     was gefunden wurde und wo (Datei und Zeile). Den gefundenen Wert dabei **nicht** vollständig
     wiederholen, nur gekürzt, z. B. `DE12 …`.
     Dann entfernen bzw. durch erfundene Daten ersetzen (siehe Skill `testdaten`) und erneut prüfen.
     Ist es ein Fehlalarm, das dem Nutzer erklären und erst nach seinem OK committen.
4. Zusätzlich selbst kurz mit `git diff --cached` durchsehen, worauf ein Skript nicht achtet:
   echte Namen, Adressen, Arbeitgeber, Kontostände oder echte Buchungen in Beispieldaten.

## Was als Fund gilt
- IBANs (z. B. `DE` + 20 Ziffern, auch mit Leerzeichen) und andere Länder-IBANs
- Kreditkartennummern (13–19 Ziffern in Blöcken)
- Passwörter, Tokens, API-Schlüssel (`passwort = "…"`, `api_key: …`, `ghp_…`, private Schlüssel)
- Private Datendateien: Sicherungen (`finanzen-sicherung-*.json`), Kontoauszüge (`.csv`, `.xlsx`,
  `.pdf`, `.ofx`, …), `.env`

## Erlaubte Platzhalter
- Die Platzhalter-IBAN `DE00 0000 0000 0000 0000 00` (nur Nullen) wird ignoriert.

## Wenn bereits etwas committet wurde
Nicht selbst die Git-Historie umschreiben. Dem Nutzer erklären, was passiert ist, und das
weitere Vorgehen gemeinsam besprechen. Wurde schon auf GitHub hochgeladen, gilt das Geheimnis
als veröffentlicht. Passwörter oder Tokens müssen dann geändert werden.
