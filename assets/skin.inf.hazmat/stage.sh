#!/bin/sh
# Builds the infected hazmat worker and packs him into this worktree's workbench: sh assets/skin.inf.hazmat/stage.sh
set -eu
cd "$(dirname "$0")/../.."
PY="$HOME/.venvs/3dpipeline/bin/python"
nice -n 10 npx tsx tools/assets/build.ts skin.inf.hazmat
# The half and quarter size maps the game draws.
nice -n 10 "$PY" - <<'END'
import sys

sys.path.insert(0, "tools/assets")
from importlib import import_module

low = import_module("albedo-low")
for lod in range(3):
    path = f"public/assets/models/skinned/skin.inf.hazmat.lod{lod}.webp"
    for tier, factor in low.TIERS.items():
        low.downscale(path, low.low_path(path, tier), factor)
# Within the size of the other figures' maps.
from PIL import Image

path = "public/assets/models/skinned/skin.inf.hazmat.lod0.mid.webp"
Image.open(path).copy().save(path, "WEBP", quality=78, method=6)
END
nice -n 10 npx tsx tools/assets/bake-figure.ts inf.hazmat
nice -n 10 "$PY" tools/assets/portrait_atlas.py inf.hazmat
FIGURES="inf.hazmat" nice -n 10 npx tsx tools/figurebench/build.ts
