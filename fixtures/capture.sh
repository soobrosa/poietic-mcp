#!/bin/sh
# Phase 0 fixture capture: run the README bank-account session and record
# exact stdout/stderr for every command into fixtures/raw/<nn>-<name>.{out,err}
set -u
POIETIC="$HOME/.swiftpm/bin/poietic"
DIR="$(cd "$(dirname "$0")" && pwd)"
RAW="$DIR/raw"
WORK="$DIR/work"
mkdir -p "$RAW" "$WORK"
rm -f "$WORK"/design.poietic "$RAW"/*

n=0
cap() {
  name="$1"; shift
  n=$((n+1))
  id=$(printf "%02d" "$n")
  "$@" >"$RAW/$id-$name.out" 2>"$RAW/$id-$name.err"
  echo "exit=$?" >>"$RAW/$id-$name.err"
  echo "== $id $name =="
}

cd "$WORK" || exit 1

export POIETIC_DESIGN="$WORK/design.poietic"

cap new            "$POIETIC" new
cap file-type      sh -c 'if [ -d design.poietic ]; then echo BUNDLE; ls design.poietic; else echo FILE; ls -la design.poietic; fi'
cap info-1         "$POIETIC" info
cap add-stock      "$POIETIC" edit add Stock name=account formula=100
cap add-aux        "$POIETIC" edit add Auxiliary name=rate formula=0.02
cap add-flow       "$POIETIC" edit add FlowRate name=interest formula="account * rate"
cap connect-flow   "$POIETIC" edit connect Flow interest account
cap connect-param1 "$POIETIC" edit connect Parameter rate interest
cap connect-param2 "$POIETIC" edit connect Parameter account interest
cap info-2         "$POIETIC" info
cap list-formulas  "$POIETIC" list formulas
cap export         "$POIETIC" export -o -
cap validate       "$POIETIC" validate
cap set-attr       "$POIETIC" edit set account formula=250
cap run            "$POIETIC" run -f csv -o -
cap add-unwanted   "$POIETIC" edit add Stock name=unwanted formula=0
cap undo           "$POIETIC" edit undo
cap metamodel      "$POIETIC" metamodel -f markdown
cap write-dot      "$POIETIC" write-dot -o - -l name

echo "captured to $RAW"
