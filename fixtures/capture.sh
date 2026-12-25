#!/bin/sh
# Capture structured CLI output from a poietic-tool v0.12+ session.
# Records exact stdout/stderr for selected commands into fixtures/raw/<nn>-<name>.{out,err}
set -u
POIETIC="${POIETIC_BIN:-$HOME/.swiftpm/bin/poietic}"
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

cap new             "$POIETIC" new --json
cap info            "$POIETIC" info --json
cap add-stock       "$POIETIC" edit add Stock name=account formula=100 --json
cap add-aux         "$POIETIC" edit add Auxiliary name=rate formula=0.02 --json
cap add-flow        "$POIETIC" edit add FlowRate name=interest formula="account * rate" --json
cap connect-flow    "$POIETIC" edit connect Flow interest account --json
cap connect-param   "$POIETIC" edit connect Parameter rate interest --json
cap auto-parameters "$POIETIC" edit auto-parameters --json
cap validate        "$POIETIC" validate --json
cap list-objects    "$POIETIC" list objects --json
cap inspect         "$POIETIC" inspect account --json
cap info-after      "$POIETIC" info --json
cap extract         "$POIETIC" extract -o -
cap run-inline      "$POIETIC" run --inline-result --final-time 10 --time-step 1 --solver rk4 --name-format display --json
cap metamodel-stock "$POIETIC" metamodel Stock --json
cap features        "$POIETIC" features --json
cap write-dot       "$POIETIC" write-dot -o "$WORK/diagram.dot" -l name --json
cap export-svg      "$POIETIC" export-svg -o "$WORK/diagram.svg" --json
cap unknown-object  "$POIETIC" edit set nosuch formula=1 --json
cap invalid-add     "$POIETIC" edit add Stock formula=1 --json

echo "captured to $RAW"
