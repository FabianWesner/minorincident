#!/bin/sh
# Every Blender run that is not figure.sh: takes a ticket in the same queue, waits for its turn, then runs Blender with the arguments given.
#   NAME=animals sh tools/filmfig/blender.sh -P tools/filmfig/animal/build.py -- corgi
Q=/tmp/filmfig-queue; mkdir -p "$Q"
K="$Q/$([ -n "$FIRST" ] && echo 0 || echo 1)-$(python3 -c 'import time; print(time.time_ns())')-$$"; echo "${NAME:-blender}" > "$K"
# a ticket whose job has ended can carry the number of a younger process: it counts only if that process is older than the ticket (12-29: one dead ticket stood in the way for 8 minutes)
mine() { s=${1##*/}; s=${s#*-}; s=${s%%?????????-*}; b=$(LC_ALL=C ps -o lstart= -p "${1##*-}") && [ -n "$b" ] && [ "$(LC_ALL=C date -j -f '%a %b %d %T %Y' "$(echo $b)" +%s)" -le "$s" ]; }
turn() { for q in "$Q"/*; do [ "$q" = "$K" ] && return 0; [ -s "$q" ] && mine "$q" && case "$(ps -o command= -p "${q##*-}")" in sh\ *|/bin/sh\ *|bash\ *|/bin/bash\ *) return 1;; esac; done; }
while ! turn || [ "$(pgrep -x Blender | wc -l)" -ge "${BLENDERS:-3}" ]; do sleep 1; done
(sleep 5; : > "$K") &
nice -n 10 /Applications/Blender.app/Contents/MacOS/Blender -b --factory-startup --python-exit-code 1 "$@"
