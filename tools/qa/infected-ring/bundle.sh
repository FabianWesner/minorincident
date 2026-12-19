#!/bin/bash
# One bundled check of the infected-ring lane for the remote runner (tools/remote/run.sh): default unit/level suite,
# batch determinism/tick fields, architecture guards, the surround-ring probe, the full threat audit and one complete-bot
# pass per level (seed 1). Every step runs; the summary lists each exit code. Results: test-results/infected-ring-bundle.
#   sh tools/remote/run.sh "$PWD" --pull test-results/infected-ring-bundle --env NODE_OPTIONS=--max-old-space-size=6144 -- bash tools/qa/infected-ring/bundle.sh
set -u
OUT=test-results/infected-ring-bundle
rm -rf "$OUT"; mkdir -p "$OUT"
step() { # step <id> <command...>
  id=$1; shift
  t0=$(date +%s)
  "$@" > "$OUT/$id.log" 2>&1
  rc=$?
  echo "$id rc=$rc seconds=$(( $(date +%s) - t0 ))" | tee -a "$OUT/summary.txt"
}
step default npx vitest run --project default --maxWorkers=3 --configLoader runner
step batch npx vitest run --project batch tests/engine/determinism.test.ts tests/engine/tick-fields.test.ts tests/engine/vehicles.test.ts tests/engine/l4-contact.test.ts --maxWorkers=3 --configLoader runner
step architecture npx vitest run --project architecture --maxWorkers=1 --configLoader runner
step probe8 node --import tsx/esm tools/qa/infected-ring/probe.ts --count 8 --out "$OUT/probe"
step probe4 node --import tsx/esm tools/qa/infected-ring/probe.ts --count 4 --out "$OUT/probe"
[ "${SKIP_THREAT:-0}" = 1 ] || step threat node --import tsx/esm tools/qa/threat-audit.ts --levels L1,L2,L3,L4,L5,L6,L7,L8,L9,L10 --maxWorkers 3 --out "$OUT/threat"
[ "${SKIP_SIMS:-0}" = 1 ] || step bots npx tsx tools/sim-runner/index.ts --level all --policy complete --seed 1 --completion-only --out "$OUT/bots.json"
grep -E "Test Files|Tests " "$OUT"/default.log "$OUT"/batch.log "$OUT"/architecture.log >> "$OUT/summary.txt" 2>/dev/null
cat "$OUT/summary.txt"
grep -q "rc=[1-9]" "$OUT/summary.txt" && exit 1
exit 0
