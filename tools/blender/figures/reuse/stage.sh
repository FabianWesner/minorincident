#!/bin/sh
# Builds a figure that reuses the depot clerk's body into its own slot and repacks it in the workbench of this worktree.
#   sh tools/blender/figures/reuse/stage.sh civilian-woman-b
set -eu
cd "$(dirname "$0")/../../../.."
id="${1:?Usage: stage.sh <resident id>}"
node --import tsx tools/assets/figure-blueprint.mjs depot-clerk "$id"
nice -n 10 "$HOME/.venvs/3dpipeline/bin/python" "assets/skin.$id/figure.py"
nice -n 10 npx tsx tools/assets/build.ts "skin.$id"
nice -n 10 npx tsx tools/assets/bake-figure.ts "npc.$id"
FIGURES="npc.$id" nice -n 10 npx tsx tools/figurebench/build.ts
