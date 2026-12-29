"""Depot clerk, authored from scratch: run paint.py first (it runs sculpt.py), then this in Blender.

The rig and the GLB export are the shared ones of tools/blender/figures/atelier.py.
"""

from pathlib import Path
import sys

HERE = Path(__file__).resolve().parent
sys.path.insert(0, str(HERE.parents[1] / "tools" / "blender" / "figures"))

try:
    import bpy  # noqa: F401
except ImportError:
    # resident_panels.py reads the landmarks of every resident without Blender.
    from reconstruction import reconstructed

    reconstructed(__file__, height=1.48, neck=0.7169, face_band=(0.7358, 0.8748), tilt=0.45, triangles=6500, eyes=[], spine=0.0)
else:
    import numpy as np
    from atelier import CACHE, Figure, export

    def load(f, lod):
        d = np.load(CACHE / f"depot-clerk.lod{lod}.npz")
        f.verts = [tuple(p) for p in d["v"].tolist()]
        f.faces = [tuple(t) for t in d["f"].tolist()]
        f.corner_uv = d["uv"].tolist()
        f.colors = [1.0] * (3 * len(f.verts))
        f.roles = d["role"].tolist()
        f.normals = d["n"].tolist()
        f.cut_owner = d["owner"].tolist()
        f.influences = lambda: ((int(i), int(j), float(w)) for i, j, w in d["w"])

    export(__file__, lambda f: load(f, 0))
    for lod in (1, 2):
        figure = Figure(CACHE / "depot-clerk.lod0.json")
        load(figure, lod)
        figure.export(HERE / f"model.lod{lod}.glb")
