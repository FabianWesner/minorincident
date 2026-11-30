#!/bin/sh
# PO 11-30 rebalance receipt: native stand-and-shoot probe for several arenas x tiers in parallel (foreground, waits for all).
# Usage: sh tools/qa/diag/l8-arena-batch.sh <out-dir> "flamingo lion monkey" "high low" [extra env, e.g. STAND=9]
out=$1; arenas=$2; tiers=${3:-"high low"}; shift 3 2>/dev/null
mkdir -p "$out"
for a in $arenas; do for t in $tiers; do
  env "$@" ARENA=$a TIER=$t CAP=${CAP:-240} node --import tsx/esm tools/qa/diag/l8-arena-standshoot.ts ${SEED:-1808} > "$out/$a-$t.txt" 2>&1 &
done; done
wait
for f in "$out"/*.txt; do echo "== $f"; grep -E "CLEARED|deaths|pressure" "$f"; done
