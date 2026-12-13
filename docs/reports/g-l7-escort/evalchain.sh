#!/bin/sh
# usage: evalchain.sh name "patches" [seeds] [jobs]  -- waits for mac-ok heavy, applies patches, runs, reverts
S=/private/tmp/claude-501/s/703325048040/scratchpad
WT=/Users/wesner/Workspace/minorincident/.claude/worktrees/agent-a4332a66c9fc65697
name=$1; patches=$2; seeds=${3:-"$(seq -s ' ' 1 30)"}; J=${4:-2}
cd $WT || exit 1
until sh $S/mac-ok.sh heavy >/dev/null; do sleep 20; done
git checkout -q src
for p in $patches; do patch -s -p1 < test-results/l7esc/patches/cand$p.patch || { echo "patch $p failed"; git checkout -q src; exit 1; }; done
npx tsx tools/qa/acceptance/levels/L7/escortRuns.ts --seeds 2 --saves progressed > $S/$name.smoke 2>&1; grep -q "^{" $S/$name.smoke || { echo "$name smoke failed:"; grep -m3 Error $S/$name.smoke; git checkout -q src; exit 1; }
sh $S/l7eval.sh "$WT" $S/$name.jsonl "$seeds" $J > $S/$name.txt
git checkout -q src
head -1 $S/$name.txt
