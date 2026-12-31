"""What is worn round the neck over a shirt: necktie, bow, badge on a ribbon. It lies on the innermost top and swings on it. Numbers: neckwear.json.
Places: share of the way down the front (0 collar, 1 hem of a top that ends at the hip), widths in chest widths."""
from pathlib import Path
import numpy as np
from .. import tables, wear as W
from ..part import Moving
from ..shape import catmull
from .sweater import step, follow, height, FAR, IN

FILE = Path(__file__).with_suffix('.json'); HIP = {'hem': 'hip'}
unit = lambda A: A / np.maximum(np.linalg.norm(A, axis=-1, keepdims=True), 1e-9)


class Worn:
    """one piece on the innermost top"""

    def __init__(self, s, D):
        if not getattr(s, 'tops', None): raise SystemExit('neckwear needs a top below it')
        self.s, self.D, self.on = s, D, s.tops[-1]; self.loose = []

    def add(self, name, V, F, mat, sub=0): self.s.add(name, V, F, mat, 'trunk', sub=sub); self.s.pieces[-1].layer = self.on
    def seam(self, P, N, host, mat):
        if self.s.film: n = len(self.s.pieces); self.s.seam(P, N, host, mat); [setattr(q, 'layer', self.on) for q in self.s.pieces[n:]]
    def at(self, share, a=0., off=0.):
        """points on the shirt and the way out there"""
        T = self.on.T; y = self.s.M.z(height(HIP, share)); share, a = np.broadcast_arrays(np.asarray(T.t(np.asarray(y, float)), float), np.asarray(a, float)); return follow(T.at, a, np.clip(share, -.05, 1), off)


    def hidden(self, P):
        """under a collar the ribbon goes inside, towards the neck; what an open jacket covers is taken away there"""
        if len(self.s.tops) > 1 or 'collar' not in self.on.details: return P
        c = np.array([0, float(self.s.M.J['neck'][1]), 0]); k = step((np.arctan2(np.abs(P[:, 0]), P[:, 1] - c[1]) - 1.2) / .5)[:, None]; return P + ((c - P) * [.62, .62, 0]) * k - [0, 0, -.05 * self.s.M.wide] * k


def knot(o, p, n, half, mat, name):
    """a soft wedge, wide above"""
    x = np.array([1., 0, 0]); z = unit(np.cross(x, n)); z = z if z[2] > 0 else -z; w, d, h = half
    def wedge(q, V): V = V.copy(); V[:, 0] *= 1 - .26 * q[:, 2]; V[:, 1] *= 1 - .12 * q[:, 2]; return V
    V, F = W.rbox((0, 0, 0), half, min(half) * .85, 5 if o.s.film else 2, wedge); c = p + n * d * .55; o.add(name, c + V[:, :1] * x + V[:, 1:2] * n + V[:, 2:] * z, F if np.linalg.det(np.stack([x, n, z])) > 0 else [f[::-1] for f in F], mat, sub=1 if o.s.film else 0); return c, z


def necktie(o, D):
    s, g = o.s, o.s.M.wide; a, b = D['at'], D['to']; x = D.get('askew', 0.); t = np.linspace(a, b, 14); u = np.linspace(0, 1, 14); w = np.array(D['width']) * g
    P, N = o.at(t, x * np.sin(u * 2.4), D.get('off', 4.)); N = unit(N * [.3, 1, 1])
    for _ in range(3): P[1:-1, 1] = np.maximum(P[1:-1, 1], .5 * (P[:-2, 1] + P[2:, 1]))          # it hangs straight and does not follow every hollow
    p, n = P[0], N[0]; k = np.array(D['knot']) * g; c, z = knot(o, p, n, k, D['mat'], 'tieknot'); P[0] = c + z * k[2] * .55 - n * k[1] * .5
    prof = [(0, .55), (.06, .72)] + [(q, .72 + .28 * q / .90) for q in (.3, .6, .90)] + [(.955, .52), (1, .04)]
    for back in (1, 0): e = 14 if not back else 11; o.add('tie', *W.ribbon(P[:e] + N[:e] * (0 if back else 2.6), N[:e], w * (.8 if back else 1.), 2.2, 60 if s.film else 22, width_prof=prof), D['mat'])
    if D.get('stripe'):                                  # slanting stripes, a cloth of their own
        C, K = catmull(P, 120) + catmull(N, 120) * 0, unit(catmull(N, 120)); d = unit(np.gradient(C, axis=0)); side = unit(np.cross(d, K)); v = np.linspace(0, 1, 120); wide = np.interp(v, *np.array(prof).T) * w * .5
        for q in np.arange(.13, .88, D['every']):
            r = np.linspace(-1, 1, 7); i = np.clip(((q + r * .024) * 119).astype(int), 0, 119); o.add('tie', *W.ribbon(C[i] + side[i] * (r * .97 * wide[i])[:, None] + K[i] * 4.3, K[i], D['stripe'] * g, .9, 9 if s.film else 4), D['stripe_mat'])
    o.loose.append(Moving('strand', 'cord', 'cordtie', 'chest', ('tie',), dict(joints=3)))


def bow(o, D):
    s, g = o.s, o.s.M.wide; P, N = o.at(np.array([D['at']]), 0., D.get('off', 5.)); p, n = P[0], unit(N[0] * [0, 1, 1]); k = np.array(D['knot']) * g; c, z = knot(o, p, n, k, D['mat'], 'bowknot'); x = np.array([1., 0, 0]); w, d, h = np.array(D['loop']) * g
    for m in (1, -1):
        def puff(q, V): V = V.copy(); e = np.clip(q[:, 0] * m * .5 + .5, 0, 1); V[:, 2] *= .30 + .78 * e ** .7; V[:, 1] *= .55 + .6 * np.sin(np.pi * np.clip(e, 0, .9)); V[:, 2] += .10 * h * e; V[:, 1] += .35 * d * np.sin(q[:, 2] * 3.2) * e; return V
        V, F = W.rbox((0, 0, 0), (w, d, h), min(d, h) * .75, 4 if s.film else 2, puff); q = c + x * m * (k[0] * .5 + w * .96); q = q - n * .25 * d; o.add('bow', q + V[:, :1] * x + V[:, 1:2] * n + V[:, 2:] * z, F if np.linalg.det(np.stack([x, n, z])) > 0 else [f[::-1] for f in F], D['mat'], sub=1 if s.film else 0)
        if D.get('tail'):
            t = np.linspace(0, 1, 7); R, K = o.at(D['at'] + t * D['tail'], m * (.02 + .11 * t), D.get('off', 5.)); R[0] = c - n * k[1] * .3 + x * m * k[0] * .3; o.add('bowtail', *W.ribbon(R, K, D['tailwide'] * g, 1.8, 30 if s.film else 9, width_prof=[(0, .55), (.3, .85), (1, 1.1)]), D['mat'])
    if D.get('tail'): o.loose.append(Moving('strand', 'cord', 'cordbow', 'chest', ('bowtail',), dict(joints=2)))


def badge(o, D):
    """a ribbon round the neck, below it a clip and a card with a picture"""
    s, g = o.s, o.s.M.wide; low = D['at']; a = np.array([.03, .16, .34, .56, .85, 1.35, 2.1, np.pi]); t = np.array([low, .72 * low, .46 * low, .24 * low, .09 * low, .03, .015, .01]); q = np.linspace(0, 1, 40); v = np.linspace(0, 1, 8); P, N = o.at(np.interp(q, v, t), np.interp(q, v, a), D.get('off', 1.6))
    for _ in range(4): P[1:-1] = .5 * P[1:-1] + .25 * (P[:-2] + P[2:])
    P = o.hidden(P)
    for m in (1, -1): o.add('lanyard', *W.ribbon(P * [m, 1, 1], N * [m, 1, 1], D['ribbon'] * g, 1.6, 70 if s.film else 24), D['mat'])
    p, n = P[0] * [0, 1, 1], unit(N[0] * [0, 1, 1]); w, h = np.array(D['card']) * g; T = o.on.on['trunk']; y = p[2] + .04 * g
    H = np.array([max((k[0] for k in (T.cast((e * w + .01, FAR, y + f * h), IN) for e in (-.9, 0, .9)) if k), key=lambda k: k[1], default=p + [0, 0, f * h]) for f in (0, 1, 2.2)]) * [0, 1, 1]; z = unit(H[2] - H[0]); n = np.array([0, z[2], -z[1]]); c = H[0] + z * (h + .06 * g) + n * (max(0, *((H - H[0]) @ n)) + 4.5)          # it leans on the chest or on the belly
    def put(name, at, half, r, mat): d = np.array(at, float) - c; V, F = W.rbox((0, 0, 0), half, r, 3); V = V + d; o.add(name, c + V[:, :1] * [1, 0, 0] + V[:, 1:2] * n + V[:, 2:] * z, F, mat)
    put('card', c - [0, 0, h + .02 * g], (.045 * g, 2.6, .07 * g), 1.4, D['metal']); put('card', c, (w, 1.7, h), 1.6, D['plastic']); put('card', c + [0, 1.5, .04 * h], (w * .84, .8, h * .82), .7, D['paper'])
    put('card', c + [0, 2.2, -.24 * h], (w * .46, .6, h * .40), .5, D['blue']); put('card', c + [0, 2.8, -.33 * h], (w * .20, .7, h * .17), 1.2, D['face']); put('card', c + [0, 2.8, -.02 * h], (w * .32, .6, h * .13), 1., D['coat'])
    for i, e in enumerate((.60, .44)): put('card', c + [0, 2.2, (.34 + .22 * i) * h], (w * e, .5, h * .055), .4, D['ink'])
    o.loose.append(Moving('strand', 'cord', 'cordcard', 'chest', ('card',), dict(joints=1)))


def field(o, D):
    """Folded kerchief. The upper turn follows the neck below the jaw.
    The two ends cross in front and disappear inside the shirt."""
    from .. import plump
    s = o.s; M = s.M; g = M.wide; neck = M.J['neck']
    m, n = (112, 45) if s.film else (32, 10)
    a = np.linspace(-np.pi, np.pi, m, endpoint=False)
    x, y = np.sin(a), np.cos(a); front = np.maximum(0, y)
    body = W.Surface(M.P, M.b.faces)
    def radius(h):
        c = neck - [0, 0, h * g]
        return np.mean([np.linalg.norm(body.cast(c, [side, 0, 0])[0] - c) for side in (-1, 1)])
    r = radius(.18)
    # At the back the collar stands high. Carry the turn up to the nape,
    # dipping again below the jaw and the chin strap.
    def high(c): return r * (-D['rise'] - .58 * step((.25 - c) / .56) + .37 * np.maximum(0, c) ** 2)
    top = high(y); bottom = r * (.24 + .86 * front ** 3)
    t = np.linspace(0, 1, n)[:, None]
    z = top + (bottom - top) * t
    # Two shallow folds with a diagonal tuck at the throat.
    wave = 2 * t + .18 * x + .24 * np.abs(x - .13) * front
    roll = .045 * np.cos(2 * np.pi * wave) * (1 - t)
    flare = (.43 + .37 * x ** 2) * t ** 2
    R = r * (1.055 + roll + flare + .09 * front * (1 - t))
    rows = np.stack([R * x, R * y, z], axis=2)
    turn = rows[0] * [.87, .87, 1] + [0, 0, .04 * r]
    V, F = plump.skin(neck + np.vstack([turn[None], rows]))
    s.add('kerchief', *plump.inside(V, F, 1.25), D['mat'], 'collar')
    def hold(P, near):
        k = step((neck[2] - P[:, 2] + .1 * r) / (.65 * r))
        nape = step(((neck[2] - P[:, 2]) / r - .76) / .46)
        return dict(chest=.88 - .66 * k - .16 * nape, neck=.12 + .51 * k - .11 * nape, head=.15 * k + .27 * nape)
    s.pieces[-1].hold = hold
    # Allow for cloth thickness where the band closes around the neck.
    X, Y, Z = (M.P - neck).T; d = np.hypot(X, Y); c = Y / np.maximum(d, 1e-6)
    u = (Z - high(c)) / r
    s.back.append(.18 * r * step((u + .12) / .32) * (1 - step((u - .5) / .6)) * (1 - step((d / r - 1.1) / .45)) * (M.b.parts['head'] < .5))


KINDS = dict(field=field, necktie=necktie, bow=bow, badge=badge)


def wear(s, name='necktie', **over): D = {**tables.load(FILE)[name], **over}; o = Worn(s, D); KINDS[D['kind']](o, D); return o
def skin(o, W_): return W_
def moving(o): return o.loose
