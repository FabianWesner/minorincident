"""More hats: flat cap, fire, riot, football and flight helmet, headlamp, sun visor, goggles, nurse cap, gas mask. An entry of hat.json with `gear` is made here.
Same drawing units as the hats of extras.py (head 145 wide, x to his left, d forward, y down, top of the skull at 27.5). `seat`: how far a hat may move up on a head whose
eyes stand higher than on the drawn one, so that its edge stays off the brows. `open`: hair stays free, it is only held down under and beside the piece (kit/groom.py `held`)."""
from types import SimpleNamespace as NS
import numpy as np
from .. import cap as capkit, garment as G, plump, wear as W
from ..shape import catmull
from . import extras as X

TAU = 2 * np.pi; sm = lambda t: (lambda k: k * k * (3 - 2 * k))(np.clip(t, 0, 1)); unit = lambda v: v / np.maximum(np.linalg.norm(v, axis=-1, keepdims=True), 1e-9)
EYES = 124.                                                  # top of the eye sockets on the head the hats were drawn on
deg = lambda a: np.degrees(np.abs((a + np.pi) % TAU - np.pi))


class Head:
    """the measured head in drawing units: where the eyes and ears lie, and its skin to lay things on"""

    def __init__(self, s):
        M = s.M; self.R = X.on_head(M); o, e = self.R(np.zeros((1, 3)))[0], self.R(np.ones((1, 3)))[0]; self.k = e - o; self.P = (M.P - o) / self.k; self.on = M.b.parts['head'] > .5; of = lambda n: (lambda q: q[q[:, 0] > 0])(self.P[M.b.verts(n)])
        so, ear = of('socket'), of('ear'); self.eye = NS(lo=so.min(0), hi=so.max(0), c=(so.min(0) + so.max(0)) / 2); self.ear = NS(lo=ear.min(0), hi=ear.max(0), c=ear.mean(0)); self.S = W.Surface(self.P, [f for f in M.b.faces if all(self.on[list(f)])]); self.film = s.film
        q = self.P[self.on & (np.abs(self.P[:, 0]) < 6) & (self.P[:, 1] > self.eye.c[1])]; self.chin = q[:, 2].max(); self.nose = q[:, 1].max()

    def round(self, y, tilt, off, m, soft=6):
        """a ring round the skull, `off` above the skin: y = its height at the middle of the head, tilt lifts the front. -> points, normals, its axis; first point in front"""
        c = np.array([0, 857., y]); ax = np.array([0, np.sin(tilt), np.cos(tilt)]); P, N = W.girdle(self.S, c, ax, (0, 1, 0), seg=96)
        for _ in range(soft): P = P * .5 + (np.roll(P, 1, 0) + np.roll(P, -1, 0)) * .25; N = unit(N * .5 + (np.roll(N, 1, 0) + np.roll(N, -1, 0)) * .25)
        P = (P + P[(-np.arange(96)) % 96] * [-1, 1, 1]) / 2; N = unit(N + N[(-np.arange(96)) % 96] * [-1, 1, 1]); P = P + N * off; a = np.arctan2(P[:, 0], P[:, 1] - c[1]); o = np.argsort(a); t = np.linspace(-np.pi, np.pi, m, endpoint=False) + np.pi; t = np.where(t > np.pi, t - TAU, t); at = lambda A: np.stack([np.interp(t, a[o], A[o, k], period=TAU) for k in range(3)], 1)
        return at(P), unit(at(N)), -ax


def seated(D, H):
    """the hat moves up on a head with high eyes, by part of the way: the skull above is the same"""
    up = float(np.clip((EYES - H.eye.lo[2]) * D.get('seat', .6), 0, 15))
    for k in ('dome',):
        if k in D: D[k] = {**D[k], 'c': [D[k]['c'][0], D[k]['c'][1], D[k]['c'][2] - up]}
    D['hidden'] = D.get('hidden', 80.) - up; return up


# ---------------------------------------------------------------- shapes
def closed(P, O=None):
    """rows of rings, the first one closed by a point: a bell. -> V, F outward"""
    m = P.shape[1]; V, F = plump.skin(P, None if O is None else O.C); V = np.vstack([V, P[0].mean(0)[None]]); cap = [(k, (k + 1) % m, len(V) - 1) for k in range(m)]; F = [tuple(f) for f in F]; up = P[0].mean(0) - P[-1].mean(0); return V, F + (cap if W.normals(V, F + cap)[-1] @ up > 0 else [f[::-1] for f in cap])


def slab(P, th, round_=True, loop=False):
    """a sheet (rows from the root to the free edge, columns across) as a closed body: top, rounded edge, underside. th = thickness, a number or one per row and column"""
    n, m = P.shape[:2]; T = np.gradient(P, axis=0); Q = np.roll(P, -1, 1) - np.roll(P, 1, 1) if loop else np.gradient(P, axis=1); N = unit(np.cross(Q, T)); N = N if N[..., 2].mean() < 0 else -N; h = np.broadcast_to(np.asarray(th, float), (n, m))[..., None] / 2; out = unit(T[-1]) * h[-1]
    rows = [*(P + N * h), *([P[-1] + out * .8 + N[-1] * h[-1] * .5, P[-1] + out * .8 - N[-1] * h[-1] * .5] if round_ else []), *(P - N * h)[::-1]]; A = np.stack(rows); k = len(A); V = A.reshape(-1, 3); r = m if loop else m - 1
    F = [(i * m + j, i * m + (j + 1) % m, ((i + 1) % k) * m + (j + 1) % m, ((i + 1) % k) * m + j) for i in range(k) for j in range(r)]
    if not loop: F += [f for c in (0, m - 1) for i in range(k // 2 - 1) for f in [tuple(j * m + c for j in (i, i + 1, k - 2 - i, k - 1 - i))[::-1 if c else 1]]]          # the two ends, strip by strip
    X = V - V.mean(0); K = W.tri(F); F = F if np.einsum('ij,ij->', X[K[:, 0]], np.cross(X[K[:, 1]], X[K[:, 2]])) < 0 else [f[::-1] for f in F]          # the outside looks out, whichever way the columns run
    return V, F


def plate(rows, tip=None, out=None):
    """closed loops of one length, one behind the other, and a point in the middle: buckle, bolt, lens"""
    n = len(rows[0]); V = np.vstack([*rows, [np.mean(rows[-1], 0) if tip is None else tip]]); k = len(rows) - 1; F = [(i * n + j, i * n + (j + 1) % n, (i + 1) * n + (j + 1) % n, (i + 1) * n + j) for i in range(k) for j in range(n)] + [(k * n + j, k * n + (j + 1) % n, len(V) - 1) for j in range(n)]; d = np.mean(rows[-1], 0) - np.mean(rows[0], 0) if out is None else out; return V, F if (W.normals(V, F) @ d).sum() > 0 else [g[::-1] for g in F]


def rod(P, r, m, closed_=False, up=(0, 0, -1)):
    """a tube that keeps every point of its path in the game model too: a rim that lies on the edge of another piece has to follow it"""
    was, W.LOW = W.LOW, False
    try: return W.tube(P, r, m, closed_, up=up)
    finally: W.LOW = was


def disc(c, n, r, prof, film, up=(0, 0, -1), m=None, wide=1.):
    """round body on a face: prof = [(share of r, height)]"""
    n = unit(np.asarray(n, float)); u = np.cross(up, n); u = unit(u); v = np.cross(n, u); a = np.linspace(0, TAU, m or (36 if film else 14), endpoint=False); ring = lambda k, h: c + n * h + np.outer(np.cos(a) * r * k * wide, u) + np.outer(np.sin(a) * r * k, v); return plate([ring(k, h) for k, h in prof], np.asarray(c) + n * prof[-1][1], n)


def pot(D, film, ridge=None, cols=None):
    """shell of a helmet: dome, then straight down to its edge, `edge` = [degrees from the front, how far], `flare` = how far that edge stands off, `bulge` = rounder over the ears"""
    K = D['dome']; O = capkit.Dome(K); m = cols or (144 if film else 56); a = np.linspace(0, TAU, m, endpoint=False); low = X.reach(D, a); rim = np.pi / 2; n = O.at(a, rim, 1., False) - O.at(a, rim, 0., False); base = O.at(a, rim, 0., False); fl = np.interp(deg(a), *np.array(D['flare'], float).T) if np.ndim(D['flare']) else D['flare']; b = D.get('bulge', 0.) * np.exp(-((deg(a) - 92) / 30) ** 2)
    side = lambda k: base - O.U * (low * k)[:, None] + n * (fl * k ** 2.2 + b * np.sin(np.pi * k ** .8))[:, None]
    T = np.linspace(.05, rim, 46 if film else 11); P = np.stack([*(O.at(a, t, 0. if ridge is None else ridge(a, t), False) for t in T), *(side(np.full(m, k)) for k in np.linspace(0, 1, 20 if film else 6)[1:])]); return NS(O=O, a=a, n=n, side=side, P=P, low=low)


def shelled(q, th):
    """outside, inside and edge of a pot as one closed body: one looks into it from below"""
    P = q.P; O = q.O; c = O.C + O.U * -10; I = P - unit(P - c) * th; I = I[::-1][:: 1 if len(P) > 30 else 3][::-1]; I[-1] = P[-1] - q.n * th
    m = P.shape[1]; V1, F1 = closed(P, O); V2, F2 = closed(I, O); n = len(V1); e1 = (len(P) - 1) * m; e2 = n + (len(I) - 1) * m; F = F1 + [tuple(i + n for i in f[::-1]) for f in F2]; rim = [(e1 + k, e1 + (k + 1) % m, e2 + (k + 1) % m, e2 + k) for k in range(m)]; V = np.vstack([V1, V2]); g = W.normals(V, rim)[e1:e1 + m] @ O.U; return V, F + (rim if g.sum() < 0 else [f[::-1] for f in rim])


def under(H, D, margin=16.):
    """head below a pot: gone where the shell hides it from every side, near its edge it steps back behind the shell"""
    K = D['dome']; L = capkit.Dome(K).local(H.P); a = np.arctan2(L[:, 0], L[:, 1]); q = np.radians(margin); up = L[:, 2] + np.min([X.reach(D, a + t) for t in (-q, -q / 2, 0, q / 2, q)], 0); here = L[:, 2] + X.reach(D, a); r = np.hypot(L[:, 0] / K['hw'], L[:, 1] / K['hd'])
    return H.on & (up > 12), np.clip((r - .95) * K['hw'] * H.k[0], 0, 40) * sm((here + 6) / 8) * H.on


def bolt(q, k, x, r, th, film):
    """a disc on the side of a pot, k = share of the way down, x = degrees from the front (to his left)"""
    i = int(np.argmin(np.abs(plump.ang(q.a, np.radians(x))))); return disc(q.side(np.full(len(q.a), k))[i] + q.n[i] * th, q.n[i], r, [(1, -2.), (1, 1.2), (.8, 2.4), (.4, 2.6)], film, q.O.U)


def path_on(q, phi, u):
    """points of the dome of a pot at a height u above its widest line"""
    K = q.O.D; p = K.get('p', 1.9); phi, u = np.broadcast_arrays(np.asarray(phi, float), np.asarray(u, float)); t = np.arccos(np.clip(u / K['up'], 0, 1) ** (p / 2)); P = q.O.at(phi, t, 0., False); return P, unit(q.O.at(phi, t, 1., False) - P)


def tie(s, D, q, k, turn, H):
    """chin strap from both sides of a pot"""
    ends = []
    for x in (1, -1): i = int(np.argmin(np.abs(plump.ang(q.a, x * np.radians(turn))))); ends.append((q.side(np.full(len(q.a), k)) - q.n * 6)[i])
    X.chin(s, D, H.R(np.array(ends)), D['mats']['strap'])


# ---------------------------------------------------------------- hats
def flat(s, D, H, put):
    """flat cap: a wide soft crown that falls forward and is sewn down on a short stiff peak"""
    K = D['dome']; O = capkit.Dome(K); film = s.film; m = 176 if film else 60; a = np.linspace(0, TAU, m, endpoint=False); w = (.5 + .5 * np.cos(a)) ** 1.7; ss = np.sin(a) ** 2; rw, rd, up = K['hw'], K['hd'], K['up']; at = lambda x, f, u: O.C + np.outer(np.sin(a) * x, O.X) + np.outer(np.cos(a) * f, O.F) + np.outer(np.broadcast_to(u, a.shape), O.U)
    wx, wf, u0 = rw + D['puff'][0], rd + D['puff'][1] + D['puff'][2] * w, D['wide'][0] + (D['wide'][1] - D['wide'][0]) * w; p = 2.25 - .55 * w; back = -D['lean'] * 1.
    fold = lambda t: D['fold'] * np.sin(t) ** 4 * (np.exp(-((plump.ang(a, .95 * 1) + .15 * np.cos(t)) / .10) ** 2) + np.exp(-((plump.ang(a, -.95) - .15 * np.cos(t)) / .10) ** 2) + .7 * np.exp(-((plump.ang(a, 2.4)) / .13) ** 2) + .7 * np.exp(-((plump.ang(a, -2.4)) / .13) ** 2))
    def top(t): r = np.sin(t) ** (2 / p); h = np.cos(t) ** (2 / p); q = at(wx * r, wf * r, u0 + (up - u0) * h) + O.F * (back * h)[:, None]; return q - unit(q - O.C) * fold(t)[:, None]
    T = np.linspace(.05, np.pi / 2, 54 if film else 11); rows = [*(top(t) for t in T), at(wx - 1.2, wf - 1.6, u0 - 5), at((wx + rw) / 2, (wf + rd) / 2 + 2 * w, u0 * .45 - 1), at(rw + 2, rd + 2, np.full(m, 1.)), at(rw + 1, rd + 1, np.full(m, -5.)), at(rw - 3, rd - 3, np.full(m, -4.)), at(rw - 5, rd - 5, np.full(m, 12.))]
    P = np.stack(rows)
    if film: k = len(T) - 6; Q = P[k:]; Q = np.stack([catmull(Q[:, j], np.linspace(0, 1, 40)) for j in range(m)], 1); P = np.concatenate([P[:k], Q])
    V, F = closed(P, O); put('crown', V, F, 'cloth')
    Z = D['peak']; L = Z['spread'] * np.sin(np.linspace(-1, 1, 61 if film else 19) * np.pi / 2); k = np.cos(np.clip(L / Z['spread'], -1, 1) * np.pi / 2) ** .75; rs = np.linspace(0, 1, 14 if film else 5)[:, None]; r0x, r0f = rw - 1, rd - 1; g = lambda c, v: np.multiply.outer(c, v)
    x = np.sin(L) * (r0x + rs * Z['long'] * .45 * k); f = np.cos(L) * r0f + rs * Z['long'] * k; u = -1. - rs ** 1.25 * Z['drop'] * (.55 + .45 * k) * np.minimum(k * 2.2, 1) - rs * Z['camber'] * (np.sin(L) / np.sin(Z['spread'])) ** 2 * k; put('peak', *slab(O.C + g(x, O.X) + g(f, O.F) + g(u, O.U), 4.4 * (.35 + .65 * k)), 'cloth', 1)


def fire(s, D, H, put):
    """fireman's helmet: ribbed dome with a comb, brim all round that runs out far over the neck, leather shield in front, reflecting tape"""
    film = s.film; SE = np.arange(8) * TAU / 8; comb = lambda a: np.exp(-(deg(a) / 7) ** 2) + np.exp(-((180 - deg(a)) / 7) ** 2)
    def ridge(a, t): g = np.min(np.abs(plump.ang(a[:, None], SE)), 1) * np.sin(t) * D['dome']['hw']; return (D['rib'] * np.exp(-(g / 3.4) ** 2) * sm(np.sin(t) * 2.2 - .35) + D['comb'] * comb(a) * sm(np.sin(t) * 3) + D['comb'] * .5 * (1 - sm(np.sin(t) * 3.2))) * (1 - .6 * sm((t - 1.2) / .37))
    q = pot(D, film, ridge, 192 if film else 56); O = q.O; a = q.a; put('pot', *shelled(q, 4.), 'pot'); B = D['brim']; at = lambda A: np.interp(deg(a), *np.array(A, float).T); sq = lambda v: np.convolve(np.r_[v[-6:], v, v[:6]], np.ones(13) / 13, 'valid')
    out, down = sq(at(B['out'])), sq(at(B['down'])); base = q.P[-1]; rs = np.linspace(0, 1, 14 if film else 4)[:, None, None]; Q = base - q.n * 3 + q.n * (out[:, None] + 3) * rs - O.U * (down[:, None] * rs ** 1.4 - 2.5 * np.sin(np.pi * rs)); put('brim', *slab(Q, 4.2, loop=True), 'pot'); put('edge', *W.tube(Q[-1] + q.n * .6, 3.1, 8 if film else 5, True, up=O.U), 'edge'); put('edge', *W.ribbon(base + O.U * 5 + q.n * .5, q.n, 9, 2.4, len(a), closed=True), 'edge')
    # tape between the ribs
    for c in np.arange(8) * TAU / 8 + TAU / 16:
        if deg(c) < 40: continue
        g = np.linspace(-1, 1, 13 if film else 4); v = np.linspace(0, 1, 9 if film else 3); L = []
        for y in v: w = .255 - .05 * y; pp, nn = path_on(q, c + g * w, 10 + 30 * y); L.append(pp + nn * 1.6)
        put('tape', *slab(np.array(L)[::-1], 1.4, False), 'tape')
    # the shield stands up in front on the comb
    y = np.linspace(0, 1, 26 if film else 8); half = np.interp(y, [0, .12, .5, .78, .9, 1.], [.62, .84, .92, 1., .80, .16]) * D['shield'][0]; half = np.convolve(np.pad(half, 2, 'edge'), [.1, .2, .4, .2, .1], 'valid') if film else half; u = 8 + y * D['shield'][1]; hw, hd, hh = D['dome']['hw'], D['dome']['hd'], D['dome']['up']; g = np.linspace(-1, 1, 15 if film else 7); f0 = np.array([hd * np.sqrt(max(1 - (v / hh) ** 2, 0)) for v in u]); lean = np.maximum(f0 + D['comb'] + 2.5, np.interp(u, [8, 8 + D['shield'][1]], [hd + D['comb'] + 1, hd * .70 + D['comb']]))
    A = np.stack([O.C + np.outer(half[i] * g, O.X) + np.outer(lean[i] - (half[i] * g) ** 2 * .0075, O.F) + np.outer(np.full(len(g), u[i]), O.U) for i in range(len(y))])[::-1]; put('shield', *slab(A, 3.6), 'shield'); edge = np.vstack([A[:, 0], A[-1, 1:-1], A[::-1, -1], A[0, 1:-1][::-1]]); no = unit(O.F + O.U * .35); put('trim', *W.tube(edge + no * 1.2, 1.7, 7 if film else 4, True, up=no), 'trim')
    S_ = W.Surface(*(lambda V, F: (V, [f for f in F]))(*G.grid(lambda i, j: A[int(j), int(i)], range(A.shape[1]), range(A.shape[0]), False))); i = int(len(y) * .52); mid = A[i, len(g) // 2]; e = np.linspace(0, TAU, 40 if film else 16, endpoint=False); up = unit(np.gradient(A[:, len(g) // 2], axis=0)[i] * -1); up = up if up @ O.U > 0 else -up; n = np.cross(O.X, up); n = n if n @ O.F > 0 else -n
    drop = np.stack([np.sin(e) * np.abs(np.sin(e / 2)) ** 1.3 * .80, np.cos(e) * 1.1], 1); ring = lambda k, h, dy=0.: mid + n * (h + 2.) + np.outer(drop[:, 0] * k, O.X) + np.outer(drop[:, 1] * k + dy, up); r = D['shield'][0] * .66; put('flame', *plate([ring(r, -1.), ring(r, 1.4), ring(r * .86, 2.2)], out=n), 'trim'); put('spark', *plate([ring(r * .52, 1.6, -r * .3), ring(r * .52, 2.9, -r * .3), ring(r * .4, 3.3, -r * .3)], out=n), 'spark')
    if D.get('strap'): tie(s, D, q, .7, 96, H)
    [put('bolt', *bolt(q, .5, x, 4.6, 0., film), 'metal') for x in (96, -96)]


def hard(s, D, H, put):
    """helmet of a building site: smooth shell with a broad ridge from front to back and a narrow one on each side, short peak, small gutter round the edge"""
    film = s.film; hw = D['dome']['hw']; r0, r1, w = D['ridge']; soft = lambda x, m, k: 1 - sm((np.abs(x - m) - k) / (.55 * k + 2))
    def ridge(a, t): x = np.abs(np.sin(a)) * np.sin(t) * hw; return (r0 * soft(x, 0, w) + r1 * soft(x, w * 2.9, w * .42) * sm(np.abs(np.cos(a)) * 4 - .4)) * (1 - sm((t - 1.12) / .36))
    q = pot(D, film, ridge, 192 if film else 64); O = q.O; a = q.a; put('pot', *shelled(q, 3.6), 'pot'); B = D['brim']; at = lambda A: np.interp(deg(a), *np.array(A, float).T); sq = lambda v: np.convolve(np.r_[v[-6:], v, v[:6]], np.ones(13) / 13, 'valid') if film else v
    out, down, gut = sq(at(B['out'])), sq(at(B['down'])), sq(at(B['gutter'])); rs = np.linspace(0, 1, 14 if film else 4)[:, None, None]; Q = q.P[-1] + O.U * 4 - q.n * 4 + q.n * (out[:, None] + 4) * rs - O.U * (down[:, None] * rs ** 1.4 + gut[:, None] * (np.sin(np.pi * rs) - .8 * rs ** 2))
    put('brim', *slab(Q, 3.6, loop=True), 'pot'); put('edge', *W.tube(Q[-1] + q.n * .3, 2.5, 8 if film else 5, True, up=O.U), 'pot'); [put('bolt', *bolt(q, .45, x, 3.6, 0., film), 'pot') for x in (72, -72, 110, -110)]


def riot(s, D, H, put):
    """riot helmet: deep smooth shell, clear visor pushed up over the brow on two hinges, roll of padding at the neck"""
    film = s.film; q = pot(D, film); O = q.O; t = D['thick']; put('pot', *shelled(q, t), 'pot'); put('edge', *W.tube(q.P[-1] - q.n * t * .4, t * .9, 8 if film else 5, True, up=q.n), 'edge'); K = D['dome']; Z = D['visor']; h = np.radians(Z['spread']); a = np.linspace(-h, h, 61 if film else 21); w = np.cos(a / h * np.pi / 2) ** .55
    lo, hi = Z['hinge'] + (Z['low'] - Z['hinge']) * w, Z['hinge'] + 6 + (Z['high'] - Z['hinge'] - 6) * w; L = []
    for v in np.linspace(0, 1, 19 if film else 7): u = hi + (lo - hi) * v; pp, nn = path_on(q, a, np.maximum(u, 0)); L.append(pp + nn * (Z['off'] + Z['stand'] * w * v ** 1.6)[:, None] + O.U * np.minimum(u, 0)[:, None])
    L = np.array(L); put('visor', *slab(L, 2.6), 'visor'); put('rim', *rod(L[-1], 2.6, 8 if film else 4, up=O.U), 'edge'); put('rim', *rod(L[0], 2., 8 if film else 4, up=O.U), 'edge')
    for x in (1, -1): i = int(np.argmin(np.abs(plump.ang(q.a, x * (h + .05))))); c = path_on(q, x * (h + .03), Z['hinge'])[0]; put('hinge', *disc(c, q.n[i], Z['round'], [(1, -3.), (1, Z['off'] + 3), (.86, Z['off'] + 5), (.45, Z['off'] + 5), (.40, Z['off'] + 3.6)], film, O.U), 'edge')
    b = np.linspace(np.pi - 1.15, np.pi + 1.15, 40 if film else 14); P = q.P[-1]; i = [int(np.argmin(np.abs(plump.ang(q.a, v)))) for v in b]; k = np.sin(np.linspace(0, np.pi, len(b))) ** .5; put('neck', *rod(catmull(P[i], len(b)) - O.U * (4. + 3 * k)[:, None] - q.n[i] * 1., 2. + 5.5 * k, 10 if film else 5, up=O.U), 'neck'); tie(s, D, q, .75, 84, H)


def football(s, D, H, put):
    """football helmet: round shell with flaps over the cheeks, stripe over the top, cage of bars before mouth and chin that leaves the eyes free. No sign, no name"""
    film = s.film; q = pot(D, film, cols=176 if film else 72); O = q.O; t = D['thick']; put('pot', *shelled(q, t), 'pot'); put('edge', *W.tube(q.P[-1] - q.n * t * .45, t * .72, 8 if film else 5, True, up=q.n), 'edge')
    for off, w, m in D['stripes']:                           # over the top from front to back
        for x in ((1, -1) if off else (1,)):
            T = np.r_[np.linspace(-1.54, 1.55, 90 if film else 22)]; P = O.at(np.where(T < 0, 0., np.pi), np.abs(T), 0., False); N = unit(O.at(np.where(T < 0, 0., np.pi), np.maximum(np.abs(T), .02), 1., False) - O.at(np.where(T < 0, 0., np.pi), np.maximum(np.abs(T), .02), 0., False)); L = []
            for g in np.linspace(-1, 1, 5 if film else 3): c = P + O.X * (x * off + g * w); d = unit(c - O.C + O.U * 0); S_ = O.local(c); r = (np.hypot(S_[:, 0] / O.D['hw'], S_[:, 1] / O.D['hd']) ** O.D['p'] + np.maximum(S_[:, 2], 0) ** O.D['p'] / O.D['up'] ** O.D['p']) ** (1 / O.D['p']); c = O.C + (c - O.C) / r[:, None]; L.append(c + unit(c - O.C) * 1.)
            put('stripe', *slab(np.array(L), 1.2, False), m)
    e = H.eye; k = D['cage']; r = k['r']; f = lambda deg_, k_: (lambda i: q.side(np.full(len(q.a), k_))[i] + q.n[i] * (t + 1))(int(np.argmin(np.abs(plump.ang(q.a, np.radians(deg_)))))); low = e.hi[2]; y = [low + k['gap'], low + k['gap'] + k['step'], low + k['gap'] + 2 * k['step']]; far = [H.nose + k['far'], H.nose + k['far'] + 3, H.nose + k['far'] - 6]; bars = []
    for i, (yy, d, (dg, kk)) in enumerate(zip(y, far, k['at'])):
        A = f(dg, kk); w = abs(A[0]); way = np.array([A - [6 * np.sign(A[0]), 10, 0], A, [w * .92, (A[1] + d) / 2 + 4, (A[2] + yy * 2) / 3], [w * .60, d - 7, yy], [w * .26, d - .5, yy], [0, d, yy]]); way = np.vstack([way, (way * [-1, 1, 1])[-2::-1]]); C = catmull(way, 90 if film else 21); bars.append(C); put('bar', *rod(C, r, 9 if film else 5, up=O.U), 'bar')
    for x in (1, -1):
        i = [int(np.argmin(np.abs(C[:, 0] - x * k['post']) + 1e3 * (C[:, 1] < e.c[1]))) for C in bars]; put('bar', *W.tube(catmull(np.array([C[j] for C, j in zip(bars, i)]), 14 if film else 4), r * .94, 9 if film else 5, up=O.F), 'bar'); c = f(k['at'][0][0] * x + 0, k['at'][0][1]); put('bolt', *bolt(q, .30, 97 * x, 7., 0., film), 'edge'); put('bolt', *bolt(q, k['at'][0][1], x * (k['at'][0][0] + 9), 4., 0., film), 'metal')
    tie(s, D, q, .82, 76, H)


def flight(s, D, H, put):
    """pilot's helmet: big shell round over the ears, dark visor pushed up under its cover, microphone on an arm"""
    film = s.film; q = pot(D, film); O = q.O; t = D['thick']; put('pot', *shelled(q, t), 'pot'); put('edge', *W.tube(q.P[-1] - q.n * t * .4, t * 1.0, 8 if film else 5, True, up=q.n), 'edge'); Z = D['visor']; h = np.radians(Z['spread']); a = np.linspace(-h, h, 61 if film else 23); w = np.cos(a / h * np.pi / 2) ** D['visor'].get('blunt', .2)
    def shell(lo, hi, off, belly, rows): return np.array([(lambda pp, nn: pp + nn * (off + belly * np.sin(np.pi * v) ** .6 * w ** .5)[:, None])(*path_on(q, a, np.maximum(Z['mid'] + ((hi + (lo - hi) * v) - Z['mid']) * w, 0))) for v in np.linspace(0, 1, rows)])
    L = shell(Z['low'], Z['seam'] - 3, 4., Z['stand'], 17 if film else 6); put('visor', *slab(L, 2.6), 'visor'); put('cover', *slab(shell(Z['seam'], Z['high'], 5., Z['stand'] + 3, 17 if film else 6), 4.), 'cover')
    T = np.linspace(-.36, 1.42, 40 if film else 16); a_ = np.where(T < 0, 0., np.pi); P = O.at(a_, np.abs(T), .6, False); put('track', *slab(np.stack([P - O.X * 8.5, P + O.X * 8.5]), 3.4, False), 'cover')
    for x in (1, -1):
        i = int(np.argmin(np.abs(plump.ang(q.a, x * np.radians(94))))); c = q.side(np.full(len(q.a), .52))[i]; put('ear', *disc(c, q.n[i], D['ear'], [(1.06, -6.), (1.04, 3.), (.96, 8.), (.78, 10.5), (.5, 11.), (.46, 9.6)], film, O.U, 40 if film else 18), 'edge'); put('knob', *disc(c + q.n[i] * 9, q.n[i], D['ear'] * .34, [(1, -1), (1, 3.4), (.7, 4.6)], film, O.U), 'metal')
    i = int(np.argmin(np.abs(plump.ang(q.a, np.radians(84))))); c = q.side(np.full(len(q.a), .8))[i] + q.n[i] * 5; m = np.array([H.eye.c[0] * .42, H.nose + 3, H.eye.hi[2] + (H.chin - H.eye.hi[2]) * .72]); way = catmull(np.array([c, c + [2, 16, 7], [abs(c[0]) * .86, m[1] - 34, m[2] + 5], [m[0] + 26, m[1] - 9, m[2] + 3], m]), 30); put('boom', *W.tube(way, 2.1, 8, up=O.U), 'edge'); put('mic', *W.rbox(m, (8, 5, 5.6), 4.6, 4), 'neck'); tie(s, D, q, .78, 78, H)


# ---------------------------------------------------------------- open pieces: the hair stays free
def headband(D, H, put, name='band', tag='band'):
    B = D['band']; m = 96 if H.film else 60; P, N, U = H.round(B['y'], B['tilt'], B.get('off', 4.), m); a = np.linspace(0, TAU, m, endpoint=False); w = np.interp(deg(a), *np.array(B['wide'], float).T); t = B['thick']; q = np.linspace(-1, 1, 9 if H.film else 4); T = unit(np.roll(P, -1, 0) - np.roll(P, 1, 0)); up = unit(U - (U * N).sum(1)[:, None] * N)
    rows = [P - up * (w * k / 2)[:, None] + N * (t * (1 - .35 * abs(k) ** 6)) for k in q] + [P + up * (w * k / 2)[:, None] - N * .6 for k in (-1, 1)]; A = np.stack([r for r in rows[:len(q)]] + [rows[-2], rows[-1]]); k = len(A); V = A.reshape(-1, 3); F = [(i * m + j, i * m + (j + 1) % m, ((i + 1) % k) * m + (j + 1) % m, ((i + 1) % k) * m + j) for i in range(k) for j in range(m)]; put(name, V, F, tag); return P, N, up, w, a


def lamp(s, D, H, put):
    """headlamp on an elastic band, battery behind"""
    P, N, up, w, a = headband(D, H, put); film = s.film; L = D['lamp']; t = D['band']['thick']; c = P[0] + N[0] * (t + L['size'][1]); n = N[0]; d = unit(n - up[0] * L['nod']); v = unit(up[0] - (up[0] @ d) * d); x = np.cross(v, d); x = x if x[0] > 0 else -x; Q = np.stack([x, d, -v], 1); put('plate', *W.rbox(P[0] + n * (t + 2.), (L['size'][0] * .86, 3., L['size'][2] * 1.02), 2.6, 4, R=np.stack([x, n, -up[0]], 1)), 'case'); put('case', *W.rbox(c, L['size'], 5.5, 5, R=Q), 'case')
    f = c + d * L['size'][1]; put('ring', *disc(f, d, L['r'], [(1.12, -3.), (1.12, 3.4), (1.0, 4.6), (.88, 4.4), (.84, 2.2)], film, v, 40 if film else 18), 'ring'); put('lens', *disc(f, d, L['r'], [(.90, 1.4), (.80, 2.5), (.5, 3.4), (.2, 3.7)], film, v, 40 if film else 18), 'lens'); [put('knob', *W.rbox(c + x * k * L['size'][0] - d * 1., (2.4, 4.4, 4.4), 2., 3, R=Q), 'ring') for k in (1, -1)]
    i = len(a) // 2; b = P[i] + N[i] * (t + 5.); Q = np.stack([np.cross(up[i], N[i]), N[i], -up[i]], 1); put('case', *W.rbox(b, (19, 6., 10.5), 4., 4, R=Q), 'case'); [put('slide', *W.rbox(P[j] + N[j] * (t + .8), (2.6, 1.6, w[j] * .62), 1.4, 3, R=np.stack([np.cross(up[j], N[j]), N[j], -up[j]], 1)), 'ring') for j in (int(len(a) * .22), int(len(a) * .78))]


def visor(s, D, H, put):
    """sun visor: soft band and a long peak, the crown of the head stays free"""
    P, N, up, w, a = headband(D, H, put); film = s.film; Z = D['peak']; m = len(a); h = Z['spread']; L = h * np.sin(np.linspace(-1, 1, 65 if film else 23) * np.pi / 2); at = lambda A: np.stack([np.interp(L % TAU, np.r_[a, TAU], np.r_[A[:, k], A[:1, k]]) for k in range(3)], 1); r, n, u = at(P), unit(at(N)), unit(at(up)); wd = np.interp(np.degrees(np.abs(L)), *np.array(D['band']['wide'], float).T); k = np.cos(L / h * np.pi / 2) ** .7; F_ = np.array([0, 1., 0]); go = unit(n * .55 + F_ * .45 * np.sign(1)); rs = np.linspace(0, 1, 18 if film else 6)[:, None, None]
    root = r - u * (wd * .5 - 2.2)[:, None] + n * (D['band']['thick'] * .4); Q = root + go * (Z['long'] * k)[:, None] * rs - u * (Z['drop'] * k)[:, None] * rs ** 1.2 - u * (Z['camber'] * np.abs(L / h) ** 2 * k ** .6)[:, None] * rs + u * 3. * np.sin(np.pi * rs) * k[:, None]; put('peak', *slab(Q, 4.4 * (.35 + .65 * k)), 'peak')
    if film: [put('st@peak', *W.stitches(Q[int(z * 17)][5:-5] + u[5:-5] * 2.4, u[5:-5], 3.4, 2., .5, .3), 'thread') for z in (.55, .75, .92)]
    i = m // 2; put('buckle', *W.rbox(P[i] + N[i] * (D['band']['thick'] + .8), (9, 1.8, w[i] * .62), 1.5, 3), 'edge')


def goggles(s, D, H, put):
    """safety goggles, pushed up on the forehead: soft frame with a notch for the nose, one bright pane, strap round the head"""
    P, N, up, w, a = headband(D, H, put); film = s.film; Z = D['pane']; m = 72 if film else 34; e = np.linspace(0, TAU, m, endpoint=False); f = lambda t, p: np.sign(t) * np.abs(t) ** p; A = f(np.cos(e), .62) * Z['spread']; v = f(np.sin(e), .62); hv = Z['tall'] * np.where(v < 0, 1 - Z['notch'] * np.exp(-(A / .17) ** 2), 1.) * (1 - .22 * np.abs(A / Z['spread']) ** 3); at = lambda X_, t: np.stack([np.interp(t % TAU, np.r_[a, TAU], np.r_[X_[:, k], X_[:1, k]]) for k in range(3)], -1)
    def ring(k, h): b = A * k; return at(P, b) + unit(at(up, b)) * (v * hv * k + Z['up'])[:, None] + unit(at(N, b)) * (h + Z['tip'] * (v * k * .5 + .5))[:, None]
    hs = [(1., -1.), (1.03, 4.), (1.03, 10.), (.99, 13.), (.91, 14.), (.87, 13.4), (.85, 11.)]; V, F = np.vstack([ring(*q) for q in hs]), [(i * m + j, i * m + (j + 1) % m, (i + 1) * m + (j + 1) % m, (i + 1) * m + j) for i in range(len(hs) - 1) for j in range(m)]; F = F if (W.normals(V, F)[2 * m:3 * m] * (ring(1.03, 10.) - ring(.9, 10.))).sum() > 0 else [g[::-1] for g in F]; put('frame', V, W.Faces(F), 'frame')
    L = [ring(k, h) for k, h in ((.90, 11.6), (.72, 13.8), (.48, 15.2), (.24, 15.8))]; put('pane', *plate(L, out=N[0]), 'pane')


def nurse(s, D, H, put):
    """nurse's cap: stiff white cuff with two points, folded up in front, soft crown behind it, one thin stripe"""
    # A folded front sits above the hair. The hat_cuff of a closed hat
    # would trim the fringe all the way down to the brow (parts.head).
    B = D['band']; film = s.film; m = 97 if film else 37; P, N, U = H.round(B['y'], B['tilt'], B['off'] + 4., 96); a = np.linspace(-1, 1, m) * np.radians(D['cuff'][0]); t96 = np.linspace(0, TAU, 96, endpoint=False); at = lambda A, t: np.stack([np.interp(t % TAU, np.r_[t96, TAU], np.r_[A[:, k], A[:1, k]]) for k in range(3)], -1); p, n = at(P, a), unit(at(N, a)); k = np.abs(a / a[-1]); tall = D['cuff'][1] * (1 + .10 * np.cos(np.pi * k) + .42 * sm((k - .62) / .34)) * (1 - .82 * sm((k - .93) / .07)); L = np.stack([p + U * (tall * v)[:, None] + n * (1.5 + D['cuff'][2] * v ** 1.5 * (1 + .7 * k ** 2))[:, None] for v in np.linspace(0, 1, 15 if film else 6)]); put('fold', *slab(L, 2.4), 'cloth'); i = [int(v * (len(L) - 1)) for v in (.62, .78)] if film else [3, 4]
    J = p + U * (tall * .70)[:, None] + n * (1.5 + D['cuff'][2] * .70 ** 1.5 * (1 + .7 * k ** 2) + 1.6)[:, None]; q = np.abs(k) < .97; put('stripe', *W.ribbon(J[q], n[q] - U * .2, 3.6, 1., int(q.sum())), 'stripe')
    q = np.linspace(0, TAU, 120 if film else 36, endpoint=False); b, nb = at(P, q), unit(at(N, q)); c = P.mean(0); T = np.linspace(.06, np.pi / 2, 24 if film else 8); hi = D['crown']
    # Leave room for the scalp under the low rear panel, including when
    # the light mesh spans it with long, straight chords.
    rear = sm((deg(q) - 80) / 65)
    pleat = lambda t: 1.6 * np.cos(q * 26) * sm((deg(q) - 120) / 30) * np.sin(t) ** 3 if film else 0 * q; R = np.stack([c + (b - nb * 2. - c) * np.sin(t) ** .85 + U * (hi * np.cos(t) ** .8 * (1 + .28 * np.sin(t) * np.cos(q) + .50 * np.sin(t) * rear))[:, None] + nb * pleat(t)[:, None] for t in T]); R = np.concatenate([R, (b - nb * 3. - U * 2)[None]]); put('crown', *closed(R), 'cloth')


# ---------------------------------------------------------------- gas mask
def gas(s, D, H, put):
    """gas mask: rubber face piece shaped from this face, a round window for each eye with the eye behind it, filter on each cheek, speech plate, straps"""
    film = s.film; e = H.eye; Z = D['face']; c = np.array([0, e.c[1] - 62., 0]); nu, nv = (81, 81) if film else (33, 31); h = np.radians(Z['spread']); y0, y1 = e.lo[2] - Z['above'], H.chin + Z['below']; ys = np.linspace(y0, y1, nv); az = np.linspace(-h, h, nu); g = np.zeros((nv, nu)); lean = lambda y: 26. * sm((y - e.hi[2]) / (y1 - e.hi[2]))          # the rays start further forward at the chin
    for j, y in enumerate(ys):
        for i, a in enumerate(az): d = np.array([np.sin(a), np.cos(a), 0]); o = np.array([0, c[1] + lean(y), y]); q = H.S.cast(o + d * 200, -d); g[j, i] = 200 - (q[0] - o - d * 200) @ -d if q is not None and (q[0] - o) @ d > 5 else np.nan
    for i in range(nu): b = np.isfinite(g[:, i]); g[:, i] = np.interp(ys, ys[b], g[b, i]) if b.any() else 60.
    from_ = g + Z['off']; r = from_.copy(); K = lambda A: (A + np.pad(A, 1, 'edge')[:-2, 1:-1] + np.pad(A, 1, 'edge')[2:, 1:-1] + np.pad(A, 1, 'edge')[1:-1, :-2] + np.pad(A, 1, 'edge')[1:-1, 2:]) / 5
    for _ in range(60 if film else 12): r = np.maximum(K(r), from_)          # taut over the hollows, never into the skin
    for _ in range(10 if film else 2): r = K(r)
    r = (r + r[:, ::-1]) / 2; at = lambda A, Y: (lambda R_: np.stack([np.sin(A) * R_, c[1] + lean(Y) + np.cos(A) * R_, Y], -1))(np.array([[np.interp(a, az, [np.interp(y, ys, r[:, i]) for i in range(nu)]) for a, y in zip(q, z)] for q, z in zip(np.atleast_2d(A), np.atleast_2d(Y))]))
    V, F = plump.skin(np.stack([np.stack([np.sin(az) * r[j], c[1] + lean(ys[j]) + np.cos(az) * r[j], np.full(nu, ys[j])], 1) for j in range(nv)]), np.array([0, c[1], e.c[2]]), False); F = [tuple(f) for f in F]; x, y_, rr = e.c[0] * Z['wide'], e.c[2] + Z['drop'], Z['r']; ym, yh = (y0 + y1) / 2, (y1 - y0) / 2
    hole = lambda P: np.max([rr - np.hypot(np.abs(P[:, 0]) - x, (P[:, 2] - y_)), ((np.abs(np.arctan2(P[:, 0], P[:, 1] - c[1] - lean(P[:, 2]))) / h) ** 2.8 + (np.abs(P[:, 2] - ym) / yh) ** 2.8 - 1) * 40], 0); V, F = G.trim(V, F, hole, fair=6); N = W.normals(V, F); F = F if (N * (V - [0, c[1], e.c[2]])).sum() > 0 else [f[::-1] for f in F]; n0 = len(V); be = W.border_edges(F); N = W.normals(V, F); put('mask', np.vstack([V, V - N * 3.]), list(F) + [tuple(i + n0 for i in f[::-1]) for f in F] + [(j, i, i + n0, j + n0) for i, j in be], 'mask'); LP = G.loops(F); LP = sorted(LP, key=len)[::-1]
    for L in LP:
        L = [k for i, k in enumerate(L) if np.linalg.norm(V[k] - V[L[i - 1]]) > .4]
        if len(L) < 8: continue
        P = V[L]; big = np.ptp(P[:, 0]) > 2.6 * rr; put('rim', *W.tube(P + N[L] * (0 if big else 1.4), 2.6 if big else 4.2, 9 if film else 6, True, up=N[L]), 'mask' if big else 'ring')
    S_ = W.Surface(V, F); my = e.hi[2] + (H.chin - e.hi[2]) * .55
    def on(a, y): d = np.array([np.sin(a), np.cos(a), 0]); o = np.array([0, c[1] + lean(y), y]); q = S_.cast(o + d * 200, -d); return q if q is not None else (o + d * 60, d)
    p, n = on(0, my); n = unit(n * [0, 1, 1]); put('speak', *disc(p, n, D['speak'], [(1.12, -5), (1.10, 5), (.98, 8), (.72, 8.6), (.68, 7.), (.3, 7.4)], film, (0, 0, -1), 40 if film else 20), 'ring')
    for x_ in (1, -1):
        p, n = on(x_ * np.radians(D['filter'][2]), my + 6); n = unit(np.array([x_ * .80, .62, .20])); put('filter', *disc(p, n, D['filter'][0], [(.80, -8), (.80, 3), (1.0, 4.5), (1.04, 7), (1.04, D['filter'][1] - 3), (.98, D['filter'][1]), (.80, D['filter'][1] + .6), (.76, D['filter'][1] - 1.4), (.3, D['filter'][1] - 1.)], film, (0, 0, -1), 44 if film else 20), 'filter'); put('ring', *disc(p + n * (D['filter'][1] * .52), n, D['filter'][0], [(1.10, -2.6), (1.10, 2.6), (.9, 3.)], film, (0, 0, -1), 44 if film else 20), 'ring')
    for y, tilt in ((e.lo[2] - 2, .16), (e.hi[2] - 8, -.10)):
        P, N, U = H.round(y, tilt, 3.2, 96, 10); t = np.linspace(0, TAU, 96, endpoint=False); q = np.flatnonzero((deg(t) > Z['spread'] - 26)); put('band', *W.ribbon(P[q], N[q], 9, 2., 60), 'strap')
    a = np.abs(np.arctan2(H.P[:, 0], H.P[:, 1] - c[1] - lean(H.P[:, 2]))) / h; b = np.abs(H.P[:, 2] - ym) / yh; s.hides.append(H.on & (a ** 2.8 + b ** 2.8 < .72) & ((np.hypot(np.abs(H.P[:, 0]) - x, H.P[:, 2] - y_) > rr + 9) | (np.abs(H.P[:, 0]) < 11) & (H.P[:, 2] > e.c[2] + 4)) & (H.P[:, 1] > c[1] + 20))


KINDS = dict(flat=flat, fire=fire, hard=hard, riot=riot, football=football, flight=flight, lamp=lamp, visor=visor, goggles=goggles, nurse=nurse, gas=gas)


def wear(s, D):
    H = Head(s); m = D['mats']; seated(D, H)
    def put(name, V, F, part, sub=0): n, _, h = name.partition('@'); s.add('hat_' + n, H.R(np.asarray(V, float)), F, m[part], '@head', 'hat_' + h if h else None, sub)
    if 'edge' in D: h, b = under(H, D); s.hides.append(h | (H.on & (H.P[:, 2] < D['hidden']))); s.back.append(b)
    elif 'dome' in D: s.hides.append(H.on & (H.P[:, 2] < D['hidden'])); s.back.append(X.below(s.M, D['dome']))
    KINDS[D['gear']](s, D, H, put)
