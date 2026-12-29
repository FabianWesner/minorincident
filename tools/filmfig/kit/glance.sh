#!/bin/sh
# glance.sh HEALTHY INFECTED PAGE PAGE_LOW OUT.jpg [SEED]: can one tell the infected from the healthy at a glance? Five of each, mixed, at game distance, by day and night.
# PAGE: a published film page with both figures (WebGPU). PAGE_LOW: the same with their first distance models under the same names (WebGL): the film page has no LOW setting of its own.
# Who is infected goes to OUT-solution.txt, never to the screen or into a message: somebody else guesses first, one look per row. At most one mistake in 40, none where face or hands show.
[ $# -ge 5 ] || { sed -n 2,4p "$0"; exit 1; }
cd "$(dirname "$0")/../../.."; P=${5%.jpg}; K=${6:-$(python3 -c 'import secrets; print(secrets.randbelow(10 ** 9))')}; : > "$P-solution.txt"
for q in high low; do for l in Day Night; do K=$((K + 97)); page=$3; back=; [ $q = low ] && page=$4 && back=webgl
JPG="$P-$q-$l.jpg" GPU=short GPU_NAME="healthy or infected at a glance" node --import tsx tools/filmqa/probe.mts "globalThis.pick = ['$1', '$2']; globalThis.seed = $K; globalThis.lamp = '$l'; globalThis.title = '$q, $l'; $(cat tools/filmfig/kit/glance.js)" "$page" $back < /dev/null 2>&1 | grep -v waiting | tr -d '\n ' | tail -c 300 | sed "s/^/$q $l /" >> "$P-solution.txt"; echo >> "$P-solution.txt"; done; done
[ "$(grep -c infected "$P-solution.txt")" = 4 ] || { echo "glance: a row is missing, see $P-solution.txt"; exit 1; }
python3 - "$P" <<'P'
import sys; from PIL import Image
o = sys.argv[1]; a = [Image.open(f'{o}-{q}-{l}.jpg').convert('RGB') for q in ('high', 'low') for l in ('Day', 'Night')]; r = Image.new('RGB', (max(i.width for i in a), sum(i.height for i in a))); y = 0
for i in a: r.paste(i, (0, y)); y += i.height
r.save(o + '.jpg', quality=90)
P
echo "sheet $P.jpg, solution in $P-solution.txt"
