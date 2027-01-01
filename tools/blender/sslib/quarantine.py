"""Temporary field hospital and road cordon. +X outward, metres, Blender Z up."""

import math
import shutil
import sys
from pathlib import Path
import bpy
from mathutils import Matrix
from .farm_assets import box, rod, mesh, bulb, fold_palette, SIDES
from .palette import mat
from .export import glb
from .ring import ring


def joint(name, parent=None, centre=(0, 0, 0)):
    o = bpy.data.objects.new(name, None)
    bpy.context.collection.objects.link(o)
    o.parent = parent
    o.location = centre
    return o


def batch(parent):
    parts = [o for o in parent.children if o.type == "MESH"]
    if not parts:
        return
    bpy.ops.object.select_all(action="DESELECT")
    for p in parts:
        p.select_set(True)
    bpy.context.view_layer.objects.active = parts[0]
    bpy.ops.object.join()
    part = bpy.context.object
    bpy.ops.object.transform_apply(location=True, rotation=True, scale=True)
    part.name = parent.name + "-shell"
    fold_palette(part)


def deliver(filename, build):
    folder = Path(filename).resolve().parent
    for lod in range(3):
        bpy.ops.wm.read_factory_settings(use_empty=True)
        root = joint("root")
        root["asset_id"] = folder.name
        joint("front", root, (1, 0, 0))
        body = joint("body", root)
        build(root, body, lod)
        bpy.context.view_layer.update()
        for o in list(root.children):
            batch(o)
        name = "model.glb" if not lod else f"model.lod{lod}.glb"
        glb(root, folder / name)
    if "--glb" in sys.argv:
        output = Path(sys.argv[sys.argv.index("--glb") + 1]).resolve()
        if output != folder / "model.glb":
            shutil.copyfile(folder / "model.glb", output)


def mark(body, x, y, z, size, token, lod):
    """A plain ring, the sign of the field hospital (no cross of any colour). `x` is the middle of its thickness."""
    verts, faces = ring(size / 2, 0.041, (24, 16, 12)[lod])
    mesh(body, "mark", [(x + a, y + b, z + c) for a, b, c in verts], faces, token)


def stretcher(root, body, lod):
    n = (12, 8, 6)[lod]
    rod(body, "rail", (-0.948, 0, 0.678), (0.959, 0, 0.678), 0.146, "tealDark", n)
    box(body, "base", (0, 0, 0.741), (1.896, 0.764, 0.106), "pantsCargo")
    bulb(body, (-0.035, 0, 0.856), (1.017, 0.451, 0.126), "poloLight", n)
    bulb(body, (-0.61, 0, 0.997), (0.324, 0.302, 0.116), "bone", n)
    for y in (-0.335, 0.335):
        rod(body, "fold", (-0.73, y, 0.113), (0.682, y, 0.743), 0.051, "silver", n)
        rod(body, "fold", (0.73, y, 0.113), (-0.682, y, 0.743), 0.051, "denimLight", n)
        rod(body, "hand rail", (-0.931, y, 1.012), (0.938, y, 1.012), 0.031, "silver", n)
        for x in (-0.73, 0.73):
            rod(body, "caster", (x, y - 0.054, 0.119), (x, y + 0.054, 0.119), 0.119, "navy", n)
            rod(body, "bar", (x, y, 0.758), (x, y, 1.012), 0.041, "silver", n)
            if not lod:
                rod(body, "rim", (x, y - 0.062, 0.119), (x, y + 0.062, 0.119), 0.069, "khaki", n)
    for x in (-0.269, 0.429):
        box(body, "web", (x, 0, 0.968), (0.098, 0.705, 0.032), "poloDark")
    rod(body, "stem", (0.787, 0.673, 0.038), (0.787, 0.673, 1.651), 0.033, "silver", n)
    rod(body, "hanger", (0.531, 0.673, 1.651), (0.787, 0.673, 1.651), 0.039, "navy", n)
    bulb(body, (0.538, 0.673, 1.468), (0.123, 0.091, 0.168), "shirt", n)
    mark(body, 0.653, 0.673, 1.47, 0.112, "foliageDark", lod)
    for side in SIDES:
        rod(
            body,
            "foot",
            (0.787, 0.673, 0.046),
            (0.787 + side * 0.211, 0.673 + side * 0.211, 0.046),
            0.045,
            "navy",
            n,
        )


def tent(root, body, lod):
    """Vaulted fly over a double door on the authored hinges."""
    box(body, "mat", (0, 0, 0.012), (4.134, 6.569, 0.024), "tealDark")
    for x in (-1.84, 1.832):
        box(body, "edge", (x, 0, 0.028), (0.129, 6.423, 0.025), "silver")
    ribs = (9, 7, 5)[lod]
    points = []
    for i in range(ribs):
        a = math.pi * i / (ribs - 1)
        points.append((3.314 * math.cos(a), 1.966 + 1.141 * math.sin(a)))
    for i, (a, b) in enumerate(zip(points, points[1:])):
        panel = [(x, y, h) for x in (-2.104, 2.104) for y, h in (a, b)]
        mesh(body, "fly", panel, [(0, 2, 3, 1)], "poloDark" if i in (0, ribs - 2) else "picketWhite")
    for x in (-2.109, 2.109):
        mesh(body, "end", [(x, y, h) for y, h in points], [tuple(range(ribs))], "silver")
    for x in [-2.116, 0, 2.116] if lod else [-2.116, -1.05, 0, 1.05, 2.116]:
        for a, b in zip(points, points[1:]):
            rod(body, "arch", (x, *a), (x, *b), 0.072, "tealDark", 6)
        for sign in SIDES:
            rod(body, "post", (x, sign * 3.314, 0), (x, sign * 3.314, 1.971), 0.077, "navy", 6)
    box(body, "back", (-2.089, 0, 0.983), (0.081, 6.638, 1.966), "picketWhite")
    for sign in SIDES:
        box(body, "side", (0, sign * 3.292, 0.983), (4.238, 0.073, 1.966), "khakiLight")
        box(body, "hem", (0, sign * 3.314, 0.257), (4.251, 0.109, 0.511), "poloDark")
        box(body, "wing", (2.093, sign * 2.965, 0.983), (0.129, 0.719, 1.966), "poloDark")
        if lod < 2:
            for x in (-0.534, 0.534):
                box(body, "window", (x, sign * 3.348, 1.24), (0.847, 0.048, 0.522), "navySeam")
                box(body, "rolled blind", (x, sign * 3.368, 1.526), (0.887, 0.068, 0.107), "bone")
    for name, side in [("flapL", -1), ("flapR", 1)]:
        hinge = joint(name, root, (2.12, side * 2.6, 0))
        box(hinge, "door", (0, -side * 1.3, 1), (0.083, 2.582, 1.952), "bone")
        box(hinge, "band", (0, -side * 1.3, 0.324), (0.101, 2.588, 0.424), "poloDark")
        box(hinge, "piping", (0, -side * 2.515, 1), (0.123, 0.112, 1.944), "tealDark")
        if lod < 2:
            for i in range(7):
                x = -0.044 if i % 2 else 0.039
                box(hinge, "pleat", (x, -side * (0.248 + i * 0.302), 1.227), (0.039, 0.099, 1.34), "canvasTan")
    box(body, "lintel", (2.122, 0, 1.996), (0.142, 5.263, 0.132), "navy")
    mark(body, 2.144, 0, 2.557, 0.772, "foliageDark", lod)


def warning(root, body, lod):
    """Empty hooded overalls on a yoke, hanging or on a stake."""
    planted = root["asset_id"].endswith("scarecrow")
    n = (16, 10, 7)[lod]
    anchor = 2.55 if planted else 5.16
    swing = joint("swing", root, (0, 0, anchor))
    if planted:
        rod(body, "post", (-0.295, 0, 0), (-0.295, 0, anchor - 0.1), 0.072, "woodWarm", n)
        rod(body, "stake", (-0.295, 0, anchor - 0.3), (0.048, 0, anchor - 0.3), 0.056, "khakiSeam", n)
    rod(swing, "hanger", (0, 0, 0), (0, 0, -0.897), 0.033, "khakiSeam", 6)
    yellow = "schoolBusYellow"
    bulb(swing, (0, 0, -1.475), (0.262, 0.363, 0.539), yellow, n, 6)
    bulb(swing, (0, 0, -0.966), (0.299, 0.315, 0.338), yellow, n, 6)
    bulb(swing, (0.193, 0, -0.954), (0.141, 0.288, 0.205), "navySeam", n, 5)
    bulb(swing, (0.243, 0, -0.932), (0.106, 0.262, 0.145), "poloDark", n)
    for side in SIDES:
        hip = (0, side * 0.17, -1.782)
        boot = (side * 0.098, side * 0.203, -2.36)
        arm = (-0.041, side * 0.265, -1.284)
        wrist = (side * 0.492, side * 0.428, -1.688)
        rod(swing, "leg", hip, boot, 0.142, yellow, n)
        rod(swing, "sleeve", arm, wrist, 0.131, yellow, n)
        bulb(swing, arm, (0.168, 0.162, 0.169), yellow, n)
        bulb(swing, wrist, (0.117, 0.102, 0.127), "navySeam", n)
        bulb(swing, (boot[0] + 0.077, boot[1], -2.418), (0.208, 0.146, 0.114), "uiDark", n)
        if lod < 2:
            for z in (-2.147, -2.202):
                rod(
                    swing,
                    "tape",
                    (side * 0.074, side * 0.192, z),
                    (side * 0.075, side * 0.192, z - 0.044),
                    0.151,
                    "picketWhite",
                    n,
                )
            bulb(swing, (0.15, side * 0.235, -1.093), (0.114, 0.071, 0.089), "denim", n)
    if not lod:
        box(swing, "chest", (0.238, 0, -1.478), (0.043, 0.283, 0.221), "navySeam")
        mark(swing, 0.265, 0, -1.47, 0.155, "picketWhite", lod)
        bulb(swing, (0.335, -0.108, -0.888), (0.009, 0.058, 0.02), "poloLight", 8)


def letters(body, label, height, width, size, x):
    font = bpy.data.curves.new(label, "FONT")
    font.body = label
    font.align_x = font.align_y = "CENTER"
    font.resolution_u = 1
    font.extrude = 0.006
    obj = bpy.data.objects.new(label, font)
    bpy.context.collection.objects.link(obj)
    obj.rotation_euler = Matrix(((0, 0, 1), (1, 0, 0), (0, 1, 0))).to_euler()
    obj.location = (x, 0, height)
    bpy.ops.object.select_all(action="DESELECT")
    obj.select_set(True)
    bpy.context.view_layer.objects.active = obj
    bpy.ops.object.convert(target="MESH")
    for axis, span in ((0, width), (1, size)):
        coords = [v.co[axis] for v in obj.data.vertices]
        scale = span / (max(coords) - min(coords))
        for v in obj.data.vertices:
            v.co[axis] *= scale
    obj.data.materials.append(mat("bone"))
    obj.parent = body


def board(root, body, lod):
    gate = root["asset_id"].endswith("gantry")
    n = (12, 8, 6)[lod]
    w, height, depth = (12.31, 6.072, 1.729) if gate else (7.432, 4.274, 2.526)
    line = 5.714 if gate else 2.92
    for k in SIDES:
        box(body, "edge", (0, 0, height + k * (depth / 2 - 0.021)), (0.442, w, 0.133), "denim")
    for side in SIDES:
        y = line * side
        rod(body, "post", (0, y, 0.057), (0, y, height), 0.201, "denimLight", n)
        rod(body, "concrete", (0, y, 0), (0, y, 0.723), 0.371, "pantsCargo", n)
        rod(body, "band", (0, y, 0.67), (0, y, 0.864), 0.322, "schoolBusYellow", n)
        rod(
            body,
            "brace",
            (0, y, height - depth / 2 - 1.11),
            (0, y - 1.32 * side, height - depth / 2 + 0.102),
            0.105,
            "navy",
            n,
        )
        if gate:
            box(body, "end", (0, 6.207 * side, height), (0.424, 0.315, depth), "navySeam")
        if lod < 2:
            for z in (0.213, 1.435, 1.71):
                rod(body, "cuff", (0, y, z), (0, y, z + 0.089), 0.379 if z < 0.5 else 0.227, "brass", n)
            for x in (-0.143, 0.143):
                box(body, "gusset", (x, y, height - depth / 2 - 0.502), (0.092, 0.112, 1.484), "tealDark")
    box(body, "panel", (0, 0, height), (0.284, w, depth), "tealDark" if not gate else "poloDark")
    box(
        body,
        "stripe",
        (0.145, 0, height - depth * 0.385),
        (0.041, w - 0.225, 0.124),
        "brass" if not gate else "survivorRed",
    )
    for i in range(-2, 3):
        y = i * w * 0.193
        box(body, "strap", (-0.157, y, height), (0.092, 0.111, depth), "navySeam")
        if lod < 2:
            box(body, "hood", (0.227, y, height + depth * 0.462), (0.282, 0.62, 0.107), "pantsCargo")
            box(body, "lamp", (0.275, y, height + depth * 0.417), (0.163, 0.412, 0.069), "windowGlow")
    if gate:
        letters(body, "YOU ARE NOW LEAVING", 6.39, 8.35, 0.372, 0.16)
        letters(body, "THE QUARANTINE ZONE", 5.871, 9.23, 0.422, 0.16)
    else:
        letters(body, "STAY CALM. STAY HOME.", 4.83, 6.425, 0.43, 0.16)
        letters(body, "THE CURE IS COMING.", 4.133, 6.22, 0.526, 0.16)
