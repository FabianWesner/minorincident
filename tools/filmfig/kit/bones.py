"""Every joint needs a place: python3 kit/bones.py FIG.glb ... stops at a joint whose position, turn, size or bind matrix is not a finite number, or a weight that is none,
and at more joints than a figure's row in the crowd's picture holds (`joints` in filmlab/crowd.ts): the rest would be written over its face."""
import sys
from pathlib import Path
sys.path.insert(0, str(Path(__file__).parent.parent)); sys.dont_write_bytecode = True
import numpy as np
from kit.glbio import Glb

MOST = 120


def check(path):
    g = Glb(path); N = g.j['nodes']; bad = []
    for i, n in enumerate(N):
        for k in ('translation', 'rotation', 'scale', 'matrix'):
            try: ok = k not in n or np.isfinite(np.array(n[k], float)).all()          # NaN is written as null by some tools
            except TypeError: ok = False
            if not ok: bad.append(f"{n.get('name', i)}: {k} {n[k]}")
    for s in g.j.get('skins', []):
        M = g.get(s['inverseBindMatrices']).reshape(len(s['joints']), -1); bad += [f"{N[j].get('name', j)}: bind matrix" for j, m in zip(s['joints'], M) if not np.isfinite(m).all() or not m.any()]
        if len(s['joints']) > MOST: bad.append(f"{len(s['joints'])} joints, the crowd holds {MOST}")
    for m, p, n in g.prims():
        for a in ('POSITION', 'NORMAL', 'WEIGHTS_0'):
            if a in p['attributes'] and not np.isfinite(g.get(p['attributes'][a]).astype(float)).all(): bad.append(f"{m['name']}/{n}: {a}")
    print(Path(path).name, len(g.j.get('skins', [{}])[0].get('joints', [])), 'joints,', 'all with a place' if not bad else f'WITHOUT A PLACE: {bad}'); return len(bad)


if __name__ == '__main__': sys.exit(sum(check(f) for f in sys.argv[1:]) > 0)
