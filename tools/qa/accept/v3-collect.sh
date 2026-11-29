#!/bin/sh
# v3-l8l10: copy the cited frames (720 px) and run summaries into docs/reports/v3-l8l10.
T=test-results/playtest; O=docs/reports/v3-l8l10
mkdir -p $O
s() { sips -Z 720 "$1" --out "$O/$2.jpg" >/dev/null; }
s $T/v3-L8-high/captures/campaign-L8-t2721.jpg L8-hold-ring-high-t2721
s $T/v3-L8-high/captures/campaign-L8-t13564.jpg L8-zebra-high-t13564
s $T/v3-L8-low/captures/campaign-L8-23299-stuck-at-ring.jpg L8-gorilla-low-t23299
s $T/v3-L9-high/captures/campaign-L9-t10820.jpg L9-wreck-high-t10820
s $T/v3-L10-low/captures/campaign-L10-14161-stuck-navigating.jpg L10-farm-low-t14161
s $T/v3-L10-high/captures/campaign-L10-t2717.jpg L10-pickup-high-t2717
for d in v3-L8-high v3-L8-low v3-L9-high v3-L9-low v3-L10-high v3-L10-low; do
  cp $T/$d/summary.json $O/$d-summary.json
  cp $T/$d/issues-campaign.json $O/$d-issues.json 2>/dev/null
done
ls -la $O
