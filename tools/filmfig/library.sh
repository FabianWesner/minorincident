#!/bin/sh
# library.sh [KIND | KIND/NAME ..] [fresh] [work]: the library as a picture catalogue, one sheet per kind with the names a recipe uses, in mi-pixar/library/KIND.jpg
# Builds and photographs only what is new or changed in the tables; after a change in the code of a part ask for it: library.sh trousers fresh. LIBRARY=/path for another folder.
# Takes the last commit; `work` takes the files as they lie here.
{ cd "$(dirname "$0")/../.." || exit 1; R=$PWD; D=${LIBRARY:-${MI_PIXAR:-/Users/wesner/Workspace/mi-pixar}/library}; mkdir -p "$D/build"; B=$R; A=; F=
for a in "$@"; do case $a in work) W=1;; fresh) F=fresh;; *) A="$A $a";; esac; done
[ -n "$W" ] || { 
  # one folder for all commits, brought up to date when the commit has changed; one library run at a time
  B=${TMPDIR:-/tmp}/filmshot-library; mkdir -p "$B"; exec 9>"$B.lock"; lockf -s -t 0 9 || { echo "another library run is going on"; exit 1; }; V=$(git rev-parse HEAD:tools HEAD:src) || exit 1
  [ "$(cat "$B/ready" 2>/dev/null)" = "$V" ] || { : > "$B/ready" && git archive HEAD tools src package.json tsconfig.json | tar -x -C "$B" && ln -sfn "$R/node_modules" "$B/node_modules" && ln -sfn "$R/public" "$B/public" && echo "$V" > "$B/ready"; } || exit 1
}
K=$B/tools/filmfig/kit; J=$(python3 "$K/library.py" plan "$D" $A $F) || exit 1; [ -z "$J" ] || echo "to build: $(echo $J | wc -w) people"
# four people per Blender, then the next in the queue has his turn (the same queue as figure.sh)
Q=/tmp/filmfig-queue; mkdir -p "$Q"; N=library
turn() { for q in "$Q"/*; do [ "$q" = "$T" ] && return 0; [ -s "$q" ] && case "$(ps -o command= -p "${q##*-}")" in sh\ *|/bin/sh\ *|bash\ *|/bin/bash\ *) return 1;; esac; done; }
alone() { T="$Q/$1-$(python3 -c 'import time; print(time.time_ns())')-$$"; echo "$N" > "$T"; while ! turn || [ "$(pgrep -x Blender | wc -l)" -ge "${BLENDERS:-3}" ]; do sleep 1; done; (sleep 5; : > "$T") 9>&- & }
set -- $J
while [ $# -gt 0 ]; do
  [ "$(df -g "$D" | awk 'NR==2 {print $4}')" -ge 15 ] || { echo "less than 15 GB free on the disk, not building"; exit 1; }
  G=; n=0; while [ $# -gt 0 ] && [ $n -lt 4 ]; do G="$G $1"; shift; n=$((n + 1)); done
  alone 1; nice -n 10 /Applications/Blender.app/Contents/MacOS/Blender -b --factory-startup --python-exit-code 1 -P "$K/library.py" -- "$D" $G > "$D/build/log.txt" 2>&1 9>&- || { grep -a -A 24 "^Traceback" "$D/build/log.txt" | tail -30 | cut -c1-500; echo "not built:$G"; BAD=1; }
  grep -a "^LIBRARY" "$D/build/log.txt"
done
(cd "$B" && nice -n 10 npx tsx tools/filmlab/library.mts "$D" $A) || BAD=1
python3 "$K/library.py" sheets "$D" $A; [ -z "$BAD" ]; exit; }          # read whole before it runs: somebody may save this file meanwhile
