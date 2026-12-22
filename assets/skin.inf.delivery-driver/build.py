"""Delivery driver, authored from scratch: run paint.py first (it runs sculpt.py), then this in Blender.

The rig and GLB export are the shared ones of tools/blender/figures/atelier.py; the wounds are his own,
sized to what is left of each limb.
"""

from math import cos, sin, tau
from pathlib import Path
import sys

import bpy
from mathutils import Vector
import numpy as np

sys.path.insert(0, str(Path(__file__).resolve().parents[2] / "tools" / "blender" / "figures"))
from atelier import CACHE, Figure, export, xyz

# The cut limb folds to a point at its joint; the flesh closes it there.
# Part: where the cut lies, which way it looks, half width and half depth of the flesh.
WOUNDS = {
    "head": ((0.012, 1.261, 0.034), (0.22, 1.0, 0.0), 0.066, 0.066),
    "armL": ((-0.008, 0.986, -0.291), (0.12, -1.0, -0.45), 0.064, 0.077),
    "armR": ((-0.008, 0.986, 0.291), (0.12, -1.0, 0.45), 0.064, 0.077),
    "foreArmL": ((0.166, 0.801, -0.372), (0.9, -0.12, -0.36), 0.050, 0.046),
    "foreArmR": ((0.166, 0.801, 0.372), (0.9, -0.12, 0.36), 0.050, 0.046),
    "legL": ((-0.015, 0.548, -0.142), (0.0, -1.0, -0.2), 0.088, 0.110),
    "legR": ((-0.015, 0.556, 0.150), (0.0, -1.0, 0.2), 0.088, 0.110),
}


class Driver(Figure):
    def cut_surfaces(self, rig):
        for part, (at, way, wide, deep) in WOUNDS.items():
            parent = next(b for b in self.bones if b["name"] == part)["parent"] or "root"
            pivot, axis = Vector(at), Vector(way).normalized()
            u = Vector((1, 0, 0)) if abs(axis.x) < 0.6 else Vector((0, 1, 0))
            u = (u - axis * u.dot(axis)).normalized()
            v = axis.cross(u)
            n = 6 if self.near else 3
            ring = [pivot + u * cos(i * tau / n) * deep + v * sin(i * tau / n) * wide + axis * (0.008 if i % 2 else -0.006) for i in range(n)]
            mesh = bpy.data.meshes.new("joint_section")
            mesh.from_pydata([xyz(p) for p in ring + [pivot + axis * 0.020]], [], [(n, i, (i + 1) % n) for i in range(n)])
            mesh.update()
            colors = mesh.color_attributes.new(name="Color", type="FLOAT_COLOR", domain="POINT")
            colors.data.foreach_set("color", [0.24, 0.011, 0.018, 1] * n + [0.45, 0.035, 0.03, 1])
            mesh.color_attributes.active_color_index = 0
            cap = bpy.data.objects.new("stump_" + part, mesh)
            bpy.context.scene.collection.objects.link(cap)
            cap["hidden"] = True
            cap.parent = rig
            cap.modifiers.new("Skin", "ARMATURE").object = rig
            cap.vertex_groups.new(name=parent).add(list(range(n + 1)), 1, "REPLACE")


def load(f, lod):
    d = np.load(CACHE / f"delivery-driver.lod{lod}.npz")
    f.__class__ = Driver
    f.near = lod == 0
    f.verts = [tuple(p) for p in d["v"].tolist()]
    f.faces = [tuple(t) for t in d["f"].tolist()]
    f.corner_uv = d["uv"].tolist()
    f.colors = [1.0] * (3 * len(f.verts))
    f.roles = d["role"].tolist()
    f.influences = lambda: ((int(i), int(j), float(w)) for i, j, w in d["w"])


export(__file__, lambda f: load(f, 0))
for lod in (1, 2):
    figure = Figure(CACHE / "inf.delivery-driver.lod0.json")
    load(figure, lod)
    figure.export(Path(__file__).parent / f"model.lod{lod}.glb")
