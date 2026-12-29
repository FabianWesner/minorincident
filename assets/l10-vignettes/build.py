"""L10 field remains. Headless, deterministic, authored 800/300/60 triangle caps.

python3 tools/blender/run.py assets/l10-vignettes/build.py --batch [--sheet]
"""

import json
import math
import sys
from pathlib import Path
import bpy

ROOT = Path(__file__).resolve().parents[2]
sys.path.insert(0, str(ROOT / "tools/blender"))
from sslib import export, palette
from sslib.farm_assets import stock, box, rod, mesh

IDS = [
    "prop.l10-grave-cross",
    "decay.body-bag",
    "prop.l10-quarantine-tape",
    "prop.l10-cow-carcass",
    "prop.l10-shovel",
]


def empty(name):
    o = bpy.data.objects.new(name, None)
    bpy.context.collection.objects.link(o)
    return o


def memorial(root, lod):
    box(root, "post", (0, 0, 0.48), (0.087, 0.084, 0.96), "trouserSeam")
    box(root, "beam", (0, -0.015, 0.69), (0.56, 0.074, 0.086), "woodWarm", (0, 0.04, 0))
    box(root, "brass plate", (0, -0.056, 0.47), (0.252, 0.024, 0.126), "brass")
    if lod == 2:
        box(root, "foot", (0, 0, 0.085), (0.127, 0.109, 0.17), "pantsDark")
        box(root, "binding", (0, -0.065, 0.69), (0.033, 0.027, 0.233), "canvasTan", (0, 0.65, 0))
        return
    box(root, "foot", (0, 0, 0.085), (0.127, 0.109, 0.17), "pantsDark")
    box(root, "cap", (0, 0, 0.937), (0.102, 0.102, 0.046), "khaki")
    for k in (-1, 1):
        rod(root, "plate rivet", (0.1 * k, -0.079, 0.47), (0.1 * k, -0.062, 0.47), 0.009, "asphalt", 6)
        rod(root, "binding", (0.068 * k, -0.065, 0.6), (-0.068 * k, -0.065, 0.785), 0.016, "canvasTan", 6)
    if not lod:
        for i in range(3):
            box(
                root,
                "incision",
                (0.012, -0.069, 0.44 + i * 0.029),
                (0.097 + 0.022 * i, 0.006, 0.009),
                "trouserSeam",
            )


def canvas(root, lod):
    profiles = (
        (-0.99, 0.37),
        (-0.86, 0.8),
        (-0.69, 0.99),
        (-0.45, 1),
        (-0.05, 0.94),
        (0.28, 0.92),
        (0.5, 0.8),
        (0.75, 0.72),
        (0.94, 0.49),
        (1, 0.31),
    )
    sections = (
        profiles if lod == 0 else profiles[::2] + profiles[-1:] if lod == 1 else [profiles[i] for i in (0, 2, 6, 9)]
    )
    sides = (14, 10, 8)[lod]
    verts, faces = [], []
    for j, (x, r) in enumerate(sections):
        for i in range(sides):
            a = math.tau * i / sides
            sag = 1 + 0.07 * math.sin(5 * a + 2 * j)
            verts.append((x * 1.05, 0.373 * r * math.cos(a), r * (0.16 + 0.159 * math.sin(a)) * sag))
            if j:
                a0 = (j - 1) * sides + i
                a1 = (j - 1) * sides + (i + 1) % sides
                faces.append((a0, a1, a1 + sides, a0 + sides))
    faces.extend([tuple(reversed(range(sides))), tuple(range(len(verts) - sides, len(verts)))])
    obj = mesh(root, "oilcloth", verts, faces, "apronOlive")
    obj.data.materials.append(palette.mat("oliveSeam"))
    for face in obj.data.polygons:
        face.material_index = int(face.center.z < 0.1)
    if lod == 2:
        obj.data.materials.append(palette.mat("pantsDark"))
        for face in obj.data.polygons:
            if abs(face.center.x) > .84 and face.center.z < .2:
                face.material_index = 2
        return
    for (x, r), (x2, r2) in zip(sections, sections[1:]):
        rod(root, "piping", (x * 1.05, 0, r * 0.322), (x2 * 1.05, 0, r2 * 0.322), 0.013, "uiDark", 4)
    for x in (-0.65, 0.53):
        for y in (-0.318, 0.318):
            box(root, "handle", (x, y, 0.076), (0.19, 0.109, 0.046), "pantsDark")
    if not lod:
        box(root, "tag", (-0.645, -0.108, 0.301), (0.17, 0.088, 0.023), "bone", (0.36, 0, -0.11))
        for x in (-0.36, 0.27):
            for side in (-1, 1):
                rod(root, "fastener", (x, 0, 0.304), (x, side * 0.305, 0.252), 0.021, "khakiSeam", 5)


def tape(root, lod):
    for x in [-1.4, 1.4]:
        width = .058 if lod == 2 else .05
        stake = box(root, "stake", (x, 0, 0.65), (width, width, 1.3), "trouser")
        if lod == 2:
            stake.data.materials.append(palette.mat("pantsDark"))
            for face in stake.data.polygons:
                if abs(face.normal.x) > .5:
                    face.material_index = 1
        if lod < 2:
            for z in (0.08, 1.18):
                box(root, "collar", (x, 0, z), (0.068, 0.056, 0.16), "pantsDark")
            box(root, "tip", (x, 0, 1.264), (0.071, 0.058, 0.063), "schoolBusYellow")
    verts, faces = [], []
    segments = (24, 16, 8)[lod]
    for side in (-1, 1):
        for i in range(segments + 1):
            t = i / segments
            x = (t - 0.5) * 2.8
            top = 0.91 + x * side * 0.17 - 0.119 * math.sin(math.pi * t)
            n = len(verts)
            verts.extend([(x - 0.009, side * 0.015, top - 0.052), (x + 0.009, side * 0.015, top + 0.052)])
            if i:
                faces.append((n - 2, n, n + 1, n - 1))
    obj = mesh(root, "cordon", verts, faces, "schoolBusYellow")
    obj.data.materials.append(palette.mat("navySeam"))
    for face in obj.data.polygons:
        face.material_index = face.index % 2


def spade(root, lod):
    rod(root, "wood", (-0.46, 0, 0.032), (0.42, 0, 0.021), 0.017, "woodWarm", (9, 6, 4)[lod])
    rim = [
        (0.358, -0.094),
        (0.484, -0.12),
        (0.578, -0.082),
        (0.61, 0),
        (0.578, 0.082),
        (0.484, 0.12),
        (0.358, 0.094),
    ]
    n = len(rim)
    verts = [(x, y, 0.019 * abs(y) / 0.12 + dz) for dz in (0, 0.013) for x, y in rim]
    faces = [tuple(reversed(range(n))), tuple(range(n, 2 * n))]
    faces.extend((i, (i + 1) % n, n + (i + 1) % n, n + i) for i in range(n))
    blade = mesh(root, "pressed blade", verts, faces, "denimLight")
    if lod == 2:
        blade.data.materials.append(palette.mat("silver"))
        for face in list(blade.data.polygons)[2:]:
            face.material_index = 1
    for y in (-0.082, 0.082):
        rod(root, "fork", (-0.422, 0, 0.031), (-0.55, y, 0.032), 0.019, "pantsDark", 3 if lod == 2 else 6)
    rod(root, "handle", (-0.55, -0.094, 0.032), (-0.55, 0.094, 0.032), 0.021, "brick", 3 if lod == 2 else 6)
    if lod < 2:
        rod(root, "ferrule", (0.32, 0, 0.025), (0.48, 0, 0.023), 0.022, "silver", 8)


def build_asset(asset, lod, root=None):
    root = root or empty("root")
    root.name = "root"
    root["asset_id"] = asset
    if asset == "prop.l10-cow-carcass":
        stock(root, lod, dairy=True)
    else:
        recipe = {
            "prop.l10-grave-cross": memorial,
            "decay.body-bag": canvas,
            "prop.l10-quarantine-tape": tape,
            "prop.l10-shovel": spade,
        }
        recipe[asset](root, lod)
    return finish(root, asset, lod)


def finish(root, asset, lod):
    bpy.context.view_layer.update()
    obs = [o for o in root.children_recursive if o.type == "MESH"]
    bpy.ops.object.select_all(action="DESELECT")
    for o in obs:
        o.select_set(True)
    bpy.context.view_layer.objects.active = obs[0]
    bpy.ops.object.join()
    body = bpy.context.object
    body.name = "body"
    bpy.context.scene.cursor.location = (0, 0, 0)
    bpy.ops.object.origin_set(type="ORIGIN_CURSOR")
    bpy.ops.object.transform_apply(location=True, rotation=True, scale=True)
    # Ground every frozen asset without moving its authored pivot off the origin.
    floor = min(v.co.z for v in body.data.vertices)
    cx = (min(v.co.x for v in body.data.vertices) + max(v.co.x for v in body.data.vertices)) / 2
    cy = (min(v.co.y for v in body.data.vertices) + max(v.co.y for v in body.data.vertices)) / 2
    for v in body.data.vertices:
        v.co.z -= floor
        v.co.x -= cx
        v.co.y -= cy
    # Fit the authored remains into their exact envelope at all three distances.
    entry = next(row for row in json.loads((ROOT / "src/assets/manifest.json").read_text()) if row["id"] == asset)
    target = entry["dimensions"]
    for i, axis in enumerate(("x", "z", "y")):
        extent = max(v.co[i] for v in body.data.vertices) - min(v.co[i] for v in body.data.vertices)
        for v in body.data.vertices:
            v.co[i] *= target[axis] / extent
    body.data.calc_loop_triangles()
    count = len(body.data.loop_triangles)
    if count > [800, 300, 60][lod]:
        raise ValueError(f"{asset} LOD{lod}: {count} triangles")
    front = empty("front")
    front.parent = root
    front.location = (
        max(v.co.x for v in body.data.vertices) + 0.5,
        (min(v.co.y for v in body.data.vertices) + max(v.co.y for v in body.data.vertices)) / 2,
        0.1,
    )
    return root


def build(ctx):
    return build_asset(ctx.root.name, 0, ctx.root)


if __name__ == "__main__":
    args = sys.argv[sys.argv.index("--") + 1 :]
    report = []
    selected = IDS if "--only" not in args else args[args.index("--only") + 1].split(",")
    for asset in selected:
        for lod in range(3):
            bpy.ops.wm.read_factory_settings(use_empty=True)
            root = build_asset(asset, lod)
            out = ROOT / "assets" / asset / ("model.glb" if lod == 0 else f"model.lod{lod}.glb")
            out.parent.mkdir(exist_ok=True)
            export.glb(root, out)
            body = root.children[0]
            points = [body.matrix_world @ v.co for v in body.data.vertices]
            lo = [min(v[i] for v in points) for i in range(3)]
            hi = [max(v[i] for v in points) for i in range(3)]
            report.append(
                {
                    "id": asset,
                    "lod": lod,
                    "triangles": len(body.data.loop_triangles),
                    "dimensions": [hi[0] - lo[0], hi[2] - lo[2], hi[1] - lo[1]],
                }
            )
    (ROOT / "assets/l10-vignettes/build-report.json").write_text(json.dumps(report, indent=2) + "\n")
    print("L10 asset batch: 15 authored exports; caps 800/300/60")
