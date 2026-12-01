#!/usr/bin/env bash
# Datenschutz-Prüfung: sucht in allen Dateien, die ins Git-Repository kämen,
# nach IBANs, Kartennummern, Passwörtern und privaten Datendateien.
# Exit-Code 0 = alles ok, 1 = Funde.

cd "$(git rev-parse --show-toplevel)" || exit 2

# Dateien des Skills selbst enthalten Suchmuster und werden übersprungen.
DIESER_ORDNER=".claude/skills/datenschutz-check/"

DATEIEN=()
while IFS= read -r datei; do
  [[ "$datei" == "$DIESER_ORDNER"* ]] && continue
  [[ -f "$datei" ]] && DATEIEN+=("$datei")
done < <(git ls-files --cached --others --exclude-standard)

funde=0

melde() {  # $1 = Kategorie, $2 = Treffer im Format datei:zeile:inhalt
  while IFS= read -r zeile; do
    [[ -z "$zeile" ]] && continue
    ort="${zeile%%:*}"; rest="${zeile#*:}"; nr="${rest%%:*}"
    echo "❌ $1 – $ort (Zeile $nr)"
    funde=$((funde + 1))
  done <<< "$2"
}

if ((${#DATEIEN[@]} > 0)); then
  # IBAN: 2 Buchstaben, 2 Ziffern, danach 11–30 Zeichen in Blöcken (mit/ohne Leerzeichen).
  # Platzhalter aus lauter Nullen wird ignoriert.
  treffer=$(grep -nIE '[A-Z]{2}[0-9]{2}( ?[A-Z0-9]{4}){3,7}( ?[A-Z0-9]{1,4})?' "${DATEIEN[@]}" 2>/dev/null \
    | grep -vE 'DE00( ?0000){4} ?00')
  melde "Mögliche IBAN" "$treffer"

  # Kreditkarten: 4 Blöcke à 4 Ziffern (mit Leerzeichen/Bindestrich) oder 15–16 Ziffern am Stück
  treffer=$(grep -nIE '(^|[^0-9])([0-9]{4}[ -]){3}[0-9]{1,4}([^0-9]|$)|(^|[^0-9.])[0-9]{15,16}([^0-9]|$)' "${DATEIEN[@]}" 2>/dev/null \
    | grep -vE 'DE00( ?0000){4} ?00')
  melde "Mögliche Kartennummer" "$treffer"

  # Passwörter / Schlüssel mit Wert
  treffer=$(grep -nIiE '(passwort|password|passwd|pwd|secret|api[_-]?key|access[_-]?token|auth[_-]?token|pin)["'"'"']?[[:space:]]*[:=][[:space:]]*["'"'"'][^"'"'"']{4,}' "${DATEIEN[@]}" 2>/dev/null)
  melde "Mögliches Passwort/Geheimnis" "$treffer"

  # Bekannte Token-Formate und private Schlüssel
  treffer=$(grep -nIE 'gh[pousr]_[A-Za-z0-9]{20,}|sk-[A-Za-z0-9_-]{20,}|AKIA[0-9A-Z]{16}|-----BEGIN [A-Z ]*PRIVATE KEY-----' "${DATEIEN[@]}" 2>/dev/null)
  melde "Token oder privater Schlüssel" "$treffer"
fi

# Private Datendateien, die nicht ins Repository gehören
for datei in "${DATEIEN[@]}"; do
  case "$datei" in
    *finanzen-sicherung-*.json|*.csv|*.xlsx|*.xls|*.ofx|*.qif|*.mt940|*.sta|*.pdf|.env|.env.*|*/.env|*.pem|*.key)
      echo "❌ Private Datei würde committet – $datei"
      funde=$((funde + 1)) ;;
  esac
done

if ((funde > 0)); then
  echo
  echo "Datenschutz-Check: $funde Auffälligkeit(en). Bitte prüfen, bevor committet wird."
  exit 1
fi
echo "✅ Keine Auffälligkeiten (${#DATEIEN[@]} Dateien geprüft)."
