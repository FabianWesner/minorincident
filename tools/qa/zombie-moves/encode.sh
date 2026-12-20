#!/bin/sh
# Render the named game-camera shots and the uninterrupted live pack at their recorded rates.
set -eu
root=test-results/astra
raw=$root/webgpu-high
out=docs/reports/astra-zombie-moves
mkdir -p "$out"
font='/System/Library/Fonts/Supplemental/Arial Bold.ttf'
ffmpeg -nostdin -v error -y -filter_complex_threads 2 \
  -framerate 20 -i "$raw/movie/%04d.jpg" -framerate 12 -i "$root/webgpu-reel/high-z1/pack/%04d.jpg" \
  -filter_complex '
  [0:v]crop=960:540:160:90,setsar=1,format=yuv420p[gallery];
  [1:v]split[wide][in];
  [wide]trim=end_frame=24,scale=960:540,setsar=1,format=yuv420p[arrival];
  [in]trim=start_frame=24,setpts=PTS-STARTPTS,split[pack][title];
  [title]crop=434:42:24:22[label];
  [pack]crop=640:360,scale=960:540,setsar=1[ring];
  [ring][label]overlay=22:22[fight];
  [gallery][arrival][fight]concat=n=3:v=1:a=0,fps=60[v]' \
  -map '[v]' -an -c:v libx264 -threads 2 -crf 33 -pix_fmt yuv420p -movflags +faststart "$out/reel.mp4"

# Fixed 170 px wide crops, preserving the original body size and screen coordinates.
paper='#142430'
ink='#ffdfad'
label() {
  magick -size "$1" "xc:$paper" -fill "$ink" -font "$font" -pointsize 19 -gravity center -annotate +0+0 "$2" "$3"
}
sheet() {
  kind=$1
  keys='wind hit follow'
  cols=3
  suffix=
  if [ "$kind" = masks ]; then
    keys='wind hit'
    cols=2
    suffix='-mask'
  fi
  label 130x56 '×1' "$raw/index.png"
  for view in FRONT SIDE BACK; do
    label "$((172*cols+6))x56" "$view" "$raw/$view.png"
  done
  magick "$raw/index.png" "$raw/FRONT.png" "$raw/SIDE.png" "$raw/BACK.png" +append "$raw/top.png"
  label 130x36 'Phase' "$raw/phase.png"
  label 172x36 'Wind-up' "$raw/w.png"
  label 172x36 'Contact' "$raw/h.png"
  label 172x36 'Follow' "$raw/f.png"
  set -- "$raw/w.png" "$raw/h.png"
  if [ "$kind" = contacts ]; then set -- "$@" "$raw/f.png"; fi
  magick "$@" +append -background "$paper" -gravity east -splice 6x0 "$raw/keys.png"
  magick "$raw/phase.png" "$raw/keys.png" "$raw/keys.png" "$raw/keys.png" +append "$raw/sub.png"
  set -- "$raw/top.png" "$raw/sub.png"
  for move in reach rake cleave shove bite stumble flail howl shriek; do
    name=$(echo "$move" | awk '{print toupper(substr($0,1,1)) substr($0,2)}')
    if [ "$move" = cleave ]; then name='Overhead\nclaw'; fi
    label 130x182 "$name" "$raw/name.png"
    for left in 225 555 885; do
      for key in $keys; do
        magick "$raw/keys/$move-$key$suffix.png" -crop "170x180+$left+265" +repage -bordercolor "$paper" -border 1 "$raw/$key.png"
      done
      if [ "$kind" = masks ]; then
        magick "$raw/wind.png" "$raw/hit.png" +append -channel R -separate +channel -threshold 78% -background "$paper" -gravity east -splice 6x0 "$raw/$left.png"
      else
        magick "$raw/wind.png" "$raw/hit.png" "$raw/follow.png" +append -background "$paper" -gravity east -splice 6x0 "$raw/$left.png"
      fi
    done
    magick "$raw/name.png" "$raw/225.png" "$raw/555.png" "$raw/885.png" +append "$raw/$move.png"
    set -- "$@" "$raw/$move.png"
  done
  if [ "$kind" = masks ]; then
    magick "$@" -append -colors 16 "$out/masks.png"
  else
    magick "$@" -append -quality 87 "$out/contacts.jpg"
  fi
}
sheet contacts
sheet masks
magick "$raw/cut/cleave-wind.png" "$raw/cut/rake-hit.png" "$raw/cut/flail-hit.png" \
  -crop 910x192+185+261 +repage -bordercolor "$paper" -border 1 -append -quality 90 "$out/one-arm.jpg"
