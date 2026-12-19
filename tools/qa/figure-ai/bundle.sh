#!/bin/bash
# One bundled check of the figure-ai lane for the remote runner (tools/remote/run.sh): level tests, the Vitest files
# `npm run test:changed -- --plan` deferred, the architecture guards, the full threat audit, one complete-bot pass per
# level and the fingerprint compare. Every step runs; the summary lists each exit code. Results: test-results/figure-ai-bundle.
#   sh tools/remote/run.sh "$PWD" --pull test-results/figure-ai-bundle --env NODE_OPTIONS=--max-old-space-size=6144 -- bash tools/qa/figure-ai/bundle.sh
set -u
OUT=test-results/figure-ai-bundle
rm -rf "$OUT"; mkdir -p "$OUT"
step() { # step <id> <command...>
  id=$1; shift
  t0=$(date +%s)
  "$@" > "$OUT/$id.log" 2>&1
  rc=$?
  echo "$id rc=$rc seconds=$(( $(date +%s) - t0 ))" | tee -a "$OUT/summary.txt"
}
step levels npx vitest run tests/levels --maxWorkers=3
step focused npx vitest run tests/engine/figure-ai.test.ts tests/engine/group-walk.test.ts tests/engine/infected-flank.test.ts tests/engine/combat.test.ts tests/engine/missions.test.ts \
  tests/engine/world-systems.test.ts tests/engine/l8-uat-1212.test.ts tests/engine/result-attribution.test.ts \
  tests/engine/sim-timing-determinism.test.ts tests/engine/save-progression.test.ts tests/engine/civilian-threat-reaction.test.ts \
  tests/engine/infected-ai.test.ts tests/engine/npcs.test.ts tests/engine/agent-decisions.test.ts tests/engine/refuge-ownership.test.ts \
  tests/engine/contact-damage.test.ts tests/tools/headless-controls.test.ts tests/tools/accept-shards.test.ts \
  tests/shared/render-contracts.test.ts tests/shared/district-gameplay.test.ts --maxWorkers=3
step batch npx vitest run --project batch tests/engine/determinism.test.ts tests/engine/tick-fields.test.ts tests/engine/vehicles.test.ts tests/engine/l4-contact.test.ts --maxWorkers=3
step architecture npx vitest run --project architecture --maxWorkers=1
# The threat audit takes about an hour on the runner and ten minutes on the Mac: SKIP_THREAT=1 leaves it to a local run.
[ "${SKIP_THREAT:-0}" = 1 ] || step threat node --import tsx/esm tools/qa/threat-audit.ts --maxWorkers 3 --out "$OUT/threat"
# SKIP_SIMS=1 leaves the bot passes and the fingerprint compare to a local run (the probe plays every level with the bot).
if [ "${SKIP_SIMS:-0}" != 1 ]; then
step bots npx tsx tools/sim-runner/index.ts --level all --policy complete --seed 1 --completion-only --out "$OUT/bots.json"
step fingerprints npx tsx tools/sim-runner/fingerprint.ts --tiers high --jobs 3 --compare tests/fixtures/sim-fingerprint/base.json
fi
grep -E "Test Files|Tests " "$OUT"/levels.log "$OUT"/focused.log "$OUT"/batch.log "$OUT"/architecture.log >> "$OUT/summary.txt" 2>/dev/null
[ -f "$OUT/fingerprints.log" ] && tail -30 "$OUT/fingerprints.log" > "$OUT/fingerprints-tail.txt"
cat "$OUT/summary.txt"
grep -q "rc=[1-9]" "$OUT/summary.txt" && exit 1
exit 0
