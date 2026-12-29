"""Big fleshy hands: the vertices of a finished hand are pulled onto a soft body made of its own joints (sausage fingers, domed knuckles,
ball of the thumb). Topology, UV and weights stay valid. Every finger is pulled onto its own body only, so neighbours never melt together.
All in sheet pixels, left hand; form = dict(palm=[(from, to, r0, r1)], fingers={name: dict(joints, r, dome, belly)})."""
import numpy as np


def smin(a, b, k): h = np.clip(.5 + .5 * (b - a) / k, 0, 1); return b * (1 - h) + a * h - k * h * (1 - h)


def capsule(p, a, b, r0, r1, belly=0.):
    d = b - a; t = np.clip((p - a) @ d / (d @ d), 0, 1); return np.linalg.norm(p - a - t[:, None] * d, axis=1) - (r0 + (r1 - r0) * t + belly * np.sin(np.pi * t))


def outside(J, k):
    """direction of the back of the finger at joint k"""
    a, c = J[k] - J[k - 1], J[k + 1] - J[k]; o = a / np.linalg.norm(a) - c / np.linalg.norm(c); return o / np.linalg.norm(o)


def finger(p, D):
    J, r = np.array(D['joints'], float), list(D['r']); e = J[-1] - J[-2]; J[-1] = J[-1] - e / np.linalg.norm(e) * r[-1]; d = None
    for i in range(len(J) - 1):
        q = capsule(p, J[i], J[i + 1], r[i], r[i + 1], D.get('belly', 1.2)); d = q if d is None else smin(d, q, 5.)
    for k, (h, s) in D.get('dome', {}).items():                  # knuckles: a flat ball on the back of the joint
        o = np.array(D['up'], float) if k == 0 else outside(J, k); d = smin(d, np.linalg.norm(p - J[k] - o * h, axis=1) - s, 9.)
    return d


def body(p, form, name):
    d = None
    for a, b, r0, r1 in form['palm']: q = capsule(p, np.array(a, float), np.array(b, float), r0, r1); d = q if d is None else smin(d, q, 14.)
    names = form['fingers'] if name == 'palm' else (name,)
    for n in names: d = smin(d, finger(p, form['fingers'][n]), 7. if n != 'thumb' else 12.)
    return d


def pull(b, P, FW, form, rounds=14, out=2.2):
    """P = vertices (left half matters), FW = membership per finger and palm (giant.finger_weights); out: the subdivision takes that much away again"""; grow = out
    on = np.flatnonzero((b.hw > .02) & (P[:, 0] > 0)); W = {k: w[on] for k, w in FW.items()}; idx = {v: i for i, v in enumerate(on)}; E = np.array([(idx[a], idx[c]) for a, c in b.edges if a in idx and c in idx]); n = len(on); deg = np.maximum(np.bincount(E.ravel(), minlength=n), 1)[:, None]; p = P[on].copy(); rim = deg[:, 0] < 3
    def field(q): return sum(w * np.where(w > 1e-3, body(q, form, k) - grow, 0) for k, w in W.items())
    for it in range(rounds):
        if it < rounds - 2: s = np.zeros_like(p); np.add.at(s, E[:, 0], p[E[:, 1]]); np.add.at(s, E[:, 1], p[E[:, 0]]); p = np.where(rim[:, None], p, p + .35 * (s / deg - p))
        d = field(p); g = np.stack([(field(p + e) - field(p - e)) for e in np.eye(3) * .5], 1); g /= np.maximum(np.linalg.norm(g, axis=1, keepdims=True), 1e-6); p = p - np.clip(d, -14, 14)[:, None] * g
    out = P.copy(); out[on] = p; return out


def weights(b, W, px, form, FW, sides='LR'):
    """round joints: long soft blends at the knuckles (bone heat leaves single corners there, which stand out as spikes in a fist)"""
    st = lambda x: (lambda t: t * t * (3 - 2 * t))(np.clip(x, 0, 1)); pairs = dict(index=[('index', 1.)], middle=[('middle', 1.)], ring=[('middle', .5), ('little', .5)], little=[('little', 1.)])
    for s in sides:
        q = px * [1 if s == 'L' else -1, 1, 1]; own = q[:, 0] > 0; old = {k: W[k].copy() for k in W}; F = sum(W[f + s] for f in ('index', 'indexTip', 'middle', 'middleTip', 'little', 'littleTip')); lost = np.zeros(len(q))
        N = {f + t + s: np.zeros(len(q)) for f in ('index', 'middle', 'little') for t in ('', 'Tip')}; total = np.zeros(len(q))
        for f, L in pairs.items():
            D = form['fingers'][f]; J = np.array(D['joints'], float); r = D['r']; u = [(J[k + 1] - J[k]) / np.linalg.norm(J[k + 1] - J[k]) for k in range(3)]; w0 = np.array(form['wrist'], float); m = J[0] - w0; m /= np.linalg.norm(m)
            a = m + u[0]; a /= np.linalg.norm(a); c = u[0] + u[1]; c /= np.linalg.norm(c); k0 = st(((q - J[0]) @ a) / (2.1 * r[0]) + .42); far = st(((q - J[1]) @ c) / (1.9 * r[1]) + .5); share = np.clip(FW[f] * 1.0 + FW['palm'] * np.exp(-(((q - J[0]) ** 2).sum(1)) / (1.0 * r[0]) ** 2) , 0, 1) * own
            for n, k in L: N[n + s] += share * k0 * (1 - far) * k; N[n + 'Tip' + s] += share * k0 * far * k
        total = sum(N.values()); over = np.maximum(total, 1); on = own & (b.hw > .02)
        for k in N: W[k] = np.where(on, N[k] / over, 0)
        rest = 1 - np.minimum(total, 1); T = np.where(on, old['thumb' + s], 0); T = np.minimum(b.smooth_field(T, 3), rest); left = np.maximum(old['hand' + s] + old['foreArm' + s] + old['foreArmTwist' + s] + old['arm' + s], 1e-6)
        W['thumb' + s] = np.where(on, T, old['thumb' + s])
        for k in ('hand', 'foreArm', 'foreArmTwist', 'arm'): W[k + s] = np.where(on, (rest - T) * old[k + s] / left, old[k + s])
        lone = on & (sum(old[k + s] for k in ('hand', 'foreArm', 'foreArmTwist', 'arm')) < 1e-5); W['hand' + s] = np.where(lone, rest - T, W['hand' + s])


def refine(o, b, bid, tris, K_):
    """game mesh: the hands get one more level, every corner lies on the smooth film surface, then they are reduced to `tris` in all.
    o = game body, bid = name of the attribute with the base vertex"""
    import bpy, bmesh
    from mathutils.kdtree import KDTree
    get = lambda me: (lambda t: (me.vertices.foreach_get('co', t), t.reshape(-1, 3))[1])(np.zeros(len(me.vertices) * 3)); s = o.copy(); s.data = o.data.copy(); s.modifiers.clear(); bpy.context.scene.collection.objects.link(s); m = s.modifiers.new('s', 'SUBSURF'); m.levels = 1; m.use_limit_surface = True
    L = get(s.evaluated_get(bpy.context.evaluated_depsgraph_get()).to_mesh()); bpy.data.objects.remove(s); P0 = get(o.data); ed = [tuple(e.vertices) for e in o.data.edges]; fc = [tuple(f.vertices) for f in o.data.polygons]; assert len(L) == len(P0) + len(ed) + len(fc)      # corners, middles of edges, middles of faces
    ids = np.zeros(len(P0), int); o.data.attributes[bid].data.foreach_get('value', ids); hand = b.hw[ids] > .3; src = np.r_[ids, ids[[e[0] for e in ed]], ids[[f[0] for f in fc]]]; kd = KDTree(len(L)); [kd.insert(q, i) for i, q in enumerate([*P0, *[(P0[i] + P0[j]) / 2 for i, j in ed], *[P0[list(f)].mean(0) for f in fc]])]; kd.balance()
    bm = bmesh.new(); bm.from_mesh(o.data); bm.verts.ensure_lookup_table(); F = [f for f in bm.faces if all(hand[v.index] for v in f.verts)]; E = {e for f in F for e in f.edges}
    bmesh.ops.subdivide_edges(bm, edges=list(E), cuts=1, use_grid_fill=True); bm.to_mesh(o.data); bm.free(); me = o.data; P = get(me); w = np.zeros(len(P)); off = 0.
    for i, p in enumerate(P):
        _, k, d = kd.find(p); off = max(off, d); me.attributes[bid].data[i].value = int(src[k]); w[i] = b.hw[src[k]]; P[i] = p + (L[k] - p) * min(w[i] * 1.5, 1)
    assert off < 1e-4, off
    me.vertices.foreach_set('co', P.ravel()); me.update(); tri = lambda ps: sum(len(p.vertices) - 2 for p in ps); H = tri(p for p in me.polygons if all(w[v] > .3 for v in p.vertices)); A = tri(me.polygons); g = o.vertex_groups.new(name='h'); [g.add([int(i)], 1., 'REPLACE') for i in np.flatnonzero(w > .35)]
    m = o.modifiers.new('d', 'DECIMATE'); m.ratio = (A - H + tris) / A; m.vertex_group = 'h'; m.vertex_group_factor = 10.; me = bpy.data.meshes.new_from_object(o.evaluated_get(bpy.context.evaluated_depsgraph_get())); o.modifiers.clear(); o.vertex_groups.clear(); o.data = me; print('HANDS', H, '->', tri(me.polygons) - (A - H), 'triangles')


class Exact:
    """weights read inside the faces of the base mesh instead of from its nearest corner: no steps on a finer mesh"""
    def __init__(self, b, W):
        from mathutils.bvhtree import BVHTree
        self.b, self.W = b, W; self.T = BVHTree.FromPolygons([tuple(v) for v in b.co], [tuple(f) for f in b.faces])

    def __call__(self, P, N=None):
        from mathutils import Vector
        from mathutils.interpolate import poly_3d_calc
        out = {k: np.zeros(len(P)) for k in self.W}
        for i, p in enumerate(P):
            q, _, f, _ = self.T.find_nearest(p)
            if N is not None:                                    # the skin of the neighbouring finger is closer than one thinks, but looks the other way
                C = [c for c in self.T.find_nearest_range(p, .05) if c[1].dot(Vector(N[i])) > .2]
                if C: q, _, f, _ = min(C, key=lambda c: c[3])
            f = self.b.faces[f]; w = poly_3d_calc([Vector(self.b.co[v]) for v in f], q)
            for k, M in self.W.items(): out[k][i] = sum(M[v] * a for v, a in zip(f, w))
        return out
