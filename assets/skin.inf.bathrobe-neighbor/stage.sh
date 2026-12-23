#!/bin/sh
# Builds the bathrobe neighbour and repacks him in the workbench of this worktree: sh assets/skin.inf.bathrobe-neighbor/stage.sh
set -eu
cd "$(dirname "$0")/../.."
node --import tsx tools/assets/figure-blueprint.mjs inf.bathrobe-neighbor
nice -n 10 "$HOME/.venvs/3dpipeline/bin/python" assets/skin.inf.bathrobe-neighbor/figure.py
nice -n 10 npx tsx tools/assets/build.ts skin.inf.bathrobe-neighbor
nice -n 10 npx tsx tools/assets/bake-figure.ts inf.bathrobe-neighbor
nice -n 10 "$HOME/.venvs/3dpipeline/bin/python" tools/assets/portrait_atlas.py inf.bathrobe-neighbor
FIGURES="inf.bathrobe-neighbor" nice -n 10 npx tsx tools/figurebench/build.ts
