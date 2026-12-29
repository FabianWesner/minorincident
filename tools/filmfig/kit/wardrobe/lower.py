"""Skirt (also the lower half of a bathrobe), belt, sash, torn edges. Numbers: skirt.json, belt.json; the robe is a cut of top.json.
A skirt is a ring that starts at `from` and ends at `hem` (heights on the base man); side, front, back = distance from the skin at both ends."""
import json
from pathlib import Path
import numpy as np
from .. import garment as G, tables, wear as W, plump
from ..body import LAND
from ..part import Moving
from ..shape import catmull, smooth_lerp
from . import sweater as S
from .sweater import step, follow, TAU
from .trousers import Legs


class Ring:
    """a = 0 front, pi/2 his left; t = 0 waist, 1 hem"""

    def __init__(self, M, D):
        u = np.linspace(D['from'], D['hem'], 24); k = np.linspace(0, 1, 24); lo = u < LAND['crotch']; w, f, b = (np.array(q, float) for q in M.ring(np.maximum(u, LAND['crotch']))); L = M.leg(np.minimum(u, .78)); y = np.where(lo, L[0], M.z(u))
        w = np.where(lo, np.maximum(L[2], .9 * w), w); f = np.where(lo, L[3], f); b = np.where(lo, L[4], b); g = lambda q: M.thick + 2.5 + (q[0] + (q[1] - q[0]) * k ** .85) * M.wide; w, f, b = w + g(D['side']), f + g(D['front']), b - g(D['back'])
        for i in range(1, 24): w[i], f[i], b[i] = max(w[i], w[i - 1]), max(f[i], f[i - 1]), min(b[i], b[i - 1])          # it hangs from hip and seat and never runs back in below them
        for _ in range(8): y[1:-1], w[1:-1], f[1:-1], b[1:-1] = (.5 * q[1:-1] + .25 * (q[:-2] + q[2:]) for q in (y, w, f, b))
        c = (f + b) / 2; e = 1 + D.get('flare', 0.) * k; w, f, b = w * e, c + (f - c) * e, c + (b - c) * e          # flare: share by which the hem is wider, nothing at the belt
        self.y0, self.y1 = y[0], y[-1]; self.T = np.stack([y, w, f, b], 1); self.n, self.deep, self.sharp = D['folds'], D['deep'] * M.wide, D.get('sharp', 0.); self.long = D['hem'] < .56

    def at(self, a, t, off=0.):
        a = np.asarray(a, float); t = np.asarray(t, float); y = self.y0 + (self.y1 - self.y0) * t; w, f, b = np.moveaxis(smooth_lerp(y, self.T[:, 0], self.T[:, 1:]), -1, 0); m, h = (f + b) / 2, (f - b) / 2; p = 2.3; s, c = np.sin(a), np.cos(a); r = (np.abs(s) ** p + np.abs(c) ** p) ** (-1 / p); n = self.n; g = n * a + 1.3 * np.sin(2 * a + .7) * (1 - self.sharp) + .5 * np.sin(5 * a) * (1 - self.sharp) + .25 * np.sin(4 * t); big = np.cos(g)
        fold = (np.sign(big) * np.abs(big) ** (.9 - .5 * self.sharp) + .2 * np.cos(1.7 * n * a + 1.7 * np.sin(3 * a)) + .5) * self.deep * np.clip(t, 0, 1) ** (.8 - .5 * self.sharp) + 1.4 * np.cos(3 * n * a) * np.exp(-((t - .03) / .05) ** 2) * (1 - self.sharp); return np.stack([r * s * (w + fold + off), m + r * c * (h + fold + off), y + 0 * a], -1)

    def rim(self, t, off=0., n=60): P, N = plump.ring(self.at, t, off, n=2 * n); N[:, 2] = 0; return P, N / np.linalg.norm(N, axis=1, keepdims=True)


def inside(R, P, gap):
    """trouser legs that would come out of the skirt over them are held back"""
    m = R.T[:, 2:].mean(); t = (P[:, 2] - R.y0) / (R.y1 - R.y0); a = np.arctan2(P[:, 0], P[:, 1] - m); u = np.clip(t, 0, 1)
    for _ in range(4): Q = R.at(a, u); a = a + plump.ang(np.arctan2(P[:, 0], P[:, 1] - m), np.arctan2(Q[:, 0], Q[:, 1] - m))
    r = np.hypot(P[:, 0], P[:, 1] - m); lim = np.hypot(Q[:, 0], Q[:, 1] - m) - gap; k = np.where(t > 0, np.minimum(1, lim / np.maximum(r, 1e-6)), 1); k = 1 + (k - 1) * (1 - step((t - 1) / .12)); return np.stack([P[:, 0] * k, m + (P[:, 1] - m) * k, P[:, 2]], 1)


def skirt(s, D):
    M, film = s.M, s.film; R = s.skirt = Ring(M, D); s.tailor.skirt = R; first = len(s.pieces); T = None if s.on.get('trunk') else getattr(s, 'T', None); o = D.get('open'); m, n = (260, 90) if film else (44, 14)
    if T is not None:                                    # the surface itself is pressed below the top, so that band, seams and hem keep their layers on it
        free = R.at
        def pressed(a, t, off=0.): Q = free(a, t); return Legs.under(s, T, Q) + (free(a, t, off) - Q)
        R.at = pressed
    if o:                                                # wrapped: one edge lies over the other above, they part towards the hem
        A = lambda t, u: (-o * .5 + o * 1.0 * t) + (TAU + o * .9 * (1 - t) - o * 1.0 * t - 0) * u; P = np.stack([(lambda u: R.at(A(t, u), np.full(m, t)) + (lambda q: q * np.clip((.06 - u) / .06, 0, 1)[:, None] * 3. - q * np.clip((u - .94) / .06, 0, 1)[:, None] * 3.)(np.stack([np.sin(A(t, u)), np.cos(A(t, u)), 0 * u], 1)))(np.linspace(0, 1, m)) for t in np.linspace(0, 1, n)]); mid = np.array([0, R.T[:, 2:].mean(), (R.y0 + R.y1) / 2]); V, F = plump.skin(P, np.tile(mid, (m * n, 1)), closed=False)
    else: P, _, _ = plump.grid(R.at, m, n, film); V, F = plump.skin(P)
    s.add('skirt', *plump.inside(V, F, max(M.thick, 2.)), D['mat'], 'skirt'); s.on['skirt'] = W.Surface(V, F)
    s.gore_cols = m
    if D.get('gore') and o: gore(s.pieces[-1], np.concatenate([A(t, np.linspace(0, 1, m)) for t in np.linspace(0, 1, n)]), D['gore'], s)
    if not o: P, N = plump.ring(R.at, 1., n=160); s.add('skirthem', *plump.band(P, N, (0, 0, 1), S.HEM), D['mat'], 'skirt'); s.seam(P + N * .9 - [0, 0, 7], N, 'skirthem', D['thread'], rule='skirt')
    if D.get('band'):
        P, N = R.rim(0.); tall = D['band']; first_band = len(s.pieces); s.add('skirtband', *plump.band(P, N, (0, 0, 1), [(-1, -3), (-2, .6), (-.6, 2.4), (tall * .5, 2.7), (tall - .8, 2.4), (tall, .8), (tall, -2)]), D['mat'], 'skirt')
        for z in (3.2, tall - 2.6): s.seam(P + N * 2.6 + [0, 0, z], N, 'skirtband', D['thread'], rule='skirt')
        mid = R.T[:, 2:].mean(); a = np.linspace(0, TAU, 121)[:-1]; rows = np.linspace(0, tall * 1.3, 8); far = []                # it is sewn straight down; the skirt widens under it, so every height moves out by as much
        for z in rows: Q = R.at(a, np.full(120, z / (R.y1 - R.y0))); g = np.arctan2(Q[:, 0], Q[:, 1] - mid); i = np.argsort(g); far.append(np.interp(a, g[i], np.hypot(Q[i, 0], Q[i, 1] - mid), period=TAU))
        far = np.array(far) - far[0]; far = np.maximum(np.hstack([far, far[:, :1]]), 0)
        for q in s.pieces[first_band:]:
            V = q.V; c = V[:, :2] - [0, mid]; u = np.mod(np.arctan2(c[:, 0], c[:, 1]), TAU) / TAU * 120; j = np.minimum(u.astype(int), 119); f = u - j; h = np.clip((V[:, 2] - P[:, 2].mean()) / rows[-1] * 7, 0, 6.999); k = h.astype(int); e = h - k
            d = (far[k, j] * (1 - f) + far[k, j + 1] * f) * (1 - e) + (far[k + 1, j] * (1 - f) + far[k + 1, j + 1] * f) * e; q.V = np.hstack([V[:, :2] + c / np.linalg.norm(c, axis=1, keepdims=True) * d[:, None], V[:, 2:]])
    if T is not None:                                    # below the top that hangs over it
        for q in s.pieces[first:]: q.V = q.V + (Legs.under(s, T, q.V) - q.V) * (1 - step((q.V[:, 2:] - T.y1 + 1) / 5))      # what looks out already lies on pressed cloth
        if not T.open: s.tailor.pieces = [q for i, q in enumerate(s.pieces) if i < first or q.V[:, 2].max() > T.y1 + 6]
    p = M.b.parts; s.hides.append((p['leg'] + p['torso'] > .5) & (p['arm'] < .3) & (M.P[:, 2] > R.y0 + 6) & (M.P[:, 2] < R.y0 + .45 * (R.y1 - R.y0)))


def gore(q, a, D, s):
    """panels of the skirt between two angles, on both sides, become a piece of their own, so that they can have their own colour"""
    k = len(a); mid = np.array([a[[i if i < k else i - k for i in f if i < 2 * k]].mean() for f in q.F]); n = k // s.gore_cols; col = a.reshape(n, -1)[n // 2]; mid = np.array([col[int(np.median([i % s.gore_cols for i in f]))] for f in q.F]); mid = np.abs(plump.ang(mid, 0)); on = (mid > D[0]) & (mid < D[1]); c = np.cumsum([0] + [len(f) for f in q.F]); out = []
    for hit in (~on, on):
        ids = np.flatnonzero(hit); use = sorted({v for i in ids for v in q.F[i]}); ix = {v: j for j, v in enumerate(use)}; H = W.Faces([tuple(ix[v] for v in q.F[i]) for i in ids]); H.uv = np.vstack([q.F.uv[c[i]:c[i + 1]] for i in ids]); H.keep = True; out.append((q.V[use], H))
    (q.V, q.F), (V, F) = out; s.add('gore', V, F, q.mat, 'skirt')


def weigh(s, P):
    """in front it lies on the thighs and breaks at the knee like trousers do, behind it hangs from the seat; between the legs both pull alike"""
    from .trousers import along
    M = s.M; r, f = along(getattr(s, 'tailor', s), P); b = step((M.J['legL'][1] - P[:, 1]) / (1.2 * M.wide) + .5); r = r * (1 - .35 * b); f = f * (1 - .45 * b); own = .5 + .5 * np.sin(np.clip(P[:, 0] / (.6 * M.wide), -1, 1) * np.pi / 2); return {'hip': 1 - r, **{j + k: r * w * q for k, w in (('L', own), ('R', 1 - own)) for j, q in (('leg', 1 - f), ('shin', f))}}


def skin(s, W_):
    """seat and thighs under a skirt move like legs in trousers; the short trousers under it do that themselves"""
    from . import trousers
    if hasattr(getattr(s, 'tailor', s), 'legs'): return W_
    return trousers.skin(getattr(s, 'tailor', s), W_)


def over(s):
    """pieces of the tops that hang over a skirt: below the waist they go with its bones like the skirt itself, so nothing of it can come through them"""
    t = getattr(s, 'tailor', s); return [q for q in t.pieces if q.rule == 'trunk' and any(getattr(q, 'layer', None) is o for o in getattr(t, 'tops', [])) and q.V[:, 2].max() > t.skirt.y0 + 6] if any(k == 'skirt' for k, _ in t.outfit) else []


def moving(s):
    """held at the belt, or just below a tied one; a skirt to the knee or longer bends at two more places"""
    R = s.skirt; z = [float(s.M.m([0, 0, R.y0 + (R.y1 - R.y0) * q])[2]) for q in ((max(.06, (s.sash[0] + s.sash[1] + .010 / s.M.k - R.y0) / (R.y1 - R.y0)) if hasattr(s, 'sash') else .06, .36, .66, .97) if R.long else (.06, .5, .97))]; return [Moving('ring', 'skirt', 'skirt', 'hip', (s.tag + 'skirt',), dict(also=list(dict.fromkeys(q.name for q in over(s) if not q.host)), apart=['legL', 'legR', 'hemL', 'hemR'], levels=z, columns=8, hits=['legL', 'legR', 'shinL', 'shinR']))] + [Moving('strand', 'sash', n, 'hip', (s.tag + n,), dict(joints=3 if np.linalg.norm(q - p) * s.M.k > .27 else 2, over='skirt')) for n, (p, q) in getattr(s, 'ends', {}).items()]        # the ends of a sash hang from its knot, not in the skirt


FILE = Path(__file__).with_name('skirt.json')


def wear(s, name='plain', **over): from . import Layer; g = Layer(s); g.details = ['skirt']; skirt(g, {**tables.load(FILE)[name], **over}); return g


# ---------------------------------------------------------------- belt, sash, threads
def waist(s):
    """what a belt lies on and a shirt is tucked into: the skirt if one is worn, not the trousers under it"""
    return getattr(s, 'skirt', None) if any(k == 'skirt' for k, _ in s.outfit) else getattr(s, 'legs', None) or getattr(s, 'skirt', None)


def belt(s, D):
    L = waist(s)
    if L is None: raise SystemExit('a belt needs trousers or a skirt')
    P, N = L.rim(0., 3.0, 72); P = P + [0, 0, 7.5]
    for o in getattr(s, 'tops', []) if D.get('gear') else []:          # a duty belt goes over a vest that hangs lower than it
        if hasattr(o, 'edge') and np.max(o.T.y1) > P[:, 2].min() - D['width']:
            out = N * [1, 1, 0]; out /= np.linalg.norm(out, axis=1, keepdims=True); H = [o.whole.cast(p + n * 200, -n) for p, n in zip(P, out)]; d = np.array([max((h[0] - p) @ n + 2., 0) if h else 0. for h, p, n in zip(H, P, out)])
            for _ in range(6): d = np.maximum(d, .5 * d + .25 * (np.roll(d, 1) + np.roll(d, -1)))
            P = P + out * d[:, None]
    s.add('belt', *W.ribbon(P, N, D['width'], D['thick'], 100, closed=True), D['mat'], 'trunk'); i = int(np.argmax(P[:, 1])); q = P[i] * [0, 1, 1] + [0, D['thick'] + 1.6, 0]; a = np.linspace(0, TAU, 44, endpoint=False); sq = lambda v: np.sign(v) * np.abs(v) ** .42
    b = D.get('buckle', 1.); s.add('buckle', *W.tube(np.stack([sq(np.cos(a)) * 11.5 * b, q[1] - .05 * np.abs(sq(np.cos(a)) * 11.5 * b), q[2] + sq(np.sin(a)) * 9.2 * b], 1), 1.7 * b, 8, True, up=(0, 1, 0)), D['metal'], 'trunk'); s.add('buckle', *W.tube(np.array([q + [-11 * b, .8, 0], q + [-2, 1.2, 0], q + [11 * b, .8, 0]]), 1.1 * b, 8), D['metal'], 'trunk')
    for z in (-1, 1): s.seam(np.vstack([P, P[:1]]) + np.vstack([N, N[:1]]) * D['thick'] + [0, 0, z * D['width'] * .36], np.vstack([N, N[:1]]), 'belt', D['thread'])
    if D.get('gear'): gear(s, D, P, N)
    if D.get('ribbon'): ribbon(s, D['ribbon'], P, N, D)


def ribbon(s, R, P, N, D):
    """a loose ribbon that hangs from the belt 1 cm in front of the trousers: `at` = angle round the belt (0 front, + his left), `long`, `wide` in chest widths"""
    g = s.M.wide; i = int(np.argmin(np.abs(plump.ang(np.arctan2(P[:, 0], P[:, 1] - P[:, 1].mean()), R['at'])))); n = N[i] * [1, 1, 0]; n /= np.linalg.norm(n); V, F, o = [], [], 0
    for q in s.pieces if hasattr(s, 'pieces') else []:
        if q.rule in ('leg', 'skirt') and not q.host: V.append(q.V); F += [tuple(v + o for v in f) for f in q.F]; o += len(q.V)
    T = W.Surface(np.vstack(V), F) if V else None; Q = [P[i] + n * (D['thick'] + .8) - [0, 0, .3 * D['width']]]
    for t in np.linspace(.18, 1, 6): p = P[i] + n * D['thick'] + [n[0] * .10 * g * t, 0, R['long'] * g * t]; h = T.cast(p + n * g, -n) if T else None; far = max((h[0] - p) @ n, 0) if h else 0.; Q.append(p + n * (max(far, (Q[-1] - p) @ n - .06 * g) + min(t / .3, 1) * .015 / s.M.k))
    s.add('ribbon', *W.ribbon(np.array(Q), np.tile(n, (len(Q), 1)), R['wide'] * g, 2.4, 24), R['mat'], '@hip', sub=1); s.loose = float(np.linalg.norm(Q[-1] - Q[0]))


def tagged(s): return [Moving('strand', 'ribbon', 'ribbon', 'hip', ('ribbon',), dict(joints=2))] if hasattr(s, 'loose') else []


def gear(s, D, P, N):
    """what hangs on a duty belt. Each: `kind`, `at` = angle round the belt (0 front, + his left), `size` = half width, depth, height in chest widths. Stiff, it moves with the belt where it hangs. Below a vest it hangs lower, or the hem would go through it when he bends"""
    g = s.M.wide; ang = np.arctan2(P[:, 0], P[:, 1] - P[:, 1].mean()); hem = max([float(np.max(o.T.y1)) + .12 * g for o in getattr(s, 'tops', []) if hasattr(o, 'edge')], default=-np.inf)
    for q in D['gear']:
        i = int(np.argmin(np.abs(np.angle(np.exp(1j * (ang - q['at'])))))); n = N[i] * [1, 1, 0]; n /= np.linalg.norm(n); z = np.array([0, 0, 1.]); x = np.cross(z, n); w, d, h = np.array(q['size']) * g; o = P[i] + n * (D['thick'] + d - .6) + [0, 0, np.clip(hem - P[i, 2] + 1.02 * h, 0, .8 * h)]; sub = 1 if s.film else 0; at = P[i].copy()
        def put(V, F, mat, name=q['kind'], at=at): s.add('gear_' + name, o + V[:, :1] * x + V[:, 1:2] * n + V[:, 2:] * z, F if np.linalg.det(np.stack([x, n, z])) > 0 else [f[::-1] for f in F], mat, 'trunk', sub=sub); s.pieces[-1].weigh = lambda s, p, near, Q=None, at=at: {k: np.full(len(p.V if Q is None else Q), float(np.asarray(v).flat[0])) for k, v in S.weights(s, p, near, at[None]).items()}
        box = lambda c, half, r, shape=None: W.rbox(np.array(c, float), half, r, 4 if s.film else 2, shape)
        if q['kind'] == 'pouch':
            put(*box((0, 0, .1 * h), (w, d, h), .30 * min(w, d) + 1), D['mat']); put(*box((0, .8, -.52 * h), (w * 1.07, d * 1.10, h * .50), .30 * min(w, d) + 1), D['mat']); b = G.button(np.array([0, d * 1.10 + .8, -.22 * h]), np.array([0, 1., 0]), 2.8); put(*b, D['metal'])
        if q['kind'] == 'holster':
            def taper(u, V): V = V.copy(); k = np.clip(u[:, 2] * .5 + .5, 0, 1); V[:, 0] *= 1 - .30 * k; V[:, 0] += .14 * w * k; V[:, 1] *= 1 - .22 * k; return V
            put(*box((0, 0, .55 * h), (w, d, h), .5 * d + 1, taper), D['mat']); put(*box((0, d * .25, -.02 * h), (w * .34, d * .95, h * .50), 2.2), D['mat'])
            def grip(u, V): V = V.copy(); V[:, 0] -= .20 * w * np.clip(-u[:, 2], -1, 1); return V
            put(*box((-.18 * w, -.1 * d, -.62 * h), (w * .46, d * .52, h * .34), .4 * d, grip), D['grip'], 'grip')
        if q['kind'] == 'radio':
            put(*box((0, 0, 0), (w, d, h), .35 * d + 1), D['grip'], 'radio'); put(*W.tube(np.array([(-.55 * w, 0, -h * .9), (-.55 * w, 0, -h * 1.5), (-.55 * w, 0, -h * 2.1)]), .16 * w, 8), D['grip'], 'radio'); put(*box((.4 * w, 0, -h * 1.05), (w * .24, d * .4, h * .12), 1.5), D['grip'], 'radio'); put(*box((0, .3 * d, .35 * h), (w * 1.06, d * .85, h * .62), .35 * d + 1), D['mat'])


def sash(s, D):
    """tied belt of a robe: ring, knot, two tails"""
    M = s.M; T = s.T; u = D['at']; y = float(M.z(u)); w = D['wide'] * M.wide; h = D['thick']; two = [(-.48 * w, -9), (-.5 * w, .5 * h), (-.38 * w, h), (-.18 * w, .95 * h), (0, .55 * h), (.14 * w, .95 * h), (.36 * w, h), (.5 * w, .6 * h), (.48 * w, -9)]; a = np.linspace(0, TAU, 90, endpoint=False); P, N = follow(T.at, a, np.full(90, float(np.clip(T.t(y), 0, 1))), 1.5 + (8. if 'shawl' in s.details else 0) * np.exp(-(plump.ang(a, 0) / .5) ** 2)); N[:, 2] = 0; N /= np.linalg.norm(N, axis=1, keepdims=True); P[:, 2] = y + 2.5 * np.cos(a)
    R = s.skirt; m = R.T[:, 2:].mean(); grid = np.linspace(-np.pi, np.pi, 91); rows = np.linspace(-.6, .6, 9) * w; far = []       # every height of the belt lies on what stands out more there, trunk or skirt
    def out(Q): g = np.arctan2(Q[:, 0], Q[:, 1] - m); i = np.argsort(g); return np.interp(grid, g[i], np.hypot(Q[i, 0], Q[i, 1] - m), period=TAU)
    for z in y + rows: far.append(np.maximum(out(T.at(a, np.full(90, float(np.clip(T.t(z), 0, 1))))), out(R.at(a, np.full(90, (z - R.y0) / (R.y1 - R.y0)))) if z >= R.y0 else 0))
    far = np.array(far) + 2.; far[1:-1] = np.maximum(far[1:-1], .5 * far[1:-1] + .25 * (far[:-2] + far[2:])); far += (8. if 'shawl' in s.details else 0) * np.exp(-(grid / .5) ** 2); s.sash = (y, .5 * w)
    def lie(V, base):                                    # moves points out from the ring at the middle of the belt to the one at their own height
        g = (np.arctan2(V[:, 0], V[:, 1] - m) + np.pi) / TAU * 90; j = np.clip(g.astype(int), 0, 89); e = g - j; q = np.clip((V[:, 2] - y - rows[0]) / (rows[-1] - rows[0]) * 8, 0, 7.999); k = q.astype(int); f = q - k; at = lambda k: far[k, j] * (1 - e) + far[k, j + 1] * e; r = np.hypot(V[:, 0], V[:, 1] - m); d = at(k) * (1 - f) + at(k + 1) * f - (at(4) if base else r); return V + np.stack([V[:, 0] / r * d, (V[:, 1] - m) / r * d, 0 * d], 1)
    P = np.hstack([lie(np.column_stack([P[:, :2], np.full(len(P), y)]), False)[:, :2], P[:, 2:]])
    V, F = W.ribbon(P, N, w, h, 90, closed=True, prof=two); s.add('sash', lie(np.asarray(V, float), True), F, D['mat'], 'trunk'); q = P[0] + [0, h * .8, 0]; r = D.get('knot', .32) * w; s.add('sash', *W.rbox(q, (r * 1.05, r * .8, r), r * .78, 6 if s.film else 4), D['mat'], 'trunk', sub=1); R = s.skirt
    for i, (x, l, k) in enumerate(D.get('tails', ((-.30, .62, .42), (.24, .46, .40)))):
        t = np.linspace(0, l, 7); ang = np.linspace(.02, x, 7); Q, NN = follow(R.at, ang, t * .9 + .02, 9.); Q[0] = q + [r * np.clip(3 * x, -.8, .8), 2, r * .5]; Q[1:, 1] = np.maximum(Q[1:, 1], q[1] - 6); s.add(f'sashend{i}', *W.ribbon(Q, NN, k * w * 1.6, h * .75, 40, width_prof=[(0, .5), (.25, .85), (1, 1.05)]), D['mat'], '@hip')
        if 'yarn' in D: d = Q[-1] - Q[-2]; d /= np.linalg.norm(d); b = np.cross(d, NN[-1]); b /= np.linalg.norm(b); e = np.linspace(-.44, .44, 7)[:, None] * k * w * 1.6; s.add(f'sashend{i}', *threads(Q[-1] + b * e + NN[-1] * .4 * h - 2 * d, np.tile(d, (7, 1)), np.tile(NN[-1], (7, 1)), 12, 6, np.random.default_rng(i), (2, 4)), D['yarn'], '@hip')
        s.ends = {**getattr(s, 'ends', {}), f'sashend{i}': (Q[0], Q[-1])}


def shawl(s, D):
    """collar in one piece from the crossing in front round the neck: it lies on the edge of the opening"""
    T = s.T; g = S.gap(s.D); t = np.linspace(.84, .09, 20); L, NL = follow(T.at, g(t) * 1.0, t, 1.); b = np.linspace(g(0.) + .60, np.pi, 9); B, NB = follow(T.at, b, 0 * b, 1.); B = B + np.stack([0 * b, 0 * b, -4 * np.sin((b - b[0]) / (np.pi - b[0]) * np.pi / 2)], 1); NB = NB + [0, 0, -.35]; up = D.get('stand', 0.) * D['width'] * s.M.wide * np.sin((b - b[0]) / (np.pi - b[0]) * np.pi / 2) ** .8; B[:, 2] -= up; NB = NB * [1, 1, 1 - min(D.get('stand', 0.) * 2, 1)]; P = np.vstack([L, B]); N = np.vstack([NL, NB]);          # stand: how far behind the neck it stands up, in its own widths
    P = np.vstack([P, P[-2::-1] * [-1, 1, 1]]); N = np.vstack([N, N[-2::-1] * [-1, 1, 1]])
    for _ in range(24): P[8:-8] = .5 * P[8:-8] + .25 * (P[7:-9] + P[9:-7]); N[8:-8] = .5 * N[8:-8] + .25 * (N[7:-9] + N[9:-7])      # one soft turn from the lapel to the neck
    N /= np.linalg.norm(N, axis=1, keepdims=True); u = np.abs(np.linspace(-1, 1, len(P))); P = P + N * (5. * np.exp(-((u - .42) / .20) ** 2))[:, None]; w = D['width'] * s.M.wide; h = D['thick']
    prof = [(-.48 * w, 0), (-.51 * w, .4 * h), (-.43 * w, .85 * h), (-.2 * w, h), (0, .94 * h), (.2 * w, h), (.43 * w, .9 * h), (.51 * w, .45 * h), (.48 * w, 0), (0, -.2 * h)]; wp = [(0, .5), (.1, .82), (.25, .95), (.5, 1), (.75, .95), (.9, .82), (1, .5)]; V, F = W.ribbon(P, N, w, h, 120 if s.film else 72, prof=prof, width_prof=wp); V = np.asarray(V, float).copy()
    m = len(V) // (len(V) // len(W.simple(prof) if W.LOW else prof)); up = np.zeros(len(V)); N_ = np.zeros((len(V), 3))
    for i, p in enumerate(V):                            # where the cloth below rises to the shoulder the collar rises with it
        q, n = s.on['trunk'].near(p); d = (p - q) @ n; N_[i] = n; up[i] = max(1.5 + (h * .8 if 0 < i % m < m - 2 else 0) - d, 0) if -12 < d < h and q[2] > T.y0 + 3 else 0
    up = up.reshape(-1, m)
    for _ in range(10): e = up.copy(); e[1:-1] = .5 * up[1:-1] + .25 * (up[:-2] + up[2:]); up = np.maximum(up, e)
    V = V + N_ * up.reshape(-1, 1)
    s.add('shawl', V, F, D['mat'], 'collar', sub=1)
    c = catmull(P, 160); t = np.gradient(c, axis=0); nc = catmull(N, 160); nc /= np.linalg.norm(nc, axis=1, keepdims=True); b = np.cross(t, nc); b /= np.linalg.norm(b, axis=1, keepdims=True); m = np.array([0, float(s.M.J['neck'][1]), 0]); b *= np.sign(((m - c) * [1, 1, 0] * b).sum(1, keepdims=True))      # towards the neck
    S.brim(s, c + .45 * w * b); P = s.M.P; d = np.linalg.norm(P[:, None] - c[None], axis=2); i = d.argmin(1); o = ((P - c[i]) * b[i]).sum(1) / w
    s.bare |= (d.min(1) < .9 * w) & (o > .05) & (P[:, 2] - c[i][:, 2] < .012 / s.M.k) & (s.M.b.parts['arm'] < .3) & (s.M.b.parts['head'] < .5)          # it stands off the neck: cut off right at its edge the skin left a jagged hole
    for q in s.pieces:                                   # no corner of the cloth below looks out at the inner edge
        if not q.name.endswith(('trunk', 'yoke')): continue
        d = np.linalg.norm(q.V[:, None] - c[None], axis=2); i = d.argmin(1); o = ((q.V - c[i]) * b[i]).sum(1); over = np.where(d.min(1) < .8 * w, np.maximum(o - .22 * w, 0), 0); q.V = q.V - b[i] * over[:, None]
        r, rc = np.linalg.norm((q.V - m)[:, :2], axis=1), np.linalg.norm((c[i] - m)[:, :2], axis=1); g_ = step((rc - r) / (.12 * w)) * (d.min(1) < .8 * w); q.V = q.V + (c[i] - 3 * nc[i] - q.V) * g_[:, None]          # and where the collar stands upright, inside is towards the neck: such a corner goes below its middle
    k = slice(None, None, 1 if s.film else 5); X = c[k]; away = (X - m) * [1, 1, 0]; away = away / np.linalg.norm(away, axis=1, keepdims=True) + [0, 0, .8]; R = [X - 1.5 * nc[k]]          # facing: below the lapel cloth runs on under the robe
    for _ in range(3): H = [s.on['trunk'].near(x + .25 * w * y) for x, y in zip(X, away)]; X = np.array([h[0] for h in H]); up = np.array([h[1] for h in H]); R.append(X - 3 * up)
    s.add('shawl', *S.facing(R, nc[k]), D['mat'], 'collar')


def threads(P, D, N, length, spread, rng, per=(3, 6), thick=1.9):
    """torn edge: bundles of fine yarn ends of very different length that start close together, lean the same way and part towards their tips"""
    V, F = [], []
    for p, d, n in zip(P, D, N):
        s = np.cross(d, n); s /= np.linalg.norm(s); lean, out, long = rng.normal(0, .22), rng.uniform(-.05, .22), length * rng.uniform(.65, 1.25); m = rng.integers(*per, endpoint=True); at = np.linspace(-.5, .5, m) * spread * rng.uniform(.6, 1.) if m > 1 else [0.]
        for x in at:
            l = long * (rng.uniform(.35, .7) if rng.random() < .4 else rng.uniform(.8, 1.25)); w = thick * rng.uniform(.8, 1.15); q = d + s * (lean + x / spread * rng.uniform(-.2, .7)) + n * out; q /= np.linalg.norm(q); c = p + s * (x + rng.uniform(-.8, .8)) - d * 3.5; b = (s * rng.normal(0, .30) + n * rng.normal(0, .12)) * l; a0 = rng.uniform(0, 2.09); o = len(V)
            for z, k in ((0, 1.), (.5, .95), (.86, .72)): V += [c + q * (l + 3.5) * z + b * z * z + (s * np.cos(a) + n * np.sin(a)) * w * k for a in a0 + np.arange(3) * 2.0944]
            V.append(c + q * (l + 3.5) + b); F += [(o + r * 3 + i, o + r * 3 + (i + 1) % 3, o + r * 3 + 3 + (i + 1) % 3, o + r * 3 + 3 + i) for r in range(2) for i in range(3)] + [(o + 6 + i, o + 6 + (i + 1) % 3, o + 9) for i in range(3)]
    return np.array(V), F


def marks(s, D):
    """worn places on a robe: flat light strokes. at = [part, angle, share of the way down, half length, half width in chest widths, tilt]"""
    g = s.M.wide
    for i, (where, a, t, l, w, tilt) in enumerate(D['at']):
        at = s.T.at if where == 'trunk' else s.skirt.at; p = follow(at, np.array([a]), np.array([t]), 0.)[0][0]; r = np.random.default_rng(i + 1); x = np.linspace(-l, l, 9); up = np.sqrt(np.maximum(1 - (x / l) ** 4, .15)) * w; q = np.vstack([np.column_stack([x, -up * r.uniform(.6, 1.15, 9)]), np.column_stack([x, up * r.uniform(.6, 1.15, 9)])[::-1]]) * g; c, z = np.cos(tilt), np.sin(tilt); s.add('mark', *W.decal(s.on[where], p, q @ np.array([[c, z], [-z, c]]), .5, .9, 4, n=54 if s.film else 24), D['mat'], where)


def fray(s, D):
    """threads at the hem of the skirt and at the cuffs. every = distance between bundles as a share of the way round"""
    rng = np.random.default_rng(3); n = int(1 / D['every']); down = np.array([0, 0, 1.])
    if hasattr(s, 'skirt') and s.on.get('skirt'):
        o = s.skirt; a = np.linspace(.12, TAU - .12, n) + rng.uniform(-.02, .02, n); P, N = follow(o.at, a, np.full(n, 1.), -1.); s.add('fray', *threads(P, down + N * .10, N, D['length'], .75 * D['length'], rng), D['mat'], 'skirt')
    if hasattr(s, 'L') and D.get('cuffs', True): P, N = plump.ring(s.L.at, 1., 2.6, n=22); d = s.L.frame(np.array([1.]))[1][0]; s.pair('fraycuff', *threads(P + d * (max(q[0] for q in s.D['cuff']) - 1), np.tile(d, (22, 1)), N, D['length'] * .65, .6 * D['length'], rng, (2, 4), 1.4), D['mat'], rule='sleeve')
