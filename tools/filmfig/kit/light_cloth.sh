#!/bin/sh
# light_cloth.sh KIT TOOLS FULL.glb [--picture=..]: asks light_cloth.ts whether the clothes of both light versions hold. A version that does not is made again with another thickness of its cloth (THICK, see light.py) and asked again, four times at most.
# Fewer triangles fall at another place with every thickness: a frayed hem or a collar that opens with one holds with the next, and none is right for all. The check and its limits are the same every time.
# Exit 0: they hold, and the files beside FULL.glb are the ones that do. Otherwise the first ones stay. KIT is tools/filmfig, TOOLS the root of the tree whose node steps are used.
{ K=$1; F=$3; O=$(dirname "$F"); N=$(basename "$F" .glb); ask() { (cd "$2" && nice -n 10 node --import tsx tools/filmfig/kit/light_cloth.ts "$3" $4) > "$O/light_cloth.txt" 2>&1; }
ask "$@" && exit 0
grep -q '^BAD' "$O/light_cloth.txt" || exit 1          # the check itself fell over
Z=$O/first$$; mkdir -p "$Z"; for V in lod1 lod2; do cp -p "$O/$N.$V.glb" "$O/$N.$V.txt" "$Z/" 2>/dev/null; done; cp -p "$O/light_cloth.txt" "$Z/"; MADE=
for THICK in .005 .0042 .003 .0046; do export THICK
  for V in lod1 lod2; do grep -q "^BAD.*$N\.$V:" "$O/light_cloth.txt" || continue
    for TRY in 1 2; do NAME="$N-thick" sh "$K/blender.sh" -P "$K/kit/light.py" -- "$F" "$O/$N.$V.part.glb" $([ $V = lod2 ] && echo small) > "$O/$N.$V.txt" 2>&1 && break; rm -f "$O/$N.$V.part.glb"; done
    [ -e "$O/$N.$V.part.glb" ] && python3 "$K/kit/bones.py" "$O/$N.$V.part.glb" >> "$O/$N.$V.txt" 2>&1 && mv "$O/$N.$V.part.glb" "$O/$N.$V.glb" && MADE="$MADE $V with $THICK," || break 2; done
  if ask "$@"; then echo "made again:$MADE the first did not hold: $(grep -h '^BAD' "$Z/light_cloth.txt" | cut -c1-120 | tr '\n' ';')" | tee -a "$O/light_cloth.txt"; rm -rf "$Z"; exit 0; fi
  grep -q '^BAD' "$O/light_cloth.txt" || break; done
rm -f "$O/$N".lod[12].part.glb; for f in "$Z"/*; do mv -f "$f" "$O/"; done; rmdir "$Z"; echo "made again without success:$MADE"; exit 1
}
