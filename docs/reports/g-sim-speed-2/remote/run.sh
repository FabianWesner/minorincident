#!/bin/sh
# g-sim-speed-2 bundled proof (runs on the runner, in the synced worktree copy)
R=docs/reports/g-sim-speed-2/remote
mkdir -p $R
date -u +%FT%TZ > $R/started.txt
npx tsx tools/sim-runner/fingerprint.ts --compare tests/fixtures/sim-fingerprint/base.json --jobs 2 > $R/fingerprints.txt 2>&1
echo "fingerprint exit $?" >> $R/fingerprints.txt
tail -5 $R/fingerprints.txt
npx tsx tools/headless/cli.ts run --levels all --jobs 2 --out $R/bots.json > $R/bots.log 2>&1
echo "bots exit $?" >> $R/bots.log
tail -3 $R/bots.log
# The file list must exist (a git-ignored list is not synced; an empty list would start the whole suite).
[ -s $R/runnow.list ] || { echo "no file list: vitest skipped" > $R/vitest.txt; exit 0; }
npx vitest run $(cat $R/runnow.list) --maxWorkers=1 > $R/vitest.txt 2>&1
echo "vitest exit $?" >> $R/vitest.txt
tail -6 $R/vitest.txt
date -u +%FT%TZ > $R/finished.txt
