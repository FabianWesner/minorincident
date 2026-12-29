#!/bin/sh
# Builds the barbecue dad and repacks him in the workbench of this worktree: sh assets/skin.inf.bbq-dad/stage.sh
set -eu
cd "$(dirname "$0")/../.."
node --import tsx tools/assets/figure-blueprint.mjs inf.bbq-dad
nice -n 10 "$HOME/.venvs/3dpipeline/bin/python" assets/skin.inf.bbq-dad/figure.py
nice -n 10 npx tsx tools/assets/build.ts skin.inf.bbq-dad
nice -n 10 npx tsx tools/assets/bake-figure.ts inf.bbq-dad
nice -n 10 "$HOME/.venvs/3dpipeline/bin/python" tools/assets/portrait_atlas.py inf.bbq-dad
# His dense map would make the close portrait larger than it was.
"$HOME/.venvs/3dpipeline/bin/python" -c 'from PIL import Image; f = "public/assets/models/skinned/skin.inf.bbq-dad.lod0.portrait.webp"; i = Image.open(f); i.load(); i.save(f, quality=84, method=6)'
FIGURES="inf.bbq-dad" nice -n 10 npx tsx tools/figurebench/build.ts
