"""Thick soft clothes as rolled tubes: a sleeve, a trouser leg, a sweater body is a function (angle, 0..1 along) -> point. Folds are
sharp valleys between fat rolls and are part of that function, so the film model samples them finely and the game model gets its rows
exactly where the cloth bends. Coordinates in sheet pixels (x, depth, y-down)."""
import numpy as np
from . import wear as W
from .shape import catmull, smooth_lerp
from .face import HeadSurface

TAU = 2 * np.pi


def ang(a, b): return (a - b + np.pi) % TAU - np.pi


def pinch(d, w): r = np.sqrt(d * d + (.18 * w) ** 2); return -np.exp(-r / w) + .42 * np.exp(-((r - 2.3 * w) / (1.25 * w)) ** 2)


def rolls(table):
    """f(a, t) -> height in pixels. rows: (t, tilt, depth, width in t, middle angle, reach in radians): a valley round the tube"""
    def f(a, t):
        h = np.zeros(np.broadcast(a, t).shape)
        for t0, tilt, dep, w, a0, reach in table:
            q = ang(a, a0); k = 1. if reach >= np.pi else np.cos(np.clip(q / reach, -1, 1) * np.pi / 2) ** .7; h = h + dep * k * pinch(t - t0 - tilt * np.sin(q) - .012 * np.sin(3 * q + t0 * 40), w * (.75 + .25 * k))
        return h
    return f


def grid(at, m, n, film, dense=110, a0=0., joint=None):
    """samples at(a, t) as rows x columns; in the game model the rows gather where the profile bends and at `joint` = (t, half width, weight), where a knee bends the cloth. returns V (rows, m, 3), a, t"""
    a = a0 + np.linspace(0, TAU, m, endpoint=False)
    if film: t = np.linspace(0, 1, n)
    else:
        q = np.linspace(0, 1, dense); P = np.stack([at(a, np.full(m, s)) for s in q]); c = np.linalg.norm(P[2:] - 2 * P[1:-1] + P[:-2], axis=2); c = np.r_[0, c.mean(1), 0]; c = np.convolve(c, np.ones(3) / 3, 'same'); c = .35 + c / max(c.mean(), 1e-9); c = c + (joint[2] * np.exp(-((q - joint[0]) / joint[1]) ** 2) if joint else 0); s = np.r_[0, np.cumsum((c[1:] + c[:-1]) / 2)]; t = np.interp(np.linspace(0, 1, n), s / s[-1], q)
    return np.stack([at(a, np.full(m, s)) for s in t]), a, t


def skin(P, centre=None, closed=True):
    """rows x columns x 3 -> V, F with strip UVs, normals outward"""
    n, m = P.shape[:2]; V = P.reshape(-1, 3); F = [(i * m + k, i * m + (k + 1) % m, (i + 1) * m + (k + 1) % m, (i + 1) * m + k) for i in range(n - 1) for k in range(m if closed else m - 1)]; c = np.repeat(P.mean(1), m, 0) if centre is None else np.asarray(centre, float)
    if (W.normals(V, F) * (V - c)).sum() < 0: F = [f[::-1] for f in F]
    u = np.linalg.norm(np.diff(np.concatenate([P, P[:, :1]], 1), axis=1), axis=2).mean(0); u = np.r_[0, np.cumsum(u)]; v = np.r_[0, np.cumsum(np.linalg.norm(np.diff(P, axis=0), axis=2).mean(1))]; uv = []
    for f in F:
        i0 = min(k // m for k in f); c0 = {k % m for k in f}; wrap = c0 == {0, m - 1} and m > 2
        for k in f: c = k % m; uv.append((u[m if wrap and c == 0 else c], v[k // m]))
    G = W.Faces(F); G.uv = np.array(uv); G.keep = True; return V, G


def inside(V, F, th, border=True):
    """second layer below, joined at the open borders; the game model only gets a narrow turned-in lip"""
    N = W.normals(V, F); be = W.border_edges(F); G = W.Faces(F); uv = F.uv; n = len(V)
    if W.LOW:
        ids = sorted({i for e in be for i in e}); ix = {v: n + k for k, v in enumerate(ids)}; V2 = np.vstack([V, V[ids] - N[ids] * th]); G += [(j, i, ix[i], ix[j]) for i, j in be]
    else: V2 = np.vstack([V, V - N * th]); G += [tuple(i + n for i in f[::-1]) for f in F] + [(j, i, i + n, j + n) for i, j in be]
    extra = sum(len(f) for f in G[len(F):]); lip = []; far = uv.max(0)[0] + 6; s = 0.
    for f in G[len(F):]:
        if len(f) == 4 and (W.LOW or f in ()): l = np.linalg.norm(V2[f[0]] - V2[f[1]]); lip += [(far, s + l), (far, s), (far + th, s), (far + th, s + l)]; s += l
        else: lip += [(far + 40, 0)] * len(f)
    G.uv = np.vstack([uv, np.array(lip).reshape(-1, 2)]) if extra else uv; G.keep = True; return V2, G


class Trunk:
    """body of a sweater: rows (y, half width, front, side, back, exponent); valleys as in rolls(); lean moves the hem down in front"""

    def __init__(self, rows, valleys=(), lean=0., dip=0.): self.dip = dip; self.H = HeadSurface(rows); self.y0, self.y1 = rows[0][0], rows[-1][0]; self.f = rolls(valleys); self.lean = lean; self.rise = None

    def up(self, P):
        """level sections -> the cloth: at the shoulders and behind the neck the trunk may stand higher than in front. rise = (|x|, height of the level edge there, how far it goes up), reach downwards, (how far it goes up behind, depth from where on, over what way)"""
        if self.rise is None: return P
        (x, y, h), far, (hb, db, wb) = self.rise; q = np.abs(P[..., 0]); s = np.clip((P[..., 2] - np.interp(q, x, y)) / far, 0, 1); k = np.clip((db - P[..., 1]) / wb, 0, 1); h, hb = np.interp(q, x, h), np.interp(q, x, hb); h = h + np.maximum(hb - h, 0) * k * k * (3 - 2 * k); P = P.copy(); P[..., 2] = P[..., 2] - h * (1 - s * s * (3 - 2 * s)); return P

    def flat(self, P):
        """the way back"""
        if self.rise is None: return P
        Q = P.copy()
        for _ in range(12): Q[..., 2] = Q[..., 2] + P[..., 2] - self.up(Q)[..., 2]
        return Q

    def at(self, a, t, off=0.):
        phi = ang(a, 0); y = self.y0 + (self.y1 - self.y0) * t; y = y + self.dip * np.clip(np.cos(phi), 0, 1) ** 1.5 * np.clip(1 - t / .3, 0, 1) ** 1.5; P = self.H.at(phi, y); c = self.H.row(y)[..., 2]; d = P - np.stack([0 * y, c, y], -1); d = d / np.maximum(np.linalg.norm(d, axis=-1, keepdims=True), 1e-6); P = P + d * (self.f(a, t) + off)[..., None]; P[..., 2] += self.lean * np.cos(phi) * t; return self.up(P)

    def t(self, y): return (y - self.y0) / (self.y1 - self.y0)


class Limb:
    """sleeve: rows (centre, axis, half height, half depth); a = 0 outer/upper side, pi/2 front, pi under the arm"""

    def __init__(self, rows, valleys=(), p=2.15):
        self.k = np.linspace(0, 1, len(rows)); self.C = np.array([r[0] for r in rows], float); s = np.r_[0, np.cumsum(np.linalg.norm(np.diff(self.C, axis=0), axis=1))]; self.k = s / s[-1]; self.len = s[-1]; self.X = np.array([r[1] for r in rows], float); self.R = np.array([r[2:4] for r in rows], float); self.f = rolls(valleys); self.p = p

    def frame(self, t): c = smooth_lerp(t, self.k, self.C); x = smooth_lerp(t, self.k, self.X); x = x / np.linalg.norm(x, axis=-1, keepdims=True); return c, x, np.stack([x[..., 2], 0 * x[..., 0], -x[..., 0]], -1), smooth_lerp(t, self.k, self.R)

    def at(self, a, t, off=0.):
        c, x, u, R = self.frame(t); ca, sa = np.cos(a), np.sin(a); r = (np.abs(ca) ** self.p + np.abs(sa) ** self.p) ** (-1 / self.p); q = u * (ca * r * R[..., 0])[..., None] + np.array([0, 1., 0]) * (sa * r * R[..., 1])[..., None]; n = q / np.linalg.norm(q, axis=-1, keepdims=True); return c + q + n * (self.f(a, t) + off)[..., None]


class Leg:
    """one trouser leg with its half of the seat. rows (y, inner x, outer x, front, back); above `crotch` the inner wall lies in the
    middle seam. a = 0 front, pi/2 outer side, pi back, 3pi/2 inner side"""

    def __init__(self, rows, crotch, valleys=(), hem=0., p=2.3): self.T = np.array(rows, float); self.c = crotch; self.y0, self.y1 = rows[0][0], rows[-1][0]; self.f = rolls(valleys); self.hem = hem; self.p = p

    def t(self, y): return (y - self.y0) / (self.y1 - self.y0)

    def at(self, a, t, off=0.):
        y = self.y0 + (self.y1 - self.y0) * t; x0, x1, df, db = smooth_lerp(y, self.T[:, 0], self.T[:, 1:]).T; ca, sa = np.cos(a), np.sin(a); r = (np.abs(ca) ** self.p + np.abs(sa) ** self.p) ** (-1 / self.p)
        leg = np.stack([(x0 + x1) / 2 + sa * r * (x1 - x0) / 2, (df + db) / 2 + ca * r * (df - db) / 2], -1)
        b = np.where(sa >= 0, a % TAU, 0); q = 2.5; cb, sb = np.cos(b), np.sin(b); rb = (np.abs(cb) ** q + np.abs(sb) ** q) ** (-1 / q); seat = np.stack([sb * rb * x1, (df + db) / 2 + cb * rb * (df - db) / 2], -1); s = np.clip((a % TAU - np.pi) / np.pi, 0, 1); inner = np.stack([0 * s, db + (df - db) * s], -1); seat = np.where((sa >= 0)[..., None], seat, inner)
        k = np.clip((y - self.c + 16) / 32, 0, 1); k = (k * k * (3 - 2 * k))[..., None]; Q = seat * (1 - k) + leg * k; c = np.stack([(x0 + x1) / 2, (df + db) / 2], -1); n = Q - c; n = n / np.maximum(np.linalg.norm(n, axis=-1, keepdims=True), 1e-6); h = self.f(a, t) * np.clip((Q[..., 0] - .5) / 12, 0, 1) + off; Q = Q + n * h[..., None]; Q[..., 0] = np.maximum(Q[..., 0], 0); return np.concatenate([Q, (y + self.hem * -ca * np.clip((t - .8) / .2, 0, 1))[..., None]], -1)


def ring(at, t, off=0., n=64, a0=0.): """points and outward normals round a tube"""; a = a0 + np.linspace(0, TAU, n, endpoint=False); P = at(a, np.full(n, float(t)), off); c = P.mean(0); T = np.roll(P, -1, 0) - np.roll(P, 1, 0); q = at(a, np.full(n, float(t)), off + 2) - P; return P, q / np.linalg.norm(q, axis=1, keepdims=True)


def band(P, N, axis, prof, ribs=0, depth=1.2, seg=None, fine=8):
    """ribbed cuff or waistband on a ring of points: prof = [(along the axis, out)...]; ribs = number of ribs (film model only)"""
    n = len(P); axis = np.asarray(axis, float); axis = np.tile(axis, (n, 1)) if axis.ndim == 1 else axis; axis = axis / np.linalg.norm(axis, axis=1, keepdims=True); m = ribs * fine if not W.LOW and ribs else (seg or W.few(n, .42, 14)) if W.LOW else n; q = np.linspace(0, n, m, endpoint=False); w = lambda A: np.stack([np.interp(q, np.arange(n + 1), np.r_[A[:, k], A[:1, k]]) for k in range(3)], 1); P, N, X = w(P), w(N), w(axis)
    prof = np.array(prof, float); k = np.linspace(0, 1, 4 * len(prof)) if not W.LOW else None
    if k is not None: prof = catmull(prof, k)
    rib = np.cos(q / n * TAU * ribs) if not W.LOW and ribs else np.zeros(m); rib = np.sign(rib) * np.abs(rib) ** .7; top = prof[:, 1].max(); rows = [P + X * z + N * (o + depth * rib * np.clip(o / max(top, 1e-6), 0, 1) ** 1.3)[:, None] for z, o in prof]; return skin(np.stack(rows))


def rope(P, r, turns, m=16, up=(0, 1, 0)):
    """twisted cord: three strands in the film model, a plain tube with the right thickness in the game"""
    if W.LOW: return W.tube(P, r, 8, up=up)
    n = max(24, int(turns * 16)); C = catmull(np.array(P, float), n); T = np.gradient(C, axis=0); T /= np.linalg.norm(T, axis=1, keepdims=True); U = np.asarray(up, float) - (T @ np.asarray(up, float))[:, None] * T; U /= np.linalg.norm(U, axis=1, keepdims=True); B = np.cross(T, U); a = np.linspace(0, TAU, 30, endpoint=False); R = [C[i] + r * (1 - .24 * (1 - np.abs(np.cos(1.5 * (a - TAU * turns * i / n / 3 * 3)))) ** 1.2)[:, None] * (np.cos(a)[:, None] * U[i] + np.sin(a)[:, None] * B[i]) for i in range(n)]; V, F = skin(np.stack(R)); F.append(tuple(range(30))); F.append(tuple(range(len(V) - 30, len(V)))); F.uv = np.vstack([F.uv, np.zeros((60, 2))]); return V, F
