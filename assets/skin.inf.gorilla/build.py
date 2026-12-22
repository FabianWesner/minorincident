"""Infected gorilla: sculpt.py authors the body, fur locks and painted atlas on the rig's rest joints."""

import json
import os
from pathlib import Path
import subprocess
import sys

sys.path.insert(0, str(Path(__file__).resolve().parents[2] / "tools/blender/figures"))
from atelier import CACHE, ROOT, Figure, export

HERE = Path(__file__).resolve().parent
PYTHON = os.environ.get("PIPELINE_PYTHON", Path.home() / ".venvs/3dpipeline/bin/python")


def design(f):
    lod = f.lod
    data = json.loads((CACHE / f"inf.gorilla.sculpt.lod{lod}.json").read_text())
    f.corner_uv = data["uv"]
    f.verts = data["points"]
    f.faces = data["faces"]
    f.colors = data["colors"]
    f.owner = [row[0] for row in data["indices"]]
    f.roles = data["roles"]
    f.normals = data["normals"]

    def weights():
        for i, (indices, values) in enumerate(zip(data["indices"], data["weights"])):
            for index, value in zip(indices, values):
                if value:
                    yield i, index, value

    f.influences = weights


def sculpted(f):
    atlas = ROOT / "public/assets/models/skinned/skin.inf.gorilla.lod{lod}.webp"
    subprocess.run(
        [PYTHON, HERE / "sculpt.py", CACHE / "inf.gorilla.lod0.json", CACHE / "inf.gorilla.sculpt", str(atlas)],
        check=True,
    )
    design(f)


export(__file__, sculpted)
for lod in (1, 2):
    body = Figure(CACHE / "inf.gorilla.lod0.json")
    body.lod = lod
    design(body)
    body.export(HERE / f"model.lod{lod}.glb")
