# BUILD BASE OUT : largest turn, shift, jump and flip in one tick for every body part over all actions of the page, BUILD beside BASE.
# Part of every page build. A base that has been measured into OUT is not measured again.
set -e
B=$1; A=$2; O=$3; D=tools/filmmotion/play; mkdir -p $O
for b in $A $B; do t=$(basename $b); for w in alpha zombie resident heroine; do f=$O/jumps-$t-$w.json
  [ $b = $A ] && [ -s $f ] && continue
  GPU=short GPU_NAME="page lane jumps" npx tsx tools/filmqa/probe.mts "$(sed "s/\[WHO\]/['$w']/" $D/jumps.js)" $b 2>&1 | grep -v waiting > $f; done; done
for b in $A $B; do f=$O/handway-$(basename $b).json; [ $b = $A ] && [ -s $f ] && continue
  GPU=short GPU_NAME="page lane hands" npx tsx tools/filmqa/probe.mts "$(cat $D/handway.js)" $b 2>&1 | grep -v waiting > $f; done
python3 $D/jumps.py $O $(basename $A) $(basename $B)
