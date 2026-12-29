#!/bin/sh
# glance_hard.sh PAGE PAGE_LOW OUT HEALTHY,INFECTED [HEALTHY,INFECTED ..] [HEALTHY ..]: 96 numbered pictures on two sheets, one person each; people, light and near or distance model all mixed, most from behind.
# HEALTHY alone: somebody in dull, dark or worn clothes without an infected twin, or faded clothes alone give the answer away. Neither that nor how many are infected is told to the judge, who has not seen these figures yet.
# The solution goes to OUT-solution.txt, never into a message. glance_score.py OUT-solution.txt 3,7,12 counts both mistakes. Pages as for glance.sh. N=.. pictures per light and page, 24.
[ $# -ge 4 ] || { sed -n 2,4p "$0"; exit 1; }
cd "$(dirname "$0")/../../.."; A=$1; B=$2; P=${3%.jpg}; shift 3; export N=${N:-24}; L=$(python3 -c 'import json, sys; print(json.dumps([a.split(",") for a in sys.argv[1:]]))' "$@")
for q in high low; do page=$A; back=; [ $q = low ] && page=$B && back=webgl
JPG="$P-$q.jpg" GPU=short GPU_NAME="infected from behind" node --import tsx tools/filmqa/probe.mts "globalThis.n = $N; globalThis.pairs = $L; globalThis.seed = $(python3 -c 'import secrets; print(1 + secrets.randbelow(10 ** 9))'); $(cat tools/filmfig/kit/glance_hard.js)" "$page" $back < /dev/null 2>&1 | grep -v '^waiting' > "$P-$q.txt"; grep -q '"said"' "$P-$q.txt" || { echo "no pictures from $page"; grep -m1 Error "$P-$q.txt"; exit 1; }; done
python3 - "$P" <<'E2'
import json, os, secrets, sys; from PIL import Image, ImageDraw
o = sys.argv[1]; W, H, n = 200, 220, int(os.environ['N']); cells = []; r = secrets.SystemRandom()
for q in ('high', 'low'):
    a = Image.open(f'{o}-{q}.jpg').convert('RGB'); top = a.height - 2 * H; t = open(f'{o}-{q}.txt').read()
    for i, x in enumerate(json.loads(t[t.index('{'):])['said']): cells.append((a.crop((i % n * W, top + i // n * H, (i % n + 1) * W, top + (i // n + 1) * H - 14)), {**x, 'model': q}))
r.shuffle(cells); out = []; half = (len(cells) + 1) // 2
for k in (0, 1):
    part = cells[k * half:(k + 1) * half]; s = Image.new('RGB', (8 * W, -(-len(part) // 8) * (H - 8)), (12, 12, 12)); d = ImageDraw.Draw(s)
    for i, (p, x) in enumerate(part): at = (i % 8 * W, i // 8 * (H - 8)); s.paste(p, at); d.rectangle((*at, at[0] + 24, at[1] + 14), fill=(0, 0, 0)); d.text((at[0] + 4, at[1] + 2), str(k * half + i + 1), fill=(255, 255, 255)); out.append(json.dumps({'n': k * half + i + 1, **x}))
    s.save(f'{o}-{k + 1}.jpg', quality=90)
open(o + '-solution.txt', 'w').write('\n'.join(out) + '\n'); print('from behind', sum(c[1]['back'] for c in cells), 'of', len(cells))
E2
echo "sheets $P-1.jpg $P-2.jpg, solution in $P-solution.txt"
