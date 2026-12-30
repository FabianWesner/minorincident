"""Hair for any finished head, from a table. The styles: hair.json, and "Groom" in the README.

THE HAIR MAP. The scalp is unrolled round the crown: X to the person's left, Y to the front, 1 = a right angle from the crown. So (0,0) is the crown,
(0,.75) the front hairline, (1,0) above the left ear, (0,-1.3) the nape. h is the height over the skin in head radii. A curve [(X,Y,h), ...] in this
map lies on every head, whatever its size.

A style: guides (curves with width) -> masses -> locks -> (sheet) strands.
  masses  authored curves: dict(p=[(X,Y,h),...], w=width, n=locks, m=1 mirrored too, + any number of LOCK for this mass only)
  fill    dict(n=how many more masses, area=polygon, gap=distance) grows between them: every new root takes the blended shape of its nearest guides
  roll    radians the round section goes on past its widest place, so that no hard edge runs along the lock; fine 1 = strands half as wide, from the two calmest strips of the sheet; calm = how often corners in the path are smoothed; peel 1 = side locks leave the lock from a point on its surface, not through it; sink = how deep (shares of its thickness) the root lies in the hair below, where it starts in a point
  round   1: the points p are (degrees, out, up) in head radii from the middle of the skull, not flat ones: for hair that hangs to one line
  plait   number of crossings: the lock is a plait (needs res = points of its path, and three rings for each crossing)
  down    more points after p, as in `round`: hair that falls on below the head, before or behind the shoulders
  open    0..1: its root lies open at the hairline (hair combed back), so it is not dark like a root under other hair
  last    masses like `masses`, but laid after everything else: what was there before keeps its shape to the last curl
  sway    how much of a lock hangs loose and swings (1; more for short hair that should move); also for a single mass: 0 holds it on the head, as under the peak of a cap
  LOCK    wave=(sideways swing, number of waves), curl=(degrees outwards, degrees sideways, share of the length where it starts), taper, thick, splay (locks part towards
          the tip), jit (messiness: length, direction), lift"""
import bpy, numpy as np
from mathutils import Vector
from mathutils.bvhtree import BVHTree
from . import groom_sheet, strand
TAU = 2 * np.pi
sm = lambda t: (lambda t: t * t * (3 - 2 * t))(np.clip(t, 0, 1))
LOCK = dict(n=3, w=.6, thick=.50, wave=(.08, 1.1), curl=(60, 35, .60), taper=1.1, splay=.55, jit=.09, over=.50, part=(.30, .62), lift=0., rings=13, sides=6, side=3, lobes=3, groove=.45, twist=0., root=.35, tone=0., low=.012, tip=2., grow=.30, shrink=0., ride=0, open=0., roll=0., fine=0, calm=0, sink=0., peel=0)
srgb = lambda h: np.array([(lambda c: c / 12.92 if c <= .04045 else ((c + .055) / 1.055) ** 2.4)(int(h[i:i + 2], 16) / 255) for i in (1, 3, 5)])
unit = lambda v: v / np.maximum(np.linalg.norm(v, axis=-1, keepdims=True), 1e-9)


def catmull(P, n):
    """through all points, even speed; (n, k)"""
    P = np.asarray(P, float); Q = np.vstack([2 * P[0] - P[1], P, 2 * P[-1] - P[-2]]); s = np.linspace(0, len(P) - 1 - 1e-6, max(n * 3, 60)); i = s.astype(int); t = (s - i)[:, None]; a, b, c, d = Q[i], Q[i + 1], Q[i + 2], Q[i + 3]
    C = .5 * (2 * b + (c - a) * t + (2 * a - 5 * b + 4 * c - d) * t ** 2 + (3 * b - a - 3 * c + d) * t ** 3); return even(C, n)


def even(C, n):
    L = np.r_[0, np.cumsum(np.linalg.norm(np.diff(C, axis=0), axis=1))]; return np.stack([np.interp(np.linspace(0, L[-1], n), L, C[:, k]) for k in range(C.shape[1])], 1)


class Head:
    """smooth scalp in map coordinates, measured by rays from the middle of the skull (metres, Blender axes: front = -y)"""
    def __init__(self, V, F, centre, n=49, span=1.75):
        self.c = np.asarray(centre, float); self.tree = BVHTree.FromPolygons([tuple(v) for v in V], F); self.n, self.span = n, span; g = np.linspace(-span, span, n); X, Y = np.meshgrid(g, g, indexing='ij'); D = self.dir(X, Y); R = np.full((n, n), np.nan)
        for i in range(n):
            for j in range(n):
                h = self.tree.ray_cast(Vector(self.c), Vector(D[i, j]), .6); R[i, j] = h[3] if h[0] is not None else np.nan
        ok = np.isfinite(R); k = np.where(ok, R, 0.); w = ok.astype(float); low = np.nanpercentile(R, 5)
        for it in range(400):                              # holes (a trimmed skull) close like a soap film
            q = np.pad(k, 1, mode='edge'); m = np.pad(w, 1, mode='edge'); s = lambda a: a[:-2, 1:-1] + a[2:, 1:-1] + a[1:-1, :-2] + a[1:-1, 2:]; u = np.where(s(m) > 0, s(q * m) / np.maximum(s(m), 1e-9), 0); k = np.where(ok, k, u); w = np.where(ok | (s(m) > 0), 1., 0)
        for _ in range(3): q = np.pad(k, 1, mode='edge'); med = np.median([q[1 + a:n + 1 + a, 1 + b:n + 1 + b] for a in (-1, 0, 1) for b in (-1, 0, 1)], 0); k = np.where(k > med * 1.03, med, k)      # ears
        for _ in range(4): q = np.pad(k, 1, mode='edge'); k = .5 * k + .125 * (q[:-2, 1:-1] + q[2:, 1:-1] + q[1:-1, :-2] + q[1:-1, 2:])
        self.R = k; self.hr = float(np.mean(k[np.hypot(X, Y) < 1])); self.X, self.Y = X, Y

    @staticmethod
    def dir(X, Y): r = np.hypot(X, Y); a = r * np.pi / 2; k = np.sinc(r / 2) * np.pi / 2; return np.stack([k * X, -k * Y, np.cos(a)], -1)

    def r(self, X, Y):
        f = lambda t: np.clip((np.asarray(t, float) + self.span) / (2 * self.span) * (self.n - 1), 0, self.n - 1.001); x, y = f(X), f(Y); i, j = x.astype(int), y.astype(int); a, b = x - i, y - j; R = self.R; return (R[i, j] * (1 - a) + R[i + 1, j] * a) * (1 - b) + (R[i, j + 1] * (1 - a) + R[i + 1, j + 1] * a) * b

    def at(self, P): P = np.asarray(P, float); return self.c + self.dir(P[..., 0], P[..., 1]) * (self.r(P[..., 0], P[..., 1]) + P[..., 2] * self.hr)[..., None]

    def out(self, W, low):
        """push points out of the head; low = least height (metres)"""
        d = W - self.c; r = np.linalg.norm(d, axis=1); d = d / r[:, None]; th = np.arccos(np.clip(d[:, 2], -1, 1)) / (np.pi / 2); s = np.maximum(np.hypot(d[:, 0], d[:, 1]), 1e-9); X, Y = th * d[:, 0] / s, -th * d[:, 1] / s; m = self.r(X, Y) + low; inside = (th < 1.7) & (r < m); return np.where(inside[:, None], self.c + d * m[:, None], W)


def inside(P, poly):
    x, y = P; a = np.asarray(poly, float); b = np.roll(a, -1, 0); c = (a[:, 1] > y) != (b[:, 1] > y); k = a[:, 0] + (y - a[:, 1]) / np.where(np.abs(b[:, 1] - a[:, 1]) < 1e-9, 1e-9, b[:, 1] - a[:, 1]) * (b[:, 0] - a[:, 0]); return (np.sum(c & (x < k)) % 2) == 1


def flat(d): th = np.arccos(np.clip(d[2], -1, 1)) / (np.pi / 2); s = max(np.hypot(d[0], d[1]), 1e-9); return th * d[0] / s, -th * d[1] / s


def reach(A, c, q):
    """from c along q to the outline A"""
    e = np.roll(A, -1, 0) - A; den = q[0] * e[:, 1] - q[1] * e[:, 0]; den = np.where(np.abs(den) < 1e-9, 1e-9, den); w = A - c; s = (w[:, 0] * e[:, 1] - w[:, 1] * e[:, 0]) / den; u = (w[:, 0] * q[1] - w[:, 1] * q[0]) / den; return s[(s > 0) & (u >= -1e-6) & (u <= 1 + 1e-6)].max()


class Style:
    """table -> masses (curves in metres with numbers)"""
    def __init__(self, D):
        self.D = D; self.rng = np.random.default_rng(D.get('seed', 1)); self.base = {**LOCK, **D.get('lock', {})}

    def row(self, g, i, k):
        """rows: masses round the whorl. az=(from, to) degrees, 0 = front, 90 = his left; count; r=(root, tip) in shares of the way from the whorl to the hairline (1 = hairline);
        h = heights at a third, two thirds and the tip; start = height of the root (below 0: the lock rises out of the cap); swirl = degrees the mass turns round the whorl; sym=1: left and right turn against each other;
        skip = numbers of masses that are left out, all others stay as they are; trim = {number: share of its length}, late = {number: share of the way where its root begins}, wide = {number: factor on its width}, sway = {number: degrees added to its swirl}, drop = {number: taken off its height}, alone = numbers that lose their side locks; the dice of all others stay"""
        rng = self.rng; A = np.asarray(self.D['cap'], float); c = np.array(self.D.get('whorl', (0, -.15)), float); j = g.get('jit', self.base['jit']); st = (g['az'][1] - g['az'][0]) / g['count']; a0 = g['az'][0] + st * (k + .5 + (0 if g.get('even') else rng.uniform(-.25, .25))); side = np.sign(np.sin(np.radians(a0))) or 1; sw = g.get('swirl', 0) * (side if g.get('sym', 1) else 1) + g.get('sway', {}).get(str(k), 0) + rng.normal(0, 60 * j); t = np.array([0, .33, .66, 1.]); a = np.radians(a0 + sw * t); d = np.stack([np.sin(a), np.cos(a)], 1); r = g['r'][0] + (g['r'][1] * rng.uniform(1 - j * .7, 1 + j * .7) - g['r'][0]) * t; r = r + (0 if g.get('even') else rng.uniform(-.3, .3) * (g['r'][1] - g['r'][0]) * .3); r = r[0] + (r - r[0]) * g.get('trim', {}).get(str(k), 1.); r = r[-1] + (r - r[-1]) * (1 - g.get('late', {}).get(str(k), 0.))
        F = np.array([reach(A, c, q) for q in d]); p = np.c_[c + d * (F * r)[:, None], np.array([g.get('start', .03), *g['h']]) * np.r_[1, rng.uniform(1 - j, 1 + j) * np.ones(3)] - g.get('drop', {}).get(str(k), 0.)]; hook = side * g.get('hook', 1) * (1 if rng.random() > g.get('mix', .25) else -1); return {**self.base, **{x: v for x, v in g.items() if x in LOCK}, **({'w': g.get('w', self.base['w']) * g['wide'][str(k)]} if str(k) in g.get('wide', {}) else {}), 'p': p, 'hand': rng.random(), 'hook': hook, 'layer': i, 'gone': k in g.get('skip', ()), 'alone': k in g.get('alone', ())}

    def masses(self):
        rng = self.rng; M = [self.row(g, i, k) for i, g in enumerate(self.D.get('rows', [])) for k in range(g['count'])]
        cut, less = self.D.get('without', ()), self.D.get('short', {})          # for a style that starts from another one: numbers of `masses` that are gone (burnt off, shaved) and {number or 'all': share of the length that is left}
        for i, g in enumerate(self.D.get('masses', [])):
            if i in cut: rng.random(); continue
            k = less.get(str(i), less.get('all', 1)); g = g if k == 1 else {**g, 'p': [[float(np.interp(u, np.linspace(0, 1, len(g['p'])), c)) for c in zip(*g['p'])] for u in np.linspace(0, k, len(g['p']))]}
            q = {**self.base, **g, 'p': np.asarray(g['p'], float), 'hand': g.get('phase', rng.random())}; M.append(q)
            if g.get('m'): r = dict(q); p = q['p'].copy() * [-1, 1, 1]; j = self.D.get('asym', .05); p[:, :2] += rng.normal(0, j, 2) * .5 + np.linspace(0, 1, len(p))[:, None] * rng.normal(0, j, 2) * 1.5; p[:, 2] *= rng.uniform(1 - 2 * j, 1 + 2 * j); r.update(p=p, hook=-q.get('hook', 1), hand=rng.random()); M.append(r)
        own = list(M); f = self.D.get('fill')
        g = self.D.get('coils')
        if g:                                              # coils: count curls spread evenly from the whorl to `to` shares of the hairline, each a flat snail; size = half its width, turns, h = (rim, middle), mix = share that turns the other way, rim = height at the hairline as share of that on top
            A = np.asarray(self.D['cap'], float); c = np.array(self.D.get('whorl', (0, -.15)), float); b = {**self.base, **{k: v for k, v in g.items() if k in LOCK}}; j = b['jit']
            for k in range(g['count']):
                e = k * 2.39996 + rng.normal(0, j); d = np.array([np.sin(e), np.cos(e)]); o = c + d * reach(A, c, d) * np.sqrt((k + .4) / g['count']) * g.get('to', 1.); R = g['size'] * rng.uniform(1 - j, 1 + j); x = np.linspace(0, 1, 9); y = rng.uniform(0, TAU) + TAU * g['turns'] * rng.uniform(1 - j, 1 + j) * x * (1 if rng.random() > g.get('mix', .4) else -1); q = R * (1 - g.get('close', .72) * x ** 1.2); z = (g['h'][0] + (g['h'][1] - g['h'][0]) * x) * rng.uniform(1 - j, 1 + j) * (1 - (1 - g.get('rim', 1.)) * sm((k / g['count'] - .35) / .65)); M.append({**b, 'p': np.c_[o + np.stack([np.sin(y), np.cos(y)], 1) * q[:, None], z], 'hand': rng.random(), 'hook': 1})
        for f in ([f] if isinstance(f, dict) else f or []):
            A = np.asarray(f['area'], float); lo, hi = A.min(0), A.max(0); roots = [m['p'][0, :2] for m in own] if f.get('keep', 1) else []; made = 0
            for _ in range(4000):
                if made >= f['n']: break
                x = rng.uniform(lo, hi)
                if not inside(x, A) or roots and min(np.hypot(*(x - r)) for r in roots) < f['gap']: continue
                roots.append(x); made += 1; d = np.array([np.hypot(*(x - m['p'][0, :2])) for m in own]); i = np.argsort(d)[:3]; w = 1 / (d[i] + .04) ** 2; w /= w.sum(); C = [catmull(own[k]['p'], 5) for k in i]; p = sum(a * (c - [*c[0, :2], 0]) for a, c in zip(w, C)); a = rng.normal(0, f.get('turn', self.base['jit'])); p[:, :2] = p[:, :2] @ np.array([[np.cos(a), np.sin(a)], [-np.sin(a), np.cos(a)]]); p[:, :2] *= f.get('len', 1.) * rng.uniform(1 - self.base['jit'], 1 + self.base['jit']); p[:, 2] = p[:, 2] * f.get('h', .8); p[:, :2] += x
                near = own[i[0]]; M.append({**near, **{k: v for k, v in f.items() if k in LOCK}, 'p': p, 'hand': rng.random(), 'fill': 1})
        return M


class Free:
    """stands in for the head where hair hangs free (a ponytail): outwards = away from the middle of the bundle, nothing to collide with"""
    def __init__(self, c, hr): self.c, self.hr = np.asarray(c, float), hr
    def out(self, W, low): return W


def tail(H, g, rng, base):
    """a bundle: p = path [(left, back, up)] in head radii from the middle of the head, r = radius along it, count masses round it (and `core` share of them inside), turn = degrees the bundle twists; uneven = share by which single masses may lie further inside, so that the outline is no smooth tube"""
    C = even(catmull(np.array(g['p'], float) * H.hr + H.c * 0, 40), 40); T = unit(np.gradient(C, axis=0)); A = unit(np.array([1., 0, 0]) - T * T[:, :1]); B = np.cross(T, A); t = np.linspace(0, 1, 40); r = np.interp(t, np.linspace(0, 1, len(g['r'])), g['r']) * H.hr; M = []; F = Free(H.c + C[14:].mean(0) + [0, 0, -.2 * H.hr], H.hr); n = g['count']; inner = int(n * g.get('inside', .25))
    for k in range(n):
        q = .35 if k < inner else 1.; a = TAU * (k / max(inner, 1) if k < inner else (k - inner) / (n - inner)) + rng.normal(0, .15) + np.radians(g.get('turn', 40)) * t; e = rng.uniform(1 - 2 * base['jit'], 1.); q *= 1 - (rng.uniform(0, g['uneven']) if g.get('uneven') else 0); P = H.c + C + (A * np.cos(a)[:, None] + B * np.sin(a)[:, None]) * (r * q)[:, None]; P = even(P[:max(int(40 * e), 8)], 24)
        M.append({**base, **{x: v for x, v in g.items() if x in LOCK}, 'xyz': P, 'H': F, 'hand': rng.random(), 'hook': 1 if np.cos(a[-1]) * (-1) ** k > 0 else -1, 'tail': 1, 'still': g.get('still', 0)})
    return M


def curve(H, m, n=48):
    if 'xyz' in m: return even(m['xyz'], n)
    P = catmull(m['p'], 24); return even(H.at(P), n)


def frames(H, P):
    T = unit(np.gradient(P, axis=0)); N = unit(P - H.c); N = unit(N - (N * T).sum(1, keepdims=True) * T)
    for i in range(1, len(P)):                             # where the lock stands straight off the head the outward direction is no guide
        q = N[i - 1] - (N[i - 1] @ T[i]) * T[i]; q /= max(np.linalg.norm(q), 1e-9); k = np.clip(1.6 - 1.8 * abs(unit(P[i] - H.c) @ T[i]), 0, 1) * .5; v = N[i] * k + q * (1 - k); v -= (v @ T[i]) * T[i]; N[i] = v / max(np.linalg.norm(v), 1e-9)
    return T, N, np.cross(T, N)


def locks(H, m, rng):
    """one mass -> its locks: a full, grooved body that rises, arcs over and ends in one curled point, and n - 1 narrower locks that leave it on the way (part) and curl on their own"""
    P = curve(H, m, m.get('res', 48))
    if m.get('fit'):                                       # fit=(half width, half depth, height over the centre) in metres: the masses stay inside, only their curled ends leave it
        d = P - H.c; k = np.linalg.norm(d / np.where(d[:, 2:] > 0, np.array([m['fit']]), np.array([[m['fit'][0], m['fit'][1], 9.]])), axis=1); P = H.c + d * (np.where(k > .8, .8 + .2 * np.tanh((k - .8) / .3), k) / np.maximum(k, 1e-6))[:, None]
    for _ in range(int(m['calm'])):                        # corners in the path become curves; its ends stay
        q = np.vstack([2 * P[0] - P[6:0:-1], P, 2 * P[-1] - P[-2:-8:-1]]); P = np.stack([np.convolve(q[:, c], np.hanning(15)[1:-1] / np.hanning(15).sum(), 'valid') for c in range(3)], 1)
    T, N, B = frames(H, P); L = np.linalg.norm(np.diff(P, axis=0), axis=1).sum(); n = max(int(m['n']), 1); W = m['w'] * H.hr; t = np.linspace(0, 1, len(P)); out = []; hook = m.get('hook', 1); amp, freq = m['wave']; co, cs, c0 = m['curl']; env = sm(t / .3); ph = TAU * (freq * t + m['hand'])
    P = P + B * (amp * H.hr * env * np.sin(ph))[:, None] + N * (amp * .6 * H.hr * env * np.sin(ph + 1.6) + m['lift'] * H.hr * t ** 2)[:, None]; T, N, B = frames(H, P); full = lambda x: np.sqrt(np.clip(x / .06, 0, 1)) * (m['root'] + (1 - m['root']) * sm(x / m['grow'])) * (1 - m['shrink'] * x) * (1 - x ** m['tip']) ** m['taper']; sd = rng.permutation([-1, 1]); grown = lambda x: 1 if not m['sink'] else sm((x + .015) / .24) ** .8      # sink: the lock rises out of the hair below in a point, no blunt start lies on top
    P = P - N * (m['sink'] * W * m['thick'] * (1 - sm(t / .24)))[:, None]
    for j in range(n):
        if j == 0: Q, w, th, e = P, W * full(t) * grown(t) + .0004, m['thick'] * (1 + .6 * sm((t - .55) / .45)), 1.       # towards the point it gathers to a round strand
        else:                                              # starts inside the body at t0, comes to its edge, leaves it
            s = sd[j % 2] * rng.uniform(.75, 1.05); t0 = rng.uniform(*m['part']) - .06 * (j > 2); e = rng.uniform(1 - 1.2 * m['jit'], 1 + m['jit'] * .4); k = np.linspace(max(t0 - .28, 0), min(e, 1), len(P)); g = lambda a: np.stack([np.interp(k, t, a[:, i]) for i in range(3)], 1); x = t; f = W * full(np.minimum(k, .72)); w = W * m['over'] * rng.uniform(.8, 1.2) * (np.clip(x / .62, 0, 1) ** 1.5 if m['peel'] else sm((x + .04) / .34)) * (1 - x ** m['tip']) ** m['taper'] + .0004; th = m['thick'] * 1.15
            Q = g(P) + g(B) * (s * (f * (.16 + .22 * sm(x / .45)) + W * m['splay'] * sm((x - .4) / .6)))[:, None] + g(N) * (f * m['thick'] * (.52 if m['peel'] else rng.uniform(.18, .50) * sm(x / .4)))[:, None]
        flip = 1 if j == 0 else (1 if rng.random() < .55 else -1) * np.sign(s) * hook
        Q = bend(H, Q, np.radians(co * rng.uniform(.75, 1.25)), np.radians(cs * hook * flip * rng.uniform(.6, 1.4)), min(c0 + rng.uniform(-.06, .06), .92)); lb = m['lobes'] if j == 0 else 1
        out.append(dict(P=H.out(Q, m['low'] * H.hr) if m.get('hug', 1) else Q, w=w, th=w * th, panel=int(rng.integers(6)), tone=rng.normal(0, 1) * (1 if j == 0 else .8) + m['tone'] + .25 * (j > 0), mass=m['id'], rings=m['rings'] if j == 0 else round(m['rings'] * .7), sides=m['sides'] if j == 0 else m['side'], lobes=lb, fly=j, groove=m['groove'], twist=m['twist'] * rng.uniform(-1, 1), len=L * e, m=m))
        if j == 0: body = out[-1]['P']
    if m['ride']: T, N, B = frames(H, body)
    for j in range(m['ride']):                             # fine strands that lie on the lock and run together into its point
        s = (1 if j % 2 else -1) * rng.uniform(.24, .36); k = t * rng.uniform(.86, .97); g = lambda a: np.stack([np.interp(k, t, a[:, i]) for i in range(3)], 1); w = W * rng.uniform(.42, .56) * np.interp(t, [0, .3, .65, 1], [.4 * (not m['sink']), 1, .85, .12]) + .0004
        Q = g(body) + g(B) * (s * W * np.interp(t, [0, .3, .65, 1], [.4, 1, .95, .45]))[:, None] + g(N) * (W * m['thick'] * np.interp(t, [0, .13, .3, .75, 1], [-.5, .25, .62, .55, .3]))[:, None]; out.append(dict(P=Q, w=w, th=w * m['thick'] * 1.3, panel=int(rng.integers(6)), tone=rng.normal(0, .8) + m['tone'] + .35, mass=m['id'], rings=round(m['rings'] * .7), sides=2, lobes=1, fly=1, groove=0, twist=0., len=L * .9, m=m))
    return out


def bend(H, P, a, b, c0):
    """the last part curls: a outwards (away from the head), b sideways, tighter towards the tip"""
    T, N, B = frames(H, P); n = len(P); k = max(int(c0 * n), 2); st = np.linalg.norm(np.diff(P, axis=0), axis=1); t, nn, bb = T[k].copy(), N[k].copy(), B[k].copy(); Q = P.copy(); m = n - k; g = np.linspace(.35, 1.65, m); g /= g.sum()
    for i in range(k + 1, n):
        own = T[i] - T[i - 1]; t = t + own * max(1 - 2 * (i - k) / m, 0) * .8; t /= np.linalg.norm(t); da, db = a * g[i - k], b * g[i - k]; t = t + nn * da + bb * db; t /= np.linalg.norm(t); nn = nn - (nn @ t) * t; nn /= np.linalg.norm(nn); bb = np.cross(t, nn); Q[i] = Q[i - 1] + t * st[i - 1]
    return Q


def rings_of(P, w, k):
    """k of the points, denser where the lock bends and at the pointed end"""
    T = unit(np.gradient(P, axis=0)); c = np.r_[0, np.degrees(np.arccos(np.clip((T[1:] * T[:-1]).sum(1), -1, 1)))]; d = .6 / len(P) + c / max(c.sum(), 20.) * 1.5; s = np.cumsum(d); s = (s - s[0]) / (s[-1] - s[0]); i = np.interp(np.linspace(0, 1, k), s, np.arange(len(P)))
    if k > 7: i[1] = min(i[1], .05 * len(P))              # the round start
    return i


def tube(H, l, sides=None, rings=None):
    """a lock as mesh: a round rope, open below where it lies on others, closed below from the middle to the tip, ending in a point. Returns V, N, UV, faces, t per vertex, flow"""
    k = rings or l['rings']; sd = sides or l['sides']; plait = 0 if rings else l.get('m', {}).get('plait', 0); i = rings_of(l['P'], l['w'], k) if not plait else np.linspace(0, len(l['P']) - 1, k); I = np.arange(len(l['P'])); g = lambda a: np.stack([np.interp(i, I, a[:, c]) for c in range(a.shape[1])], 1) if a.ndim == 2 else np.interp(i, I, a); T, N, B = frames(H, l['P']); P, N, w, th = g(l['P']), g(N), g(l['w']), g(l['th']); T = unit(g(T)); tw = np.radians(l['twist']) * np.linspace(0, 1, k); N = unit(N - (N * T).sum(1, keepdims=True) * T); B = np.cross(T, N); N, B = N * np.cos(tw)[:, None] + B * np.sin(tw)[:, None], B * np.cos(tw)[:, None] - N * np.sin(tw)[:, None]
    ro = l.get('m', {}).get('roll', 0.); a = np.linspace(np.pi + ro, -ro, sd + 1); lb = l.get('lobes', 1); dip = (np.cos(np.linspace(0, TAU * lb, sd + 1)) * .5 + .5) * (np.sin(a) > .05) if lb > 1 and sd >= 2 * lb else np.zeros(sd + 1); X, Z = np.cos(a), np.sin(a) * (1 - l.get('dip', .16) * dip); m = sd + 1; slope = -np.gradient(w, axis=0) / np.maximum(np.linalg.norm(np.gradient(P, axis=0), axis=1), 1e-6) * .5; V = (P[:, None] + B[:, None] * (X[None, :, None] * w[:, None, None] / 2) + N[:, None] * ((Z[None, :, None] - .30) * th[:, None, None])).reshape(-1, 3); ang = np.stack([X, Z * .95 + .12], 1); NN = unit(B[:, None] * ang[None, :, :1] + N[:, None] * ang[None, :, 1:] + T[:, None] * np.clip(slope, -.3, .6)[:, None, None]).reshape(-1, 3)
    v = i / (len(I) - 1); knot = np.abs(np.sin(np.pi * plait * v)) if plait else np.ones(k)
    if plait: V = V.reshape(k, m, 3); V = (P[:, None] + (V - P[:, None]) * (.66 + .34 * knot)[:, None, None] - T[:, None] * (np.abs(X)[None] * (w * .55 * (1 - v ** 8))[:, None])[..., None]).reshape(-1, 3)      # a plait: it swells between two crossings, and each ring is a chevron
    fine = l.get('m', {}).get('fine'); two = 2 + l['panel'] % 2; x0, x1 = (groom_sheet.PANELS[f'lock{two}'][0], groom_sheet.PANELS[f'lock{two + 1}'][1]) if fine else groom_sheet.PANELS[f"lock{l['panel']}"][:2]; e = .006; u = x0 + e + (x1 - x0 - 2 * e) * (.5 + X * .5 if not ro else np.linspace(0, 1, sd + 1)); UV = np.stack(np.broadcast_arrays(u[None], (v * .93 + .01)[:, None]), -1).reshape(-1, 2); F = [(r * m + q, r * m + q + 1, (r + 1) * m + q + 1, (r + 1) * m + q) for r in range(k - 1) for q in range(m - 1)]; tv, fl = np.repeat(v, m), np.repeat(T, m, 0)
    if l.get('closed', 1):
        r0 = 0; q = np.array([r * m + c for r in range(r0, k) for c in (0, sd)]); n0 = len(V); V = np.vstack([V, V[q]]); NN = np.vstack([NN, np.repeat(-N[r0:], 2, 0)]); UV = np.vstack([UV, UV[q]]); tv = np.r_[tv, np.maximum(tv[q], .35)]; fl = np.vstack([fl, fl[q]]); F += [(n0 + 2 * r + 1, n0 + 2 * r, n0 + 2 * r + 2, n0 + 2 * r + 3) for r in range(k - r0 - 1)]
    q = np.tile(1 - l.get('groove', 0) * np.where(np.sin(a) > .05, dip, .8), k) * 1.; q = q + (1 - q) * np.repeat(sm((v - .75) / .25), m); q = q * np.repeat(.45 + .55 * knot, m); l['dark'] = np.r_[q, np.full(len(V) - len(q), 1.)]      # the underside of a raised lock is in shadow anyway: painted dark as well it was a black hole
    return V, NN, UV, F, tv, fl


def card(P, N, w, panel, arch=.22, cols=2, fan=.7):
    """a strip of strands: k points, cols+1 across, slightly arched"""
    T = unit(np.gradient(P, axis=0)); N = unit(N - (N * T).sum(1, keepdims=True) * T); B = np.cross(T, N); k = len(P); x = np.linspace(-1, 1, cols + 1); V = (P[:, None] + B[:, None] * x[None, :, None] * w[:, None, None] / 2 + N[:, None] * ((1 - x ** 2)[None, :, None] * w[:, None, None] * arch)).reshape(-1, 3); NN = unit(N[:, None] + B[:, None] * x[None, :, None] * fan).reshape(-1, 3); m = cols + 1; x0, x1, v0, v1 = groom_sheet.PANELS[panel]; t = np.linspace(0, 1, k); UV = np.stack(np.broadcast_arrays((x0 + (x1 - x0) * (.5 + x * .48))[None], (v0 + (v1 - v0) * (.01 + .98 * t))[:, None]), -1).reshape(-1, 2); F = [(r * m + q, r * m + q + 1, (r + 1) * m + q + 1, (r + 1) * m + q) for r in range(k - 1) for q in range(cols)]; return V, NN, UV, F, np.repeat(t, m), np.repeat(T, m, 0)


class Mesh:
    def __init__(self): self.V, self.N, self.UV, self.F, self.C, self.D, self.S, self.X, self.K = [], [], [], [], [], [], [], [], []; self.at = 0; self.rim = []
    def add(self, V, N, UV, F, col, flow, sway=None, mass=-1, keep=0., rim=0): self.rim += [rim] * len(F); self.K.append(np.full(len(V), keep)); self.V.append(V); self.N.append(N); self.UV.append(UV); self.F += [tuple(i + self.at for i in f) for f in F]; self.C.append(col); self.D.append(flow); self.S.append(np.zeros(len(V)) if sway is None else sway); self.X.append(np.full(len(V), mass)); self.at += len(V)
    def all(self): return [np.concatenate(a) for a in (self.V, self.N, self.UV, self.C, self.D, self.S, self.X, self.K)] + [self.F]


def tint(D, t, tone, shade=1.):
    """root darker, tip lighter, every lock its own shade"""
    c = [srgb(x) for x in D['tone']]; s = np.clip(t, 0, 1)[:, None]; a, b = D.get('steps', (.38, .95)); k = np.where(s < a, c[0] + (c[1] - c[0]) * sm(s / a), c[1] + (c[2] - c[1]) * sm((s - a) / (b - a))); return k * (1 + D.get('vary', .10) * np.clip(tone, -2, 2)) * shade


def bare(D, F, c, Q, g, rim):
    """bald=(share, half width in degrees): no cap inside that share of the way from the whorl to the hairline, nor over the forehead"""
    if not D.get('bald'): return F
    b, a = D['bald']; q = lambda f: (lambda x: (x[1] < a) or x[0])((max([0 if i == 0 else g[min((i - 1) // rim, len(g) - 1)] for i in f]) < b + 1e-6, abs(np.degrees(np.arctan2(*np.mean([Q[min(i, len(Q) - 1)] - c for i in f], 0)))))); return [f for f in F if not q(f)]


def cap(H, D, M, rim=36, rows=6):
    """dark skin of hair under the locks: no scalp ever shows; its edge dives into the head"""
    A = np.asarray(D['cap'], float); c = np.array(D.get('whorl', (0, -.15)) if rim > 12 else D.get('crown', D.get('whorl', (0, -.15))));  a = np.linspace(0, TAU, rim, endpoint=False); d = np.stack([np.sin(a), np.cos(a)], 1)
    far = [reach(A, c, q) for q in d]
    far = np.array(far) * (D.get('cap_in', .90) if D.get('onskin') and rim > 12 else 1.); rows = D.get('cap_rows', rows) if rows > 3 else rows; g = np.linspace(D['bald'][0], 1, rows) if D.get('bald') else np.linspace(0, 1, rows + 1)[1:]; rows = len(g); q_ = D.get('cap_h', [.05, .035, -.02]); h = np.interp(g, [g[0] if D.get('bald') else 0, .8, 1], q_); P = np.concatenate([[[*c, .05]], *[np.c_[c + d * (far * k)[:, None], np.full(rim, z)] for k, z in zip(g, h)]]); V = H.at(P); N = unit(V - H.c); ear = np.array([(lambda h: h[0] is not None and h[3] > np.linalg.norm(v - H.c) * 1.07)(H.tree.ray_cast(Vector(H.c), Vector(n), .6)) for v, n in zip(V, N)]); V = V - N * (ear * .09 * H.hr)[:, None]
    if D.get('onskin'):                                                                                   # the real skin may lie above the smooth head: an edge that dives into it is cut as a zigzag, so this one lies on it
        for i, n in enumerate(N):
            q = H.tree.ray_cast(Vector(H.c), Vector(n), .6); r = np.linalg.norm(V[i] - H.c); z = [.05, *np.repeat(h, rim)][i] * H.hr
            if not ear[i] and q[0] is not None: d = q[3] + max(z, .012 * H.hr); V[i] = H.c + n * (d if i > (rows - 2) * rim else max(r, d))      # the last two rings follow it both ways
    x0, x1, _, _ = groom_sheet.PANELS['lock2']
    UV = np.array([[x0 + .06, .02]] + [[x0 + .02 + (x1 - x0 - .04) * abs(((i * 3 / rim) % 2) - 1), .04 + .5 * k] for k in g for i in range(rim)]); F = [(0, 1 + i, 1 + (i + 1) % rim) for i in range(rim)] + [(1 + r * rim + i, 1 + (r + 1) * rim + i, 1 + (r + 1) * rim + (i + 1) % rim, 1 + r * rim + (i + 1) % rim) for r in range(rows - 1) for i in range(rim)]; fl = np.vstack([[[0, -1, 0]], *[unit(H.at(np.c_[c + d * (far * min(k + .05, 1.))[:, None], np.full(rim, .03)]) - H.at(np.c_[c + d * (far * (k - .05))[:, None], np.full(rim, .03)])) for k in g]]); F = bare(D, F, c, P[:, :2], g, rim); col = np.tile(srgb(D['tone'][0]) * D.get('under', .75), (len(V), 1)); M.add(V, N, UV, F, col, fl)
    return c, d, far


def shell(H, D, M, near, rim, rows, share=1., out=1.12):
    """distance model: one closed skin over the finished hair. near = (V, F, C) of the near model; every point looks from outside for the hair and takes its height and colour.
    share < 1: the skin lies that deep between head and hair (fills the gaps under few locks)"""
    V, F, C = near[:3]; T = BVHTree.FromPolygons([tuple(v) for v in V], F); A = np.asarray(D['cap'], float); c = np.array(D.get('crown', D.get('whorl', (0, -.15))), float); a = np.linspace(0, TAU, rim, endpoint=False); d = np.stack([np.sin(a), np.cos(a)], 1); far = np.array([reach(A, c, q) for q in d]); back = out + (D.get('far_front', 1.1) - out) * np.clip((d[:, 1] - .2) / .5, 0, 1); rng = np.random.default_rng(1); P, K = [], []
    def base(q):                                           # the real skin may lie above the smooth head
        s = float(H.r(*q)); h = H.tree.ray_cast(Vector(H.c), Vector(H.dir(*q)), .6) if D.get('onskin') else (None,); return s if h[0] is None or h[3] > 1.09 * s else max(s, h[3] + .012 * H.hr)
    def look(q, w):
        R, col = [], []
        for x in [q, *(q + rng.normal(0, w, (14, 2)))]:
            u = H.dir(*x); h = T.ray_cast(Vector(H.c + u * H.hr * 4), Vector(-u), H.hr * 4)
            if h[0] is not None: R.append(H.hr * 4 - h[3]); col.append(C[list(F[h[2]])].mean(0))
        s = base(q); return (s, C.mean(0)) if len(R) < 4 else (max(s, np.percentile(R, 55)), np.mean(col, 0))
    g = np.linspace(0, 1, rows + 1)[1:]; Q = np.vstack([c[None], *[c + d * (far * back * k)[:, None] for k in g]]); w = .5 / rows
    for i, q in enumerate(Q): r, col = look(q, w); s = base(q); edge = i > (rows - 1) * rim; j = (i - 1) // rim - rows; r = min(r, s + {-1: .07, -2: .30, -3: .46}.get(j, 9.) * H.hr) if share == 1 and i and d[(i - 1) % rim, 1] > .3 else r; r = max(r, s + .06 * H.hr) if share == 1 and i and j >= -2 else r; r = s + (r - s) * share * (.35 if edge and share < 1 else 1); P.append(H.c + H.dir(*q) * (r if not edge or share == 1 else s)); K.append(col)
    P, K = np.array(P), np.array(K); K = K * np.r_[.8, np.where((np.tile(np.arange(rim), rows) + np.repeat(np.arange(rows) // 2, rim)) % 2, 1.12, .62)][:, None] if share == 1 else K; jag = D.get('jag', 0)
    if share == 1 and jag:                                 # tips: every other point of the rim above the edge stands off
        for r in (rows - 2, rows - 1):
            for i in range(rim):
                if (i + r) % 2: k = 1 + r * rim + i; s = float(H.r(*Q[k])); u = unit((P[k] - H.c)[None])[0]; P[k] += u * jag * H.hr * (.4 + .6 * rng.random()) * (0 if r == rows - 1 and d[i, 1] > .5 else 1)
    fc = [(0, 1 + i, 1 + (i + 1) % rim) for i in range(rim)] + [(1 + r * rim + i, 1 + (r + 1) * rim + i, 1 + (r + 1) * rim + (i + 1) % rim, 1 + r * rim + (i + 1) % rim) for r in range(rows - 1) for i in range(rim)]
    if share == 1: s0 = 1 + (rows - 1) * rim; n0 = len(P); q = np.array([H.at([*(c + (x - c) * .86), .01]) for x in Q[s0:]]); P = np.vstack([P, q]); K = np.vstack([K, K[s0:] * .4]); fc += [(s0 + i, n0 + i, n0 + (i + 1) % rim, s0 + (i + 1) % rim) for i in range(rim)]      # closed below
    fc = bare(D, fc, c, Q, g, rim); N = np.zeros_like(P); [np.add.at(N, list(f), np.cross(P[f[1]] - P[f[0]], P[f[2]] - P[f[0]])) for f in fc]; N = unit(N); N *= np.sign((N * (P - H.c)).sum(1, keepdims=True)); x0, x1, _, _ = groom_sheet.PANELS['lock2']; k = np.r_[0, np.repeat(g, rim), np.full(len(P) - 1 - rows * rim, 1.)]; UV = np.stack([x0 + .02 + (x1 - x0 - .04) * np.abs(((np.r_[0, np.tile(np.arange(rim), rows + 1)][:len(P)] * 3 / rim) % 2) - 1), .04 + .5 * k], 1); fl = unit(P - P[0] - ((P - P[0]) * N).sum(1, keepdims=True) * N + [0, 0, -1e-4]); M.add(P, N, UV, fc, K, fl, keep=1. if share == 1 else .6)
    if share == 1 and len(near) > 3:                       # the real lock ends that leave the skin most, spread over the head: base in the skin, point where the lock has its point
        L = [l for l in near[3] if l['len'] > .3 * H.hr and np.linalg.norm(l['P'][-1] - l['P'][len(l['P']) * 3 // 10]) > .52 * l['len']]
        if not L: return
        tip = np.array([l['P'][-1] for l in L]); rad = np.linalg.norm(tip - H.c, axis=1); S = BVHTree.FromPolygons([tuple(v) for v in P], fc); at = [S.find_nearest(Vector(t)) for t in tip]; off = np.array([h[3] * (1 if (Vector(t) - h[0]).dot(Vector(t - H.c)) > 0 else -1) for h, t in zip(at, tip)]) / H.hr; got = []
        for _ in range(min(D.get('tips', 22), len(L))):
            sc = off + .25 * np.array([l['w'].max() for l in L]) / H.hr + (.9 * np.minimum(np.min([np.linalg.norm(tip - tip[g], axis=1) for g in got], 0) / H.hr, .7) if got else 0); sc[got] = -9; got.append(int(np.argmax(sc)))
        for g in got:
            l = L[g]; m = len(l['P']); j = int(m * .30); b, e, t = l['P'][j], l['P'][int(m * .8)], l['P'][-1]; n = unit((b - H.c)[None])[0]; ax = unit((t - b)[None])[0]; a_ = unit(np.cross(n, ax)[None])[0]; h = S.find_nearest(Vector(b)); b = np.array(h[0]) - n * .02 * H.hr; w = max(l['w'].max() * 1.5, .34 * H.hr); X = np.array([b + a_ * w * .5, b - a_ * w * .5, l['P'][int(m * .62)] + n * l['w'].max() * .30, t]); col = tint(D, np.array([.25, .25, .5, .9]), l['tone']); M.add(X, unit(np.array([n + a_ * .6, n - a_ * .6, n, n])), np.stack([x0 + (x1 - x0) * np.array([.2, .8, .5, .5]), np.array([.35, .35, .6, .95])], 1), [(0, 2, 3), (2, 1, 3), (0, 1, 2)], col, np.tile(ax, (4, 1)), keep=.8)
        return
    for _ in range(D.get('spikes', 0) if share == 1 else 0):   # loose ends that break the outline, three triangles each
        q = np.array([np.sin(t := rng.uniform(.9, TAU - .9)), np.cos(t)]) * rng.uniform(.45, 1.15); i = np.argmin(((Q - c - q) ** 2).sum(1)); b, n = P[i], N[i]; a_ = unit(np.cross(n, [0, 0, 1.])[None])[0]; dn = np.cross(a_, n); dn = dn * -np.sign(dn[2] or 1); h = H.hr * rng.uniform(.8, 1.15); B = np.array([b + a_ * h * .20, b - a_ * h * .20, b - dn * h * .30]) - n * h * .07; tip = b + n * h * .34 + dn * h * .42 + a_ * h * rng.uniform(-.25, .25)
        X = np.vstack([B, tip]); y = np.array([.1, .1, .02, .95]); M.add(X, unit(X - X.mean(0) + n * h * .2), np.stack([x0 + (x1 - x0) * np.array([.2, .8, .5, .5]), y], 1), [(0, 1, 3), (1, 2, 3), (2, 0, 3)], np.vstack([K[i]] * 3 + [K[i] * 1.25]), np.tile(unit((tip - b)[None]), (4, 1)), keep=1.)


def brim(H, E):
    """a helmet is short over the brow: what would hang out from under its edge E in front ends there, at the sides and at the nape it may stand off"""
    e = E - H.c; a = np.arctan2(e[:, 0], -e[:, 1]); o = np.argsort(a); a, r = a[o], np.hypot(e[o, 0], e[o, 1]); at = np.linspace(-np.pi, np.pi, 73); wide = np.array([r[np.abs((a - t + np.pi) % (2 * np.pi) - np.pi) < .2].min(initial=9.) for t in at])

    def press(V):
        d = V - H.c; t = np.arctan2(d[:, 0], -d[:, 1]); q = np.maximum(np.hypot(d[:, 0], d[:, 1]), 1e-6); k = (np.interp(t, at, wide) - .010 + .06 * sm((np.abs(np.degrees(t)) - 75) / 45)) / q; V[:, :2] = H.c[:2] + d[:, :2] * np.minimum(1, k)[:, None]; out = k < 1; return np.ones(len(V), bool) if out.mean() > .1 and (np.abs(t[out]) < .7).mean() > .5 else out          # over the brow no stump of a lock is left
    return press


def band(H, held):
    """open headgear (a band, goggles, a sun visor; points and faces) holds the hair down: below it a hair lies between skull and band, beside it it rises again, so that nothing comes through its edge"""
    V, F = np.asarray(held[0], float), held[1]; K = {n: np.array([(1 - a - b, a, b) for a in np.arange(n + 1) / n for b in np.arange(n + 1) / n if a + b < 1 + 1e-9]) for n in (1, 3)}; Q = np.concatenate([K[3 if max(np.linalg.norm(V[t[0]] - V[t[1]]), np.linalg.norm(V[t[1]] - V[t[2]])) > .035 * H.hr else 1] @ V[t] for f in F for t in [list(q) for q in ((f[0], f[i], f[i + 1]) for i in range(1, len(f) - 1))]]) - H.c; r = np.linalg.norm(Q, axis=1); U = Q / r[:, None]
    cell = .06; box = {}          # the inner side of the piece, direction by direction
    for u, q in zip(np.round(U / cell).astype(int).tolist(), r): box[tuple(u)] = min(box.get(tuple(u), 9.), q)
    C = unit(np.array(list(box), float)); R = np.array(list(box.values())); from mathutils.kdtree import KDTree; t = KDTree(len(C)); [t.insert(c, i) for i, c in enumerate(C)]; t.balance()

    def press(M, room):
        for X in M.V:
            for i, v in enumerate(X):
                d = v - H.c; q = np.linalg.norm(d); near = t.find_n(d / q, 6); top = min(R[j] + 2. * H.hr * max(e - .04, 0) for _, j, e in near) - room
                if near[0][2] > .8: continue
                low = H.r(*flat(d / q)) + .001; T = max(top - low, .004); x = q - low          # squeezed, not cut off: the locks keep their order, and none sinks into the scalp
                if x > .4 * T: X[i] = H.c + d / q * (low + T * (1 - .6 * np.exp((.4 - x / T) / .6)))
    return press


def under(H, D, M, level):
    """under a hat: whatever a ray from the skull finds outside of it is pressed inside"""
    if D.get('held') is not None: D['held'](M, (.0035, .006, .012)[level])
    if D.get('hat') is None: return
    gone = np.zeros(M.at, bool); at = 0; rim = None if D.get('rim') is None else brim(H, D['rim'])
    for V in M.V:
        hid = np.zeros(len(V), bool); out = hid if rim is None else rim(V)
        for i, v in enumerate(V):
            d = v - H.c; r = np.linalg.norm(d)
            if level == 2 and -d[1] > .4 * r: hid[i] = True; continue      # the fringe under a brim is not seen from there
            h = D['hat'].ray_cast(Vector(H.c), Vector(d / r), .5)
            if h[0] is not None and r > h[3] - (.007, .012, .022)[level]: V[i] = H.c + d / r * (h[3] - (.007, .012, .022)[level]); hid[i] = h[3] < H.r(*flat(d / r)) + .5 * H.hr
        n0 = at; at += len(V); gone[n0:at] = hid | out
    on = [not all(gone[i] for i in f) for f in M.F]; M.F, M.rim = [f for f, k in zip(M.F, on) if k], [f for f, k in zip(M.rim, on) if k]


def build(H, D, level=0, near=None):
    """level 0 near, 1 and 2 distance models. Returns Mesh and the list of masses"""
    st = Style(D); ms = st.masses(); ms += [{**m, 'tail': i + 1} for i, g in enumerate(D.get('tails', [])) for m in tail(H, g, st.rng, st.base)]; ms += [{**st.base, 'wave': (0, 1), **g, 'p': np.asarray(g['p'], float), 'hand': .5} for g in D.get('last', [])]; rng = np.random.default_rng(D.get('seed', 1) + 7); M = Mesh()
    for m in ms:
        if m.get('round'):                                 # points as (degrees, out, up) in head radii from the middle of the skull: ends lie at one height whatever the face under them
            if D.get('full'): t = np.linspace(0, 1, len(m['p'])) ** .6; k, up = D['full']; m['p'] = m['p'] * np.c_[t * 0 + 1, 1 + (k - 1) * t, t * 0 + 1] + np.c_[t * 0, t * 0, up * np.sin(np.pi * np.clip(t + .25, 0, 1))]     # a fuller mane: the ends stand further out, the middle rises
            a = np.radians(m['p'][:, 0]); W = np.c_[np.sin(a) * m['p'][:, 1], -np.cos(a) * m['p'][:, 1], m['p'][:, 2]] * H.hr; l = np.linalg.norm(W, axis=1); X = np.array([flat(w / n) for w, n in zip(W, l)]); m['p'] = np.c_[X, (l - H.r(X[:, 0], X[:, 1])) / H.hr]
        if m.get('down'):                                  # hair that falls on below the head: after the points of the map come points as in `round`
            q = np.asarray(m['down'], float); a = np.radians(q[:, 0]); W = np.c_[np.sin(a) * q[:, 1], -np.cos(a) * q[:, 1], q[:, 2]] * H.hr; l = np.linalg.norm(W, axis=1); X = np.array([flat(w / n) for w, n in zip(W, l)]); m['p'] = np.vstack([m['p'], np.c_[X, (l - H.r(X[:, 0], X[:, 1])) / H.hr]])
    for i, m in enumerate(ms):
        m['id'] = i
        if 'p' in m and D.get('height') and not m.get('round'): m['p'] = m['p'] * [1, 1, D['height']]     # the whole style flatter or higher
    lod = {1: dict(rings=6, sides=2, budget=1500), 2: dict(rings=3, sides=2, budget=200)}.get(level); lod = lod and {**lod, **(D.get('lods', {}).get(level) or D.get('lods', {}).get(str(level), {}))}; fit = lod and max(lod['budget'] // ((lod['rings'] - 1) * lod['sides'] * 2), 4)
    if level == 2 and len(ms) > fit and not near: ms = [ms[i] for i in np.linspace(0, len(ms) - 1, fit).round().astype(int)]
    if lod and 'locks' in lod and not near and len(ms) > lod['locks']: ms = [ms[i] for i in np.linspace(0, len(ms) - 1, lod['locks']).round().astype(int)]
    wide = lod and np.clip(1 if near else len(st.masses()) / max(len(ms), 1), 1, lod.get('most', 1.5))
    cap(H, D, M, *((D.get('cap_rim', 72 if D.get('onskin') else 36), 6) if level == 0 else (12, 3))) if level < 2 or near is None else None; A = []
    if near and level == 2: shell(H, D, M, near, 12, 6); ms = [{**m, 'w': m['w'] * 1.7} for m in ms if 'tail' in m][::2]; lod['rings'] = 5
    if near and level == 2 and not ms: under(H, D, M, level); return M, ms, A
    if near and level == 1: shell(H, D, M, near, 18, 5, .72)
    for m in ms:
        q = dict(m)
        if level: k = max(min(round(fit / len(ms) - .2), m['n']), 1) if level == 1 else 1; q.update(n=k, w=m['w'] * wide, over=m['over'] if k > 1 else 1.05, weave=.2, jit=m['jit'] * .5, curl=(m['curl'][0] * .55, m['curl'][1] * .5, *m['curl'][2:]), splay=m['splay'] * .5, thick=m['thick'] * (1 if k > 1 else .8))
        q['fit'] = None if 'tail' in m else m.get('fit', D.get('fit'))
        rng.bit_generator.state = {**rng.bit_generator.state, 'state': {**rng.bit_generator.state['state'], 'state': int(m['dice'])}} if 'dice' in m else rng.bit_generator.state       # dice = a noted place in the row of random numbers: these locks stay as they are, whatever changes in the table before them
        l = locks(q.get('H', H), q, rng); A += [] if m.get('gone') else l[:1] if m.get('alone') else l
    ms = [m for m in ms if not m.get('gone')]
    if D.get('over', 1): over(H, A)
    if D.get('eye') is not None: clear(H, D, A)
    if level < 2: dodge(H, A)
    for l in A:
        l['closed'] = 0 if level else l['m'].get('closed', 1)
        if not level and l['m'].get('loose', 1):                # the loose outer rim: cut-out wisps that lie on the edges of the lock and run out a little past its point
            K = l['m'].get('H', H); Q = l['P']; T, NN, B = frames(K, Q); x = np.linspace(0, 1, 6); j = np.linspace(len(Q) * .34, len(Q) - 1, 6).astype(int); wm = l['w'].max()
            for side in ((-1, 1) if l['lobes'] > 1 else (rng.choice([-1, 1]),) if rng.random() < .5 else ()):
                q = Q[j] + NN[j] * (l['th'][j] * .15)[:, None] + B[j] * (side * (l['w'][j] * .40 + wm * .10 * x * rng.uniform(.2, 1.4)))[:, None]; q[-1] = q[-1] + (q[-1] - q[-2]) * rng.uniform(.0, .5); V, N, UV, F, t, fl = card(q, unit(NN[j] + B[j] * side * .5), wm * D.get('wisp', .42) * np.array([.6, 1, 1, .85, .6, .3]), f'tuft{int(rng.integers(12))}', .10, 1); M.add(V, N, UV, F, tint(D, .3 + .62 * t, l['tone']), fl, sm((.2 + .8 * t)) * min(l['len'] / H.hr / 1.2, 1.5), l['mass'], keep=.1, rim=1)
        V, N, UV, F, t, fl = tube(l['m'].get('H', H), l, *((lod['sides'], lod['rings']) if level else ())); s = l['len'] / H.hr; M.add(V, N, UV, F, tint(D, t, l['tone'] * (1 if not level else .5)), fl, sm((t - .15) / .85) * min(s / 1.2 * D.get('sway', 1.) * l['m'].get('sway', 1.), 1.5), l['mass']) if level else M.add(V, N, UV, F, tint(D, np.maximum(t, .4 * l['m'].get('open', 0)), l['tone']) * l['dark'][:, None], fl, sm((t - .15) / .85) * min(s / 1.2 * D.get('sway', 1.) * l['m'].get('sway', 1.), 1.5), l['mass'], keep=l['m'].get('open', 0) * (1 - sm(t / .5)))
    under(H, D, M, level)
    f = D.get('fly')
    if f and not level:                                    # few loose strands that follow a lock and leave it at the end
        for _ in range(f['n']):
            l = A[int(rng.integers(len(A)))]; P = l['P']; T, N, B = frames(l['m'].get('H', H), P); t = np.linspace(0, 1, len(P)); o = rng.uniform(-1, 1); Q = P + N * ((l['th'] * .72 + .02 * H.hr * f.get('off', 1.) * t)[:, None]) + B * (o * (l['w'] * .3 + f.get('off', 1.) * .10 * H.hr * t ** 1.6))[:, None]; Q = bend(l['m'].get('H', H), Q, np.radians(f.get('curl', 50) * rng.uniform(.2, 1.3)), np.radians(60 * rng.uniform(-1, 1)), .5); j = np.linspace(len(P) * .42, len(P) - 1, 9).astype(int); V, NN, UV, F, tt, fl = card(Q[j], N[j], np.full(9, f.get('w', .05) * H.hr) * np.linspace(1, .7, 9), f'fly{int(rng.integers(3))}', .0, 1); M.add(V, NN, UV, F, tint(D, .5 + .4 * tt, l['tone'] * .5), fl, tt * min(l['len'] / H.hr / 1.2, 1.5), l['mass'], keep=.6, rim=1)
    e = D.get('edge')
    if e and not level: [hairline(H, D, M, q, rng, A) for q in ([e] if isinstance(e, dict) else e)]      # several rows: the hair runs out over the skin in ever shorter tufts
    if D.get('rim') is not None: under(H, D, M, level)     # loose strands too
    if level < 2: ears(H, M)
    if D.get('limit'):                                     # limit=(half width, half depth) in metres, the size it may have in the game: the last quarter is drawn in softly, so tips bend instead of being cut
        for V in M.V:
            for a, w in enumerate(D['limit']): x = V[:, a] - H.c[a]; k = w * .74; V[:, a] = H.c[a] + np.sign(x) * np.where(np.abs(x) > k, k + (w - k) * np.tanh((np.abs(x) - k) / (w - k) * .8), np.abs(x))
    return M, ms, A


def dodge(H, A):
    """a lock whose way leads into an ear ends before it: the whole lock is drawn together on the free part of its way, so it keeps its taper and its point"""
    memo = {}; ring = [(np.cos(a), np.sin(a)) for a in np.linspace(0, TAU, 8, endpoint=False)]
    def out(n): h = getattr(H, 'skin', H.tree).ray_cast(Vector(H.c + n * H.hr * 3), Vector(-n), H.hr * 3); return 0. if h[0] is None else H.hr * 3 - h[3]
    def ear(p):                                            # height of the ear over the head at this place, 0 beside it; its bowl counts as ear
        d = p - H.c; r = np.linalg.norm(d); n = d / max(r, 1e-9)
        if abs(n[0]) < .55: return 0.
        key = tuple(np.round(n * 40).astype(int))
        if key not in memo:
            n = unit(np.array(key, float)[None])[0]; e = unit(np.cross(n, [0, 0, 1.])[None])[0]; u = np.cross(e, n); s = float(H.r(*flat(n))); o = out(n); q = [out(unit((n + .11 * (a * e + b * u))[None])[0]) for a, b in ring]; memo[key] = max(o, *q) if o > 1.08 * s or sum(x > 1.08 * s for x in q) > 4 else 0.
        return memo[key]
    throat = lambda p: p[2] < H.c[2] - .80 * H.hr and p[1] < H.c[1] + .12 * H.hr and abs(p[0] - H.c[0]) < .62 * H.hr      # the front half of the neck
    keep = []
    for l in A:
        if 'tail' in l['m']: keep.append(l); continue
        P, w = l['P'], l['w']; _, _, B = frames(l['m'].get('H', H), P); n = len(P); hit = [i for i in range(n // 6, n) if any(throat(q) or np.linalg.norm(q - H.c) < ear(q) + .02 * H.hr for q in (P[i], P[i] + B[i] * w[i] * .5, P[i] - B[i] * w[i] * .5))]
        if hit:
            a, b = 0, max(hit[0] - 1, 0); k = b / (n - 1)
            if k < .3:
                if not throat(P[-1]): keep.append(l)       # rooted beside the ear: ears() ends it
                continue
            x = np.linspace(a, b, n); l['P'] = np.stack([np.interp(x, np.arange(n), P[:, c]) for c in range(3)], 1); l['len'] *= k; l['w'], l['th'] = w * max(k, .6), l['th'] * max(k, .6)
        keep.append(l)
    A[:] = keep


def ears(H, M, near=None):
    """hair that would run through an ear stops there: no flakes come through the shell. near(points): only these are asked (a jaw stands out from the smooth head as well)"""
    gone = set(); at = 0; card = np.zeros(M.at, bool); [card.__setitem__(list(f), True) for f, k in zip(M.F, M.rim) if k]
    for V, UV, X in zip(M.V, M.UV, M.X):
        own = []; ask = near(V) if near else np.ones(len(V), bool)
        for i, v in enumerate(V):
            if not ask[i]: continue
            d = v - H.c; r = np.linalg.norm(d); n = d / max(r, 1e-9); top = getattr(H, 'skin', H.tree).ray_cast(Vector(H.c + n * H.hr * 3), Vector(-n), H.hr * 3)
            if top[0] is None: continue
            out = H.hr * 3 - top[3]; s = float(H.r(*flat(n)))
            if out > s * 1.08 and r < out + (.07 if card[at + i] else .012) * H.hr and abs(d[0]) > .5 * s: own.append(i)      # thin cards keep more distance
        if own and X[0] >= 0: own = np.nonzero(UV[:, 1] >= UV[own, 1].min() - 1e-6)[0].tolist()      # a lock ends there: nothing of it floats on the other side
        if own and X[0] < 0 and len(V) < 40: own = range(len(V))      # a small tuft goes as a whole
        gone.update(at + int(i) for i in own); at += len(V)
    P = np.concatenate(M.V); lock = np.concatenate(M.X) >= 0
    def cuts(f):                                           # an edge through the shell of the ear, with both ends outside
        for i, j in zip(f, f[1:] + f[:1]):
            a, e = P[i], P[j] - P[i]; n = np.linalg.norm(e)
            if n < 1e-7 or abs(a[0] - H.c[0]) < .6 * H.hr: continue
            h = getattr(H, 'skin', H.tree).ray_cast(Vector(a), Vector(e / n), float(n))
            if h[0] is not None: d = np.array(h[0]) - H.c; r = np.linalg.norm(d); return r > 1.06 * float(H.r(*flat(d / r)))
        return False
    on = [not any(i in gone for i in f) and not (lock[f[0]] and cuts(tuple(f))) for f in M.F]; M.F, M.rim = [f for f, k in zip(M.F, on) if k], [f for f, k in zip(M.rim, on) if k]


def over(H, A):
    """a lock whose point stands outside must not dive through its neighbours on the way (only a cut-off tip would show): the stretch that is covered is lifted over them"""
    A = [l for l in A if 'tail' not in l['m']]
    if not A: return
    B = [(l['P'][::2], l['w'][::2], l['th'][::2]) for l in A]; own = np.concatenate([np.full(len(b[0]), i) for i, b in enumerate(B)]); q, w, th = (np.concatenate([b[k] for b in B]) for k in range(3)); d = q - H.c; rq = np.linalg.norm(d, axis=1); top = rq + .70 * th
    for i, l in enumerate(A):
        P = l['P']; e = P - H.c; r = np.linalg.norm(e, axis=1); u = e / r[:, None]; side = np.linalg.norm(d[None] - u[:, None] * (u @ d.T)[..., None], axis=2); hit = (side < .42 * w[None]) & (own != i)[None] & (r[:, None] > rq[None] - th[None]); need = np.where(hit, top[None] + .10 * l['th'][:, None] - r[:, None], 0).max(1); need[:len(P) // 4] = 0
        if need[-1] > .003 or need.max() < .002: continue      # buried for good, or free
        k = np.exp(-(np.arange(-8, 9) / 4.) ** 2); need = np.minimum(np.maximum(need, 0), .13 * H.hr); need = np.convolve(np.pad(np.maximum(need, np.convolve(np.pad(need, 8, mode='edge'), k / k.sum(), 'valid')), 8, mode='edge'), k / k.sum(), 'valid'); l['P'] = P + u * (need * sm(np.linspace(0, 1, len(P)) / .3))[:, None]


def clear(H, D, A):
    """the game looks down at 36 degrees and the head hangs: locks in front of the face may not come forward of a steep line that starts at the brows. The middle line of a lock that does is drawn back, over the forehead;
    an eighth of the way stays, so locks keep their order and their thickness. D['eye'] = joint of the left eye; `see` = how far forward per height (0.45 keeps the eyes free up to 66 degrees)"""
    ex, ey, ez = np.abs(D['eye'][0]), D['eye'][1], D['eye'][2]; k = D.get('see', .45); z0, f0, w = ez + .26 * H.hr, -(ey - H.c[1]) + .22 * H.hr, ex * 2.4
    for l in A:
        P = l['P']; side = 1 - sm((np.abs(P[:, 0]) - w) / (.5 * w)); Q = P + np.outer(np.maximum(H.c[1] - P[:, 1] + .6 * l['th'] - f0 - k * (P[:, 2] - z0), 0) * side * .88, [0, 1, 0])
        for i in np.flatnonzero((Q - P)[:, 1] > 1e-5):     # but never into the skin
            d = Q[i] - H.c; n = np.linalg.norm(d); most = min(float(H.r(*flat(d / n))) + .55 * l['th'][i] + .004, np.linalg.norm(P[i] - H.c))
            if n < most: Q[i] = H.c + d / n * most
        l['P'] = Q


def seen(H, D, tree, V, F):
    """share of the points on brows, lids and eyes that the game camera sees past the hair: head bent by 0, 15 and 30 degrees, turned by up to 40"""
    T = BVHTree.FromPolygons([tuple(v) for v in V], F); ex, ey, ez = np.abs(D['eye'][0]), D['eye'][1], D['eye'][2]; P = [(s * ex * a, ez + b * H.hr) for s in (1, -1) for a in (.6, 1., 1.4) for b in (-.1, .1, .3)]; out = []
    for bow in (0, 15, 30):
        free = n = 0
        for x, z in P:
            h = tree.ray_cast(Vector((x, -1., z)), Vector((0, 1, 0)))
            if h[0] is None: continue
            for yaw in (-40, -20, 0, 20, 40): a, b = np.radians(36 + bow), np.radians(yaw); d = Vector((np.cos(a) * np.sin(b), -np.cos(a) * np.cos(b), np.sin(a))); n += 1; free += T.ray_cast(h[0] + d * .004, d, 1.)[0] is None
        out.append(round(free / max(n, 1), 2))
    return out


def hairline(H, D, M, e, rng, A_=()):
    """little tufts along the hairline: the edge is made of hair, not of a line. One that starts under no lock (A_) is left out: it would stand on the skin like a spot"""
    over = np.vstack([np.c_[l['P'], l['w'] / 2] for l in A_]) if len(A_) else None; under = lambda p: over is None or (np.linalg.norm(over[:, :3] - p, axis=1) < over[:, 3] + .02 * H.hr).any()
    A = np.asarray(D['cap'], float); B = np.vstack([A, A[:1]]); L = even(B, e['n'] + 1)[:-1]; c = np.array(D.get('whorl', (0, -.15)))
    for p in L:
        if p[1] > e.get('front', .5): continue             # over the forehead the big locks make the edge
        near = H.tree.ray_cast(Vector(H.c), Vector(H.dir(*p)), .6)
        if near[0] is not None and near[3] > H.r(*p) * 1.09: continue                                     # not on the ear
        q = p + rng.normal(0, .012, 2); d = unit((q - c)[None])[0]; q = q + d * (e.get('out', 0) + (rng.uniform(0, e['uneven']) if 'uneven' in e else 0)); a = rng.normal(0, .3) + np.radians(e.get('turn', 0)) * np.sign(q[0] or 1); d = np.array([d[0] * np.cos(a) - d[1] * np.sin(a), d[0] * np.sin(a) + d[1] * np.cos(a)]); l = e['len'] * rng.uniform(.7, 1.25); K = np.array([[*(q - d * l * .8), -.04], [*(q - d * l * .25), .03 + e.get('lift', 0)], [*(q + d * l * .25), .035 + e.get('lift', 0) * .8], [*(q + d * l * .6), .012]]); P = H.at(K); P = P + unit(P - H.c) * np.array([(lambda h, s: h[3] - s if h[0] is not None and s < h[3] < 1.09 * s else 0.)(H.tree.ray_cast(Vector(H.c), Vector(H.dir(*k[:2])), .6), float(H.r(*k[:2]))) for k in K])[:, None] if 'lift' in e or 'bare' in e else P + unit(P - H.c) * (max(near[3] - float(H.r(*p)), 0) if near[0] is not None else 0); V, NN, UV, F, t, fl = card(P, unit(P - H.c), np.full(4, e['w'] * H.hr), f'tuft{int(rng.integers(12))}'); M.add(V, NN, UV, F, tint(D, e.get('tone', .35) + .4 * t, rng.normal() * .6), fl, keep=e.get('keep', .6), rim=1) if e.get('bare') or under(P[1]) else 0


# ---------------------------------------------------------------- beard: tufts on the real skin
def body(V, F, D, unit_, inside_):
    """skin triangles near the beard, share per vertex, normals, and the height of the soft body over the skin"""
    T = np.array([(f[0], f[i], f[i + 1]) for f in F for i in range(1, len(f) - 1)]); s = inside_(V); T = T[s[T].max(1) > -.6]; fn = np.cross(V[T[:, 1]] - V[T[:, 0]], V[T[:, 2]] - V[T[:, 0]]); vn = np.zeros_like(V); [np.add.at(vn, T[:, i], fn) for i in range(3)]; return T, s, unit(vn), lambda s: (D.get('body', 4.) * np.clip(s, 0, 1) ** D.get('swell', .6) - .4) * unit_


def trim(T, s, lv):
    """cuts triangles along the line s = lv, so that an edge is a smooth line and not the saw of the mesh. Returns pairs (i, j), mix, faces: point = (1 - mix) * i + mix * j"""
    at, A, F = {}, [], []
    def pt(i, j=None):
        key = (i, i) if j is None else (min(i, j), max(i, j))
        if key not in at: i, j = key; at[key] = len(A); A.append((i, j, 0. if i == j else (lv - s[i]) / (s[j] - s[i])))
        return at[key]
    for t in T:
        f = []
        for a, b in zip(t, (*t[1:], t[0])):
            if s[a] >= lv: f.append(pt(int(a)))
            if (s[a] >= lv) != (s[b] >= lv): f.append(pt(int(a), int(b)))
        if len(f) > 2: F += [(f[0], f[i], f[i + 1]) for i in range(1, len(f) - 1)]
    A = np.array(A); return A[:, :2].astype(int), A[:, 2], np.array(F)


def finer(V, F, inside_, size):
    """the skin again with short triangles where the edge of the beard runs: else the edge is a zigzag of whole skin faces. An edge is cut by its own two ends alone, so no gaps open"""
    T = [(f[0], f[i], f[i + 1]) for f in F for i in range(1, len(f) - 1)]; V = np.asarray(V, float)
    for _ in range(3):
        s = inside_(V); P = list(V); mid = {}; out = []
        def cut(i, j):
            k = (min(i, j), max(i, j))
            if k not in mid: mid[k] = None if min(s[i], s[j]) > .6 or max(s[i], s[j]) < -.6 or np.linalg.norm(V[i] - V[j]) < size else len(P); P.append(.5 * (V[i] + V[j])) if mid[k] is not None else None
            return mid[k]
        for a, b, c in T:
            x, y, z = cut(a, b), cut(b, c), cut(c, a)
            for _ in range(2):
                if x is None and (y is not None or z is not None) and not (y is not None and z is None): a, b, c, x, y, z = b, c, a, y, z, x      # turned until the first edge is a cut one
            if x is None and y is not None: a, b, c, x, y, z = b, c, a, y, z, x
            if x is None: out.append((a, b, c))
            elif y is None and z is None: out += [(a, x, c), (x, b, c)]
            elif z is None: out += [(x, b, y), (a, x, y), (a, y, c)]
            elif y is None: out += [(a, x, z), (x, b, c), (x, c, z)]
            else: out += [(a, x, z), (x, b, y), (z, y, c), (x, y, z)]
        V, T = np.array(P), out
        if not any(m is not None for m in mid.values()): break
    return V, T


def beard_mesh(V, F, D, unit_, inside_, comb, seed=3):
    """all tufts in one Mesh; also returns the root of every vertex, so that face shapes can carry the beard"""
    V, F = finer(V, F, inside_, D.get('grain', 9.) * unit_)
    M = Mesh(); R = []; T, s, vn, h = body(V, F, D, unit_, inside_); ids, mix, F_ = trim(T, s, D.get('inset', 0.)); on = lambda q: q[ids[:, 0]] + (q[ids[:, 1]] - q[ids[:, 0]]) * (mix[:, None] if q.ndim == 2 else mix); P = on(V) + unit(on(vn)) * (h(on(s)) * (D['relief'](on(V)) if D.get('relief') else 1.))[:, None]; a = np.arctan2(P[:, 0], -(P[:, 1] - V[:, 1].mean())); x0, x1, _, _ = groom_sheet.PANELS['lock3']; w = a * .14 / (unit_ * D.get('strands', 45)); q = np.clip((P[:, 2].max() - P[:, 2]) / (unit_ * 130), 0, 1) * .85 + .02
    F_ = np.asarray(F_); w = w[F_]; turn = 2 * np.pi * .14 / (unit_ * D.get('strands', 45)); w = np.where((np.ptp(w, 1) > turn / 2)[:, None] & (w < 0), w + turn, w); cell = np.floor(w.mean(1)); key, at, back = np.unique(np.stack([F_.ravel(), np.repeat(cell, 3)], 1), axis=0, return_index=True, return_inverse=True); w = w.ravel()[at]; i0 = key[:, 0].astype(int); F_ = back.reshape(-1, 3); P, q, base = P[i0], q[i0], on(V)[i0]; u = x0 + (x1 - x0) * (.5 + .46 * (w - key[:, 1] - .5))      # every face lies whole in one run of strands: a mirrored edge inside a big face draws corners
    vv = np.zeros((len(P), 3)); fn = np.cross(P[F_[:, 1]] - P[F_[:, 0]], P[F_[:, 2]] - P[F_[:, 0]]); [np.add.at(vv, F_[:, i], fn) for i in range(3)]; M.add(P, unit(vv), np.stack([u, q], 1), [tuple(f) for f in F_], tint(D, np.full(len(P), D.get('plate', .42)), 0.), np.tile([0, 0, -1.], (len(P), 1)), keep=.6); R.append(base)       # the soft body
    for (v, n, uv, f, t, fl), tone, p, sh in beard(V, F, D, unit_, inside_, comb, seed): a, b_ = D.get('tint', (.15, .85)); M.add(v, n, uv, f, tint(D, a + b_ * t, tone, sh), fl, keep=D.get('keep', .45), rim=1); R.append(np.tile(p, (len(v), 1)))
    return M, np.concatenate(R)


def shapes(o, ids=None):
    """face shapes of a mesh, or of some of its points: (points, {name: movement})"""
    K = o.data.shape_keys
    if not K: return None
    g = lambda k: (lambda a: (k.data.foreach_get('co', a), a.reshape(-1, 3))[1])(np.zeros(len(o.data.vertices) * 3)); B = g(K.reference_key); i = np.arange(len(B)) if ids is None else np.array(sorted(ids)); return B[i], {k.name: (g(k) - B)[i] for k in K.key_blocks[1:]}


def follow(o, V, R, face, near=6, least=.001):
    """copies face shapes to a mesh whose vertices hang on the points R. face: the object, or shapes() of the part they replace: new brows must move like the old brows, the skin under them hardly moves"""
    from mathutils.kdtree import KDTree
    src = face if isinstance(face, tuple) else shapes(face)
    if not src: return
    B, keys = src; n = len(B); t = KDTree(n); [t.insert(p, i) for i, p in enumerate(B)]; t.balance(); u, back = np.unique(R.round(6), axis=0, return_inverse=True); back = back.ravel(); I = np.zeros((len(u), near), int); W = np.zeros((len(u), near))
    for i, p in enumerate(u): h = t.find_n(p, near); I[i] = [q[1] for q in h]; w = 1 / (np.array([q[2] for q in h]) + 1e-4) ** 2; W[i] = w / w.sum()
    o.shape_key_add(name='Basis', from_mix=False); move = []
    for name, m in keys.items(): d = (m[I] * W[..., None]).sum(1)[back]; move.append((np.linalg.norm(d, axis=1).max(), name, d))
    for far, name, d in move:                              # only shapes that move this hair by a millimetre: every shape is read again for every point, a blink in the beard cost 20 figures a millisecond
        if far > least: q = o.shape_key_add(name=name, from_mix=False); q.value = 0.; q.data.foreach_set('co', (V + d).astype(np.float32).ravel())
    return [name for far, name, _ in move if far > least]


def beard(V, F, D, unit_, inside_, comb, seed=3):
    """V, F skin (metres, Blender axes), unit_ = metres per number of D (the head radius, or a pixel of the sheet), inside_(P) share 0..1, comb(P) direction.
    D: rows of layers dict(gap, len, w, lift, rim) from short and dense to long and loose; shape = width at root, middle and tip, mix = shortest and longest share of len, bend = sideways, cling = 1 lies on the body, 0 stands off straight, where = 0 to 1 at a point, none at 0 and shorter towards it. Returns [(card, tone, root point)]"""
    rng = np.random.default_rng(seed); T, sv, vn, high = body(V, F, D, unit_, inside_); W = V + vn * (high(sv) * (D['relief'](V) if D.get('relief') else 1.))[:, None]; tree = BVHTree.FromPolygons([tuple(v) for v in W], [tuple(t) for t in T]); fn = np.cross(V[T[:, 1]] - V[T[:, 0]], V[T[:, 2]] - V[T[:, 0]]); ar = np.linalg.norm(fn, axis=1); out = []
    for y in D['layers']:
        n = int(ar.sum() / 2 / (y['gap'] * unit_) ** 2 * 10); i = rng.choice(len(T), n, p=ar / ar.sum()); a, b = rng.random((2, n)); q = a + b > 1; a[q], b[q] = 1 - a[q], 1 - b[q]; w = np.stack([1 - a - b, a, b], 1); P = (V[T[i]] * w[..., None]).sum(1); N = unit((vn[T[i]] * w[..., None]).sum(1)); s = inside_(P); ok = (s > y.get('frm', 0)) & (s < y.get('to', 9)) & (y['where'](P) > 0 if 'where' in y else True); P, N, s = P[ok], N[ok], s[ok]; keep = []
        for j in range(len(P)):
            if not keep or np.linalg.norm(P[keep] - P[j], axis=1).min() > y['gap'] * unit_: keep.append(j)
        P, N, s = P[keep], N[keep], np.clip(s[keep], 0, 1); C = comb(P); short = D['short'](P) if 'short' in D else np.ones(len(P))
        for p, nn, d, e, sh in zip(P, N, C, s, short):
            if sh <= 0: continue                       # another piece covers this
            d = d + rng.normal(0, y.get('mess', .16), 3); d = d - (d @ nn) * nn; d /= np.linalg.norm(d); l = y['len'] * unit_ * (.7 + .3 * e) * sh * rng.uniform(*y.get('mix', (.8, 1.25))) * (.4 + .6 * float(y['where'](p[None])[0]) if 'where' in y else 1.); side = np.cross(d, nn) * l * rng.normal(0, y.get('bend', 0.)); hold = y.get('cling', .8); up = y['lift'] * unit_ * (.35 + .65 * e); h = tree.ray_cast(Vector(p + nn * high(1.) * 3), Vector(-nn), high(1.) * 4); g = np.array(h[0]) if h[0] is not None else p + nn * high(e); Q = [g - nn * .7 * unit_ - d * l * .1]; NN = [nn]
            if inside_((g + d * l)[None])[0] < y.get('over', -.45): continue                               # never across the lips
            for t in (.5, 1.): h = tree.find_nearest(Vector(g + d * l * t)); c = np.array(h[0]) if h[0] is not None else g + d * l * t; hn = np.array(h[1]) if h[0] is not None else nn; hn = hn if hn @ nn > 0 else -hn; Q.append(hold * c + (1 - hold) * (g + d * l * t) + side * 4 * t * (1 - t) + unit((hn + nn)[None])[0] * up * t * rng.uniform(.85, 1.15)); NN.append(hn)
            out.append((card(np.array(Q), np.array(NN), np.array(y.get('shape', (.3, 1, .9))) * y['w'] * unit_ * (.7 + .3 * e) * rng.uniform(.85, 1.2), f'tuft{int(rng.integers(12))}', y.get('arch', .10), y.get('cols', 1), y.get('fan', .25)), rng.normal(0, .7), p, y.get('shade', 1.)))
    return out


# ---------------------------------------------------------------- brows
def brows(old, tree, D, seed=5):
    """soft tufts instead of a modelled brow. old = its points (metres): middle line, height and tilt are measured from them, so expression and position stay. D: tone, n along, len, w, up (degrees the hair rises at the nose), cards=1: loose cut-out tufts off the skin (a moustache under a nose)"""
    rng = np.random.default_rng(seed); M = Mesh(); R = []
    for side in (1, -1):
        P = old[old[:, 0] * side > 0]; ax = P - P.mean(0); d = np.linalg.svd(ax, full_matrices=False)[2][0]; d = d * np.sign(d[0] * side); u = ax @ d; q = np.linspace(np.percentile(u, 3), np.percentile(u, 97), 9); L = q[-1] - q[0]; mid = []; high = []
        for x in q: k = np.argsort(np.abs(u - x))[:max(len(P) // 7, 5)]; mid.append(P[k].mean(0)); high.append(np.ptp(P[k, 2]))
        mid = np.array(mid); mid[1:-1] = (mid[:-2] + 2 * mid[1:-1] + mid[2:]) / 4; high = np.convolve(np.r_[high[0], high, high[-1]], [.25, .5, .25], 'valid')
        at = lambda a, x: np.array([np.interp(x, np.linspace(0, 1, 9), a[:, c]) for c in range(3)]); skin = lambda p: (lambda f: (np.array(f[0]), np.array(f[1]) * (1 if f[1][1] < 0 else -1)))(tree.find_nearest(Vector(p))); G = np.array([skin(q)[0] for q in mid]); O = np.array([skin(q)[1] for q in mid]); O = unit(O + np.roll(O, 1, 0) * 0 + O.mean(0)); hi = high.mean() * D.get('high', .8)
        G = G + [0, 0, D.get('shift', 0) * hi]; P = catmull(G, 24); s = np.linspace(0, 1, 24); far = Free(P.mean(0) - O.mean(0) * .3, .1); w = hi * (.55 + .45 * sm(s / .25)) * (1 - s ** 3) ** .7 + .0004; P = P + O.mean(0) * (hi * .02); V, N, UV, F, tv, fl = tube(far, dict(P=P, w=w, th=w * D.get('thick', .34), rings=9, sides=4, twist=0, panel=1, closed=0))
        for i in range(len(V) if not D.get('cards') else 0): c, n = skin(V[i]); V[i] = c + n * (-.0006 if i % 5 in (0, 4) else np.clip((V[i] - c) @ n, .0004, hi))      # lies on the skin, its edges in it
        M.add(V, N, UV, F, tint(D, .35 + .3 * tv, 0.), fl, keep=.5); i = np.clip((tv * 25).astype(int), 0, 23); R.append(P[i] - (0 if D.get('cards') else d * L * .10) * (1 - s[i, None]) ** 2)       # the soft body
        for row in range(D.get('rows', 3)):                # tufts: upright at the nose, along the brow further out, longer than the body is wide
            for j in range(D.get('n', 8)):
                x = np.clip((j + .5 * (row % 2) + rng.uniform(-.25, .25)) / D.get('n', 8) * .92, 0, .95); c = at(mid, x); g, n = skin(c); t = unit((at(mid, min(x + .1, 1)) - at(mid, max(x - .1, 0)))[None])[0]; n = unit((n + O.mean(0))[None])[0]; up = np.cross(t, n); up = unit((up * np.sign(up[2]))[None])[0]; v = row / max(D.get('rows', 3) - 1, 1) - .5; fan = np.radians(D.get('up', 50)) * (1 - x) ** 1.5 * (.6 + .5 * v) + np.radians(22) * v * -1 * x; go = t * np.cos(fan) + up * np.sin(fan); l = L * D.get('len', .30) * rng.uniform(.8, 1.2) * (1 - .3 * x); hh = hi * (1 - x ** 3); o = (v * .72 + D.get('shift', 0)) * hh; b = hi * D.get('thick', .34) * (.9 - 1.2 * v * v)
                if D.get('cards'): s = np.array([0, .33, .67, 1.]); Q = g + up * o + go * (s * l)[:, None] + n * (b * np.array([.6, 1.1, 1.05, .55]))[:, None] - up * (.12 * l * s ** 2)[:, None]; V, N, UV, F, tv, fl = card(Q, np.tile(n, (4, 1)), np.array([.7, 1, .9, .4]) * hi * D.get('w', .5), f'tuft{int(rng.integers(12))}', .06, 1, .2); M.add(V, N, UV, F, tint(D, .25 + .6 * tv, rng.normal() * .5), fl, keep=.5, rim=1); R.append(np.tile(g, (len(V), 1))); continue
                s = np.linspace(0, 1, 12); Q = g + up * o + go * (s * l)[:, None] - up * (.12 * l * s ** 2)[:, None]; on = [skin(q) for q in Q]; NN = unit(np.array([q[1] for q in on]) + n); Q = np.array([q[0] for q in on]) + NN * (b * np.interp(s, [0, .3, .7, 1], [.35, 1., .95, .45]))[:, None]      # follows the skin
                w = hi * D.get('w', .34) * rng.uniform(.8, 1.2) * (.12 + .88 * sm(s / .35)) * (1 - s ** 2.2) ** .9 + .0002; V, N, UV, F, tv, fl = tube(Free(Q.mean(0) - n * .1, .1), dict(P=Q, w=w, th=w * .45, rings=4, sides=2, twist=0, panel=int(rng.integers(6)), closed=0)); M.add(V, N, UV, F, tint(D, .40 + .35 * tv, rng.normal() * .35), fl, keep=.7); R.append(np.repeat(V.reshape(-1, 3, 3).mean(1), 3, 0) - d * L * .10 * (1 - x) ** 2)      # every ring hangs on the skin under it, so a tuft turns with the brow; the middle line starts inside the old brow, whose end moves most
    return M, np.concatenate(R)


# ---------------------------------------------------------------- to Blender
SOFT = 1.35                                                # roughness of the hair = the sheet's times this


def material(folder, name='hair', cut=True, silk=1.3):
    """the sheet, tinted by the vertices; alpha as MASK"""
    m = bpy.data.materials.new(name); m.use_nodes = True; nt = m.node_tree; p = nt.nodes['Principled BSDF']; L = nt.links; tex = {}
    for k in ('color', 'orm', 'normal'):
        t = nt.nodes.new('ShaderNodeTexImage'); t.image = bpy.data.images.load(f'{folder}/groom_{k}.png'); t.image.name = f'groom_{k}'; tex[k] = t
        if k != 'color': t.image.colorspace_settings.name = 'Non-Color'
    va = nt.nodes.new('ShaderNodeVertexColor'); va.layer_name = 'Color'; mx = nt.nodes.new('ShaderNodeMix'); mx.data_type = 'RGBA'; mx.blend_type = 'MULTIPLY'; mx.inputs[0].default_value = 1.; L.new(tex['color'].outputs[0], mx.inputs[6]); L.new(va.outputs[0], mx.inputs[7]); L.new(mx.outputs[2], p.inputs['Base Color'])
    s = nt.nodes.new('ShaderNodeSeparateColor'); L.new(tex['orm'].outputs[0], s.inputs[0]); ro = nt.nodes.new('ShaderNodeMath'); ro.operation = 'MULTIPLY'; ro.inputs[1].default_value = SOFT; L.new(s.outputs[1], ro.inputs[0]); L.new(ro.outputs[0], p.inputs['Roughness']); L.new(s.outputs[2], p.inputs['Metallic']); nm = nt.nodes.new('ShaderNodeNormalMap'); L.new(tex['normal'].outputs[0], nm.inputs['Color']); L.new(nm.outputs[0], p.inputs['Normal'])
    g = bpy.data.node_groups.get('glTF Material Output') or bpy.data.node_groups.new('glTF Material Output', 'ShaderNodeTree')
    if not len(g.interface.items_tree): g.interface.new_socket('Occlusion', in_out='INPUT', socket_type='NodeSocketFloat')
    q = nt.nodes.new('ShaderNodeGroup'); q.node_tree = g; L.new(s.outputs[0], q.inputs['Occlusion'])
    if cut: r = nt.nodes.new('ShaderNodeMath'); r.operation = 'ROUND'; L.new(tex['color'].outputs[1], r.inputs[0]); L.new(r.outputs[0], p.inputs['Alpha'])
    m.use_backface_culling = False; m['silk'] = silk; return m


def shade(V, N, C, trees, reach, floor=.34, power=1.1, rays=30):
    """occlusion of the assembled hair in the vertex colours"""
    ao = strand.occlusion(V, N, trees, rays, reach); return C * (floor + (1 - floor) * np.clip(ao / .8, 0, 1) ** power)[:, None]


def hidden(V, F, tree, rays=46):
    """faces that nobody can see from anywhere outside: every ray from either side ends in hair or skin. tree without the cut-out rims: one looks through between their strands, and what lies behind them has to be there"""
    i = np.arange(rays) + .5; a = np.arccos(1 - 2 * i / rays); b = np.pi * (1 + 5 ** .5) * i; D = [Vector(d) for d in np.stack([np.cos(b) * np.sin(a), np.sin(b) * np.sin(a), np.cos(a)], 1)]; out = np.zeros(len(F), bool)
    for k, f in enumerate(F):
        P = V[list(f)]; c = Vector(P.mean(0)); n = np.cross(P[1] - P[0], P[2] - P[0]); n = Vector(n / max(np.linalg.norm(n), 1e-12)); out[k] = all(tree.ray_cast(c + n * (8e-4 if n.dot(d) > 0 else -8e-4), d, 2.)[0] is not None for d in D)
    n = np.zeros(len(V), bool); n[[i for k, f in enumerate(F) if not out[k] for i in f]] = True; return np.array([out[k] and not any(n[i] for i in f) for k, f in enumerate(F)])      # one row of hidden faces stays round every visible one


def loose(M, skin, unit_, lo=.10, hi=.35):
    """how far a point may swing: 0 along each lock until its under side leaves the skin by lo..hi head radii, from there as its place along the lock says, never less towards the tip.
    Roots, nape, sideburns and what lies flat under other hair stay with the head; loose wisps go with the lock they lie on (filmmotion life/rig.ts)"""
    for V, S in zip(M.V, M.S):
        if len(V) < 12 or not len(S) or np.max(S) <= 0: continue
        d = np.array([(lambda h: h[3] if h[0] is not None else 9.)(skin.find_nearest(Vector(v))) for v in V]) / unit_; ring = np.round(np.asarray(S, float) * 200).astype(int); top = 0.
        for u in np.unique(ring): k = ring == u; top = max(top, float(sm((np.quantile(d[k], .15) - lo) / (hi - lo)))); S[k] = np.minimum(S[k], 1.) * top


def finish(M, trees=None, reach=.05, floor=.34, centre=None):
    """Mesh -> finished arrays: hidden faces gone, shaded. dict(V, N, UV, C, D (flow, Blender axes), S, X, F, rim)"""
    V, N, UV, C, D, S, X, K, F = M.all(); rim = np.array(M.rim)
    g = np.zeros_like(V); [np.add.at(g, list(f), np.cross(V[f[1]] - V[f[0]], V[f[2]] - V[f[0]])) for f in F]; g = unit(g); d = (g * N).sum(1); at = 0      # a normal against its own surface would be a black patch
    for v in M.V:
        k = slice(at, at + len(v)); at += len(v); o = np.sign(d[k].sum()) or 1.; bad = d[k] * o < .15; N[k] = np.where(bad[:, None], unit(g[k] * o + .3 * N[k]), N[k])
    b = np.abs((unit(D) * N).sum(1)) > .9; e = np.where(np.abs(N[:, 2:]) < .8, [[0., 0., -1.]], [[0., -1., 0.]]); D = np.where(b[:, None], unit(e - (e * N).sum(1, keepdims=True) * N), D)      # strands lie in the surface: one that stands on it has no direction there, a white dot in the light
    if trees and centre is not None:                       # what is never seen is not drawn; the outermost faces come first, so that they hide the rest before it is shaded
        off = hidden(V, F, trees(V, [f for f, r in zip(F, rim) if not r] or F)); far = np.array([-np.linalg.norm(V[list(f)].mean(0) - centre) for f in F]); o = [i for i in np.argsort(far) if not off[i]]; F = [F[i] for i in o]; rim = rim[o]; print('G hidden', int(off.sum()), 'of', len(off), 'faces')
        used = np.zeros(len(V), bool); used[[i for f in F for i in f]] = True; new = np.cumsum(used) - 1; V, N, UV, C, D, S, X, K = [q[used] for q in (V, N, UV, C, D, S, X, K)]; F = [tuple(int(new[i]) for i in f) for f in F]
    C = (lambda q: q + (C - q) * K[:, None])(shade(V, N, C, trees(V, F), reach, floor)) if trees else C
    return dict(V=V, N=N, UV=UV, C=np.clip(C, 0, 1), D=D, S=S, X=X, F=F, rim=rim)


def to_object(name, M, mat, trees=None, reach=.05, floor=.34, centre=None):
    q = finish(M, trees, reach, floor, centre); V, N, UV, C, D, S, X, F, rim = (q[k] for k in ('V', 'N', 'UV', 'C', 'D', 'S', 'X', 'F', 'rim')); mats = mat if isinstance(mat, (list, tuple)) else [mat]; me = bpy.data.meshes.new(name); me.from_pydata([tuple(v) for v in V], [], F); me.update(); o = bpy.data.objects.new(name, me); bpy.context.scene.collection.objects.link(o); [me.materials.append(q) for q in mats]; me.polygons.foreach_set('material_index', np.minimum(rim, len(mats) - 1).astype(np.int32)); lp = np.zeros(len(me.loops), int); me.loops.foreach_get('vertex_index', lp)
    u = me.uv_layers.new(name='UVMap'); u.data.foreach_set('uv', UV[lp].astype(np.float32).ravel()); c = me.color_attributes.new('Color', 'FLOAT_COLOR', 'POINT'); c.data.foreach_set('color', np.c_[np.clip(C, 0, 1), np.ones(len(C))].astype(np.float32).ravel()); me.color_attributes.active_color = c; a = me.attributes.new('_FLOW', 'FLOAT_VECTOR', 'POINT'); a.data.foreach_set('vector', np.stack([D[:, 0], D[:, 2], -D[:, 1]], 1).astype(np.float32).ravel())
    s = me.attributes.new('_SWAY', 'FLOAT_VECTOR', 'POINT'); s.data.foreach_set('vector', np.stack([S, ((X * .618) % 1.) * (X >= 0), np.maximum(X, 0)], 1).astype(np.float32).ravel()); me.polygons.foreach_set('use_smooth', [True] * len(me.polygons)); me.normals_split_custom_set_from_vertices([tuple(n) for n in N]); return o, V, S, X


def swings(ms, H, V, S, X, most=6, least=.75):
    """hair that hangs gets joints of its own (children of head, no rest rotation). A tail is one chain of four from its band on; the other long masses, or only those with `hang`, share chains of two: neighbours move together.
    Returns new joints [(name, parent, head, tail)], weights {joint: w} and for the life rig [(joints, end point, is it a tail)]"""
    size = lambda m: np.linalg.norm(np.diff(curve(H, m), axis=0), axis=1).sum(); n = len(V); out = {'head': np.ones(n)}; bones, told = [], []; hang = any(m.get('hang') for m in ms); long_ = [m for m in ms if 'tail' not in m and (m.get('hang') if hang else size(m) > least * H.hr)]          # a tail that is `still` (a knot) stays with the head
    def chain(at, end, w, is_tail):                        # w: per joint how far a point has passed it, 0 to 1
        k = len(told) + 1; names = [f'hair{k}{x}' for x in 'abcd'[:len(at)]]
        for i, (q, p) in enumerate(zip(names, at)): bones.append((q, names[i - 1] if i else 'head', np.array(p), np.array(p) + [0, 0, .04]))
        for i in range(len(at) - 2, -1, -1): out[names[i]] = np.prod(w[:i + 1], 0) - np.prod(w[:i + 2], 0)
        out[names[-1]] = np.prod(w, 0); out['head'] = out['head'] - w[0]; told.append((names, np.array(end), is_tail))
    for g in sorted({m['tail'] for m in ms if 'tail' in m and not m.get('still')}):
        own = [m for m in ms if m.get('tail') == g]; on = np.isin(X.round().astype(int), [m['id'] for m in own]); C = np.mean([curve(H, m) for m in own], 0); u = np.zeros(n); u[on] = np.linalg.norm(V[on][:, None] - C[None], axis=2).argmin(1) / (len(C) - 1.); at = np.array([.07, .24, .5, .75])
        chain([C[int(round(q * (len(C) - 1)))] for q in at], C[-1], np.array([on * 1.] + [sm((u - q + .06) / .16) * on for q in at[1:]]), True)
    if not long_: return bones, out, told
    C = np.array([curve(H, m)[[16, 34]].ravel() for m in long_]); k = min(most, len(long_)); c = [C[0]]
    while len(c) < k: c.append(C[np.argmax(np.min([np.linalg.norm(C - q, axis=1) for q in c], 0))])
    c = np.array(c)
    for _ in range(12): g = np.argmin([np.linalg.norm(C - q, axis=1) for q in c], 0); c = np.array([C[g == i].mean(0) if (g == i).any() else c[i] for i in range(k)])
    own = {m['id']: int(g[i]) for i, m in enumerate(long_)}; ends = np.array([curve(H, m)[-1] for m in long_])
    for i in range(k):
        if not (g == i).any(): continue
        on = np.array([own.get(int(x), -1) == i for x in X]); t = np.clip(S / np.maximum(S[on].max() if on.any() else 1, 1e-6), 0, 1) * on; chain([c[i][:3], c[i][3:]], ends[g == i].mean(0), np.array([sm(t / .55) * on, sm((t - .45) / .5) * on]), False)
    return bones, out, told


def chains(rig, ms, H, V, S, X, most=6, least=.75):
    bones, out, _ = swings(ms, H, V, S, X, most, least)
    if not bones: return out
    bpy.context.view_layer.objects.active = rig; bpy.ops.object.mode_set(mode='EDIT'); E = rig.data.edit_bones
    for n, p, a, b in bones: e = E.new(n); e.head = a; e.tail = b; e.parent = E[p]
    bpy.ops.object.mode_set(mode='OBJECT'); return out
