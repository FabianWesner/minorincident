"""The bridge crash site where L9 ends and L10 begins (PO 2026-12-17): one gully definition for D-CROSSING and D-CURE.

Both districts share the global frame (origin [0, 0]); src/content/districts/crossingCrash.ts holds the same numbers and
tests/levels/L10/crash-continuity.test.ts pins both generated layouts to them. The sim ground stays flat: the gully is visual
terrain (banks and floor), and each district boxes it in with a collider.
"""
import bpy
from mathutils import Vector

# Centre x=516, 16 m gap, floor 5.5 m down, 8 m wide; it tapers out to ground level at z=+-90. CCW polygon.
GULLY_X, GULLY_HALF, GULLY_DEPTH, GULLY_FLOOR, GULLY_LEN = 516.0, 8.0, 5.5, 4.0, 90.0
GULLY_HOLE = [[GULLY_X-GULLY_HALF, -GULLY_LEN], [GULLY_X+GULLY_HALF, -GULLY_LEN], [GULLY_X+GULLY_HALF, GULLY_LEN], [GULLY_X-GULLY_HALF, GULLY_LEN]]


def gully(l, material, chunk_rows):
    """Banks and floor of the gully as terrain-chunk meshes. `chunk_rows` gives (chunk id, origin x, origin z) for the z<0 and the
    z>=0 halves (the two terrain chunks the gully crosses)."""
    stations = [-GULLY_LEN+5*i for i in range(int(2*GULLY_LEN/5)+1)]

    def depth(z):
        t = max(0, min(1, (GULLY_LEN-abs(z))/50)); return GULLY_DEPTH*t*t*(3-2*t)
    ring = lambda z: [(GULLY_X-GULLY_HALF, 0), (GULLY_X-GULLY_FLOOR, -depth(z)), (GULLY_X+GULLY_FLOOR, -depth(z)), (GULLY_X+GULLY_HALF, 0)]
    for (z0, z1), (cid, ox, oz) in zip([(-GULLY_LEN, 0), (0, GULLY_LEN)], chunk_rows):
        zs = [z for z in stations if z0 <= z <= z1]
        for part, token in (('bank-w', 'trouser'), ('floor', 'leatherEdge'), ('bank-e', 'trouser')):   # look-l9b: the gully banks share the dark dry pan
            verts = []; faces = []
            for z in zs:
                r = ring(z); a, b = {'bank-w': (0, 1), 'floor': (1, 2), 'bank-e': (2, 3)}[part]
                for x, h in (r[a], r[b]): verts.append((x-ox, -(z-oz), h))
            for i in range(len(zs)-1):
                q = [2*i, 2*i+1, 2*i+3, 2*i+2]
                n = (Vector(verts[q[1]])-Vector(verts[q[0]])).cross(Vector(verts[q[3]])-Vector(verts[q[0]]))
                faces.append(tuple(q) if n.z >= 0 else tuple(reversed(q)))
            mesh = bpy.data.meshes.new('gully-'+part); mesh.from_pydata(verts, [], faces); mesh.update()
            obj = bpy.data.objects.new(cid, mesh); bpy.context.collection.objects.link(obj)
            obj.location = (ox, -oz, 0); mesh.materials.append(material(token))
            obj['terrainChunk'] = cid; obj['chunkOrigin'] = [ox, oz]; l.layers[0].append(obj)
