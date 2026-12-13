#!/bin/sh
# usage: l7eval.sh <worktree> <out.jsonl> [seeds] [jobs]
WT=$1; OUT=$2; SEEDS=${3:-"1 2 3 4 5 6 7 8 9 10"}; J=${4:-3}
cd "$WT" || exit 1
: > "$OUT"
for s in $SEEDS; do for v in default progressed; do echo "$s $v"; done; done | \
  xargs -P "$J" -n 2 sh -c 'npx tsx tools/qa/acceptance/levels/L7/escortRuns.ts --seeds $0 --saves $1 2>/dev/null' >> "$OUT"
python3 - "$OUT" <<'PY'
import json,sys,statistics as st
rows=[json.loads(l) for l in open(sys.argv[1]) if l.startswith('{')]
rows.sort(key=lambda r:(r['seed'],r['save']))
b=[r['boarded']/r['evacuees']*100 for r in rows]
lost=[r['dead']+r['turned'] for r in rows]
print(f"n={len(rows)} complete={sum(r['completed'] for r in rows)} board% mean={st.mean(b):.1f} median={st.median(b):.1f} min={min(b):.0f} evac lost total={sum(lost)} mean={st.mean(lost):.2f} soldiers lost={sum(r['soldiersLost'] for r in rows)} courierDeaths={sum(r['courierDeaths'] for r in rows)} tailFar={sum(r['tailFarSeconds'] for r in rows):.0f}s")
for r in rows: print(r['seed'],r['save'][:4],r['boarded'],'/',r['evacuees'],'dead',r['dead'],'turned',r['turned'],'sold',r['soldiersLost'],'cd',r['courierDeaths'],'tail',r['tailFarSeconds'],r['maxTailM'],r['simSeconds'])
PY
