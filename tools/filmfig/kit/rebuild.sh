#!/bin/sh
# figure.sh --rebuild PART: a part of the library was corrected. Builds the figures that wear it, two at a time (JOBS=1: one), and puts a new file in place of the old one only when all checks passed.
#   WITH="kit/hair.json" sh figure.sh --rebuild hair/mop     tries it before the commit
# figure.sh --take NAME: a check stopped one, in a rebuild or in a plain build (the newer of the two), you looked at the sheet and at the line of the check, and it is good
# figure.sh --back [FOLDER]: the files from before the last rebuild, byte for byte
# Everything of one rebuild lies in mi-pixar/rebuild/PART-TIME: before, new (only what failed), kit (the state they were built from), sheet.jpg
{ cd "$(dirname "$0")/.."; export FIGURES=${FIGURES:-${MI_PIXAR:-/Users/wesner/Workspace/mi-pixar}/figures}; H=$FIGURES; R=$(dirname "$H")/rebuild; ROOT=$(cd ../.. && pwd)
put() { for f in "$1"/*; do [ -d "$f" ] && { mkdir -p "$2/$(basename "$f")"; cp -Rp "$f/." "$2/$(basename "$f")/"; } || { cp -p "$f" "$2/.new$$" && mv -f "$2/.new$$" "$2/$(basename "$f")"; }; done; }
case $1 in
--back) S=${2:-$(ls -td "$R"/*/ | head -1)}; for d in "$S"/before/*/; do n=$(basename "$d"); mkdir -p "$S/undone-$n"; for f in "$H/$n"/*; do [ -e "$d/$(basename "$f")" ] || mv "$f" "$S/undone-$n/"; done; put "$d" "$H/$n" && echo "$n is back as it was"; done; exit;;
--take) n=$2; F=$H/$n/failed; S=${3:-$(ls -td "$R"/*/ 2>/dev/null | head -1)}; S=${S%/}
  if [ -z "$3" ] && [ -e "$F/$n.lod2.glb" ] && ! [ "$S/new/$n/$n.lod2.glb" -nt "$F/$n.lod2.glb" ]; then
    [ "$F/$n.glb" -nt "$H/$n/$n.glb" ] || { echo "$F is older than the figure in place, not taken"; exit 1; }
    mkdir -p "$F/replaced"; for f in "$H/$n"/*; do [ -d "$f" ] || cp -p "$f" "$F/replaced/"; done; for f in "$F"/*; do case ${f##*/} in before-*|replaced|taken|WHY.txt|sheet-before.jpg) ;; *) mkdir -p "$F/taken"; cp -Rp "$f" "$F/taken/";; esac; done; put "$F/taken" "$H/$n"; mv -f "$F/$n.lod2.glb" "$F/before-$n.lod2.glb"; echo "$n: new, taken by eye; the one before lies in $F/replaced"; exit; fi
   [ -e "$S/new/$n/$n.lod2.glb" ] || { echo "$S/new has no complete $n"; exit 1; }
  mkdir -p "$S/before"; [ -e "$S/before/$n" ] || cp -Rp "$H/$n" "$S/before/$n"; put "$S/new/$n" "$H/$n"; mv "$S/new/$n" "$S/done-$n"; echo "$n: new, taken by eye"; exit;;
--one) n=$2; S=$3
  OLD=$H/$n FIGURES=$S/new sh figure.sh "$n" > "$S/$n.txt" 2>&1; ok=$?
  [ -d "$S/new/$n/shots" ] && for r in studio:front34,portrait day:gameclose; do sh kit/photo.sh "$ROOT" "$H/$n/$n.glb" "$S/old/$n" --rig ${r%:*} --only ${r#*:} --gaze .6 > "$S/$n.shots.txt" 2>&1 || { echo "$n: no pictures of the old file, it stays"; exit 1; }; done
  [ $ok = 0 ] || { echo "$n: a check failed, the old file stays. $(grep "^BAD" "$S/$n.txt" | head -2 | cut -c1-220) $(tail -1 "$S/$n.txt" | cut -c1-200)"; exit 1; }
  mkdir -p "$S/before"; cp -Rp "$H/$n" "$S/before/$n"; put "$S/new/$n" "$H/$n"; mv "$S/new/$n" "$S/done-$n"; echo "$n: new"; exit;; esac
P=$2; U=$(python3 kit/uses.py "$P") || exit 1; D=$(python3 kit/uses.py open "$P")
[ -z "$D" ] || [ -n "$WITH" ] || { echo "$D has changes that are not committed. Commit them, or try them first: WITH=\"$D\" sh figure.sh --rebuild $P"; exit 1; }
for n in $U; do [ -e "$H/$n/$n.glb" ] && L="$L $n" || echo "$n: a recipe without a finished file, left out"; done
[ -n "$L" ] || { echo "nobody wears $P"; exit 0; }
AT=$(git rev-parse --short HEAD); export AT; S=$R/$(echo "$P" | tr / -)-$(date +%m%d-%H%M%S); mkdir -p "$S/new"; [ -n "$KIT" ] || { KIT=$S/kit; mkdir -p "$KIT"; git archive "$AT" . | tar -x -C "$KIT" && { [ -z "$WITH" ] || tar -c $WITH | tar -x -C "$KIT"; }; } || exit 1; export KIT          # one state for all of them, whatever is saved here meanwhile
echo "$P:$L"; T=$(date +%s)
echo $L | tr ' ' '\n' | xargs -P "${JOBS:-2}" -I{} sh kit/rebuild.sh --one {} "$S"; BAD=$?
python3 kit/compare.py --before "$S" "$H" $L; echo "$(($(date +%s) - T)) s"; exit $BAD
}
