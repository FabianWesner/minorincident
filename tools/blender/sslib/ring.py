"""A flat closed ring in the YZ plane, facing +X: the mark of hospitals and relief tents."""

import math


def ring(radius, thick, count, width=0.34):
    """Vertices and faces round the origin; `width` is the share of the radius that is drawn."""
    verts, faces = [], []
    for i in range(count):
        a = 2 * math.pi * i / count
        for r in (radius, radius * (1 - width)):
            for x in (thick / 2, -thick / 2):
                verts.append((x, r * math.cos(a), r * math.sin(a)))
    for i in range(count):
        # Outer front, outer back, inner front, inner back; here and one step on.
        a, b, c, d = (4 * i + k for k in range(4))
        e, f, g, h = (4 * ((i + 1) % count) + k for k in range(4))
        faces += [(a, e, g, c), (b, d, h, f), (a, b, f, e), (c, g, h, d)]
    return verts, faces


def mark(center, diameter, depth, axis='X', count=16):
    """Place the relief ring on a panel perpendicular to the given axis."""
    verts, faces = ring(diameter / 2, depth, count)
    if depth == 0:
        # Printed face only, with the same winding as the front of the relief.
        verts = verts[::2]
        faces = [tuple(i // 2 for i in face) for face in faces[::4]]
    order = {'X': (0, 1, 2), 'Y': (2, 0, 1), 'Z': (1, 2, 0)}[axis]
    return [tuple(c + v[i] for c, i in zip(center, order)) for v in verts], faces


def badge(center, diameter, depth, axis='X', count=16):
    """Unpainted mesh for standalone builders with their own material and pivot setup."""
    import bpy
    data = bpy.data.meshes.new('medical ring')
    verts, faces = mark(center, diameter, depth, axis, count)
    data.from_pydata(verts, [], faces)
    data.update()
    obj = bpy.data.objects.new(data.name, data)
    bpy.context.collection.objects.link(obj)
    return obj
