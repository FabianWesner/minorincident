"""One smooth surface for the whole face, brow to chin and ear to ear, described by the person's face table T (see kit/README.md).

The face is a function of the direction from the middle of the head: radius = f(direction), a polyharmonic spline (least bending) through
about 180 measured points. It cannot make a ring or a dent: nothing in it is smaller than the distance between two points. On top come the
things that are small on purpose: nose, lips, the lid fold, creases of age, and the eyeball where a lid lies on it. Sheet pixels (x, d, y).
Lengths that belong to every face are given for an eyeball of 20 px and grow with it (u), or with the distance eye to chin (k)."""
import numpy as np
from .face import HeadSurface, eye_dir, on_ball
from .shape import catmull, smooth_lerp

ss = lambda a, b, x: (lambda t: t * t * (3 - 2 * t))(np.clip((x - a) / (b - a), 0, 1))
SIDES = [(-79.5, 0), (-67.5, 0), (-55.5, 1), (-42.5, 1), (-29.5, 1), (-17.5, 2), (-5.5, 2), (6.5, 2), (17.5, 3), (28.5, 3), (38.5, 3), (47.5, 3), (53.5, 4)]      # row from the eye, which angles
ANGLES = {0: (0, .4, .8, 1.2, 1.7), 1: (.75, .95, 1.15, 1.4, 1.7), 2: (1.02, 1.2, 1.45, 1.7), 3: (.95, 1.15, 1.4, 1.65), 4: (.5, 1.)}


def smax(a, b, k): h = np.maximum(k - np.abs(a - b), 0) / k; return np.maximum(a, b) + h * h * k / 4


class Surface:
    def __init__(self, T):
        self.T = T; self.E = E = T['eye']; self.c = np.array([E['x'], E['d'], E['y']], float); self.R = E['r']; self.u = E['r'] / 20; self.k = (T['skull'][-1][0] - E['y']) / 58; self.C0 = np.array(T.get('centre', (0, E['d'] - 11.2 * self.u, E['y'] + 10.5 * self.u)), float); P = []
        H = HeadSurface(T['skull']); add = lambda p, w=1.: P.append((*p, w)); [add((0, d, y), 1) for d, y in T['line']]
        for v, a in SIDES: [add(H.at(np.array(f), float(E['y'] + v * (self.k if v > 0 else self.u))), .5 if a == 4 else .7) for f in ANGLES[a]]
        [add(p[:3], p[3]) for p in T['points']]
        for up, curve in zip((True, False), E.get('rim', (E['upper'], E['lower']))):          # it runs through the edge of the open lids
            C = catmull(curve, np.linspace(.04, .96, 9)); a = np.stack(eye_dir(C[:, 0], C[:, 1], self.R), 1); t = np.gradient(a, axis=0); t /= np.linalg.norm(t, axis=1, keepdims=True); g = a + np.stack([-t[:, 1], t[:, 0]], 1) * (1 if up else -1) * .08; [add(p, T.get('rim_hold', 1)) for p in on_ball(self.c, g[:, 0], g[:, 1], self.R + 2. * self.u)]
        P = np.array(P); P = np.vstack([P, P[P[:, 0] > .5] * [-1, 1, 1, 1]]); self.points = P
        q = P[:, :3] - self.C0; r = np.linalg.norm(q, axis=1); u = q / r[:, None]; self.dirs = u; n = len(u)
        A = self._k(u, u) + np.diag(2e-5 / P[:, 3]); B = np.c_[np.ones(n), u]; self.w = np.linalg.solve(np.block([[A, B], [B.T, np.zeros((4, 4))]]), np.r_[r, np.zeros(4)]); self.fit = np.abs(self.radius(u) - r)

    @staticmethod
    def _k(a, b): return np.maximum(((a[:, None] - b[None]) ** 2).sum(-1), 0) ** 1.5

    def radius(self, u):
        out = np.empty(len(u))
        for i in range(0, len(u), 4000): v = u[i:i + 4000]; out[i:i + 4000] = self._k(v, self.dirs) @ self.w[:-4] + self.w[-4] + v @ self.w[-3:]
        return out

    def front(self, P):
        """where the line x, y = const meets the plain surface"""
        F = P.copy(); lo, hi = np.full(len(P), self.C0[1] - 16 * self.u), np.full(len(P), self.C0[1] + 69 * self.u)
        for _ in range(16): F[:, 1] = (lo + hi) / 2; q = F - self.C0; r = np.linalg.norm(q, axis=1); o = r > self.radius(q / r[:, None]); hi = np.where(o, F[:, 1], hi); lo = np.where(o, lo, F[:, 1])
        return F

    def smooth(self, P):
        """the plain surface at the x, y of P (front and round the eyes, where a sideways slip would tear the lids), or along the direction of P (sides)"""
        q = P - self.C0; u = q / np.maximum(np.linalg.norm(q, axis=1), 1e-6)[:, None]; side = self.C0 + u * self.radius(u)[:, None]; F = self.front(P); e = np.hypot(np.abs(P[:, 0]) - self.c[0], P[:, 2] - self.c[2]) / self.R; k = np.maximum(ss(.42, .68, u[:, 1]), ss(1.55, 1.15, e) * ss(-.25, .05, (P[:, 1] - self.c[1]) / self.R) * (1 - self.temple(P)))[:, None]; F = side * (1 - k) + F * k
        if self.T.get('eye_rays'): G, w = self.round_eye(P); F = F * (1 - w) + G * w
        return F

    def out(self, F):
        """the way a crease is pressed in: straight back in front, towards the axis of the head at the sides (T['eye_rays']), where straight back would fold the skin"""
        n = np.zeros_like(F); n[:, 1] = 1
        if self.T.get('eye_rays'): q = (F - self.C0) * [1, 1, 0]; q /= np.maximum(np.linalg.norm(q, axis=1), 1e-6)[:, None]; k = ss(.35, .75, np.abs(q[:, 0]))[:, None]; n = n * (1 - k) + q * k
        return n

    def temple(self, P):
        """0 to 1 towards the outer corner of eyes that wrap far round the head (T['eye_rays']): there a line from the front misses the head"""
        return ss(.1, .6, (np.abs(P[:, 0]) - self.c[0]) / self.R) if self.T.get('eye_rays') else np.zeros(len(P))

    def round_eye(self, P):
        """on the temple side of an eye the surface is looked up along a ray from the middle of the ball: lids that wrap far round it neither tear nor cut into it. T['eye_rays'] = True"""
        c = self.c * np.stack([np.where(P[:, 0] < 0, -1, 1), np.ones(len(P)), np.ones(len(P))], 1); q = P - c; r = np.linalg.norm(q, axis=1); w = ss(1.75, 1.2, r / self.R) * ss(-.45, -.05, q[:, 1] / self.R) * self.temple(P); out = P.copy(); on = np.flatnonzero(w > 0)
        if len(on):
            n = q[on] / np.maximum(r[on], 1e-6)[:, None]; lo, hi = np.zeros(len(on)), np.full(len(on), 2.6 * self.R)
            for _ in range(16): m = (lo + hi) / 2; v = c[on] + n * m[:, None] - self.C0; l = np.linalg.norm(v, axis=1); o = l > self.radius(v / l[:, None]); hi = np.where(o, m, hi); lo = np.where(o, lo, m)
            out[on] = c[on] + n * smax(m, np.full(len(m), self.R + self.E.get('lid_thick', 1.9) * self.u), 1.6 * self.u)[:, None]
        return out, w[:, None]

    def nose(self, x, y):
        """height of the nose over the smooth face. prof (row, height), width (row, half width), wing and hole (x, row, size, height)"""
        N = self.T['nose_form']; p = np.array(N['prof'], float); e = smooth_lerp(np.clip(y, p[0, 0], p[-1, 0]), p[:, 0], p[:, 1]); w = np.interp(y, *np.array(N['width'], float).T)
        h = e * np.exp(-np.abs(x / w) ** N.get('power', 2.3) * 1.15); wx, wy, wr, wh = N['wing']; h = h + wh * np.exp(-((np.abs(x) - wx) / wr) ** 2 - ((y - wy) / wr) ** 2); hx, hy, hr, hd = N['hole']; return h - hd * np.exp(-((np.abs(x) - hx) / hr) ** 2 - ((y - hy) / (hr * .7)) ** 2)

    def wings(self, F):
        """nose_form['wings'] = (x, depth, row, half width, half depth, half height, blend): the wings as two smaller balls"""
        x, d, r, a, b, c, k = self.T['nose_form']['wings']; q = np.hypot((np.abs(F[:, 0]) - x) / a, (F[:, 2] - r) / c); return smax(F[:, 1], d + b * (np.sqrt(1 - np.minimum(q, .9) ** 2) - np.maximum(q - .9, 0) * 2.06), k)

    def nose_ball(self, F):
        """a round nose is a real ball grown together with the face: nose_form['ball'] = (depth, row, half width, half depth, half height, blend)"""
        d, r, a, b, c, k = self.T['nose_form']['ball']; a = a * (1 - self.T['nose_form'].get('narrow', 0) * ss(-.2, 1.1, (r - F[:, 2]) / c)); q = np.hypot(F[:, 0] / a, (F[:, 2] - r) / c); m = self.T['nose_form'].get('steep', .87); h = np.sqrt(np.maximum(1 - np.minimum(q, m) ** 2, 0)) - np.maximum(q - m, 0) * m / (1 - m * m) ** .5          # past m it runs on as a cone: no step where it enters the face
        return smax(F[:, 1], d + b * h, k)

    def edges(self, x):
        """rows of the upper and the lower lip's edge; closed lips share one"""
        M = self.T['mouth']; t = np.abs(x) / M['half']
        if 'corner' in M: c = np.maximum(1 - np.minimum(t, 1) ** 2, 0); return tuple(M['corner'] + (r - M['corner']) * c ** (p / 2) for r, p in zip((M['y'], M['y'] + M['open']), M['power']))
        s = M['y'] - M['smile'] * np.minimum(t, 1.25) ** M.get('curve', 2.1); return s, s + M.get('open', 0) * np.maximum(1 - t ** 2, 0) ** M.get('arc', .55)

    def lips(self, x, y):
        """red of the lips as soft rolls above and below the edges; they run out to nothing before the corner"""
        M = self.T['mouth']
        if 'corner' in M:
            q, up, inside, _ = self.round_lips(x, y); z = np.maximum(q, 0); roll = np.where(q < 2.2, z ** .55 * np.exp(-(z / 1.05) ** 2.2) * 1.55, 0); side = M.get('side', (.7 * M['up'], .7 * M['puff'][0]))[1]; t = np.minimum(np.abs(x) / M['half'], 1) ** 3
            return roll * (up * (M['puff'][0] * (1 - t) + side * t) + (1 - up) * (M['puff'][1] * (1 - t) + side * t)) - M['tuck'] * np.exp(-(q / .16) ** 2)
        t = np.abs(x) / M['half']; full = np.maximum(1 - (t * 1.12) ** 2, 0) ** .8; s, l = self.edges(x); v = y - s; low = y - l; up = np.maximum(M['up'] * full, .3); lo = np.maximum(M['low'] * full, .3)
        a = np.clip(-v / up, 0, 2.2); b = np.clip(low / lo, 0, 2.2); roll = lambda q: np.where(q < 2.2, q ** .55 * np.exp(-(q / 1.05) ** 2.2) * 1.55, 0); h = np.where(v < 0, M['puff'][0] * full * roll(a), M['puff'][1] * full * roll(b)); line = np.exp(-(np.where(v < 0, v, np.maximum(low, 0)) / .55) ** 2) * M['tuck'] * ss(1.12, .9, t)
        cx = np.abs(x) - M['half'] - .8 * self.u; cy = y - self.edges(np.full_like(x, M['half']))[0]; return h - line - M.get('dimple', .35) * np.exp(-(cx / (1.5 * self.u)) ** 2 - (cy / (1.9 * self.u)) ** 2)

    def rim(self, key, a):
        """edge of an open mouth, a = 0 in the middle to pi/2 at the corner -> x, row, and the direction away from the opening"""
        M = self.T['mouth']; r, p = (M['y'], M['power'][0]) if key == 0 else (M['y'] + M['open'], M['power'][1]); f = lambda a: np.stack([M['half'] * np.sin(a), M['corner'] + (r - M['corner']) * np.maximum(np.cos(a), 1e-9) ** p], -1); P = f(a); G = f(np.minimum(a + 1e-3, np.pi / 2)) - f(np.maximum(a - 1e-3, 0)); G /= np.linalg.norm(G, axis=-1, keepdims=True)
        N = np.stack([G[..., 1], -G[..., 0]], -1) * (1 if key == 0 else -1); k = (np.sin(a) ** 8)[..., None]; N = N * (1 - k) + np.array([1., 0]) * k; return P, N / np.linalg.norm(N, axis=-1, keepdims=True)

    def lip_width(self, key, a): M = self.T['mouth']; t = np.sin(a) ** 3; return (M['up'], M['low'])[key] * (1 - t) + M.get('side', (.7 * M['up'], 0))[0] * t

    def round_lips(self, x, y):
        """open mouth, mouth['corner'] = row of the corner: lips go round the opening. -> distance from the edge in lip widths, share of the upper lip, inside the opening, distance in px"""
        M = self.T['mouth']; a = np.linspace(0, np.pi / 2, 120); ax = np.abs(x); s, l = self.edges(x); inside = (y > s) & (y < l) & (ax < M['half']); q = np.full(len(x), 9.); far = np.full(len(x), 99.); up = np.zeros(len(x)); reach = 3 * max(M['up'], M['low'])
        on = np.flatnonzero((ax < M['half'] + reach) & (y > min(M['y'], M['corner']) - reach) & (y < max(M['y'] + M['open'], M['corner']) + reach)); D, B = [], []
        for key in (0, 1):
            P, _ = self.rim(key, a); w = self.lip_width(key, a); d = np.empty(len(on)); j = np.empty(len(on), int)
            for i in range(0, len(on), 4000): o = on[i:i + 4000]; e = (ax[o][:, None] - P[:, 0]) ** 2 + (y[o][:, None] - P[:, 1]) ** 2; j[i:i + 4000] = e.argmin(1); d[i:i + 4000] = np.sqrt(e.min(1))
            D.append(d); B.append(d / w[j])
        k = D[1] ** 3 / np.maximum(D[0] ** 3 + D[1] ** 3, 1e-9); up[on] = k; q[on] = B[0] * k + B[1] * (1 - k); far[on] = np.minimum(*D); g = np.where(inside, -1, 1); return q * g, up, inside, far * g

    def lid_height(self, x, y):
        """rows above the edge of the upper lid (px), and how far along the lid"""
        E = self.E; C = catmull(E['rim'][0] if 'rim' in E else E['upper'], 60); X = E['x'] + C[:, 0]; Y = E['y'] - C[:, 1]; d = np.stack([np.abs(x)[:, None] - X, y[:, None] - Y], -1); i = np.argmin((d ** 2).sum(-1), 1)
        G = np.gradient(np.stack([X, Y], 1), axis=0); G /= np.linalg.norm(G, axis=1, keepdims=True); v = d[np.arange(len(x)), i]; return v[:, 0] * G[i, 1] - v[:, 1] * G[i, 0], i / 59

    def crease(self, x, y, pts, depth, width, bulge=.5, spread=2.2, ends=(.2, .2)):
        """a soft fold along a line (x, y): a valley, and a roll beside it on the outer side. Laugh lines, bags, jowls"""
        L = catmull(np.array(pts, float), 40); d = np.stack([np.abs(x)[:, None] - L[:, 0], y[:, None] - L[:, 1]], -1); i = np.argmin((d ** 2).sum(-1), 1); G = np.gradient(L, axis=0); G /= np.linalg.norm(G, axis=1, keepdims=True); v = d[np.arange(len(x)), i]; s = v[:, 0] * G[i, 1] - v[:, 1] * G[i, 0]; far = np.abs(v[:, 0] * G[i, 0] + v[:, 1] * G[i, 1])
        t = i / 39; f = ss(0, max(ends[0], 1e-3), t) * ss(1, 1 - max(ends[1], 1e-3), t) * np.exp(-(far / (2 * width)) ** 2); return f * depth * (-np.exp(-(s / width) ** 2) + bulge * np.exp(-((s - spread * width) / (spread * .75 * width)) ** 2))

    def folded(self, x, y):
        """0 to 1: how deep in a crease of the table a point lies (for the pigment that gathers there)"""
        out = np.zeros(len(x))
        for c in self.T.get('creases', []): out = np.maximum(out, -self.crease(x, y, **{**c, 'bulge': 0}) / max(self.u, c['depth']))
        return np.clip(out, 0, 1)

    def __call__(self, P, fine=True):
        F = self.smooth(P); x, y = F[:, 0], F[:, 2]; u = self.u; front = ss(0, 12 * u, F[:, 1] - self.c[1] + 12.2 * u); q = np.abs(x) - self.c[0]
        rad = self.R + self.E.get('lid_thick', 1.9) * u; e = np.hypot(q, y - self.c[2]) / rad; ball = self.c[1] + rad * (np.sqrt(1 - np.minimum(e, .95) ** 2) - np.maximum(e - .95, 0) * 3.04); near = e < 1.3; keep = (1 - self.temple(P))          # past the edge of the ball it runs on as a cone: no step
        F[:, 1] += np.where(near, smax(F[:, 1], ball, 1.2 * u) - F[:, 1], 0) * keep; F[:, 1] += front * (self.nose(x, y) + self.lips(x, y))
        if 'ball' in self.T['nose_form']: F[:, 1] = self.nose_ball(F)
        if 'wings' in self.T['nose_form']: F[:, 1] = self.wings(F)
        if 'dent' in self.T['nose_form']: hx, hy, rx, ry, hd = self.T['nose_form']['dent']; F[:, 1] -= hd * np.exp(-((np.abs(x) - hx) / rx) ** 2 - ((y - hy) / ry) ** 2)          # nostrils pressed into the ball
        for c in self.T.get('creases', []): F += self.out(F) * (front * self.crease(x, y, **c))[:, None]
        if fine:
            f = self.T['fold']; v, t = self.lid_height(x, y); a = ss(.12, .5, t) * ss(1.0, .85, t); g = v - f['up'] * (.45 + .55 * np.sin(np.pi * np.clip(t, 0, 1)) ** .6)
            F[:, 1] += front * a * f['depth'] * (-np.exp(-(g / f['width']) ** 2) + .35 * np.exp(-((g - 1.7 * u) / (1.5 * u)) ** 2)) * (v > .5)
        return F
