#!/bin/sh
# Phase 0 fixture capture, round 2: corrected set syntax + edge cases
set -u
POIETIC="$HOME/.swiftpm/bin/poietic"
DIR="$(cd "$(dirname "$0")" && pwd)"
RAW="$DIR/raw"
WORK="$DIR/work"

cd "$WORK" || exit 1
export POIETIC_DESIGN="$WORK/design.poietic"

cap() {
  name="$1"
  id="$2"
  shift 2
  "$@" >"$RAW/$id-$name.out" 2>"$RAW/$id-$name.err"
  echo "exit=$?" >>"$RAW/$id-$name.err"
  echo "== $id $name =="
}

# corrected: set takes <ref> <attr> <value>
cap set-attr 20 "$POIETIC" edit set account formula 250
cap get-attr 21 sh -c "$POIETIC export -o - | head -c 400"

# broken model for validate issues
cap add-broken 22 "$POIETIC" edit add Stock name=broken formula=nonexistent
cap validate-broken 23 "$POIETIC" validate
cap run-broken 24 "$POIETIC" run -f csv -o -
cap remove-broken 25 "$POIETIC" edit remove broken

# unknown refs
cap connect-bad 26 "$POIETIC" edit connect Flow nosuch account
cap set-bad 27 "$POIETIC" edit set nosuch formula 1

# auto-parameters: disconnect then auto
cap disconnect 28 "$POIETIC" edit remove 19
cap validate-missing 29 "$POIETIC" validate
cap auto-params 30 "$POIETIC" edit auto-parameters -v
cap validate-after 31 "$POIETIC" validate

# metamodel for a type
cap metamodel-stock 32 "$POIETIC" metamodel Stock -f markdown

# help texts for key commands
cap help-run 33 "$POIETIC" run --help
cap help-export-svg 34 "$POIETIC" export-svg --help
cap help-auto 35 "$POIETIC" edit auto-parameters --help
cap help-remove 36 "$POIETIC" edit remove --help
cap help-undo 37 "$POIETIC" edit undo --help
cap help-layout 38 "$POIETIC" edit layout --help
cap help-align 39 "$POIETIC" edit align --help
cap help-import 40 "$POIETIC" import --help
cap help-export 41 "$POIETIC" export --help
cap help-metamodel 42 "$POIETIC" metamodel --help
cap help-create-plane 43 "$POIETIC" edit create-plane --help

# svg + dot
cap export-svg 44 "$POIETIC" export-svg -o "$WORK/diagram.svg"
cap write-dot-f 45 sh -c "$POIETIC write-dot -o - -l name | head -c 600"
