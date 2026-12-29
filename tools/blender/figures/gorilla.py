"""Both gorillas: assets/skin.inf.gorilla/sculpt.py authors the body, fur locks and painted atlas on the rig's rest joints."""

import json
import os
from pathlib import Path
import subprocess

from atelier import CACHE, ROOT, Figure, export

SCULPT = ROOT / "assets/skin.inf.gorilla/sculpt.py"
PYTHON = os.environ.get("PIPELINE_PYTHON", Path.home() / ".venvs/3dpipeline/bin/python")


def gorilla(script, name, *mood):
    def design(f):
        data = json.loads((CACHE / f"{name}.sculpt.lod{f.lod}.json").read_text())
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
        atlas = ROOT / f"public/assets/models/skinned/skin.{name}.lod{{lod}}.webp"
        subprocess.run([PYTHON, SCULPT, CACHE / f"{name}.lod0.json", CACHE / f"{name}.sculpt", str(atlas), *mood], check=True)
        design(f)

    export(script, sculpted)
    for lod in (1, 2):
        body = Figure(CACHE / f"{name}.lod0.json")
        body.lod = lod
        design(body)
        body.export(Path(script).resolve().parent / f"model.lod{lod}.glb")
