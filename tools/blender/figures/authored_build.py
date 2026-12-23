"""The Blender step of a figure painted outside it: the three tiers a paint script left in the figure cache, on their own rig."""

from pathlib import Path


def deliver(script, name, **landmarks):
    try:
        import bpy  # noqa: F401
    except ImportError:
        # resident_panels.py reads the landmarks of every resident without Blender.
        from reconstruction import reconstructed

        reconstructed(script, eyes=[], spine=0.0, **landmarks)
        return
    import numpy as np
    from atelier import CACHE, Figure, export

    def load(f, lod):
        d = np.load(CACHE / f"{name}.lod{lod}.npz")
        f.verts = [tuple(p) for p in d["v"].tolist()]
        f.faces = [tuple(t) for t in d["f"].tolist()]
        f.corner_uv = d["uv"].tolist()
        f.colors = d["rgb"].ravel().tolist() if "rgb" in d else [1.0] * (3 * len(f.verts))
        f.roles = d["role"].tolist()
        f.normals = d["n"].tolist()
        f.influences = lambda: ((int(i), int(j), float(w)) for i, j, w in d["w"])

    export(script, lambda f: load(f, 0))
    for lod in (1, 2):
        figure = Figure(CACHE / f"{name}.lod0.json")
        load(figure, lod)
        figure.export(Path(script).resolve().parent / f"model.lod{lod}.glb")
