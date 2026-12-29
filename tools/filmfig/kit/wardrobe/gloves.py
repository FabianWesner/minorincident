"""Gloves (gloves.json): a shell off the skin of the hand itself, so it sits on every body and every finger bends in it as the bare one does.
Lengths of the table: `to` `at` `width` `strap` along the arm in shares of the way from the elbow to the wrist (0 = wrist, minus = up the arm, beyond -1 over the elbow), all others in millimetres.
`gap`     how far the glove lies off the skin (1.3 = examination glove, 3 = work glove), `smooth` = how much of the hand's own form it swallows
`rim`     bead along the opening; `flare` = how far the opening stands off; `wrinkles` = [height, distance, from, to] of the folds at the wrist
mats.palm = patch of tougher leather on the inner side; `seams` = height of the seams along the fingers; `cuff` = knitted band round the wrist; `strap` = shining band over the back of the hand; `knuckles` = padded guard"""
import numpy as np
from pathlib import Path
from .. import garment as G, wear as W
from ..base import HAND
from .sweater import step

FINGERS = dict(index=(278, 283, 282), middle=(277, 279, 272), ring=(280, 274, 275), little=(281, 286, 276), thumb=(285, 284))


class Hand:
    """the left hand of a body, in garment units: wrist, direction to the fingers, side of the palm"""

    def __init__(self, M):
        self.M = M; b = M.b; self.mm = .001 / M.k; a, h = M.J['foreArmL'], M.J['handL']; self.h = h; self.long = np.linalg.norm(h - a); self.ax = (h - a) / self.long; left = b.co[:, 0] > 0
        self.verts = np.array([v for v in b.verts('forearm', *HAND) if left[v]]); mid = lambda k: M.P[[v for v in np.flatnonzero(left) if k in b.vsets[v]]].mean(0)
        self.root = {f: mid(q[0]) for f, q in FINGERS.items()}; self.tip = {f: mid(q[-1]) for f, q in FINGERS.items()}; w = self.root['little'] - self.root['index']; w -= (w @ self.ax) * self.ax; self.wide = np.linalg.norm(w); self.across = w / self.wide
        n = np.cross(self.across, self.ax); self.palm = n if (np.mean([self.tip[f] - self.root[f] for f in ('index', 'middle', 'ring')], 0) @ n) + .5 * (self.root['thumb'] - self.root['index']) @ n > 0 else -n
        self.N = b.normals() * [1, -1, -1]

    def t(self, P): return (np.asarray(P, float) - self.h) @ self.ax          # along the arm, 0 at the wrist, units


def shell(H, D):
    """the hand's own faces, moved off the skin and smoothed, cut across the arm"""
    M = H.M; b = M.b; gap = D['gap'] * H.mm; over = D['to'] < -1; left = b.co[:, 0] > 0; S = W.Shell(b, M.P, M.P, H.N, np.array([v for v in b.verts('forearm', 'upperarm', *HAND) if left[v]]) if over else H.verts, smooth=D['smooth'], gap=gap); use = S.use; a, c = b.edges.T; k = use[a] & use[c]; a, c = a[k], c[k]; deg = np.maximum(np.bincount(np.r_[a, c], minlength=len(use)), 1)[:, None]
    for _ in range(3):                                   # soft, but never into the skin
        m = np.zeros_like(S.V); np.add.at(m, a, S.V[c]); np.add.at(m, c, S.V[a]); S.V[use] = (.6 * S.V + .4 * m / deg)[use]; t = ((S.V - M.P) * H.N).sum(1); S.V += (np.maximum(gap - t, 0) * use)[:, None] * H.N
    end = D['to'] * H.long; t = H.t(S.V)
    if over:                                             # an inner sleeve over the elbow lies as deep in the wide one as the ring of skin there (sweater.hides), or a bent arm pushes it out
        a, e = M.J['armL'], M.J['foreArmL']; u = (e - a) / np.linalg.norm(e - a); up_ = np.where((t < -H.long)[:, None], a + ((S.V - a) @ u)[:, None] * u, H.h + t[:, None] * H.ax); S.V += (use * .45 * step((-.55 - t / H.long) / .25))[:, None] * (up_ - S.V)
    if D.get('flare'): r = S.V - H.h - t[:, None] * H.ax; r /= np.maximum(np.linalg.norm(r, axis=1, keepdims=True), 1e-9); S.V += (use * D['flare'] * H.mm * step(-t / abs(end)))[:, None] * r
    P, F, ids = W.cut(S.V, S.F, [(H.h + end * H.ax, -H.ax)]); big = max(islands(len(P), F), key=len); keep = np.zeros(len(P), bool); keep[big] = True; F = [f for f in F if keep[f[0]]]; old = np.flatnonzero(keep); new = np.cumsum(keep) - 1
    return P[old], [tuple(int(new[i]) for i in f) for f in F], ids[old]


def islands(n, F):
    up = list(range(n))
    def root(i):
        while up[i] != i: up[i] = up[up[i]]; i = up[i]
        return i
    for f in F:
        for i in f[1:]: up[root(i)] = root(f[0])
    out = {}
    for i in range(n): out.setdefault(root(i), []).append(i)
    return list(out.values())


def lines(H):
    """seams of a sewn glove: along both sides of every finger, and three on the back of the hand"""
    out = []; back = -H.palm
    for f in ('index', 'middle', 'ring', 'little'):
        a, t = H.root[f], H.tip[f]; w = np.cross(t - a, H.palm); w /= np.linalg.norm(w); out += [(a - .1 * (t - a), t + .05 * (t - a), k * w) for k in (1, -1)]
    for f in ('index', 'middle', 'ring'): m = (H.root[f] + H.root[dict(index='middle', middle='ring', ring='little')[f]]) / 2; out.append((m - .1 * H.wide * H.ax, m - .75 * H.wide * H.ax, back))
    return out


def relief(H, D, S):
    """folds at the wrist and seams, pressed into the film model of either hand"""
    mm = H.mm; k = H.M.k * np.array([1., -1, -1]); hi, wave, lo, up = D['wrinkles']; up_ = np.cross(H.ax, H.palm); L = []
    for a, c, d in lines(H) if D.get('seams') else ():   # drawn on the shell once, then found again by distance
        Q = [S.cast(p + d * .5 * H.wide, -d) for p in np.linspace(a, c, 26)]; Q = np.array([q[0] for q in Q if q and np.linalg.norm(q[0] - a) < 1.6 * np.linalg.norm(c - a) + .3 * H.wide]); L += [Q] if len(Q) > 4 else []

    def f(P, N):
        U = np.asarray(P, float) / k; m = np.where(U[:, :1] < 0, -1., 1.) * [1, 0, 0] + [0, 1, 1]; U = U * m; t = H.t(U) / H.long; r = U - H.h - np.outer(H.t(U), H.ax); a = np.arctan2(r @ up_, r @ H.palm); x = t / wave + .35 * np.sin(a + 1) + .22 * np.sin(2 * a + 2.1 + 9 * t); amp = .55 + .45 * np.sin(3 * a + 40 * t)
        d = hi * amp * (1 - np.abs(np.sin(np.pi * x)) ** .7 * 1.6) * step((t - lo) / .04) * step((up - t) / .06)
        for Q in L:
            j = np.flatnonzero(((U > Q.min(0) - 5 * mm) & (U < Q.max(0) + 5 * mm)).all(1))
            if not len(j): continue
            A, B = Q[:-1], Q[1:]; e = B - A; q = np.clip(((U[j][:, None] - A) * e).sum(2) / np.maximum((e * e).sum(1), 1e-9), 0, 1); s = np.linalg.norm(U[j][:, None] - A - q[..., None] * e, axis=2).min(1) / mm; d[j] += D['seams'] * (np.exp(-(s / 1.1) ** 2) - .7 * np.exp(-((s - 2.3) / 1.) ** 2))
        return P + N * (d * .001)[:, None]
    return f


def palm(H, V, F, off, th):
    """the inner side of hand and fingers with a clean edge, lying on the shell: a patch of tougher leather"""
    n = W.normals(V, F) @ H.palm; E = np.array(sorted({tuple(sorted((f[k], f[(k + 1) % len(f)]))) for f in F for k in range(len(f))})); deg = np.maximum(np.bincount(E.ravel(), minlength=len(V)), 1)
    for _ in range(2): m = np.zeros(len(V)); np.add.at(m, E[:, 0], n[E[:, 1]]); np.add.at(m, E[:, 1], n[E[:, 0]]); n = .4 * n + .6 * m / deg
    P, G_ = G.trim(V + W.normals(V, F) * off, F, lambda P: np.maximum(.12 - n, (.05 * H.long - H.t(V)) / (.2 * H.long)), fair=5); big = {i for q in islands(len(P), G_) if len(q) > 30 for i in q}; return W.thicken(P, [f for f in G_ if f[0] in big], -.4 * th, th)


def hold(piece, H, V, F, ids):
    """weights of the skin right below: the nearest place on the glove's own shell, so a finger never takes the weights of its neighbour"""
    S = W.Surface(V, F); side = -1 if piece.name.endswith('R') else 1

    def f(P, near):
        out = np.zeros((len(P), len(near.names)))
        for i, p in enumerate(np.asarray(P, float) * [side, 1, 1]): q, _, j, _ = S.t.find_nearest(tuple(p)); g = list(F[j]); w = 1 / (np.linalg.norm(V[g] - np.array(q), axis=1) + .02) ** 2; out[i] = (w / w.sum()) @ near.M[ids[g]]
        turn = lambda n: n if side > 0 else n[:-1] + 'R' if n[-1] == 'L' and n[:-1] + 'R' in near.names else n[:-1] + 'L' if n[-1] == 'R' and n[:-1] + 'L' in near.names else n
        return {turn(n): out[:, i] for i, n in enumerate(near.names)}
    piece.hold = f


def make(s, D):
    M, film = s.M, s.film; H = Hand(M); mm = H.mm; m = D['mats']; V, F, ids = shell(H, D); S = W.Surface(V, F); n = len(s.pieces); th = .8 * D['gap'] * mm
    P, Q = W.thicken(V, F, -th, th, D['rim'] * mm); s.pair('glove', P, Q, m['mat'], rule='glove', sub=2 if film else 0); at = lambda t: H.h + t * H.long * H.ax
    ring = lambda t: W.girdle(S, at(t), H.ax, H.palm, seg=56)
    if m.get('palm') and film: s.pair('glove_palm', *palm(H, V, F, .7 * mm, .9 * mm), m['palm'], host='glove', rule='glove', sub=2)
    if D.get('cuff'):
        C = D['cuff']; w, t = C['width'] * H.long, C['thick'] * mm; P, N = ring(C['at']); prof = [(-w / 2 * .98, -.5 * t), (-w / 2, .5 * t), (-w * .43, t), (-w * .2, .86 * t), (0, .92 * t), (w * .2, .86 * t), (w * .43, t), (w / 2, .5 * t), (w / 2 * .98, -.5 * t)]; s.pair('glove_cuff', *W.ribbon(P, N, w, t, 72, closed=True, prof=prof), m['cuff'], rule='glove', sub=1 if film else 0)
    if D.get('knuckles'):                                # a pad over the four knuckles
        c = np.mean([H.root[f] for f in ('index', 'middle', 'ring', 'little')], 0) - .20 * H.wide * H.ax; q = S.cast(c - H.palm * H.wide, H.palm)
        if q: s.pair('glove_guard', *W.patch(S, q[0], (.56 * H.wide, .19 * H.wide), .16 * H.wide, D['knuckles'] * mm, n=(14, 6), up=-H.ax, dome=1.2 * mm), m['guard'], rule='glove', sub=1 if film else 0)
    if D.get('strap'):                                   # across the back of the hand, below the knuckles
        w = D['strap'] * H.long; c = (H.root['middle'] + H.root['ring']) / 2 - .62 * H.wide * H.ax; q = S.cast(c - H.palm * H.wide, H.palm)
        if q: s.pair('glove_strap', *W.patch(S, q[0], (.52 * H.wide, w / 2), .2 * w, 1.6 * mm, n=(14, 4), up=-H.ax), m['strap'], rule='glove', sub=1 if film else 0)
    for q in s.pieces[n:]: hold(q, H, V, F, ids)
    for q in s.pieces[n:n + 2]:
        if film: q.press = relief(H, D, S)
    both = np.where(M.P[:, :1] < 0, -1., 1.) * [1, 0, 0] + [0, 1, 1]; t = H.t(M.P * both); hand = np.zeros(len(M.P), bool); hand[M.b.verts('forearm', *HAND)] = True
    s.hides.append(hand & (t > .09 * H.long)); s.back.append(hand * step((t - D['to'] * H.long) / (5 * mm)) * 1.6 * mm)          # a ring of skin stays at the wrist, where the game takes the hand off


from . import extras        # noqa: E402
gloves = extras.family('gloves.json', make)
