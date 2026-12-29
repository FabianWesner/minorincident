"""One skin from a frame, feet, tail, head and ears of the shelf. Knows no animal by name.
`Beast(recipe)`: `rows` (all rows on both sides, in place), `rest(P)` the distance to the skin with the mouth as it is modelled (open), `joints` in cm.
`mesh(h)` lays the skin, finds who moves which place and shuts the mouth: from there on the open mouth is a turn of the joint `jaw`."""
import json
from pathlib import Path
import numpy as np
from types import SimpleNamespace as NS
from . import field as Q
from .field import sm, smax, smin, unit

SHELF = json.loads(Path(__file__).with_name('shelf.json').read_text())
PARENT = {'hip': 'root', 'spine': 'hip', 'chest': 'spine', 'neck': 'chest', 'head': 'neck', 'jaw': 'head', 'tongue1': 'jaw', 'tongue2': 'tongue1', 'tail1': 'hip', 'tail2': 'tail1', 'tail3': 'tail2', 'trunk1': 'head', 'trunk2': 'trunk1', 'trunk3': 'trunk2', 'trunk4': 'trunk3', 'backpackSocket': 'spine', 'bell': 'neck'}
for s in 'LR': PARENT.update({'arm' + s: 'chest', 'foreArm' + s: 'arm' + s, 'hand' + s: 'foreArm' + s, 'pawF' + s: 'hand' + s, 'leg' + s: 'hip', 'shin' + s: 'leg' + s, 'foot' + s: 'shin' + s, 'pawB' + s: 'foot' + s, 'ear1' + s: 'head', 'ear2' + s: 'ear1' + s, 'eye' + s: 'head'})


def take(shelf, name):
    """an entry, with its differences laid over the one it comes `from`"""
    if not isinstance(name, str): return name
    e = SHELF[shelf][name]; return {**take(shelf, e['from']), **{k: v for k, v in e.items() if k != 'from'}} if isinstance(e, dict) and 'from' in e else e


def turned(P, c, deg):
    """about the left-right axis through c, positive = front goes up"""
    a = np.radians(deg); co, s = np.cos(a), np.sin(a); f, u = P[:, 1] - c[1], P[:, 2] - c[2]; return np.stack([P[:, 0], c[1] + f * co - u * s, c[2] + f * s + u * co], 1)


class Ear:
    """a rounded cone, flat and hollowed out in front"""
    def __init__(self, T, at):
        self.a = np.array(T['base'], float) + at; self.b = np.array(T['tip'], float) + at; self.T = T; y = self.b - self.a; self.L = np.linalg.norm(y); self.y = y / self.L; z = np.array(T['front'], float); z -= z @ self.y * self.y; self.z = unit(z); self.x = np.cross(self.y, self.z)

    def local(self, P): q = P - self.a; return np.stack([q @ self.x, q @ self.y, q @ self.z], 1)

    def egg(self, q, w, th, L):
        y = q[:, 1] - .30 * L; r = np.where(y > 0, L * .70, L * .62); t = np.clip(y / (L * .70), 0, 1); k = 1 - (.06 if self.T.get('blunt') else .42) * t ** 1.2; p = np.stack([q[:, 0] / k, y, q[:, 2] / (1 - .3 * t)], 1); R = np.stack([np.full(len(q), w), r, np.full(len(q), th)], 1); a = np.linalg.norm(p / R, axis=1); b = np.linalg.norm(p / R ** 2, axis=1); return a * (a - 1) / np.maximum(b, 1e-6) * .8

    def __call__(self, P):
        q = self.local(P); T = self.T; q[:, 2] += .035 * q[:, 0] ** 2 * T.get('cup', 1.); d = self.egg(q, T['wide'], T['thick'], self.L); g = T['bowl']; hollow = self.egg(q * [1, 1, 1] - [0, .06 * self.L, T['thick'] * .85], T['wide'] * g, T['thick'] * 1.15, self.L * .84); return smax(d, -hollow, .7)

    def inner(self, P):
        """1 in the hollow, 0 on the back"""
        q = self.local(P); q[:, 2] += .035 * q[:, 0] ** 2 * self.T.get('cup', 1.); d = self.egg(q - [0, .06 * self.L, self.T['thick'] * .85], self.T['wide'] * self.T['bowl'], self.T['thick'] * 1.15, self.L * .84); return sm((.45 - d) / .5)


class Beast:
    def __init__(self, R):
        F = take('frames', R['frame']); H = take('heads', R['head']); self.R = R; J = {}
        if (g := R.get('state') and take('states', R['state']).get('form')): H = {**H, 'mouth': {**H['mouth'], 'rise': H['mouth']['rise'] * g['rise']}, 'eye': {**H['eye'], 'upper': H['eye']['upper'] * g['upper'], 'lower': H['eye']['lower'] * g['lower']}}          # a sick one: the corners of the mouth hang, the lids are half down
        self.H = H
        for k, v in F['joints'].items():
            for s, S in ((1, 'L'), (-1, 'R')) if '*' in k else ((1, ''),): J[k.replace('*', S)] = np.array(v, float) * [s, 1, 1]
        o = self.o = J['head'] + F.get('face', [0, 4.5, 4.5]); shift = lambda r: {**r, **({'e': [r['e'][0], r['e'][1] + o[1], r['e'][2] + o[2], *r['e'][3:]]} if 'e' in r else {'c': [r['c'][0], r['c'][1] + o[1], r['c'][2] + o[2], r['c'][3], r['c'][4], r['c'][5] + o[1], r['c'][6] + o[2], r['c'][7]]})}
        side = lambda r: r['e'][0] if 'e' in r else r['c'][0]
        head = [{**shift(r), 'b': r.get('b', ['head']), 'm': int(side(r) > 0)} for r in H['rows']]; jaw = [{**shift(r), 'b': ['jaw'], 'm': int(side(r) > 0)} for r in H['jaw']]
        feet = []
        for at, big in (('pawF', 1.), ('pawB', .95)):
            f_ = R['feet']; x, f, _ = J[at + 'L']; put = lambda p: [x + p[0] * big, f - 1.4 + p[1] * big, p[2] * big]
            for r in take('feet', f_ if isinstance(f_, str) else f_[at[-1]]):
                g = {'e': [*put(r['e']), *[q * big for q in r['e'][3:]]]} if 'e' in r else {'c': [*put(r['c']), r['c'][3] * big, *put(r['c'][4:]), r['c'][7] * big]}
                feet.append({**r, 'n': r['n'] + at[-1], 'm': 1, **g, 'b': ['paw' + at[-1] + '*', ('hand*' if at[-1] == 'F' else 'foot*')] if r['n'] == 'heel' else ['paw' + at[-1] + '*']})
        body = F['rows'] + feet + take('tails', R['tail']); self.half = dict(body=body, head=[r for r in head if not r.get('over')], jaw=jaw, over=[r for r in head if r.get('over')])         # one side; the other is its mirror
        self.rows = Q.both(body + head); self.jaws = Q.both(jaw); self.ear = Ear(take('ears', R['ears']), o)
        J.update({k: np.array(v, float) + o for k, v in H.get('joints', {}).items()}); m = H['mouth']; self.hinge = np.array(m['hinge'], float) + o; E = H['eye']; self.eye = np.array(E['at'], float) + o; self.er = E['r']
        J['jaw'] = self.hinge; J['eyeL'] = self.eye; J['ear1L'] = self.ear.a + .08 * (self.ear.b - self.ear.a); J['ear2L'] = self.ear.a + .5 * (self.ear.b - self.ear.a); J['tongue1'] = o + [0, m['front'] - 12., m['lip'] + .1]; J['tongue2'] = o + [0, m['front'] - 6., m['lip'] + .1]
        for k in ('eye', 'ear1', 'ear2'): J[k + 'R'] = J[k + 'L'] * [-1, 1, 1]
        self.J = {k: J[k] for k in PARENT if k in J}

    def lip(self, P):
        """height of the line between the lips"""
        m = self.H['mouth']; f = P[:, 1] - self.o[1]; x = np.abs(P[:, 0]); s = np.clip((m['front'] - f) / (m['front'] - m['corner']), 0, 1.4); return self.o[2] + m['lip'] + m['rise'] * s ** 2 - m['flew'] * np.exp(-((x - 2.4) / 1.3) ** 2) * (1 - sm(s * 1.5)) + .25 * np.exp(-(x / .7) ** 2) * (1 - sm(s * 2))

    def front(self, P):
        """below 0 where the mouth can open: before its corners, which run back along the cheeks"""
        m = self.H['mouth']; return self.o[1] + m['corner'] + 1.5 * np.maximum(np.abs(P[:, 0]) - m.get('half', 4.6), 0) - P[:, 1]

    def inside(self, P, up):
        """room in the closed mouth for teeth and tongue"""
        m = self.H['mouth']; c = self.o + [0, (m['corner'] + m['front']) / 2 - 1.6, m['lip'] + .3]; return Q.ellipsoid(P, [*c, 2.9, (m['front'] - m['corner']) / 2 - .9, 1.3 if up else 1.5])

    def rest(self, P, whole=False):
        """`whole`: before the mouth is cut into it"""
        P = np.array(P, float); P[:, 0] = np.abs(P[:, 0]); m = self.H['mouth']; d = Q.melt(self.half['body'], P); h = Q.melt(self.half['head'], P); h = smin(h, self.ear(P), 2.2); T = turned(P, self.hinge, m['open'])
        f0 = P[:, 2] - self.lip(P); f1 = T[:, 2] - self.lip(T); front = self.front(P)
        low = Q.melt(self.half['jaw'], T); h = smin(h, low, 2.2); d = smin(d, h, 5.)
        if whole: return d
        gap = np.maximum(np.maximum(f0, .15 - f1), front * .9); bowl = np.minimum(np.maximum(self.inside(P, True), -9), self.inside(T, False)); bowl = np.maximum(bowl, front * .9 - .6)
        d = smax(d, -np.minimum(gap, bowl), .3)
        if self.half['over']: d = smin(d, Q.melt(self.half['over'], P), 2.)      # a trunk hangs before the mouth: the mouth does not cut it
        ball = np.linalg.norm(P - self.eye, axis=1) - self.er * 1.10; d = smax(d, -ball, .35)
        return smax(d, .02 - P[:, 2], .5)

    def mesh(self, h):
        V, F = Q.skin(self.rest, *self.box(), h); V = Q.settle(self.rest, V); E = Q.edges(F); n = len(V); m = self.H['mouth']
        # who moves what: near which row a place lies, and there near which joint
        W = self.weights(V); T = turned(V, self.hinge, m['open']); f0 = V[:, 2] - self.lip(V); f1 = T[:, 2] - self.lip(T); w = np.clip(-f0 / np.maximum(f1 - f0, 1e-6), 0, 1); w = np.where(f0 >= 0, 0., np.where(f1 <= 0, 1., w))
        reach = V[:, 1] - self.hinge[1]; w = w * sm((reach + 1.) / 5.); lowjaw = Q.melt(self.half['jaw'], np.c_[np.abs(T[:, 0]), T[:, 1:]]); w = w * (1 - sm((lowjaw - .8) / 3.)); near = self.front(V) > -.15; over = sm((1.2 - Q.melt(self.half['over'], np.c_[np.abs(V[:, 0]), V[:, 1:]])) / 1.) if self.half['over'] else 0 * w; w = w * (1 - over); w = Q.spread(E, n, w, 40, ~near)
        k = list(W); M = np.stack([W[j] for j in k], 1); M = M * (1 - w)[:, None]; W = dict(zip(k, M.T)); W['jaw'] = w; shut = turned(V, self.hinge, m['open']); C = V + (shut - V) * w[:, None]
        mouth = (self.rest(V, True) < -.2) & ((np.maximum(f0, .15 - f1) < .3) | (np.minimum(self.inside(V, True), self.inside(T, False)) < .12)) & (self.front(V) < .7) & (over < .5); return NS(V=C, F=F, E=E, W=W, open=V, mouth=mouth, jaw=w)

    def box(self):
        q = [(np.array(r['e'][:3]), max(r['e'][3:])) for r in self.rows if 'e' in r] + [(np.array(r['c'][i:i + 3]), r['c'][i + 3]) for r in self.rows if 'c' in r for i in (0, 4)] + [(self.ear.a, 3), (self.ear.b, 3)]; lo = np.min([a - r for a, r in q], 0) - 2; hi = np.max([a + r for a, r in q], 0) + 2; x = max(-lo[0], hi[0]); return [-x, lo[1], -1], [x, hi[1], hi[2]]

    def weights(self, P):
        rows = self.rows; S = Q.shares(rows, P); names = [k for k in self.J if k not in ('backpackSocket', 'bell', 'jaw', 'eyeL', 'eyeR', 'tongue1', 'tongue2')]; M = np.zeros((len(P), len(names))); J = self.J
        end = {'neck': J['head'], 'head': J['head'] + [0, 6, 6]}
        end.update({a: 2 * J[a] - J[b] for a, b in (('tail3', 'tail2'), ('trunk4', 'trunk3')) if a in J})
        for a, b in (('hip', 'spine'), ('spine', 'chest'), ('chest', 'neck'), ('tail1', 'tail2'), ('tail2', 'tail3'), ('trunk1', 'trunk2'), ('trunk2', 'trunk3'), ('trunk3', 'trunk4')): end.update({a: J[b]} if b in J else {})
        for s in 'LR':
            for a, b in (('arm', 'foreArm'), ('foreArm', 'hand'), ('hand', 'pawF'), ('leg', 'shin'), ('shin', 'foot'), ('foot', 'pawB')): end[a + s] = J[b + s]
            end['pawF' + s] = J['pawF' + s] + [0, 3, 0]; end['pawB' + s] = J['pawB' + s] + [0, 3, 0]
        dist = {}
        for j in names:
            if j in end: t = Q.along(P, J[j], end[j]); dist[j] = np.linalg.norm(P - (J[j] + t[:, None] * (np.asarray(end[j]) - J[j])), axis=1)
        for i, r in enumerate(rows):
            b = [j for j in r.get('b', []) if j in dist] or ['head']
            if len(b) == 1: M[:, names.index(b[0])] += S[:, i]; continue
            D = np.stack([dist[j] for j in b], 1); q = np.exp(-(D - D.min(1, keepdims=True)) / 1.6); q /= q.sum(1, keepdims=True)
            for j, x in zip(b, q.T): M[:, names.index(j)] += S[:, i] * x
        for s, S_ in ((1, 'L'), (-1, 'R')):                # ears stand on the skull and bend in the middle
            q = P * [s, 1, 1]; e = self.ear; on = sm((1.2 - e(q)) / 1.2) * (q[:, 0] > 0); y = e.local(q)[:, 1] / e.L; a = on * sm((y - .02) / .2); b = sm((y - .35) / .35) * a; M *= (1 - a)[:, None]; M[:, names.index('ear1' + S_)] += a - b; M[:, names.index('ear2' + S_)] += b
        return dict(zip(names, (M / M.sum(1, keepdims=True)).T))


def trunk(self, P):
    """distance to body and head without ears, feet and mouth: what a collar or a strap lies on"""
    P = np.c_[np.abs(P[:, 0]), P[:, 1:]]; return Q.melt([r for r in self.half['body'] if r['n'] in self.R.get('under', ('chest', 'barrel', 'rump', 'breast', 'neck'))], P)


def top(self, f):
    """height of the back"""
    u = np.linspace(self.J['hip'][2] - 7, self.J['hip'][2] + 60, 700); return float(u[np.flatnonzero(self.trunk(np.c_[0 * u, np.full(700, f), u]) < 0)[-1]])


Beast.trunk = trunk; Beast.top = top


def moves(self, P, low=None):
    """the face: how far every place goes in each mood (cm). `low`: 0..1, how much a place belongs to the lower jaw. Whatever sits on the skin asks here too"""
    o = self.o; m = self.H['mouth']; E = self.eye - o; k = self.er / 3.1; X = np.c_[np.abs(P[:, 0]), P[:, 1:]] - o; s = np.sign(P[:, 0])[:, None] * [1, 0, 0] + [0, 1, 1]; low = 0 * P[:, 0] if low is None else low
    spot = lambda c, r, d: np.exp(-(((X - np.array(c)) / np.array(r)) ** 2).sum(1))[:, None] * np.array(d, float) * s
    corner = [m.get('half', 4.6) + 1.2, m['corner'] + 1.2, m['lip'] + m['rise']]; lip = [2.8, m['front'] - 2.6, m['lip'] + .9]
    return dict(browUp=spot(E + [-2.0 * k, 1.0, 5.0 * k], [2.8, 4, 2.6], [.1, .2, 1.3 * k]) + spot(E + [2.4 * k, 0, 4.4 * k], [2.4, 4, 2.4], [0, 0, -.5 * k]), browDown=spot(E + [-1.8 * k, 1.0, 4.6 * k], [3.0, 4, 2.6], [-.5, .5, -1.35 * k]) + spot(E + [2.6 * k, 0, 4.4 * k], [2.4, 4, 2.4], [0, 0, .35 * k]),
                smile=spot(corner, [2.6, 3.4, 2.4], [.7, -.9, 1.25]) + spot([corner[0] + .8, corner[1] - .5, corner[2] + 3], [3, 3.4, 2.6], [.4, .2, .6]), bare=spot(lip, [2.6, 3.4, 1.9], [.35, -.2, 1.25]) * (1 - low)[:, None] + spot([1.6, lip[1] - 1.5, lip[2] + 3.4], [2.6, 3, 1.6], [0, -.2, .55]))


Beast.moves = moves
