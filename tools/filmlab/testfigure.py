# A stand-in figure from Blender Studio's CC0 bodies: skin with a little colour, eyes, combed locks, tee and shorts.
#   blender -b <bundle.blend> -P tools/filmlab/testfigure.py -- OUT.glb
import bpy, bmesh, sys, math, random
from mathutils import Vector, Matrix
out = sys.argv[sys.argv.index('--') + 1]
random.seed(4)
body = bpy.data.objects['GEO-body_female_stylized']
eyes = [bpy.data.objects['GEO-body_female_stylized.eye.' + s] for s in 'LR']
off = body.matrix_world.translation.copy()
coll = bpy.data.collections.new('out'); bpy.context.scene.collection.children.link(coll)
def mat(name, rgb):
    m = bpy.data.materials.new(name); m.use_nodes = True
    m.node_tree.nodes['Principled BSDF'].inputs['Base Color'].default_value = (*rgb, 1); return m
def copy(o, name, m):
    n = o.copy(); n.data = o.data.copy(); n.name = name; n.parent = None
    n.data.transform(Matrix.Translation(-off) @ o.matrix_world); n.matrix_world = Matrix()
    n.data.materials.clear(); n.data.materials.append(m); coll.objects.link(n); return n
skin = copy(body, 'body', mat('skin', (1, 1, 1)))
for i, e in enumerate(eyes): copy(e, 'eye' + 'LR'[i], mat('eye', (1, 1, 1)))
g = lambda p, c, r: math.exp(-((p - Vector(c)).length / r) ** 2)
# painted by region: cheeks, nose, ears, lips, knuckles
col = skin.data.color_attributes.new('Color', 'FLOAT_COLOR', 'POINT')
skin.data.color_attributes.render_color_index = 0
for v in skin.data.vertices:
    p = v.co; q = Vector((abs(p.x), p.y, p.z)); c = Vector((0.80, 0.47, 0.335))
    red = 0.55 * g(q, (0.062, -0.13, 1.40), 0.035) + 0.5 * g(q, (0, -0.19, 1.415), 0.022) + 0.55 * g(q, (0.135, 0, 1.44), 0.05)
    c = c.lerp(Vector((0.82, 0.26, 0.19)), min(red, 0.8))
    lip = math.exp(-((p.z - 1.363) / 0.011) ** 2 - (p.x / 0.032) ** 4) if p.y < -0.12 else 0
    c = c.lerp(Vector((0.62, 0.17, 0.15)), min(lip * 0.9, 0.85))
    col.data[v.index].color = (*c, 1)
nt = skin.data.materials[0].node_tree
a = nt.nodes.new('ShaderNodeVertexColor'); a.layer_name = 'Color'
nt.links.new(a.outputs[0], nt.nodes['Principled BSDF'].inputs['Base Color'])
def shell(name, m, keep, push, thick):
    o = copy(body, name, m); bm = bmesh.new(); bm.from_mesh(o.data)
    bmesh.ops.delete(bm, geom=[f for f in bm.faces if not keep(f.calc_center_median())], context='FACES')
    for _ in range(6): bmesh.ops.smooth_vert(bm, verts=bm.verts, factor=0.5, use_axis_x=True, use_axis_y=True, use_axis_z=True)
    bm.normal_update()
    for v in bm.verts:
        w = 0.006 * math.sin(v.co.z * 46 + math.sin(v.co.x * 23) * 2.2) * math.sin(v.co.x * 17 + v.co.y * 21)
        v.co += v.normal * (push + w)
    bm.to_mesh(o.data)
    s = o.modifiers.new('s', 'SOLIDIFY'); s.thickness = thick; s.offset = 1
    o.modifiers.new('b', 'SUBSURF').levels = 1
    return o
shell('tee', mat('cloth_tee', (0.78, 0.76, 0.72)), lambda c: 0.86 < c.z < 1.245 and abs(c.x) < 0.235, 0.014, 0.006)
shell('shorts', mat('denim_shorts', (0.05, 0.085, 0.17)), lambda c: 0.6 < c.z < 0.88 and abs(c.x) < 0.2, 0.012, 0.007)
hair = mat('hair', (0.13, 0.052, 0.022))
from mathutils.bvhtree import BVHTree
tree = BVHTree.FromObject(skin, bpy.context.evaluated_depsgraph_get())
def lock(points, r):
    cu = bpy.data.curves.new('lock', 'CURVE'); cu.dimensions = '3D'; cu.bevel_mode = 'ROUND'; cu.bevel_depth = 1; cu.bevel_resolution = 3
    s = cu.splines.new('BEZIER'); s.bezier_points.add(len(points) - 1)
    for i, p in enumerate(points):
        b = s.bezier_points[i]; b.co = p; b.handle_left_type = b.handle_right_type = 'AUTO'
        t = i / (len(points) - 1); b.radius = r * (0.45 + 1.1 * math.sin(math.pi * min(1, 0.18 + t * 0.6))) * (1 - t ** 5 * 0.85)
    o = bpy.data.objects.new('lock', cu); coll.objects.link(o); return o
locks = []
# Combed back from a hairline: every lock starts on the brow or temple line and runs over the crown to the nape.
c = Vector((0, 0.0, 1.475))
def on(d, lift):
    hit = tree.ray_cast(c + d * 0.6, -d); return (hit[0] if hit[0] else c + d * 0.13) + d * lift
for layer in range(3):
    n = 34 - layer * 4
    for k in range(n):
        s = -1 + 2 * (k + 0.5 + random.uniform(-.25, .25)) / n          # -1 left temple .. 1 right temple
        side = s * 1.45
        pts = []
        for i in range(8):
            t = i / 7; e = (0.62 - abs(s) ** 2 * 0.45 + layer * -0.12) - t * (2.75 - layer * 0.1)      # angle from brow over crown to nape
            y, z = -math.sin(e + 0.0), math.cos(e)
            w = side * (1 - 0.55 * t * t)
            d = Vector((math.sin(w), y * math.cos(w), z * math.cos(w))).normalized() if abs(w) < 1.5 else Vector((1, 0, 0))
            d = (d + Vector((0, 0, -0.25 * abs(s) * t))).normalized()
            pts.append(on(d, 0.004 + layer * 0.004 + 0.007 * math.sin(math.pi * min(1, t * 1.6 + .05))))
        locks.append(lock(pts, random.uniform(0.0085, 0.0125)))
bpy.ops.object.select_all(action='DESELECT')
for o in coll.objects: o.select_set(True)
bpy.context.view_layer.objects.active = skin
for o in locks: o.data.materials.append(hair)
for o in coll.objects: 
    if o.type == 'MESH': o.data.polygons.foreach_set('use_smooth', [True] * len(o.data.polygons)); 
for o in list(coll.objects): o.select_set(o in locks)
bpy.context.view_layer.objects.active = locks[0]
bpy.ops.object.convert(target='MESH'); bpy.ops.object.join()
h = bpy.context.view_layer.objects.active; h.name = 'hair'
h.data.polygons.foreach_set('use_smooth', [True] * len(h.data.polygons))
bpy.ops.object.select_all(action='DESELECT')
for o in coll.objects: o.select_set(True)
bpy.ops.export_scene.gltf(filepath=out, use_selection=True, export_apply=True, export_yup=True, export_vertex_color='MATERIAL')
