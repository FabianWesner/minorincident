"""Hoodie, cardigan, pullover: trunk with folds, sleeves, ribbed waistband and cuffs, hood, cords, pouch, and the shirt in the neck opening.
Shapes come from kit/plump.py; this file puts them on a body and moves them with it. Numbers: sweater.json."""
import json
import numpy as np
from pathlib import Path
from .. import garment as G, tables, wear as W, plump
from ..body import LAND
from ..part import Moving
from ..shape import catmull, smooth_lerp

TAU = 2 * np.pi; FILE = Path(__file__).with_suffix('.json')
step = lambda t: (lambda t: t * t * (3 - 2 * t))(np.clip(t, 0, 1))


def table(name, **over): return {**tables.load(FILE)[name], **over}


# ---------------------------------------------------------------- numbers <-> body
def height(D, s):
    """share of the way from the collar down to the hem -> height on the base man. A longer hem stretches only what lies below the chest"""
    s = np.asarray(s, float); a, h = LAND['collar'], LAND['hip']; u = a + (h - a) * s; c = LAND['chest']; e = D.get('hem', 'hip'); e = LAND[e] if isinstance(e, str) else e; return np.where(u < c, c + (u - c) * (c - e) / (c - h), u)


def share(D, u): q = np.linspace(-1, 2, 3001); return np.interp(u, height(D, q)[::-1], q[::-1])


def lean(M):
    """how much higher the collar lies behind than in front: a neck that grows forward out of the back is much deeper than wide at its foot, and there a level ring would stand far off"""
    if not hasattr(M, 'rise'): u = np.linspace(LAND['collar'], 1.53, 60); w, f, b = M.ring(u); i = np.flatnonzero(f[0] - b < 1.68 * w[0]); M.rise = float(u[i[0] if len(i) else -1] - u[0])
    return M.rise


def on_trunk(M, D, Q):
    """(share, angle, distance) -> garment units"""
    Q = np.array(Q, float); u = height(D, Q[..., 0]); Q[..., 0] = u + lean(M) * step((np.abs(Q[..., 1]) - .9) / 1.5) * step((u - 1.16) / (LAND['collar'] - 1.16)); return M.cloth(Q)


def rounded(M, D): return D.get('sleeve') and M.b.table.get('hunch') and 'open' not in D and not D.get('vee')          # a closed shirt on a body with a hunch


def trunk_rows(M, D):
    """(share, side, front, middle, back, exponent) -> rows of plump.Trunk"""
    R = np.array(D['trunk'], float); u = height(D, R[:, 0]); w, f, b = own = M.ring(u); e = D.get('ease', 1.) * M.wide; t = M.thick; f, b = f + t + R[:, 2] * e, b - t - R[:, 4] * e
    w = w + t + R[:, 1] * e; y = M.z(u)
    if rounded(M, D): w = np.where(R[:, 0] < .01, np.minimum(w, .64 * own[0] + t), w)          # its ring of the neck is that of the hunch, twice as wide as the neck that grows out of it: a round neckline lies close to the neck, or one looks in beside it
    if take := D.get('waist_in', M.b.table.get('waist_in')): k = take * np.exp(-((u - LAND['waist'] + .02) / .10) ** 2); near = t + .04 * M.wide; w = np.maximum(w * (1 - k), np.minimum(w, own[0] + near)); b = np.minimum(b * (1 - .6 * k), np.maximum(b, own[2] - near))          # taken in softly at the sides and in the small of the back, never tighter than the body
    if 'hem_clear' in D:                                 # the waistband passes over the widest place it covers (seat, belly)
        lo = _band(M, y[-1]); k = step((R[:, 0] - .7) / .25); c = np.array(D['hem_clear']) * M.wide; w, f, b = w + k * max(lo[0] + c[0] - w[-1], 0), f + k * max(lo[1] + c[1] - f[-1], 0), b - k * max(b[-1] - (lo[2] - c[2]), 0)
    m = b + (f - b) * R[:, 3]
    if 'hem_clear' in D:                                 # and over the round of the seat, which is widest beside the middle
        P = M.P[(M.b.parts['arm'] < .3) & (M.P[:, 2] > y[-1] - 10) & (M.P[:, 2] < y[-1] + 16)]; P = P[P[:, 1] < m[-1]]; n = 2 / R[-1, 5] if R[-1, 5] < 1 else R[-1, 5]
        q = np.max((np.abs(P[:, 0]) / w[-1]) ** n + (np.abs(P[:, 1] - m[-1]) / (m[-1] - b[-1])) ** n) ** (1 / n); b = b - k * (m - b) * max(q / D['hem_fit'] - 1, 0) * 1.8; w = w * (1 + k * max(q / D['hem_fit'] - 1, 0) * .5)
    return np.stack([y, w, f, m, b, R[:, 5]], 1)


def _band(M, y): w, f, b = M.ring(M.u(np.linspace(y - 6, y + 24, 12))); return w.max(), f.max(), b.min()


def shoulder(M):
    """top of the body from the neck out to the arm as cloth spans it, one line without hollows: x -> height"""
    if not hasattr(M, 'line'):
        skin = W.Surface(M.P, M.b.faces); q = np.linspace(-1.5, 1.5, 120); C, _, _ = M.arm(q); P = []; n = float(M.ring(LAND['neck'])[0])
        for c in C[(C[:, 0] > 1.1 * n)]:
            h = skin.cast(c, (0, 0, -1)); h is None or h[0][2] < M.z(LAND['neck']) or P.append(h[0][[0, 2]])
        L = []
        for p in P:
            while len(L) > 1 and (L[-1][0] - L[-2][0]) * (p[1] - L[-2][1]) - (L[-1][1] - L[-2][1]) * (p[0] - L[-2][0]) < 0: L.pop()
            L.append(p)
        M.line = np.array(L)
    return M.line


def armhole(M, D={}): """how far out the trunk goes: over the joint of the arm, a vest by `reach` further"""; return float(M.J['armL'][0]) + (.10 + D.get('reach', 0.)) * M.wide


def broad(M, D, rows):
    """a trunk from its rows, with shoulders: it reaches out to the armhole along the line of the shoulders, which may lie higher than the neck, turns round there and falls down below the sleeve"""
    L = shoulder(M); g = M.wide; y0 = rows[0, 0]; xo = armhole(M, D); over = M.thick + D.get('over', .05) * g * D.get('ease', 1.); xn = rows[0, 1]; fall, far = .35 * g, 1.1 * g; s = np.sin(np.linspace(0, 1, 32) * np.pi / 2); x = xn + (xo - xn) * s; y = y0 + fall * np.arcsin(s) * 2 / np.pi; low = M.J['armL'][2] + .55 * g; line = np.interp(x, L[:, 0], L[:, 1]) - over + .20 * g * (1 - np.sqrt(np.maximum(1 - np.clip((x - xo + .42 * g) / (.42 * g), 0, 1) ** 2, 0)))
    T = np.r_[np.linspace(y0, y0 + fall, 16), np.linspace(y0 + fall, low + .25 * g, 12)[1:]]; R = smooth_lerp(T, rows[:, 0], rows[:, 1:]); w = np.where(T < y0 + fall, np.interp(T, y, x), xo * (1 - .03 * step((T - y0 - fall) / (.2 * g)))); k = step((T - low + .75 * g) / (.9 * g)); R[:, 0] = np.where(T <= y0 + fall, w, np.maximum(R[:, 0], w * (1 - k) + R[:, 0] * k)); rows = np.vstack([np.c_[T, R], rows[rows[:, 0] > T[-1] + 2]])
    T = plump.Trunk(rows, D['trunk_folds'], D.get('lean', 0), D.get('dip', 0)); T.rise = ((x, y, (y - line) * step(s / .5)), far, (.8 * max(y0 - L[:, 1].min() + over, 0) + M.b.table.get('hunch', 0.) * g * (1 - step((x / xo - .45) / .55)), rows[0, 3] + .35 * g, .9 * g)); return T


def finer(V, F, field, size, rounds=2):
    """splits the triangles along the line field = 0 where their edges are longer than `size`, without cracks: a narrow V needs columns a game mesh does not have"""
    V = [np.asarray(v, float) for v in V]; F = [t for f in F for t in ([tuple(f)] if len(f) == 3 else [(f[0], f[1], f[2]), (f[0], f[2], f[3])])]
    for _ in range(rounds):
        P = np.array(V); d = np.abs(field(P)); cut = {}
        for e in {tuple(sorted((f[k], f[k - 1]))) for f in F for k in range(3)}:
            l = np.linalg.norm(P[e[0]] - P[e[1]])
            if l > size and min(d[e[0]], d[e[1]]) < l * .6 and P[e[0], 1] + P[e[1], 1] > 2 * np.median(P[:, 1]): cut[e] = len(V); V.append((P[e[0]] + P[e[1]]) / 2)
        G = []
        for f in F:
            m = [cut.get(tuple(sorted((f[k], f[(k + 1) % 3])))) for k in range(3)]; n = sum(q is not None for q in m)
            if n == 0: G.append(f); continue
            if n == 3: a, b, c = f; G += [(a, m[0], m[2]), (m[0], b, m[1]), (m[2], m[1], c), tuple(m)]; continue
            k = next(k for k in range(3) if m[k] is not None and (n == 1 or m[k - 2] is not None)); a, b, c = f[k], f[(k + 1) % 3], f[(k + 2) % 3]; x, y = m[k], m[(k + 1) % 3]
            G += [(a, x, c), (x, b, c)] if n == 1 else [(x, b, y), (a, x, y), (a, y, c)]
        F = G
    return np.array(V), F


def vee(D, M, T):
    """a shirt open at the neck: field over points, > 0 in the opening. rows of `vee`: (share of the way down, half width in chest widths)"""
    y = [float(M.z(height(D, q))) for q, _ in D['vee']]; x = [w * M.wide for _, w in D['vee']]; mid = T.H.row(np.array([T.y0 + 4.]))[0][2]; return lambda P, more=0.: np.where(P[:, 1] > mid, np.interp(P[:, 2], y, x, right=-1.) + more - np.abs(P[:, 0]), -1.)


def sleeve_rows(M, D):
    """(place on the arm, up, forward, half height, half depth, tilt) -> rows of plump.Limb. Above, a sleeve counts from the line of the shoulder, below from the arm;
    its root stands upright in the armhole and tips over to the direction of the arm"""
    out = []; q = np.linspace(-1.5, .6, 500); x = M.arm(q)[0][:, 0]; first = D['sleeve'][0][0]; g = M.wide; L = shoulder(M); xo = armhole(M); e = D.get('ease', 1.)
    for a, up, fw, h, d, tilt in D['sleeve']:
        if a == first: a = min(a, float(np.interp(xo - .42 * g, x, q)))          # the sleeve begins inside the trunk, however far out the shoulder sits
        C, T, r = M.arm(a); T = np.array([T[0], 0, T[2]]); T /= np.linalg.norm(T); k = 1 - step((a + .1) / .62); T = T * (1 - k) + np.array([1, 0, .10]) * k; T /= np.linalg.norm(T); c, s = np.cos(tilt * (1 - k)), np.sin(tilt * (1 - k)); n = np.array([T[2], 0, -T[0]]); X = T * c + n * s; n = np.array([X[2], 0, -X[0]]); k = step((a - .40) / .25); r0 = r[0]
        if k < 1: f = np.linspace(0, 3 * r[0], 400); r0 = f[np.argmax(C[2] + n[2] * f < np.interp(C[0] + n[0] * f, L[:, 0], L[:, 1]))] or r0
        r0 = r0 * (1 - k) + r[0] * k; i = step((C[0] - xo + .14 * g) / (.22 * g)); over = (h + up) * i; u, l = r0 + M.thick + over * g * e, r[0] + M.thick + (h - up) * g * e; out.append((C + np.array([0, fw * g, 0]) + n * (u - l) / 2, X, (u + l) / 2, r[1] + M.thick + d * g * e))
    return out


def set_in(S, L, lift=0.):
    """the armhole: one clean line on which the sleeve leaves the trunk S, found where the two meet and smoothed. -> sleeve as a function (a, t) with that line at a constant t, inside it below the trunk, outside above it. `lift`: mm more above and below it, for stiff cloth: where both lie close, few triangles cut each other in a ragged line"""
    na, nt = 64, 150; A = np.arange(na) * TAU / na; t = np.linspace(0, .75, nt); a, b = np.meshgrid(A, t, indexing='ij'); P = L.at(a, b).reshape(-1, 3); d = np.array([(p - q) @ n for p in P for q, n in [S.near(p)]]).reshape(na, nt); inn = d < 0; i = np.where(inn.any(1), nt - 1 - np.argmax(inn[:, ::-1], 1), 0); j = np.minimum(i + 1, nt - 1); r = np.arange(na); k = d[r, i] / np.minimum(d[r, i] - d[r, j], -1e-6); c = t[i] + np.clip(k, 0, 1) * (t[1] - t[0])
    for _ in range(14): c = .5 * c + .25 * (np.roll(c, 1) + np.roll(c, -1))
    c = np.clip(c, .04, .7); m = float(c.mean()); L.cut = m
    def at(a, t, off=0.):
        a, t = np.broadcast_arrays(np.asarray(a, float), np.asarray(t, float)); q = np.interp(a % TAU, np.r_[A, TAU], np.r_[c, c[:1]]); u = np.where(t < m, t * q / m, 1 - (1 - t) * (1 - q) / (1 - m)); P = L.at(a, u, off); x = (u - q) * L.len; near = x < 40; H = [S.near(p) for p in P[near]]; p, n = (np.array([h[k] for h in H]).reshape(-1, 3) for k in (0, 1)); x = x[near]; h = ((P[near] - p) * n).sum(1); want = np.where(x > -1e-3, np.maximum(h, off + .9 + lift + 1.6 * step(x / 9)), np.minimum(h, -2.2 - lift - np.minimum(-.5 * x, 9.) + off)); fade = 1 - step((x - 22) / 18); P = P.copy(); P[near] += n * ((want - h) * fade)[:, None]; return P
    return at


def stow(M, kind, rows, D={}):
    """the way back: numbers measured on one body -> numbers for all. For porting old tables"""
    if kind == 'trunk':
        R = np.array(rows, float); u = M.u(R[:, 0]); w, f, b = M.ring(u); g = M.wide; t = M.thick; return np.stack([share(D, u), (R[:, 1] - w - t) / g, (R[:, 2] - f - t) / g, (R[:, 3] - R[:, 4]) / (R[:, 2] - R[:, 4]), (b - t - R[:, 4]) / g, R[:, 5]], 1)
    if kind == 'points': Q = M.skin(np.array(rows, float)); Q[..., 0] = share(D, Q[..., 0]); return Q
    out = []; q = np.linspace(-1, 2.4, 3401); C, T, _ = M.arm(q)
    for c, x, h, d in rows:
        c = np.array(c, float); i = np.argmin(np.abs(((c - C) * T).sum(1)) + .02 * np.linalg.norm(c - C, axis=1)); a, t, r = M.arm(q[i]); t = np.array([t[0], 0, t[2]]); t /= np.linalg.norm(t); n = np.array([t[2], 0, -t[0]]); x = np.array(x, float); x /= np.linalg.norm(x); g = M.wide
        out.append((q[i], (c - a) @ n / g, (c - a)[1] / g, (h - r[0] - M.thick) / g, (d - r[1] - M.thick) / g, np.arctan2(x @ n, x @ t)))
    return np.array(out)


def follow(at, a, t, off=.4): a, t = np.broadcast_arrays(np.asarray(a, float), np.asarray(t, float)); P = at(a, t, off); N = at(a, t, off + 2) - P; return P, N / np.linalg.norm(N, axis=-1, keepdims=True)


# ---------------------------------------------------------------- pieces
HEM = [(-9, -.8), (-8.8, .7), (-4, 1.), (-.3, 1.3), (.8, .3), (.5, -1.3), (-6, -2.)]      # plain hem, turned in


def gap(D):
    """opening of a cardigan or jacket: half angle at a share of the way down, wider in the V of the neck"""
    return lambda t: D['open'] + D.get('vee', 0.) * np.clip(1 - np.asarray(t, float) / D.get('vee_to', .42), 0, 1) ** 1.3


def opening(s, T, D, more=.20):
    """skin one can see between the two edges of an open garment, with a margin for the movement"""
    P = s.M.P; t = np.clip(T.t(P[:, 2]), 0, 1); return (np.abs(np.arctan2(P[:, 0], P[:, 1] - T.H.row(np.clip(P[:, 2], T.y0, T.y1))[..., 2])) < gap(D)(t) + more) & (P[:, 1] > 0)


def field_mean(f, P): return float(np.abs(f(P)).mean())


def vest_roll(s, p, n, r):
    # Spend the game triangles along the seam. Preserve the area of the film
    # octagon with four sides (area ratio sqrt(2)), or the collar opens in a fall.
    return W.tube(p + n * .4, r if s.film else r * 2 ** .25, 8 if s.film else 4, True, flat=1.25, up=n)


def bind(s, V, F, L, r, mat, fair=3, line=None, hug=False):
    """an edge of cloth turned over: a soft roll along the border loop L, faired, so that it is one clean line in the game model too. hug: its facing follows the curve of the cloth; straight inwards it ended 2 cm below the vest of a broad giant and moved apart from it. line = (points, normals) of an edge that `clean` has drawn"""
    if line: p, n = line; L = p; fair = 0
    else: p = V[L]; n = W.normals(V, F)[L]
    for _ in range(fair if s.film else 0): p, n = (.5 * q + .25 * (np.roll(q, 1, 0) + np.roll(q, -1, 0)) for q in (p, n))
    n /= np.linalg.norm(n, axis=1, keepdims=True); k = np.linspace(0, len(L), max(30, len(L) // 3) if s.film else len(L), endpoint=False).astype(int)
    roll = vest_roll(s, p[k], n[k], r) if line else W.tube(p[k] + n[k] * .4, r, 8 if s.film else 5, True, flat=1.25, up=n[k])
    s.add('binding', *roll, mat)
    q, m = p[k], n[k]; t = np.roll(q, -1, 0) - np.roll(q, 1, 0); b = np.cross(t, m); b /= np.linalg.norm(b, axis=1, keepdims=True); S_ = W.Surface(V, F); w = .09 * s.M.wide; b *= 1 if np.mean([np.linalg.norm(S_.near(x + w * y)[0] - x) for x, y in zip(q[::3], b[::3])]) > np.mean([np.linalg.norm(S_.near(x - w * y)[0] - x) for x, y in zip(q[::3], b[::3])]) else -1
    rows = [q - .8 * r * b - m, q + .5 * w * b - 2.2 * m, q + w * b - 2.4 * m]
    if hug: rows[1:] = [np.array([h[0] - h[1] * d for h in map(S_.near, q + k * w * b)]) for k, d in ((.5, 2.2), (1., 2.4))]
    s.add('facing', *facing(rows, m, True), mat)


def clean(V, F, holes, fine, whole, n=52):
    """the border loops `holes` of a coarse cloth have a corner in every cell they were cut through. fine = the same cut of a fine grid: its faired line, with more points where it bends, is the line
    of the edge; the points of the cloth slide onto it, and between them it gets a new one; the two rows beside the edge make room on the surface `whole`. Back come the cloth and one line (points, normals) per loop"""
    V = np.asarray(V, float); F = [tuple(f) for f in F]; A, B = fine; Q = [q for q in G.loops(B) if len(q) > 7]; lines = []; on = lambda a: np.r_[a, a[:1]]
    for L in holes:
        q = min(Q, key=lambda q: np.linalg.norm(A[q].mean(0) - V[L].mean(0))); p, m = A[q], W.normals(A, B)[q]
        for _ in range(max(2, len(q) // 9)): p, m = (.5 * x + .25 * (np.roll(x, 1, 0) + np.roll(x, -1, 0)) for x in (p, m))
        p = np.array([whole.near(x)[0] for x in p]); t = np.roll(p, -1, 0) - p; l = np.linalg.norm(t, axis=1); t = t / l[:, None]; turn = np.linalg.norm(np.roll(t, -1, 0) - t, axis=1); turn = turn + np.roll(turn, 1); way = np.r_[0, np.cumsum(l / l.sum() + .8 * turn / turn.sum())]
        at = lambda x, k: np.stack([np.interp(np.linspace(0, way[-1], k, endpoint=False), way, on(x[:, c])) for c in range(3)], 1); D = at(p, 800); near = lambda v: int(np.argmin(((D - v) ** 2).sum(1))); K = [near(V[v]) for v in L]; V[L] = D[K]; lines.append((at(p, n), at(m, n))); sides = {(a, b): i for i, f in enumerate(F) for a, b in zip(f, f[1:] + f[:1])}
        E = np.array(sorted({(min(a, b), max(a, b)) for f in F for a, b in zip(f, f[1:] + f[:1])})); rim = np.zeros(len(V), bool); rim[[v for o in G.loops(F) for v in o]] = True; row = np.zeros(len(V), bool); row[L] = True
        for _ in range(2): row[E[row[E].any(1)]] = True
        row &= ~rim; c = np.bincount(E.ravel(), minlength=len(V))[:, None]
        for _ in range(4): U = np.zeros_like(V); np.add.at(U, E[:, 0], V[E[:, 1]]); np.add.at(U, E[:, 1], V[E[:, 0]]); V[row] = (.5 * V + .5 * U / np.maximum(c, 1))[row]
        V[row] = [whole.near(v)[0] for v in V[row]]
        for a, b, x, y in zip(L, np.roll(L, -1), K, K[1:] + K[:1]):
            gap = (y - x + 400) % 800 - 400; i = sides.get((a, b)); i, a, b, x, gap = (i, a, b, x, gap) if i is not None else (sides[b, a], b, a, y, -gap)
            if abs(gap) < 12: continue
            f = F[i]; k = f.index(a); f = f[k:] + f[:k]; m = len(V); V = np.vstack([V, D[(x + round(gap / 2)) % 800]]); F[i] = (a, m, f[-1]); F.append((m, *f[1:])); sides.update({(m, b): len(F) - 1, **{(u, v): len(F) - 1 for u, v in zip(f[1:], f[2:])}})
    return V, W.Faces(F), lines


def facing(R, up, closed=False):
    """strip of cloth below the edge of an opening, from rows of points: behind the edge one never looks at skin. up = outward per point"""
    n = len(R[0]); V = np.vstack(R); F = [(i * n + j, i * n + (j + 1) % n, (i + 1) * n + (j + 1) % n, (i + 1) * n + j) for i in range(len(R) - 1) for j in range(n if closed else n - 1)]
    return V, W.Faces(F if (W.normals(V, F) * np.tile(up, (len(R), 1))).sum() > 0 else [f[::-1] for f in F])


def over_neck(M, T, far=.3, off=3.):
    """a body whose neck grows out of a hunch bulges through the cloth just below a round neckline: there the cloth is lifted onto the skin, softly, by one field over angle and way down"""
    body = W.Surface(M.P, M.b.faces); at = T.at; na, nt = 96, 25; A = np.linspace(-np.pi, np.pi, na, endpoint=False); Q = np.linspace(0, far, nt); L = np.zeros((nt, na, 3))
    for i, q in enumerate(Q):
        for j, p in enumerate(at(A, np.full(na, q))):
            h, n = body.near(p)[:2]; d = float((p - h) @ n)
            if -.5 * M.wide < d < off: L[i, j] = np.asarray(n) * (off - d)
    for _ in range(4):                                   # soft, but never lower than what the skin asks for
        G = (np.roll(L, 1, 1) + 2 * L + np.roll(L, -1, 1)) / 4; G[1:-1] = (G[:-2] + 2 * G[1:-1] + G[2:]) / 4; l, g = (np.linalg.norm(X, axis=2, keepdims=True) for X in (L, G)); L = np.where(g > l, G, L)
    L *= (1 - step((Q - .6 * far) / (.4 * far)))[:, None, None]

    def lifted(a, t, *more):
        a, t = np.broadcast_arrays(np.asarray(a, float), np.asarray(t, float)); x = (a + np.pi) / TAU * na; i = np.floor(x).astype(int); u = (x - i)[..., None]; y = np.clip(t / far, 0, 1) * (nt - 1); k = np.minimum(y.astype(int), nt - 2); v = (y - k)[..., None]
        return at(a, t, *more) + (L[k, i % na] * (1 - u) + L[k, (i + 1) % na] * u) * (1 - v) + (L[k + 1, i % na] * (1 - u) + L[k + 1, (i + 1) % na] * u) * v
    T.at = lifted


def over_blade(M, T, on, low, off=6., most=.22, far=.12):
    """a vest hangs from the shoulders, and on a round back the shoulder blades stand out of it: the sleeve then lies on the edge of the armhole and swallows its roll. There the cloth is lifted onto
    the skin, softly, by one field over angle and way down. on(P) = 1 where there is cloth, 0 in the armhole. Nearer than `far` metres to the neckline nothing moves"""
    body = W.Surface(M.P, M.b.faces); at = T.at; na, nt = 96, 30; A = np.linspace(-np.pi, np.pi, na, endpoint=False); end = float(np.clip(T.t(np.array([low]))[0], .1, 1)) * 1.25; Q = np.linspace(0, end, nt); L = np.zeros((nt, na, 3))
    for i, q in enumerate(Q):
        P = at(A, np.full(na, q)); w = on(P)
        for j in np.flatnonzero(w > 0):
            h, n = body.near(P[j])[:2]; d = float((P[j] - h) @ n)
            if -most * M.wide < d < off and np.abs(P[j, 0]) > .3 * M.wide: L[i, j] = np.asarray(n) * (off - d) * w[j]
    for _ in range(6): L = (np.roll(L, 1, 1) + 2 * L + np.roll(L, -1, 1)) / 4; L[1:-1] = (L[:-2] + 2 * L[1:-1] + L[2:]) / 4
    L *= (1 - step((Q - .8 * end) / (.2 * end)))[:, None, None]; ring = at(A, np.zeros(na)); L *= np.array([step((np.linalg.norm(at(A, np.full(na, q))[:, None] - ring[None], axis=2).min(1) * M.k - far) / .04) for q in Q])[:, :, None]

    def lifted(a, t, *more):
        a, t = np.broadcast_arrays(np.asarray(a, float), np.asarray(t, float)); x = (a + np.pi) / TAU * na; i = np.floor(x).astype(int); u = (x - i)[..., None]; y = np.clip(t / end, 0, 1) * (nt - 1); k = np.minimum(y.astype(int), nt - 2); v = (y - k)[..., None]
        return at(a, t, *more) + (L[k, i % na] * (1 - u) + L[k, (i + 1) % na] * u) * (1 - v) + (L[k + 1, i % na] * (1 - u) + L[k + 1, (i + 1) % na] * u) * v
    T.at = lifted


def sweater(s, D):
    M, film = s.M, s.film; rows = trunk_rows(M, D); tall = (rows[-1, 0] - rows[0, 0]) / D['tall']; D = {**D, 'dip': D.get('dip', 0) * tall}; T = broad(M, D, rows) if D.get('sleeve') else plump.Trunk(rows, D['trunk_folds'], D.get('lean', 0), D['dip']); mat, rib = D['mat'], D.get('rib_mat', D['mat']); s.D = D; s.T = T; T.open = 'open' in D
    if rounded(M, D): over_neck(M, T)
    if T.open:
        m, n = (200, 180) if film else (36, 22); g = gap(D); A = lambda t, u: g(t) + (TAU - 2 * g(t)) * u; P = np.stack([T.at(A(q, np.linspace(0, 1, m)), np.full(m, q)) for q in np.linspace(0, 1, n) ** (1 if film else D.get('rows_up', 1))]); V, F = plump.skin(P, np.tile([0, T.H.row(rows[len(rows) // 2, 0])[2], rows[:, 0].mean()], (m * n, 1)), closed=False)
        for side in (0., 1.):                            # button band
            q = np.linspace(D.get('edge_from', 0), 1, 60); P, N = follow(T.at, np.array([A(k, side) for k in q]), q, .6); s.add('edge', *W.ribbon(P, N, *D['edge'], 60), rib)
        if D.get('neck_band'): P, N = follow(T.at, A(0., np.linspace(0, 1, 60)), .006, .6); s.add('edge', *W.ribbon(P, N, *D['edge'], 60), rib)
        P, N = follow(T.at, A(.975, np.linspace(0, 1, 90)), .975, .3); s.add('waist', *W.ribbon(P, N, *D['waist_band'], 90), rib)
    else: P, _, _ = plump.grid(T.at, 220 if film else 34, 200 if film else 22, film); s.trunk_grid = P.shape; V, F = plump.skin(P)
    s.on['trunk'] = s.whole = W.Surface(V, F); s.vee = None
    if D.get('vee') and not T.open: s.vee = vee(D, M, T); V, F = G.trim(*((np.asarray(V), [tuple(f) for f in F]) if film else finer(V, F, s.vee, .07 * M.wide)), s.vee, fair=6 if film else 2); F = W.Faces(F); s.add('trunk', *W.thicken(V, F, -1.2, 1.2), mat); bind(s, V, F, max(G.loops(F), key=lambda L: -abs(field_mean(s.vee, V[L]))), D.get('bind', 1.9), mat)
    else: s.add('trunk', *plump.inside(V, F, min(2.2, M.thick)), mat)
    if D.get('sleeve'):
        L = s.L = plump.Limb(sleeve_rows(M, D), D['sleeve_folds']); up = D.get('seam_up', 0.); at = set_in(s.on['trunk'], L, up); m, n = (128, 220) if film else (16, 24); t = np.linspace(0, 1, n) if film else plump.grid(L.at, m, n, film)[2]; k = max(int(np.argmin(np.abs(t - L.cut))), 1); t[k] = L.cut; t[k - 1] = max(t[k - 1], L.cut - 5 / L.len) if up and not film else t[k - 1]; P = np.stack([at(np.arange(m) * TAU / m, np.full(m, q)) for q in t]); V, F = plump.skin(P); s.sleeved = W.Surface(V, F); s.pair('sleeve', *plump.inside(V, F, min(2.2, M.thick)), mat, rule='sleeve')
        if film: a = np.linspace(0, TAU, 140, endpoint=False); q = at(a, np.full(140, L.cut)); H = [s.on['trunk'].near(p) for p in q]; s.pair('armseam', *W.tube(np.array([h[0] + h[1] * .5 for h in H]), 1.5, 8, True, up=np.array([h[1] for h in H])), mat, host='sleeve', rule='sleeve')          # the seam of the armhole
        P, N = plump.ring(L.at, 1., n=72); s.pair('cuff', *plump.band(P, N, L.frame(np.array([1.]))[1][0], D.get('cuff') or HEM, ribs(P, D['cuff_pitch']) if 'cuff_pitch' in D else 0, .9), rib, rule='sleeve')
        for t in D.get('arm_seam', ()): s.seam(*follow(L.at, np.linspace(0, TAU, 160), t), 'sleeve', D['thread'], True, rule='sleeve')
        for o, z in D.get('cuff_seams', ()) if film else (): P, N = plump.ring(L.at, 1., n=120); s.seam(P + N * o + L.frame(np.array([1.]))[1][0] * z, N, 'cuff', D['thread'], True, rule='sleeve')
        if not D.get('cuff'): P, N = plump.ring(L.at, 1., n=120); s.seam(P + N * .9 - L.frame(np.array([1.]))[1][0] * 7, N, 'cuff', D['thread'], True, rule='sleeve')
    if not T.open:
        P, N = plump.ring(T.at, 1., n=120); N[:, 2] = 0; N /= np.linalg.norm(N, axis=1, keepdims=True); s.add('waist', *plump.band(P, N, (0, 0, 1), D.get('waist') or HEM, ribs(P, D['waist_pitch']) if 'waist_pitch' in D else 0, 1.), rib)
        if not D.get('waist'): s.seam(np.vstack([P, P[:1]]) + np.vstack([N, N[:1]]) * .9 - [0, 0, 7], np.vstack([N, N[:1]]), 'waist', D['thread'])
    seen = opening(s, T, D) if T.open else s.vee(M.P, .12 * M.wide) > 0 if s.vee else np.zeros(len(M.P), bool); s.seen = seen; s.back.append(np.minimum(sink(s) * ~(s.vee(M.P, .01 * M.wide) > 0 if s.vee else opening(s, T, D, .03) if T.open else seen), .2 * M.wide));
    if s.vee: tip = float(M.z(height(D, D['vee'][-1][0]))); v = s.vee(np.minimum(M.P, [np.inf, np.inf, tip])) / M.wide; s.back.append(.09 * M.wide * (1 - step(v / .15)) * step((v + .35) / .15) * (1 - step((M.P[:, 2] - tip) / (.3 * M.wide))) * (M.P[:, 1] > 0) * (M.b.parts['arm'] < .3) * (M.b.parts['head'] < .1))          # along the open neck the skin dips under the edge well before it, coarse triangles would else cut through the cloth
    if not T.open and s.vee is None and not getattr(s, 'inlet', False): brim(s, T.at(np.linspace(-np.pi, np.pi, 181), np.zeros(181)))
    h = hides(s, getattr(s, 'L', None)) & ~seen; s.hides.append((h | yoke(s, h, mat) if D.get('sleeve') else h) & ~throat(s, *ringed(T.at(np.linspace(-np.pi, np.pi, 181), np.zeros(181))), rim=13. if s.leaf else 2.5, bib=getattr(s, 'inlet', False)))          # the leaf of a shirt collar covers more


def ribs(P, pitch): return int(round(np.linalg.norm(P - np.roll(P, 1, 0), axis=1).sum() / pitch))


def bulges(M): return M.wide > .95 * float(M.J['armL'][0])          # a chest as wide as the joints of the arms (stout .90, the bloated 1.0): the belly begins at the armpit and swings below the cloth


def hides(s, L):
    """trunk between collar and hip, the arm from below the shoulder to the cuff; a ring stays at shoulder and elbow, where the game takes limbs off"""
    M = s.M; b, P = M.b, M.P; p = b.parts; q = P * np.where(P[:, :1] < 0, [-1, 1, 1], [1, 1, 1]); A = [M.J[k] for k in ('armL', 'foreArmL', 'handL')]; u = A[2] - A[0]; t = (q - A[0]) @ u / (u @ u); e = (A[1] - A[0]) @ u / (u @ u)
    out = np.linalg.norm(tucked(s.T, P, 1.) - P, axis=1) > 0                     # a wide seat that would show through the cloth above the waistband
    a = s.D['sleeve'][-1][0] if s.D.get('sleeve') else 0; end = min(.76, (a * e if a < 1 else e + (a - 1) * (1 - e)) - .07)
    trunk = (p['torso'] + p['leg'] > .4) & (p['arm'] < .3) & (P[:, 2] > A[0][2] - 18) & (P[:, 2] < s.T.y1 - np.where(out, -7, 20)) & (np.linalg.norm((q - A[0]) / np.array([1.8, 2.1, 1.8]) / M.girth, axis=1) > 1); trunk |= bulges(M) & (p['torso'] > .5) & (p['arm'] < .3) & (P[:, 2] > A[0][2] + 1.1 * M.girth) & (P[:, 2] < s.T.y1 - 6); z = s.T.flat(P)[:, 2]; slope = (p['torso'] > .5) & (p['arm'] < .3) & (z > s.T.y0 + 5) & (P[:, 2] <= A[0][2] - 18) & (np.abs(P[:, 0]) > 1.05 * float(M.ring(LAND['neck'])[0])); trunk = trunk | slope if s.D.get('sleeve') else trunk
    if s.D.get('sleeve') and not s.T.open: c = s.T.H.row(np.clip(P[:, 2], s.T.y0, s.T.y1))[..., 2]; trunk |= (p['torso'] > .5) & (p['arm'] < .3) & (z > s.T.y0 + s.T.dip * np.clip(np.cos(np.arctan2(P[:, 0], P[:, 1] - c)), 0, 1) ** 1.5 + 14) & (P[:, 2] < A[0][2])          # below its own neckline
    if s.D.get('sleeve') and end > e: r = np.linalg.norm(q - np.where((t < e)[:, None], A[0] + np.clip(t / e, 0, 1)[:, None] * (A[1] - A[0]), A[1] + np.clip((t - e) / (1 - e), 0, 1)[:, None] * (A[2] - A[1])), axis=1); s.back.append(.62 * r * (p['arm'] > .3) * (1 - step((np.abs(t - e) - .11) / .1)))          # the ring of skin at the elbow lies deeper by a share of its thickness: a sharply bent arm pushed it out through the sleeve
    return trunk | (p['arm'] > .3) & (t > .20) & (t < end) & (np.abs(t - e) > .07) if s.D.get('sleeve') else trunk


def ringed(C):
    """edge of a collar as height and radius over the angle round its middle"""
    C = np.asarray(C, float); m = (C[:, 1].max() + C[:, 1].min()) / 2; a = np.arctan2(C[:, 0], C[:, 1] - m); o = np.argsort(a); return m, a[o], C[o, 2], np.hypot(C[:, 0], C[:, 1] - m)[o]


def brim(s, ring):
    """one rule for every neckline: the skin at the edge lies a little deeper, so that it does not come out beside it when shoulders move"""
    P = s.M.P; kd = tree(ring); H = [kd.find(p) for p in P]; d = np.array([h[2] for h in H]); down = P[:, 2] - np.array([h[0][2] for h in H]); on = (s.M.b.parts['arm'] < .3) & (s.M.b.parts['head'] < .5)
    s.back.append(7. * on * step((down + 2) / 6.) * (1 - step((d - 12) / 24)))


def throat(s, m, a, z, r, rim=2.5, bib=False):
    """skin one looks down on through a collar, more so when the head turns or bends: down to 3.5 cm below its edge, measured at that side of the neck, and wider with the depth, as the shoulder below the cloth. It is never hidden: cut closer, one sees the jagged line where the lining begins. bib: in front a shirt closes the opening, there 1.8 cm do"""
    P = s.M.P; q = np.arctan2(P[:, 0], P[:, 1] - m); low = P[:, 2] - np.interp(q, a, z, period=TAU); f = bib * step((np.cos(q) + .1) / .4); return (np.hypot(P[:, 0], P[:, 1] - m) < np.interp(q, a, r, period=TAU) - rim + (1 - f) * np.clip(low, 0, .035 / s.M.k)) & (low < (.035 - .017 * f) / s.M.k)


def yoke(s, gone, mat):
    """shoulders and armpits are cut from the skin itself (way 1): where trunk and sleeve part, cloth shows and never skin. Below the arm joint it tapers to the armpit: finer than the shirt, it would come through the belly of one who lies on his back. Close below the cloth at the collar, further down deeper: its lower edge came out on back and belly when he bent"""
    M, b = s.M, s.M.b; P = M.P; A = [M.J[k] for k in ('armL', 'handL')]; q = P * np.where(P[:, :1] < 0, [-1, 1, 1], [1, 1, 1]); u = A[1] - A[0]; t = (q - A[0]) @ u / (u @ u); under = b.man[:, 2] < LAND['neck']
    deep = (pit(M, P) > .3) | (b.parts['arm'] > .3) & (q[:, 2] > A[0][2]) & (q[:, 0] < A[0][0] + .55 * M.wide); on = (b.parts['head'] < .05) & (P[:, 2] < M.z(LAND['waist'])) & ((b.parts['arm'] > .3) & (t < np.where(deep, .46, .32)) | (b.parts['torso'] > .5) & under & (P[:, 2] > s.T.y0 + 2) & (np.abs(P[:, 0]) > np.minimum(np.where(b.man[:, 2] < LAND['collar'], .42, .52) * M.wide, (.70 if s.leaf else 1.12) * float(M.ring(LAND['neck'])[0]))))
    short = s.D['sleeve'][-1][0] * float(np.linalg.norm(M.J['foreArmL'] - A[0]) / np.linalg.norm(u)); on &= ~((b.parts['arm'] > .3) & (t > short - np.where(deep, .03, .14))); on &= ~s.seen          # not down to the mouth of a short sleeve
    if bulges(M): on &= (b.parts['arm'] > .3) | (np.linalg.norm((q - A[0]) / np.array([2.3, 1.9, 1.5]) / M.girth, axis=1) < 1) | (P[:, 1] < M.J['neck'][1]) & (P[:, 2] < M.z(LAND['chest']))          # the lining stays at the armhole, off the swinging belly
    if s.T.open: on &= ~(opening(s, s.T, s.D) | (np.abs(P[:, 0]) < 1.4 * float(M.ring(LAND['neck'])[0])) & (P[:, 1] > M.J['neck'][1]))
    on |= (b.parts['head'] < .05) & (b.parts['arm'] < .3) & (P[:, 2] > s.T.y0 + 4) & (P[:, 2] < M.z(LAND['chest'])) & (P[:, 1] < M.J['neck'][1])      # behind, below the trunk, it reaches right across
    for _ in range(3):                                   # no single points left out in the middle of it
        n = np.zeros(len(P)); m = np.zeros(len(P))
        for f in b.faces: f = list(f); n[f] += on[f].mean(); m[f] += 1
        on |= (n / np.maximum(m, 1) > .62) & (b.parts['head'] < .3) & under
    ring = ringed(s.T.at(np.linspace(-np.pi, np.pi, 181), np.zeros(181))); front = np.abs(np.arctan2(P[:, 0], P[:, 1] - ring[0])) < (0 if s.leaf else 1.05); on &= ~np.where(front, throat(s, *ring, rim=3.), throat(s, *ring, rim=22. if s.leaf else 9.))          # it begins just inside the collar, at the sides, a little deeper, and under a shirt collar as far as its leaf reaches
    full = on; on = on & ((b.parts['arm'] > .3) | (np.abs(P[:, 0]) > np.minimum(.42 * M.wide + P[:, 2] - M.J['armL'][2], .86 * M.wide)) | (P[:, 1] < M.J['neck'][1]) & (P[:, 2] < M.z(LAND['chest'])))          # the skin is gone in all of it, the lining ends higher
    F = [f for f in b.faces if all(on[i] for i in f)]
    ids = sorted({i for f in F for i in f}); ix = {v: i for i, v in enumerate(ids)}; N = b.normals() * [1, -1, -1]; edge = {i for f in b.faces if not all(on[i] for i in f) for i in f}; V = P[ids] + N[ids] * (M.thick * np.array([-.6 if i in edge else .8 - .7 * b.parts['arm'][i] for i in ids]))[:, None]; V = V - N[ids] * nape(s, V)[:, None]; V = V + (tucked(s.T, V, 5. + .09 * M.wide * step((V[:, 2] - s.T.y0 - .15 * M.wide) / (.35 * M.wide))) - V) * np.maximum(1 - step((b.parts['arm'][ids] - .55) / .3), 1 - step((np.abs(V[:, 0]) - armhole(M) + .1 * M.wide) / (.2 * M.wide)))[:, None]; G = [tuple(ix[i] for i in f) for f in F]; S_ = s.sleeved; mir = np.where(V[:, :1] < 0, [-1, 1, 1], [1, 1, 1])
    for _ in range(2):                                   # and below the sleeve
        for j, (v, m) in enumerate(zip(V, mir)):
            if abs(v[0]) > .75 * armhole(M): p, n = S_.near(v * m); d = (v * m - p) @ n; V[j] = v - n * m * (d + 1.6) if -1.6 < d < 14 else v
    s.back.append((.16 if bulges(M) else .07) * M.wide * step((b.parts['arm'] - .3) / .4) * step((t + .1) / .1) * (1 - step((t - short + .16) / .12)))          # the arm steps back in its sleeve: the skin a cut needs there never comes through
    s.add('yoke', V, G, mat, 'skin', sub=2); s.pieces[-1].ids = np.array(ids)
    on = full; inner = on.copy(); inner[[i for f in b.faces if not all(on[i] for i in f) for i in f]] = False; whole = (b.parts['arm'] > .3) & (t > .30) & (pit(M, P) < .3)      # further down the arm the skin stays under the yoke: where an arm comes off, the wound needs it
    return (inner | on & deep | on & (np.abs(P[:, 0]) > (1.1 if s.T.open else 1.35) * float(M.ring(LAND['neck'])[0])) & (P[:, 2] < A[0][2]) & (t < .25)) & ~whole          # on top of the shoulder no skin at all, nor in the fold of the armpit: arm and trunk lie flat on each other there, and reducing triangles would close the fold to one long edge


def tucked(T, P, gap=3., over=False):
    """points moved below the trunk, where it covers them; over = also those that stand higher than its edge go inside it"""
    P = T.flat(np.asarray(P, float)); y = np.clip(P[:, 2], T.y0, T.y1); c = T.H.row(y)[..., 2]; q = P[:, 1] - c; a = np.arctan2(P[:, 0], q)
    for _ in range(4): R = T.H.at(a, y); a = a + np.arctan2(P[:, 0], q) - np.arctan2(R[:, 0], R[:, 1] - c)              # the angle of the super-ellipse is not the angle seen from the middle
    r = np.hypot(P[:, 0], q); k = np.minimum(1, np.maximum(np.hypot(R[:, 0], R[:, 1] - c) - gap, 1) / np.maximum(r, 1e-6)); k = np.where((P[:, 2] < T.y0) & (not over), 1, k); return T.up(np.stack([P[:, 0] * k, c + q * k, P[:, 2]], 1))


def nest(T, own, P, gap):
    """a point of an inner garment (trunk `own`) goes below the outer trunk T and keeps its height over its own cloth, so buttons stay on the shirt"""
    Q = own.flat(np.asarray(P, float)); y = np.clip(Q[:, 2], own.y0, own.y1); c = own.H.row(y)[..., 2]; a = np.arctan2(P[:, 0], P[:, 1] - c)
    for _ in range(4): R = own.H.at(a, y); a = a + np.arctan2(P[:, 0], P[:, 1] - c) - np.arctan2(R[:, 0], R[:, 1] - c)
    B = own.up(np.stack([R[:, 0], R[:, 1], Q[:, 2]], 1)); return P + tucked(T, B, gap) - B


def nape(s, P, deep=.09):
    """how much lower the layers below lie across the top of the back: there a trunk bends from the neck to the shoulder blades and its game model cuts the corner"""
    T, g = s.T, s.M.wide; a = np.abs(np.arctan2(P[:, 0], P[:, 1] - T.H.row(np.clip(P[:, 2], T.y0, T.y1))[..., 2])); z = T.flat(P)[:, 2] - T.y0
    return deep * g * step((a - 1.5) / .5) * step(z / (.08 * g) + .5) * (1 - step((z - .45 * g) / (.4 * g)))


def sink(s):
    """how far the skin steps back so that it never stands outside the cloth of the trunk (collar bones, seat). Not below its hem: heels and toes reach further out than any waist. Between collar and armpit deeper, for a lifted arm presses the cloth in there, beside the neck right from the collar on"""
    M, T = s.M, s.T; P, p = M.P, M.b.parts; a = np.arctan2(P[:, 0], P[:, 1] - T.H.row(np.clip(P[:, 2], T.y0, T.y1))[..., 2]); top = T.y0 + T.dip * np.clip(np.cos(a), 0, 1) ** 1.5; side = step((np.abs(a) - .8) / .4); more = (.07 + .05 * side) * M.wide * step((T.flat(P)[:, 2] - top - 4 + 14 * side) / (20 - 8 * side)) * (1 - step((P[:, 2] - M.J['armL'][2] - .3 * M.wide) / (.5 * M.wide))) * (step((np.abs(a) - gap(s.D)(np.clip(T.t(P[:, 2]), 0, 1)) - .06) / .25) if T.open else 1.)
    rim = 6. * step((np.abs(a) - gap(s.D)(np.clip(T.t(P[:, 2]), 0, 1)) + .02) / .10) if T.open else 0.          # lower beside the edge of an open neck; the facing of the collar closes the view
    return np.linalg.norm(tucked(T, P, 6. + more + 1.8 * nape(s, P) + rim) - P, axis=1) * step((T.flat(P)[:, 2] - top + 7) / 8) * (1 - step((P[:, 2] - np.max(T.y1) - 6) / 24)) * (p['arm'] < .3)


def lying(s, P, v, over=6., under=-3., rows=14):
    """a hood (rows of points, share v from inside to its lower edge) lies clear on trunk and sleeves and goes below them only with its last row, steeply: two surfaces that part at a flat angle cross in steps in the game model. Where its edge hangs free it stays free"""
    S_ = [s.on['trunk']] + ([s.sleeved] if getattr(s, 'sleeved', None) else []); r0 = int(np.searchsorted(v, .55)); last = np.clip((v - 1) * rows + 1, 0, 1); P = P.copy(); m = P.shape[1]
    def high(p):                                         # height over the nearest of them, and the way up
        out = (1e9, None)
        for T in S_:
            q, n = T.near(p * [np.sign(p[0]) or 1, 1, 1] if T is not S_[0] else p); n = n * [np.sign(p[0]) or 1, 1, 1] if T is not S_[0] else n; q = q * [np.sign(p[0]) or 1, 1, 1] if T is not S_[0] else q; d = (p - q) @ n
            if np.linalg.norm(p - q - d * n) < .3 * abs(d) + 1.5 and -.25 * s.M.wide < d < out[0]: out = (d, n)
        return out
    for _ in range(3):
        D = np.zeros_like(P)
        for i in range(r0, len(v)):
            for j in range(m):
                d, n = high(P[i, j])
                if n is None or d > 3 * over: continue
                e = under + (d - under) * step((d - over) / (2 * over)); want = max(d, over) * (1 - last[i]) + e * last[i]; D[i, j] = n * (want - d)
        for _ in range(max(1, m // 60)): D[:, 1:-1] = .5 * D[:, 1:-1] + .25 * (D[:, :-2] + D[:, 2:])
        P += D
    return P


def hood(s, D):
    """hood lying on the back: guide curves from the middle of the back (first point) to the V in front, inside -> rim -> outside -> bottom"""
    film = s.film; C = [on_trunk(s.M, s.D, c) for c in D['curves']]; m = 260 if film else 13; q = np.linspace(0, 1, m); R = []
    for c in C: c[0, 0] = 0; d = np.r_[0, np.cumsum(np.linalg.norm(np.diff(c, axis=0), axis=1))]; c2 = np.vstack([c[1] * [-1, 1, 1], c]); d2 = np.r_[-d[1], d]; R.append(np.stack([smooth_lerp(q * d[-1], d2, c2[:, k]) for k in range(3)], 1)); R[-1][0, 0] = 0
    R = np.stack(R); v = np.linspace(0, 1, 120 if film else 2 * len(C) - 1); n = len(v); H = np.stack([catmull(R[:, j], v) for j in range(m)], 1); H = np.concatenate([H[:, :0:-1] * [-1, 1, 1], H], 1); mm = H.shape[1]; g = np.linspace(-1, 1, mm)
    F = [(i * mm + j, i * mm + j + 1, (i + 1) * mm + j + 1, (i + 1) * mm + j) for i in range(n - 1) for j in range(mm - 1)]; V = H.reshape(-1, 3); N = W.normals(V, F); flip = N.reshape(n, mm, 3)[int(n * .55), mm // 2] @ np.array([0, -1., -.4]) < 0; N = -N if flip else N; F = [f[::-1] for f in F] if flip else F; h = np.zeros(len(V)); gv, gu = np.repeat(v, mm), np.tile(g, n)
    for u0, v0, slope, dep, w, reach in D['folds']: h += dep * plump.pinch(gu - u0 - slope * (gv - v0), w) * np.exp(-((gv - v0) / reach) ** 2)
    if film: a, b, pitch, high = D['ribs']; q0 = H[int(b * (n - 1))]; run = np.r_[0, np.cumsum(np.linalg.norm(np.diff(q0, axis=0), axis=1))]; run -= run[-1] / 2; h += high * np.clip((gv - a) / .02, 0, 1) * np.clip((b - gv) / .02, 0, 1) * (np.abs(np.sin(np.pi * run[np.tile(np.arange(mm), n)] / pitch)) * 2 - 1)
    V = lying(s, (V + N * h[:, None]).reshape(n, mm, 3), v).reshape(-1, 3); P = V.reshape(n, mm, 3); length = lambda q: np.r_[0, np.cumsum(np.linalg.norm(np.diff(q, axis=0), axis=1))]; u, w = length(P[n // 2]), length(P[:, mm // 2]); uv = [(u[k % mm], w[k // mm]) for f in F for k in f]
    shut = [(i * mm + mm - 1, i * mm, (i + 1) * mm, (i + 1) * mm + mm - 1) for i in range(int(n * .3), n - 1)]; shut = [f[::-1] for f in shut] if flip else shut; F = F + shut; uv += [(u[-1] + 6 * (k % mm == 0), w[k // mm]) for f in shut for k in f]          # the two halves meet at the tip of the V
    G = W.Faces(F); G.uv = np.array(uv); G.keep = True
    s.add('hood', V, G, D['mat'], 'collar'); s.on['hood'] = W.Surface(V, F); Nn = W.normals(V, F).reshape(n, mm, 3)
    if film:
        for r in D['hem']: i = int(r * (n - 1)); s.seam(P[i, 3:-3] + Nn[i, 3:-3] * .3, Nn[i, 3:-3], 'hood', D['thread'], rule='collar')
        r = slice(int(n * .30), int(n * .97))
        for e in (-3, 3): e += mm // 2; s.seam(P[r, e] + Nn[r, e] * .3, Nn[r, e], 'hood', D['thread'], rule='collar')


FAR, IN = 400., (0, -1, 0)


def cords(s, D):
    z = lambda q: float(s.M.z(height(s.D, q))); x, y0, y1 = D['x'] * s.M.wide, z(D['from']), z(D['to']); tops = [s.on[k] for k in ('hood', 'trunk') if k in s.on]
    for k in (1, -1):
        def put(q, m): V, F = q; s.add('cord' + 'LR'[k < 0], *((V, F) if k > 0 else mirror(V, F)), m, 'collar')
        from . import mirror
        p, n = next(h for h in (t.cast((x, FAR, y0), IN) for t in tops) if h); u = np.cross(n, [1, 0, 0]); u /= np.linalg.norm(u); w = np.cross(n, u); a = np.linspace(0, TAU, 20, endpoint=False); er, eh = D['eyelet']; r, K = D['r'], D['knot']
        put(W.tube(p + n + er * (np.cos(a)[:, None] * u + np.sin(a)[:, None] * w), eh, 8, True, up=n), D['eyelet_mat']); Q = []
        for i, y in enumerate(np.linspace(y0 + 8, y1, 7)): c = [h for h in (t.cast((x + 1.5 * np.sin(i), FAR, y), IN) for t in tops) if h]; Q.append(max(c, key=lambda h: h[0][1])[0] + np.array([0, r + .5, 0]))
        e = Q[-1]; put(plump.rope(np.vstack([p - n * 3, p + n * 3.2 + [0, 0, 1], Q]), r, 11), D['mat']); [put(W.rbox(e + [0, .8, h], (K, K * .9, K * .56), K * .5, 4), D['mat']) for h in (0, K * .95)]
        put(W.tube(catmull(np.array([e + [0, .4, 9], e + [.4, .4, 16], e + [0, .2, 23]]), 8), np.interp(np.linspace(0, 1, 8), [0, .2, 1], [r, r * 1.15, r * 1.4]), 12, up=(0, 1, 0)), D['mat'])


def pouch(s, D):
    """kangaroo pocket: half width (in chest widths) by height, laid on the trunk"""
    T = np.array(D['rows'], float); T = np.stack([s.M.z(height(s.D, T[:, 0])), T[:, 1] * s.M.wide], 1); film = s.film; nu, nv = (90, 70) if film else (10, 7); V = []; y = np.linspace(T[0, 0], T[-1, 0], nv); u = np.linspace(-1, 1, nu); th = D['thick']; trunk = s.on['trunk']; tall = T[-1, 0] - T[0, 0]
    G = np.array([[np.r_[trunk.cast((q * np.interp(yy, T[:, 0], T[:, 1]), FAR, yy), IN)] for q in u] for yy in y]); low = G[..., 1].copy()
    for _ in range(60 if film else 2):                   # cloth over cloth lies across the folds below it and never sinks into them
        G[1:-1] = G[1:-1] * .5 + (G[:-2] + G[2:]) * .25; G[:, 1:-1] = G[:, 1:-1] * .8 + (G[:, :-2] + G[:, 2:]) * .1; G[..., 1] = np.maximum(G[..., 1], low)
    for _ in range(8 if film else 0): G[1:-1] = G[1:-1] * .5 + (G[:-2] + G[2:]) * .25
    for i, yy in enumerate(y):
        h = np.interp(yy, T[:, 0], T[:, 1])
        for j, uu in enumerate(u): p, n = G[i, j, :3], G[i, j, 3:] / np.linalg.norm(G[i, j, 3:]); e = min(min(i, nv - 1 - i) / (nv - 1) * tall, (1 - abs(uu)) * h); V.append(p + n * (th * min(e / 2.2 + (.25 if film else .9), 1) + 3. * np.sin(np.pi * np.clip((yy - y[0]) / tall, 0, 1)) ** .7 * (1 - uu ** 4) - (0 if e else .6)))
    V, F = flat(np.array(V), nv, nu); s.add('pouch', V, F, D['mat']); S = W.Surface(V, F)
    if film:
        for ins in (4.5, 8.5):
            side = [(np.interp(q, T[:, 0], T[:, 1]) - ins, q) for q in np.linspace(T[0, 0] + ins, T[-1, 0] - 3, 50)]
            for L in ([(k * (T[0, 1] - ins), T[0, 0] + ins) for k in np.linspace(-1, 1, 40)], side, [(-a, b) for a, b in side]): c = [h for h in (S.cast((a, FAR, b), IN) for a, b in L) if h]; s.seam(np.array([h[0] for h in c]), np.array([h[1] for h in c]), 'pouch', D['thread'])


def flat(V, n, m): F = [(i * m + k, i * m + k + 1, (i + 1) * m + k + 1, (i + 1) * m + k) for i in range(n - 1) for k in range(m - 1)]; F = F if W.normals(V, F)[:, 1].mean() > 0 else [f[::-1] for f in F]; H = W.Faces(F); H.uv = np.array([(V[k][0], V[k][2]) for f in F for k in f]); H.keep = True; return V, H


def tucked_in(s, C, D):
    """the shirt beside and behind its collar, on the shoulders below the hood: from the ring C outwards, `reach` in chest widths. In front the bib does it: there the strip narrows and ends below the roll of the collar"""
    reach = D.get('reach', .34)
    M = s.M; head = M.b.parts['head']; S_ = W.Surface(M.P, [f for f in M.b.faces if max(head[list(f)]) < .05]); c = np.array([0, (C[:, 1].max() + C[:, 1].min()) / 2]); C = C[::1 if s.film else 2]; n = len(C); u = C[:, :2] - c; r = np.linalg.norm(u, axis=1); u /= r[:, None]; k = np.linspace(0, 1, 9 if s.film else 4); R = [C]; w = reach * M.wide * (.1 + .9 * (1 - step((u[:, 1] - .3) / .5)))
    for q in k[1:]:
        X = c + u * (r + q * w)[:, None]; h = [S_.cast((x, d, z - .5 * M.wide), (0, 0, 1)) for (x, d), z in zip(X, C[:, 2])]; z = np.array([p[0][2] - 3 if p else np.nan for p in h]) + .12 * M.wide * (q == 1) * w / w.max(); z = np.where(np.isnan(z) | (z > R[-1][:, 2] + .16 * M.wide), R[-1][:, 2] + .05 * M.wide, z)
        for _ in range(16 if s.film else 4): z = .5 * z + .25 * (np.roll(z, 1) + np.roll(z, -1))
        R.append(np.column_stack([X, np.maximum(z, R[-1][:, 2] - .02 * M.wide)]))
    keep = u[:, 1] < .8; V = np.vstack(R); s.strip = np.vstack([r[keep] for r in R]); F = [(i * n + j, i * n + (j + 1) % n, (i + 1) * n + (j + 1) % n, (i + 1) * n + j) for i in range(len(k) - 1) for j in range(n) if keep[j] and keep[(j + 1) % n]]; F = F if W.normals(V, F)[:, 2].sum() < 0 else [f[::-1] for f in F]; s.add('tee', V, F, D['mat'], 'collar')


def neckline(s, D):
    """T-shirt in the opening: a rolled collar and a bib below it"""
    P = on_trunk(s.M, s.D, D['ring']); P[[0, -1], 0] = 0; P = np.vstack([P, P[-2:0:-1] * [-1, 1, 1]]); a = np.linspace(0, 1, 65)[:-1]; c = np.vstack([P, P[:1]]); C = np.stack([smooth_lerp(a, np.linspace(0, 1, len(c)), c[:, k]) for k in range(3)], 1); up = C - C.mean(0); up[:, 2] = 0
    s.add('tee', *W.tube(C, D['r'], 12 if s.film else 8, True, flat=1.7, up=np.cross(np.roll(C, -1, 0) - np.roll(C, 1, 0), up)), D['mat'], 'collar'); B = np.array(D['bib'], float); M = s.M; mid = on_trunk(M, s.D, np.stack([B[:, 0], 0 * B[:, 0], B[:, 2]], 1)); R = np.stack([mid[:, 2], B[:, 1] * M.wide, mid[:, 1], B[:, 3]], 1)
    n, m = (30, 40) if s.film else (4, 7); y = np.linspace(R[0, 0], R[-1, 0], n); r = smooth_lerp(y, R[:, 0], R[:, 1:]); X = np.array([(u * w, d - k * u * u, yy) for yy, (w, d, k) in zip(y, r) for u in np.linspace(-1, 1, m)]); g = np.linalg.norm(X[:, None, :2] - C[None, :, :2], axis=2); i = g.argmin(1); X[:, 2] = np.where(g.min(1) < .16 * M.wide, np.maximum(X[:, 2], C[i, 2] + .6 * D['r']), X[:, 2])          # nowhere does the bib stand above the collar: its corner showed inside, beside the neck
    s.add('tee', *flat(X, n, m), D['mat'], 'collar')
    tucked_in(s, C, D)
    P = M.P; e = smooth_lerp(np.clip(P[:, 2], y[0], y[-1]), R[:, 0], R[:, 1]); low = np.interp(np.abs(P[:, 0]), C[:, 0][C[:, 1] > np.median(C[:, 1])][o := np.argsort(C[:, 0][C[:, 1] > np.median(C[:, 1])])], C[:, 2][C[:, 1] > np.median(C[:, 1])][o])      # the roll of the collar in front: the neck ends inside it
    s.hides.append((P[:, 2] > low - .8 * D['r']) & (P[:, 2] < y[-1] + 10) & (np.abs(P[:, 0]) < np.maximum(e, 1.45 * C[:, 0].max())) & ((P[:, 1] > M.J['neck'][1]) | (P[:, 1] > M.J['neck'][1] - .30 * M.wide) & (np.abs(P[:, 0]) > .8 * C[:, 0].max())) & (M.b.parts['arm'] < .3) & ~throat(s, *ringed(C), bib=True))
    s.back.append(1.6 * D['r'] * step((P[:, 2] - low + .6 * D['r']) / (1.2 * D['r'])) * (P[:, 1] > M.J['neck'][1]) * (P[:, 2] < y[-1]) * (M.b.parts['arm'] < .3))          # and what is left of it steps back behind the roll


# ---------------------------------------------------------------- weights
def along(s, P, m):
    """share of upper arm (against the trunk), forearm, twist: one value per ring of the sleeve, the same for cloth and skin, so nothing
    pokes through and the arm comes off along a clean loop. The rings tip over at the shoulder and cross in the armpit: on the inner side the place along the arm itself decides, or neighbours belong to rings far apart"""
    C, X, _, _ = s.L.frame(np.linspace(0, 1, 240)); q = P * [m, 1, 1]; d = np.einsum('nik,ik->ni', q[:, None] - C[None], X); i = (np.abs(d) + .05 * np.linalg.norm(q[:, None] - C[None], axis=2)).argmin(1); p = C[i] + X[i] * np.where(i == 239, np.maximum(d[:, -1], 0), 0)[:, None]
    A = [s.M.J[k] for k in ('armL', 'foreArmL', 'handL')]; u, v = A[1] - A[0], A[2] - A[1]; t0, t1 = (p - A[0]) @ u / (u @ u), (p - A[1]) @ v / (v @ v); o = (q - A[0]) @ u / (u @ u); inner = step((A[0][0] + u[0] * o - q[:, 0]) / (.25 * s.M.wide))
    return np.maximum(step((t0 + .12) / .62), inner * step((o + .12) / .62)), step((t1 + .30) / .60), step((t1 - .25) / .65) * .75


def pit(M, P):
    """0..1 round the crease of the armpit, where the hanging arm leaves the trunk: 1 on the crease, 0 at `far` from it. There cloth and skin of both sides share the way of the arm,
    else all of a lifted arm's way opens between two neighbouring points"""
    if not hasattr(M, 'crease'):
        a, z = M.b.parts['arm'], M.J['armL'][2]; E = {tuple(sorted((f[i], f[(i + 1) % len(f)]))) for f in M.b.faces for i in range(len(f))}
        M.crease = np.array([(M.P[i] + M.P[j]) / 2 for i, j in E if (a[i] > .5) != (a[j] > .5) and M.P[i, 0] > 0 and M.P[i, 2] > z])
    if not len(M.crease): return np.zeros(len(P))
    kd = tree(M.crease); far = .45 * M.wide; h = [kd.find(q) for q in P * np.where(P[:, :1] < 0, [-1, 1, 1], [1, 1, 1])]; low = np.array([q[0][2] for q in h]) - M.J['armL'][2]
    return (1 - step(np.array([q[2] for q in h]) / far)) * step(low / (.25 * M.wide))


def tug(M, P, V, on=None, most=.3):
    """the side of the trunk below the armpit goes a part of the way with the arm"""
    k = most * pit(M, P) * (1 if on is None else on); o = P[:, 0] > 0; V = {a: w * (1 - k) for a, w in V.items()}; return {**V, 'armL': V.get('armL', 0) + k * o, 'armR': V.get('armR', 0) + k * ~o}


def sleeve(s, P):
    m = 1 if P[:, 0].mean() > 0 else -1; k = 'LR'[m < 0]; a, f, t = along(s, P, m); e = pit(s.M, P); a = np.clip(a, .3 * e, 1 - .5 * e); return {'arm' + k: a * (1 - f), 'foreArm' + k: a * f * (1 - t), 'foreArmTwist' + k: a * f * t, 'clavicle' + k: (1 - a) * .6, 'chest': (1 - a) * .4}


def join(s):
    """points of the left sleeve where it leaves the outermost trunk, with their weights, for every layer below and above. Not below the armpit: there a heavy arm only rests against the trunk"""
    t = getattr(s, 'tailor', s)
    if not hasattr(t, 'joined'):
        q = next((q for q in t.pieces if q.rule == 'sleeve' and q.name.endswith('sleeveL')), None); t.joined = None
        if q is not None:
            u = getattr(q, 'layer', s); T = next((o for o in getattr(t, 'tops', None) or [] if 'trunk' in o.on), u).on['trunk']; k = .012 / s.M.k; P = np.asarray(q.V, float); P = P[P[:, 2] < s.M.J['armL'][2] + .5 * float(s.M.arm(.0)[2][0])]; P = P[::max(1, len(P) // 6000)]; d = np.array([abs((p - h[0]) @ h[1]) if (h := T.near(p)) else 1e9 for p in P]); P = P[d <= max(k, min(np.sort(d)[min(23, len(d) - 1)], .03 / s.M.k))]          # the nearest two dozen at least: with a handful, as under a vest in the game model, there was no line at all and the vest stood stiff on the shoulder
            if len(P) < 9: raise SystemExit(f'the line where sleeve and trunk cross was found on {len(P)} points only, 9 are needed: without it the clothes would stand stiff on the shoulder. Look at the root of the sleeve and the armhole with fit.sh')
            t.joined = (tree(P), sleeve(u, P))
    return t.joined


COLLAR = {'chest': .88, 'neck': .12}


def away(M, d): return step((d - .12 * M.wide) / (.26 * M.wide))          # 0 at the neckline, 1 where cloth and skin go their own way, by the distance from it


def sewn(s, P, V):
    """a collar stays with the chest when the shoulders drop, and so does all cloth it is sewn to, trunk and sleeve of every layer; a hand's width further down each goes its own way"""
    t = getattr(s, 'tailor', s); T = getattr(next((o for o in getattr(t, 'tops', None) or [] if 'trunk' in o.on), s), 'T', None)
    if T is None: return V
    kd = tree(plump.ring(T.at, 0., n=160)[0]); f = away(s.M, np.array([kd.find(q)[2] for q in P])); return {j: V.get(j, 0) * f + COLLAR.get(j, 0) * (1 - f) for j in set(V) | set(COLLAR)}


def cap(s, P, V):
    """round the shoulder every layer goes the way of the sleeve. Trunk and sleeve run through each other there; with different weights the line on which they cross wanders over the shoulder when the arm or the back bends, jagged, and leaves the seam behind as a loose cord. Fades out with the distance from that line. -> weights, and how far they are the sleeve's"""
    J = join(s)
    if J is None: return V, np.zeros(len(P))
    kd, Q = J; H = [kd.find_n(q, 16) for q in np.column_stack([np.abs(P[:, 0]), P[:, 1:]])]; i = np.array([[h[1] for h in q] for q in H]); d = np.array([[h[2] for h in q] for q in H]); u = 1 / (d + .02 * s.M.wide) ** 2; u /= u.sum(1, keepdims=True)
    on = (1 - step((d[:, 0] - .03 * s.M.wide) / (.65 * s.M.wide))) * (1 - step((P[:, 2] - s.M.J['armL'][2] + .1 * s.M.wide) / (.75 * s.M.wide))); out = {j: w * (1 - on) for j, w in V.items()}; left = P[:, 0] > 0
    for j, w in Q.items():
        w = (np.broadcast_to(w, len(Q['chest']))[i] * u).sum(1)
        for n, side in ((j[:-1] + 'L', left), (j[:-1] + 'R', ~left)) if j.endswith('L') else ((j, 1.),): out[n] = out.get(n, 0) + w * on * side
    return out, on


def mouth(s, P):
    """0 inside a sleeve, 1 where the bare arm below a short one moves by itself"""
    if s.D['sleeve'][-1][0] > 1: return np.zeros(len(P))
    c, x, _, r = (q[0] for q in s.L.frame(np.array([1.]))); return step(((P - c) @ x / float(r.mean()) + .25) / .6)


HAND = ('hand', 'thumb', 'index', 'indexTip', 'middle', 'middleTip', 'little', 'littleTip'); ARM = ('arm', 'foreArm', 'foreArmTwist') + HAND


def foot(s, P):
    """share of the skin at the neckline that stays with the collar: a lifted collarbone would push it out between collar and cloth. Below the edge as far as the cloth is sewn to it, above it 5 cm"""
    R = s.T.at(np.linspace(-np.pi, np.pi, 181), np.zeros(181)); m, a, z, _ = ringed(R); d = (P[:, 2] - np.interp(np.arctan2(P[:, 0], P[:, 1] - m), a, z, period=TAU)) * s.M.k * 100; kd = tree(R); k = 1 - away(s.M, np.array([kd.find(q)[2] for q in P]))
    if getattr(s, 'strip', None) is not None: kd = tree(s.strip); k = np.maximum(k, 1 - step((np.array([kd.find(q)[2] for q in P]) / s.M.wide - .08) / .2))          # a shirt tucked in below the hood goes with the collar as a whole, the skin below it too
    low = step((d + .5) / 2.) * k
    if not s.T.open and getattr(s, 'vee', None) is None and s.D.get('sleeve') and not getattr(s, 'inlet', False):
        # The sides of the neck lie inside the ring, away from its edge.
        # Let the collar carry them up to the bend of the neck, so the head
        # cannot pull the skin through the shoulder when it tilts.
        side = step((np.abs(P[:, 0]) / s.M.wide - .22) / .16)
        radius = np.hypot(P[:, 0], P[:, 1] - m) / s.M.wide
        base = side * (1 - step((radius - .55) / .2))
        low = np.maximum(low, base * step((d + 4.) / 2.) * (1 - step((d - 2.) / 2.)))
    return step((d + 5) / 3.5) * k, low * (not s.T.open and getattr(s, 'vee', None) is None)


def skin(s, W_):
    """the arm of the body takes the weights of its sleeve; what sits under the waistband stays with the pelvis, so the seat of the trousers does not leave the hem in a crouch"""
    P = s.M.P; y0, y2 = s.M.J['armL'][2], s.M.J['handL'][2]
    for k, m in (('L', 1), ('R', -1)) if s.D.get('sleeve') else ():
        hand = sum(W_[j + k] for j in HAND); on = ((P[:, 0] * m > .70 * s.M.wide) | (P[:, 0] * m > 0) & (s.M.b.parts['arm'] > .5)) & (P[:, 2] > y0 - 45) & (P[:, 2] < y2 + 130) & (sum(W_[j + k] for j in ARM) + W_['clavicle' + k] > .3); V = sleeve(s, P * [m, 1, 1] if m < 0 else P) if m > 0 else None
        V = {j[:-1] + k if j.endswith('L') else j: v for j, v in sleeve(s, np.abs(P) * [1, 0, 0] + P * [0, 1, 1]).items()}
        out = mouth(s, P * [m, 1, 1])
        for j in W_: W_[j] = np.where(on, (V.get(j, 0) * (1 - hand) + (W_[j] if j in [h + k for h in HAND] else 0)) * (1 - out) + W_[j] * out, W_[j])
    k, low = foot(s, P)
    for j in ('clavicleL', 'clavicleR'): W_['chest'] = W_['chest'] + W_[j] * k; W_[j] = W_[j] * (1 - k)
    low = low * (s.M.b.parts['head'] < .5)
    for j in W_: W_[j] = W_[j] * (1 - low) + COLLAR.get(j, 0) * low          # below a closed edge it moves exactly as the cloth above it. In an open robe the throat goes with the head
    W_.update(tug(s.M, P, W_, s.M.b.parts['arm'] < .5)); k = step((s.T.y1 + 40 - P[:, 2]) / 50) * (s.M.b.parts['arm'] < .3)
    for j in ('legL', 'legR', 'shinL', 'shinR'): W_['hip'] = W_['hip'] + W_[j] * k; W_[j] = W_[j] * (1 - k)
    return W_


def lap(M, P, V):
    """in front the lower edge of a top lies on the lap: raised thighs lift it instead of leaving a flap between them"""
    j = M.J['legL']; k = .62 * step((P[:, 1] - j[1]) / (.7 * M.wide) + .35) * step((P[:, 2] - j[2] + .55 * M.wide) / (.75 * M.wide)); own = .5 + .5 * np.sin(np.clip(P[:, 0] / (.8 * M.wide), -1, 1) * np.pi / 2); w = V['hip'] * k; V['hip'] = V['hip'] - w; V['legL'] = V.get('legL', 0) + w * own; V['legR'] = V.get('legR', 0) + w * (1 - own); return V


def field(s, near, nu=40, na=48, rounds=12):
    """weights of a trunk garment by place (height, angle) instead of by point: every layer at one place moves alike, so lining, pocket,
    waistband and yoke never cut through each other. The arm that hangs beside the trunk has no say"""
    t = getattr(s, 'tailor', s)
    if hasattr(t, 'field'): return t.field
    from mathutils.kdtree import KDTree
    M, b = s.M, s.M.b; on = np.flatnonzero((b.parts['arm'] < .5) & (b.parts['head'] < .5)); kd = KDTree(len(on)); [kd.insert(M.P[i], int(i)) for i in on]; kd.balance(); U = np.linspace(LAND['crotch'], LAND['neck'], nu); A = np.arange(na) * TAU / na; u, a = np.meshgrid(U, A, indexing='ij'); X = M.cloth(np.stack([u, a, 0 * u], -1)); G = np.zeros((nu, na, len(near.names)))
    for i in range(nu):
        for j in range(na): h = kd.find_n(X[i, j], 24); w = np.array([1 / (d + 2.) for _, _, d in h]); G[i, j] = (w / w.sum()) @ near.M[[v for _, v, _ in h]]
    V = {k: G[..., i] for i, k in enumerate(near.names)}
    def move(a, k, q=1.):
        if a in V: V[k] = V.get(k, 0) + V[a] * q; V[a] = V[a] * (1 - q)
    for k in 'LR': [move(a + k, 'clavicle' + k, .5) for a in ARM]
    for a in [a + k for k in 'LR' for a in ARM] + ['head', 'neck']: move(a, 'chest')
    for k in 'LR': move('leg' + k, 'hip'); move('shin' + k, 'hip'); move('foot' + k, 'hip')
    names = [k for k in V if np.max(V[k]) > 1e-4]; G = np.stack([V[k] for k in names], -1)
    for _ in range(rounds): G = .5 * G + .25 * (np.roll(G, 1, 1) + np.roll(G, -1, 1)); G[1:-1] = .5 * G[1:-1] + .25 * (G[:-2] + G[2:])
    def at(P):
        q = M.skin(P); x = np.clip((q[:, 0] - U[0]) / (U[-1] - U[0]) * (nu - 1), 0, nu - 1 - 1e-6); y = (q[:, 1] % TAU) / TAU * na; i, j = x.astype(int), y.astype(int); f, g = (x - i)[:, None], (y - j)[:, None]; j, n = j % na, (j + 1) % na
        W_ = (G[i, j] * (1 - g) + G[i, n] * g) * (1 - f) + (G[i + 1, j] * (1 - g) + G[i + 1, n] * g) * f; y0, y1 = M.z(LAND['shoulder']), M.z(LAND['chest']); y = np.clip((y1 - P[:, 2]) / (y1 - y0), 0, 1)
        out = {k: W_[:, i] * (1 - y) for i, k in enumerate(names)}; out['chest'] = out['chest'] + .88 * y; out['neck'] = out.get('neck', 0) + .12 * y; return lap(M, P, out)
    t.field = at; return at


def shoe_weights(s, P):
    """rigid foot, bending toe, and a shaft that goes halfway with the shin"""
    k = 'LR'[int(P[:, 0].mean() < 0)]; t = np.clip((P[:, 1] - s.M.J['toeL'][1] + 14) / 28, 0, 1); a = s.M.J['footL'][2]; h = .55 * step((a * .95 - P[:, 2]) / (-a * .45)); return {'foot' + k: (1 - t) * (1 - h), 'toe' + k: t * (1 - h), 'shin' + k: h}


def drape(M, P, V, most=.2):
    """a hem that hangs below the hip joint lies on the thighs in front: it goes a part of the way with them, else a lifted thigh comes out in front of it. Never more than half, or a cut leg would take the hem along"""
    j = M.J['legL']; g = M.wide; k = most * step((P[:, 2] - j[2] + .10 * g) / (.30 * g)) * step((P[:, 1] - j[1]) / (.5 * g) + .5)
    if k.max() < 1e-3: return V
    own = step(P[:, 0] / (1.2 * g) + .5); V = {a: w * (1 - k) for a, w in V.items()}; return {**V, 'legL': V.get('legL', 0) + k * own, 'legR': V.get('legR', 0) + k * (1 - own)}


def tree(P, ids=None):
    from mathutils.kdtree import KDTree
    ids = range(len(P)) if ids is None else ids; kd = KDTree(len(ids)); [kd.insert(P[i], int(i)) for i in ids]; kd.balance(); return kd


def follows_arm(s, piece):
    """per point of a piece cut from the skin: the skin point it lies on, and how far it goes with the arm there. That skin has to face the same way: below the armpit
    the hanging arm is nearer than the trunk's own side. No point follows the arm further than its neighbours do"""
    V = getattr(piece, 'lay', piece.V); N = W.normals(V, piece.F); S_ = s.M.b.normals() * [1, -1, -1]; kd = tree(s.M.P, piece.ids); i = np.array([next((j for _, j, _ in h if S_[j] @ n > .3), h[0][1]) for h, n in ((kd.find_n(q, 12), n) for q, n in zip(V, N))]); k = step((s.M.b.parts['arm'][i] - .62) / .36)
    E = np.array(list({tuple(sorted((f[a], f[(a + 1) % len(f)]))) for f in piece.F for a in range(len(f))})); top = np.zeros(len(V)); np.maximum.at(top, E[:, 0], k[E[:, 1]]); np.maximum.at(top, E[:, 1], k[E[:, 0]]); return i, np.minimum(k, top)


def trunk(s, P, near): V, on = cap(s, P, drape(s.M, P, field(s, near)(P))); return tug(s.M, P, V, 1 - on)


def strapped(s, P, V, near):
    """what a shirt has below the strap of a vest (its own shoulder, the lining, the inner end of the sleeve) goes with the strap: it lies right under it. Only above the arm joint: held at the armpit a sleeve is pulled out like rubber"""
    for o in getattr(s, 'outer', ()):
        if hasattr(o, 'edge'): k = step((o.edge(P[:, 2]) - np.abs(P[:, 0])) / (.12 * s.M.wide)) * (1 - step((P[:, 2] - s.M.J['armL'][2]) / (o.D.get('hold', .25) * s.M.wide))); T = trunk(o, P, near); V = {j: V.get(j, 0) * (1 - k) + T.get(j, 0) * k for j in set(V) | set(T)}
    return V


def weights(s, piece, near, P=None):
    """joint -> weight per point (garment units), by default the points of the piece. near = rig.Weights of the skin (in metres)"""
    P = piece.V if P is None else P; n = len(P); s = getattr(piece, 'layer', s)
    if piece.rule == 'sleeve':
        V = sleeve(s, P)
        if getattr(s, 'D', {}).get('lined'): k = step((armhole(s.M) - np.abs(P[:, 0])) / (.2 * s.M.wide)) * (1 - step((P[:, 2] - s.M.J['armL'][2]) / (.25 * s.M.wide))); T = cap(s, P, trunk(s, P, near))[0]; V = {j: V.get(j, 0) * (1 - k) + T.get(j, 0) * k for j in set(V) | set(T)}          # and its hidden end, inside the armhole, goes with the cloth that covers it; not in the armpit, there it is pulled out like rubber
        return strapped(s, P, sewn(s, P, V), near)
    if piece.rule == 'leg': from . import trousers; return trousers.leg(getattr(s, 'tailor', s), P, near)
    if piece.rule == 'foot': return shoe_weights(s, P)
    if piece.rule == 'coat': from . import jackets; return jackets.weigh(s, piece, near, P)
    if piece.rule[0] == '@': return {piece.rule[1:]: np.ones(n)}                      # rigid
    if piece.rule == 'skirt':
        from . import lower; V = lower.weigh(s, P)
        if hasattr(s, 'sash'):                           # what lies under a tied belt moves with it, and lets go below it
            k = 1 - step((P[:, 2] - s.sash[0] - s.sash[1]) / (.014 / s.M.k)); T = field(s, near)(P); V = {j: V.get(j, 0) * (1 - k) + T.get(j, 0) * k for j in set(V) | set(T)}
        return V
    if piece.rule in ('sock', 'wrist'): from . import extras; return extras.nearest(s, P, near, {'sock': 'leg', 'wrist': 'arm'}[piece.rule])
    if piece.rule == 'collar': return {j: np.full(n, w) for j, w in COLLAR.items()}
    if piece.rule == 'facing':                           # its two lowest rows lie below the shirt and go with it, the others with the collar: held by the collar they came out on broad shoulders that slump
        low = np.arange(len(piece.V)) < len(piece.V) * 2 // 5; k = low if P is piece.V else low[[tree(piece.V).find(q)[1] for q in P]]; V = strapped(s, P, sewn(s, P, trunk(s, P, near)), near); return {j: V.get(j, 0) * k + COLLAR.get(j, 0) * (1 - k) for j in set(V) | set(COLLAR)}
    V = field(s, near)(P)
    if piece.rule == 'strap': y, z, j = s.pack; k = 1 - step((P[:, 1] - y) / (z - y)); return {**{i: v * (1 - k) for i, v in V.items()}, j: k}          # lies on the clothes, its ends hold on to the pack
    if piece.rule in ('trunk', 'skin'): V = sewn(s, P, trunk(s, P, near))          # the lining like the cloth above it, or it comes through the belly of one who lies on his back
    else: V, on = cap(s, P, V); V = sewn(s, P, tug(s.M, P, V, 1 - on))     # every layer alike, also a vest: else the shirt comes through it
    if piece.rule == 'skin':                             # cut from the skin: near the arm it moves like the skin itself
        i, k = follows_arm(s, piece); own = tree(piece.V); H = [own.find_n(q, 2) for q in P]; i = np.array([i[h[0][1]] for h in H]); k = np.array([(k[h[0][1]] * h[1][2] + k[h[1][1]] * h[0][2]) / max(h[0][2] + h[1][2], 1e-9) for h in H])
        if getattr(s, 'D', {}).get('lined'): g = s.M.wide; k = k * np.maximum(step((np.abs(P[:, 0]) - armhole(s.M)) / (.15 * g)), step((P[:, 2] - s.M.J['armL'][2] - .1 * g) / (.25 * g)))          # `lined`: on top of a broad shoulder, inside the armhole, the lining goes with the cloth above it: raised with the collarbone it came through (alpha-suit, alpha-fire)
        V = {j: V.get(j, 0) * (1 - k) + (near.W[j][i] * k if j in near.W else 0) for j in set(V) | set(near.W)}
    if piece.rule == 'trunk':                            # what hangs over a skirt goes with it from the waist down
        from . import lower
        if any(q is piece for q in lower.over(s)): R = s.skirt; k = step((P[:, 2] - R.y0) / (.12 * (R.y1 - R.y0)) + 1); T = lower.weigh(s, P); V = {j: V.get(j, 0) * (1 - k) + T.get(j, 0) * k for j in set(V) | set(T)}
        if getattr(s, 'D', {}).get('hang'): a, b = float(s.M.z(LAND['hip'] + .03)), float(s.M.z(LAND['crotch'])); k = step((P[:, 2] - a) / (b - a)); T = lower.weigh(s, P); V = {j: V.get(j, 0) * (1 - k) + T.get(j, 0) * k for j in set(V) | set(T)}          # a stiff coat over the hip lies on the thighs, or they come through it in a crouch
    return strapped(s, P, V, near) if piece.rule in ('trunk', 'skin') else V


PIECES = dict(sweater=sweater, hood=hood, cords=cords, pouch=pouch, neckline=neckline)


def moving(s):
    """cords and the hood that lies on the back"""
    out = [Moving('strand', 'cord', 'cord' + k, 'chest', ('cord' + k,), dict(joints=2)) for k in 'LR' if 'cords' in s.details]
    if 'skirt' in s.on: from . import lower; out += lower.moving(s)
    if 'hood' in s.on:
        P = s.on['hood'].V; m = P[(np.abs(P[:, 0]) < .12 * s.M.wide) & (P[:, 1] < s.M.J['neck'][1])]; top = m[m[:, 2].argmin()]; low = m[m[:, 2].argmax()]; back = m[m[:, 1].argmin()]; out.append(Moving('flap', 'hood', 'hood', 'chest', ('hood',), dict(root=tuple(s.M.m([0, m[:, 1].max(), (top[2] + low[2]) / 2])), tip=tuple(s.M.m([0, back[1], low[2]])))))
    return out


def wear(s, name='hoodie', file=FILE, tag='', **over):
    """whole garment from sweater.json (or top.json, vest.json) in a layer of its own. over: `hem`, `ease` and other numbers of the garment
    itself, a dict per detail, or None = without it"""
    from . import Layer, tops, lower
    D = tables.load(file)[name]; parts = {**PIECES, **tops.PIECES, 'skirt': lower.skirt, 'sash': lower.sash, 'shawl': lower.shawl, 'fray': lower.fray, 'marks': lower.marks}; own = {k: v for k, v in over.items() if k not in parts}; g = Layer(s, tag); g.holes = own.pop('holes', D.pop('holes', None)); g.leaf = 'collar' in D; g.inlet = 'neckline' in D and over.get('neckline', 0) is not None; g.details = []; n = len(s.pieces)
    for k, d in D.items():
        if over.get(k, 0) is not None: parts[k](g, {**d, **(own if k in ('sweater', 'vest', 'tank') else {}), **(over.get(k) or {})}); g.details.append(k)
    tops.settle_layers(s, g, n); return g
