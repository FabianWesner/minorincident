#!/bin/sh
# v3-l4l5: copy the cited frames (720 px) and run summaries into docs/reports/v3-l4l5.
T=test-results/playtest; O=docs/reports/v3-l4l5
mkdir -p $O
s() { sips -Z 720 "$1" --out "$O/$2.jpg" >/dev/null; }
s $T/v3-L4-high/captures/campaign-L4-t11.jpg L4-arrival-high-t11
s $T/v3-L4-high/captures/campaign-L4-t5424.jpg L4-north-breach-high-t5424
s $T/v3-L4-high/captures/campaign-L4-t13543.jpg L4-south-breach-high-t13543
s $T/v3-L4-low/captures/campaign-L4-t16264.jpg L4-escape-low-t16264
s $T/v3-L4-cp-high/captures/cp-1-line-1-L4-t2769.jpg L4-line1-weapons-high-t2769
s $T/v3-L4-cp-high/captures/cp-4-line-break-L4-t5608.jpg L4-linebreak-high-t5608
s $T/v3-L5-high/captures/campaign-L5-t2748.jpg L5-street-high-t2748
s $T/v3-L5-cp-high/captures/cp-1-survivor-1-L5-t2775.jpg L5-survivor1-high-t2775
s $T/v3-L5-cp-high/captures/cp-3-survivor-3-L5-t2781.jpg L5-survivor3-high-t2781
s $T/v3-L5-high/captures/campaign-L5-t16295.jpg L5-fog-high-t16295
s $T/v3-L5-low/captures/campaign-L5-t16261.jpg L5-fog-low-t16261
for d in v3-L4-high v3-L4-low v3-L5-high v3-L5-low v3-L4-fix-high v3-L4-fix-low v3-L5-cp-high; do cp $T/$d/summary.json $O/$d-summary.json; done
du -sh $O
