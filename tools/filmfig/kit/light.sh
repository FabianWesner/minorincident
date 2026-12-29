#!/bin/sh
# light.sh FULL.glb .. : the light versions beside every finished figure, half a minute each, no build. OUT=/folder writes elsewhere.
# NAME.lod1.glb: up to 9,000 triangles, for figures under 300 pixels; NAME.lod2.glb: about 3,300, for figures under 200. ONLY=lod1 or ONLY=lod2 makes one of them.
# After a change in light.py or lod.py run it over all figures. A new file replaces the old one only when it is finished.
K=$(cd "$(dirname "$0")" && pwd)
for F in "$@"; do for V in ${ONLY:-lod1 lod2}; do
  N=$(basename "$F" .glb); O=${OUT:-$(dirname "$F")}; L=$O/$N.$V.txt; mkdir -p "$O"; [ $V = lod1 ] && S= || S=small
  [ "$(df -g "$O" | awk 'NR==2 {print $4}')" -ge 4 ] || { echo "less than 4 GB free on the disk"; exit 1; }
  nice -n 10 /Applications/Blender.app/Contents/MacOS/Blender -b --factory-startup --python-exit-code 1 -P "$K/light.py" -- "$F" "$O/$N.$V.part.glb" $S > "$L" 2>&1 < /dev/null && python3 "$K/bones.py" "$O/$N.$V.part.glb" >> "$L" 2>&1 || { grep -a "Error\|WITHOUT" "$L" | tail -3; echo "$N: no $V"; exit 1; }
  mv "$O/$N.$V.part.glb" "$O/$N.$V.glb"; grep -a "^LIGHT .*corners" "$L" | sed "s/LIGHT .*glb/$N.$V.glb/"
done; done
