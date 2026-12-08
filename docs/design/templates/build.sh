#!/usr/bin/env bash
# Compile the D.8 template sketches to PDF and PNG, twice, and check the PDFs are byte-identical.
# Usage: docs/design/templates/build.sh   (needs the Typst CLI pinned in decision 0006)
set -euo pipefail

cd "$(dirname "$0")"
OUT=out
mkdir -p "$OUT"

# Fixed timestamp for the PDF metadata (the app uses the variant's updatedAt; decision 0006).
export SOURCE_DATE_EPOCH=1796774400 # 2026-12-09T00:00:00Z

# name  template  model                 theme
RENDERS=(
  "classic-en    classic.typ  /data/cv.en-ch.json      /themes/classic.json"
  "sidebar-de    sidebar.typ  /data/cv.de-ch.json      /themes/sidebar.json"
  "compact-en    compact.typ  /data/cv.en-ch.json      /themes/compact.json"
  "letter-de     letter.typ   /data/letter.de-ch.json  /themes/sidebar.json"
  "letter-en     letter.typ   /data/letter.en-ch.json  /themes/classic.json"
)

compile() { # template model theme output [extra typst args]
  typst compile --root . --ignore-system-fonts --font-path fonts \
    --input "model=$2" --input "theme=$3" "${@:5}" "$1" "$4"
}

rm -f "$OUT"/*.pdf "$OUT"/*.png
for r in "${RENDERS[@]}"; do
  read -r name tpl model theme <<<"$r"
  compile "$tpl" "$model" "$theme" "$OUT/$name.pdf"
  compile "$tpl" "$model" "$theme" "$OUT/$name.again.pdf"
  if cmp -s "$OUT/$name.pdf" "$OUT/$name.again.pdf"; then
    echo "$name: byte-identical across two runs"
  else
    echo "$name: PDFs DIFFER between runs" >&2
    exit 1
  fi
  rm "$OUT/$name.again.pdf"
  compile "$tpl" "$model" "$theme" "$OUT/$name-{p}.png" --ppi 110
done
ls -la "$OUT"
