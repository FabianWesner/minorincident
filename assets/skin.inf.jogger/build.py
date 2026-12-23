"""Jogger, authored from scratch: run paint.py first (it runs sculpt.py), then this in Blender.

The rig and GLB export are the shared ones of tools/blender/figures/atelier.py; the wounds are her own,
sized to what is left of each limb.
"""

import json
from pathlib import Path
import sys

import numpy as np

sys.path.insert(0, str(Path(__file__).resolve().parents[2] / "tools" / "blender" / "figures"))
from atelier import CACHE, Figure, export

OWN_ENDS = [part + side for part in ("arm", "foreArm", "leg", "shin", "hand") for side in "LR"]
# The exporter knows seven stumps: hands and shins travel in the mesh of the joint above.
CARRIERS = {"handL": "foreArmL", "handR": "foreArmR", "shinL": "legL", "shinR": "legR"}


class Jogger(Figure):
    def cut_surfaces(self, rig):
        """Her wounds are modelled in sculpt.py, sized to what is left of each limb."""
        ends = {}
        for end in self.ends:
            ends.setdefault(CARRIERS.get(OWN_ENDS[end["code"] - 11], OWN_ENDS[end["code"] - 11]), []).append(end)
        self.stumps = {"head": ((-0.100, 0.848, -0.003), (0.30, 1.0, 0.0), 0.042), **ends}
        super().cut_surfaces(rig)


def load(f, lod):
    d = np.load(CACHE / f"jogger.lod{lod}.npz")
    f.__class__ = Jogger
    f.ends = json.loads((CACHE / f"jogger.lod{lod}.ends.json").read_text())
    f.verts = [tuple(p) for p in d["v"].tolist()]
    f.faces = [tuple(t) for t in d["f"].tolist()]
    f.corner_uv = d["uv"].tolist()
    f.colors = [1.0] * (3 * len(f.verts))
    f.roles = d["role"].tolist()
    f.influences = lambda: ((int(i), int(j), float(w)) for i, j, w in d["w"])


export(__file__, lambda f: load(f, 0))
for lod in (1, 2):
    figure = Figure(CACHE / "inf.jogger.lod0.json")
    load(figure, lod)
    figure.export(Path(__file__).parent / f"model.lod{lod}.glb")
