"""Collapse the solidified scan to the game budgets. Face, hands and tie keep more of their triangles.

    blender -b -P reduce.py -- <solid-volume.ply> <head and hands.ply> <out folder> <lod0> <lod1> <lod2>

The volume is in glTF axes (y up, z forward) and is written back the same way.
"""

import math
import sys
from pathlib import Path

import bpy

high, bare, out, *budgets = sys.argv[sys.argv.index("--") + 1 :]
bpy.ops.wm.read_factory_settings(use_empty=True)
bpy.ops.wm.ply_import(filepath=bare)
skin = bpy.context.view_layer.objects.active
bpy.ops.wm.ply_import(filepath=high)
source = bpy.context.view_layer.objects.active

# The long blood drip hangs free in front of the tie and stretches into a tongue once the head moves.
for v in (*source.data.vertices, *skin.data.vertices):
    x, h, z = v.co.x, v.co.y + 0.5, v.co.z
    if abs(x) < 0.06 and 0.55 < h < 0.645 and z > 0.095:
        v.co.z = 0.095 + (z - 0.095) * 0.12

# The far tiers wear the same big boots as the authored near body.
for v in source.data.vertices:
    x, h, z = v.co.x, v.co.y + 0.5, v.co.z
    if h < 0.1:
        side = 1 if x > 0 else -1
        middle = side * (0.196 + 0.13 * z)
        v.co.x = middle + (x - middle) * (1 + 0.35 * min(1, (0.1 - h) / 0.04))

for lod, limit in enumerate(map(int, budgets)):
    # Near by, his clothes are authored (body.py): only head and hands come from the scan.
    copy = (source if lod else skin).copy()
    copy.data = copy.data.copy()
    bpy.context.scene.collection.objects.link(copy)
    bpy.context.view_layer.objects.active = copy
    # Voxel skin: take out the stair steps before the collapse.
    smooth = copy.modifiers.new("smooth", "LAPLACIANSMOOTH")
    smooth.iterations, smooth.lambda_factor = 1, 0.6
    bpy.ops.object.modifier_apply(modifier=smooth.name)
    if lod == 2:
        # Hair tips and scraps would otherwise hold the count up.
        remesh = copy.modifiers.new("remesh", "REMESH")
        remesh.mode, remesh.voxel_size = "VOXEL", 0.03
        bpy.ops.object.modifier_apply(modifier=remesh.name)
    # A higher weight collapses later.
    group = copy.vertex_groups.new(name="keep")
    for v in copy.data.vertices:
        x, h, z = v.co.x, v.co.y + 0.5, v.co.z
        weight = 1.0
        if 0.63 < h < 0.86 and z > 0.04:
            weight = 0.15  # face
        elif abs(x) > 0.25 and h < 0.47:
            weight = 0.25  # hands
        elif abs(x) < 0.12 and z > 0.05 and h > 0.33:
            weight = 0.45  # collar and tie
        elif h > 0.65:
            weight = 0.7  # hair
        group.add([v.index], weight, "REPLACE")
    mod = copy.modifiers.new("reduce", "DECIMATE")
    mod.ratio = limit / (len(copy.data.polygons) * (2 if len(copy.data.polygons[0].vertices) == 4 else 1))
    mod.use_collapse_triangulate = True
    if not lod:
        mod.vertex_group = "keep"
        mod.vertex_group_factor = 1.0
    bpy.ops.object.modifier_apply(modifier=mod.name)
    bpy.ops.object.select_all(action="DESELECT")
    copy.select_set(True)
    bpy.ops.wm.ply_export(
        filepath=str(Path(out) / f"low{lod}.ply"),
        export_selected_objects=True,
        export_colors="NONE",
        export_uv=False,
        export_normals=False,
    )
    print("LOD", lod, len(copy.data.polygons))
    bpy.data.objects.remove(copy)
