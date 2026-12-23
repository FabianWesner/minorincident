"""Lab guard, authored in code: run paint.py first (it runs sculpt.py), then this in Blender.

The rig and GLB export are the shared ones of tools/blender/figures/atelier.py.
"""

from pathlib import Path
import sys

sys.path.insert(0, str(Path(__file__).resolve().parents[2] / "tools/blender/figures"))

# Read by tools/assets/resident_panels.py: where the facial shader finds the eyes (0.475 of the band) and mouth (0.2) of a long face.
EYES, MOUTH, SPACING = 0.119, 0.044, 0.050
SIZE = SPACING / 0.03525
BAND = (EYES - MOUTH) / 0.275 / SIZE
# The packed rig carries the head above the neck of the sculpt (checked with a closed lid and a shout).
LOW = MOUTH / SIZE - 0.20 * BAND - 0.0051
LANDMARKS = dict(height=SIZE, tilt=0.44, neck=0.0, face_band=(LOW, LOW + BAND))

try:
    import bpy  # noqa: F401
except ImportError:
    from reconstruction import reconstructed

    reconstructed(__file__, **LANDMARKS)
else:
    import numpy as np
    from atelier import CACHE, Figure, export

    def load(f, lod):
        d = np.load(CACHE / f"lab-guard.lod{lod}.npz")
        f.verts = [tuple(p) for p in d["v"].tolist()]
        f.faces = [tuple(t) for t in d["f"].tolist()]
        f.corner_uv = d["uv"].tolist()
        f.colors = [1.0] * (3 * len(f.verts))
        f.roles = [0] * len(f.verts)
        f.normals = d["n"].tolist()
        f.influences = lambda: ((int(i), int(j), float(w)) for i, j, w in d["w"])

    export(__file__, lambda f: load(f, 0))
    for lod in (1, 2):
        far = Figure(CACHE / "lab-guard.lod0.json")
        load(far, lod)
        far.export(Path(__file__).parent / f"model.lod{lod}.glb")
