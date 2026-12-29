"""Shield of a riot policeman, a thing for the left arm (not part of a figure), the file and its two light versions:
    sh tools/filmfig/blender.sh -P tools/filmfig/kit/shield.py -- OUT.glb TALL SHOULDERS FOREARM EYES        writes OUT.glb OUT.lod1.glb OUT.lod2.glb
TALL = height of the figure, SHOULDERS = its width there, FOREARM = elbow to fist, EYES = height of its eyes above the raised fist. Metres, axes of the file: origin in the middle of the grip,
+z away from the body, +y up, x the width (+x to his left, where the elbow is). Nodes `grip`, `strap`, `low`. One mesh, colours at the corners."""
import sys, os
sys.path.insert(0, os.path.dirname(os.path.dirname(os.path.abspath(__file__)))); sys.dont_write_bytecode = True
import bpy, numpy as np
from kit import base, wear as W
from kit.mat import srgb

A = sys.argv[sys.argv.index('--') + 1:]; OUT = A[0]; TALL, WIDE, FORE, EYES = map(float, A[1:5])
H, B = .55 * TALL, 1.12 * WIDE; MID, LOW, TOP = .5 * FORE, -.56 * H, .44 * H; GAP, THICK, R = .072, .007, 1.15 * B          # GAP: from the axis of the forearm to the plate, R: how round it is
PLATE, RIM, PANE, HOLD, MARK = '#2b3547', '#171a20', '#9db4c0', '#1f2126', '#66718a'


def at(x, y, off=0.): a = (np.asarray(x, float) - MID) / R; r = R + np.asarray(off, float); return np.stack([MID + r * np.sin(a), np.asarray(y, float) + 0 * a, GAP + THICK - R + r * np.cos(a)], -1)          # off: in front of the outer face


def outline(n, half, tall, cy, corner):
    """round corners, n points in each, counted against the clock seen from outside"""
    q = [(sx * (half - corner), sy * (tall / 2 - corner), k) for k, (sx, sy) in enumerate([(1, 1), (-1, 1), (-1, -1), (1, -1)])]
    return np.array([(MID + x + corner * np.cos(a), cy + y + corner * np.sin(a)) for x, y, k in q for a in np.linspace(k, k + 1, n) * np.pi / 2])


def plate(n, m, half, tall, cy, corner, front, back):
    """a sheet between the depths `front` and `back` that follows the curve: m columns, rows close at the rounded corners"""
    y = np.unique(np.round(np.r_[-tall / 2 + corner * (1 - np.cos(np.linspace(0, np.pi / 2, n))), tall / 2 - corner * (1 - np.cos(np.linspace(0, np.pi / 2, n)))], 6)); d = np.clip(np.abs(y) - (tall / 2 - corner), 0, corner); w = half - corner + np.sqrt(np.maximum(corner ** 2 - d ** 2, 0)); u = np.linspace(-1, 1, m); X = MID + w[:, None] * u; Y = cy + np.repeat(y[:, None], m, 1); k = len(y)
    V = np.vstack([at(X, Y, front).reshape(-1, 3), at(X, Y, back).reshape(-1, 3)]); g = lambda i, j: i * m + j; F = [(g(i, j), g(i, j + 1), g(i + 1, j + 1), g(i + 1, j)) for i in range(k - 1) for j in range(m - 1)]; F += [tuple(v + k * m for v in f[::-1]) for f in F]
    ring = [g(0, j) for j in range(m)] + [g(i, m - 1) for i in range(1, k)] + [g(k - 1, j) for j in range(m - 2, -1, -1)] + [g(i, 0) for i in range(k - 2, 0, -1)]; return V, F + [(a, a + k * m, b + k * m, b) for a, b in zip(ring, ring[1:] + ring[:1])]


def build(level):
    n, m, seg = [(4, 7, 6), (3, 5, 4), (2, 3, 4)][level]; parts = [(plate(n, m, B / 2, H, (TOP + LOW) / 2, .055, 0., -THICK), PLATE)]
    def ring(c, half, tall, cy, corner, r, color): Q = outline(n, half, tall, cy, corner); P = at(Q[:, 0], Q[:, 1], -THICK / 2); parts.append((W.tube(P, r, seg if level < 2 else 4, True, up=(P - at(MID, cy, -R))), color))
    if level < 2: ring(0, B / 2, H, (TOP + LOW) / 2, .055, .0085, RIM)
    eye = min(EYES, TOP - .085); parts.append((plate(max(n - 1, 2), m, .33 * B, .085, eye, .02, .0035, -THICK - (.0035 if level < 2 else .016)), PANE))          # three columns cut the curve short: there the pane reaches further back
    if level == 0: ring(0, .33 * B, .085, eye, .02, .006, RIM)
    line = lambda *p: np.array(p, float); y = .055; back = float(at(0, 0, -THICK / 2)[2]); hold = float(at(FORE, 0, -THICK / 2)[2])          # bar: between two brackets on the plate
    parts.append((W.tube(line((0, -y, back), (0, -y, .012), (0, -y + .012, 0), (0, y - .012, 0), (0, y, .012), (0, y, back)), .015 if level < 2 else .013, seg, up=(1, 0, 0)), HOLD))
    k = [12, 8, 5][level]; q = np.linspace(-.12 * np.pi, 1.12 * np.pi, k); arm = .066; P = np.stack([0 * q + FORE, arm * np.cos(q), hold - (hold + .058) * np.maximum(np.sin(q), 0)], 1); parts.append((W.ribbon(P, np.stack([0 * q, np.cos(q), -np.sin(q)], 1), .045, .005, k), HOLD))
    if level == 0:                                       # scratches: strokes a hair in front of the plate
        r = np.random.default_rng(7)
        for _ in range(22):
            x, y0, a, l, w = MID + r.uniform(-.40, .40) * B, r.uniform(LOW + .07, TOP - .20), r.normal(.6, .35) * r.choice([1, 1, -1]), r.uniform(.03, .11), r.uniform(.0012, .0028); t = np.array([-1, 0, 1.]) * l / 2; e = np.array([.15, 1, .15]) * w; X = x + t * np.cos(a); Y = y0 + t * np.sin(a); s, c = np.sin(a), np.cos(a)
            parts.append(((np.vstack([at(X + s * e, Y - c * e, .0008), at(X - s * e, Y + c * e, .0008)]), [(0, 1, 4, 3), (1, 2, 5, 4)]), MARK))
    V, F, C = [], [], []; c0 = 0
    for (v, f), c in parts: V.append(v); F += [tuple(int(i) + c0 for i in q) for q in f]; C.append(np.tile(srgb(c), (len(v), 1))); c0 += len(v)
    V, C = np.vstack(V), np.vstack(C); bpy.ops.wm.read_factory_settings(use_empty=True); o = base.make_object('shield', np.stack([V[:, 0], -V[:, 2], V[:, 1]], 1), F); me = o.data          # glTF turns z up into y up
    a = me.color_attributes.new('Color', 'FLOAT_COLOR', 'POINT'); a.data.foreach_set('color', np.c_[C, np.ones(len(C))].astype(np.float32).ravel()); me.color_attributes.active_color = a; me.polygons.foreach_set('use_smooth', [True] * len(me.polygons)); me.set_sharp_from_angle(angle=np.radians(40))
    m_ = bpy.data.materials.new('plastic_shield'); m_.use_nodes = True; k_ = m_.node_tree.nodes.new('ShaderNodeVertexColor'); k_.layer_name = 'Color'; p = m_.node_tree.nodes['Principled BSDF']; m_.node_tree.links.new(k_.outputs[0], p.inputs['Base Color']); p.inputs['Roughness'].default_value = .42; me.materials.append(m_)
    for name, (x, y_, z) in (('grip', (0, 0, 0)), ('strap', (FORE, 0, 0)), ('low', at(MID, LOW, -THICK / 2))): e = bpy.data.objects.new(name, None); e.location = (x, -z, y_); bpy.context.scene.collection.objects.link(e); e.parent = o
    f = OUT if not level else OUT.replace('.glb', f'.lod{level}.glb'); bpy.ops.export_scene.gltf(filepath=f, export_format='GLB', export_yup=True); print('SHIELD', f, sum(len(q) - 2 for q in F), 'triangles, x', V[:, 0].min().round(3), V[:, 0].max().round(3), 'y', V[:, 1].min().round(3), V[:, 1].max().round(3), 'z', V[:, 2].min().round(3), V[:, 2].max().round(3))


for level in range(3): build(level)
