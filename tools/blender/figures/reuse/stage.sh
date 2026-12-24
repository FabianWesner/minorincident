#!/bin/sh
# Builds a figure that reuses another's body (the depot clerk's unless named) into its own slot and repacks it in the workbench of this worktree.
#   sh tools/blender/figures/reuse/stage.sh civilian-woman-b [donor id]
set -eu
cd "$(dirname "$0")/../../../.."
id="${1:?Usage: stage.sh <resident id>}"
node --import tsx tools/assets/figure-blueprint.mjs "${2:-depot-clerk}" "$id"
nice -n 10 "$HOME/.venvs/3dpipeline/bin/python" "assets/skin.$id/figure.py"
nice -n 10 "$HOME/.venvs/3dpipeline/bin/python" tools/assets/wardrobe_labels.py "$id"
nice -n 10 npx tsx tools/assets/build.ts "skin.$id"
nice -n 10 npx tsx tools/assets/bake-figure.ts "npc.$id"
FIGURES="npc.$id" nice -n 10 npx tsx tools/figurebench/build.ts
