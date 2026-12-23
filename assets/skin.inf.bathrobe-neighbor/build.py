"""Infected bathrobe neighbour: run figure.py first, then this in Blender (stage.sh runs both)."""

import json
from pathlib import Path
import sys

HERE = Path(__file__).resolve().parent
sys.path.insert(0, str(HERE.parents[1] / "tools" / "blender" / "figures"))
import numpy as np

try:
    import bpy  # noqa: F401
except ImportError:
    # tools/assets/resident_panels.py reads the landmarks of every figure without Blender.
    from reconstruction import reconstructed

    reconstructed(__file__, height=1.439, neck=0.677, tilt=0.50, triangles=6000, eyes=[], spine=0.003)
else:
    from atelier import CACHE, Figure, export


def load(f, lod):
    d = np.load(CACHE / f"inf.bathrobe-neighbor.lod{lod}.npz")
    f.verts, f.faces, f.corner_uv = [tuple(p) for p in d["v"].tolist()], [tuple(t) for t in d["f"].tolist()], d["uv"].tolist()
    f.colors, f.normals = d["rgb"].ravel().tolist(), d["n"].tolist()
    f.owner, f.roles = d["joint"][:, 0].tolist(), [-7] * len(f.verts)
    # A lost arm leaves the cape whole.
    f.cut_owner = d["cut"].tolist()
    f.influences = lambda: ((i, int(j), float(w)) for i, (row, many) in enumerate(zip(d["joint"], d["w"])) for j, w in zip(row, many) if w)
    f.stumps = {k: (tuple(v[0]), tuple(v[1]), v[2]) for k, v in json.loads(str(d["stumps"])).items()}


if "bpy" in sys.modules:
    export(__file__, lambda f: load(f, 0))
    for lod in (1, 2):
        figure = Figure(CACHE / "inf.bathrobe-neighbor.lod0.json")
        load(figure, lod)
        figure.export(HERE / f"model.lod{lod}.glb")
