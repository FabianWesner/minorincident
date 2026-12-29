#!/bin/sh
# Builds the crawler and repacks him in the workbench of this worktree: sh assets/skin.inf.crawler/stage.sh
set -eu
cd "$(dirname "$0")/../.."
node --import tsx tools/assets/figure-blueprint.mjs inf.crawler
nice -n 10 "$HOME/.venvs/3dpipeline/bin/python" assets/skin.inf.crawler/paint.py
nice -n 10 npx tsx tools/assets/build.ts skin.inf.crawler
cp .cache/assets/skin.inf.crawler.glb assets/skin.inf.crawler/model.glb
nice -n 10 npx tsx tools/assets/bake-figure.ts inf.crawler
nice -n 10 npx tsx assets/skin.inf.crawler/soles.ts
# The portrait takes its size from the half map.
nice -n 10 "$HOME/.venvs/3dpipeline/bin/python" assets/skin.inf.crawler/tiers.py
nice -n 10 "$HOME/.venvs/3dpipeline/bin/python" tools/assets/portrait_atlas.py inf.crawler
nice -n 10 "$HOME/.venvs/3dpipeline/bin/python" assets/skin.inf.crawler/tiers.py portrait
FIGURES="inf.crawler" nice -n 10 npx tsx tools/figurebench/build.ts
