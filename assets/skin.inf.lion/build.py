"""Infected lion: sculpt.py authors the body, face, mane locks and painted atlas on the rig's rest joints.

Rebuild: tools/assets/build.ts skin.inf.lion, tiers.py and tools/assets/bake-figure.ts inf.lion.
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
    data = json.loads((CACHE / f"inf.lion.sculpt.lod{lod}.json").read_text())
    f.corner_uv, f.verts, f.faces = data["uv"], data["points"], data["faces"]
    f.colors, f.roles, f.normals = data["colors"], data["roles"], data["normals"]
    f.owner = [row[0] for row in data["indices"]]
    f.influences = lambda: ((i, index, value) for i, row in enumerate(zip(data["indices"], data["weights"])) for index, value in zip(*row) if value)


def sculpted(f):
    atlas = ROOT / "public/assets/models/skinned/skin.inf.lion.lod{lod}.webp"
    subprocess.run([PYTHON, HERE / "sculpt.py", CACHE / "inf.lion.lod0.json", CACHE / "inf.lion.sculpt", str(atlas)], check=True)
    design(f)


export(__file__, sculpted)
for lod in (1, 2):
    body = Figure(CACHE / "inf.lion.lod0.json")
    design(body, lod)
    body.export(HERE / f"model.lod{lod}.glb")
