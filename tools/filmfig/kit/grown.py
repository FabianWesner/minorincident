"""An adult is an adult at first sight from the camera of the game. One step for every adult, on the finished file, without Blender: the head with all it wears smaller about the top of the neck,
the eyes smaller within the face, the face below the eyes longer, the neck and a man's jaw stronger, the shoulders a little broader. Space itself is bent, so skin, lids, eyeballs, teeth, hair, hat, glasses, face shapes and joints
stay as close together as they were. Full and light files alike.
  python3 tools/filmfig/kit/grown.py AMOUNT IN.glb OUT.glb [IN2 OUT2 ..]       AMOUNT 0 to 1, the recipe's `grown` (0 when it says nothing); finish.py does it in every build
A file remembers its amount, so it never happens twice: for another amount take the file of before. Not for the heroine, children or animals."""
import json, sys
from pathlib import Path
import numpy as np
sys.path.insert(0, str(Path(__file__).resolve().parents[1])); sys.dont_write_bytecode = True
from kit.glbio import Glb

HEAD, EYES, FACE, CHIN, NECK, SHOULDERS = .12, .06, .13, .07, .12, .10          # shares at amount 1. The eyes shrink with the head and by EYES on top


def ss(a, b, x): t = np.clip((x - a) / (b - a), 0, 1); return t * t * (3 - 2 * t)


class Bend:
    def __init__(s, g, v):
        s.v = v; s.wide = 0 if 'woman' in str(g.j['scenes'][0]['extras']['figure']['sizes'].get('base')) else CHIN; J = g.joints(); N = g.j['nodes']; at = {n['name']: n for n in N}; s.J = J

        def below(name): n = at[name]; return {name}.union(*[below(N[c]['name']) for c in n.get('children', [])])
        s.head = below('head'); s.neck = {'neck'}; s.arm = {k: below('arm' + k) for k in 'LR'}; s.clav = {k: {'clavicle' + k} for k in 'LR'}
        E = g.j['scenes'][0]['extras']['figure']['eyes']; s.eyes = [(np.array(E[k][0], float), float(E[k][1])) for k in ('eyeL', 'eyeR')]; s.C = J['head']; s.top = J['neck']; s.out = SHOULDERS * v * abs(J['armL'][0])
        P = np.concatenate([g.get(p['attributes']['POSITION'])[(g.weights(p) @ np.array([n in s.head for n in g.names()], float)) > .9] for _, p, n in g.prims() if n == 'skin' or n == 'figure']); f = P[(np.abs(P[:, 0]) < .012) & (P[:, 2] > s.C[2] + .5 * (s.eyes[0][0][2] - s.C[2]))]; s.chin = float(f[:, 1].min())

    def share(s, names):
        """joint names -> how much of each belongs to head, neck, the arms"""
        q = lambda S: np.array([n in S for n in names], float); return np.stack([q(s.head), q(s.neck), *[q(s.arm[k]) + .45 * q(s.clav[k]) for k in 'LR']], 1)

    def __call__(s, P, W):
        """places and their shares -> new places"""
        P = np.array(P, float); Q = P.copy(); v = s.v; h, n, L, R = W.T; move = np.zeros_like(P)
        for (e, r), side in zip(s.eyes, (1, -1)):
            d = np.linalg.norm(P - e, axis=1) / r; f = (1 - ss(1.25, 2.3, d)) * ss(-.25 * r, .25 * r, side * P[:, 0]); move += (EYES * v * f)[:, None] * (e - P)
        ey = s.eyes[0][0][1]; r = s.eyes[0][1]; low = ss(ey - r, s.chin, P[:, 1]); front = ss(-.03, .03, P[:, 2] - s.C[2])
        move[:, 1] -= FACE * v * (ey - r - s.chin) * low * front; move[:, 0] += s.wide * v * low * front * P[:, 0]; Q += move * h[:, None]
        Q += (h * -HEAD * v)[:, None] * (Q - s.C)
        axis = s.top + np.clip((P[:, 1:2] - s.top[1]) / max(s.C[1] - s.top[1], 1e-6), 0, 1) * (s.C - s.top); Q[:, [0, 2]] += (NECK * v * n)[:, None] * (P - axis)[:, [0, 2]]
        Q[:, 0] += s.out * (L - R); return Q


def points(o, f):
    """stored places in extras: every list of three numbers called `at` or `whorl`"""
    if isinstance(o, dict):
        for k, x in o.items():
            if k in ('at', 'whorl') and isinstance(x, list) and len(x) == 3 and all(isinstance(q, (int, float)) for q in x): o[k] = [round(float(q), 4) for q in f(x)]
            else: points(x, f)
    elif isinstance(o, list): [points(x, f) for x in o]


def grow(g, v):
    """-> True when the file changed"""
    top = g.j['scenes'][0].setdefault('extras', {}); info = top.get('figure') or {}
    if not v or info.get('grown'): return False
    if 'eyes' not in info or 'sizes' not in info or info['name'] == 'heroine' or 'child' in str(info['sizes'].get('base')): raise SystemExit(f'grown: not for {info.get("name", "an animal")}')
    b = Bend(g, v); names = g.names(); S = b.share(names); done = set()
    for _, p, _ in list(g.prims()):
        a = p['attributes']['POSITION']
        if a in done: continue
        done.add(a); W = g.weights(p) @ S; P = g.get(a); Q = b(P, W); D = [(t['POSITION'], b(P + g.get(t['POSITION']), W) - Q) for t in p.get('targets', []) if 'POSITION' in t]; g.put(a, Q); [g.put(i, d) for i, d in D]
    J = b.J; every = list(J); W = b.share(every); W[[every.index('clavicle' + k) for k in 'LR']] *= .5; new = b(np.array([J[n] for n in every]), W); g.move_joints(dict(zip(every, new)))
    one = lambda x: b(np.array([x]), np.array([[1., 0, 0, 0]]))[0]; high = lambda x: one(x) if x[1] > b.C[1] - .02 else x
    k = 1 - HEAD * v; m = k * (1 - EYES * v); I = info['eyes']; info['eyes'] = {n: [[float(q) for q in one(e)], r * m] for n, (e, r) in I.items()}; points(info.get('moving'), high)
    if isinstance(top.get('life'), str): L = json.loads(top['life']); points(L, high); [c.__setitem__('nodes', [[round(float(q), 4) for q in one(x)] for x in c['nodes']]) for c in L.get('chains', []) if names[c['parent']] == 'head']; [s.update({q: round(s[q] * (1 - HEAD * v), 4) for q in ('half', 'wide', 'deep') if q in s}) for s in L.get('solids', []) if s['name'] == 'head']; top['life'] = json.dumps(L, separators=(',', ':'))
    z = info['sizes']; [z.__setitem__(n, round(z[n] * f, 2)) for n, f in (('head', k), ('eye', m)) if n in z]
    if 'height' in info: info['height'] = round(max(float(g.get(p['attributes']['POSITION'])[:, 1].max()) for _, p, _ in g.prims()), 3)
    info['grown'] = v; return True


if __name__ == '__main__':
    v, files = float(sys.argv[1]), sys.argv[2:]
    for i, o in zip(files[::2], files[1::2]): g = Glb(i); did = grow(g, v); did and g.save(o); print(Path(o).name, 'grown' if did else 'as it was', v)
