"""The sizes of a finished figure against those of its recipe: head, eyes, hands, shoes, height, and whether a limb could be cut cleanly.
figure.sh runs it with the sizes the build wrote down (NAME.json, `sizes`); alone, for any built figure: python3 kit/proportions.py NAME.glb ..   ends with 1 if a size is more than 10 percent off."""
import os, sys
import numpy as np
from pathlib import Path
sys.dont_write_bytecode = True
if __package__ in (None, ''): sys.path.insert(0, str(Path(__file__).resolve().parents[1]))
from kit.glbio import Glb

# centimetres in the rest pose. head = width of the skin with ears, hand = wrist to finger tips, hair = width with loose locks, top = highest hair.
SIZES = {}          # by figure
PART = lambda j: 'head' if j in ('head', 'jaw') or j.startswith(('eye', 'pony')) else 'neck' if j == 'neck' else 'hand' + j[-1] if j.startswith(('hand', 'index', 'middle', 'little', 'thumb', 'weapon')) else 'foot' + j[-1] if j.startswith(('foot', 'toe')) else \
    'arm' + j[-1] if j.startswith(('arm', 'foreArm')) else 'leg' + j[-1] if j.startswith(('leg', 'knee', 'shin')) else 'trunk'
RIGID = ('brow', 'beard', 'lip', 'lash')


BODY = ('root', 'hip', 'torso', 'spine', 'chest', 'backpack', 'clavicle')


def parts(g):
    """joint -> part. Joints somebody added (hair, skirt, sash) belong to the part of the joint they hang on"""
    N = g.j['nodes']; out = {}
    def go(i, above):
        n = N[i].get('name', ''); own = PART(n); out[n] = own if own != 'trunk' or n.startswith(BODY) else above; [go(c, out[n]) for c in N[i].get('children', [])]
    for r in g.j['scenes'][g.j.get('scene', 0)]['nodes']: go(r, 'trunk')
    return out


def shares(g, p):
    W = g.weights(p); out = {k: np.zeros(len(W)) for k in ('head', 'trunk', 'handL', 'footL', 'footR', 'legL', 'legR')}; T = parts(g)
    for i, n in enumerate(g.names()): out[T[n]] = out.get(T[n], 0) + W[:, i]
    return out


def is_hair(g, m, name): return name.startswith('hair') and not any(n.get('name', '').startswith(RIGID) for n in g.j['nodes'] if n.get('mesh') is not None and g.j['meshes'][n['mesh']] is m)


def pieces(g):
    """(mesh, primitive, material, places in cm, shares), wounds left out"""
    skip = {n['mesh'] for n in g.j['nodes'] if n.get('name', '').startswith('wound') and 'mesh' in n}
    return [(m, p, name, g.get(p['attributes']['POSITION']) * 100, shares(g, p)) for i, m in enumerate(g.j['meshes']) if i not in skip for p in m['primitives'] for name in [g.j['materials'][p['material']]['name']]]


def measure(g):
    J = {k: v * 100 for k, v in g.joints().items()}; r = {}; L = pieces(g); wide = lambda P, k=0: float(P[:, k].max() - P[:, k].min()); cat = lambda f: np.vstack([P[f(m, n, P, S)] for m, p, n, P, S in L] or [np.zeros((0, 3))])
    head = cat(lambda m, n, P, S: (S['head'] > .6) & n.startswith('skin')); r['top'] = float(max(P[:, 1].max() for *_, P, S in L)); r['head'] = wide(head)
    e = cat(lambda m, n, P, S: np.full(len(P), 'eye' in n)); e = e[e[:, 0] > 0]
    if len(e): r['eye'] = max(wide(e, 0), wide(e, 1))
    d = J['middleTipL'] - J['handL']; d /= np.linalg.norm(d); far = lambda f: float(((cat(lambda m, n, P, S: (S['handL'] > .9) & f(n)) - J['handL']) @ d).max(initial=0)); r['hand'] = max(far(lambda n: n.startswith('skin')), 0); all_ = far(lambda n: True); r['hand'] = all_ if r['hand'] < .6 * all_ else r['hand']          # in a glove there is no skin of the fingers
    s = max((cat(lambda m, n, P, S, k=k: (S['foot' + k] > .6) & (not n.startswith('skin'))) for k in 'LR'), key=len); r['shoe'] = (wide(s), wide(s, 2)) if len(s) else (None, None)          # barefoot
    H = cat(lambda m, n, P, S: (S['head'] > .1) & is_hair(g, m, n)); r['hair'] = wide(H) if len(H) else 0.
    return r


# a limb comes off half way down its bone (neck: in the middle): there must be a closed tube there that hangs on the limb
LIMBS = {'arm': ('arm', 'foreArm', ('arm',)), 'foreArm': ('foreArm', 'hand', ('foreArm',)), 'leg': ('leg', 'shin', ('leg',)), 'shin': ('shin', 'foot', ('knee', 'shin'))}


def cuts(g):
    """what a clean cut would find -> list of complaints"""
    J = {k: v * 100 for k, v in g.joints().items()}; N = g.names(); L = pieces(g); bad = []; W = [g.weights(p) for _, p, *_ in L]
    for limb, (a, b, own) in LIMBS.items():
        for s in 'LR':
            A, B = J[a + s], J[b + s]; d = (B - A) / np.linalg.norm(B - A); M = (A + B) / 2; seen = np.zeros(12, bool)
            for (m, p, n, P, S), w in zip(L, W):
                F = g.raw(p['indices']).ravel().astype(int).reshape(-1, 3); mine = w[:, [i for i, k in enumerate(N) if any(k in (o + s, o + 'Twist' + s) for o in own)]].sum(1) > .5; h = (P - M) @ d; f = F[mine[F].all(1)]; x = f[(h[f].min(1) <= 0) & (h[f].max(1) >= 0)]
                if len(x): q = P[x].mean(1) - M; q -= np.outer(q @ d, d); e = np.cross(d, [0, 0, 1.]); e /= np.linalg.norm(e); u = np.cross(d, e); seen[((np.arctan2(q @ u, q @ e) / (2 * np.pi) + 1) % 1 * 12).astype(int) % 12] = True
            if seen.sum() < 9: bad.append(f'{limb}{s}: skin or cloth goes round only {seen.sum()}/12 at the cut')
    M = (J['neck'] + J['head']) / 2; d = J['head'] - J['neck']; d /= np.linalg.norm(d); seen = np.zeros(12, bool)
    for m, p, n, P, S in L:
        if not n.startswith('skin'): continue
        F = g.raw(p['indices']).ravel().astype(int).reshape(-1, 3); h = (P - M) @ d; x = F[(h[F].min(1) <= 0) & (h[F].max(1) >= 0)]; q = P[x].mean(1) - M; q = q[np.linalg.norm(q, axis=1) < 22.8 * J['head'][1] / 109.7 * .55]; seen[((np.arctan2(q[:, 0], q[:, 2]) / (2 * np.pi) + 1) % 1 * 12).astype(int) % 12] = True
    if seen.sum() < 9: bad.append(f'neck: skin goes round only {seen.sum()}/12 at the cut')
    for (m, p, n, P, S), w in zip(L, W):
        if n.startswith('hair') and S['head'].min() < .5: bad.append(f"{n}: {(S['head'] < .5).sum()} vertices hang more on something else than the head")
        if n.startswith('cloth'):
            for s in 'LR': free = g.get(p['attributes']['_LOOSE'])[:, 0] > .5 if '_LOOSE' in p['attributes'] else np.zeros(len(P), bool); k = ~free & (w[:, [i for i, q in enumerate(N) if q[-1] == s and PART(q)[:3] in ('leg', 'foo')]].sum(1) > .5) & (P[:, 0] * (1 if s == 'L' else -1) < -2); k.sum() > 0 and bad.append(f'{n}: {k.sum()} vertices beyond the middle hang on leg{s}')
    return bad


def check(rows, tol=.10):
    bad = 0; print(f"{'':12}{'top':>13}{'head':>13}{'eye':>13}{'hand':>13}{'shoe width':>13}{'length':>13}{'hair':>13}   found / wanted, cm")
    for who, file in rows:
        r = measure(Glb(file)); T = SIZES[who]; line = f'{who:12}'
        for k in ('top', 'head', 'eye', 'hand', 0, 1, 'hair'):
            have, want = (r['shoe'][k], T['shoe'][k]) if isinstance(k, int) else (r.get(k), T.get(k)); off = bool(have and want) and (have / want - 1 > tol if k == 'hair' else abs(have / want - 1) > tol); bad += off
            line += f"{'-' if have is None else format(have, '.1f'):>6}/{'-' if want is None else format(want, '.1f')}{'!' if off else ' '}".rjust(13)
        print(line, '', Path(file).name); [print(' ' * 12, 'cut:', c) for c in cuts(Glb(file))]
    print('all sizes within 10 percent' if not bad else f'{bad} sizes are more than 10 percent off (!)'); return bad


if __name__ == '__main__':
    import json
    A = [Path(f) for f in sys.argv[1:]]
    for f in A: SIZES[f.stem] = {k: v for k, v in json.loads(f.with_suffix('.json').read_text())['sizes'].items() if k not in ('base', 'sink')}
    print(__doc__) if not A else sys.exit(check([(f.stem, str(f)) for f in A]) > 0)
