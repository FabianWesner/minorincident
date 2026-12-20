#!/bin/sh
# Run after reel.ts for both tiers. Keep the 1:1 version local for stepping through joints.
set -eu
root=test-results/astra/reel
out=docs/reports/astra-zombie-moves
mkdir -p "$out"
set --
graph=
i=0
for tier in high low; do
  for zoom in 1 1.5; do
    dir=$root/$tier-z$zoom
    cmp "$root/high-z1/pack.json" "$dir/pack.json"
    set -- "$@" -framerate 12 -i "$dir/poses/%04d.jpg" -framerate 12 -i "$dir/pack/%04d.jpg"
    # Use a centre crop for combat and retain the tier and zoom caption from the source image.
    graph="$graph[$i:v]scale=1280:720,setsar=1,format=yuv420p[m$i];
    [$((i+1)):v]split[p$i][t$i];[t$i]crop=530:54:20:16[c$i];
    [p$i]crop=640:360,scale=1280:720,setsar=1[f$i];
    [f$i][c$i]overlay=14:14[b$i];[m$i][b$i]concat=n=2:v=1:a=0[v$i];"
    i=$((i+2))
  done
done
ffmpeg -nostdin -v error -y -filter_complex_threads 2 "$@" -filter_complex "$graph
  [v0][v2][v4][v6]xstack=inputs=4:layout=0_0|1280_0|0_720|1280_720" \
  -an -c:v libx264 -threads 2 -crf 21 -pix_fmt yuv420p -movflags +faststart "$out/inspection.mp4"
# Keep one uninterrupted fight in the small preview. Change cameras at 0, 10 and 20 s of play.
ffmpeg -nostdin -v error -y -i "$out/inspection.mp4" \
  -vf "crop=1280:720:1280*mod(floor(max(0\,t-1.66666)/10)\,2):720*gte(t\,21.66666),scale=640:360,fps=9" \
  -an -c:v libx264 -threads 2 -crf 34 -pix_fmt yuv420p -movflags +faststart "$out/reel.mp4"

# Two triptychs per row. Staged warning, contact and recovery from the same actor.
dir=$root/high-z1/poses
font=/System/Library/Fonts/Supplemental/Arial.ttf
strip() {
  name=$1
  crop=$2
  shift 2
  magick "$dir/$(printf '%04d' "$1").jpg" "$dir/$(printf '%04d' "$2").jpg" "$dir/$(printf '%04d' "$3").jpg" \
    -crop "$crop" +repage -bordercolor '#1c2731' -border 1 +append -background '#1c2731' -gravity south -splice 0x34 \
    -fill '#ffedc5' -font "$font" -pointsize 19 -annotate +0+7 "$name" "$root/$name.png"
}
runner=156x138+150+199
crawler=156x138+320+199
cry=156x138+644+199
strip 'Reach' "$runner" 3 5 8
strip 'Rake' "$runner" 23 25 28
strip 'Overhead claw' "$runner" 43 46 49
strip 'Shove' "$runner" 63 65 68
strip 'Bite' "$runner" 83 85 88
strip 'Stumble' "$runner" 103 106 109
strip 'Flail' "$runner" 123 125 128
strip 'Ankle grab' "$crawler" 3 5 8
strip 'Ground snap' "$crawler" 23 26 29
strip 'Howl' "$cry" 6 10 14
strip 'Shriek' "$cry" 26 31 35
magick "$root/high-z1.5/pack/0140.jpg" -crop 474x232+403+239 +repage -resize x140 -gravity center -background "#1c2731" -extent 474x140 +repage -background '#1c2731' -gravity south -splice 0x34 \
  -fill '#ffedc5' -font "$font" -pointsize 19 -annotate +0+7 'Six runners  /  11.75 s' "$root/Pack.png"
set --
for name in Reach Rake 'Overhead claw' Shove Bite Stumble Flail 'Ankle grab' 'Ground snap' Howl Shriek Pack; do
  set -- "$@" "$root/$name.png"
done
magick montage -font "$font" "$@" -background '#1c2731' -tile 2x6 -geometry +4+2 -quality 84 "$out/contacts.jpg"
