"""Infected lioness: sculpt.py authors the body, face, fur tufts and painted atlas on the rig's rest joints.

Rebuild: tools/assets/build.ts skin.inf.lioness, tiers.py and tools/assets/bake-figure.ts inf.lioness.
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
    data = json.loads((CACHE / f"inf.lioness.sculpt.lod{lod}.json").read_text())
    f.corner_uv, f.verts, f.faces = data["uv"], data["points"], data["faces"]
    f.colors, f.roles, f.normals = data["colors"], data["roles"], data["normals"]
    f.owner = [row[0] for row in data["indices"]]
    f.influences = lambda: ((i, index, value) for i, row in enumerate(zip(data["indices"], data["weights"])) for index, value in zip(*row) if value)


def sculpted(f):
    atlas = ROOT / "public/assets/models/skinned/skin.inf.lioness.lod{lod}.webp"
    subprocess.run([PYTHON, HERE / "sculpt.py", CACHE / "inf.lioness.lod0.json", CACHE / "inf.lioness.sculpt", str(atlas)], check=True)
    design(f)


export(__file__, sculpted)
for lod in (1, 2):
    body = Figure(CACHE / "inf.lioness.lod0.json")
    design(body, lod)
    body.export(HERE / f"model.lod{lod}.glb")
