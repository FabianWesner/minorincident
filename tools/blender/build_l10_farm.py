"""Original dry farm stock. Blender headless, one CPU thread; authored LODs, no decimator.
Run: Blender -b -t 1 --python tools/blender/build_l10_farm.py -- --render
"""

import bpy, math, json, sys
from pathlib import Path
from mathutils import Vector

ROOT = Path(__file__).resolve().parents[2]
sys.path.insert(0, str(ROOT / "tools/blender"))
from sslib.palette import mat
from sslib import farm_assets

IDS = [
    "veg.corn-block",
    "prop.farm-scarecrow",
    "prop.farm-carcass",
    "prop.tree.dead",
    "bld.farm-barn-ruin",
    "bld.farm-house-ruin",
    "prop.farm-tractor",
    "prop.farm-combine",
    "prop.farm-irrigator",
]
CAPS = {
    "prop.farm-tractor": [2500, 1000, 300],
    "prop.farm-combine": [2500, 1000, 300],
    "prop.farm-irrigator": [800, 300, 60],
    "veg.corn-block": [6000, 1500, 200],
    "prop.farm-scarecrow": [800, 300, 60],
    "prop.farm-carcass": [800, 300, 60],
    "prop.tree.dead": [800, 300, 60],
    "bld.farm-barn-ruin": [6000, 2500, 800],
    "bld.farm-house-ruin": [6000, 2500, 800],
}


def parent(o, root, token):
    o.parent = root
    o.data.materials.append(mat(token))
    return o


def branch(root, name, a, b, r, token, sides=5, caps=True):
    a, b = Vector(a), Vector(b)
    v = b - a
    bpy.ops.mesh.primitive_cone_add(
        vertices=sides,
        radius1=r,
        radius2=r * 0.45,
        depth=v.length,
        location=(a + b) / 2,
        end_fill_type="NGON" if caps else "NOTHING",
    )
    o = bpy.context.object
    o.name = name
    o.rotation_euler = v.to_track_quat("Z", "Y").to_euler()
    return parent(o, root, token)


def build_geometry(id, lod, burned=False):
    bpy.ops.wm.read_factory_settings(use_empty=True)
    root = bpy.data.objects.new("root", None)
    bpy.context.collection.objects.link(root)
    char = "asphalt" if burned else "woodWarm"
    if id == "veg.corn-block":
        farm_assets.corn(root, lod)
    elif id in ["prop.farm-tractor", "prop.farm-combine"]:
        farm_assets.vehicle(root, lod, id == "prop.farm-combine", burned)
    elif id == "prop.farm-irrigator":
        farm_assets.irrigator(root, lod)
    elif id == "prop.farm-scarecrow":
        farm_assets.scarecrow(root, lod)
    elif id == "prop.farm-carcass":
        farm_assets.stock(root, lod)
    elif id == "prop.tree.dead":
        branch(root, "body", (0, 0, 0), (0.18, 0, 4.8), 0.29, char, 5 if lod < 2 else 3, lod < 2)
        for k, (x, y, z) in enumerate([(-1.65, 0.2, 4.2), (1.6, -0.35, 4.6), (0.3, 1.45, 4.8), (-0.6, -1.3, 3.7)]):
            branch(
                root, "bare-branch", (0.08, 0, 2.1 + k * 0.32), (x, y, z), 0.13, char, 5 if lod < 2 else 3, lod < 2
            )
            branch(
                root,
                "snapped-twig",
                (x * 0.55, y * 0.55, z - 0.8),
                (x * 0.9 + 0.4, y * 1.2, z + 0.15),
                0.055,
                char,
                4 if lod < 2 else 3,
                lod < 2,
            )
    else:
        farm_assets.building(root, lod, id == "bld.farm-house-ruin", burned)
    bpy.context.view_layer.update()
    # Merge material groups into a stable body owner. Preserve palette names for runtime batching.
    meshes = [o for o in root.children if o.type == "MESH"]
    bpy.ops.object.select_all(action="DESELECT")
    for o in meshes:
        o.select_set(True)
    bpy.context.view_layer.objects.active = meshes[0]
    bpy.ops.object.join()
    body = bpy.context.object
    body.name = "body"
    bpy.ops.object.transform_apply(location=True, rotation=True, scale=True)
    if id != "prop.tree.dead":
        farm_assets.fold_palette(body)
    # Sparse planar cards need double sided rasterization at every distance.
    for m in body.data.materials:
        m.use_backface_culling = False
    front = bpy.data.objects.new("front", None)
    bpy.context.collection.objects.link(front)
    front.parent = root
    front.location = (1, 0, 0)
    return root


stats = []
requested = Path(sys.argv[sys.argv.index("--glb") + 1]) if "--glb" in sys.argv else None
selected = (
    [requested.stem]
    if requested
    else sys.argv[sys.argv.index("--only") + 1].split(",")
    if "--only" in sys.argv
    else IDS
)
for id in selected:
    for burned in (
        [False, True]
        if id
        in ["prop.tree.dead", "prop.farm-tractor", "prop.farm-combine", "bld.farm-barn-ruin", "bld.farm-house-ruin"]
        else [False]
    ):
        for lod in range(3):
            root = build_geometry(id, lod, burned)
            folder = ROOT / "assets" / id
            folder.mkdir(exist_ok=True)
            suffix = (".burned" if burned else "") + ("" if lod == 0 else f".lod{lod}")
            body = (
                root.children[0]
                if root.children[0].type == "MESH"
                else next(o for o in root.children if o.type == "MESH")
            )
            body.data.calc_loop_triangles()
            tris = len(body.data.loop_triangles)
            if tris > CAPS[id][lod]:
                raise RuntimeError(f"{id} lod{lod}: {tris} > {CAPS[id][lod]}")
            materials = len(set(m.name for m in body.data.materials))
            if materials > 4:
                raise RuntimeError(f"{id} lod{lod}: {materials} material slots > 4")
            bpy.ops.object.select_all(action="SELECT")
            bpy.ops.export_scene.gltf(
                filepath=str(folder / f"model{suffix}.glb"),
                export_format="GLB",
                use_selection=True,
                export_extras=True,
                export_yup=True,
                export_cameras=False,
                export_lights=False,
                export_vertex_color="ACTIVE",
                export_attributes=True,
            )
            stats.append(
                dict(id=id, burned=burned, lod=lod, triangles=tris, cap=CAPS[id][lod], materials=materials)
            )
if "--report" in sys.argv:
    Path(sys.argv[sys.argv.index("--report") + 1]).write_text(json.dumps(stats, indent=2) + "\n")
if "--render" in sys.argv:
    # CPU sheet of all delivered LODs; asset-only evidence, no browser or GPU process.
    bpy.ops.wm.read_factory_settings(use_empty=True)
    for row, id in enumerate(IDS):
        for lod in range(3):
            path = ROOT / "assets" / id / ("model" + ("" if lod == 0 else f".lod{lod}") + ".glb")
            before = set(bpy.data.objects)
            bpy.ops.import_scene.gltf(filepath=str(path))
            objects = set(bpy.data.objects) - before
            roots = [o for o in objects if o.parent not in objects]
            factor = 0.55 if id.startswith("bld.") or id == "veg.corn-block" else 1
            for o in roots:
                o.location = (lod * 9, (len(IDS) - 1 - row) * 7, 0)
                o.scale = (factor,) * 3
    bpy.ops.object.camera_add(location=(34, -23, 58))
    cam = bpy.context.object
    target = Vector((9, 27, 0))
    cam.rotation_euler = (target - cam.location).to_track_quat("-Z", "Y").to_euler()
    cam.data.type = "ORTHO"
    cam.data.ortho_scale = 88
    bpy.context.scene.camera = cam
    bpy.ops.object.light_add(type="AREA", location=(5, 10, 35))
    bpy.context.object.data.energy = 4500
    bpy.context.object.data.shape = "DISK"
    bpy.context.object.data.size = 30
    scene = bpy.context.scene
    scene.world = bpy.data.worlds.new("farm-sheet")
    scene.world.color = (0.16, 0.16, 0.16)
    scene.render.engine = "CYCLES"
    scene.cycles.device = "CPU"
    scene.cycles.samples = 12
    scene.render.threads_mode = "FIXED"
    scene.render.threads = 1
    scene.render.resolution_x = 1400
    scene.render.resolution_y = 1800
    scene.render.resolution_percentage = 100
    scene.render.filepath = str(ROOT / "docs/reports/eg-l10-farm/asset-sheet.png")
    bpy.ops.render.render(write_still=True)
print("L10 farm source assets built:", len(stats), "tiers")

if requested:
    import shutil

    shutil.copyfile(
        ROOT / "assets" / requested.stem / ("model.burned.glb" if "--decay" in sys.argv else "model.glb"), requested
    )
