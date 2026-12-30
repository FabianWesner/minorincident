"""Teeth must never leave the mouth, the skin round it must never show its back (a fold or a hole), and nobody smiles in anger, pain or fear: blender -b --factory-startup --python-exit-code 1 -P kit/face_check.py -- A.glb B.glb ...
Inside a build: kit.faces.check(glb) runs it in a Blender of its own and stops with a sentence.
Every finished figure plays every mood and every pair of mouth shapes. A tooth point is wrong when nothing covers it from the front and the OUTER skin of
lip, chin or beard lies close behind it: then it stands in front of the face. The lining of the mouth is told from the outer skin by looking out from
every face with the mouth shut: the lining sees nothing but mouth. A tooth counts only where a camera can see it: one that a gas mask or another part
of the figure hides from all the views SEEN is nobody's fault to look at; skin and other teeth never excuse it. Works on a file from the build and on a finished one, before or after grown. Prints the worst combinations, ends with an error when there are any."""
import itertools
import json
import struct
import sys
import bpy
import numpy as np
from mathutils import Vector
from mathutils.bvhtree import BVHTree

MOODS = ['smile:1.25,open:.25,browUp:.55', 'browDown:1.3,sneer:1.1,open:.3,smile:-.5', 'browDown:1.3,sneer:.85,open:.3,smile:-.5', 'browDown:1.25,sneer:1.25', 'browDown:1.25,sneer:1.25,open:.15,smile:-.3', 'browDown:1.2,sneer:1,open:.55,smile:-.7',
         'fear:1.05,browUp:.8,open:.42,smile:-.4', 'browUp:1.35,open:.95,fear:.3', 'fear:.9,smile:-.9,closed:.3', 'open:1.3,sneer:.75,browDown:1', 'open:.4,fear:.45,smile:-.7', 'press:.55,smile:.9', 'bare:.55,smile:-.5,sneer:.3', 'frown:1,fear:.6', 'closed:.6,sneer:.6', 'slack:1']
MOUTH = ['smile', 'open', 'sneer', 'fear', 'slack', 'closed', 'press', 'bare', 'frown']
GRIM = dict(angry='browDown:1.3,sneer:.85,open:.3,smile:-.5', pain='browDown:1.2,sneer:1,open:.55,smile:-.7', effort='browDown:1.25,sneer:1.25,open:.15,smile:-.3', scared='fear:1.3,browUp:.8,open:.42,smile:-.8', sad='fear:.9,smile:-.9,closed:.3')          # life/face.ts: nobody smiles in these
UP, RISE = 18., 3.          # % of half the mouth's width: how far its corners may lie above the middle of the upper lip in them, and above where they lie at rest
BACK, SEEN, GRID = 150., [(0, -1, 0), (.8, -1, .1), (-.8, -1, .1), (0, -1, .6), (0, -1, -.6)], .002          # mm2 of skin backs that may show over all these views, on a head whose eyes are EYES apart; where one looks from; one ray per 2 mm
EYES = .097          # m between the middles of the eyes on a usual figure: a fold is judged by its share of the face, so on a larger head it may be larger and on a child's it must be smaller
NEAR, FREE, REACH = .012, .0004, .09          # m: outer skin this close behind a tooth means the tooth is in front of it; less than FREE is not visible


def by_size(file):
    """what a mm2 at the mouth of this figure counts: by the distance of its eyes, which every built file tells; 1 for a file that does not"""
    with open(file, 'rb') as f: f.seek(12); n = struct.unpack('<I4x', f.read(8))[0]; e = json.loads(f.read(n))['scenes'][0].get('extras', {}).get('figure', {})
    e = (json.loads(e) if isinstance(e, str) else e).get('eyes'); return (EYES / float(np.linalg.norm(np.subtract(e['eyeL'][0], e['eyeR'][0])))) ** 2 if e else 1.


def points(o, w, nod=0.):
    """rest points of one mesh plus the weighted shapes, in world space, with the head bent by nod (radians) as far as each point hangs on it"""
    n = len(o.data.vertices); co = np.zeros(n * 3); o.data.vertices.foreach_get('co', co); K = o.data.shape_keys; out = co.copy()
    for k, v in w.items():
        if K and k in K.key_blocks: a = np.zeros(n * 3); K.key_blocks[k].data.foreach_get('co', a); out += v * (a - co)
    M = np.array(o.matrix_world); P = out.reshape(-1, 3) @ M[:3, :3].T + M[:3, 3]
    if nod:
        h, c = head_share(o); s, t = np.sin(nod), np.cos(nod); Q = P - c; Q = np.c_[Q[:, 0], Q[:, 1] * t - Q[:, 2] * s, Q[:, 1] * s + Q[:, 2] * t] + c; P = P + h[:, None] * (Q - P)
    return P


SHARE = {}
def head_share(o):
    if o.name not in SHARE:
        rig = next(m.object for m in o.modifiers if m.type == 'ARMATURE'); g = {x.index for x in o.vertex_groups if not x.name.startswith(('neck', 'chest', 'spine', 'torso', 'hip', 'clavicle', 'arm'))}
        SHARE[o.name] = np.array([sum(q.weight for q in v.groups if q.group in g) for v in o.data.vertices]), np.array(rig.matrix_world @ rig.data.bones['head'].head_local)
    return SHARE[o.name]


def collect(skins, w, nod=0.):
    V, F, hair = [], [], []
    for o, f, h in skins: k = sum(map(len, V)); V.append(points(o, w, nod)); F += [tuple(i + k for i in p) for p in f]; hair += h
    return V, F, hair


def loose_teeth(o):
    """a figure whose teeth share the skin's material: small, thick loose pieces of the face mesh (lashes and brows are longer or have fewer points)"""
    P = points(o, {}); at, up = {}, []; ids = [at.setdefault(tuple(p), len(at)) for p in P.round(5)]; up = list(range(len(at)))
    def top(a):
        while up[a] != a: up[a] = up[up[a]]; a = up[a]
        return a
    for p in o.data.polygons:
        r = [top(ids[v]) for v in p.vertices]
        for x in r[1:]: up[top(x)] = top(r[0])
    groups = {}; [groups.setdefault(top(k), []).append(v) for v, k in enumerate(ids)]; own = {v for g in groups.values() if 40 <= len(g) <= 100 and np.ptp(P[g], axis=0).max() < .05 for v in g}
    return [p for p in o.data.polygons if p.vertices[0] in own]



def packed_teeth(o, tag):
    """a finished file, where cloth, leather and teeth are one material: the class at the corner tells them apart (kit/surface.py, 7 is teeth)"""
    if '_SURFACE' not in o.data.attributes: return []
    q = np.zeros(len(o.data.vertices) * 2); o.data.attributes['_SURFACE'].data.foreach_get('vector', q); own = q[::2].round().astype(int) % 16 == 7
    return [p for p in o.data.polygons if tag[p.material_index].split('.')[0] == 'figure' and own[p.vertices[0]]]


def backs(P, F, skin, mid, half):
    """mm2 round the mouth where one looks at the back of the skin, added up over the views SEEN: a fold that lies over its neighbour, or a hole into the head; down to the neck, where the face's mesh is sewn to the body.
    skin: how many of the faces F, from the first, are skin; the rest (teeth, eyes, tongue) only covers. half: half the width of the teeth"""
    tree = BVHTree.FromPolygons([Vector(p) for p in P], F); r = np.arange(-2.6 * half, 2.6 * half, GRID); low = np.arange(-5 * half, 2.6 * half, GRID); n = 0
    for d in SEEN:
        d = Vector(d).normalized(); side = d.cross(Vector((0, 0, 1))).normalized(); up = side.cross(d); at = Vector(mid) + d * 1.5          # from outside the body: nearer, a look from below at a bent head would start in the chest
        for x in r:
            for y in low:
                p, k, f, _ = tree.ray_cast(at + side * x + up * y, -d, 1.7)
                n += p is not None and f < skin and k.dot(d) < -.08 and abs(p.x - mid[0]) < 1.9 * half and -4.5 * half < p.z - mid[2] < 1.2 * half
    return n * GRID * GRID * 1e6


def lip_edge(P, F, lining, hair, mid, half, rest):
    """where the lining of the mouth meets the outer skin: -> points of the two corners, points in the middle of the upper lip. P = with the mouth shut, rest = as it rests: lips that rest apart are told by that, for shut they may overlap"""
    at = {}; ids = [at.setdefault(tuple(p), len(at)) for p in P.round(5)]; a, b = {ids[v] for i in lining for v in F[i]}, {ids[v] for i, f in enumerate(F) if i not in lining and not hair[i] for v in f}
    E = np.array([v for v, k in enumerate(ids) if k in a and k in b and abs(P[v, 0] - mid[0]) < 2.2 * half and abs(P[v, 2] - mid[2]) < 1.5 * half and P[v, 1] < mid[1] + 1.5 * half]); on = {ids[v] for v in E}; near = {}          # only the closed line of the lips: stray places further down also touch lining and skin
    for f in F:
        q = [ids[v] for v in f if ids[v] in on]; [near.setdefault(i, set()).update(q) for i in q]
    left, best = set(on), set()
    while left:
        ring = [left.pop()]
        for i in ring: new = near.get(i, set()) & left; left -= new; ring += new
        best = max(best, set(ring), key=len)
    E = np.array([v for v in E if ids[v] in best]); x = P[E, 0] - mid[0]; w = np.abs(x).max()
    m = E[np.abs(x) < .25 * w]; z = rest[m, 2]; Q = rest if np.ptp(z) > .3 * half else P; return [E[x > .93 * x.max()], E[x < .93 * x.min()]], m[Q[m, 2] >= np.median(Q[m, 2])], w


def smirk(skins, edge, w):
    """how far the corners of the mouth lie above the middle of the upper lip, % of half its width"""
    P = np.concatenate(collect(skins, w)[0]); (l, r), m, half = edge; return ((P[l, 2].mean() + P[r, 2].mean()) / 2 - P[m, 2].mean()) / half * 100


def in_sight(tree, p, nod):
    """is the point open to one of the views SEEN, which bend with the head? tree = all of the figure but skin, hair and teeth"""
    m, n = np.sin(nod), np.cos(nod); at = Vector(p)
    for x, y, z in SEEN:
        d = Vector((x, y * n - z * m, y * m + z * n)).normalized()
        if tree.ray_cast(at + d * 2e-4, d, 1.5)[0] is None: return True
    return False


def check(file):
    """-> [(how far in metres, points, the combination)]"""
    bpy.ops.wm.read_factory_settings(use_empty=True); SHARE.clear(); bpy.ops.import_scene.gltf(filepath=file); skins, teeth, names = [], [], set()
    for o in [o for o in bpy.data.objects if o.type == 'MESH' and o.data.shape_keys]:
        names |= {k.name for k in o.data.shape_keys.key_blocks}; tag = [(m.name if m else '') for m in o.data.materials]; T = [p for p in o.data.polygons if 'teeth' in tag[p.material_index]] or packed_teeth(o, tag)
        if not T and not {'teeth', 'figure'} & {m.name for m in bpy.data.materials} and o.name == 'face': T = loose_teeth(o); print('TEETH', len(T), 'triangles of loose teeth')
        own = {p.index for p in T}; Q = [p for p in o.data.polygons if p.index not in own and tag[p.material_index].split('.')[0] in ('skin', 'skin_body', 'skin_head', 'skin_face', 'hair_solid')]
        if T: teeth.append((o, np.array([p.vertices for p in T])))
        if Q: skins.append((o, [tuple(p.vertices) for p in Q], [tag[p.material_index].startswith('hair') for p in Q]))
    assert teeth and skins, f'{file}: no teeth or skin found: {[(o.name, [m.name for m in o.data.materials]) for o in bpy.data.objects if o.type == "MESH"]}'
    pose = {'closed': 1.} if 'closed' in names else {}; V, F, hair = collect(skins, pose); P = np.concatenate(V); known = {o for o, _, _ in skins}; still = [o for o in bpy.data.objects if o.type == 'MESH' and o not in known and any(m and m.name == 'figure' for m in o.data.materials)]; Pa, Fa = list(P), [f for f, h in zip(F, hair) if not h]          # in a finished file the skin that never moves is a mesh of its own: it closes the head
    for o in still: k = len(Pa); Pa += list(points(o, {})); Fa += [tuple(i + k for i in p.vertices) for p in o.data.polygons if o.data.materials[p.material_index].name.split('.')[0] == 'skin']
    lid = [(np.array([p.vertices for p in o.data.polygons if len(p.vertices) == 3 and not o.data.materials[p.material_index].name.startswith(('skin', 'hair', 'eye', 'cornea', 'teeth'))], int).reshape(-1, 3), points(o, {})) for o in bpy.data.objects if o.type == 'MESH' and o not in known and len(o.data.materials) and all(o.data.materials)]          # cloth and hats, before (own materials) and after they become one
    tree = BVHTree.FromPolygons([Vector(p) for p in Pa], Fa);          # a beard also hides the chin from view, so hair does not count here
    mid = np.mean([points(o, pose)[f].reshape(-1, 3).mean(0) for o, f in teeth], 0); lining = set(); torn = []
    at0 = {o: points(o, {}) for o, _ in teeth}; face = np.mean([at0[o][f].reshape(-1, 3).mean(0) for o, f in teeth], 0); half = np.ptp(np.concatenate([at0[o][f].reshape(-1, 3) for o, f in teeth])[:, 0]) / 2; bare = [(o, [f for f, h in zip(L, H) if not h], []) for o, L, H in skins]; cover = [(o, [tuple(p.vertices) for p in o.data.polygons if tuple(p.vertices) not in set(L)], []) for o, L, _ in bare]; own = {o for o, _, _ in bare}; cover += [(o, [tuple(p.vertices) for p in o.data.polygons], []) for o in bpy.data.objects if o.type == 'MESH' and o not in own and any(m.type == 'ARMATURE' for m in o.modifiers)]
    biting = {o: {tuple(sorted(t)) for t in f.tolist()} for o, f in teeth}; hides = [(o, [p for p in L if tuple(sorted(p)) not in biting.get(o, ())], []) for o, L, _ in cover]; masked = 0
    rays = [Vector(d).normalized() for d in np.random.default_rng(1).normal(size=(160, 3))]
    for f, Q in lid:                                       # below a hat the skull is cut open: without the hat the hollow of a big mouth looks out through that hole and is not known as a hollow. Only what lies above the mouth counts, no collar and no strap at the chin
        f = f[(Q[f][:, :, 2] > mid[2] + half).all(1)]; k = len(Pa); Pa += list(Q); Fa += [tuple(int(i) + k for i in t) for t in f]
    shut = BVHTree.FromPolygons([Vector(p) for p in Pa], Fa)
    for i, p in enumerate(F):
        if hair[i]: continue
        q = P[list(p)]; c = q.mean(0)
        if np.linalg.norm(c - mid) > REACH: continue
        n = Vector(np.cross(q[1] - q[0], q[2] - q[0])).normalized(); up = [r for r in rays if r.dot(n) > .2]
        if n.length and np.mean([shut.ray_cast(Vector(c) + n * 2e-4, r, .5)[0] is None for r in up]) < .2: lining.add(i)
    edge = lip_edge(P, F, lining, hair, mid, half, np.concatenate(collect(skins, {})[0])); read = lambda s: {n: float(v) for n, v in (p.split(':') for p in s.split(','))}; line = {n: smirk(skins, edge, read(s)) for n, s in dict(rest='none:0', happy=MOODS[0], **GRIM).items()}
    print('MOUTH', file.split('/')[-1], {n: round(v) for n, v in line.items()})
    grin = [(v, f'{n}: the mouth smiles') for n, v in line.items() if n in GRIM and (v > UP or v > line['rest'] + RISE)]; print('SMILE', file.split('/')[-1], len(grin), 'grim faces that smile', [(round(v), s) for v, s in grin])
    if '--mouth' in sys.argv: return grin
    has = [n for n in MOUTH if n in names]; sets = ['none:0', *[f'{n}:1' for n in has], *MOODS, *[f'{a}:{x},{b}:{x}' for a, b in itertools.combinations(has, 2) for x in (.5, 1)]]; found = []; size = by_size(file); most = 0.
    for s, nod in [*((s, 0.) for s in sets), *((s, a) for s in ['none:0', *MOODS] for a in (-.6, -.3, .3, .6))]:
        w = {n: float(v) for n, v in (p.split(':') for p in s.split(','))}
        if sum(w.get(n, 0) for n in ('closed', 'press', 'bare', 'frown')) > 1 or sum(w.get(n, 0) for n in ('closed', 'press', 'frown')) * w.get('sneer', 0) > .5 or not set(w) - {'none'} <= names: continue
        V, F, _ = collect([*bare, *cover], w, nod); Q = np.concatenate(V); h, c = head_share(teeth[0][0]); m, n = np.sin(nod), np.cos(nod); Q = Q - c; Q = np.c_[Q[:, 0], Q[:, 1] * n + Q[:, 2] * m, Q[:, 2] * n - Q[:, 1] * m] + c          # one looks along with the bent head
        b = backs(Q, F, sum(len(L) for _, L, _ in bare), face, half) * size; most = max(most, b); torn += [(b, s + (f' head bent {nod:+}' if nod else ''))] if b > BACK else []
        V, F, _ = collect(skins, w, nod)
        tree = BVHTree.FromPolygons([Vector(p) for p in np.concatenate(V)], F); out = []; Vh, Fh, _ = collect(hides, w, nod); veil = BVHTree.FromPolygons([Vector(p) for p in np.concatenate(Vh)], Fh) if Fh else None
        for o, f in teeth:
            P = points(o, w, nod); P = P[f]; P = np.concatenate([P.mean(1), P.reshape(-1, 3)])
            for p in np.unique(P.round(5), axis=0):
                p = Vector(p); front = tree.ray_cast(p, Vector((0, -1, 0)), .3); back = tree.ray_cast(p, Vector((0, 1, 0)), NEAR)
                if front[0] is None and back[0] is not None and back[2] not in lining and back[1].y < -.55 and back[3] > FREE:
                    if veil is None or in_sight(veil, p, nod): out.append(back[3])
                    else: masked += 1
        if out: found.append((max(out), len(out), s + (f' head bent {nod:+}' if nod else '')))
    print('TEETH', file.split('/')[-1], len(sets) + 4 * len(MOODS) + 4, 'combinations,', len(found), 'with teeth outside', [(round(d * 1000, 1), n, s) for d, n, s in sorted(found, reverse=True)[:6]], f'{masked} points outside, but hidden from every view by another part of the figure' if masked else '')
    print('SKIN', file.split('/')[-1], len(torn), 'combinations show the back of the skin at the mouth', [(round(b), s) for b, s in sorted(torn, reverse=True)[:6]], f'most {most:.0f} of {BACK:.0f}, before the size of the head {most / size:.0f}')
    return found + torn + grin


if __name__ == '__main__': sys.exit(1 if sum([len(check(f)) for f in sys.argv[sys.argv.index('--') + 1:] if f[0] != '-']) else 0)
