#!/bin/sh
# Builds the infected brute and repacks him in the workbench of this worktree: sh assets/skin.inf.brute/stage.sh
set -eu
cd "$(dirname "$0")/../.."
node --import tsx tools/assets/figure-blueprint.mjs inf.brute
nice -n 10 "$HOME/.venvs/3dpipeline/bin/python" assets/skin.inf.brute/figure.py
nice -n 10 npx tsx tools/assets/build.ts skin.inf.brute
nice -n 10 npx tsx tools/assets/bake-figure.ts inf.brute
nice -n 10 "$HOME/.venvs/3dpipeline/bin/python" tools/assets/portrait_atlas.py inf.brute
FIGURES="inf.brute" nice -n 10 npx tsx tools/figurebench/build.ts
