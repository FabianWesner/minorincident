#!/bin/sh
# v3-l8l10: queue a playtest through the pool wrapper (fair exclusive reservation, <=584 s).
# usage: v3-run.sh <out-name> <play.ts args...>
name="$1"; shift
for attempt in 1 2 3 4 5; do
  rm -rf "test-results/playtest/$name"
  E2E_PORT=${E2E_PORT:-5431} E2E_RESERVATION_SECONDS=600 npx tsx tools/browser-pool/wrapper.ts shared npx tsx tools/playtest/play.ts "$@" --out "test-results/playtest/$name"
  if grep -q '"runs": \[\]' "test-results/playtest/$name/summary.json" 2>/dev/null; then echo "retry $attempt"; sleep 20; else break; fi
done
echo FINISHED "$name"
