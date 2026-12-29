"""Fewer draws: the hard and woven classes of one mesh become one piece with one material `figure`; the class stands at the vertex.
python3 kit/surface.py IN.glb OUT.glb [--skin]     (--skin: skin joins too, for the far figures)
_SURFACE = (number of the class in tools/filmlab/surfaces.ts + 16 * area of kit/areas.py, stitch width in metres). Pieces of two materials share no vertices, so no triangle lies across a border."""
import copy, sys
from pathlib import Path
import numpy as np
sys.dont_write_bytecode = True; sys.path.insert(0, str(Path(__file__).resolve().parents[1]))
from kit.glbio import Glb
CLASSES = ['skin', 'hair', 'cloth', 'denim', 'leather', 'rubber', 'metal', 'teeth', 'eye', 'cornea', 'emissive']; JOIN = {'cloth', 'denim', 'leather', 'rubber', 'metal', 'teeth'}


def merge(g, join=JOIN):
    M = g.j['materials']; cls = lambda p: M[p['material']]['name'].split('_')[0]; look = None
    for m in g.j['meshes']:
        L = [p for p in m['primitives'] if cls(p) in join]
        if not L: continue
        if look is None: q = copy.deepcopy(M[L[0]['material']]); q['name'] = 'figure'; q.pop('extras', None); w = g.j['scenes'][0].get('extras', {}).get('figure', {}).get('weaves'); q.update(extras=dict(weaves=w)) if w else None; M.append(q); look = len(M) - 1
        n = [g.j['accessors'][p['attributes']['POSITION']]['count'] for p in L]; keys = set.intersection(*[set(p['attributes']) for p in L]); A = {}
        for k in sorted(keys):
            X = [g.raw(p['attributes'][k]) for p in L]; t = max((x.dtype for x in X), key=lambda t: t.itemsize)
            if k.startswith(('WEIGHTS', 'TEXCOORD')) and len({x.dtype for x in X}) > 1: X = [g.get(p['attributes'][k]) for p in L]; t = np.dtype(np.float32)
            d = g.j['accessors'][L[0]['attributes'][k]]; A[k] = g.add(np.concatenate([x.astype(t) for x in X]), d['type'], 34962)
            if d.get('normalized') and t != np.float32: g.j['accessors'][A[k]]['normalized'] = True
        A['_SURFACE'] = g.add(np.concatenate([np.tile(np.array([[CLASSES.index(cls(p)), M[p['material']].get('extras', {}).get('knit', 0)]], np.float32), (c, 1)) for p, c in zip(L, n)]), 'VEC2', 34962)
        if '_AREA' in A: g.raw(A['_SURFACE'])[:, 0] += 16 * g.raw(A.pop('_AREA'))[:, 0]
        at = np.cumsum([0] + n[:-1]); I = np.concatenate([g.raw(p['indices']).astype(np.int64) + a for p, a in zip(L, at)]).astype(np.uint32); one = dict(attributes=A, indices=g.add(I, 'SCALAR', 34963), material=look)
        if 'targets' in L[0]: one['targets'] = [{k: g.add(np.concatenate([g.raw(p['targets'][i][k]).astype(np.float32) for p in L]), 'VEC3', 34962) for k in L[0]['targets'][i]} for i in range(len(L[0]['targets']))]
        m['primitives'] = [p for p in m['primitives'] if p not in L] + [one]
    used = sorted({p['material'] for _, p, _ in g.prims()}); new = {i: k for k, i in enumerate(used)}
    for _, p, _ in g.prims(): p['material'] = new[p['material']]
    g.j['materials'] = [M[i] for i in used]; return g


if __name__ == '__main__':
    g = merge(Glb(sys.argv[1]), JOIN | ({'skin'} if '--skin' in sys.argv else set())); g.save(sys.argv[2]); print(sys.argv[2], sum(1 for _ in g.prims()), 'draws:', ', '.join(f"{m['name']}/{n} {g.j['accessors'][p['indices']]['count'] // 3}" for m, p, n in g.prims()), Path(sys.argv[2]).stat().st_size // 1024, 'KB')
