"""Grove woman on the body of civilian-woman-a: run figure.py first, then this in Blender (tools/blender/figures/reuse/stage.sh runs both).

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

    reconstructed(__file__, height=1.48, neck=0.7392, face_band=(0.7476, 0.8389), tilt=0.5, triangles=6486, eyes=[], spine=0.0)
else:
    import numpy as np
    from atelier import CACHE, Figure, export

    def load(f, lod):
        d = np.load(CACHE / f"civilian-adult-f.lod{lod}.npz")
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
        figure = Figure(CACHE / "civilian-adult-f.lod0.json")
        load(figure, lod)
        figure.export(HERE / f"model.lod{lod}.glb")
