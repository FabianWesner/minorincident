#!/bin/sh
# beast.sh NAME [quick] [nopictures]: beasts/NAME.json -> NAME.glb and its two light versions in $OUT (mi-pixar/animals/NAME). Waits its turn with the figures (../blender.sh, read whole before the wait: an edit to it meanwhile must not cost the turn)
D=$(cd "$(dirname "$0")" && pwd); N=$1; O=${OUT:-/Users/wesner/Workspace/mi-pixar/animals/$N}; mkdir -p "$O";
[ "$(df -g "$O" | awk 'NR==2 {print $4}')" -ge 4 ] || { echo "less than 4 GB free on the disk, not building"; exit 1; }
NAME="$N (animal)" sh -c "$(cat "$D/../blender.sh")" blender.sh -P "$D/build.py" -- "$N" "$O" "$@" > "$O/log.txt" 2>&1; E=$?
grep -a "^T \|BEAST\|reached\|^atlas" "$O/log.txt" | cut -c1-400; [ $E = 0 ] || { grep -a -v "^$\|^Fra\|INFO" "$O/log.txt" | tail -14 | cut -c1-500; exit 1; }
python3 "$D/../kit/bones.py" "$O"/$N*.glb
