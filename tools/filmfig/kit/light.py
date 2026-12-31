"""The light version of a finished figure, for a crowd: one mesh, one material, the skeleton of the full file untouched.
blender -b --factory-startup -P kit/light.py -- FULL.glb OUT.glb [small] 
Made from the finished file, so a changed rule here needs no build of the figure. Body and clothes are melted into one skin (lod.shell) and reduced; the head is the full one with fewer triangles; the hair is the full one's locks with fewer rows and columns, on a small tile of the same strand sheet, coloured by COLOR_0; cords and laces are pieces of their own.
_SURFACE says what a corner is and which area of a palette (kit/areas.py), as in the full file. Eyes are balls of their own, painted, so that they still look around; a few face shapes come along by name."""
import bisect, heapq, os, sys, tempfile
from pathlib import Path
import bmesh, bpy, numpy as np
from mathutils import Vector
from mathutils.bvhtree import BVHTree
from mathutils.kdtree import KDTree
sys.dont_write_bytecode = True; sys.path.insert(0, str(Path(__file__).resolve().parents[1]))
from kit import bake as K, lod
from kit.glbio import Glb
from kit import areas
from kit.surface import CLASSES

WIDE, HIGH, EYE = 768, 448, 56                               # pixels of the one picture, and in it x, y, width (height): clothes and body, head, a tile of the strand sheet, the painted eye
CLOTH, HEAD, TILE, SPOT = (0, 0, 448), (456, 0, 304), (456, 308, 304, 76), (456, 388)
PLAIN = (528, 400, 24)                                       # white: pieces whose colour is in COLOR_0 alone
BODY, FACE, MOUTH, HAIRS = 3400, 1500, 150, 3400             # triangles, at most
BAG = 520, 220                                               # and a bag that can be lost, large and small version
FINE = .0015                                                 # metres: a row of a lock that changes its shape by less is left out
SOFT = .25                                                   # small bodies: so much of the light on a lock is that of the whole head of hair
DEEP = .5                                                    # small bodies: the shell under the hair lies under this share of the locks
WIDER = 1.15                                                 # small bodies: the remaining locks are this much wider
STRANDS, SHEET = Path(os.environ.get('MI_PIXAR', Path.home() / 'Workspace/mi-pixar')) / 'shared/strands_color.webp', .75      # the strands every full figure shares; right of this share of its width are cut-out hairs
RAYS = [np.array([np.cos(t) * np.sin(p), np.sin(t) * np.sin(p), np.cos(p)]) for i in range(24) for p, t in [(np.arccos(1 - 2 * (i + .5) / 24), np.pi * (1 + 5 ** .5) * i)]]
SHAPES = ['blinkL', 'blinkR', 'lookDown', 'open', 'closed', 'browDown', 'browUp', 'bare', 'fear']; LEAST = .004      # metres: a shape that moves less is left out
GAME = lambda P: np.stack([P[:, 0], P[:, 2], -P[:, 1]], 1)   # Blender -> glTF
TRUNK = ('hip', 'spine', 'chest', 'torso', 'neck')
AREA = dict(skin=16, hair=32)          # 16 * area, for the materials that are one area
SKIN, HAIR, EYES, GLOW = (CLASSES.index(c) for c in ('skin', 'hair', 'eye', 'emissive'))


def take(o):
    """places, normals, joints with weights, and the moves of the face shapes, from one imported mesh"""
    me = o.data; n = len(me.vertices); P = np.zeros(n * 3); N = np.zeros(n * 3); me.vertices.foreach_get('co', P); me.vertices.foreach_get('normal', N); names = [g.name for g in o.vertex_groups]; D = {}
    if me.shape_keys:
        rest = np.zeros(n * 3); me.shape_keys.key_blocks[0].data.foreach_get('co', rest)
        for k in me.shape_keys.key_blocks[1:]:
            if k.name in SHAPES: q = np.zeros(n * 3); k.data.foreach_get('co', q); D[k.name] = (q - rest).reshape(-1, 3)
    return dict(P=P.reshape(-1, 3), N=N.reshape(-1, 3), W=[{names[g.group]: g.weight for g in v.groups if g.weight > 0} for v in me.vertices], D=D)


def ball(P):
    """centre and radius of the sphere through points"""
    x = np.linalg.lstsq(np.c_[2 * P, np.ones(len(P))], (P ** 2).sum(1), rcond=None)[0]; return x[:3], float(np.sqrt(x[3] + x[:3] @ x[:3]))


def linear(h): c = np.array([int(h[i:i + 2], 16) for i in (1, 3, 5)]) / 255; return np.where(c < .04045, c / 12.92, ((c + .055) / 1.055) ** 2.4)
def srgb(c): c = np.clip(c, 0, 1); return np.where(c < .0031308, c * 12.92, 1.055 * c ** (1 / 2.4) - .055)


def painted(x):
    """the eye from the front, the angle from its axis grows evenly to a right angle at the rim: white, dark ring, iris, pupil, one light"""
    n = EYE * 4; v, u = np.mgrid[0:n, 0:n]; u, v = (u + .5) / n * 2 - 1, (v + .5) / n * 2 - 1; r = np.hypot(u, v); rho = np.sin(np.clip(r, 0, 1) * np.pi / 2); iris, hole = x.get('iris', .5), min(x.get('pupil', .42) * 1.25, .8); t = lambda a, b, y: np.clip((y - a) / (b - a), 0, 1)[..., None]; glow = x.get('glow', 0)
    c = linear(x.get('white', '#f3efec')) * [.95, .93, .91] * (.3 if glow else 1.); c = c * (1 - .35 * t(.8, 1., rho)); own = linear(x.get('irisColor', '#7a4a22')); k = t(0, iris, rho); I = own * (.5 + .6 * k) * (1 + .25 * glow); I = I * (1 - .75 * t(iris * .82, iris, rho)); I = I * t(iris * hole * .9, iris * hole * 1.1, rho)
    c = c + (I - c) * t(iris * 1.05, iris * .95, rho); s = iris * .28; d = np.hypot(np.sin(np.clip(r, 0, 1) * np.pi / 2) * u / np.maximum(r, 1e-6) + iris * .34, np.sin(np.clip(r, 0, 1) * np.pi / 2) * v / np.maximum(r, 1e-6) - iris * .40)
    if not glow: c = c + (.95 - c) * (1 - t(s * .8, s * 1.1, d))
    return srgb(c).reshape(EYE, 4, EYE, 4, 3).mean((1, 3))


def eyeball(c, r, turn, seg=14, rings=(24, 48, 78, 125)):
    """a closed ball looking forward, turned outwards by `turn`; its picture is laid on from the front"""
    a = np.arange(seg) * 2 * np.pi / seg; Q = [[0, 0, 1.]] + [[np.sin(t) * np.cos(x), np.sin(t) * np.sin(x), np.cos(t)] for t in np.radians(rings) for x in a] + [[0, 0, -1.]]; Q = np.array(Q)      # x right, y up, z forward
    F = [(0, 1 + i, 1 + (i + 1) % seg) for i in range(seg)]
    for j in range(len(rings) - 1): b = 1 + j * seg; F += [f for i in range(seg) for k in [(i + 1) % seg] for f in ((b + i, b + seg + i, b + seg + k), (b + i, b + seg + k, b + k))]
    b = 1 + (len(rings) - 1) * seg; F += [(b + i, len(Q) - 1, b + (i + 1) % seg) for i in range(seg)]
    th = np.arccos(np.clip(Q[:, 2], -1, 1)) / (np.pi / 2); k = np.minimum(th, .97) / np.maximum(np.hypot(Q[:, 0], Q[:, 1]), 1e-9); uv = np.stack([Q[:, 0] * k, Q[:, 1] * k], 1); uv = (np.array(SPOT) + EYE / 2 + uv * (EYE / 2 - 2)) / (WIDE, HIGH); uv[-1] = uv[-2]
    s, co = np.sin(turn), np.cos(turn); N = np.stack([Q[:, 0] * co + Q[:, 2] * s, Q[:, 2] * -co + Q[:, 0] * s, Q[:, 1]], 1); return c + N * r, N, uv, np.array(F)


def spread(full, coat, J):
    """arms and legs a little apart, so that they do not melt into the trunk: a turn for each joint. Under a skirt the legs stay as they are"""
    N = full.j['nodes']; kids = {n['name']: [N[c]['name'] for c in n.get('children', [])] for n in N if 'name' in n}; T = {n: np.eye(4) for n in full.names()}; B = lambda p: np.array([p[0], -p[2], p[1]]); below = lambda n: [n] + [x for c in kids.get(n, []) for x in below(c)]
    # A detached coat leaves room to spread the legs, unless a skirt underneath still holds them.
    skirt = any(n.startswith('skirt') and not (coat and n.startswith('skirtcoat')) for n in T)
    for top, deg in (('armL', -42), ('armR', 42), *(() if skirt else (('legL', -20), ('legR', 20)))):
        a = np.radians(deg); c = B(J[top]); R = np.eye(4); R[0, 0] = R[2, 2] = np.cos(a); R[0, 2], R[2, 0] = np.sin(a), -np.sin(a); R[:3, 3] = c - R[:3, :3] @ c
        for n in below(top):
            if n in T: T[n] = R
    return T


def placed(W, T): return np.array([sum(x * T[j] for j, x in w.items()) / sum(w.values()) for w in W])


def nearest(kd, A, p, n, k=28, use=4):
    """source points beside p on the same side of the body and of the same stuff: a sleeve does not take the weights of the hip it hangs beside, a hem not those of the shoe"""
    L = kd.find_n(Vector(p), k); c = A['C'][next((i for _, i, _ in L if A['N'][i] @ n > .25), L[0][1])]; L = [x for x in L if A['C'][x[1]] == c]; M = [(i, d) for _, i, d in L if A['N'][i] @ n > .25][:use] or [(i, d) for _, i, d in L][:use]; return M


def together(L):
    """the points of several imported meshes as one, with the class of each point"""
    A = [take(o) for o in L]; C, Q = [], []
    for o in L:
        me = o.data; c = np.zeros(len(me.vertices), int); a = c.copy(); n = [m.name.split('_')[0].split('.')[0] for m in me.materials]; own = None
        if '_SURFACE' in me.attributes: q = np.zeros(len(c) * 2); me.attributes['_SURFACE'].data.foreach_get('vector', q); own = q.reshape(-1, 2)[:, 0].round().astype(int)
        for p in me.polygons: v = list(p.vertices); k = n[p.material_index]; c[v] = own[v] % 16 if k == 'figure' and own is not None else CLASSES.index(k) if k in CLASSES else 2; a[v] = own[v] // 16 * 16 if k == 'figure' and own is not None else AREA.get(k, 0)
        C.append(c); Q.append(a)
    return dict(P=np.concatenate([a['P'] for a in A]), N=np.concatenate([a['N'] for a in A]), W=[w for a in A for w in a['W']], C=np.concatenate(C), Q=np.concatenate(Q), D={k: np.concatenate([a['D'].get(k, np.zeros_like(a['P'])) for a in A]) for k in SHAPES if any(k in a['D'] for a in A)})


def tree(L):
    V, F = [], []
    for o in L: b = len(V); V += [tuple(v.co) for v in o.data.vertices]; F += [tuple(b + i for i in p.vertices) for p in o.data.polygons]
    return BVHTree.FromPolygons(V, F) if F else None


def plain(o, name):
    """a copy without shapes, bones and the figure's own numbers, one point where seams had made two"""
    c = o.copy(); c.data = o.data.copy(); bpy.context.scene.collection.objects.link(c); bpy.context.view_layer.objects.active = c; c.name = name
    if c.data.shape_keys: c.shape_key_clear()
    c.modifiers.clear(); c.parent = None; c.vertex_groups.clear(); [c.data.attributes.remove(c.data.attributes[n]) for n in [a.name for a in c.data.attributes] if n.startswith('_')]
    bm = bmesh.new(); bm.from_mesh(c.data); bmesh.ops.remove_doubles(bm, verts=bm.verts, dist=1e-6); bm.to_mesh(c.data); bm.free(); return c


def fewer(o, tris, weight):
    """collapses o to so many triangles; where weight is small they stay"""
    g = o.vertex_groups.new(name='less'); [g.add([i], float(w), 'REPLACE') for i, w in enumerate(weight)]
    for _ in range(3):
        n = sum(len(p.vertices) - 2 for p in o.data.polygons)
        if n <= tris * 1.03: break
        lod._mod(o, 'DECIMATE', ratio=max(tris / n, .001), vertex_group='less', vertex_group_factor=1., use_collapse_triangulate=True)
    o.vertex_groups.clear()


def painter(srcs, name, size, target, cage, raw=False):
    """bakes the pictures of srcs onto target: colour and occlusion, roughness, metal; texels no ray reached are filled from their surroundings"""
    bk = bpy.data.materials.new('bake' + name); bk.use_nodes = True; me = target.data; me.materials.clear(); me.materials.append(bk); me.polygons.foreach_set('material_index', [0] * len(me.polygons)); src = [plain(o, 'src' + name) for o in srcs]; src = K.join(src, 'SRC' + name) if len(src) > 1 else src[0]; maps = {}
    for what, col, fill in (('orm', False, (1, 0, 0)), ('color', True, (0, 0, 0))):
        im = K.image(name + what, size, col, fill); K.target([target], im, bk)
        for m in src.data.materials:
            m.use_nodes = True; nt = m.node_tree; t = next((x for x in nt.nodes if x.type == 'TEX_IMAGE' and x.image and what in x.image.name), None); e = nt.nodes.new('ShaderNodeEmission'); nt.links.new(t.outputs[0], e.inputs[0]); nt.links.new(e.outputs[0], next(x for x in nt.nodes if x.type == 'OUTPUT_MATERIAL').inputs[0])
        for x in bpy.data.objects: x.hide_render = x not in (target, src)
        K.bake('EMIT', target, [src], 8, cage, 4); maps[what] = K.pixels(im)
    ok = maps['orm'][..., 1] > .02; print('LIGHT picture', name, round(float(ok.mean()) * 100), '% covered'); bpy.data.objects.remove(src); return filled(maps, ok, size) if raw is False else (maps, ok)


def filled(maps, ok, size): pad = 512 - size; return {k: K.fill(np.pad(m, ((0, pad), (0, pad), (0, 0))), np.pad(ok, (0, pad)))[:size, :size] for k, m in maps.items()}


def strongest(weights):
    """Four joints fit on a corner."""
    best = sorted(weights.items(), key=lambda pair: -pair[1])[:4]
    total = sum(x for j, x in best)
    return [(j, x / total) for j, x in best if x > 0]


def skirt_lids(P, I, W, lid, cls):
    """Inside a skirt's cap there is no source cloth. A knee can be nearest and pull a dark point through the front.
    Use the swinging neighbours on that cap. Keep the join to the leg and the outside wall as they were."""
    inside = np.zeros(len(P), bool)
    inside[I[lid]] = True
    inside[I[~lid]] = False
    if not inside.any(): return
    hangs = np.array([sum(x for j, x in w if j.startswith('skirt')) > .5 for w in W])
    for i in np.flatnonzero(inside & ~hangs):
        if not any(j.startswith(('leg', 'shin')) for j, x in W[i]): continue
        faces = (I == i).any(1)
        if len(np.unique(cls[faces])) != 1: continue
        rim = np.unique(I[faces])
        weights = {}
        for v in rim[hangs[rim]]:
            d = max(np.linalg.norm(P[i] - P[v]), 1e-6)
            for j, x in W[v]:
                if j.startswith('skirt'): weights[j] = weights.get(j, 0) + x / d
        if weights: W[i] = strongest(weights)


def corners(o, S, cls_at, soft=1e-3, T=None, given=None, lid=None):
    """points, normals, weights and shapes for the corners of o, taken from the points of the full figure beside them"""
    me = o.data; me.calc_loop_triangles(); P = np.zeros(len(me.vertices) * 3); me.vertices.foreach_get('co', P); P = P.reshape(-1, 3); N = np.array([v.normal for v in me.vertices]); uv = np.zeros(len(me.loops) * 2); me.uv_layers.active.data.foreach_get('uv', uv); uv = uv.reshape(-1, 2); I = np.array([t.vertices for t in me.loop_triangles]); L = np.array([t.loops for t in me.loop_triangles])
    kd = KDTree(len(S['P'])); [kd.insert(p, i) for i, p in enumerate(S['P'])]; kd.balance(); W, near = [], []
    for i in np.flatnonzero(np.linalg.norm(N, axis=1) < .5): N[i] = S['N'][kd.find(Vector(P[i]))[1]]      # two faces back to back have no normal of their own
    for p, n in zip(P, N):
        M = nearest(kd, S, p, n); near.append(M); w = {}
        for i, d in M:
            for j, x in S['W'][i].items(): w[j] = w.get(j, 0) + x / (d + soft)
        W.append(strongest(w))
    if lid is not None and lid.any(): skirt_lids(P, I, W, lid, given)
    mean = lambda V, M: sum(V[i] / (d + soft) for i, d in M) / sum(1 / (d + soft) for _, d in M); D = {k: np.array([mean(V, M) for M in near]) for k, V in S['D'].items()}; P0 = P
    if T: B = placed([dict(w) for w in W], T); P = np.array([np.linalg.solve(m[:3, :3], p - m[:3, 3]) for m, p in zip(B, P)]); N = np.array([np.linalg.solve(m[:3, :3], n) for m, n in zip(B, N)])      # limbs back to rest
    else: N = np.array([mean(S['N'], M) for M in near])                                              # the roundness of the full figure
    N /= np.maximum(np.linalg.norm(N, axis=1, keepdims=True), 1e-9); FC = np.array([cls_at(M) for M in near])[I]; FC = np.where((FC[:, 0] == FC[:, 1]) | (FC[:, 0] == FC[:, 2]), FC[:, 0], FC[:, 1])
    if given is not None: FC = np.array(given, copy=True)
    if any(c % 16 == SKIN for c in FC):          # a triangle skinned to a swinging skirt is never human skin
        cloth = [i for i in range(len(S['P'])) if S['C'][i] not in (SKIN, HAIR)]
        if cloth:
            ck = KDTree(len(cloth)); [ck.insert(S['P'][i], i) for i in cloth]; ck.balance(); own = S['C'] + S['Q']
            for k, t in enumerate(I):
                if FC[k] % 16 == SKIN and any(sum(x for j, x in W[v] if j.startswith('skirt')) > .1 for v in t): FC[k] = own[ck.find(Vector(P0[t].mean(0)))[1]]
    key = np.c_[I.ravel(), np.round(uv[L.ravel()] * 1e5), FC.repeat(3)]; _, first, new = np.unique(key, axis=0, return_index=True, return_inverse=True); vi = I.ravel()[first]
    return dict(P=P[vi], N=N[vi], uv=uv[L.ravel()[first]], S=FC.repeat(3)[first], F=new.reshape(-1, 3), W=[W[i] for i in vi], D={k: m[vi] for k, m in D.items()})


def bordered(o, L, own, far):
    """cuts the triangles of o where one area of the full figure L meets the next, as the picture will show them, so that a neckline stays a line when both cloths change their colour. Returns what every triangle is: class + 16 * area"""
    top = tree(L); first = []; n = 0
    for q in L: first += [n + p.vertices[0] for p in q.data.polygons]; n += len(q.data.vertices)
    def seen(p, d): h = top.ray_cast(p + d * far, -d, 2 * far); h = h if h[0] is not None else top.find_nearest(p); return int(own[first[h[2]]])
    bm = bmesh.new(); bm.from_mesh(o.data); bm.normal_update(); side = {v: seen(v.co, v.normal) // 16 for v in bm.verts}; cuts, was = [], len(bm.faces)
    for e in bm.edges:
        u, v = e.verts
        if side[u] == side[v]: continue
        a, b = 0., 1.
        for _ in range(6): m = (a + b) / 2; a, b = (m, b) if seen(u.co.lerp(v.co, m), u.normal.lerp(v.normal, m).normalized()) // 16 == side[u] else (a, m)
        if .1 < a < .9: cuts.append((e, u, a))
    new = {bmesh.utils.edge_split(e, u, t)[1] for e, u, t in cuts}
    for f in list(bm.faces):
        c = [v for v in f.verts if v in new]
        if len(c) == 2 and len(f.verts) == 5: bmesh.utils.face_split(f, *c)
    bmesh.ops.triangulate(bm, faces=[f for f in bm.faces if len(f.verts) > 3]); bm.to_mesh(o.data); bm.free(); me = o.data; me.calc_loop_triangles(); out = []
    for t in me.loop_triangles:
        p = [me.vertices[i].co for i in t.vertices]; q = [me.vertices[i].normal for i in t.vertices]; m = sum(p, Vector()) / 3; d = sum(q, Vector()); d = d.normalized() if d.length > .3 else t.normal; c = [seen(m, d)] * 2 + [seen(m.lerp(x, .5), d) for x in p]; out.append(max(c, key=lambda k: (sum(k // 16 == y // 16 for y in c), c.count(k))))
    print('LIGHT borders between areas', len(cuts), 'cuts', len(out) - was, 'more triangles'); return np.array(out)


def components(P, F):
    """Connected pieces, treating the two copies of a seam as one."""
    _, k = np.unique(np.round(P, 5), axis=0, return_inverse=True); k = k.ravel(); q = np.arange(k.max() + 1)
    while True:
        b = q.copy(); [np.minimum.at(q, k[F[:, i]], q[k[F]].min(1)) for i in range(3)]; q = q[q]
        if (q == b).all(): return q[k]


def coattail(body, J, small):
    """Open jackets swing on two joints per column, long coats on three. Separate either
    panel so the legs can spread before remeshing. Otherwise the knees weld together
    and the shirt takes the swinging weights of the jacket across its hem."""
    if 'skirtcoat1b' not in J: return
    waist = J['skirtcoat1a'][1]
    short = 'skirtcoat1c' not in J
    # Cover the full 3 cm blend into the fixed trunk even on short columns.
    overlap = .4 * (waist - J['skirtcoat1b'][1])
    if short: overlap = max(overlap, .04)
    for o in body:
        A = together([o]); P = A['P']
        hang = np.array([sum(x for j, x in w.items() if j.startswith('skirtcoat')) for w in A['W']])
        if not (hang > .5).any(): continue
        F = np.array([p.vertices[:] for p in o.data.polygons]); piece = components(P, F)
        # Choose by hanging surface area. A small tear can have more corners than the coat.
        a, b, c = P[F].transpose(1, 0, 2)
        area = np.linalg.norm(np.cross(b - a, c - a), axis=1) * hang[F].mean(1)
        score = np.bincount(piece[F[:, 0]], area, minlength=piece.max() + 1)
        if short:
            # A rolled hem can have more swinging area than a short panel.
            # Only the panel continues up into the fitted part of the jacket.
            above = np.bincount(piece[P[:, 2] >= waist + overlap], minlength=len(score)) > 0
            if (score[above] > 0).any(): score[~above] = 0
        main = piece == score.argmax()
        # Bake pockets and bindings with the panel. Keep the shirt behind it on the body.
        same = A['Q'] == np.bincount(A['Q'][main]).argmax()
        cloth = main | (same & (hang > 0))
        # A short jacket ends beside the shirt. Take along even the differently
        # coloured trim that swings there, or its weights stay on the body.
        if short: cloth |= hang > .5
        # The trunk loses every face with a swinging corner. Where the jacket has few rows
        # that is far above the waist: the panel reaches up to the first row that stays.
        lost = cloth & (hang > .5); cut = F[main[F[:, 0]] & lost[F].any(1) & ~lost[F].all(1)]
        if len(cut): overlap = max(overlap, float(P[cut][:, :, 2].max()) - waist + .002)
        print('LIGHT panel up to', round(float(waist + overlap), 3))
        src = o.copy(); src.data = o.data.copy(); bpy.context.scene.collection.objects.link(src)
        for obj, drop in ((src, ~cloth), (o, cloth & (hang > .5))):
            bm = bmesh.new(); bm.from_mesh(obj.data)
            bmesh.ops.delete(bm, geom=[v for v in bm.verts if drop[v.index]], context='VERTS')
            bm.to_mesh(obj.data); bm.free(); obj.data.update()
        me = bpy.data.meshes.new('COAT'); panel = bpy.data.objects.new('COAT', me); bpy.context.scene.collection.objects.link(panel)
        me.from_pydata(P[main].tolist(), [], np.searchsorted(np.flatnonzero(main), F[main[F[:, 0]]]).tolist())
        bm = bmesh.new(); bm.from_mesh(me); bmesh.ops.remove_doubles(bm, verts=bm.verts, dist=1e-6)
        # Close small tears left by the missing trim, never the outer boundary.
        bmesh.ops.holes_fill(bm, edges=[e for e in bm.edges if e.is_boundary], sides=16)
        bmesh.ops.bisect_plane(bm, geom=list(bm.verts) + list(bm.edges) + list(bm.faces), plane_co=(0, 0, waist + overlap), plane_no=(0, 0, 1), clear_outer=True)
        bmesh.ops.triangulate(bm, faces=list(bm.faces)); bm.to_mesh(me); bm.free()
        fewer(panel, 100 if small else 240, np.ones(len(me.vertices)))
        C = together([src]); creased(panel, C, J); K.unwrap(panel, 80)
        print('LIGHT coat', len(panel.data.polygons), 'triangles')
        return src, panel, C


def creased(o, S, J):
    """points round a skirt at the height of its middle joints. It is straight there at rest, so that the reduction takes them all away; over a lifted knee it bends just there, and without them it cuts the corner and lies in the thigh (mia, running)"""
    kinds = sorted({n.rstrip('b').rstrip('0123456789') for n in J if n.startswith('skirt') and n.endswith('b')})          # a coat over a skirt: each at its own height
    if not kinds: return
    kd = KDTree(len(S['P'])); [kd.insert(p, i) for i, p in enumerate(S['P'])]; kd.balance(); bm = bmesh.new(); bm.from_mesh(o.data)
    for kind in kinds:
        own = lambda j: j[:-1].rstrip('0123456789') == kind; z = float(np.mean([J[n][1] for n in J if n.endswith('b') and own(n)])); n = len(bm.faces); on = {v for v in bm.verts if sum(x for j, x in S['W'][kd.find(v.co)[1]].items() if own(j)) > .5}
        f = [f for f in bm.faces if any(v in on for v in f.verts) and min(v.co.z for v in f.verts) < z < max(v.co.z for v in f.verts) and abs(f.normal.z) < .7]
        bmesh.ops.bisect_plane(bm, geom=f + list({e for q in f for e in q.edges}) + list({v for q in f for v in q.verts}), dist=.004, plane_co=(0, 0, z), plane_no=(0, 0, 1)); bmesh.ops.triangulate(bm, faces=[f for f in bm.faces if len(f.verts) > 3]); print('LIGHT', kind, 'creased at', round(z, 3), len(bm.faces) - n, 'more triangles')
    bm.to_mesh(o.data); bm.free(); o.data.update()


def kneed(o, S, J, T):
    """rings round a trouser knee: straight cloth at rest loses its rows in decimation, and at a bent knee long triangles cut the corner and expose the leg behind or inside"""
    kd = KDTree(len(S['P'])); [kd.insert(p, i) for i, p in enumerate(S['P'])]; kd.balance(); cloth = np.array(S['Q']) // 16 == areas.NAMES.index('bottom'); bm = bmesh.new(); bm.from_mesh(o.data); n = len(bm.faces)
    for k in 'LR':
        if 'shin' + k not in J or 'leg' + k not in J: continue
        shin = np.array([w.get('shin' + k, 0) for w in S['W']]); leg = np.array([w.get('leg' + k, 0) for w in S['W']]); mine = cloth & (shin + leg > .5)
        if mine.sum() < 50 or shin[mine].max() < .2 or leg[mine].max() < .2: continue
        knee = (T['shin' + k] @ [J['shin' + k][0], -J['shin' + k][2], J['shin' + k][1], 1.])[:3]
        hip = (T['leg' + k] @ [J['leg' + k][0], -J['leg' + k][2], J['leg' + k][1], 1.])[:3]
        seg = float(np.linalg.norm(hip - knee)); up = (hip - knee) / max(seg, 1e-6); s = (S['P'] - knee) @ up
        hem = float(s[mine].min()); top = float(np.quantile(s[mine & (shin > .04)], .98)); bot = float(np.quantile(s[mine & (leg > .04)], .02))
        long_leg = bot > hem + .01; low = max(hem, bot); cuts = ((top + low) / 2,) if long_leg else (top, (top + low) / 2)
        up_v, knee_v = Vector(up), Vector(knee)
        for h in cuts:
            if h - hem < .01: continue
            on = {v for v in bm.verts if mine[kd.find(v.co)[1]]}
            f = [f for f in bm.faces if any(v in on for v in f.verts) and min((v.co - knee_v).dot(up_v) for v in f.verts) < h < max((v.co - knee_v).dot(up_v) for v in f.verts) and abs(f.normal.dot(up_v)) < .7]
            if not f or (long_leg and np.median([max((v.co - knee_v).dot(up_v) for v in q.verts) - min((v.co - knee_v).dot(up_v) for v in q.verts) for q in f]) < .5 * seg): continue
            bmesh.ops.bisect_plane(bm, geom=f + list({e for q in f for e in q.edges}) + list({v for q in f for v in q.verts}), dist=.004, plane_co=knee_v + up_v * h, plane_no=up_v); bmesh.ops.triangulate(bm, faces=[f for f in bm.faces if len(f.verts) > 3])
        print('LIGHT leg', k, 'kneed at', round(top, 3), 'low', round(low, 3), 'hem', round(hem, 3))
    print('LIGHT kneed', len(bm.faces) - n, 'more triangles'); bm.to_mesh(o.data); bm.free(); o.data.update()


def lids(o, L, S, cls, far):
    """the melted skin closes every open end: under a skirt, in a wide sleeve lies a lid that the full figure does not have, and it would take the skin of the leg beside it. (what every triangle is, class + 16 * area, with lids as the cloth they close; which are lids: far from everything the full figure has and either looking down or taking skin (e.g. a rolled or torn sleeve cuff), for the web between the edges of an open coat stands upright and keeps the cloth colours behind it, or skin that hangs on a skirt)"""
    top = tree(L); own = S['C'] + S['Q']; me = o.data; me.calc_loop_triangles(); kd, soft = KDTree(len(S['P'])), KDTree(len(S['P'])); lid = np.zeros(len(me.loop_triangles), bool); new = np.zeros(len(lid), int) if cls is None else np.array(cls)
    for i, p in enumerate(S['P']): kd.insert(p, i); S['C'][i] in (SKIN, HAIR) or soft.insert(p, i)
    kd.balance(); soft.balance(); hangs = lambda i: sum(x for j, x in S['W'][i].items() if j.startswith('skirt')) > .5
    for k, t in enumerate(me.loop_triangles):
        near = nearest(kd, S, t.center, t.normal)[0][0]
        if cls is None: c = [own[nearest(kd, S, me.vertices[i].co, me.corner_normals[l].vector)[0][0]] for i, l in zip(t.vertices, t.loops)]; new[k] = c[0] if c[0] in c[1:] else c[1]          # a file without areas: as corners() does it
        to = soft.find(t.center)[1]
        if to is not None and (top.find_nearest(t.center)[3] > far and (t.normal.z < -.4 or new[k] % 16 == SKIN) or new[k] % 16 == SKIN and (hangs(near) or t.normal.z < -.8 and hangs(to))): new[k] = own[to]; lid[k] = True
    print('LIGHT lids', int(lid.sum()), 'triangles', round(sum(t.area for t, c in zip(me.loop_triangles, lid) if c) * 1e4), 'cm2'); return (new, lid) if lid.any() else (cls, lid)


def shaded(px, o, lid, cls):
    """the lids in the picture: the cloth they close, as dark as the inside of a skirt"""
    h, w = px.shape[:2]; me = o.data; uv = me.uv_layers.active.data; T = np.array([[uv[i].uv[:] for i in t.loops] for t in me.loop_triangles]) * [w, h] - .5; mid = np.clip(np.round(T.mean(1)).astype(int), 0, [w - 1, h - 1]); at = px[mid[:, 1], mid[:, 0], :3].copy()
    for t, c in zip(T[lid], cls[lid]):
        a, b = np.maximum(np.floor(t.min(0) - 2), 0).astype(int), np.minimum(np.ceil(t.max(0) + 3), [w, h]).astype(int); y, x = np.mgrid[a[1]:b[1], a[0]:b[0]]; s = np.sign(np.cross(t[1] - t[0], t[2] - t[0])) or 1.
        d = np.min([s * ((q[0] - p[0]) * (y - p[1]) - (q[1] - p[1]) * (x - p[0])) / max(np.hypot(*(q - p)), 1e-6) for p, q in zip(t, np.roll(t, -1, 0))], 0); same = ~lid & (cls == c); px[a[1]:b[1], a[0]:b[0]][d > -1.2, :3] = .45 * (np.median(at[same], 0) if same.any() else np.full(3, .3))


def ankles(o, body, S, J, T_, cls, lid, scale):
    """where a trouser hem overhangs a sock and shoe, lod.shell closes the gap with a web that stretches open in a run:
    give every triangle of that web the sock's class/area and its clean colour, so no trouser or shoe spikes stand in it"""
    me = o.data; me.calc_loop_triangles(); nt = len(me.loop_triangles)
    web = np.zeros(nt, bool); tone = np.zeros((nt, 3))
    if cls is None or not all(n in J and n in T_ for n in ('footL', 'footR', 'shinL', 'shinR')): return cls, lid, web, tone
    cloth_cls = CLASSES.index('cloth'); bottom_a, shoes_a = areas.NAMES.index('bottom'), areas.NAMES.index('shoes')
    # sample body baseColor texture at each vertex of S so we know the exact sock colour
    scol = np.full((len(S['P']), 3), np.nan); off = 0
    for q in body:
        qm = q.data; uv = qm.uv_layers.active.data if qm.uv_layers.active else None
        im = next((x for m in qm.materials if m and m.use_nodes for x in m.node_tree.nodes if x.type == 'TEX_IMAGE' and x.image and 'color' in x.image.name), None)
        if uv and im:
            px = K.pixels(im.image); h, w = px.shape[:2]
            for p in qm.polygons:
                for vi, li in zip(p.vertices, p.loop_indices):
                    if np.isnan(scol[off + vi, 0]):
                        u, v = uv[li].uv; scol[off + vi] = px[int(v % 1 * h) % h, int(u % 1 * w) % w, :3]
        off += len(qm.vertices)
    kd = KDTree(len(S['P'])); [kd.insert(p, i) for i, p in enumerate(S['P'])]; kd.balance()
    P = np.zeros(len(me.vertices) * 3); me.vertices.foreach_get('co', P); P = P.reshape(-1, 3)
    N = np.array([v.normal for v in me.vertices])
    for i in np.flatnonzero(np.linalg.norm(N, axis=1) < .5): N[i] = S['N'][kd.find(Vector(P[i]))[1]]
    near = [nearest(kd, S, p, n) for p, n in zip(P, N)]
    new = np.array(cls)
    for side in 'LR':
        foot = (T_['foot' + side] @ [J['foot' + side][0], -J['foot' + side][2], J['foot' + side][1], 1.])[:3]
        shin = (T_['shin' + side] @ [J['shin' + side][0], -J['shin' + side][2], J['shin' + side][1], 1.])[:3]
        up = shin - foot; up /= max(np.linalg.norm(up), 1e-6)
        d = S['P'] - foot; h = d @ up; r = np.linalg.norm(d - h[:, None] * up, axis=1)
        wf_s = np.array([w.get('foot' + side, 0) + w.get('toe' + side, 0) for w in S['W']])
        ws_s = np.array([w.get('shin' + side, 0) for w in S['W']])
        sock = (S['Q'] == 0) & (S['C'] == cloth_cls) & (ws_s + wf_s > .5) & (h > -.03 * scale) & (h < .10 * scale) & (r < .08 * scale)
        hem = (S['Q'] // 16 == bottom_a) & (ws_s > .5) & (h > -.04 * scale) & (h < .08 * scale) & (r < .18 * scale)
        shoe = (S['Q'] // 16 == shoes_a) & (wf_s > .5) & (h > -.05 * scale) & (h < .06 * scale) & (r < .18 * scale)
        if sock.sum() < 15 or hem.sum() < 15 or shoe.sum() < 15: continue
        valid = sock & ~np.isnan(scol[:, 0])
        col = np.median(scol[valid], 0) if valid.any() else np.full(3, .85)
        h_hem = float(np.quantile(h[hem], .02))
        h_shoe = float(np.quantile(h[shoe], .98))
        h_lo, h_hi = min(h_hem, h_shoe) - .022 * scale, max(h_hem, h_shoe) + .012 * scale
        vwf = np.array([sum((S['W'][i].get('foot' + side, 0) + S['W'][i].get('toe' + side, 0)) / (dist + 1e-3) for i, dist in M) / sum(1 / (dist + 1e-3) for _, dist in M) for M in near])
        vws = np.array([sum(S['W'][i].get('shin' + side, 0) / (dist + 1e-3) for i, dist in M) / sum(1 / (dist + 1e-3) for _, dist in M) for M in near])
        vh = (P - foot) @ up; cand = set()
        for k, t in enumerate(me.loop_triangles):
            c = np.array(t.center); dc = c - foot; hc = float(dc @ up); rc = float(np.linalg.norm(dc - hc * up))
            if not (h_lo < hc < h_hi and rc < .15 * scale): continue
            vi = list(t.vertices)
            if (vwf[vi] + vws[vi]).min() < .5: continue
            if vh[vi].min() < h_lo - .01 * scale or vh[vi].max() > h_hi + .012 * scale: continue
            wf = vwf[vi]
            if not (wf.max() > .25 and wf.min() < .75): continue
            nz = float(np.array(t.normal) @ up)
            if nz < -.32 or (new[k] == cloth_cls and nz < .35): cand.add(k)
        # keep only web triangles edge-connected to the shoe opening (drops isolated trouser folds above the hem)
        e2t = {}
        for k, t in enumerate(me.loop_triangles):
            v = t.vertices
            for a, b_ in ((v[0], v[1]), (v[1], v[2]), (v[2], v[0])):
                e2t.setdefault((min(a, b_), max(a, b_)), []).append(k)
        adj = {k: {nb for a, b_ in ((me.loop_triangles[k].vertices[0], me.loop_triangles[k].vertices[1]), (me.loop_triangles[k].vertices[1], me.loop_triangles[k].vertices[2]), (me.loop_triangles[k].vertices[2], me.loop_triangles[k].vertices[0])) for nb in e2t[(min(a, b_), max(a, b_))] if nb != k} for k in cand}
        seen_c = [k for k in cand if any(nb not in cand and new[nb] // 16 == shoes_a for nb in adj[k])]
        keep = set(seen_c)
        while seen_c:
            cur = seen_c.pop()
            for nb in adj[cur]:
                if nb in cand and nb not in keep: keep.add(nb); seen_c.append(nb)
        for k in keep: new[k] = cloth_cls; web[k] = True; tone[k] = col
    if web.any():
        lid = lid & ~web
        print('LIGHT ankle web', int(web.sum()), 'triangles')
    return new, lid, web, tone


def paint_web(px, orm, o, web, tone):
    """paints the ankle web triangles with the sock's clean colour and matte cloth orm"""
    h, w = px.shape[:2]; me = o.data; uv = me.uv_layers.active.data; T = np.array([[uv[i].uv[:] for i in t.loops] for t in me.loop_triangles]) * [w, h] - .5
    for t, col in zip(T[web], tone[web]):
        a, b = np.maximum(np.floor(t.min(0) - 2), 0).astype(int), np.minimum(np.ceil(t.max(0) + 3), [w, h]).astype(int); y, x = np.mgrid[a[1]:b[1], a[0]:b[0]]; s = np.sign(np.cross(t[1] - t[0], t[2] - t[0])) or 1.
        d = np.min([s * ((q[0] - p[0]) * (y - p[1]) - (q[1] - p[1]) * (x - p[0])) / max(np.hypot(*(q - p)), 1e-6) for p, q in zip(t, np.roll(t, -1, 0))], 0)
        m = d > -1.2; px[a[1]:b[1], a[0]:b[0]][m, :3] = col; orm[a[1]:b[1], a[0]:b[0]][m, :3] = (.62, .88, 0.)


def snapped(P, F, tris):
    """a small piece with fewer triangles, whose corners are all points of the full one"""
    u = np.unique(F); me = bpy.data.meshes.new('cap'); me.from_pydata(P[u].tolist(), [], np.searchsorted(u, F).tolist()); c = bpy.data.objects.new('cap', me); bpy.context.scene.collection.objects.link(c); q = plain(c, 'cap2'); fewer(q, tris, np.ones(len(q.data.vertices)))
    kd = KDTree(len(u)); [kd.insert(P[i], int(i)) for i in u]; kd.balance(); at = np.array([kd.find(v.co)[1] for v in q.data.vertices]); f = at[np.array([list(p.vertices) for p in q.data.polygons if len(p.vertices) == 3])]; bpy.data.objects.remove(c); bpy.data.objects.remove(q); return f[(f[:, 0] != f[:, 1]) & (f[:, 1] != f[:, 2]) & (f[:, 0] != f[:, 2])]


def plain_tone(px, uv):
    h, l = px.shape[:2]; c = np.median(px[np.clip(((1 - uv[:, 1] % 1) * h).astype(int), 0, h - 1), np.clip((uv[:, 0] % 1 * l).astype(int), 0, l - 1), :3], axis=0); return np.where(c < .04045, c / 12.92, ((c + .055) / 1.055) ** 2.4)


def framed(P, F, small):
    """Trace a rim, temple or bridge through the middle of the original tube.
    Melting fills the rims and ordinary decimation breaks them."""
    # The full mesh has already been reduced unevenly. Sample its faces by area.
    steps = 12
    grid = np.array([(i, j, steps - i - j) for i in range(steps + 1) for j in range(steps + 1 - i)]) / steps
    X = (grid @ P[F]).reshape(-1, 3)
    a, b, c = P[F].transpose(1, 0, 2)
    area = np.linalg.norm(np.cross(b - a, c - a), axis=1) / 2
    weights = np.repeat(area, len(grid))
    mid = np.average(X, axis=0, weights=weights)
    axes = np.linalg.svd(P - mid, full_matrices=False)[2]
    x, y, _ = ((X - mid) @ axes.T).T
    # A rim surrounds an empty centre. Follow it by angle, open pieces by length.
    turn = (np.arctan2(y, x) / (2 * np.pi)) % 1
    dist = np.hypot(x, y)
    loop = dist.min() > .3 * dist.max() and len(np.unique((turn * 24).astype(int))) == 24
    bins = 36 if loop else 16
    t = turn if loop else (x - x.min()) / np.ptp(x)
    k = np.minimum((t * bins).astype(int), bins - 1)
    line = np.array([np.average(X[k == i], axis=0, weights=weights[k == i]) for i in range(bins) if weights[k == i].sum()])
    if loop: line = np.vstack([line, line[0]])
    else: line[0], line[-1] = X[x.argmin()], X[x.argmax()]

    # Equal lengths along the centreline. A triangular section needs a little extra radius.
    way = np.r_[0, np.cumsum(np.linalg.norm(np.diff(line, axis=0), axis=1))]
    radius = area.sum() / (2 * np.pi * way[-1]) * (1.5 if small else 1.25)
    count = (10 if small else 16) if loop else (4 if small else 6)
    if not loop and way[-1] < 20 * radius: count = 3
    t = np.linspace(0, way[-1], count, endpoint=not loop)
    C = np.stack([np.interp(t, way, col) for col in line.T], 1)
    if loop: C += (C - C.mean(0)) * (1 / np.cos(np.pi / count) - 1) / 2  # compensate for straight chords
    d = np.roll(C, -1, 0) - np.roll(C, 1, 0) if loop else np.gradient(C, axis=0)
    d /= np.maximum(np.linalg.norm(d, axis=1, keepdims=True), 1e-9)
    u = np.cross(d, axes[2] if loop else [0, 0, 1.])
    u /= np.maximum(np.linalg.norm(u, axis=1, keepdims=True), 1e-9)
    v = np.cross(d, u)
    angle = np.arange(3) * 2 * np.pi / 3
    N = np.cos(angle)[:, None] * u[:, None] + np.sin(angle)[:, None] * v[:, None]
    Q = C[:, None] + radius * N
    faces = []
    for i in range(count if loop else count - 1):
        for j in range(3):
            a, b = 3 * i + j, 3 * i + (j + 1) % 3
            c, d = (a + 3) % (3 * count), (b + 3) % (3 * count)
            faces.extend(((a, b, d), (a, d, c)))
    return Q.reshape(-1, 3), N.reshape(-1, 3), np.array(faces)


def sew_buttons(body, parts):
    """The light body has longer triangles. A kept button follows the new cloth at its centre."""
    buttons = [p for p in parts if p.get('button')]
    if not buttons: return
    P, F = body['P'], body['F']
    cloth = BVHTree.FromPolygons(P.tolist(), F.tolist(), all_triangles=True)
    for part in buttons:
        centre = part['P'].mean(0)
        hit, _, face, _ = cloth.find_nearest(Vector(centre), .012)
        if face is None: continue
        a, b, c = P[F[face]]
        u, v = np.linalg.lstsq(np.stack([b - a, c - a], 1), np.array(hit) - a, rcond=None)[0]
        weights = {}
        for i, f in zip(F[face], (1 - u - v, u, v)):
            for j, x in body['W'][i]: weights[j] = weights.get(j, 0) + max(f, 0) * x
        # Do not sew a button onto a sleeve or hand passing close by.
        if sum(x for j, x in weights.items() if j.startswith((*TRUNK, 'skirt'))) < .5: continue
        part['W'] = [strongest(weights)] * len(part['P'])


def strings(full, scale, joints, small=False):
    """Keep glasses, buttons, hood cords and shoelaces separate. Return their meshes, source points to remove and triangles reserved for frames."""
    parts, gone, frames = [], [], []; pics = {}; jn = full.names()
    eyes = joints['eyeL'][1] if 'glass' in (full.j['scenes'][0].get('extras') or {}).get('figure', {}).get('pieces', []) and 'eyeL' in joints else None
    turn = lambda V: np.stack([V[:, 0], -V[:, 2], V[:, 1]], 1).astype(float)
    for m, p, mat in full.prims():
        a = p['attributes']
        if mat != 'figure' or p.get('targets') or '_SURFACE' not in a: continue
        P, N = turn(full.raw(a['POSITION'])), turn(full.raw(a['NORMAL'])); F = np.asarray(full.raw(p['indices'])).reshape(-1, 3).astype(int); S = np.asarray(full.raw(a['_SURFACE']))[:, 0]; J, w = np.asarray(full.raw(a['JOINTS_0'])), np.asarray(full.get(a['WEIGHTS_0']), float); uv = np.asarray(full.get(a['TEXCOORD_0']), float); c = components(P, F); im = next(i for i in bpy.data.images if 'color' in i.name and i.size[0] > 64); px = pics.setdefault(im.name, None); pics[im.name] = px = K.pixels(im) if px is None else px
        for i in np.unique(c):
            v = np.flatnonzero(c == i); f = F[c[F[:, 0]] == i]; area = np.linalg.norm(np.cross(P[f[:, 1]] - P[f[:, 0]], P[f[:, 2]] - P[f[:, 0]]), axis=1).sum() / 2 / scale ** 2; size = np.ptp(P[v], axis=0); main = np.bincount(J[v].ravel(), w[v].ravel(), len(jn)); main = jn[int(main.argmax())]
            flat = np.linalg.svd(P[v] - P[v].mean(0), full_matrices=False)[2]; across = np.ptp((P[v] - P[v].mean(0)) @ flat.T, axis=0)
            if not small and S[v[0]] < 16 and across[0] < 1.12 * across[1] and across[2] < .6 * across[1] and .01 * scale < across[1] < .03 * scale and main.startswith(TRUNK):          # a button on cloth that changes its colour: painted into the cloth it would change too, so it is six corners of its own
                t = np.arange(6) * np.pi / 3; n = N[v].mean(0); n /= max(np.linalg.norm(n), 1e-6); mid = P[v].mean(0) + n * (across[2] / 2 + .003 * scale); Q = mid + (np.cos(t)[:, None] * flat[0] + np.sin(t)[:, None] * flat[1]) * across[1] * .54; T = np.array([[0, 1, 2], [0, 2, 3], [0, 3, 4], [0, 4, 5]]); T = T if np.cross(Q[1] - Q[0], Q[2] - Q[0]) @ n > 0 else T[:, ::-1]; near = v[np.argmin(np.linalg.norm(P[v] - mid, axis=1))]
                parts.append(dict(button=True, P=Q, N=np.tile(n, (6, 1)), uv=np.tile((np.array(PLAIN[:2]) + PLAIN[2] / 2) / (WIDE, HIGH), (6, 1)), S=np.full(6, int(S[v[0]])), F=T, W=[[(jn[j], float(x)) for j, x in zip(J[near], w[near]) if x > 0]] * 6, D={}, C=np.tile(plain_tone(px, uv[v]), (6, 1)))); gone.append(P[v]); continue
            surface = int(np.median(S[v]))
            material = CLASSES[surface % 16]
            frame = (eyes is not None and main == 'head' and material in ('metal', 'rubber')
                     and abs(P[v, 2].mean() - eyes) < .06 * scale and np.sort(size)[1] < .13 * scale
                     and size.max() > .01 * scale and area > 0)
            if frame:
                Q, normals, triangles = framed(P[v], np.searchsorted(v, f), small)
                u = v[[np.argmin(np.linalg.norm(P[v] - x, axis=1)) for x in Q]]
            else:
                if len(f) < 30 or area > .008 or material != 'cloth': continue
                cord = main.startswith('cord')
                if small and not cord: continue                # laces are paint enough there
                if not (cord or main.startswith(('foot', 'toe', 'shin')) and size[0] > .85 * max(size[1], size[2]) and size[0] > .03 * scale): continue
                # A long cord needs a round section even at a distance, now that there is no painted copy behind it.
                long_cord = cord and area > .004
                f = snapped(P, f, 28 if long_cord else 4 if small else 10)
                if not len(f): continue
                u, r = np.unique(f, return_inverse=True)
                normals, triangles = N[u], r.reshape(-1, 3)
                # A little out of the cloth: the melted skin is thicker than the full one's.
                out = N[v].mean(0) if cord else np.array([0, -.6, .8])
                Q = P[u] + out / max(np.linalg.norm(out), 1e-6) * .004 * scale
                if long_cord: Q += normals * (.0035 if small else .0025) * scale
            gone.append(P[v])
            weights = [[(jn[j], float(x)) for j, x in zip(J[i], w[i]) if x > 0] for i in u]
            tile = (np.array(PLAIN[:2]) + PLAIN[2] / 2) / (WIDE, HIGH)
            (frames if frame else parts).append(dict(P=Q, N=normals, uv=np.tile(tile, (len(u), 1)), S=np.full(len(u), surface),
                                                    F=triangles, W=weights, D={}, C=np.tile(plain_tone(px, uv[v]), (len(u), 1))))
    frame_tris = sum(len(p['F']) for p in frames)
    print('LIGHT cords, laces and buttons', len(parts), 'pieces', sum(len(p['F']) for p in parts), 'triangles, glasses', len(frames), 'pieces', frame_tris, 'triangles')
    return parts + frames, {tuple(x) for points in gone for x in points}, frame_tris


# ---- hair: the real locks with fewer rows and columns, every point one of the full figure's
def mended(o, v):
    """a lock whose hidden corners were taken out, as a grid again: every row is divided evenly over what is left of it. None if it has no rows"""
    V = o['uv'][v, 1]; rows = [r for r in np.split(v, np.flatnonzero(np.abs(np.diff(V)) > 1e-4) + 1) if len(r) > 1]
    if len(rows) < 2 or sum(map(len, rows)) < .7 * len(v): return None
    c = max(map(len, rows)); n = len(o['P']); new = {k: [] for k in ('P', 'N', 'C', 'uv', 'fl')}; near = []; size = np.linalg.norm(np.ptp(o['P'][v], axis=0))
    for r in rows:
        u = o['uv'][r, 0]; r = r[np.argsort(u)] if u[-1] >= u[0] else r[np.argsort(-u)]; w = np.r_[0, np.cumsum(np.linalg.norm(np.diff(o['P'][r], axis=0), axis=1))]
        if w[-1] > 3 * size: return None                      # its row runs to and fro over the whole piece: a cap, no lock (locks stay under 1.4, caps lie over 7)
        w = w / max(w[-1], 1e-9); t = np.linspace(0, 1, c)
        for k in new: new[k].append(np.stack([np.interp(t, w, x) for x in o[k][r].T], 1))
        near.append(r[np.abs(t[:, None] - w).argmin(1)])
    near = np.concatenate(near)
    for k in new: o[k] = np.concatenate([o[k], *new[k]])
    o['W'] += [o['W'][i] for i in near]; o['D'] = {k: np.concatenate([d, d[near]]) for k, d in o['D'].items()}; return n + np.arange(len(near)).reshape(-1, c)


def scalp(grids):
    """a round shell just under the locks, in their own colour: without the hidden locks one looks between the others into the dark"""
    big = [(o, G) for o, G in grids if not o['small']]
    if not big: return None
    P, N, C, fl, uv = (np.concatenate([o[k][G].reshape(-1, o[k].shape[-1]) for o, G in big]) for k in ('P', 'N', 'C', 'fl', 'uv')); W = [o['W'][i] for o, G in big for i in np.repeat(G[:1], len(G), 0).ravel()]
    mid = (P.min(0) + P.max(0)) / 2; R = np.linalg.norm(P - mid, axis=1); D = (P - mid) / R[:, None]; bm = bmesh.new(); bmesh.ops.create_icosphere(bm, subdivisions=3, radius=1); bm.verts.ensure_lookup_table(); V = np.array([v.co for v in bm.verts]); F = np.array([[v.index for v in f.verts] for f in bm.faces]); bm.free(); V /= np.linalg.norm(V, axis=1, keepdims=True)
    near = [np.flatnonzero(D @ v > .95) for v in V]; ok = np.array([len(n) > 24 and all(((D[n] - v) @ x > .1).any() for x in (np.eye(3) - np.outer(v, v)) for x in (x, -x) if np.linalg.norm(x) > .5) for n, v in zip(near, V)]); F = F[ok[F].all(1)]
    at, quads = 0, []
    for o, G in big: I = at + np.arange(G.size).reshape(G.shape); at += G.size; quads.append(np.stack([I[:-1, :-1], I[:-1, 1:], I[1:, 1:], I[1:, :-1]], -1).reshape(-1, 4))
    hair = BVHTree.FromPolygons(P.tolist(), np.concatenate(quads).tolist()); covered = lambda v: hair.ray_cast(Vector(mid), Vector(v))[0] is not None      # not across a parted fringe
    F = np.array([f for f in F if all(covered(w @ V[f]) for w in np.array([[1, 0, 0], [0, 1, 0], [0, 0, 1], [1, 1, 0], [0, 1, 1], [1, 0, 1], [1, 1, 1]]))], int).reshape(-1, 3)
    if not len(F): return None
    r = np.array([np.quantile(R[n], DEEP) if len(n) else 0 for n in near]); at = [n[np.argmin(np.abs(R[n] - r[i]))] if len(n) else 0 for i, n in enumerate(near)]; mean = lambda X: np.array([X[n].mean(0) if len(n) else X[0] for n in near])
    return dict(P=mid + V * r[:, None], N=V, C=mean(C), uv=uv[at], fl=fl[at], W=[W[i] for i in at], D={}, F=F, small=False, mid=mid)


def curled(kept, left, wide):
    """many small curls and few triangles: with only a root and a tip each would be a flat splinter. Those that crowd the others are left out until each has a middle row, its two points are cut off, and the rest gets wider. Other hair is returned as it is"""
    mid = [o['P'][G].mean(1) for o, G, _ in kept]; long = np.array([np.linalg.norm(np.diff(m, axis=0), axis=1).sum() for m in mid]); off = [np.linalg.norm(m - m[0] - (m[-1] - m[0]) * np.linspace(0, 1, len(m))[:, None], axis=1).max() for m in mid]
    curl = np.array([not o['small'] and len(G) > 3 and G.shape[1] > 2 and d > .2 * x for (o, G, _), d, x in zip(kept, off, long)], bool); size = np.array([(len(R[0]) - 1) * (len(R[1]) - 1) * 2 for *_, R in kept]); size[curl] *= 2
    if not curl.any() or size.sum() <= left: return kept, wide
    at = np.array([m.mean(0) for m in mid]); far = np.linalg.norm(at[:, None] - at, axis=2); far[~curl] = far[:, ~curl] = np.inf; np.fill_diagonal(far, np.inf); stay = np.ones(len(kept), bool)
    while size[stay].sum() > left and np.isfinite(far).sum() > 40: i, j = np.unravel_index(far.argmin(), far.shape); i = min(i, j, key=lambda k: np.partition(far[k], 3)[:4].sum()); stay[i] = False; far[i] = far[:, i] = np.inf
    res = []
    for (o, G, R), c, s in zip(kept, curl, stay):
        if s and c: G = G[1:-1]; R = ([0, len(G) // 2, len(G) - 1] if len(G) > 2 else [0, 1], R[1])
        if s: res.append((o, G, R))
    print('LIGHT curls', int(curl.sum()), 'of them left', int((curl & stay).sum())); return res, wide


def locks(full, budget, scene):
    """all hair of the full file that is not cut out of a picture. A lock is a grid: rows from root to tip, columns across; rows and columns that change the shape least go first"""
    out, grids, rough, rims, sees = [], [], [], [], lambda p, n: sum(scene.ray_cast(Vector(p + n * .002), Vector(d), .6)[0] is None for d in RAYS if n @ d > .1) if scene else 1
    for m, p, mat in full.prims():
        if not mat.startswith('hair'): continue
        a = p['attributes']; P = np.stack([full.raw(a['POSITION'])[:, 0], -full.raw(a['POSITION'])[:, 2], full.raw(a['POSITION'])[:, 1]], 1).astype(float); N = np.stack([full.raw(a['NORMAL'])[:, 0], -full.raw(a['NORMAL'])[:, 2], full.raw(a['NORMAL'])[:, 1]], 1).astype(float); C = np.asarray(full.get(a['COLOR_0']), float)[:, :3]
        if mat.startswith('hair_rim'): rims.append((P, C)); continue
        uv = np.asarray(full.get(a['TEXCOORD_0']), float); J, w = np.asarray(full.raw(a['JOINTS_0'])), np.asarray(full.get(a['WEIGHTS_0']), float); jn = full.names(); names = m.get('extras', {}).get('targetNames', []); D = {}
        for k, t in zip(names, p.get('targets', [])):
            if k in SHAPES: d = np.asarray(full.get(t['POSITION']), float); D[k] = np.stack([d[:, 0], -d[:, 2], d[:, 1]], 1)
        o = dict(P=P, N=N, C=C, uv=uv, fl=np.asarray(full.get(a['_FLOW']), float), W=[[(jn[j], float(x)) for j, x in zip(J[i], w[i]) if x > 0] for i in range(len(P))], D=D, F=np.asarray(full.raw(p['indices'])).reshape(-1, 3).astype(int), small='brow' in m['name'] or 'beard' in m['name']); q = np.arange(len(P)); F = o['F']; out.append(o)
        while True:
            b = q.copy(); [np.minimum.at(q, F[:, i], q[F].min(1)) for i in range(3)]; q = q[q]
            if (q == b).all(): break
        for i in np.unique(q[F[:, 0]]):
            v = np.flatnonzero(q == i); V = uv[v, 1]; c = int(np.argmax(np.abs(V - V[0]) > 1e-4)) or len(v); ok = c > 1 and len(v) % c == 0 and len(v) > c and (np.ptp(V.reshape(-1, c), axis=1) < 1e-4).all() and (np.diff(v) == 1).all()
            if ok: grids.append((o, v.reshape(-1, c))); continue
            G = mended(o, v)
            if G is not None: grids.append((o, G))
            else: rough.append((o, v, F[q[F[:, 0]] == i]))
    heap, kept = [], []
    def err(o, G, axis, a, r, b):                          # how far the points of a row lie from the line between its neighbours
        X = o['P'][G] if axis == 0 else o['P'][G].swapaxes(0, 1); d0, d1 = np.linalg.norm(X[r] - X[a], axis=1).mean(), np.linalg.norm(X[b] - X[r], axis=1).mean(); t = d0 / max(d0 + d1, 1e-9); return float(np.linalg.norm(X[r] - X[a] * (1 - t) - X[b] * t, axis=1).max())
    def offer(i, axis, a, b):
        o, G, R = kept[i]; best = max(((err(o, G, axis, a, r, b), r) for r in range(a + 1, b)), default=None)
        if best: heapq.heappush(heap, (-best[0] * (1.6 if o['small'] else 1.) / (len(R[1 - axis]) - 1), i, axis, a, best[1], b)) if best[0] > FINE else None
    for o, G in grids:
        n = [sees(o['P'][i], o['N'][i]) for i in G[:, [0, G.shape[1] // 2, -1]].ravel()]
        if max(n) < (2 if HAIRS > 2000 else 5): continue                            # a lock nobody can see
        kept.append((o, G, ([0, len(G) - 1], [0, G.shape[1] - 1])))
        if G.shape[1] > 2: kept[-1][2][1].insert(1, G.shape[1] // 2)
    print('LIGHT locks', len(kept), 'of', len(grids), 'at least', sum((len(R[0]) - 1) * (len(R[1]) - 1) * 2 for *_, R in kept), 'caps', sum(len(f) for *_, f in rough))
    under = scalp(grids) if HAIRS < 2000 else None; budget -= len(under['F']) if under else 0
    size = lambda R: (len(R[0]) - 1) * (len(R[1]) - 1) * 2; raw = sum(len(f) for _, _, f in rough); share = min(raw, int(budget * .35)); wide = WIDER
    if HAIRS < 2000: kept, wide = curled(kept, budget - share, wide)
    left = budget - share - sum(size(R) for *_, R in kept)
    for i, (o, G, R) in enumerate(kept): offer(i, 0, 0, len(G) - 1); [offer(i, 1, a, b) for a, b in zip(R[1], R[1][1:])]
    while heap and left > 0:
        _, i, axis, a, r, b = heapq.heappop(heap); R = kept[i][2]; bisect.insort(R[axis], r); left -= (len(R[1 - axis]) - 1) * 2; offer(i, axis, a, r); offer(i, axis, r, b)
    # few rows: straight pieces cut the bends and the hair gets smaller and darker, so the kept points are moved to where they fit all points of the lock best
    hats = lambda k, n: np.linalg.pinv(np.stack([np.interp(np.arange(n), k, e) for e in np.eye(len(k))], 1)); O = {id(o): {k: o[k].copy() for k in 'PNC'} for o, *_ in kept}
    for o, G, (r, c) in kept:
        for k in 'PNC': O[id(o)][k][G[np.ix_(r, c)]] = np.einsum('ri,ijx,cj->rcx', hats(r, len(G)), o[k][G], hats(c, G.shape[1]))
        if HAIRS < 2000 and not o['small']: Q = G[np.ix_(r, c)]; X = O[id(o)]['P'][Q]; m = X.mean(1, keepdims=True); O[id(o)]['P'][Q] = m + (X - m) * wide  # closes the gaps left by the hidden locks
    for o in out:
        if id(o) in O: q = O[id(o)]; o['P'], o['N'], o['C'] = q['P'], q['N'] / np.maximum(np.linalg.norm(q['N'], axis=1, keepdims=True), 1e-6), np.clip(q['C'], 0, 1)
    if under:                                              # and softer: fewer and wider locks would show their dark sides as hard lines
        for o in {id(o): o for o, *_ in kept if not o['small']}.values():
            out_ = o['P'] - under['mid']; out_ /= np.maximum(np.linalg.norm(out_, axis=1, keepdims=True), 1e-6); n = o['N'] * (1 - SOFT) + out_ * SOFT; o['N'] = n / np.maximum(np.linalg.norm(n, axis=1, keepdims=True), 1e-6); o['C'] = o['C'] * (1 - SOFT) + under['C'][(out_ @ under['N'].T).argmax(1)] * SOFT
    res = []
    for o, G, (r, c) in kept: Q = G[np.ix_(r, c)]; a, b, e, d = Q[:-1, :-1].ravel(), Q[:-1, 1:].ravel(), Q[1:, 1:].ravel(), Q[1:, :-1].ravel(); res.append((o, np.r_[np.c_[a, b, e], np.c_[a, e, d]]))
    for o in {id(o): o for o, *_ in rough}.values():       # caps under short hair and beards are no grids: collapsed, then every corner jumps to the nearest point of the full one
        F = np.concatenate([f for q, _, f in rough if q is o])
        if not o['small']: i = np.unique(F); d = o['P'][i] - o['P'][i].mean(0); o['P'] = o['P'].copy(); o['P'][i] += d / np.maximum(np.linalg.norm(d, axis=1, keepdims=True), 1e-6) * (.005 if HAIRS < 2000 else .002)      # few flat triangles lie lower than the round head: no skin comes through
        res.append((o, snapped(o['P'], F, max(share * len(F) / max(raw, 1), 60))))
    parts = []; out += [under] if under else []; res += [(under, under['F'])] if under else []
    for o in out:
        F = np.concatenate([f for q, f in res if q is o] or [np.zeros((0, 3), int)])
        if not len(F): continue
        g = np.cross(o['P'][F[:, 1]] - o['P'][F[:, 0]], o['P'][F[:, 2]] - o['P'][F[:, 0]]); turn = (g * o['N'][F].sum(1)).sum(1) < 0; F[turn] = F[turn][:, ::-1]; u, k = np.unique(F, return_inverse=True); C = o['C'][u].copy()
        if rims:                                             # the cut-out hairs on the outline are left out; the lock under them takes their colour
            RP, RC = (np.concatenate([r[i] for r in rims]) for i in (0, 1)); kd = KDTree(len(RP)); [kd.insert(x, i) for i, x in enumerate(RP)]; kd.balance()
            for i, x in enumerate(o['P'][u]):
                h = [j for _, j, d in kd.find_n(Vector(x), 8) if d < .012]
                if len(h) == 8: C[i] = C[i] * .4 + RC[h].mean(0) * .6
        uv = o['uv'][u]; uv = np.stack([TILE[0] + 1 + uv[:, 0] / SHEET * (TILE[2] - 2), TILE[1] + 1 + (1 - uv[:, 1]) * (TILE[3] - 2)], 1) / (WIDE, HIGH); parts.append(dict(P=o['P'][u], N=o['N'][u], uv=uv, S=np.full(len(u), HAIR + AREA['hair']), F=k.reshape(-1, 3), W=[o['W'][i] for i in u], D={n: d[u] for n, d in o['D'].items()}, C=C, fl=o['fl'][u])); print('LIGHT hair', len(F), 'of', len(o['F']), 'triangles')
    return parts


def main():
    global BODY, FACE, MOUTH, HAIRS, FINE, SHAPES
    small = 'small' in sys.argv; src, out = sys.argv[sys.argv.index('--') + 1:][:2]; BODY, FACE, MOUTH, HAIRS, FINE, SHAPES = (1350, 520, 40, 1450, .003, ['blinkL', 'blinkR', 'fear']) if small else (BODY, FACE, MOUTH, HAIRS, FINE, SHAPES); bpy.ops.wm.read_factory_settings(use_empty=True); bpy.ops.import_scene.gltf(filepath=src); full = Glb(src); objs = [o for o in bpy.data.objects if o.type == 'MESH' and o.vertex_groups and any(m.type == 'ARMATURE' for m in o.modifiers)]
    for o in objs: assert np.allclose(np.array(o.matrix_world), np.eye(4), atol=1e-5), o.name
    kind = lambda o: o.data.materials[0].name.split('_')[0]; eyes = [o for o in objs if kind(o) in ('eye', 'emissive')]; hair = [o for o in objs if kind(o) == 'hair']; face = [o for o in objs if o.data.shape_keys and o not in hair + eyes]; bag = [o for o in objs if o.name.split('.')[0] == 'bag']; body = [o for o in objs if o not in eyes + hair + face + bag]; X = next(m for m in full.j['materials'] if m['name'].startswith(('eye', 'emissive'))).get('extras', {})
    E = {}; T = [take(o) for o in eyes]
    for side in ('eyeL', 'eyeR'): P = np.concatenate([t['P'][[i for i, w in enumerate(t['W']) if w.get(side, 0) > .5]].reshape(-1, 3) for t in T]); E[side] = ball(P)
    J = full.joints(); head = J['head']; scale = max(max(J['head'][1], .8) / 1.15, .8); hides, whole = tree(face + hair), tree(face + hair + body + bag); print('LIGHT parts', [o.name for o in body], [o.name for o in face], [o.name for o in hair], 'scale', round(scale, 2)); maps = {}
    BODY -= BAG[small] if bag else 0
    # the head: its own mesh with fewer triangles, most of them left at eyes and mouth, least where hair or cloth lies over it
    H = together(face); f = [plain(o, 'HEAD') for o in face]; f = K.join(f, 'HEAD') if len(f) > 1 else f[0]; bpy.ops.object.select_all(action='DESELECT'); f.select_set(True); bpy.context.view_layer.objects.active = f; mats = [m.name.split('_')[0] for m in f.data.materials]
    if len(mats) > 1: bpy.ops.object.mode_set(mode='EDIT'); bpy.ops.mesh.separate(type='MATERIAL'); bpy.ops.object.mode_set(mode='OBJECT')
    parts = [o for o in bpy.context.selected_objects if o.type == 'MESH']; move = max([np.linalg.norm(d, axis=1) for d in H['D'].values()], key=lambda m: m.max()); kd = KDTree(len(H['P'])); [kd.insert(p, i) for i, p in enumerate(H['P'])]; kd.balance()
    for o in parts:
        inner = o.data.materials[o.data.polygons[0].material_index].name.split('_')[0] != 'skin'; V = np.array([v.co for v in o.data.vertices]); N = np.array([v.normal for v in o.data.vertices]); w = np.full(len(V), .5)
        if not inner:
            for i, (p, n) in enumerate(zip(V, N)):
                e = min(np.linalg.norm(p - c) / r for c, r in E.values()); m = move[kd.find(Vector(p))[1]]; seen = sum(whole.ray_cast(Vector(p + n * .002), Vector(d), .6)[0] is None for d in RAYS if n @ d > .1); w[i] = .02 if e < 1.35 else .06 if m > .003 * scale else .3 if seen > 1 else 1.
        fewer(o, MOUTH if inner else FACE, w)
    f = K.join(parts, 'HEAD') if len(parts) > 1 else parts[0]
    while f.data.uv_layers: f.data.uv_layers.remove(f.data.uv_layers[0])
    K.unwrap(f, 80); K.pack([f], lambda n: 1., HEAD[2], 3); maps['head'] = painter(face, 'head', HEAD[2], f, .006 * scale); h = corners(f, H, lambda M: (H['C'] + H['Q'])[M[0][0]], 1e-4)
    for c, r in E.values():                                  # lids lie on the ball, at rest and closed, not in it
        d = np.linalg.norm(h['P'] - c, axis=1); q = (d < r * 1.02) & (d > r * .9); h['P'][q] = c + (h['P'][q] - c) * (r * 1.02 / d[q])[:, None]
        for k, m in h['D'].items(): p = h['P'] + m; d = np.linalg.norm(p - c, axis=1); b = (d < r * 1.05) & (d > r * .5) & (np.linalg.norm(m, axis=1) > 1e-4); m[b] = c + (p[b] - c) * (r * 1.05 / d[b])[:, None] - h['P'][b]
    # The importer keeps the original float coordinates. Match exactly before melting the body.
    loose, gone, frame_tris = strings(full, scale, J, small)
    if small: BODY -= sum(len(p['F']) for p in loose) - frame_tris  # cords come out of the body's budget
    for o in body + bag if gone else []:
        bm = bmesh.new(); bm.from_mesh(o.data); bmesh.ops.delete(bm, geom=[v for v in bm.verts if tuple(v.co) in gone], context='VERTS'); bm.to_mesh(o.data); bm.free()
    coat = coattail(body, J, small)
    if coat:
        cloth, panel, C = coat
        BODY -= len(panel.data.polygons)  # includes the new row at the bend
    S = together(body); off = np.cumsum([0] + [len(o.data.vertices) for o in body]); T_ = spread(full, coat, J); M4 = placed(S['W'], T_); S['P'] = np.einsum('nij,nj->ni', M4[:, :3, :3], S['P']) + M4[:, :3, 3]; S['N'] = np.einsum('nij,nj->ni', M4[:, :3, :3], S['N'])
    for i, o in enumerate(body): o.data.vertices.foreach_set('co', S['P'][off[i]:off[i + 1]].ravel()); o.data.update()
    told = full.j['scenes'][0].get('extras', {}).get('figure', {}).get('areas', {})          # the cuts at their borders want triangles too
    toes = [((T_[n] @ [J[n][0], -J[n][2], J[n][1], 1.])[:3], .13 * scale, .4) for n in ('toeL', 'toeR') if n in J] + [((T_[n] @ [J[n][0], -J[n][2], J[n][1], 1.])[:3], .09 * scale, .35) for n in ('footL', 'footR') if n in J]
    ragged = any(p.startswith('frayleg') for p in full.j['scenes'][0].get('extras', {}).get('figure', {}).get('pieces', []))
    if scale < .85 or small and ragged: toes += [((T_[n] @ [J[n][0], -J[n][2], J[n][1] + .07 * scale, 1.])[:3], .11 * scale, .25) for n in ('footL', 'footR') if n in J]          # the low socks of a child, or a sock under torn trousers: its edge was cut slantwise, bare leg down to the shoe
    if scale > 1.3 and not small: toes += [((T_[n] @ [J[n][0], -J[n][2], J[n][1], 1.])[:3] * .5 + (T_[m] @ [J[m][0], -J[m][2], J[m][1], 1.])[:3] * .5, .15 * scale, .3) for n, m in (('armL', 'foreArmL'), ('armR', 'foreArmR')) if n in J and m in J]          # a giant's short sleeve: his arm swells below it and came through its light version (mega, shoving)
    if scale > 1.3:                                          # the helmet of a giant: cut down like the rest it shrinks by 2 cm, the chin looks out under the brim and the picture misses its dome
        eye = max(c[2] for c, _ in E.values()); up = S['P'][S['P'][:, 2] > eye + .4 * (S['P'][:, 2].max() - eye)] if S['P'][:, 2].max() > eye + .06 * scale else []
        if len(up) > 200: at = (up.min(0) + up.max(0)) / 2; toes.append((at, 1.15 * float(np.linalg.norm(up - at, axis=1).max()), .08 if small else .3))
    # Single layers (the skin at the neck, collars, the shirt above the belt once the coat is separate) want nearly a full voxel, or they fall to crumbs and leave a hole. It grows inward, 1 mm shows outside.
    # Another thickness lets the triangles fall elsewhere: light_cloth.sh asks for others where the clothes do not hold with this one
    thick = .005 if coat else float(os.environ.get('THICK', .0035))
    # the hair hides no cloth: it swings, and a collar left out below long hair is missing in a fall
    def skin(tris): b = [plain(o, 'BODY') for o in body]; b = K.join(b, 'BODY') if len(b) > 1 else b[0]; lod.shell(b, int(tris), .0042 * scale, head[1], 1.6, thick * scale, toes, block=tree(face), even=12, out=.001 * scale); creased(b, S, J); kneed(b, S, J, T_); return b, bordered(b, body, S['C'] + S['Q'], .012 * scale) if told else None
    b, cls = skin(BODY * (.85 if told else 1))
    if told and len(cls) > BODY: bpy.data.objects.remove(b); b, cls = skin(max(BODY * 1.85 - len(cls), BODY * .62))          # ragged hems on many colours
    while b.data.uv_layers: b.data.uv_layers.remove(b.data.uv_layers[0])
    K.unwrap(b, 80)
    cls, lid = lids(b, body, S, cls, .015 * scale)
    cls, lid, sock_web, sock_tone = ankles(b, body, S, J, T_, cls, lid, scale)
    bags = []
    if bag:                                                  # what can be lost (node "bag") is melted by itself and shares the picture
        Z = together(bag); M5 = placed(Z['W'], T_); Z['P'] = np.einsum('nij,nj->ni', M5[:, :3, :3], Z['P']) + M5[:, :3, 3]; Z['N'] = np.einsum('nij,nj->ni', M5[:, :3, :3], Z['N']); a = 0
        for o in bag: o.data.vertices.foreach_set('co', Z['P'][a:a + len(o.data.vertices)].ravel()); o.data.update(); a += len(o.data.vertices)
        q = [plain(o, 'BAG') for o in bag]; q = K.join(q, 'BAG') if len(q) > 1 else q[0]; lod.shell(q, BAG[small], .0042 * scale, head[1], 1., .002 * scale, even=12)
        while q.data.uv_layers: q.data.uv_layers.remove(q.data.uv_layers[0])
        K.unwrap(q, 80); bags = [q]
    if told:                                                 # every area gets pieces of the picture of its own, so that none runs into the other
        me = b.data; me.calc_loop_triangles(); uv = me.uv_layers.active.data
        for t, k in zip(me.loop_triangles, cls):
            for i in t.loops: uv[i].uv.x += .01 * (k // 16)
    # Bake each loose layer on its own so that a strap or coat edge cannot colour the clothes beneath.
    separate = []
    if bags: separate.append((bag, 'bag', bags[0]))
    if coat: separate.append(([cloth], 'coat', panel))
    K.pack([b] + [target for _, _, target in separate], lambda n: 1., CLOTH[2], 4)
    if separate:
        m, ok = painter(body, 'body', CLOTH[2], b, .012 * scale, True)
        for srcs, name, target in separate:
            m2, on = painter(srcs, name, CLOTH[2], target, .012 * scale, True)
            m = {k: np.where(on[..., None], m2[k], m[k]) for k in m}; ok |= on
        maps['body'] = filled(m, ok, CLOTH[2])
    else: maps['body'] = painter(body, 'body', CLOTH[2], b, .012 * scale)
    if lid.any(): shaded(maps['body']['color'], b, lid, cls)
    if sock_web.any(): paint_web(maps['body']['color'], maps['body']['orm'], b, sock_web, sock_tone)
    lost = [corners(q, Z, lambda M: (Z['C'] + Z['Q'])[M[0][0]], 1e-3, T_) for q in bags]; g = corners(b, S, lambda M: (S['C'] + S['Q'])[M[0][0]], 1e-3, T_, cls, lid)
    if coat:
        tail = corners(panel, C, lambda M: (C['C'] + C['Q'])[M[0][0]])
        tail['uv'] = (tail['uv'] * CLOTH[2] + CLOTH[:2]) / (WIDE, HIGH)
        loose.append(tail)
    for part, at in ((h, HEAD), (g, CLOTH), *((q, CLOTH) for q in lost)): part['uv'] = (part['uv'] * at[2] + at[:2]) / (WIDE, HIGH)
    if any(n.startswith('skirt') for n in J): sew_buttons(g, loose)
    parts = [g, h] + loose + locks(full, HAIRS - frame_tris, whole)
    for side, (c, r) in E.items(): Q, n, u, F = eyeball(c, r, X.get('splay', 0) * (1 if c[0] > 0 else -1), *([8, (35, 80)] if small else [])); parts.append(dict(P=Q, N=n, uv=u, S=np.full(len(Q), GLOW if X.get('glow') else EYES), F=F, W=[[(side, 1.)]] * len(Q), D={}))
    parts += lost
    names = [k for k in SHAPES if any(k in p['D'] and np.linalg.norm(p['D'][k], axis=1).max() > LEAST for p in parts)]; at = np.cumsum([0] + [len(p['P']) for p in parts]); wide = next((p['fl'].shape[1] for p in parts if 'fl' in p), 3); cat = lambda f: np.concatenate([f(p) for p in parts]); print('LIGHT triangles', dict(body=len(g['F']), head=len(h['F']), hair=sum(len(p['F']) for p in parts if 'fl' in p)))
    G = dict(P=GAME(cat(lambda p: p['P'])), N=GAME(cat(lambda p: p['N'])), uv=cat(lambda p: p['uv']), S=np.c_[cat(lambda p: p['S']), np.zeros(at[-1])], F=np.concatenate([p['F'] + i for p, i in zip(parts, at)]), W=[w for p in parts for w in p['W']], C=cat(lambda p: p.get('C', np.ones((len(p['P']), 3)))), fl=cat(lambda p: p.get('fl', np.zeros((len(p['P']), wide)))), D={k: GAME(cat(lambda p: p['D'].get(k, np.zeros((len(p['P']), 3))))) for k in names})
    for m in G['D'].values(): m[np.linalg.norm(m, axis=1) < 2e-4] = 0
    # the picture
    im = {'color': np.tile([.5, .5, .5, 1.], (HIGH, WIDE, 1)), 'orm': np.tile([1, .7, 0, 1.], (HIGH, WIDE, 1))}; put = lambda a, r: im[k].__setitem__((slice(r[1], r[1] + a.shape[0]), slice(r[0], r[0] + a.shape[1]), slice(0, 3)), a[..., :3])
    sheet = K.pixels(bpy.data.images.load(str(STRANDS))); y = np.linspace(0, sheet.shape[0], TILE[3] + 1).astype(int); x = np.linspace(0, sheet.shape[1] * SHEET, TILE[2] + 1).astype(int); tile = np.add.reduceat(np.add.reduceat(sheet[:, :x[-1], :3], y[:-1], 0), x[:-1], 1) / (np.diff(y)[:, None, None] * np.diff(x)[None, :, None])
    for k in im: put(maps['body'][k], CLOTH); put(maps['head'][k], HEAD); put(tile if k == 'color' else np.tile([1, .6, 0.], (TILE[3], TILE[2], 1)), TILE); put(painted(X) if k == 'color' else np.tile([1, .25, 0.], (EYE, EYE, 1)), SPOT); put(np.tile([1, 1, 1.] if k == 'color' else [1, .8, 0.], (PLAIN[2], PLAIN[2], 1)), PLAIN)
    areas.level(G['P'], G['uv'], G['S'][:, 0].astype(int) // 16, G['F'], im['color'], told, CLOTH, areas.accents(full)); G['uv'][:, 1] = 1 - G['uv'][:, 1]; write(full, out, G, full.names(), im, *((int(at[-1 - len(lost)]), sum(len(q['F']) for q in lost)) if lost else ()))


def write(full, out, G, jn, maps, start=None, lost=0):
    """the full file with its nodes and its skin, but this one mesh and these two pictures. The points from `start` on and the last `lost` triangles are the bag, a second mesh"""
    g = Glb(full.path); j = g.j; s = j['skins'][0]; ibm = g.raw(s['inverseBindMatrices']).astype(np.float32).copy(); N = j['nodes']; at = [i for i, n in enumerate(N) if 'mesh' in n]; own = next((i for i in at if N[i].get('name') == 'bag'), None) if lost else None; at = [i for i in at if i != own]
    for n in N: n['children'] = [c for c in n.get('children', []) if c not in at[1:]]; n.pop('children') if not n['children'] else 0
    for q in j['scenes']: q['nodes'] = [i for i in q['nodes'] if i not in at[1:]]
    for i in at[1:]: N[i] = dict(name=f'unused{i}')
    N[at[0]].update(mesh=0, skin=0, name='light'); j['skins'] = [s]; g.bin = bytearray(); j['bufferViews'] = []; j['accessors'] = []; s['inverseBindMatrices'] = g.add(ibm, 'MAT4'); k = len(G['P']); JI = np.zeros((k, 4), np.uint8); JW = np.zeros((k, 4), np.float32)
    for i, w in enumerate(G['W']):
        for e, (n, x) in enumerate(w): JI[i, e], JW[i, e] = jn.index(n), x
    f = np.float32; attrs = lambda q: dict(POSITION=g.add(G['P'][q].astype(f), 'VEC3', 34962), NORMAL=g.add(G['N'][q].astype(f), 'VEC3', 34962), TEXCOORD_0=g.add(G['uv'][q].astype(f), 'VEC2', 34962), JOINTS_0=g.add(JI[q], 'VEC4', 34962), WEIGHTS_0=g.add(JW[q], 'VEC4', 34962), _SURFACE=g.add(G['S'][q].astype(f), 'VEC2', 34962), COLOR_0=g.add(G['C'][q].astype(f), 'VEC3', 34962), _FLOW=g.add(G['fl'][q].astype(f), 'VEC%d' % G['fl'].shape[1], 34962)); A = attrs(slice(None, start)); T = []; tris = G['F'][:len(G['F']) - lost]; n0 = start or k
    for m in (m[:n0] for m in G['D'].values()):               # only the points that move are written
        q = np.flatnonzero(np.abs(m).max(1) > 0).astype(np.uint32); a, b = g.add(q[:, None], 'SCALAR'), g.add(m[q].astype(f), 'VEC3'); u, v = j['accessors'][a]['bufferView'], j['accessors'][b]['bufferView']; j['accessors'] = j['accessors'][:-2]
        j['accessors'].append(dict(componentType=5126, count=n0, type='VEC3', min=np.minimum(m.min(0), 0).tolist(), max=np.maximum(m.max(0), 0).tolist(), sparse=dict(count=len(q), indices=dict(bufferView=u, componentType=5125), values=dict(bufferView=v)))); T.append(dict(POSITION=len(j['accessors']) - 1))
    p = dict(attributes=A, indices=g.add(tris.ravel().astype(np.uint32)[:, None], 'SCALAR', 34963), material=0); p.update(targets=T) if T else 0; j['meshes'] = [dict(name='light', primitives=[p], **(dict(extras=dict(targetNames=list(G['D'])), weights=[0.] * len(T)) if T else {}))]; j['images'] = []
    if lost: j['meshes'].append(dict(name='bag', primitives=[dict(attributes=attrs(slice(start, None)), indices=g.add((G['F'][-lost:] - start).ravel().astype(np.uint32)[:, None], 'SCALAR', 34963), material=0)])); N[own].update(mesh=1, skin=0)
    for n in ('color', 'orm'):
        im = bpy.data.images.new('w' + n, WIDE, HIGH); im.colorspace_settings.name = 'Non-Color'; im.pixels.foreach_set(maps[n].astype(np.float32).ravel()); t = tempfile.mktemp('.webp'); im.filepath_raw = t; im.file_format = 'WEBP'; im.save(quality=92); d = open(t, 'rb').read(); os.remove(t); g.bin = g.bin + b'\0' * (-len(g.bin) % 4); j['bufferViews'].append(dict(buffer=0, byteOffset=len(g.bin), byteLength=len(d))); g.bin = g.bin + d; j['images'].append(dict(bufferView=len(j['bufferViews']) - 1, mimeType='image/webp', name='light_' + n))
    j['samplers'] = [dict(magFilter=9729, minFilter=9987)]; j['textures'] = [dict(sampler=0, extensions=dict(EXT_texture_webp=dict(source=i))) for i in (0, 1)]; j['materials'] = [dict(name='figure', doubleSided=True, pbrMetallicRoughness=dict(baseColorTexture=dict(index=0), metallicRoughnessTexture=dict(index=1)), occlusionTexture=dict(index=1))]
    j['extensionsUsed'] = sorted({e for e in j.get('extensionsUsed', []) if 'texture_webp' in e} | {'EXT_texture_webp'}); j['extensionsRequired'] = ['EXT_texture_webp']; g.save(out); print('LIGHT', Path(out).name, len(G['F']), 'triangles', k, 'corners', os.path.getsize(out) // 1024, 'KB', list(G['D']), flush=True)


if __name__ == '__main__': main()
