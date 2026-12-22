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
    "head": ((-0.020, 1.205, 0.032), (0.0, 1.0, 0.0), 0.085, 0.080),
    "armL": ((-0.014, 0.878, -0.287), (0.05, -1.0, -0.15), 0.058, 0.074),
    "armR": ((-0.014, 0.873, 0.262), (0.05, -1.0, 0.15), 0.058, 0.074),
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
            ring = [pivot + u * cos(i * tau / 6) * deep + v * sin(i * tau / 6) * wide + axis * (0.008 if i % 2 else -0.006) for i in range(6)]
            mesh = bpy.data.meshes.new("joint_section")
            mesh.from_pydata([xyz(p) for p in ring + [pivot + axis * 0.020]], [], [(6, i, (i + 1) % 6) for i in range(6)])
            mesh.update()
            colors = mesh.color_attributes.new(name="Color", type="FLOAT_COLOR", domain="POINT")
            colors.data.foreach_set("color", [0.24, 0.011, 0.018, 1] * 6 + [0.62, 0.30, 0.18, 1])
            mesh.color_attributes.active_color_index = 0
            cap = bpy.data.objects.new("stump_" + part, mesh)
            bpy.context.scene.collection.objects.link(cap)
            cap["hidden"] = True
            cap.parent = rig
            cap.modifiers.new("Skin", "ARMATURE").object = rig
            cap.vertex_groups.new(name=parent).add(list(range(7)), 1, "REPLACE")


def load(f, lod):
    d = np.load(CACHE / f"delivery-driver.lod{lod}.npz")
    f.__class__ = Driver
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
