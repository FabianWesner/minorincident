#!/bin/zsh
# Paints, builds and bakes one of the reused men and packs him again in the workbench of this worktree.
#   zsh tools/blender/figures/reuse/stage-man.sh civilian-man-a|civilian-man-a.aftermath|civilian-man-b.aftermath|marcus.aftermath
set -e
cd "$(dirname "$0")/../../../.."
id="$1"; base="${id%.aftermath}"; look=""
[ "$base" = "$id" ] || look=aftermath
while [ $(sysctl -n vm.loadavg | awk '{print int($2)}') -ge 8 ]; do sleep 10; done
node --import tsx tools/assets/figure-blueprint.mjs civilian-adult-m civilian-man-b "$id" >/dev/null
[ ! -f "assets/skin.$id/figure.py" ] || { base="$id"; look=""; }
nice -n 10 "$HOME/.venvs/3dpipeline/bin/python" "assets/skin.$base/figure.py" $look
nice -n 10 "$HOME/.venvs/3dpipeline/bin/python" tools/assets/wardrobe_labels.py "$id"
nice -n 10 npx tsx tools/assets/build.ts "skin.$id"
nice -n 10 npx tsx tools/assets/bake-figure.ts "npc.$id"
FIGURES="npc.$id" nice -n 10 npx tsx tools/figurebench/build.ts
