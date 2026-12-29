#!/bin/zsh
# Repairs the TRELLIS body: slits the sleeves from the trunk, adds fingers, ears, hood cords and swept hair locks (locks.py), repaints from the target picture (run1, run2) and by hand (trim).
# Run from the repo root: REFS=<folder with courier-male.trellis.{reference,before}.png> zsh assets/skin.courier-male.trellis/repair/run.sh <empty work folder>
# Python needs numpy, scipy, opencv, xatlas and Pillow (PY). The browser pool must run. build.py made the body this starts from.
set -e
FROM=444a24ff2; ID=skin.courier-male.trellis; ROOT=$PWD; W=${1:a}; H=$ROOT/assets/$ID/repair; export REFS PYTHONDONTWRITEBYTECODE=1 PYTHONPATH=$H:$ROOT/tools/assets
PY=${PY:-$HOME/.venvs/3dpipeline/bin/python}; B=tools/figurebench/build.ts; SKIN=public/assets/models/skinned/$ID
mkdir -p $W/orig
for f in model.glb model.lod1.glb model.lod2.glb; do git show ${FROM}:assets/$ID/$f > $W/orig/$f; done
for l in lod0 lod1 lod2; do git show ${FROM}:$SKIN.$l.webp > $W/orig/$ID.$l.webp; done
if [ ! -f $W/d0.json ]; then # the bench's view of the untouched body
  git checkout $FROM -- $SKIN.glb $SKIN.lod0.webp $SKIN.lod0.mid.webp
  FIGURES=courier-male.trellis npx tsx $B; npx tsx $H/dump.ts tools/figurebench/dist $W/d0
  git checkout HEAD -- $SKIN.glb $SKIN.lod0.webp $SKIN.lod0.mid.webp
fi
cd $W; [ -f fl.npy ] || $PY $H/align.py
for s in bake run0 run1 run2 far; do $PY $H/$s.py; done
cd $ROOT; cp $W/model.glb $W/model.lod1.glb $W/model.lod2.glb assets/$ID/
for l in lod0 lod1 lod2; do $PY - $W/$l.png $SKIN.$l.webp <<'P'
import sys; from PIL import Image; import importlib.util as u
Image.open(sys.argv[1]).save(sys.argv[2], 'WEBP', quality=92, method=6)
s = u.spec_from_file_location('a', 'tools/assets/albedo-low.py'); a = u.module_from_spec(s); s.loader.exec_module(a)
for k, f in a.TIERS.items(): a.downscale(sys.argv[2], a.low_path(sys.argv[2], k), f)
P
done
npx tsx tools/assets/optimize.ts $ID
git checkout -- public/assets/layouts # optimize rewrites them
FIGURES=courier-male.trellis npx tsx $B
