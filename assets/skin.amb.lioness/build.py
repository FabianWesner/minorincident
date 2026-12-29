"""Healthy lioness: sculpt.py reduces, paints and weighs her scan; this binds the three tiers to the rig.

Rebuild: tools/assets/build.ts skin.amb.lioness, assets/skin.inf.lioness/tiers.py amb.lioness (its map tiers) and
tools/assets/bake-figure.ts amb.lioness.
"""

import json
import os
from pathlib import Path
import subprocess
import sys

sys.path.insert(0, str(Path(__file__).resolve().parents[2] / "tools/blender/figures"))
from atelier import CACHE, ROOT, Figure, export

HERE = Path(__file__).resolve().parent
PYTHON = os.environ.get("PIPELINE_PYTHON", Path.home() / ".venvs/3dpipeline/bin/python")


def design(f, lod=0):
    data = json.loads((CACHE / f"amb.lioness.sculpt.lod{lod}.json").read_text())
    f.corner_uv, f.verts, f.faces = data["uv"], data["points"], data["faces"]
    f.colors, f.roles, f.normals = data["colors"], data["roles"], data["normals"]
    f.owner = [row[0] for row in data["indices"]]
    f.influences = lambda: ((i, index, value) for i, row in enumerate(zip(data["indices"], data["weights"])) for index, value in zip(*row) if value)


def sculpted(f):
    atlas = ROOT / "public/assets/models/skinned/skin.amb.lioness.lod{lod}.webp"
    subprocess.run([PYTHON, HERE / "sculpt.py", CACHE / "amb.lioness.lod0.json", CACHE / "amb.lioness.sculpt", str(atlas)], check=True)
    design(f)


export(__file__, sculpted)
for lod in (1, 2):
    body = Figure(CACHE / "amb.lioness.lod0.json")
    design(body, lod)
    body.export(HERE / f"model.lod{lod}.glb")
