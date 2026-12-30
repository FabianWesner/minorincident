#!/bin/sh
# figure.sh --light NAME ..: only the two light versions anew, after a change in light.py or lod.py, from the finished near figure; that one is not touched (compared byte for byte at the end). Two at a time (JOBS=1: one).
# Asks all that asks the light versions in a build: bones.py, light_cloth.ts, the picture of the light bodies (light.jpg), and packs again. Only when they are good do they come to their place; the ones before then lie in figures/NAME/before-light-TIME.
# Otherwise nothing is replaced and the new ones lie in figures/NAME/light-failed. sheet.jpg stays that of the build: its last row shows the light versions from before, light.jpg the new ones.
{ cd "$(dirname "$0")/.."; export FIGURES=${FIGURES:-${MI_PIXAR:-/Users/wesner/Workspace/mi-pixar}/figures}
AT=$(git rev-parse --short "${AT:-HEAD}") || exit 1; export AT; K=${TMPDIR:-/tmp}/figkit-$AT; ROOT=$K.tools       # the last commit, in the folders figure.sh takes
[ -e "$K/.ready" ] || { C=$K.$$; mkdir -p "$C" && git archive "$AT" . | tar -x -C "$C" && touch "$C/.ready" && mv "$C" "$K"; } || exit 1
[ -e "$ROOT/.ready" ] || { C=$ROOT.$$; mkdir -p "$C/tools/filmfig" && git -C ../.. archive "$AT" tools/filmmotion tools/filmlab package.json tsconfig.json | tar -x -C "$C" && cp -R "$K/." "$C/tools/filmfig/" && ln -s "$(cd ../.. && pwd)/node_modules" "$C/node_modules" && touch "$C/.ready" && mv "$C" "$ROOT"; } || exit 1
[ "$1" = --light ] && { shift; [ -n "$1" ] || { echo "figure.sh --light NAME .."; exit 1; }; echo "$@" | tr ' ' '\n' | xargs -P "${JOBS:-2}" -I{} sh kit/relight.sh --one {}; exit; }
n=$2; P=$FIGURES/$n; PACK=$(cd ../.. && pwd); [ -e "$P/$n.glb" ] || { echo "$n: no finished figure"; exit 1; }
[ "$(df -g "$P" | awk 'NR==2 {print $4}')" -ge 4 ] || { echo "less than 4 GB free on the disk"; exit 1; }
D=${TMPDIR:-/tmp}/figlight-$$; O=$D/$n; mkdir -p "$O"; trap 'rm -rf "$D"' EXIT; cp -p "$P/$n.glb" "$P/$n.json" "$O/" || exit 1; STOP=
for V in lod1 lod2; do for TRY in 1 2; do          # Blender itself falls over now and then: once more
  NAME="$n-light" sh "$K/blender.sh" -P "$K/kit/light.py" -- "$O/$n.glb" "$O/$n.$V.glb" $([ $V = lod2 ] && echo small) > "$O/$n.$V.txt" 2>&1 && break; rm -f "$O/$n.$V.glb"; done
  [ -e "$O/$n.$V.glb" ] && python3 "$K/kit/bones.py" "$O/$n.$V.glb" >> "$O/$n.$V.txt" 2>&1 || { grep -a Error "$O/$n.$V.txt" | tail -3; echo "$n: no $V, nothing changed"; exit 1; }; done
cd "$ROOT"; export FIGURES=$D
nice -n 10 node --import tsx tools/filmfig/kit/light_cloth.ts "$O/$n.glb" --picture="$O/light" > "$O/light_cloth.txt" 2>&1 || STOP=light_cloth
nice -n 10 python3 tools/filmfig/kit/light_check.py "$O/$n.glb" "$O/light.jpg" row > "$O/light.txt" 2>&1 || echo "$n: no picture of the light bodies"
cmp -s "$O/$n.glb" "$P/$n.glb" || { echo "$n: the near figure has changed meanwhile, nothing replaced"; exit 1; }
rm "$O/$n.glb" "$O/$n.json"; put() { for f in "$O"/*; do cp -p "$f" "$1/.new$$" && mv -f "$1/.new$$" "$1/${f##*/}"; done; }
[ -z "$STOP" ] || { mkdir -p "$P/light-failed"; put "$P/light-failed"; echo "$n: STOPPED by $STOP, nothing replaced, the new ones in $P/light-failed"; grep -h '^BAD' "$O/light_cloth.txt" | cut -c1-200; exit 1; }
Z=$P/before-light-$(date +%m%d-%H%M%S); mkdir -p "$Z"; for f in "$O"/*; do [ ! -e "$P/${f##*/}" ] || cp -p "$P/${f##*/}" "$Z/"; done; put "$P"
(cd "$PACK"; nice -n 10 node --import tsx tools/filmpack/pack.ts "$P/packed" "$P/$n.glb" "$P/$n.lod1.glb" "$P/$n.lod2.glb") > "$P/packed.txt" 2>&1 || echo "$n: NOT PACKED, the light versions themselves are good"
echo "$n: light versions new and good, in $P. $(grep -ohE 'LIGHT .*corners' "$P/$n".lod[12].txt | grep -oE '[0-9]+ triangles' | tr '\n' ' ')"; exit 0
}
