#!/bin/bash
# One bundled check of the infected-ring lane for the remote runner (tools/remote/run.sh): the surround-ring probes, the
# full threat audit and one complete-bot pass per level (seed 1); unit/level focused tests and relevant architecture
# guards ran locally. Every step runs; the summary lists each exit code. Results: test-results/infected-ring-bundle.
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
step probe8 node --import tsx/esm tools/qa/infected-ring/probe.ts --count 8 --out "$OUT/probe"
step probe4 node --import tsx/esm tools/qa/infected-ring/probe.ts --count 4 --out "$OUT/probe"
[ "${SKIP_THREAT:-0}" = 1 ] || step threat node --import tsx/esm tools/qa/threat-audit.ts --levels L1,L2,L3,L4,L5,L6,L7,L8,L9,L10 --maxWorkers 3 --out "$OUT/threat"
[ "${SKIP_SIMS:-0}" = 1 ] || step bots npx tsx tools/sim-runner/index.ts --level all --policy complete --seed 1 --completion-only --out "$OUT/bots.json"
cat "$OUT/summary.txt"
grep -q "rc=[1-9]" "$OUT/summary.txt" && exit 1
exit 0
