#!/bin/sh
# photo.sh ROOT FIG.glb OUTDIR [shots.mts options]: pictures with the renderer of the last commit. Somebody may be in the middle of a change to the one that lies here.
# One folder for all commits (33 MB), brought up to date when the commit has changed; one run at a time uses it, as only one may use the GPU anyway.
R=$1; shift; cd "$R" || exit 1; C=${TMPDIR:-/tmp}/filmshot; mkdir -p "$C"
exec 9>"$C.lock"; lockf -s 9 || exit 1
V=$(git rev-parse HEAD:tools HEAD:src) || exit 1
[ "$(cat "$C/ready" 2>/dev/null)" = "$V" ] || { : > "$C/ready" && git archive -o "$C/last.tar" HEAD tools src package.json tsconfig.json && tar -xf "$C/last.tar" -C "$C" && : > "$C/last.tar" && ln -sfn "$R/node_modules" "$C/node_modules" && ln -sfn "$R/public" "$C/public" && echo "$V" > "$C/ready"; } || exit 1
cd "$C" && nice -n 10 npx tsx tools/filmlab/shots.mts "$@" 9>&-
