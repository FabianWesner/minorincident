"""What does not belong to the skin: eyes with lids, nose, teeth, tongue, collar, bell, saddlebags. All in cm, both sides at once.
Every maker hands over pieces: `P(name, V, F, mat, on)`; `on` = a joint's name (rigid) or 'near' = moves like the skin below it; `tris` = what the game keeps."""
import numpy as np
from types import SimpleNamespace as NS
from kit.eyes import eyeball, merge
from . import field as Q
from .field import sm, smax, smin, unit


def P(name, V, F, mat, on, tris=0, **k):
    V = np.asarray(V, float); F = [tuple(int(i) for i in f) for f in F]; c = V.mean(0); vol = sum((V[f[0]] - c) @ np.cross(V[f[j]] - c, V[f[j + 1]] - c) for f in F for j in range(1, len(f) - 1))
    return NS(name=name, V=V, F=[f[::-1] for f in F] if vol < 0 and 'ring' not in k else F, mat=mat, on=on, tris=tris, **k)
def solid(f, lo, hi, h): V, F = Q.skin(f, lo, hi, h); return Q.settle(f, V, 2), F
def mirror(V, F): return V * [-1, 1, 1], [tuple(f)[::-1] for f in F]


# ---------------------------------------------------------------- eyes
def axis(B): E = B.H['eye']; a, b = np.radians(E['out']), np.radians(E['up']); y = np.array([np.sin(a) * np.cos(b), np.cos(a) * np.cos(b), np.sin(b)]); x = unit(np.cross(y, [0, 0, 1.])); return x, y, np.cross(x, y)          # of the left eye: outwards, forward, up


def lids(B, blink=0., wide=0., angry=0., sad=0., n=36, rings=(0, 0, .10, .3, .62, 1.)):
    """one ring of skin round the ball, from the edge of the lids back into the head. The left eye. blink 1 = shut, the edge always lies on the ball"""
    E = B.H['eye']; A = np.radians(E['half']); up, lo, tl = np.radians(E['upper'] + 9 * wide - 5 * sad), np.radians(E['lower'] + 6 * wide - 4 * angry), np.radians(E['tilt']); X, Y, Z = axis(B); p = np.linspace(0, 2 * np.pi, n, endpoint=False); a = -A * np.cos(p); s = np.sin(p); a_in = a / A          # -1 the corner at the nose, 1 the outer one
    pit = np.where(s >= 0, up * np.abs(s) ** .85, -lo * np.abs(s) ** .85); pit = pit - np.where(s >= 0, np.abs(s), 0) * (angry * np.radians(17) * sm(.5 - a_in * .8) + sad * np.radians(13) * sm(.5 + a_in * .8)); seam = -np.radians(20) * (1 - a_in ** 2)
    pit = pit + (seam - pit) * blink; a, pit = a * np.cos(tl) + pit * np.sin(tl), pit * np.cos(tl) - a * np.sin(tl)
    d = lambda a, b: np.stack([np.sin(a) * np.cos(b), np.cos(a) * np.cos(b), np.sin(b)], -1); e = d(a, pit); ang = np.arccos(np.clip(e[:, 1], -1, 1)); rad = unit(np.stack([e[:, 0], e[:, 2]], 1)); out = np.radians(104); V = []
    round_ = np.stack([-np.cos(p), np.sin(p)], 1); r0 = [B.er * 1.004, B.er * 1.055, B.er * 1.095, B.er * 1.11, B.er * 1.11, B.er * 1.02]
    for k, t in enumerate(rings):
        th = ang + (out - ang) * t - (0 if k else -.0); di = unit(rad * (1 - t) + round_ * t); q = np.stack([di[:, 0] * np.sin(th), np.cos(th), di[:, 1] * np.sin(th)], 1) * r0[k]; V.append(q)
    V = np.concatenate(V); V = B.eye + V[:, :1] * X + V[:, 1:2] * Y + V[:, 2:] * Z; F = [(k * n + i, (k + 1) * n + i, (k + 1) * n + (i + 1) % n, k * n + (i + 1) % n) for k in range(len(rings) - 1) for i in range(n)]
    return V, F, np.repeat(np.arange(len(rings)), n)


def lid_shapes(B, **k):
    L = lambda **q: lids(B, **q, **k)[0]; r = L(); shut = L(blink=1.) - r; out = {}; half = L(blink=.5) - r - .5 * shut
    for s, S in ((1, 'L'), (-1, 'R')): out['blink' + S] = (S, shut); out['blinkMid' + S] = (S, half)
    return r, out, dict(wide=L(wide=1.) - r, browDown=L(angry=1.) - r, browUp=L(sad=1.) - r)


def eyes(B, film):
    E = B.H['eye']; X, Y, Z = axis(B); (v, f), _ = eyeball(B.er, B.er * E['iris'] * .72, 24, 7, 180, bowl=False); W = B.eye + v[:, :1] * X + v[:, 1:2] * Y + v[:, 2:] * Z; out = []; r, one, all_ = lid_shapes(B); L, F, ring = lids(B)
    for s, S in ((1, 'L'), (-1, 'R')):
        k = np.array([s, 1, 1]); fl = lambda F: [tuple(q)[::s] for q in F]; mv = {n: d * k for n, (S_, d) in one.items() if S_ == S}; mv.update({n: d * k for n, d in all_.items()}); out += [P('eye' + S, W * k, fl(f), 'eye', 'eye' + S), P('lid' + S, L * k, fl(F), 'fur', 'head', moves=mv, ring=ring)]
    return out


# ---------------------------------------------------------------- nose, mouth
def nose(B, film):
    N = B.H.get('nose')
    if not N: return []
    c = np.array(N['at'], float) + B.o; r = np.array(N['size'], float)
    def f(X):
        q = X - c; q = np.c_[np.abs(q[:, 0]), q[:, 1:]]; d = Q.ellipsoid(q, [0, -.2, .35 * r[2], r[0] * .88, r[1], r[2] * .72]); d = smin(d, Q.ellipsoid(q, [r[0] * .52, 0, -.15 * r[2], r[0] * .52, r[1] * .86, r[2] * .62]), .8); d = smin(d, Q.ellipsoid(q, [0, .1, -.45 * r[2], r[0] * .42, r[1] * .85, r[2] * .75]), .7)
        d = smax(d, -Q.cone(q, [r[0] * .50, r[1] * 1.0, -.22 * r[2], .42, r[0] * .95, r[1] * .55, -.30 * r[2], .26]), .3); return smax(d, -Q.cone(q, [0, r[1] * 1.12, -.35 * r[2], .13, 0, r[1] * .9, -1.4 * r[2], .13]), .22)
    V, F = solid(f, c - r * 1.7, c + r * 1.7, .1 if film else .16); return [P('nose', V, F, 'nose', 'head', 420)]


def teeth(B, film):
    m = B.H['mouth']; out = []; o = B.o; n = 6
    if 'tusk' in B.H:                                      # one long bent tooth on each side instead of a row
        T = np.array(B.H['tusk']['way'], float) + o; r = B.H['tusk']['r']; f = lambda X: np.min([smin(Q.cone(q, [*T[0], r, *T[1], r * .8]), Q.cone(q, [*T[1], r * .8, *T[2], r * .3]), .5) for q in (X, X * [-1, 1, 1])], 0); w = T[:, 0].max() + 2 * r; V, F = solid(f, [-w, T[:, 1].min() - 2 * r, T[:, 2].min() - 2 * r], [w, T[:, 1].max() + 2 * r, T[:, 2].max() + 2 * r], .2 if film else .3); return [P('teethU', V, F, 'teeth', 'head', 500)]
    T = B.H.get('teeth', {}); deep = m['front'] - 3.0 - m['corner']; k = min(deep / 9., 1.)
    def seat(x, back, up):
        """each stands where the closed mouth has room for it, well before the corner, where the cheek does not go all the way with the jaw"""
        while True:
            q = np.array([[x, o[1] + m['front'] - 3.0 - back, 0.]]); z = B.lip(q)[0]; room = max(B.rest(q + [0, 0, z + h], True)[0] for h in (-.7, .4))
            if room < -1.0 or back > .6 * deep: return q[0, 1], z
            back += .15
    for up in (1, 0):
        parts = []
        for x, back, big in ((.35, 0., .45), (1.0, .02, .45), (1.95, .08, 1.25 * T.get('fang', 1.)), (2.6, .26, .55), (2.8, .39, .6), (2.95, .52, .6)):
            y, z = seat(x, back * deep + (0 if up else .3), up); big *= (1. if up else .62) * (.6 + .4 * k)
            for s in (1, -1):
                p = np.array([[x * s, y, 0.]]); r = .22 + .16 * big; g = np.linspace(0, 2 * np.pi, n, endpoint=False); k_ = -1 if up else 1
                R = [np.stack([p[0, 0] + r * w * np.cos(g), p[0, 1] + r * w * np.sin(g), np.full(n, z - k_ * .35 + k_ * h * (big * .95 + .35))], 1) for w, h in ((1., 0), (.8, .55), (.12, 1.))]; V = np.concatenate(R); F = [(i, (i + 1) % n, n + (i + 1) % n, n + i)[::k_] for i in range(n)] + [(n + i, n + (i + 1) % n, 2 * n + (i + 1) % n, 2 * n + i)[::k_] for i in range(n)] + [tuple(range(2 * n, 3 * n))[::k_]]; parts.append((V, F))
        V, F = merge(parts); out.append(P('teethU' if up else 'teethD', V, F, 'teeth', 'head' if up else 'jaw'))
    return out


def tongue(B, film, n=9, k=8):
    """lies in the closed mouth; the joints push it out"""
    m = B.H['mouth']; w, L = m['tongue']; t = 1 - (1 - np.linspace(0, 1, n)) ** 1.6; a = np.linspace(0, 2 * np.pi, k, endpoint=False); y = m['front'] - 2.1 - L + L * t; wide = w * .86 * np.where(t < .7, .86 + .2 * t, np.sqrt(np.maximum(1 - ((t - .7) / .306) ** 2, .02))); th = .55 * (1 - .45 * t); V = []
    for i in range(n): x = wide[i] * np.cos(a); z = th[i] * np.sin(a) - .22 * (np.abs(np.cos(a)) < .5) * (np.sin(a) > 0) * (t[i] < .9); base = B.lip(np.array([[0, B.o[1] + y[i], 0.]]))[0] - 1.0; V.append(np.stack([x, np.full(k, B.o[1] + y[i]), base + z + .10 * x * x / w], 1))
    V = np.concatenate(V); F = [(i * k + j, i * k + (j + 1) % k, (i + 1) * k + (j + 1) % k, (i + 1) * k + j) for i in range(n - 1) for j in range(k)] + [tuple(range(k))[::-1], tuple(range((n - 1) * k, n * k))]
    s = np.repeat(sm((t - .42) / .34), k); return [P('tongue', V, F, 'tongue', {'tongue1': 1 - s, 'tongue2': s})]


# ---------------------------------------------------------------- what it wears
def box(X, c, half, r, tilt=0.):
    """rounded box; tilt in degrees about the forward axis"""
    q = X - np.asarray(c, float); a = np.radians(tilt); q = np.stack([q[:, 0] * np.cos(a) + q[:, 2] * np.sin(a), q[:, 1], -q[:, 0] * np.sin(a) + q[:, 2] * np.cos(a)], 1); d = np.abs(q) - (np.asarray(half) - r); return np.linalg.norm(np.maximum(d, 0), axis=1) + np.minimum(d.max(1), 0) - r


def band(B, c, way, wide, off, thick):
    way = unit(np.array(way, float)); return lambda X: smax(np.abs(B.trunk(X) - off) - thick, np.abs((X - c) @ way) - wide, .25)


def collar(B, G, film):
    f = band(B, np.array(G['at'], float), G['way'], G['wide'], G['off'], .38); V, F = solid(f, [-16, 0, 14], [16, 32, 44], .2 if film else .3); return [P('collar', V, F, 'collar', 'near', 900)], dict(collar=dict(cloth='canvas', color=G['color']))


def bell(B, G, film):
    c = next(g for g in B.gear if g['kind'] == 'collar'); a = np.array(c['at'], float); way = unit(np.array(c['way'], float)); d = unit(np.array([0, 1., 0]) - way[1] * way); s = np.linspace(2, 25, 400); X = a + s[:, None] * d; p = X[np.argmax(B.trunk(X) > c['off'] + .3)]; r = G['r']; o = p + [0, .75 * r, -1.15 * r]; B.J['bell'] = p + [0, .3, -.2]
    f = lambda X: smax(smin(np.linalg.norm(X - o, axis=1) - r, smax(np.linalg.norm(X - o, axis=1) - r * 1.12, np.abs(X[:, 2] - o[2]) - .16, .1), .15), -np.minimum(Q.cone(X, [0, o[1] + r, o[2] - .35 * r, .17, 0, o[1], o[2] - r * 1.1, .17]), Q.ellipsoid(X, [0, o[1] + r * .93, o[2] - .35 * r, .36, .5, .36])), .1)
    ring = lambda X: np.hypot(np.hypot(X[:, 1] - (o[1] - .35), X[:, 2] - (o[2] + r + .35)) - .55, X[:, 0]) - .17; g = lambda X: np.minimum(f(X), ring(X)); V, F = solid(g, o - r * 1.6, o + [r * 1.6, r * 1.6, r * 1.9], .1 if film else .16); return [P('bell', V, F, 'bell', 'bell', 700)], dict(bell=dict(cloth='brass', color=G['color'], rough=.3))


def saddlebags(B, G, film):
    c = np.array(G['at'], float); h = .18 if film else .28; out = []; side = lambda X: np.c_[np.abs(X[:, 0]), X[:, 1:]]; x0 = 12.6; t = -7.
    pad = lambda X: smax(np.abs(B.trunk(X) - .75) - .45, np.maximum(np.abs(X[:, 1] - c[1]) - 6.2, c[2] + 5.5 - X[:, 2]), .5); V, F = solid(pad, [-15, c[1] - 8, c[2] + 3], [15, c[1] + 8, 46], h); out.append(P('pad', V, F, 'strap', 'backpackSocket', 420))
    girth = lambda X: smax(np.abs(B.trunk(X) - .55) - .28, np.abs(X[:, 1] - c[1] - .6) - 1.0, .2); V, F = solid(girth, [-15, c[1] - 3, 8], [15, c[1] + 4, 40], h); out.append(P('girth', V, F, 'strap', 'near', 420))
    def two(name, f, lo, hi, mat, tris):
        V, F = solid(f, lo, hi, h); a = P(name, *merge([(V, F), mirror(V, F)]), mat, 'backpackSocket', tris); out.append(a)
    lo, hi = np.array([7, c[1] - 9, c[2] - 9]), np.array([20, c[1] + 9, c[2] + 11])
    two('bag', lambda X: smin(box(X, [x0, c[1], c[2] - .3], [2.6, 6.4, 5.6], 1.7, t), box(X, [x0 + 2.0, c[1], c[2] - 2.6], [1.7, 4.6, 2.9], 1.1, t), .5), lo, hi, 'bag', 1100)
    two('flap', lambda X: smax(box(X, [x0 - .1, c[1], c[2] + 1.0], [3.15, 6.9, 5.2], 1.9, t), np.maximum(-box(X, [x0 - .1, c[1], c[2] + .6], [2.6, 6.45, 5.0], 1.5, t), (c[2] + 1.6 + .035 * (X[:, 1] - c[1]) ** 2) - X[:, 2]), .25), lo, hi, 'flap', 900)
    two('tab', lambda X: np.minimum(box(X, [x0 + 3.35, c[1] + 2.6, c[2] + 1.0], [.45, .95, 2.9], .3, t), box(X, [x0 + 3.35, c[1] - 2.6, c[2] + 1.0], [.45, .95, 2.9], .3, t)), lo, hi, 'tab', 420)
    buckle = lambda y: lambda X: smax(box(X, [x0 + 3.75, c[1] + y, c[2] - .5], [.35, 1.25, .95], .25, t), -box(X, [x0 + 3.75, c[1] + y, c[2] - .5], [.9, .78, .5], .2, t), .1); two('buckle', lambda X: np.minimum(buckle(2.6)(X), buckle(-2.6)(X)), lo, hi, 'buckle', 420)
    top = B.top(c[1]) + 3.4; roll = lambda X: smax(np.hypot(X[:, 1] - c[1], X[:, 2] - top) - 3.0 - .10 * np.cos(9 * np.arctan2(X[:, 2] - top, X[:, 1] - c[1])), np.abs(X[:, 0]) - 7.2, 1.0); V, F = solid(roll, [-9, c[1] - 5, top - 5], [9, c[1] + 5, top + 5], h); out.append(P('roll', V, F, 'roll', 'backpackSocket', 520))
    tie = lambda X: smax(np.abs(np.hypot(X[:, 1] - c[1], X[:, 2] - top) - 3.1) - .28, np.abs(np.abs(X[:, 0]) - 4.2) - .62, .15); V, F = solid(tie, [-9, c[1] - 5, top - 5], [9, c[1] + 5, top + 5], .2 if film else .25); out.append(P('tie', V, F, 'tab', 'backpackSocket', 420))
    return out, dict(bag=dict(cloth='denim', color=G['color']), flap=dict(cloth='denim', color=G.get('flap', G['color'])), tab=dict(cloth='leather', color=G['tabs']), strap=dict(cloth='leather', color=G['strap']), roll=dict(cloth='knit', color=G['roll']), buckle=dict(cloth='brass'))


WEAR = dict(collar=collar, bell=bell, saddlebags=saddlebags)
