#!/bin/sh
# Builds the reuse figure in the depot clerk's slot of this worktree and saves her workbench pack.
#   sh tools/blender/figures/reuse/woman_b/stage.sh <workbench folder>
# The clerk's own generated files are overwritten: restore them with git afterwards.
set -eu
cd "$(dirname "$0")/../../../../.."
out="${1:?Usage: stage.sh <workbench folder>}"
node --import tsx tools/assets/figure-blueprint.mjs depot-clerk
nice -n 10 "$HOME/.venvs/3dpipeline/bin/python" tools/blender/figures/reuse/woman_b/figure.py
nice -n 10 npx tsx tools/assets/build.ts skin.depot-clerk
nice -n 10 npx tsx tools/assets/bake-figure.ts npc.depot-clerk
FIGURES=npc.depot-clerk nice -n 10 npx tsx tools/figurebench/build.ts
mkdir -p "$out"
cp -R tools/figurebench/dist/. "$out/"
