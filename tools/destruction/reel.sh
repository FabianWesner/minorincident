#!/bin/sh
# Run after capture.ts and street.ts --reel. The first 132 frames are the porch and fence.
set -eu
frames=test-results/scenery
report=docs/reports/astra-destruction
ffmpeg -loglevel error -y -threads 2 -i "$report/reel.mp4" -framerate 15 -threads 2 -i "$frames/s%03d.jpg" \
  -filter_complex_threads 2 -filter_complex '[0:v]trim=end_frame=132,setpts=PTS-STARTPTS,setsar=1[intro];[1:v]format=yuv420p,setsar=1[street];[intro][street]concat=n=2:v=1:a=0[v]' \
  -map '[v]' -c:v libx264 -threads 2 -crf 22 -pix_fmt yuv420p -movflags +faststart "$frames/combined.mp4"
test "$(wc -c < "$frames/combined.mp4")" -lt 4000000
cp "$frames/combined.mp4" "$report/reel.mp4"
cp "$frames/street3.jpg" "$report/street-before.jpg"
cp "$frames/street56.jpg" "$report/street-breach.jpg"
cp "$frames/street124.jpg" "$report/street-after.jpg"
