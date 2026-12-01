---
name: geld-rechnen
description: Regeln für Geldbeträge und Datumsangaben in der Finanz-App. Verwenden, sobald Code Beträge speichert, einliest, berechnet, summiert, anzeigt oder Datumsangaben formatiert (Buchungen, Summen, Cashflow, Diagramme, Import/Export).
---

# Geld rechnen – Beträge in Cent, Anzeige auf Deutsch

## Warum
JavaScript rechnet mit Kommazahlen ungenau: `0.1 + 0.2` ergibt `0.30000000000000004`.
Bei Geld führt das zu Cent-Fehlern in Summen. Deshalb gilt:

## Regeln

1. **Speichern in Cent als ganze Zahl.** 12,50 € wird als `1250` gespeichert.
   Das Feld heißt `betragCent`. Prüfen mit `Number.isInteger(wert)`.
2. **Rechnen nur mit ganzen Cent-Zahlen.** Summen, Differenzen und Cashflow werden in Cent berechnet.
   Keine Rechnungen wie `betrag * 100` mit Kommazahlen.
3. **Einlesen ohne Kommazahl-Umweg.** Benutzereingaben wie „1.234,56“ werden als Text zerlegt
   (Euro-Teil und Cent-Teil) und direkt in Cent umgewandelt, siehe `textZuCent` unten.
4. **Prozente und Anteile** (z. B. Sparquote, Balkenbreite) dürfen Kommazahlen sein,
   weil sie nur angezeigt werden. Ergebnisse, die wieder Geld sind, werden auf ganze Cent gerundet (`Math.round`).
5. **Anzeige im deutschen Format:** `1.234,56 €`, negativ `-1.234,56 €`. Immer über `centZuText`.
6. **Datum:** gespeichert als `JJJJ-MM-TT` (sortiert sich richtig), angezeigt als `TT.MM.JJJJ`.
   Datumsangaben nicht mit `new Date("JJJJ-MM-TT")` umwandeln, weil das als UTC gelesen wird und
   einen Tag verrutschen kann. Stattdessen den Text zerlegen.

## Hilfsfunktionen (so oder gleichwertig in `app.js` verwenden)

```js
// "1.234,56" / "12,5" / "12" / "12.50" -> 123456 / 1250 / 1200 / 1250 ; ungültig -> null
function textZuCent(text) {
  let t = String(text).trim().replace(/\s|€/g, '');
  const negativ = t.startsWith('-');
  if (negativ) t = t.slice(1);
  let euro, cent = '';
  if (t.includes(',')) {                       // deutsches Format: Punkt = Tausender
    [euro, cent = ''] = t.replace(/\./g, '').split(',');
  } else if (/^\d+\.\d{1,2}$/.test(t)) {       // "12.50" -> Punkt als Komma
    [euro, cent] = t.split('.');
  } else {
    euro = t.replace(/\./g, '');               // "1.234" -> 1234 Euro
  }
  if (!/^\d+$/.test(euro) || !/^\d{0,2}$/.test(cent)) return null;
  const ergebnis = Number(euro) * 100 + Number(cent.padEnd(2, '0'));
  return negativ ? -ergebnis : ergebnis;
}

// 123456 -> "1.234,56 €"
function centZuText(cent) {
  const vorzeichen = cent < 0 ? '-' : '';
  const betrag = Math.abs(cent);
  const euro = Math.trunc(betrag / 100).toLocaleString('de-DE');
  const rest = String(betrag % 100).padStart(2, '0');
  return `${vorzeichen}${euro},${rest} €`;
}

// "2026-03-07" -> "07.03.2026"
function datumDeutsch(iso) {
  const [jahr, monat, tag] = iso.split('-');
  return `${tag}.${monat}.${jahr}`;
}
```

## Prüfen
Nach Änderungen kurz testen, zum Beispiel in der Browser-Konsole:
- `textZuCent("0,1") + textZuCent("0,2") === 30`
- `centZuText(123456) === "1.234,56 €"`
- `centZuText(-5) === "-0,05 €"`
- `datumDeutsch("2026-03-07") === "07.03.2026"`

## Umstellung bestehender Daten
Ältere Daten (Schlüssel `finanzapp.buchungen.v1`) speichern `betrag` in Euro als Kommazahl.
Seit Version 2 liegen die Daten unter `finanzapp.daten.v2` mit `betragCent` (umgesetzt in
`alteBuchungUmwandeln` in `app.js`). Alte Daten werden einmalig mit `Math.round(betrag * 100)`
umgewandelt. Das ist die einzige erlaubte Ausnahme von Regel 2. Den alten Schlüssel nicht löschen.
Der Import von Sicherungen muss beide Formate verstehen. Bei künftigen Formatänderungen gilt dasselbe
Muster: neuer Schlüssel (`v3`), alte Daten umwandeln, alten Schlüssel behalten.
