"""Sprinter on the jogger's body: run colour.py first (it runs shape.py), then this in Blender.

The rig and GLB export are the shared ones of tools/blender/figures/atelier.py; the wounds are his own,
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


class Sprinter(Figure):
    def cut_surfaces(self, rig):
        """His wounds are modelled in shape.py, sized to what is left of each limb."""
        ends = {}
        for end in self.ends:
            ends.setdefault(CARRIERS.get(OWN_ENDS[end["code"] - 11], OWN_ENDS[end["code"] - 11]), []).append(end)
        self.stumps = {"head": ((-0.097, 0.930, -0.003), (0.05, 1.0, 0.0), 0.044), **ends}
        super().cut_surfaces(rig)


def load(f, lod):
    d = np.load(CACHE / f"sprinter.lod{lod}.npz")
    f.__class__ = Sprinter
    f.ends = json.loads((CACHE / f"sprinter.lod{lod}.ends.json").read_text())
    f.verts = [tuple(p) for p in d["v"].tolist()]
    f.faces = [tuple(t) for t in d["f"].tolist()]
    f.corner_uv = d["uv"].tolist()
    f.colors = [1.0] * (3 * len(f.verts))
    f.roles = d["role"].tolist()
    f.influences = lambda: ((int(i), int(j), float(w)) for i, j, w in d["w"])


export(__file__, lambda f: load(f, 0))
for lod in (1, 2):
    figure = Figure(CACHE / "inf.sprinter.lod0.json")
    load(figure, lod)
    figure.export(Path(__file__).parent / f"model.lod{lod}.glb")
