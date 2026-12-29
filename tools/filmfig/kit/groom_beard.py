"""Beards and moustaches for any face, from landmarks that are measured on the finished head; no numbers of one figure.

FACE MAP: az = degrees round the head (0 = nose, 90 = ear), v = height: 0 = middle of the eye, 1 = lowest point of the chin. a = half the width of the open mouth, h = nose to upper lip (at least 8.5 % of U = eye to chin: under a big nose there is hardly any lip), axis = y of the middle of the head.
A table: beard=dict(cheek=[(az, v), ..] upper edge, jaw=[(az, v), ..] lower edge, back=az where it ends, rear=[(v, degrees past the front of the ear), ..] so that the sideburn follows the ear and closes the skin over it, forward=how far the hair on the jaw is combed to the front, plate=tone of the skin of hair under the tufts, inset=how far that skin ends inside the edge (only tufts make the outline), layers=rows of tufts for groom.beard (az, v: only in front of az and under v, shorter over the last 30 degrees), under=metres under the chin, bare=skin under the lower lip as share of lip to chin) and
moustache=dict(rows, n, reach=how far past the mouth corner (in a), drop=how far its ends go down (in h), lip=skin that stays free over the lip (in h), w, thick)."""
import numpy as np
from mathutils import Vector
from mathutils.bvhtree import BVHTree
from . import groom as G
unit, sm = G.unit, G.sm


class Marks:
    """V, F skin with teeth and mouth, wide = the same points in the shape 'open' (or None), teeth = numbers of tooth faces"""
    def __init__(self, V, F, wide, eye, axis, teeth=(), given=None):
        """given = landmarks from the face table: nose_base, lip_up, lip_low, chin; then nothing is searched"""
        self.V, self.F = V, F; self.eye = np.asarray(eye, float); W = V if wide is None else wide; T = BVHTree.FromPolygons([tuple(v) for v in W], F); self.tree = BVHTree.FromPolygons([tuple(v) for v in V], F); teeth = set(teeth); ex, ez = abs(self.eye[0]), self.eye[2]; st = ex / 50
        if given:
            g = lambda k: np.asarray(given[k] if isinstance(given, dict) else getattr(given, k), float); o = lambda L: L[np.argsort(L[:, 0])]; self.nose, self.up, self.lo, self.chin = g('nose_base'), o(g('lip_up')), o(g('lip_low')), g('chin'); self.a = float(np.ptp(self.up[:, 0]) / 2); self.U = float(ez - self.chin[2]); self.h = max(float(self.nose[2] - np.interp(0, self.up[:, 0], self.up[:, 2])), .10 * self.U); self.axis = float(axis); e = np.atleast_2d(np.asarray(g('ear_front'), float)) if (('ear_front' in given) if isinstance(given, dict) else hasattr(given, 'ear_front')) else None; self.ear = None if e is None else float(np.abs(self.az(e))[0]); return
        def ray(x, z): h = T.ray_cast(Vector((x, -3., z)), Vector((0, 1, 0))); return (h[0].y, h[2], h[0]) if h[0] is not None else (9., -1, None)
        zs = np.arange(ez, ez - 6 * ex, -st); y = np.array([ray(0, z)[0] for z in zs]); tip = int(np.argmin(y[:int(1.6 * ex / st)])); s = np.abs(np.gradient(y, st)); steep = tip + int(np.argmax(s[tip:tip + int(.8 * ex / st)] > .9)); k = steep + int(np.argmax(s[steep:] < .45)); self.nose = self.back(W, ray(0, zs[k])); up, lo, X = [], [], []      # under the nose the skin is upright again
        for x in np.linspace(-1.6 * ex, 1.6 * ex, 65):
            top = None; front = 9.
            for z in np.arange(zs[k] - st, ez - 6 * ex, -st):
                q = ray(x, z); gone = q[1] in teeth or q[0] > front + .16 * ex
                if gone and top is None and front < 9: top = last
                if top is not None and not gone and q[0] < front + .10 * ex: up.append(self.back(W, top)); lo.append(self.back(W, q)); X.append(x); break
                if not gone: front = min(front, q[0]) if front < 9 else q[0]; last = q
                if q[0] > 8: break
        self.up, self.lo = np.array(up), np.array(lo); o = np.argsort(self.up[:, 0]); self.up = self.up[o]; o = np.argsort(self.lo[:, 0]); self.lo = self.lo[o]; self.a = float(np.ptp(self.up[:, 0]) / 2); mid = np.abs(V[:, 0]) < .3 * ex; low = self.lo[np.argmin(np.abs(self.lo[:, 0]))]
        f = [i for i in np.flatnonzero(mid & (V[:, 2] < low[2])) if (lambda h: h[0] is not None and abs(h[0].y - V[i, 1]) < .02 * ex)(self.tree.ray_cast(Vector((V[i, 0], -3., V[i, 2])), Vector((0, 1, 0))))]; q = V[f]; q = q[q[:, 1] < low[1] + .45 * ex]; self.chin = q[np.argmin(q[:, 2])]; self.h = float(self.nose[2] - np.interp(0, self.up[:, 0], self.up[:, 2])); self.U = float(ez - self.chin[2]); self.h = max(self.h, .10 * self.U); self.axis = float(axis)

    def back(self, W, q):
        """a point found on the open face, on the face at rest"""
        f = self.F[q[1]]; P = W[list(f)]; w = 1 / (np.linalg.norm(P - np.array(q[2]), axis=1) + 1e-6) ** 2; return (self.V[list(f)] * (w / w.sum())[:, None]).sum(0)

    def az(self, P): return np.degrees(np.arctan2(P[:, 0], -(P[:, 1] - self.axis)))
    def v(self, P): return (self.eye[2] - P[:, 2]) / self.U
    def upper(self, x): return np.interp(np.abs(x), *self.half(self.up))
    def lower(self, x): return np.interp(np.abs(x), *self.half(self.lo))
    def half(self, L):
        x = np.linspace(0, np.abs(L[:, 0]).max(), 17); return x, .5 * (np.interp(x, L[:, 0], L[:, 2]) + np.interp(-x, L[:, 0], L[:, 2]))

    def outer(self):
        """points one can see from outside: no mouth bag, no teeth"""
        d = self.V - [0, self.axis, 0]; d[:, 2] = 0; d = unit(d); T = self.tree; return np.array([T.ray_cast(Vector(p + e * 1e-3), Vector(e), 1.)[0] is None for p, e in zip(self.V, d)])


AHEAD = .5      # how far out along the underside of the nose a moustache may grow: 0 = lip, 1 = tip


def share(K, D):
    """signed distance to the edge of the beard in metres, > 0 inside: (beard, moustache)"""
    B, M = D.get('beard'), D.get('moustache'); fold = lambda L: np.array(L, float).T; wide = lambda P: np.hypot(P[:, 0], P[:, 1] - K.axis); az0, v0, r0 = np.abs(K.az(K.V)), K.v(K.V), wide(np.asarray(K.V)); at = np.arange(0, 100, 10.); cheek = np.array([np.median(r0[(np.abs(az0 - q) < 8) & (v0 > .35) & (v0 < .75)]) if ((np.abs(az0 - q) < 8) & (v0 > .35) & (v0 < .75)).any() else 0. for q in at])
    q = (v0 < -.38) & (v0 > -.75) & (az0 > 60) & (az0 < 135); temple = np.polyfit(az0[q], r0[q], 2) if q.sum() > 5 else [r0.max()]      # how far the head itself stands out over the ear, by direction
    def beard(P):
        if not B: return np.full(len(P), -1.)
        az, v = np.abs(K.az(P)), K.v(P)
        if getattr(K, 'ear', None): az = np.where(az > 45, 45 + (az - 45) * (B['back'] - 45) / (K.ear + 1.5 - 45), az)      # the table counts to the front of the ear, wherever this head has it
        real = np.abs(K.az(P)); x = np.abs(P[:, 0]); side = G.sm((az - 22) / 25); x_ = np.radians(K.az(P)); edge = B.get('wavy', 0.) * side * (np.sin(9 * x_ + 1) + .8 * np.sin(21 * x_ + 2.3) + .7 * np.sin(17 * v + 6 * x_)) / 1.7; k = np.minimum((v - np.interp(az, *fold(B['cheek'])) + edge) * (1 - (1 - B.get('fade', 1.)) * side) * K.U, (np.interp(az, *fold(B['jaw'])) - v) * K.U); k = np.minimum(k, np.radians(B['back'] + (np.interp(v, *fold(B['rear'])) if B.get('rear') else B.get('lean', 0) * (v - .3)) - az) * np.hypot(x, P[:, 1] - K.axis)); under = (P[:, 2] < K.chin[2] + .06 * K.U) & (az < 60); k = np.where(under, np.minimum(k, K.chin[1] + B.get('under', .035) - P[:, 1]), k)
        if B.get('rear') and getattr(K, 'ear', None): k = np.where(real > K.ear, np.minimum(k, np.polyval(temple, np.minimum(real, 135)) * 1.06 - wide(P)), k)      # the shell of the ear stands off from the head: it stays bare
        k = np.where((v > .75) & (np.abs(K.az(P)) > 35), np.minimum(k, wide(P) - B.get('neck', .74) * np.interp(np.abs(K.az(P)), at, cheek)), k)      # skin far inside the cheeks is neck
        zl = K.lower(np.minimum(x, K.a)); gap = zl - K.chin[2]; e = np.hypot(x / (K.a * B.get('wide', 1.18)), np.maximum(zl - P[:, 2], 0) / (gap * B.get('bare', .34))); front = P[:, 1] < K.axis - .3 * (K.axis - K.nose[1]); mouth = (e - 1) * gap * B.get('bare', .34); return np.where(front, np.minimum(k, np.where(P[:, 2] > zl + .1 * K.h, -(P[:, 2] - zl) + np.maximum(x - K.a * 1.05, 0) * 3, mouth)), k)
    nose = np.asarray(K.V); nose = nose[(np.abs(nose[:, 0]) < .12 * K.U) & (nose[:, 2] < K.eye[2] - .1 * K.U) & (nose[:, 2] > K.upper(0.))]; lip_ = float(K.up[np.argmin(np.abs(K.up[:, 0]))][1]); far = lip_ - (M or {}).get('ahead', AHEAD) * (lip_ - float(nose[:, 1].min()))      # front is -y
    def lip(P):
        if not M: return np.full(len(P), -1.)
        x = np.abs(P[:, 0]); top, low = line(K, M, x); end = K.a * (1 + M['reach']); k = np.minimum(np.minimum(top - P[:, 2], P[:, 2] - low), (end - x) * .8)
        k = np.minimum(k, P[:, 1] - far)      # the underside of the nose lies at the same height as the lip, only further out: hair as far as its tip hid the nose from whoever looks up at him, or at him lying
        return np.where(P[:, 1] < K.axis - .3 * (K.axis - K.nose[1]), k, -1.)
    return beard, lip


def line(K, M, x):
    """upper and lower edge of the moustache at the distance x from the middle"""
    t = x / K.a; zl = K.upper(np.minimum(x, K.a * .96)); far = sm((t - .86) / max(M['reach'] + .14, .05)) * M['drop'] * K.h; low = zl + K.h * M['lip'] - far * 1.15; top = zl + K.h * M.get('tall', .9) * (1 - M.get('arch', .16) * t ** 2) - far * .8; top = np.maximum(top, low + .14 * K.h * (1 - .5 * sm(t - .9))); return top, low


def comb(K, D):
    """which way the hair lies: straight down in the sideburn, down and forward along the jaw, together to a point at the chin; over the ear to the back like the hair"""
    B = D.get('beard') or {}; ear = getattr(K, 'ear', None) or B.get('back', 90)
    def c(P): az = np.radians(K.az(P)); s = np.sin(az); t = sm((K.v(P) - .45) / .5) * np.clip(1 - np.abs(K.az(P)) / 60, 0, 1); az_ = np.abs(K.az(P)); over = sm((az_ - ear) / 10); q = np.stack([.14 * s * (1 - t) - .9 * t * P[:, 0] / K.a * .5, B.get('back_comb', .7) * over - B.get('forward', .45) * np.abs(s) * (1 - t) * (1 - over) * sm((K.v(P) + .1) / .5) + .10 * (K.v(P) > .9), -np.ones(len(P))], 1); return unit(q)
    return c


def strands(K, M, tone, seed=5):
    """the moustache: solid pointed strands that grow under the nose, lie over each other and sweep outwards; every ring hangs on the skin below it. Tips never cross the free lip"""
    rng = np.random.default_rng(seed); out = G.Mesh(); R = []; T = K.tree; a, h = K.a, K.h
    def skin(x, z): q = T.ray_cast(Vector((x, -3., z)), Vector((0, 1, 0))); n = np.array(q[1]); return np.array(q[0]), n * (1 if n[1] < 0 else -1)
    for side in (1, -1):
        if M.get('roll'):                                  # the full body: one soft roll from the middle under the nose to past the corner, between the two edges of the moustache
            s = np.linspace(0, 1, 26); x = a * (-.05 + (1.05 + M['reach']) * s); t0, l0 = line(K, M, np.abs(x)); z = .5 * (t0 + l0); on = [skin(side * p, q) for p, q in zip(x, z)]; S = np.array([p for p, _ in on]); N = np.array([q for _, q in on]); N = unit(np.array([np.convolve(np.pad(N[:, c], 4, mode='edge'), np.ones(9) / 9, 'valid') for c in range(3)]).T); S = np.array([np.convolve(np.pad(S[:, c], 2, mode='edge'), np.ones(5) / 5, 'valid') for c in range(3)]).T
            w = (t0 - l0) * 1.02 * (.62 + .38 * sm((s + .02) / .16)) * (1 - s ** 3) ** .7 + 3e-4; th = np.minimum(w, h * 1.5) * M['roll'] * (1 - .35 * sm((s - .3) / .6)); B_ = np.cross(np.gradient(S, axis=0), N); P = S + N * (th * .28)[:, None]; l = dict(P=P, w=w, th=th, rings=M.get('roll_rings', 11), sides=12, twist=M.get('twist', 0), panel=2, closed=1, lobes=M.get('lobes', 3), dip=M.get('dip', .30), groove=.55); V, NN, UV, F, tv, fl = G.tube(G.Free(P.mean(0) - N.mean(0) * .2, .1), l); out.add(V, NN, UV, F, G.tint(dict(tone=tone), .36 + .34 * tv, 0.) * l['dark'][:, None], fl, keep=.6); q = np.array([np.linalg.norm(P - p, axis=1).argmin() for p in V]); R.append(S[q])
        for row in range(M['rows']):
            n = M['n'] - row % 2
            for j in range(n):
                u = (j + .5 * (row % 2) + rng.uniform(-.18, .18)) / n; u = np.clip(u, 0, 1); lay = row / max(M['rows'] - 1, 1)                                  # row 0 hangs lowest and is covered by the next
                x0 = a * (.03 + .74 * u ** 1.1); x1 = a * (.24 + (.76 + M['reach']) * u ** .9) * rng.uniform(.96, 1.04); (t0, l0), (t1, l1) = (line(K, M, np.array([x])) for x in (x0, x1)); z0 = float(t0[0] - (t0[0] - l0[0]) * (.42 - .36 * lay)); z1 = float(l1[0] + (t1[0] - l1[0]) * (.02 + .20 * lay + .08 * rng.random()))
                s = np.linspace(0, 1, 14); x = x0 + (x1 - x0) * s; z = z0 + (z1 - z0) * s ** 1.5 + h * .05 * np.sin(np.pi * s); lo = line(K, M, x)[1]; z = np.maximum(z, lo + .01 * h); on = [skin(side * p, q) for p, q in zip(x, z)]; S = np.array([p for p, _ in on]); N = np.array([q for _, q in on]); N = unit(np.array([np.convolve(np.pad(N[:, c], 2, mode='edge'), np.ones(5) / 5, 'valid') for c in range(3)]).T)
                w = h * M['w'] * rng.uniform(.85, 1.15) * np.sqrt(np.clip((s + .02) / .16, 0, 1)) * (1 - s ** 2.6) ** .8 + 2e-4; th = w * M['thick']; P = S + N * (h * M.get('high', .16) * (.35 + .65 * lay) * np.sin(np.pi * np.clip(.18 + .80 * s, 0, 1)) + th * .25)[:, None]; V, NN, UV, F, tv, fl = G.tube(G.Free(P.mean(0) - N.mean(0) * .2, .1), dict(P=P, w=w, th=th, rings=M.get('rings', 6), sides=M.get('sides', 4), twist=0, panel=int(rng.integers(6)), closed=1)); out.add(V, NN, UV, F, G.tint(dict(tone=tone), .30 + .45 * tv, rng.normal() * .5), fl, keep=.55)
                q = np.array([np.linalg.norm(P - p, axis=1).argmin() for p in V]); R.append(S[q])
    return out, np.concatenate(R)


def clumps(K, D, sb, sl, way, tree, seed=9):
    """long solid clumps: each walks down the skin with the growth, lies over the next one and leaves the jaw in a point. clumps = list of dict(az=(from, to), v, n, len, w, lift, m): v = height of the roots, len in U"""
    out = G.Mesh(); R = []; rng = np.random.default_rng(seed); U = K.U; st = .012 * U
    def on(p): h = tree.find_nearest(Vector(p)); n = np.array(h[1]); q = np.array(h[0]); return q, n * (1 if n @ (q - [0, K.axis, K.chin[2] + .3 * U]) > 0 else -1)
    for g in D['beard'].get('clumps', []):
        for side in (1, -1):
            for j in range(g['n']):
                az = np.radians(g['az'][0] + (g['az'][1] - g['az'][0]) * (j + .5 + rng.uniform(-.3, .3)) / g['n']); z = K.eye[2] - U * (np.interp(j, [0, max(g['n'] - 1, 1)], g['v']) + rng.uniform(-.03, .03)); h = K.tree.ray_cast(Vector((side * np.sin(az), K.axis - np.cos(az), z)), Vector((-side * np.sin(az), np.cos(az), 0)))
                if h[0] is None: continue
                p, n = on(h[0])
                for _ in range(12):                        # a root on the free skin moves down into the beard
                    if sb(p[None])[0] > .012 * U: break
                    p, n = on(p + way(p[None])[0] * st)
                L = g['len'] * U * rng.uniform(.8, 1.15); P, N, S = [p], [n], [p]; d = way(p[None])[0]; free = 0
                for i in range(int(L / st)):
                    e = way(p[None])[0]; d = unit((.75 * d + .25 * e)[None])[0]; q, m = on(p + d * st); down = max(-m[2] - .82, 0)
                    if free or down > 0 or max(sb(q[None])[0], sl(q[None])[0]) < 0: free += 1; pull = np.array([-p[0] / U * 2.2, -.25, -1.]); d = unit((d * .8 + pull * .25)[None])[0]; p = p + d * st; n = unit((n * .9 + m * .1)[None])[0]      # past the jaw it hangs and draws to the middle
                    else: p, n = q, m
                    if free * st > g.get('hang', .10) * U * (.25 + .75 * np.clip(1 - np.degrees(az) / 38, 0, 1)): break
                    P.append(p); N.append(n); S.append(q)
                if len(P) < 8: continue
                P, N, S = np.array(P), np.array(N), np.array(S); N = unit(np.array([np.convolve(np.pad(N[:, c], 3, mode='edge'), np.ones(7) / 7, 'valid') for c in range(3)]).T); s = np.linspace(0, 1, len(P)); w = g['w'] * U * rng.uniform(.8, 1.2) * (.25 + .75 * sm(s / .3)) * (1 - s ** 2.4) ** .8 + 2e-4; th = w * g.get('thick', .42); mm = U / 190; hb = D['beard'].get('body', 4.) * mm * np.clip(np.maximum(sb(S), sl(S)) / (mm * 9), 0, 1) ** .6; P = P + N * (hb * (.50 + .50 * sm(s / .35)) + g.get('lift', .01) * U * s ** 1.5 + th * .05)[:, None]      # flush at the root, its point lies over the next row; B_ = np.cross(np.gradient(P, axis=0), N); P = P + unit(B_) * (.010 * U * np.sin(4.5 * s + rng.uniform(0, 6)) * sm(s / .3))[:, None]
                V, NN, UV, F, tv, fl = G.tube(G.Free(P.mean(0) - N.mean(0) * .2, .1), dict(P=P, w=w, th=th, rings=g.get('rings', 7), sides=g.get('sides', 4), twist=0, panel=int(rng.integers(6)), closed=0)); out.add(V, NN, UV, F, G.tint(D['beard'], .28 + .55 * tv, rng.normal() * .55), fl, keep=.6); i = np.array([np.linalg.norm(P - q, axis=1).argmin() for q in V]); R.append(S[i])
    return out, np.concatenate(R) if R else np.zeros((0, 3))


def rows(K, B, M, sb, sl):
    """the rows of tufts for groom.beard: those of the beard beside the moustache, those of the moustache (field `tufts`) on it"""
    lip = lambda P: sl(P) > sb(P); part = lambda P, y: np.clip((y['az'] - np.abs(K.az(P))) / 30, 0, 1) * (K.v(P) > y.get('v', -9)) if 'az' in y else 1.
    return [{**y, 'where': lambda P, y=y: part(P, y) * ~lip(P)} for y in B.get('layers', [])] + [{**y, 'where': lambda P: 1. * lip(P)} for y in M.get('tufts', [])]


def lumps(P, way, size, seed=5):
    """0..1 for points on the skin: the beard lies in locks, each a long low hill that follows the growth. size = half the width of one (metres)"""
    rng = np.random.default_rng(seed); at = []
    for p in P[rng.permutation(len(P))]:
        if not at or (np.linalg.norm(np.array(at) - p, axis=1) > 1.45 * size).all(): at.append(p)
    at = np.array(at); d = way(at); big = size * rng.uniform(.8, 1.25, len(at))
    def lump(Q):
        out = np.zeros(len(Q))
        for a in range(0, len(Q), 2000): q = Q[a:a + 2000, None] - at[None]; l = (q * d[None]).sum(2); w2 = np.maximum((q ** 2).sum(2) - l ** 2, 0); out[a:a + 2000] = np.clip(1 - (w2 + (l / 2.3) ** 2) / big[None] ** 2, 0, 1).max(1)
        return out
    return lump


def beard(K, D, seed=3):
    """body, tufts and moustache of one table. Returns Mesh, the skin point every vertex hangs on, number of points of the soft body"""
    sb, sl = share(K, D); mm = K.U / 190; B = D.get('beard') or {}; both = lambda P: np.maximum(sb(P), sl(P)) / (mm * 9); seen = K.outer(); F = [f for f in K.F if all(seen[i] for i in f)]; c = comb(K, D)
    def way(P): x = P[:, 0]; m = np.clip(sl(P) / (2 * mm) + .5, 0, 1)[:, None]; q = np.stack([np.sign(x) * (.8 + .4 * np.abs(x) / K.a), 0 * x, -.45 - .9 * np.abs(x) / K.a], 1); return unit(c(P) * (1 - m) + unit(q) * m)
    rel = B.get('relief'); near = both(np.asarray(K.V)) > -1.; lump = lumps(np.asarray(K.V)[near], way, rel[0] * mm) if rel else None      # relief = (half width of a lock in mm of a head of 190, share of the height, share of the tone)
    T = dict(relief=(lambda q: 1 + rel[1] * (lump(q) - .5)) if rel else None, tone=D['tone'], tint=B.get('tint', (.30, .60)), keep=B.get('keep', .75), body=B.get('body', 4.), strands=B.get('strands', 45), plate=B.get('plate', .42), grain=B.get('grain', 9.), inset=B.get('inset', 0.), layers=rows(K, B, D.get('moustache') or {}, sb, sl)); M, R = G.beard_mesh(K.V, F, T, mm, both, way, seed); n = len(M.V[0]); P = np.concatenate(M.V); T = BVHTree.FromPolygons([tuple(v) for v in K.V], F); side = lambda q: q[2] > .5 * (K.upper(min(abs(q[0]), K.a)) + K.lower(min(abs(q[0]), K.a)))
    for i in range(n, len(P)):                             # every point of a tuft follows the skin under itself, not only under its root: else it sinks into the beard when the jaw opens; but never across the mouth
        q = np.array(T.find_nearest(Vector(P[i]))[0]); R[i] = q if side(q) == side(R[i]) else R[i]
    if B.get('light'):                                     # lighter towards the cheek and the ear, where a beard is thin; the chin keeps its tone
        az, v = np.abs(K.az(P)), K.v(P); az = np.where(az > 45, 45 + (az - 45) * (B['back'] - 45) / (K.ear + 1.5 - 45), az) if getattr(K, 'ear', None) else az; g = np.maximum(1 - G.sm((v - np.interp(az, *np.array(B['cheek'], float).T)) / B.get('deep', .4)), .7 * G.sm((az - 48) / 30)) * G.sm((az - 18) / 22); at = np.cumsum([0] + [len(q) for q in M.C]); M.C[:] = [c * (1 + B['light'] * g[a:b, None]) for c, a, b in zip(M.C, at, at[1:])]
    if rel: at = np.cumsum([0] + [len(q) for q in M.C]); g = 1 + rel[2] * (lump(np.asarray(R)) - .5); M.C[:] = [c * g[a:b, None] for c, a, b in zip(M.C, at, at[1:])]
    if B.get('clumps'): m, r = clumps(K, {**D, 'beard': {**B, 'tone': D['tone']}}, sb, sl, way, T); M.add(*[np.concatenate(q) for q in (m.V, m.N, m.UV)], m.F, np.concatenate(m.C), np.concatenate(m.D), keep=.6); R = np.concatenate([R, r])
    if D.get('moustache') and not D['moustache'].get('tufts'): m, r = strands(K, D['moustache'], D['tone']); M.add(*[np.concatenate(q) for q in (m.V, m.N, m.UV)], m.F, np.concatenate(m.C), np.concatenate(m.D), keep=.55); R = np.concatenate([R, r])
    return M, R, n


def guide(K, seen, V, R=None):
    """two sets of skin points that carry the beard: over the mouth line and under it. Bag and teeth never carry hair"""
    zl = .5 * (K.upper(np.minimum(np.abs(V[:, 0]), K.a)) + K.lower(np.minimum(np.abs(V[:, 0]), K.a))); front = V[:, 1] < K.axis; return seen & front & (V[:, 2] > zl), seen & ((V[:, 2] <= zl) | ~front)


def ride_on(K, R, V, shapes, least=.001):
    """{shape: (n, 3)} for points that hang on the skin points R. V, shapes = skin at rest and {shape: movement} on the same points"""
    from mathutils.kdtree import KDTree
    zl = .5 * (K.upper(np.minimum(np.abs(R[:, 0]), K.a)) + K.lower(np.minimum(np.abs(R[:, 0]), K.a))); far = np.maximum(np.abs(R[:, 0]) - K.a * .98, 0) / (.35 * K.a); s = (R[:, 2] - zl) / (.35 * K.h + far * K.h); up = np.where((R[:, 1] < K.axis), sm(s * .5 + .5), 0.); up = np.where(far > 0, up, (s > 0) * 1.); D = {}; V = np.asarray(V, float)
    for on, w in zip(guide(K, K.outer(), V), (up, 1 - up)):
        ids = np.flatnonzero(on); t = KDTree(len(ids)); [t.insert(V[i], k) for k, i in enumerate(ids)]; t.balance(); I = np.zeros((len(R), 6), int); W = np.zeros((len(R), 6))
        for i, p in enumerate(R): h = t.find_n(p, 6); I[i] = [ids[q[1]] for q in h]; d = 1 / (np.array([q[2] for q in h]) + 1e-4) ** 2; W[i] = d / d.sum()
        for n, m in shapes.items(): D[n] = D.get(n, 0) + (np.asarray(m)[I] * W[..., None]).sum(1) * w[:, None]
    return {n: d for n, d in D.items() if np.linalg.norm(d, axis=1).max() > least}
