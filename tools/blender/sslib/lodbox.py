"""Axis-aligned boxes for distance tiers: faces that can never be seen (or are not part of the silhouette) are dropped."""
import bpy
import bmesh
from mathutils import Vector
from .palette import mat

FACES = {'top': (0, 0, 1), 'bottom': (0, 0, -1), 'xp': (1, 0, 0), 'xn': (-1, 0, 0), 'yp': (0, 1, 0), 'yn': (0, -1, 0)}


def box(root, name, center, size, token, skip=(), flip=False):
    """Box of `size` around `center` (Blender Z up). `skip` lists faces to drop; `flip` faces them inward (an open shell)."""
    bm = bmesh.new()
    bmesh.ops.create_cube(bm, size=1.0)
    for v in bm.verts:
        v.co = Vector((v.co.x * size[0] + center[0], v.co.y * size[1] + center[1], v.co.z * size[2] + center[2]))
    drop = [f for f in bm.faces if any(Vector(FACES[s]).dot(f.normal) > 0.9 for s in skip)]
    bmesh.ops.delete(bm, geom=drop, context='FACES')
    if flip:
        bmesh.ops.reverse_faces(bm, faces=list(bm.faces))
    bmesh.ops.triangulate(bm, faces=list(bm.faces))
    mesh = bpy.data.meshes.new(name)
    bm.to_mesh(mesh)
    bm.free()
    obj = bpy.data.objects.new(name, mesh)
    bpy.context.scene.collection.objects.link(obj)
    obj.data.materials.append(mat(token))
    obj.parent = root
    return obj


def lens(root, name, center, scale, token, sides=6, bands=((-.5, .95), (.5, .95)), rotation_z=0.0):
    """Faceted ellipsoid: pole, `bands` of (height, radius) rings, pole. Triangles: 2 * sides * len(bands). `bands=()` is a bicone."""
    import math
    bm = bmesh.new()
    rings = [[bm.verts.new((r * math.cos(2 * math.pi * i / sides + rotation_z), r * math.sin(2 * math.pi * i / sides + rotation_z), t)) for i in range(sides)] for t, r in bands]
    if not rings:
        rings = [[bm.verts.new((math.cos(2 * math.pi * i / sides + rotation_z), math.sin(2 * math.pi * i / sides + rotation_z), 0)) for i in range(sides)]]
    top, bottom = bm.verts.new((0, 0, 1)), bm.verts.new((0, 0, -1))
    for i in range(sides):
        j = (i + 1) % sides
        bm.faces.new((rings[0][j], rings[0][i], bottom))
        bm.faces.new((rings[-1][i], rings[-1][j], top))
        for lo, hi in zip(rings, rings[1:]):
            bm.faces.new((lo[i], lo[j], hi[j]))
            bm.faces.new((lo[i], hi[j], hi[i]))
    for v in bm.verts:
        v.co = Vector((v.co.x * scale[0] + center[0], v.co.y * scale[1] + center[1], v.co.z * scale[2] + center[2]))
    bmesh.ops.recalc_face_normals(bm, faces=list(bm.faces))
    mesh = bpy.data.meshes.new(name)
    bm.to_mesh(mesh)
    bm.free()
    obj = bpy.data.objects.new(name, mesh)
    bpy.context.scene.collection.objects.link(obj)
    obj.data.materials.append(mat(token))
    obj.parent = root
    return obj


def beam(root, name, a, b, width, token, caps=('start', 'end'), spin=0.3926990817):
    """Square beam from `a` to `b`, spun 22.5 deg about its axis so it projects `width` along the axes AND the 45-degree
    diagonals (a plain box is 41 % wider on the diagonal; a cylinder of the same diameter is not). `caps` keeps end faces."""
    import math
    a, b = Vector(a), Vector(b)
    d = b - a
    side = width / (math.cos(spin) + math.sin(spin))
    bm = bmesh.new()
    bmesh.ops.create_cube(bm, size=1.0)
    for v in bm.verts:
        v.co = Vector((v.co.x * side, v.co.y * side, v.co.z * d.length))
    drop = [f for f in bm.faces if (f.normal.z > 0.9 and 'end' not in caps) or (f.normal.z < -0.9 and 'start' not in caps)]
    bmesh.ops.delete(bm, geom=drop, context='FACES')
    bmesh.ops.rotate(bm, cent=(0, 0, 0), matrix=__import__('mathutils').Matrix.Rotation(spin, 3, 'Z'), verts=bm.verts)
    q = Vector((0, 0, 1)).rotation_difference(d.normalized())
    bmesh.ops.rotate(bm, cent=(0, 0, 0), matrix=q.to_matrix(), verts=bm.verts)
    bmesh.ops.translate(bm, vec=(a + b) / 2, verts=bm.verts)
    bmesh.ops.triangulate(bm, faces=list(bm.faces))
    mesh = bpy.data.meshes.new(name)
    bm.to_mesh(mesh)
    bm.free()
    obj = bpy.data.objects.new(name, mesh)
    bpy.context.scene.collection.objects.link(obj)
    obj.data.materials.append(mat(token))
    obj.parent = root
    return obj
