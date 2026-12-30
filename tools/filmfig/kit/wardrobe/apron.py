"""Apron: a panel round the hips that hangs from a tied band, with or without a bib, held round the neck or by straps that cross on the back. Worn over everything else, so it
is laid on what is there: whatever stands out below pushes the cloth outwards, and from there it hangs straight down. Numbers: apron.json.
Heights on the base man; widths and distances in chest widths; angles from the front in radians."""
from pathlib import Path
import numpy as np
from .. import garment as G, tables, wear as W, plump
from ..part import Moving
from ..shape import catmull
from . import lower, prints, sweater as S, torn
from .sweater import step, TAU, FAR, IN

FILE = Path(__file__).with_name('apron.json')
soft = lambda A, n, axis=0: soft(np.moveaxis(np.apply_along_axis(lambda q: np.convolve(np.pad(q, 1, 'edge'), [.25, .5, .25], 'valid'), 0, np.moveaxis(A, axis, 0)), 0, axis), n - 1, axis) if n else A


def worn(s, rules):
    """body without its arms and all cloth of these rules, seen from outside"""
    p = s.M.b.parts; V, F = [s.M.P], [tuple(f) for f in s.M.b.faces if max(p['arm'][list(f)]) < .3 and max(p['head'][list(f)]) < .05]; n = len(s.M.P)
    for q in s.pieces:
        if q.rule in rules and (not q.host or q.name.endswith('stripe')) and q.name != 'st' and len(q.F): V.append(q.V); F += [tuple(i + n for i in f) for f in q.F]; n += len(q.V)
    return W.Surface(np.vstack(V), F)


class Panel(lower.Ring):
    """the ring of a skirt, pushed out over what is worn below it; it covers the angles -reach .. reach at the band and `spread` more or less at the hem"""

    def lay(self, U, gap, reach):
        a = np.linspace(-np.pi, np.pi, 97); t = np.linspace(0, 1, 26); m = float(self.T[:, 2:].mean()); base = lower.Ring.at; far = np.zeros((26, 97))
        for i, q in enumerate(t):
            P = base(self, a, np.full(97, q)); d = (P - [0, m, 0]) * [1, 1, 0]; r = np.linalg.norm(d, axis=1); d /= r[:, None]
            for j in range(97):
                h = U.cast([d[j, 0] * 600, m + d[j, 1] * 600, P[j, 2]], -d[j]); far[i, j] = max(((h[0] - [0, m, 0]) @ d[j] if h and abs(a[j]) < reach + .5 else 0) + gap - r[j], 0)
        for i in range(1, 26): far[i] = np.maximum(far[i], far[i - 1] - .02 * r.mean())          # what has been pushed out hangs from there
        k = soft(np.maximum(far, soft(far, 5, 1)), 3, 1); self.far = np.maximum(soft(k, 2, 0), soft(np.maximum(far, np.maximum(np.roll(far, 1, 1), np.roll(far, -1, 1))), 1, 1)); self.m = m; self.grid = (a, t); return self

    def at(self, a, t, off=0.):
        P = lower.Ring.at(self, a, t, off)
        if not hasattr(self, 'far'): return P
        A = np.clip((plump.ang(np.asarray(a, float), 0) + np.pi) / TAU * 96, 0, 95.999); B = np.clip(np.asarray(t, float), 0, 1) * 25; i, j = np.minimum(B.astype(int), 24), A.astype(int); u, v = B - i, A - j; f = self.far; d = (f[i, j] * (1 - v) + f[i, j + 1] * v) * (1 - u) + (f[i + 1, j] * (1 - v) + f[i + 1, j + 1] * v) * u
        q = P - [0, self.m, 0]; q[..., 2] = 0; return P + q / np.maximum(np.linalg.norm(q, axis=-1, keepdims=True), 1e-6) * d[..., None]


def sheet(s, name, P, D, rule):
    """rows x columns of points become cloth with a bound edge"""
    n, m = P.shape[:2]; mid = np.tile(P.reshape(-1, 3).mean(0) - [0, 400, 0], (n * m, 1)) if rule == 'trunk' else np.tile([0, s.skirt.m, P[..., 2].mean()], (n * m, 1)); V, F = plump.skin(P, mid, closed=False); s.on[name] = W.Surface(V, F); s.add(name, *plump.inside(V, F, 1.8), D['mat'], rule)
    return V.reshape(P.shape)


def bound(s, P, up, D, rule):
    """the turned-over edge along a line, with its row of stitches"""
    # Broad panels need the distinct lower rim to support their swing
    # over the thighs, including in the light meshes.
    if rule == 'skirt' and np.ptp(P[:, 0]) <= 1.2 * np.ptp(P[:, 2]):
        # The panel already has a turned lip. Bake its binding onto it
        # like the stitching, so the trim follows every bend of the hem
        # instead of bridging several moving rows with a straight chord.
        if s.film:
            s.add('hem_binding', *W.tube(P, D.get('bind', 1.7), 8, up=up, flat=1.25), D['trim'], rule, host='skirt')
        return
    n = len(P); P = catmull(P, 90 if s.film else max(8, n // 2)); up = np.stack([np.interp(np.linspace(0, 1, len(P)), np.linspace(0, 1, n), up[:, k]) for k in range(3)], 1); s.add('binding', *W.tube(P, D.get('bind', 1.7), 8 if s.film else 6, up=up, flat=1.25), D['trim'], rule)


def stitched(s, S_, L, host, D, rule, off=1.):
    H = [S_.near(p) for p in L]; s.seam(np.array([h[0] + h[1] * off for h in H]), np.array([h[1] for h in H]), host, D['thread'], rule=rule)


def panel(s, D):
    M, g = s.M, s.M.wide; R = s.skirt = Panel(M, {'side': [.0, .30], 'front': [.0, .28], 'back': [.0, .28], 'folds': 5, 'deep': .05, **D}); R.lay(worn(s, ('trunk', 'leg', 'skirt')), D.get('gap', 4.4), D['reach']); e, w = D['reach'], D.get('spread', 0.); m, n = (200, 110) if s.film else (28, 13); r = D.get('round', .35) * g
    u = np.linspace(-1, 1, m); t = np.linspace(0, 1, n); A = np.outer(e + w * t, u); long = float(R.y1 - R.y0); half = (e + w) * float(np.ptp(R.at(np.array([-np.pi / 2, np.pi / 2]), np.ones(2))[:, 0])) / 2; x = np.clip(1 - (1 - np.abs(u)) * half / r, 0, 1); end = 1 - (1 - np.sqrt(1 - x ** 2)) * r / long; T = np.outer(t, end)          # round corners
    P = R.at(A.ravel(), T.ravel()).reshape(n, m, 3); P = sheet(s, 'skirt', P, D, 'skirt'); N = s.on['skirt'].N.reshape(n, m, 3); bound(s, np.vstack([P[:, 0], P[-1, 1:-1], P[::-1, -1]])[::1 if s.film else 1], np.vstack([N[:, 0], N[-1, 1:-1], N[::-1, -1]]), D, 'skirt')
    if s.film: k = max(1, m // 60); stitched(s, s.on['skirt'], np.vstack([P[4:-4, 4], P[-4, 4:-4], P[4:-4, -5][::-1]]), 'skirt', D, 'skirt')


def bib(s, D, y1):
    """from the band up to `top`; half widths: [share of the way up, chest widths]"""
    M, g = s.M, s.M.wide; B = D['bib']; U = worn(s, ('trunk', 'skin')); y0 = float(M.z(B['top'])); m, n = (110, 110) if s.film else (9, 9); t = np.linspace(0, 1, n); k, w = np.array(B['half'], float).T; half = np.interp(1 - t, k, w) * g; half = soft(half, 6 if s.film else 1); s.front = (y0, y1, half.copy()); u = np.linspace(-1, 1, m); X = half[:, None] * u; Z = (y0 + (y1 - y0) * t)[:, None] + 0 * X; Z = Z + B.get('dip', .03) * g * (1 - u ** 2) * (1 - t)[:, None]
    qx = np.linspace(-1, 1, 21) * half.max(); qz = np.linspace(y0 - 4, y1 + 12, 26); Y = np.full((26, 21), np.nan)
    for i, z in enumerate(qz):
        for j, x in enumerate(qx): h = U.cast((x, FAR, z), IN); Y[i, j] = h[0][1] if h else np.nan
    for i in range(26): ok = ~np.isnan(Y[i]); Y[i] = np.interp(qx, qx[ok], Y[i, ok])
    Y = np.maximum(Y, soft(soft(Y, 4, 0), 4, 1)); low = Y.copy()
    for _ in range(14): Y = np.maximum(low, soft(soft(Y, 1, 0), 1, 1))          # taut: it lies on what stands out and spans the hollows
    col = np.clip((X - qx[0]) / (qx[-1] - qx[0]) * 20, 0, 19.999); row = np.clip((Z - qz[0]) / (qz[-1] - qz[0]) * 25, 0, 24.999); i, j = row.astype(int), col.astype(int); a, b = row - i, col - j; y = (Y[i, j] * (1 - b) + Y[i, j + 1] * b) * (1 - a) + (Y[i + 1, j] * (1 - b) + Y[i + 1, j + 1] * b) * a
    y = soft(soft(y, 5, 0), 5, 1) if s.film else y; fold = .9 * np.sin(4.5 * u + 1.) * np.sin(np.pi * t)[:, None] * s.film; P = np.stack([X, y + 4.5 + fold, Z], 2); P = sheet(s, 'bib', P, D, 'trunk'); N = s.on['bib'].N.reshape(n, m, 3); bound(s, np.vstack([P[::-1, 0], P[0, 1:-1], P[:, -1]]), np.vstack([N[::-1, 0], N[0, 1:-1], N[:, -1]]), D, 'trunk')
    if s.film: stitched(s, s.on['bib'], np.vstack([P[4:-4, 4][::-1], P[4, 4:-4], P[4:-4, -5]]), 'bib', D, 'trunk')
    return P


def fitted(U, path, normal, width, thick, n, closed=False):
    """Turn the two inside edges onto the shirt. On a round back the
    centre of a flat strap touches while its edges stand away from it."""
    V, F = W.ribbon(path, normal, width, thick, n, closed=closed)
    rows = V.reshape(-1, 6 if W.LOW else 8, 3)
    for row in rows:
        for v in row[-2:]:
            p, outward = U.near(v)
            gap = (v - p) @ outward
            if gap > 0:
                v -= outward * min(gap + 1., width * .55)
    return V, F


def straps(s, D, P, y):
    """`neck`: one strap round the neck; `cross`: two over the shoulders that cross behind and end at the band"""
    M, g = s.M, s.M.wide; U = worn(s, ('trunk', 'skin')); K = D['straps']; w = K['wide'] * g; a = P[0, -1] + [-.55 * w, 0, 2.]; d = float(M.J['armL'][1]); up = float(s.T.y0) + .10 * g; near = float(M.J['armL'][2]) - .1 * g; H = []; over = lambda x: (lambda h: h if h and h[0][2] < near else None)(U.cast((x, d, -9999.), (0, 0, 1))); top = next((x * g for x in np.arange(K['over'], 1.1, .04) if over(x * g)), K['over'] * g)
    for q in np.linspace(.12, 1, 6): H.append(U.cast((a[0] + (top - a[0]) * q, FAR, a[2] + (up - a[2]) * q), IN))
    for z in (.32, .10, -.12): H.append(U.cast((top, d + z * g, -9999.), (0, 0, 1)))
    H = [h for h in H if h and h[0][2] < y]
    if K['kind'] == 'cross':
        x1 = -K['to'] * g
        for q in np.linspace(.08, 1, 10): z = up + .10 * g + (y - up - .10 * g) * q; H.append(U.cast((top + (x1 - top) * q ** 1.05, -FAR, z), (0, 1, 0)))
        L, N = tidy([h for h in H if h], U, 60); L = np.vstack([a + [0, 1.2, 0], L]); N = np.vstack([[0, 1., 0], N])
        for k in (1, -1): s.add('strap' + 'LR'[k < 0], *turn(fitted(U, L + N * (1.6 if k > 0 else 3.4 * np.linspace(.5, 1, len(L))[:, None]), N, w, 2.2, 90 if s.film else 34), k), D['trim'], 'trunk')
    else:
        low = up + K.get('low', .14) * g
        for x in (.72, .38, 0.): H.append(U.cast((top * x, -FAR, low + .06 * g * (1 - x)), (0, 1, 0)))
        H = [h for h in H if h]; R = [(h[0] * [-1, 1, 1], h[1] * [-1, 1, 1]) for h in H[-2::-1]]; L, N = tidy(H + R, U, 120); b = a * [-1, 1, 1]; L = np.vstack([a + [0, 1.2, 0], L, b + [0, 1.2, 0]]); N = np.vstack([[0, 1., 0], N, [0, 1., 0]]); s.add('strap', *W.ribbon(L + N * 1.4, N, w, 2.2, 150 if s.film else 44), D['trim'], 'trunk')
    for k in (1, -1): s.add('stud', *G.button((a + [0, 4.6, 0]) * [k, 1, 1], np.array([0, 1., 0]), 3.2), D['metal'], 'trunk')


def turn(VF, k): V, F = VF; return (V, F) if k > 0 else (np.asarray(V) * [-1, 1, 1], W.Faces([tuple(f[::-1]) for f in F]))


def tidy(H, U, n):
    """a strap under tension along these places: evenly spaced, on the cloth or above its hollows"""
    P = catmull(np.array([h[0] for h in H]), n); l = np.r_[0, np.cumsum(np.linalg.norm(np.diff(P, axis=0), axis=1))]; P = np.stack([np.interp(np.linspace(0, l[-1], n), l, P[:, k]) for k in range(3)], 1); c = np.array([0, P[:, 1].mean(), P[:, 2].max()]); N = np.array([U.near(p)[1] for p in P]); N *= np.where(((P - c) * N).sum(1) < 0, -1, 1)[:, None]; N = soft(N, 10); N /= np.linalg.norm(N, axis=1, keepdims=True)
    for _ in range(6):
        P[1:-1] = soft(P, 2)[1:-1]
        for i, p in enumerate(P): h = U.cast(p + N[i] * 60, -N[i]); d = (h[0] - p) @ N[i] if h else 0; P[i] = p + N[i] * max(d if d < 45 else 0, 0)
    return P, N


def band(s, D):
    """tied round the waist, with a bow and two loose ends behind"""
    M, g = s.M, s.M.wide; R = s.skirt; y = R.y0 + D.get('sit', .02) * g; w = D['band'] * g; h = 2.6; U = worn(s, ('trunk', 'leg', 'skirt', '@none')); m = R.m; a = np.linspace(0, TAU, 96, endpoint=False); d = np.stack([np.sin(a), np.cos(a), 0 * a], 1); far = np.zeros(96)
    for z in np.linspace(-.5, .5, 5) * w:
        for i in range(96): k = U.cast(d[i] * 600 + [0, m, y + z], -d[i]); far[i] = max(far[i], (k[0] - [0, m, 0]) @ d[i] if k else 0)
    for _ in range(20): far = np.maximum(far, .5 * far + .25 * (np.roll(far, 1) + np.roll(far, -1)))
    P = d * (far + 1.2)[:, None] + [0, m, y]; s.add('waistband', *fitted(U, P, d, w, h, 110, closed=True), D['trim'], 'trunk'); s.sash = (y, .5 * w)
    for z in (-.36, .36): s.seam(np.vstack([P, P[:1]]) + np.vstack([d, d[:1]]) * h + [0, 0, z * w], np.vstack([d, d[:1]]), 'waistband', D['thread'])
    B = D.get('bow')
    if not B: return
    c = P[48] + [0, -h - 1.5, 0]; r = B['size'] * g; q = np.linspace(0, TAU, 17)[:-1]; kn = .16 * g; s.add('bow', *W.rbox(c - [0, .4 * kn, 0], (kn, .62 * kn, .95 * kn), .55 * kn, 5 if s.film else 3), D['trim'], 'trunk', sub=1)

    def tied(V, near):
        # The knot and loops export as one piece. Keep the waistband's
        # motion at the knot, then free two weight slots for the moving
        # flank before reaching the folded tips of the loops.
        weights = S.trunk(s, c[None], near)
        grip = 1 - step((np.abs(V[:, 0]) - kn) / (.4 * r))
        out = {j: w[0] * grip for j, w in weights.items()}
        hip = weights.get('hip', np.zeros(1))[0]
        out['hip'] = np.full(len(V), hip)
        out['torso'] = out.get('torso', 0.) + (1 - grip) * (1 - hip)
        return out

    # Short loops sit close to the band and can follow it directly.
    # A long loop spans the moving flank independently of its knot.
    if r * M.k > .12:
        s.pieces[-1].hold = tied
    for k in (1, -1):                                    # two loops, hanging a little, not quite alike
        z = np.linspace(0, 1, 15); f = 1 - .12 * (k < 0); x = np.sin(np.pi * z) ** .75 * r * f; L = np.stack([k * x, -.25 * kn - .20 * r * np.sin(np.pi * z) - .17 * r * np.sin(TAU * z), (.30 + .12 * k) * x + .10 * r * np.sin(TAU * z)], 1) + c; T = np.gradient(L, axis=0); N = np.cross(T, [-k * .35, .25, 1.]); N /= np.maximum(np.linalg.norm(N, axis=1, keepdims=True), 1e-6); s.add('bow', *W.ribbon(L, N, w, 1.8, 44 if s.film else 18, width_prof=[(0, .45), (.3, 1.05), (.5, 1.15), (.7, 1.05), (1, .45)]), D['trim'], 'trunk', sub=1)
    low = worn(s, ('trunk', 'leg', 'skirt'))
    for i, (x, l) in enumerate(B['ends']):
        z = np.linspace(0, l, 26) * g; X = c[0] + x * g * (z / z[-1]) ** .8; Q, prev = [], c[1]; E = []
        for u, v in zip(X, z): k = low.cast((u, -FAR, c[2] + v), (0, 1, 0)); E.append((k[0][1] if k else 1e9) - 4.5)
        for i_, (u, v) in enumerate(zip(X, z)): e = min(min(E[max(i_ - 1, 0):i_ + 2]), c[1] + .5 if v < .3 * g else 1e9); prev = min(e, prev + .018 * g); Q.append((u, prev, c[2] + v))          # nothing narrow may hide between two places: a hem
        Q = np.array(Q); y_ = Q[:, 1].copy()
        for _ in range(12): Q[:, 1] = np.minimum(y_, soft(Q[:, 1], 2))          # taut
        N = np.tile([0, -1., 0], (26, 1)); s.add(f'sashend{i}', *W.ribbon(Q, N, .80 * w, 1.8, 40 if s.film else 9), D['trim'], '@hip'); s.ends = {**getattr(s, 'ends', {}), f'sashend{i}': (Q[0], Q[-1])}


def pockets(s, D):
    """patch pockets with a bound mouth: `on` bib or skirt, `at` = (chest widths from the middle, height on the base man), `half`, `split`: a seam down the middle"""
    g = s.M.wide
    for K in D.get('pockets', ()):
        S_ = s.on[K['on']]; rule = 'trunk' if K['on'] == 'bib' else 'skirt'; w, h = np.array(K['half']) * g; c = S_.cast((K['at'][0] * g, FAR, float(s.M.z(K['at'][1]))), IN)
        if not c: continue
        out = lambda u, v: (u * w * (1 - .05 * max(v, 0)), v * h - .10 * h * (1 - u * u) * max(-v, 0) * K.get('sag', -.6)); mat = K.get('mat', D['mat']); V, F = W.patch(S_, c[0], (w, h), 4, 2.8, n=(20, 16) if s.film else (10, 8), outline=out, dome=1.6); F = F if (W.normals(V, F)[:len(V) // 2] @ c[1]).sum() > 0 else [f[::-1] for f in F]; s.add('pocket', V, F, mat, rule); T = W.Surface(V, F)
        q = [T.cast((c[0][0] + u * w * .98, FAR, c[0][2] - h * .90), IN) for u in np.linspace(-1, 1, 14)]; q = [k for k in q if k]
        if len(q) > 5: s.add('pocket', *W.ribbon(np.array([k[0] + k[1] * .3 for k in q]), np.array([k[1] for k in q]), .085 * g, 1.8, 24 if s.film else 9), K.get('trim', D['trim']), rule)
        lines = [np.vstack([np.linspace(a, b, 16)[:-1] for a, b in zip(L[:-1], L[1:])]) for L in [np.array([(-.92, -.70), (-.90, .88), (.90, .88), (.92, -.70)])] + ([np.array([(0, -.72), (0, .90)])] if K.get('split') else [])]
        for L in lines if s.film else ():
            q = [T.cast((c[0][0] + a * w, FAR, c[0][2] + b * h), IN) for a, b in L]; q = [k for k in q if k]
            if len(q) > 4: s.seam(np.array([k[0] for k in q]), np.array([k[1] for k in q]), 'pocket', D['thread'], rule=rule)


def room(S, p, g):
    """how far the cloth goes on to both sides of a point, less a margin"""
    far = [next((x for x in np.arange(.04, 2., .04) if not S.cast((p[0] + k * x * g, p[1] + 60, p[2]), (0, -1, 0))), 2.) for k in (-1, 1)]; return max(min(far) * g * .84, .1 * g)


def painted(s, D):
    """print, flowers and splashes of blood"""
    g = s.M.wide; z = lambda u: float(s.M.z(u))
    for L in D.get('print') or ():
        on = L.get('on', 'bib'); h = s.on[on].cast((L['at'][0] * g, FAR, z(L['at'][1])), IN)
        if h: prints.put(s, s.on[on], h[0], {'mat': 'print_cloth', 'room': room(s.on[on], h[0], g), **L}, 'print', 'trunk' if on == 'bib' else 'skirt')
    if not s.film: return
    if D.get('flowers'):
        rng = np.random.default_rng(5); K = D['flowers']
        for on, rule in (('bib', 'trunk'), ('skirt', 'skirt')):
            if on in s.on: [prints.flower(s, s.on[on], p, K['size'] * g * rng.uniform(.85, 1.15), rng.uniform(0, TAU), K, on, rule) for p in prints.spots(s.on[on], K['every'] * g, rng, 1.1 * K['size'] * g)]
    for i, (on, x, u, r) in enumerate(D.get('stains') or ()):
        h = s.on[on].cast((x * g, FAR, z(u)), IN) if on in s.on else None
        if h: prints.splash(s, s.on[on], h[0], r * g, np.random.default_rng(20 + i), D.get('blood', 'blood_cloth'), on, 'trunk' if on == 'bib' else 'skirt')


def make(s, D):
    if not getattr(s, 'tops', None): raise SystemExit('an apron needs something under it: a top or a sweater')
    s.D = D; s.T = s.tops[0].T; panel(s, D); P = bib(s, D, s.skirt.y0 + .10 * s.M.wide) if D.get('bib') else None
    if P is not None: straps(s, D, P, s.skirt.y0)
    band(s, D); pockets(s, D); painted(s, D)


def tear(t, line, amount, seed, sign=None):
    """hem in notches, a slit in the panel and one at the edge of the bib, threads hang from all"""
    Q = [q for q in t.pieces if q.line == line]
    if not Q or amount <= 0: return
    s = Q[0].layer; R, g = s.skirt, s.M.wide; rng = np.random.default_rng(seed); down = np.array([0, 0, 1.]); f = torn.notches(rng, 7, (.20, .38)); A = .30 * amount * (R.y1 - R.y0); turn_ = lambda P: np.arctan2(P[:, 0], P[:, 1] - R.m); lift = lambda P: A * f(turn_(P)) * step((P[:, 2] - R.y1 + 2.3 * A) / (2.3 * A)); new = []
    for q in Q:
        if q.rule == 'skirt': q.V = q.V - down * lift(q.V)[:, None]
    e = s.D['reach'] + s.D.get('spread', 0.) - .25; a = np.linspace(-e, e, 22) + rng.uniform(-.04, .04, 22); P, N = S.follow(R.at, a, np.full(22, .99)); N = N * [1, 1, 0]; new.append(('fray', *lower.threads(P - down * lift(P)[:, None], np.tile(down, (22, 1)), N, .16 * g, .09 * g, rng, (2, 4), .016 * g), 'skirt'))
    for on, a0, t0, w, h in ((k, *v) for k, v in s.D.get('slits', ())):
        n = R.at if on == 'skirt' else None; P, N = torn.follow_(R.at, a0, t0) if n else (lambda h_: h_ or (None, None))(s.on['bib'].cast((a0 * g, FAR, float(s.M.z(t0))), IN))
        if P is not None: rim = torn.hole(t, [q for q in Q if q.rule == ('skirt' if n else 'trunk') and q.name.split('_')[-1] in ('skirt', 'bib')], P, N, (w * g * (.4 + .6 * amount), h * g * (.4 + .6 * amount)), rng, down); new += [('fray', *lower.threads(*rim, .06 * g, .08 * g, rng, (2, 4), .014 * g), 'skirt' if n else 'trunk')] if s.film else []          # round a coarse hole they would hang in the air
    for name, V, F, rule in new: t.now = line; s.add(name, V, F, 'rag', rule)


def behind(A, V):
    """how far inside the bib's edge a point lies, < 0 where the shirt has to stay: beside the bib, above it, and round a slit in it, one looks through there"""
    if not hasattr(A, 'front'): return np.full(len(V), -1.)
    g = A.M.wide; y0, y1, half = A.front; w = np.interp(V[:, 2], np.linspace(y0, y1, len(half)), half); d = np.minimum(w - .08 * g - np.abs(V[:, 0]), V[:, 2] - y0 - .20 * g); d[(V[:, 1] <= A.skirt.m) | (V[:, 2] > y1 + .1 * g)] = -1
    for on, (x, u, a, b) in A.D.get('slits', ()) if A.rag else ():
        if on == 'bib': d = np.minimum(d, (np.hypot((V[:, 0] - x * g) / (a + .22), (V[:, 2] - A.M.z(u)) / (b + .22)) - g) * min(a, b))
    return d


def lap(A, V):
    """where belly and lap of the trousers lie behind the panel for good: who lies on the ground has it sink in there. Round a slit in the panel they stay"""
    M, R = A.M, A.skirt; g = M.wide; a = np.arctan2(V[:, 0], V[:, 1] - R.m); off = (V[:, 2] > A.sash[0] + 1.5 * A.sash[1]) & (V[:, 2] < min(M.J['legL'][2] + .5 * g, R.y0 + .55 * (R.y1 - R.y0))) & (np.abs(a) < min(1., A.D['reach'] - .6))
    for on, (x, u, w, h) in A.D.get('slits', ()) if A.rag else ():
        if on == 'skirt': off &= np.hypot((V[:, 0] - R.at(np.array([x]), np.array([u]))[0][0]) / (w + .22), (V[:, 2] - R.at(np.array([x]), np.array([u]))[0][2]) / (h + .22)) > g
    return off


def ribbons(t, A, V):
    """1 below the hanging ends of the bow, 0 a hand's breadth beside them"""
    E = [q.V for q in t.pieces if getattr(q, 'layer', None) is A and 'sashend' in q.name and not q.host]
    if not E: return np.zeros(len(V))
    g = A.M.wide; E = np.vstack(E)[:, [0, 2]]; E = E[::max(1, len(E) // 800)]; return (1 - step((np.sqrt(((V[:, None, [0, 2]] - E[None]) ** 2).sum(2)).min(1) - .10 * g) / (.18 * g))) * (V[:, 1] < A.skirt.m)


def settle(t):
    """last of all: shirt, sweater and trousers end where bib and panel cover them for good, or they would come through in a twist or a fall"""
    from .jackets import cut
    for A in {id(q.layer): q.layer for q in t.pieces if getattr(getattr(q, 'layer', None), 'tag', '') == 'apron_'}.values():
        R, y = A.skirt, A.sash[0]
        for q in list(t.pieces):
            if t.outfit[q.line][0] in ('trousers', 'belt') and len(q.V):
                off = lap(A, q.V); far = off.copy()
                for f in q.F: far[[v for v in f if not off[list(f)].all()]] = False
                if off.all(): t.pieces[:] = [p for p in t.pieces if p is not q]
                elif far.any(): cut(q, far)
            if t.outfit[q.line][0] not in ('top', 'sweater', 'vest') or q.rule not in ('trunk', 'skin') or not len(q.V): continue
            reach = A.D['reach'] + A.D.get('spread', 0.) * np.clip((q.V[:, 2] - R.y0) / (R.y1 - R.y0), 0, 1); below = y + 1.5 * A.sash[1]; off = (q.V[:, 2] > below) & (q.V[:, 2] < R.y1 - .3 * A.M.wide) & (np.abs(np.arctan2(q.V[:, 0], q.V[:, 1] - R.m)) < reach - .30) | (behind(A, q.V) > 0)
            c = (q.V - [0, R.m, 0]) * [1, 1, 0]; q.V = q.V - c / np.linalg.norm(c, axis=1, keepdims=True) * 10 * np.clip(behind(A, q.V) / (.05 * A.M.wide), 0, 1)[:, None]          # what cannot be cut away dips below the bib
            pull = 5.5 * np.maximum(1 - step((np.abs(q.V[:, 2] - y) - A.sash[1]) / (.10 * A.M.wide)), ribbons(t, A, q.V))
            if pull.max() > 0:
                body = getattr(A, '_body', None)
                if body is None: body = A._body = W.Surface(A.M.P, A.M.b.faces)
                c = (q.V - [0, R.m, 0]) * [1, 1, 0]; d = c / np.maximum(np.linalg.norm(c, axis=1, keepdims=True), 1e-6); V_ = q.V.copy()
                for i in np.flatnonzero(pull > 1e-3): h, n = body.near(V_[i]); room = max((V_[i] - h) @ n - A.M.thick, 0.); V_[i] -= d[i] * min(pull[i], room)
                q.V = V_          # and the tied band draws the shirt in without sinking it into the skin
            if all(off[list(f)].any() for f in q.F): t.pieces[:] = [p for p in t.pieces if p is not q]          # a button
            elif off.any():
                far = off.copy()                                                              # what no face above the band needs any more
                for f in q.F: far[[v for v in f if not off[list(f)].all()]] = False
                V = q.V = q.V.copy(); low = y + 2.0 * A.sash[1]
                for f in q.F:                                                                 # the corners of the others are drawn up behind the band
                    up = [v for v in f if V[v, 2] < below]
                    for v in f if up else ():
                        if off[v] and V[v, 2] > low: u = min(up, key=lambda i: np.abs(q.V[i, :2] - V[v, :2]).sum()); V[v] = V[v] + (V[u] - V[v]) * (V[v, 2] - low) / (V[v, 2] - V[u, 2])
                cut(q, far)


def moving(s): return lower.moving(s)


def wear(t, cut, **over):
    from . import Layer
    s = Layer(t, 'apron_'); s.details = ['apron']; make(s, {**tables.load(FILE)[cut], **over}); return s


skin = lambda s, W_: W_
