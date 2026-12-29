"""Game skeleton (joint names of Minor Incident), heat weights from the clean base body, weights for everything else."""
import bpy
import numpy as np
from mathutils import Vector
from mathutils.kdtree import KDTree
from .base import make_object

PARENT = dict(hip='root', torso='hip', spine='torso', chest='spine', neck='chest', head='neck', pony1='head', pony2='pony1', pony3='pony2', backpackSocket='chest')
for _s in 'LR':
    PARENT.update({k + _s: p + _s if p not in ('hip', 'chest', 'head') else p for k, p in dict(clavicle='chest', arm='clavicle', foreArm='arm', foreArmTwist='foreArm', hand='foreArm', thumb='hand',
                  index='hand', indexTip='index', middle='hand', middleTip='middle', little='hand', littleTip='little', weaponSocket='hand', leg='hip', shin='leg', knee='leg', foot='shin', toe='foot', eye='head').items()})


def ring_centre(b, a, c):
    v = b.border(a, c); assert v, f"face sets {a} and {c} share no border"
    return b.co[v].mean(0)


def joints(b, S):
    """Joint positions (metres, Blender axes) from the design and from the finger loops of the mesh. Left side, mirrored."""
    m = lambda x, d, y: S.to_m(np.array([x, d, y], float)); A = S.ARM['dst']; J = {k: m(*v) for k, v in S.JOINTS.items()}
    J['armL'], J['foreArmL'], J['handL'] = (m(*A[i]) for i in (0, 1, 2)); J['foreArmTwistL'] = (J['foreArmL'] + J['handL']) / 2
    for f, sets in dict(index=(278, 283), middle=(277, 279), little=(281, 286)).items(): J[f + 'L'] = ring_centre(b, 273, sets[0]); J[f + 'TipL'] = ring_centre(b, *sets)
    J['ringL'] = ring_centre(b, 273, 280); J['ringTipL'] = ring_centre(b, 280, 274); J['thumbL'] = b.co[b.verts('thumb')[b.co[b.verts('thumb'), 0] > 0]].mean(0) * .35 + ring_centre(b, 359, 285) * .65
    J['weaponSocketL'] = (J['handL'] + J['middleL']) / 2 * [1, 1, 1] + (J['thumbL'] - J['handL']) * .25; E = S.FACE['eye']; J['eyeL'] = m(E['x'], E['d'], E['y']); J['kneeL'] = J['shinL']
    for k in list(J):
        if k.endswith('L') and k[:-1] not in ('',): J[k[:-1] + 'R'] = J[k] * [-1, 1, 1]
    return J


def armature(J, name='rig'):
    """All joints with identity rest rotation in glTF (every bone points up): poses are plain world-axis turns."""
    arm = bpy.data.armatures.new(name); o = bpy.data.objects.new(name, arm); bpy.context.scene.collection.objects.link(o); bpy.context.view_layer.objects.active = o
    bpy.ops.object.mode_set(mode='EDIT'); names = ['root'] + [k for k in PARENT if k in J]
    for k in names:
        e = arm.edit_bones.new(k); e.head = Vector(J.get(k, (0, 0, 0))); e.tail = e.head + Vector((0, 0, .04)); e.roll = 0
    for k in names[1:]: arm.edit_bones[k].parent = arm.edit_bones[PARENT[k]]
    bpy.ops.object.mode_set(mode='OBJECT'); return o


BONES = [('hip', 'torso'), ('torso', 'spine'), ('spine', 'chest'), ('chest', 'neck'), ('neck', 'head'), ('clavicleL', 'armL'), ('armL', 'foreArmL'), ('foreArmL', 'handL'), ('handL', 'middleL'), ('thumbL', None), ('indexL', 'indexTipL'), ('indexTipL', None),
         ('middleL', 'middleTipL'), ('middleTipL', None), ('ringL', 'ringTipL'), ('ringTipL', None), ('littleL', 'littleTipL'), ('littleTipL', None), ('legL', 'shinL'), ('shinL', 'footL'), ('footL', 'toeL'), ('toeL', None)]


def heat_weights(b, J, head_top):
    """Blender's bone heat on the closed base body with real bone directions -> {joint: weight per base vertex}"""
    o = make_object('heat', b.co * 20, b.faces);          # x20: the solver gives up on small figures
    arm = bpy.data.armatures.new("heat"); a = bpy.data.objects.new('heatrig', arm); bpy.context.scene.collection.objects.link(a)
    bpy.context.view_layer.objects.active = a; bpy.ops.object.mode_set(mode='EDIT')
    def bone(n, h, t): e = arm.edit_bones.new(n); e.head, e.tail = Vector(h) * 20, Vector(t) * 20
    bone('head', J['head'], head_top)
    for x, y in BONES:
        for s in ((1, -1) if x.endswith('L') else (1,)):
            h = J[x]
            if y is not None: t = J[y]
            elif x == 'thumbL': h = J['handL'] * .45 + J['thumbL'] * .55; t = J['thumbL'] + (J['thumbL'] - J['handL']) * .75
            elif x == 'toeL': t = h + np.array([.006, -.045, 0])
            else: t = h + (h - J[x.replace('Tip', '')]) * .95
            k = np.array([s, 1, 1]); bone(x[:-1] + 'LR'[s < 0] if x.endswith('L') else x, h * k, t * k)
    bpy.ops.object.mode_set(mode='OBJECT'); bpy.ops.object.select_all(action='DESELECT'); o.select_set(True); a.select_set(True); bpy.context.view_layer.objects.active = a
    bpy.ops.object.parent_set(type='ARMATURE_AUTO'); names = [g.name for g in o.vertex_groups]; W = np.zeros((len(b.co), len(names)))
    for v in o.data.vertices:
        for g in v.groups: W[v.index, g.group] = g.weight
    empty = W.sum(1) < 1e-4; print('heat: vertices without weight', int(empty.sum())); assert empty.mean() < .05, 'bone heat failed'
    W = dict(zip(names, W.T)); hd = b.verts('skull', 'socket', 'lid', 'eyebag', 'nose', 'ear', 'mouthbag')   # the skull is rigid
    for k in W: W[k] = W[k].copy(); W[k][hd] = k == 'head'
    W['head'][empty] = 1
    for s in 'LR':
        for t in ('', 'Tip'): r = W.pop('ring' + t + s); W['middle' + t + s] = W['middle' + t + s] + r * .5; W['little' + t + s] = W['little' + t + s] + r * .5
        ax = J['hand' + s] - J['foreArm' + s]; t = np.clip(((b.co - J['foreArm' + s]) @ ax) / (ax @ ax), 0, 1); k = np.clip((t - .25) / .75, 0, 1) * .75; W['foreArmTwist' + s] = W['foreArm' + s] * k; W['foreArm' + s] = W['foreArm' + s] * (1 - k)
    for k in W: W[k] = b.smooth_field(W[k], 2)
    bpy.data.objects.remove(o); bpy.data.objects.remove(a); return W


class Weights:
    """Weights of any piece from the skin below it. Give the normals N of the piece: then only skin that faces the same way counts.
    Without them the side of a shirt takes the weights of the arm that hangs beside it and tears when the arm lifts."""

    def __init__(self, b, W, faces=None):
        self.W = W; self.N = b.normals(); self.names = list(W); self.M = np.stack([W[k] for k in self.names], 1); self.k = KDTree(len(b.co)); [self.k.insert(p, i) for i, p in enumerate(b.co)]; self.k.balance()

    def near(self, P, n=6, N=None):
        out = np.zeros((len(P), len(self.names)))
        for i, p in enumerate(P):
            h = self.k.find_n(p, n if N is None else 80)
            if N is not None: h = [q for q in h if self.N[q[1]] @ N[i] > .3][:n] or h[:n]
            w = np.array([1 / (d + 1e-4) for _, _, d in h]); out[i] = (w / w.sum()) @ self.M[[v for _, v, _ in h]]
        return {k: out[:, j] for j, k in enumerate(self.names)}

    def band(self, P): N = P - P.mean(0); return self.near(P, N=N / np.maximum(np.linalg.norm(N, axis=1, keepdims=True), 1e-9))     # cuffs, wristbands, belts: closed rings round a limb

    def rigid(self, P): w = self.near(P); return {k: np.full(len(P), v.mean()) for k, v in w.items()}


def shed(V, table):
    """moves weight to other joints, e.g. a rucksack strap must not follow the upper arm: shed(V, dict(arm='clavicle', foreArm='clavicle')). Both sides."""
    for a, t in table.items():
        for s in 'LR':
            j, k = (a + s, t + s) if a + s in V else (a, t)
            if k not in V and t in V: k = t
            if j in V: V[k] = V.get(k, 0) + V[j]; V[j] = V[j] * 0
    return V


def settle(V, faces, times=6):
    """evens out the weights over the piece's own mesh, so neighbours never pull apart"""
    k = list(V); M = np.stack([V[j] for j in k], 1); E = np.array(sorted({tuple(sorted((f[i], f[(i + 1) % len(f)]))) for f in faces for i in range(len(f))})); c = np.bincount(E.ravel(), minlength=len(M))[:, None]
    for _ in range(times): q = np.zeros_like(M); np.add.at(q, E[:, 0], M[E[:, 1]]); np.add.at(q, E[:, 1], M[E[:, 0]]); M = np.where(c > 0, .5 * M + .5 * q / np.maximum(c, 1), M)
    return {j: M[:, i] for i, j in enumerate(k)}


# Clean cuts. The game takes a limb off by dropping every triangle that touches a vertex with more than half of its weight on the limb.
# So every piece that crosses the cut gets an edge loop exactly on one plane, and the weights are held on their side of one half.
# plane = (centre, axis towards the limb, radius of limb and sleeve), metres.
def _limb(P, N, plane): c, ax, r = plane; d = (P - c) @ ax; q = P - c - d[:, None] * ax; m = np.linalg.norm(q, axis=1); return d, (m < r) & ((N * q).sum(1) > -.1 * np.maximum(m, 1e-9))


def cut_loop(o, plane):
    """edge loop on the plane, only round the limb (the trunk beside it stays whole)"""
    import bmesh
    c, ax, r = plane; bm = bmesh.new(); bm.from_mesh(o.data); fs = list(bm.faces); P = np.array([f.calc_center_median() for f in fs]); N = np.array([f.normal for f in fs]); d, on = _limb(P, N, plane); g = [f for f, x, y in zip(fs, d, on) if y and abs(x) < r]
    g += list({e for f in g for e in f.edges}) + list({v for f in g for v in f.verts}); n = len(bm.verts); bmesh.ops.bisect_plane(bm, geom=g, dist=1e-5, plane_co=tuple(c), plane_no=tuple(ax)); print('cut loop', o.name, len(bm.verts) - n, 'vertices'); bm.to_mesh(o.data); bm.free()


def hold_cut(V, P, N, plane, limb, rest, whole=False, faces=None):
    """limb = its joints, first the main one; rest = joint that takes over on the body side. whole: the piece belongs to the limb;
    faces: also reach rims and linings, whose normals say nothing, by walking over the mesh from the loop outwards"""
    d, on = _limb(P, N, plane); L = sum(V.get(k, 0) for k in limb) + np.zeros(len(P)); T = sum(V.values()); off = np.full(len(P), True) if whole else on & (d > 2e-5)
    if faces is not None and not whole:
        c, ax, r = plane; q = P - c; free = (d > 2e-5) & (np.linalg.norm(q - d[:, None] * ax, axis=1) < 1.4 * r); off = off & (d > .15 * r) & free
        for _ in range(60):
            n = off.sum()
            for f in faces:
                f = [v for v in f if free[v]]
                if len(f) > 1 and off[f].any(): off[f] = True
            if off.sum() == n: break
    near = np.linalg.norm(P - plane[0], axis=1) < 2.6 * plane[2]; aim = np.where(off, np.maximum(L, .54 * T), np.where(near, np.minimum(L, .46 * T), L))
    for k in V: V[k] = V[k] * (np.where(L > 1e-6, aim / np.maximum(L, 1e-6), 1) if k in limb else np.where(T - L > 1e-6, (T - aim) / np.maximum(T - L, 1e-6), 1))
    V[limb[0]] = V[limb[0]] + np.where(L > 1e-6, 0, aim); V[rest] = V[rest] + np.where(T - L > 1e-6, 0, T - aim); return V


def assign(o, W, limit=4):
    names = [k for k in W if W[k].max() > 1e-3]; M = np.stack([W[k] for k in names], 1); r = np.argsort(-M, 1); 
    for i, q in enumerate(r): M[i, q[limit:]] = 0
    M[M < .01] = 0; M /= np.maximum(M.sum(1, keepdims=True), 1e-9)
    for j, k in enumerate(names):
        g = o.vertex_groups.new(name=k)
        for i in np.flatnonzero(M[:, j]): g.add([int(i)], float(M[i, j]), 'REPLACE')
