#!/bin/sh
# Rebuild the infected dogs (golden, black, cream) from the scan and the target picture.
#
#   run.sh sculpt   scan -> clean symmetric sculpt -> three reduced halves (needed once)
#   run.sh mesh     fur locks, collar, bell, teeth, tongue, unwrap, weights -> GLBs -> crowd bakes
#   run.sh paint    project the picture, fill the unseen coat, dye the variants -> webp
#
# paint divides the picture by the game's own lighting. It reads that from white/match.jpg in the work
# folder: a 1200 px bench capture of the dog in flat grey (#a0a0a0), infected-idle at 0.32 s, with the
# camera in match.json. Intermediates live in .cache/dog.
set -e
HERE=$(cd "$(dirname "$0")" && pwd)
ROOT=$(cd "$HERE/../../../.." && pwd)
PY=${FIGURE_PYTHON:-$HOME/.venvs/3dpipeline/bin/python}
BLENDER=${BLENDER:-/Applications/Blender.app/Contents/MacOS/Blender}
mkdir -p "$ROOT/.cache/dog"
cd "$ROOT/.cache/dog"
step() { for s in "$@"; do nice -n 10 "$PY" "$HERE/$s.py"; done; }
case "$1" in
  sculpt) step dense sculpt half ;;
  mesh)
    step build export
    cd "$ROOT"
    for coat in "" .black .cream; do
      nice -n 10 "$BLENDER" -b --python-exit-code 1 -P "assets/skin.inf.dog$coat/build.py"
      nice -n 10 npx tsx tools/assets/pack.ts "skin.inf.dog$coat"
    done
    nice -n 10 npx tsx tools/assets/bake-civilians.ts inf.dog inf.dog.black inf.dog.cream
    ;;
  paint) step fill lods ;;
  *) sed -n 2,12p "$0"; exit 1 ;;
esac
