#!/bin/sh
# figure.sh NAME [quick] [nopictures] [work] [fix]: recipe -> GLB, light version, checks, picture sheet in mi-pixar/figures/NAME/
# It is built aside. Only when all checks passed it comes to figures/NAME; one that failed lies in figures/NAME/failed with its pictures and the reason (WHY.txt), and the good one stays.
# mi-pixar/figures belongs to the figure lane; everybody else builds into a folder of his own: FIGURES=/path sh figure.sh NAME
# figure.sh --uses PART            who wears it (hair/mop, trousers/slacks, eyes/green, or a kind: shoes). Names as on the pictures in mi-pixar/library
# figure.sh --commit "TEXT" vest/knit figures/clerk.json: commits only these entries and files, not the lines others are writing in the same table
# figure.sh --rebuild PART         builds exactly these figures and shows them before and after; figure.sh --take NAME: a check stopped one, here or in a plain build, but it looks right; figure.sh --back undoes the last rebuild
# figure.sh --cure NAME ..         skin through the cloth stopped it: cured on the finished file, without a build (kit/cure.sh)
# figure.sh --light NAME ..        only the two light versions anew from the finished figure, after a change in light.py or lod.py; the near one is not touched (kit/relight.sh)
{ cd "$(dirname "$0")"; case $1 in --uses) exec python3 kit/uses.py $2;; --commit) shift; exec python3 kit/mine.py "$@";; --rebuild|--take|--back) exec sh kit/rebuild.sh "$@";; --cure) exec sh kit/cure.sh "$@";; --light) exec sh kit/relight.sh "$@";; esac
N=$1; export FIGURES=${FIGURES:-${MI_PIXAR:-/Users/wesner/Workspace/mi-pixar}/figures}; H=$FIGURES/$N; D=$FIGURES; [ -n "$OLD" ] || D=${TMPDIR:-/tmp}/figbuild-$$; O=$D/$N; mkdir -p "$H" "$O"; T=$(date +%s); L=$O/log.txt; t() { echo "== $1: $(($(date +%s) - T)) s${WAIT:+, $WAIT s of them in the queue}"; }
# at the end, however it ends, the files go to their place: good is only what says so itself (GOOD), not who was stopped from outside. The picture of the build before lies aside, so sheet.jpg is always of this build. A rebuild (OLD) is aside already and sorts for itself
to() { [ ! -e "$1/sheet.jpg" ] || mv -f "$1/sheet.jpg" "$1/sheet-before.jpg"; for f in "$O"/*; do if [ -d "$f" ]; then mkdir -p "$1/${f##*/}" && mv -f "$f"/* "$1/${f##*/}/" 2>/dev/null; else mv -f "$f" "$1/"; fi; done; [ -e "$1/sheet.jpg" ] || echo "$N: no new picture"; }
done_() { C=$?; trap - EXIT; [ -z "$OLD" ] || exit $C
  if [ -n "$GOOD" ]; then to "$H"; echo "$N: good, in $H"
  elif [ -e "$O/$N.glb" ]; then F=$H/failed; mkdir -p "$F"; for f in "$F/$N".glb "$F/$N".lod[12].glb; do [ ! -e "$f" ] || mv -f "$f" "$F/before-${f##*/}"; done; to "$F"; echo "$(date '+%d %b %H:%M') state $AT, stopped by:${STOP:- an error, see the end of the build}" > "$F/WHY.txt"
    [ -e "$H/$N.glb" ] && G="the figure from before stays in $H" || G="there is no good $N yet"; echo "$N FAILED, look in $F; $G. If it looks right all the same: figure.sh --take $N"
  else cat "$O"/motion.txt "$L" > "$H/stopped.txt" 2>/dev/null; echo "$N: stopped before there was a figure, nothing was replaced; $H/stopped.txt"; fi; [ $C != 0 ] || [ -n "$GOOD" ] || C=1; exit $C; }
trap done_ EXIT
# several people edit this folder at the same time: the build and its checks take the last commit (AT=another one), `work` takes the files as they lie here, WITH="file file" the last commit and only these files as they lie here
B=.; AT=$(git rev-parse --short "${AT:-HEAD}") || exit 1; export AT
case " $* ${KIT:+kit} " in *" work "*) ;; *" kit "*) B=$KIT;; *) B=${TMPDIR:-/tmp}/figkit-$AT${WITH:+-with$$}
  [ -e "$B/.ready" ] || { C=$B.$$; mkdir -p "$C" && git archive "$AT" . | tar -x -C "$C" && { [ -z "$WITH" ] || tar -c $WITH | tar -x -C "$C"; } && touch "$C/.ready" && mv "$C" "$B"; } || exit 1;; esac
# the steps in node (motion, life rig, the checks of cloth and soles) take the same state: M is a small tree with the motion and drawing code of that commit and a copy of $B
M=$(cd ../.. && pwd); [ "$B" = . ] || { M=$B.tools; [ -e "$M/.ready" ] || { C=$M.$$; mkdir -p "$C/tools/filmfig" && git -C ../.. archive "$AT" tools/filmmotion tools/filmlab package.json tsconfig.json | tar -x -C "$C" && cp -R "$B/." "$C/tools/filmfig/" && ln -s "$(cd ../.. && pwd)/node_modules" "$C/node_modules" && touch "$C/.ready" && mv "$C" "$M"; } || exit 1; }
# a part that others wear too must not become something else unnoticed
export KIT_HOME=$PWD; U=$B/kit/uses.py; [ ! -e "$U" ] || [ -n "$KIT" ] || python3 "$U" guard "$@" || exit 1
[ ! -e "$U" ] || python3 "$U" since "$N" "${OLD:-$H}"
[ "$(df -g "$O" | awk 'NR==2 {print $4}')" -ge 4 ] || { echo "less than 4 GB free on the disk, not building"; exit 1; }
# every motion value and where it comes from; stops before the build when the recipe leaves out something of the character
python3 -c "import sys, json; sys.path.insert(0, '$B'); sys.dont_write_bytecode = True; from kit import recipe; json.dump({'motion': recipe.load('$N')['motion']}, open('$O/motion.json', 'w'))" && (cd "$M"; node --import tsx tools/filmfig/kit/motion.ts "$O/motion.json") > "$O/motion.txt" 2>&1 || { tail -4 "$O/motion.txt"; exit 1; }
# three Blenders at most over all agents (every run leaves megabytes in the graphics cache of the system), first come first served; FIRST=1 goes ahead of the others. A ticket whose build has ended counts no more, also when its number has gone to another program since
Q=/tmp/filmfig-queue; mkdir -p "$Q"
# a ticket whose job has ended can carry the number of a younger process: it counts only if that process is older than the ticket (12-29: one dead ticket stood in the way for 8 minutes)
mine() { s=${1##*/}; s=${s#*-}; s=${s%%?????????-*}; b=$(LC_ALL=C ps -o lstart= -p "${1##*-}") && [ -n "$b" ] && [ "$(LC_ALL=C date -j -f '%a %b %d %T %Y' "$(echo $b)" +%s)" -le "$s" ]; }
turn() { for q in "$Q"/*; do [ "$q" = "$K" ] && return 0; [ -s "$q" ] && mine "$q" && case "$(ps -o command= -p "${q##*-}")" in sh\ *|/bin/sh\ *|bash\ *|/bin/bash\ *) return 1;; esac; done; }
alone() { A=$(date +%s); K="$Q/$1-$(python3 -c 'import time; print(time.time_ns())')-$$"; echo "$N" > "$K"; while ! turn || [ "$(pgrep -x Blender | wc -l)" -ge "${BLENDERS:-3}" ]; do sleep 1; done; WAIT=$((${WAIT:-0} + $(date +%s) - A)); (sleep 5; : > "$K") & }
alone "$([ -n "$FIRST" ] && echo 0 || echo 1)"
FIGURES=$D nice -n 10 /Applications/Blender.app/Contents/MacOS/Blender -b --factory-startup --python-exit-code 1 -P "$B/figure.py" -- "$@" > "$L" 2>&1 || { grep -a -v "^$\|^Fra\|INFO\|Saved" "$L" | tail -14 | cut -c1-500; exit 1; }
grep -a "^T \|TRIANG\|reached\|^atlas\|^LOD" "$L" | cut -c1-400; t build
python3 "$B/kit/finish.py" "$O" "$N" --shared-strands || exit 1
[ ! -e "$U" ] || python3 "$U" record "$N" "$O" "$AT${WITH:+ with $WITH}" || exit 1
python3 - "$N" "$O" "$B" <<'P' || STOP="$STOP sizes"
import json, sys
sys.path.insert(0, sys.argv[3]); sys.dont_write_bytecode = True
from kit import proportions as P
n, o = sys.argv[1:3]; b = json.load(open(f'{o}/{n}.json'))['sizes']; P.SIZES[n] = {k: v for k, v in b.items() if k not in ('base', 'sink')}; sys.exit(P.check([(n, f'{o}/{n}.glb')]) > 0)
P
alone 0; nice -n 10 /Applications/Blender.app/Contents/MacOS/Blender -b --factory-startup --python-exit-code 1 -P "$B/kit/face_check.py" -- "$O/$N.glb" > "$O/teeth.txt" 2>&1 || { STOP="$STOP mouth"; grep -a " outside\|SKIN\|SMILE\|Error" "$O/teeth.txt" | cut -c1-400; echo "  SKIN = the corner of the mouth folds in, in the moods named above; TEETH = teeth come through the lips; SMILE = a grim face smiles. Cure: words under face.set nearer to 0, first worried, grumpy, smile, chin, age"; }
grep -a TEETH "$O/teeth.txt" | tail -1 | cut -c1-200; t checks
(cd "$M"; node --import tsx tools/filmmotion/life/rig.ts "$O/$N.glb" "$O/$N.glb" > "$O/rig.txt" 2>&1) || { tail -5 "$O/rig.txt"; exit 1; }
grep -v '^ ' "$O/rig.txt" | cut -c1-600; python3 "$B/kit/finish.py" "$O" "$N" drop && python3 "$B/kit/surface.py" "$O/$N.glb" "$O/$N.glb" || exit 1
python3 "$B/kit/bones.py" "$O/$N.glb" || exit 1; t 'life rig'
# skin far enough under collar, chest and back becomes the cloth it lies under, or it looks out between two garments of one who falls. Before the light versions: they take their colours from this file
[ ! -e "$M/tools/filmfig/kit/skin_under.ts" ] || { (cd "$M"; nice -n 10 node --import tsx tools/filmfig/kit/skin_under.ts "$O/$N.glb" "$O/$N.glb") > "$O/skin_under.txt" 2>&1; E=$?; tail -3 "$O/skin_under.txt" | cut -c1-300; [ $E = 0 ] || exit 1; }
# the two light versions for a crowd, from the finished file
alone 0; sh "$B/kit/light.sh" "$O/$N.glb" || exit 1; t 'light version'
(cd "$M"; node --import tsx tools/filmfig/kit/motion.ts "$O/$N.json" "$O/$N.glb") | tee "$O/motion.txt"
# side by side: skin at the shoulders in every pose, skin between two pieces of cloth at rest, hidden cloth that comes out in bent poses, cloth that stretches in motion. Each is a stop, after all have spoken
export FIGURES=$D          # the checks find a figure by its name, and this one lies aside: a first build has none in its place yet, a later one would be read as the build before
for C in shoulder layers under stretch; do (cd "$M"; nice -n 10 node --import tsx tools/filmfig/kit/$C.ts "$O/$N.glb"; echo $? > "$O/$C.exit") > "$O/$C.txt" 2>&1 & W="$W $!"; done; wait $W
for C in shoulder layers under stretch; do cut -c1-200 "$O/$C.txt"; [ "$(cat "$O/$C.exit")" = 0 ] || STOP="$STOP $C"; done; t cloth
# skin through the clothes of the light bodies: a stop, after four tries with another thickness of the cloth
[ ! -e "$M/tools/filmfig/kit/light_cloth.ts" ] || sh "$B/kit/light_cloth.sh" "$(cd "$B" && pwd)" "$M" "$O/$N.glb" --picture="$O/light" || { tail -4 "$O/light_cloth.txt" | cut -c1-200; STOP="$STOP light_cloth"; }
# skin through the trousers at a bent knee: a stop (12-29). Skin out of a torn or short leg is told ('look')
[ ! -e "$M/tools/filmfig/kit/knee.ts" ] || (cd "$M"; nice -n 10 node --import tsx tools/filmfig/kit/knee.ts "$O/$N.glb") > "$O/knee.txt" 2>&1 || STOP="$STOP knee"; [ ! -e "$O/knee.txt" ] || tail -2 "$O/knee.txt" | cut -c1-200
# soles more than 5 mm off the ground or in it: a stop
[ ! -e "$M/tools/filmfig/kit/floor.ts" ] || (cd "$M"; node --import tsx tools/filmfig/kit/floor.ts "$O/$N.glb") > "$O/floor.txt" 2>&1 || { cut -c1-200 "$O/floor.txt"; STOP="$STOP floor"; }
# a lock on the outline that ends as wide as a board: told
python3 "$B/kit/hair_ends.py" "$O/$N.glb" 2>&1 | tail -3 | cut -c1-200
case "$*" in *nopictures*) [ -z "$STOP" ] || { echo "$N BAD:$STOP"; exit 1; }; GOOD=1; exit 0;; esac
(cd ../..; for R in studio day; do sh tools/filmfig/kit/photo.sh "$PWD" "$O/$N.glb" "$O/shots" --rig $R --only $([ $R = studio ] && echo front34,side,back,portrait || echo front34,gameclose) --gaze .6 > "$O/shots.txt" 2>&1 || { tail -5 "$O/shots.txt"; exit 1; }; done) || exit 1
# and in motion, from the camera of the game, with the cloth swinging: clothes that go through each other show only there
(cd ../..; GPU_NAME="$N in motion" node --import tsx tools/filmfig/kit/moves.mts "$O/$N.glb" "$O/moves.jpg") > "$O/moves.txt" 2>&1 || { tail -5 "$O/moves.txt" | cut -c1-400; STOP="$STOP moves"; }
# the light bodies, standing and running, as a row of the sheet: to look at, never a stop
[ ! -e "$M/tools/filmfig/kit/light_check.py" ] || nice -n 10 python3 "$M/tools/filmfig/kit/light_check.py" "$O/$N.glb" "$O/light.jpg" row > "$O/light.txt" 2>&1 || { echo 'no picture of the light bodies:'; tail -2 "$O/light.txt" | cut -c1-300; }
python3 "$B/kit/compare.py" "$O"; t pictures
[ -z "$STOP" ] || { echo "$N BAD:$STOP"; exit 1; }
GOOD=1
# the small files for the game, beside the full ones; a stop here is only told, the figure is good
(cd ../..; nice -n 10 node --import tsx tools/filmpack/pack.ts "$O/packed" "$O/$N.glb" "$O/$N.lod1.glb" "$O/$N.lod2.glb") > "$O/packed.txt" 2>&1 || { echo "$N: NOT PACKED, the figure itself is good"; tail -3 "$O/packed.txt" | cut -c1-300; }; t packed
exit 0; }          # read whole before it runs: somebody may save this file meanwhile
