#!/bin/sh
# Proof run for sharded acceptance (runner): the serial qa:accept and accept-sharded.ts on the same levels and source,
# then a row-by-row comparison. Usage: sh tools/qa/accept-proof.sh L1,L4 [slots]   (results in test-results/accept-proof)
set -u
LEVELS=$1 SLOTS=${2:-3} OUT=test-results/accept-proof
rm -rf "$OUT"; mkdir -p "$OUT"
t0=$(date +%s)
QA_ACCEPT_ROOT=$OUT/serial node --import tsx/esm tools/qa/accept.ts --level "$LEVELS" --skip-browser --maxWorkers "$SLOTS" > "$OUT/serial.log" 2>&1
echo "[accept-proof] serial exit $? in $(($(date +%s) - t0)) s"
t0=$(date +%s)
node --import tsx/esm tools/qa/accept-sharded.ts --level "$LEVELS" --slots "$SLOTS" --root "$OUT/sharded" --record > "$OUT/sharded.log" 2>&1
echo "[accept-proof] sharded exit $? in $(($(date +%s) - t0)) s"
cp tools/qa/accept/shard-costs.json "$OUT/" 2>/dev/null
node --import tsx/esm tools/qa/accept-sharded.ts --compare "$OUT/serial" "$OUT/sharded" | tee "$OUT/compare.log" | tail -20
