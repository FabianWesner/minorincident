"""Test material for the motion: the bodies of filmfig/kit/bodies.json, dressed, with joints and weights, as small GLB files.

    nice -n 10 /opt/homebrew/bin/blender -b --factory-startup -P tools/filmmotion/bodies.py -- child stout"""
import json, os, struct, sys
sys.path.insert(0, os.path.join(os.path.dirname(os.path.dirname(os.path.abspath(__file__))), 'filmfig')); sys.dont_write_bytecode = True
NAMES = sys.argv[sys.argv.index('--') + 1:]; sys.argv = sys.argv[:1]
import numpy as np
from kit import body, rig
from kit.wardrobe import look

OUT = '/Users/wesner/Workspace/mi-pixar/motion/bodies/'


def triangles(F): return np.array([(f[0], f[i], f[i + 1]) for f in F for i in range(1, len(f) - 1)], np.uint32)


def write(path, J, parts):
    names = ['root'] + [k for k in rig.PARENT if k in J]; at = {k: look.FIG(np.asarray(J.get(k, (0, 0, 0)), float)[None])[0] for k in names}; at['root'] = np.zeros(3); blob, views, acc = b'', [], []
    def put(a, kind, typ, target=None):
        nonlocal blob
        a = np.ascontiguousarray(a); acc.append(dict(bufferView=len(views), componentType=typ, count=len(a), type=kind, **(dict(min=a.min(0).tolist(), max=a.max(0).tolist()) if kind == 'VEC3' else {}))); views.append(dict(buffer=0, byteOffset=len(blob), byteLength=a.nbytes, **({'target': target} if target else {}))); blob += a.tobytes(); blob += b'\0' * (-len(blob) % 4); return len(acc) - 1
    prims, mats = [], []
    for name, color, P, F, W in parts:
        T = triangles(F); used, T = np.unique(T, return_inverse=True); T = T.reshape(-1, 3).astype(np.uint32); P = look.FIG(np.asarray(P, float)[used]).astype(np.float32); n = np.zeros_like(P); c = np.cross(P[T[:, 1]] - P[T[:, 0]], P[T[:, 2]] - P[T[:, 0]])
        for i in range(3): np.add.at(n, T[:, i], c)
        n /= np.maximum(np.linalg.norm(n, axis=1, keepdims=True), 1e-12); have = [k for k in W if k in names]; M = np.stack([np.asarray(W[k], float)[used] for k in have] + [np.zeros(len(used))] * 3, 1); o = np.argsort(-M, 1)[:, :4]; w = np.take_along_axis(M, o, 1); w /= np.maximum(w.sum(1, keepdims=True), 1e-9); j = np.array([names.index(k) for k in have] + [0] * 3)[o]
        prims.append(dict(attributes=dict(POSITION=put(P, 'VEC3', 5126, 34962), NORMAL=put(n.astype(np.float32), 'VEC3', 5126, 34962), JOINTS_0=put(j.astype(np.uint8), 'VEC4', 5121, 34962), WEIGHTS_0=put(w.astype(np.float32), 'VEC4', 5126, 34962)), indices=put(T.reshape(-1), 'SCALAR', 5125, 34963), material=len(mats))); mats.append(dict(name=name, pbrMetallicRoughness=dict(baseColorFactor=[*color, 1], roughnessFactor=.8, metallicFactor=0)))
    inv = np.tile(np.eye(4), (len(names), 1, 1)); inv[:, 3, :3] = [-at[k] for k in names]; ib = put(inv.reshape(-1, 16).astype(np.float32), 'MAT4', 5126)
    nodes = [dict(name=k, translation=(at[k] - (at[rig.PARENT[k]] if k in rig.PARENT else 0)).tolist()) for k in names]
    for i, k in enumerate(names):
        c = [names.index(q) for q in names if rig.PARENT.get(q) == k]
        if c: nodes[i]['children'] = c
    nodes.append(dict(name='figure', mesh=0, skin=0)); head = json.dumps(dict(asset=dict(version='2.0'), scene=0, scenes=[dict(nodes=[0, len(names)])], nodes=nodes, meshes=[dict(name='figure', primitives=prims)], materials=mats, skins=[dict(joints=list(range(len(names))), inverseBindMatrices=ib, skeleton=0)], accessors=acc, bufferViews=views, buffers=[dict(byteLength=len(blob))])).encode(); head += b' ' * (-len(head) % 4)
    with open(path, 'wb') as f: f.write(struct.pack('<4sIIII', b'glTF', 2, 28 + len(head) + len(blob), len(head), 0x4E4F534A) + head + struct.pack('<II', len(blob), 0x004E4942) + blob)


for name in NAMES:
    b, J, W, hidden, pieces, k = look.ours(name, False, ['hoodie', 'jeans', 'sneaker']); F = [f for f in b.faces if not all(hidden[i] for i in f)]; head = look.neutral(b) if b.table.get('neutral') else None
    if head: h = head[0]; F = [f for f in F if not any(b.parts['head'][i] > .5 or b.man[i, 2] > body.LAND['neck'] and b.co[i, 1] < h[:, 1].mean() - .3 * np.ptp(h[:, 1]) for i in f)]
    kind = look.dressed(b, F, False, True); parts = [(m, c, b.co, [f for f, q in zip(F, kind) if q == i], W) for i, (m, c) in enumerate((('skin', (.6, .36, .24)), ('denim', (.09, .08, .1)), ('cloth_top', (.65, .55, .46)))) if i in kind]
    if head: parts.append(('skin', (.6, .36, .24), head[0], head[1], {'head': np.ones(len(head[0]))}))
    parts += [(next((c for w, c in (('denim', 'denim'), ('jean', 'denim'), ('rubber', 'rubber'), ('leather', 'leather'), ('sole', 'rubber')) if w in a), 'cloth') + '_' + n, (.12, .1, .09), P, G, V) for n, P, G, a, V, sub in pieces]
    write(f'{OUT}{name}.glb', J, parts); print('BODY', name, 'tall', round(float(b.co[:, 2].max()), 3), 'triangles', sum(len(triangles(p[3])) for p in parts), sorted({(p[0], q[3]) for p, q in zip(parts[-len(pieces):], pieces)})[:60] if name == NAMES[0] else '', flush=True)
