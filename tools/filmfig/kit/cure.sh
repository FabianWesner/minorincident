#!/bin/sh
# figure.sh --cure NAME ..: a figure stopped for skin that comes through its cloth, cured without a new build. Two at a time (JOBS=1: one); FIRST=1 goes ahead in the queue of Blender, which only the light versions need.
# Takes figures/NAME/failed, or the figure in its place when nothing newer failed; gives the covered skin the cloth (skin_under.ts), makes the light versions, asks the four checks of cloth and light_cloth.
# Only when ALL are good, and nothing else had stopped it, it comes to its place; the failed files and the ones it replaces then lie in figures/NAME/before-cure-TIME. Otherwise it goes to failed with a new WHY.txt and the good figure stays.
# The photographs are those of the build: colour and shape of what one sees do not change.
{ cd "$(dirname "$0")/.."; export FIGURES=${FIGURES:-${MI_PIXAR:-/Users/wesner/Workspace/mi-pixar}/figures}; H=$FIGURES; A=$(date +%m%d-%H%M%S)
# the state of the last commit, as figure.sh takes it, in the same folders: files lying open here may be half written
AT=$(git rev-parse --short "${AT:-HEAD}") || exit 1; export AT; K=${TMPDIR:-/tmp}/figkit-$AT; ROOT=$K.tools
[ -e "$K/.ready" ] || { C=$K.$$; mkdir -p "$C" && git archive "$AT" . | tar -x -C "$C" && touch "$C/.ready" && mv "$C" "$K"; } || exit 1
[ -e "$ROOT/.ready" ] || { C=$ROOT.$$; mkdir -p "$C/tools/filmfig" && git -C ../.. archive "$AT" tools/filmmotion tools/filmlab package.json tsconfig.json | tar -x -C "$C" && cp -R "$K/." "$C/tools/filmfig/" && ln -s "$(cd ../.. && pwd)/node_modules" "$C/node_modules" && touch "$C/.ready" && mv "$C" "$ROOT"; } || exit 1
[ "$1" = --cure ] && { shift; [ -n "$1" ] || { echo "figure.sh --cure NAME .."; exit 1; }; echo "$@" | tr ' ' '\n' | xargs -P "${JOBS:-2}" -I{} sh kit/cure.sh --one {}; exit; }
n=$2; P=$H/$n; F=$P/failed; I=$F; stamp() { stat -f %m "$1" 2>/dev/null; }
[ -e "$F/$n.glb" ] && ! [ "$P/$n.glb" -nt "$F/$n.glb" ] || I=$P; [ -e "$I/$n.glb" ] && [ -e "$I/$n.json" ] || { echo "$n: no finished file to cure"; exit 1; }
REST=; [ $I = "$P" ] || REST=$(sed -n 's/.*stopped by://p' "$F/WHY.txt" | tr ' ' '\n' | grep -vx -e shoulder -e layers -e under -e stretch -e light_cloth -e '' | tr '\n' ' ')
[ "$(df -g "$P" | awk 'NR==2 {print $4}')" -ge 4 ] || { echo "less than 4 GB free on the disk"; exit 1; }
D=${TMPDIR:-/tmp}/figcure-$$; O=$D/$n; mkdir -p "$O"
PACK=$(cd ../.. && pwd); WAS=$(stamp "$I/$n.glb"); NOW=$(stamp "$P/$n.glb") LAST=$(stamp "$F/$n.glb"); STOP=
for f in "$I"/*; do case ${f##*/} in before-*|failed|replaced|taken|packed|WHY.txt|sheet-before.jpg|shoulder-*|*.exit|*.lod[12].*) ;; *) cp -Rp "$f" "$O/";; esac; done
cd "$ROOT"; export FIGURES=$D; kit() { nice -n 10 node --import tsx tools/filmfig/kit/"$@"; }
# hidden cloth that came out in motion (stop "under") moves with the cloth over it; for that the covered skin is first skin again
if [ "$(cat "$I/under.exit" 2>/dev/null)" = 1 ]; then kit skin_under.ts "$O/$n.glb" "$O/$n.back" --back > /dev/null 2>&1 && mv "$O/$n.back" "$O/$n.glb" && { [ ! -e "$O/skin_under.txt" ] || mv "$O/skin_under.txt" "$O/skin_under.old"; }; kit under.ts "$O/$n.glb" --hold="$O/$n.hold" > "$O/under_hold.txt" 2>&1; [ ! -s "$O/$n.hold" ] || mv "$O/$n.hold" "$O/$n.glb"; fi
kit skin_under.ts "$O/$n.glb" "$O/$n.new" > "$O/skin_under.new" 2>&1 && mv "$O/$n.new" "$O/$n.glb" || { grep -h Error "$O/skin_under.new"; echo "$n: the step itself failed, nothing changed"; exit 1; }; mv "$O/skin_under.new" "$O/skin_under.txt"   # one that has had the step gets it anew, from its skin as built: skin_under.ts takes the old one back first and reads its length from skin_under.txt
for V in lod1 lod2; do NAME="$n-cure" sh "$K/blender.sh" -P "$K/kit/light.py" -- "$O/$n.glb" "$O/$n.$V.glb" $([ $V = lod2 ] && echo small) > "$O/$n.$V.txt" 2>&1 && python3 "$K/kit/bones.py" "$O/$n.$V.glb" >> "$O/$n.$V.txt" 2>&1 || { grep -a "Error" "$O/$n.$V.txt" | tail -3; echo "$n: no $V, nothing changed"; exit 1; }; done
for C in shoulder layers under stretch; do kit $C.ts "$O/$n.glb" > "$O/$C.txt" 2>&1; E=$?; echo $E > "$O/$C.exit"; [ $E = 0 ] || STOP="$STOP $C"; done
kit light_cloth.ts "$O/$n.glb" --picture="$O/light" > "$O/light_cloth.txt" 2>&1 || STOP="$STOP light_cloth"
[ "$(stamp "$I/$n.glb")" = "$WAS" ] && [ "$(stamp "$P/$n.glb")" = "$NOW" ] && [ "$(stamp "$F/$n.glb")" = "$LAST" ] || { echo "$n: somebody has built it meanwhile, nothing changed; the cured one lies in $O"; exit 1; }
SAY=$(grep -h '^BAD' "$O"/shoulder.txt "$O"/layers.txt "$O"/under.txt "$O"/stretch.txt "$O"/light_cloth.txt | cut -c1-170)
all() { mkdir -p "$2"; for f in "$1"/*; do case ${f##*/} in failed|before-*) ;; *) if [ -d "$f" ]; then all "$f" "$2/${f##*/}"; else cp -p "$f" "$2/.new$$" && mv -f "$2/.new$$" "$2/${f##*/}"; fi;; esac; done; }
if [ -z "$STOP$REST" ]; then
  cd "$PACK"; nice -n 10 node --import tsx tools/filmpack/pack.ts "$O/packed" "$O/$n.glb" "$O/$n.lod1.glb" "$O/$n.lod2.glb" > "$O/packed.txt" 2>&1 || echo "$n: NOT PACKED, the figure itself is good"
  Z=$P/before-cure-$A; [ ! -e "$P/$n.glb" ] || all "$P" "$Z/figure"; [ ! -e "$F" ] || { mkdir -p "$Z"; mv "$F" "$Z/failed"; }; all "$O" "$P"; echo "$n: cured, good, in $P. $(tail -1 "$O/skin_under.txt" | cut -c1-90)"; exit 0; fi
[ ! -e "$F/$n.glb" ] || { mkdir -p "$F/before-cure-$A"; for f in "$F/$n".glb "$F/$n".lod[12].glb "$F"/shoulder-*.jpg "$F/WHY.txt"; do [ ! -e "$f" ] || mv "$f" "$F/before-cure-$A/"; done; }
all "$O" "$F"; echo "$(date '+%d %b %H:%M') state $AT, after the cure of covered skin, stopped by:$STOP${REST:+ $REST}" > "$F/WHY.txt"; echo "$n: STILL STOPPED by:$STOP${REST:+ $REST(from its build)}, in $F
$SAY"; exit 1
}
