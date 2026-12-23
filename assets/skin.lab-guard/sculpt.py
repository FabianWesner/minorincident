"""Lab guard, authored from nothing on the rest joints of his rig.

Game metres: x forward, y up, z to his right. Every piece is a grid of rings with its own rectangular chart, so
paint.py can draw straight on the chart. The body is symmetric: his left is the mirror image and shares the paint;
radio, badge, watch and belt gear are single pieces. All three tiers use the same charts, so one painting serves them.
The head is drawn in its own frame (forward, up, side from the neck joint) and tipped up by TILT, as the rig carries it.
"""

import json
from pathlib import Path

import numpy as np
from scipy.interpolate import PchipInterpolator
from scipy.spatial import cKDTree

ROOT = Path(__file__).resolve().parents[2]
RIG = json.loads((ROOT / ".cache/assets/figures/lab-guard.lod0.json").read_text())["bones"]
NAMES = [b["name"] for b in RIG]
J = {b["name"]: np.array(b["point"], float) for b in RIG}
TILT = 0.44
NECK = J["head"]
C, S = np.cos(TILT), np.sin(TILT)
EYE_V, EYE_W, EYE_RW, EYE_RV = 0.119, 0.050, 0.0285, 0.0245
MOUTH_V = 0.044


def from_head(q):
    q = np.asarray(q, float)
    return np.stack([NECK[0] + q[..., 0] * C - q[..., 1] * S, NECK[1] + q[..., 0] * S + q[..., 1] * C, q[..., 2]], -1)


def to_head(p):
    x, y = p[..., 0] - NECK[0], p[..., 1] - NECK[1]
    return np.stack([x * C + y * S, -x * S + y * C, p[..., 2]], -1)


def step(a, b, x):
    t = np.clip((np.asarray(x, float) - a) / (b - a), 0, 1)
    return t * t * (3 - 2 * t)


def curve(rows, at):
    r = np.array(sorted(rows), float)
    return [PchipInterpolator(r[:, 0], r[:, k])(np.clip(at, r[0, 0], r[-1, 0])) for k in range(1, r.shape[1])]


def spow(v, k):
    return np.sign(v) * np.abs(v) ** k


def rigid(name):
    return lambda p: [(name, 1.0)]


def between(a, b, t):
    t = float(np.clip(t, 0, 1))
    return [(n, round(w, 4)) for n, w in ((a, 1 - t), (b, t)) if w > 1e-3]


def arc(points):
    d = np.r_[0, np.cumsum(np.linalg.norm(np.diff(points, axis=0), axis=1))]
    return d / max(d[-1], 1e-9)


class Body:
    def __init__(self, lod):
        self.lod = lod
        self.v, self.f, self.uv, self.w, self.part, self.charts, self.grids = [], [], [], [], [], {}, {}

    def grid(self, part, rows, weights, us=None, vs=None, closed=False, out=None, gain=1.0, flip=None, mirror=False):
        """Rings of points. `us` has one entry more than a closed ring has points. Collapsed rows close an end."""
        r = np.asarray(rows, float)
        m, n = r.shape[:2]
        wrap = np.concatenate([r, r[:, :1]], 1) if closed else r
        wide = np.linalg.norm(np.diff(wrap, axis=1), axis=2).sum(1)
        middle = wrap[:, wrap.shape[1] // 2]
        us = np.linspace(0, 1, wrap.shape[1]) if us is None else np.asarray(us, float)
        vs = arc(wrap.mean(1) if closed else middle) if vs is None else np.asarray(vs, float)
        span = np.ptp(us)
        if part not in self.charts:
            tall = np.linalg.norm(np.diff(wrap, axis=0), axis=2).sum(0).mean()
            folded = len(np.unique(us.round(6))) < len(us)
            self.charts[part] = (np.percentile(wide, 80) / span * (0.5 if folded else 1) * gain, tall / np.ptp(vs) * gain)
            self.grids[part] = (wrap, us, vs)
        points = r.reshape(-1, 3)
        # Weld what coincides within the piece.
        _, first, back = np.unique(points.round(6), axis=0, return_index=True, return_inverse=True)
        back = back.ravel()
        faces, uv = [], []
        for j in range(m - 1):
            for i in range(wrap.shape[1] - 1):
                k = (i + 1) % n
                a, b, c, d = j * n + i, j * n + k, (j + 1) * n + k, (j + 1) * n + i
                A, B, D, E = (us[i], vs[j]), (us[i + 1], vs[j]), (us[i + 1], vs[j + 1]), (us[i], vs[j + 1])
                for tri, t in (((a, b, c), (A, B, D)), ((a, c, d), (A, D, E))) if (i + j) % 2 else (((a, b, d), (A, B, E)), ((b, c, d), (B, D, E))):
                    tri = [back[q] for q in tri]
                    if len(set(tri)) == 3:
                        faces.append(tri)
                        uv.append(t)
        points = points[first]
        faces, uv = np.array(faces), np.array(uv)
        tri = points[faces]
        normal = np.cross(tri[:, 1] - tri[:, 0], tri[:, 2] - tri[:, 0])
        core = points.mean(0) if out is None else np.asarray(out, float)
        # A limb is judged from its own axis, a sheet from the point behind it.
        if out is None and closed:
            mids = wrap[:, :-1].mean(1)
            core = mids[np.linalg.norm(tri.mean(1)[:, None] - mids[None], axis=2).argmin(1)]
        if (np.einsum("ij,ij->i", tri.mean(1) - core, normal) < 0).sum() * 2 > len(faces) if flip is None else flip:
            faces, uv = faces[:, ::-1], uv[:, ::-1]
        for side in (1, -1) if mirror else (1,):
            p = points * [1, 1, side]
            base = len(self.v)
            self.v += p.tolist()
            self.f += ((faces if side > 0 else faces[:, ::-1]) + base).tolist()
            self.uv += [[(part, *c) for c in t] for t in (uv if side > 0 else uv[:, ::-1])]
            self.part += [part] * len(p)
            self.w += [weights(q) if side > 0 else [(other(n_), w) for n_, w in weights(q * [1, 1, -1])] for q in p]


def other(name):
    return name[:-1] + "L" if name.endswith("R") else name


def tube(path, n, up=(1.0, 0.0, 0.0), power=1.0, start=0.0, close=(False, False)):
    """Rings along x, y, z, half width across `up`, half width along `up`. Angle 0 looks along `up`."""
    p = np.asarray(path, float)
    t = start + np.arange(n) * 2 * np.pi / n
    s, c = spow(np.sin(t), power), spow(np.cos(t), power)
    out = []
    for i in range(len(p)):
        d = p[min(i + 1, len(p) - 1), :3] - p[max(i - 1, 0), :3]
        d /= max(np.linalg.norm(d), 1e-9)
        a = np.asarray(up, float) - d * (d @ np.asarray(up, float))
        a /= max(np.linalg.norm(a), 1e-9)
        b = np.cross(d, a)
        out.append(p[i, :3] + c[:, None] * a * p[i, 4] + s[:, None] * b * p[i, 3])
    if close[0]:
        out.insert(0, np.tile(out[0].mean(0), (n, 1)))
    if close[1]:
        out.append(np.tile(out[-1].mean(0), (n, 1)))
    return np.array(out)


def pick(rows, lod, one, two):
    return rows if lod == 0 else [rows[i] for i in (one if lod == 1 else two)]


# ---------------------------------------------------------------- head
FACE = [  # height, half width, front, back
    (-0.022, 0.026, 0.070, -0.010), (-0.012, 0.048, 0.096, -0.030), (0.004, 0.061, 0.111, -0.050), (0.024, 0.076, 0.119, -0.065), (0.046, 0.088, 0.121, -0.078), (0.080, 0.098, 0.120, -0.092),
    (0.120, 0.101, 0.117, -0.100), (0.155, 0.100, 0.114, -0.102), (0.190, 0.096, 0.106, -0.098), (0.220, 0.086, 0.090, -0.088),
]


def face_at(turn, v):
    turn, v = np.broadcast_arrays(np.asarray(turn, float), np.asarray(v, float))
    w0, f, b = curve(FACE, v)
    s, c = np.sin(turn), np.cos(turn)
    w = spow(s, 0.86) * w0
    u = np.where(c > 0, spow(c, 0.72) * f, spow(c, 0.9) * -b)
    a, ahead = np.abs(w), step(0.0, 0.4, c)
    bump = lambda cw, cv, rw, rv: np.exp(-(((a - cw) / rw) ** 2) - ((v - cv) / rv) ** 2)
    e = np.hypot((a - EYE_W) / EYE_RW, (v - EYE_V) / EYE_RV)
    # A round bulb of a nose with soft wings under a broad bridge.
    lift = 0.010 * np.exp(-((a / 0.0310) ** 2) ** 1.5 - (((v - 0.0790) / 0.0265) ** 2) ** 1.7)
    lift += 0.0250 * np.sqrt(np.clip(1 - (a / 0.0310) ** 2 - ((v - 0.0790) / 0.0262) ** 2, 0, 1))
    lift += 0.006 * bump(0.0270, 0.076, 0.009, 0.011) + 0.008 * bump(0, 0.112, 0.014, 0.024)
    lift -= 0.007 * np.exp(-((e / 1.25) ** 4)) - 0.008 * np.sqrt(np.clip(1 - (e / 1.05) ** 2, 0, 1))
    lift += 0.005 * bump(0.045, 0.158, 0.035, 0.012) + 0.009 * bump(0.060, 0.062, 0.032, 0.036)
    lift += 0.0045 * bump(0, 0.036, 0.022, 0.006) + 0.004 * bump(0, 0.054, 0.022, 0.006) - 0.003 * bump(0, MOUTH_V, 0.03, 0.003)
    lift += 0.010 * bump(0, 0.010, 0.028, 0.015)
    return np.stack([u + lift * ahead, v, w], -1)


# Most of the chart belongs to the front of the face.
FACE_S = lambda turn: np.interp(np.abs(turn), np.radians([0, 75, 110, 180]), [0, 0.74, 0.88, 1])


def head(g):
    half = [[0, 6.5, 12.5, 18.5, 26, 36, 47, 61, 82, 115, 180], [0, 24, 50, 90, 180], [0, 70, 112, 180]][g.lod]
    turns = np.radians(np.r_[-np.array(half[:0:-1]), half])
    vs = [[-0.022, -0.012, 0.004, 0.020, 0.034, 0.044, 0.0515, 0.0565, 0.0635, 0.0730, 0.0840, 0.0940, 0.1020, 0.119, 0.140, 0.158, 0.205], [-0.020, 0.030, 0.085, 0.2], [-0.02, 0.05, 0.2]][g.lod]
    rows = [from_head(face_at(turns, v)) for v in vs]
    rows.insert(0, np.tile(from_head([0.03, -0.022, 0]), (len(turns), 1)))
    at = np.interp(np.r_[-0.03, vs], [-0.03, 0.205], [0, 1])
    g.grid("face", rows, rigid("head"), us=FACE_S(turns), vs=at, out=from_head([0, 0.09, 0]), gain=1.9)
    if g.lod == 2:
        return
    if g.lod == 0:
        n = 8
        a = np.arange(n) * 2 * np.pi / n
        wide, tall = 0.031 * (1 + 0.24 * np.sin(a)), 0.046 * (1 + 0.08 * np.sin(a))
        at = lambda k, z, dv=0: np.column_stack([-0.002 + np.cos(a) * wide * k - 0.006 * np.sin(a) * k, 0.073 + dv + np.sin(a) * tall * k, z - 0.012 * np.cos(a) * k])
        rings = [at(0.62, 0.088), at(0.94, 0.108), at(1.0, 0.121), at(0.90, 0.132), at(0.72, 0.130), at(0.50, 0.121), at(0.0, 0.119)]
        g.grid("ear", from_head(rings), rigid("head"), closed=True, vs=[0, 0.25, 0.38, 0.5, 0.62, 0.8, 1], out=from_head([0, 0.073, 0.10]), mirror=True, gain=1.1)
    else:
        a = np.radians([90, 210, 330])
        at = lambda k, z: np.column_stack([np.cos(a) * 0.03 * k, 0.073 + np.sin(a) * 0.046 * k, np.full(3, z)])
        g.grid("ear", from_head([at(1.0, 0.09), at(0.9, 0.126), at(0, 0.122)]), rigid("head"), closed=True, vs=[0, 0.5, 1], out=from_head([0, 0.073, 0.08]), mirror=True)


# ---------------------------------------------------------------- hair
def lock(g, a, top, b, tip, half, off, curl):
    """A curl: it swells below the cap, hugs the head and flicks its thin end up to one side."""
    path = []
    way = 1 if int(a * 7 + top * 1000) % 2 else -1
    drop = top - tip
    for k, wide, out, wave, up in ((0, 0.70, 0.0, 0, 0), (0.30, 1.16, 1.0, -7, 0), (0.60, 1.08, 1.20, -6, 0), (0.90, 0.74, 1.0 + 0.7 * curl, 9, 0), (1, 0.14, 0.9 + 1.6 * curl, 25, 0.22)):
        ang, v = np.radians(a + (b - a) * k**1.2 + way * wave * min(1, drop / 0.06)), top + (tip - top) * k + up * drop
        p = face_at(ang, max(v, 0.0)) + [0, min(v, 0.0), 0]
        away = np.array([np.cos(ang), 0, np.sin(ang)])
        path.append((*(p + away * (0.006 + off * out)), half * 1.45 * wide, 0.0140 * wide + 0.0008))
    up = np.array([np.cos(np.radians(a)), 0.15, np.sin(np.radians(a))])
    seed = (a * 0.37 + tip * 31) % 0.7
    g.grid("lock", from_head(tube(path, 3, up=up)), rigid("head"), closed=True, us=seed + np.linspace(0, 0.3, 4), vs=[0, 0.28, 0.6, 0.9, 1], mirror=True)


def hair(g):
    turns = [[72, 84, 96, 112, 130, 150, 170, 180], [80, 125, 180], [80, 112, 180]][g.lod]
    low = np.interp(turns, [72, 84, 96, 112, 180], [0.125, 0.115, 0.125, 0.045, 0.012])
    low = low - 0.035 * (g.lod == 2) * (np.array(turns) > 100)
    sides = np.r_[turns, -np.array(turns[:-1])[::-1]]
    lows = np.r_[low, low[:-1][::-1]]
    rows = []
    for k, off in ((0, -0.004), (0.12, 0.009), (0.55, 0.013), (1, 0.010)) if g.lod == 0 else ((0, 0.018 + (g.lod - 1) * 0.040 * step(80, 180, np.abs(sides))), (1, 0.012 + 0.008 * (g.lod - 1))):
        q = face_at(np.radians(sides), lows + (0.205 - lows) * k)
        t = np.radians(sides)
        rows.append(q + np.column_stack([np.cos(t) * off, 0 * t, np.sin(t) * off]))
    g.grid("hair", from_head(rows), rigid("head"), us=np.abs(np.r_[np.linspace(-1, 0, len(turns)), np.linspace(0, 1, len(turns))[1:]]), vs=np.linspace(0, 1, len(rows)), out=from_head([0.0, 0.1, 0]))
    if g.lod:
        return
    # Short tousled locks: root turn, root height, tip turn, tip height, half width, stand-off, flick.
    for row in (
        (66, 0.194, 73, 0.098, 0.011, 0.006, -0.3), (77, 0.192, 70, 0.114, 0.013, 0.010, 0.5), (60, 0.198, 50, 0.166, 0.011, 0.006, 0.4),
        (98, 0.196, 90, 0.138, 0.018, 0.015, 0.4), (122, 0.192, 112, 0.098, 0.016, 0.013, 1.2), (138, 0.194, 148, 0.108, 0.017, 0.017, 1.1), (154, 0.192, 144, 0.092, 0.017, 0.013, 1.1), (171, 0.194, 181, 0.104, 0.017, 0.017, 1.1),
        (115, 0.112, 114, 0.054, 0.013, 0.012, 1.2), (127, 0.118, 121, 0.038, 0.015, 0.012, 1.3), (143, 0.112, 152, 0.046, 0.016, 0.014, 1.3), (159, 0.116, 150, 0.030, 0.016, 0.012, 1.3), (174, 0.112, 183, 0.040, 0.016, 0.014, 1.3),
        (136, 0.062, 143, 0.014, 0.013, 0.008, 1.3), (165, 0.060, 158, 0.006, 0.014, 0.008, 1.3),
        (44, 0.200, 29, 0.178, 0.013, 0.003, 0.3), (18, 0.200, 7, 0.180, 0.013, 0.003, 0.3),
    ):
        lock(g, *row)


def cap_ring(turn, v0, slope, back, front, half, power=0.92):
    s, c = np.sin(turn), np.cos(turn)
    u = (front + back) / 2 + spow(c, power) * (front - back) / 2
    return np.stack([u, v0 + 0.007 + slope * u, spow(s, power) * half], -1)


BAND = [(0.182, 0.09, -0.112, 0.126, 0.106), (0.216, 0.13, -0.118, 0.132, 0.113)]
CROWN = [(0.213, 0.13, -0.116, 0.130, 0.111), (0.202, 0.17, -0.160, 0.156, 0.148), (0.212, 0.21, -0.186, 0.176, 0.171), (0.244, 0.25, -0.193, 0.181, 0.177), (0.280, 0.26, -0.178, 0.168, 0.162), (0.308, 0.26, -0.136, 0.128, 0.124), (0.325, 0.25, -0.074, 0.068, 0.068)]
CREST = slice(1, 6)  # the rings of the crown that its crest lies on


def crown_ring(turn, k):
    """The soft crown sags over the band: round, lower and wider on his right, with a slack fold."""
    ring = cap_ring(turn, *CROWN[k], power=1.0)
    slack = [0, 0.5, 1, 1, 0.9, 0.7, 0.4][k]
    ring[..., 1] -= slack * (0.015 * np.sin(turn) + 0.0040 * np.sin(3 * turn + 0.8))
    ring[..., 2] *= 1 + 0.035 * slack * np.sin(turn)
    return ring


def cap(g):
    half = [np.linspace(0, 180, 12), [0, 45, 100, 180], [0, 60, 120, 180]][g.lod]
    t = np.radians(np.r_[-np.array(half[:0:-1]), half])
    us = np.abs(t) / np.pi
    core = from_head([0, 0.22, 0])
    if g.lod < 2:
        g.grid("band", [from_head(cap_ring(t, *r)) for r in BAND], rigid("head"), us=us, vs=[0, 1], out=core, gain=1.1)
    crown = [from_head(crown_ring(t, k)) for k in pick(range(7), g.lod, (0, 2, 4), (0, 2, 4))]
    if g.lod == 2:
        crown[0] = from_head(cap_ring(t, *BAND[0]))
    crown.append(np.tile(from_head([0, 0.335, 0]), (len(t), 1)))
    at = np.array([0, 0.16, 0.30, 0.42, 0.58, 0.75, 0.90, 1])
    g.grid("crown", crown, rigid("head"), us=us, vs=pick(at, g.lod, (0, 2, 4, 7), (0, 2, 4, 7)), out=core)
    # Peak: thick, curved down at the sides.
    m = [11, 5, 3][g.lod]
    a = np.radians(np.linspace(-72, 72, m))
    inner = cap_ring(a, 0.190, 0.09, -0.112, 0.126, 0.107)
    reach = np.cos(np.linspace(-1, 1, m) * np.pi / 2) ** 0.6
    outer = inner + np.column_stack([0.062 * reach, -0.003 - 0.006 * reach - 0.026 * np.sin(a) ** 2, np.sin(a) * 0.016 * reach])
    middle = (inner + outer) / 2 + [0, 0.013, 0]
    down = np.array([0, 0.014, 0])
    rows = [inner, middle, outer, outer - down, middle - down * 1.6, inner - down * 1.2] if g.lod == 0 else [inner, outer]
    v = [0, 0.3, 0.6, 0.66, 0.8, 1] if g.lod == 0 else [0, 0.6]
    g.grid("peak", from_head(rows), rigid("head"), us=np.abs(np.linspace(-1, 1, m)), vs=v, flip=False, gain=0.9)
    crest = lambda at, way=(0.9, 0.10): shield(g, "badge", from_head(np.array([*at, 0.0])), from_head([*way, 0]) - from_head([0, 0, 0]), 0.037, 0.043, 0.011 if g.lod == 0 else 0.004, "head")
    if g.lod:
        # Flat on the one front face the crown has here.
        a, b = crown_ring(np.array(0.0), 2)[:2], crown_ring(np.array(0.0), 4)[:2]
        crest(a + (b - a) * 0.52, ((b - a)[1], -(b - a)[0]))
        return
    # Under side, so nobody looks into the cap.
    ring = cap_ring(t[:-1:2], *BAND[0]) + [0, 0.003, 0]
    g.grid("liner", from_head([ring, np.tile([0.0, 0.186, 0], (len(ring), 1))]), rigid("head"), closed=True, out=from_head([0, 0.5, 0]), gain=0.15)
    a = np.radians(61.0)
    c = cap_ring(np.array(a), 0.199, 0.11, -0.115, 0.129, 0.110)
    disc(g, "stud", from_head(c), from_head(c + [np.cos(a), 0, np.sin(a)]) - from_head(c), 0.0115, 0.008, "head", True, 6)
    crest((0.172, 0.290))
    # The crest lies on the curve of the crown.
    q = to_head(np.array(g.v[-13 if g.lod else -21 :]))
    top = np.array([crown_ring(np.array(0.0), k) for k in range(7)])[CREST]
    y = np.clip(q[:, 1], top[0, 1], top[-1, 1])
    front = PchipInterpolator(top[:, 1], top[:, 0])(y)
    q[:, 0] = front * np.sqrt(np.clip(1 - (q[:, 2] / PchipInterpolator(top[:, 1], [CROWN[k][4] for k in range(1, 6)])(y)) ** 2, 0, 1)) + (np.arange(len(q)) >= 10) * 0.017 + (np.arange(len(q)) == 20) * 0.005 - 0.009
    g.v[-len(q) :] = from_head(q).tolist()


def disc(g, part, centre, normal, radius, high, bone, mirror=False, n=7):
    normal = np.asarray(normal, float) / np.linalg.norm(normal)
    a = np.cross([0, 1, 0], normal)
    a /= np.linalg.norm(a)
    b = np.cross(normal, a)
    t = np.arange(n) * 2 * np.pi / n
    ring = lambda k, h: centre + (np.cos(t)[:, None] * a + np.sin(t)[:, None] * b) * radius * k + normal * h
    g.grid(part, [ring(1.0, -high * 0.4), ring(0.92, high * 0.7), ring(0, high)], rigid(bone), closed=True, vs=[0, 0.4, 1], out=centre - normal * 0.05, mirror=mirror, gain=1.3)


SHIELD = np.array([(0, 0.93), (0.55, 1.0), (0.98, 0.84), (0.92, 0.1), (0.72, -0.45), (0, -1.0)])


def shield(g, part, centre, normal, half, tall, thick, bone, gain=1.6, skin=None):
    """A crest seen from its front: the chart is the picture of it. `skin` drops points onto the cloth."""
    normal = np.asarray(normal, float) / np.linalg.norm(normal)
    across = np.cross([0, 1, 0], normal)
    across /= np.linalg.norm(across)
    up = np.cross(normal, across)
    q = SHIELD if g.lod == 0 else SHIELD[[0, 2, 3, 5]]
    q = np.concatenate([q, q[-2:0:-1] * [-1, 1]])
    n = len(q)
    place = lambda k, h: centre + (q[:, :1] * across * half + q[:, 1:] * up * tall) * k + normal * h
    rows = [place(1.0, -thick * 0.6), place(0.97, thick), place(0.0, thick * 1.35)]
    pts = np.array(rows)
    m, base = 3, None
    flat = np.stack([0.5 + q[:, 0] / 2 * 0.93, 0.5 + q[:, 1] / 2 * 0.93], -1)
    # Not a rectangle of rings: corners carry their own picture position.
    faces, uv, points = [], [], np.vstack([pts[0], pts[1], pts[2][:1]])
    for i in range(n):
        k = (i + 1) % n
        if g.lod:  # the front alone
            faces.append((n + i, n + k, 2 * n))
            uv.append((flat[i] * 0.94 + 0.03, flat[k] * 0.94 + 0.03, (0.5, 0.5)))
            continue
        faces += [(i, k, n + k), (i, n + k, n + i), (n + i, n + k, 2 * n)]
        uv += [(flat[i], flat[k], flat[k] * 0.94 + 0.03), (flat[i], flat[k] * 0.94 + 0.03, flat[i] * 0.94 + 0.03), (flat[i] * 0.94 + 0.03, flat[k] * 0.94 + 0.03, (0.5, 0.5))]
    faces = np.array(faces)
    tri = points[faces]
    normal_ = np.cross(tri[:, 1] - tri[:, 0], tri[:, 2] - tri[:, 0])
    if (normal_[0 if g.lod else 2 :: 1 if g.lod else 3] @ normal).sum() < 0:
        faces, uv = faces[:, ::-1], [t[::-1] for t in uv]
    base = len(g.v)
    g.v += points.tolist()
    g.f += (faces + base).tolist()
    g.uv += [[(part, *c) for c in t] for t in uv]
    g.part += [part] * len(points)
    g.w += [[(bone, 1.0)]] * len(points)
    g.charts.setdefault(part, (half * 2 * gain, tall * 2 * gain))


# ---------------------------------------------------------------- trunk
TRUNK = [  # y, half width, front, back
    (0.592, 0.150, 0.112, -0.112), (0.618, 0.156, 0.120, -0.120), (0.655, 0.168, 0.134, -0.132), (0.710, 0.162, 0.134, -0.130), (0.790, 0.166, 0.142, -0.132), (0.880, 0.192, 0.146, -0.134),
    (0.950, 0.208, 0.136, -0.130), (1.000, 0.206, 0.112, -0.120), (1.035, 0.192, 0.086, -0.106), (1.062, 0.138, 0.062, -0.090), (1.085, 0.090, 0.050, -0.074), (1.100, 0.064, 0.044, -0.060),
]
POWER = 0.80


def trunk_at(turn, y, off=0.0):
    w, f, b = curve(TRUNK, y)
    s, c = np.sin(turn), np.cos(turn)
    return np.stack([(f + b) / 2 + spow(c, POWER) * ((f - b) / 2 + off), np.asarray(y) * np.ones_like(turn), spow(s, POWER) * (w + off)], -1)


def on_chest(z, y, off=0.0):
    """The point of the shirt's front at this height and side."""
    w = float(curve(TRUNK, y)[0])
    turn = np.arcsin(np.sign(z) * min(abs(z) / (w + off), 1.0) ** (1 / POWER))
    return trunk_at(np.array(turn), np.array(float(y)), off)


def trunk_weights(p):
    return between("hip", "torso", step(0.60, 0.74, p[1])) if p[1] < 1.04 else between("torso", "head", 0.35 * step(1.05, 1.10, p[1]) * step(0.12, 0.06, abs(p[2])))


def trunk(g):
    half = [[0, 9, 18, 28, 38, 50, 64, 80, 100, 138, 180], [0, 35, 70, 115, 180], [0, 60, 120, 180]][g.lod]
    t = np.radians(np.r_[-np.array(half[:0:-1]), half])
    ys = [r[0] for r in TRUNK]
    ys = pick(ys, g.lod, (0, 2, 6, 9, 11), (0, 6, 9)) if g.lod else ys[:1] + ys[2:]  # the belt covers the second
    rows = [trunk_at(t, np.full(len(t), y), 0.004 * g.lod) for y in ys]
    # The chart counts along the cloth, so the flat front gets its full share.
    turns = np.linspace(0, np.pi, 91)
    along = arc(trunk_at(turns, np.full(91, 0.80)))
    g.grid("shirt", rows, trunk_weights, us=np.interp(np.abs(t), turns, along), vs=np.interp(ys, [0.592, 1.10], [0, 1]), out=[0, 0.85, 0])
    # The neck stands in the collar and ends as a stump when the head is gone.
    n = [8, 5, 4][g.lod]
    neck = [(-0.004, 1.02, 0, 0.056, 0.056), (0.0, 1.075, 0, 0.056, 0.056), (0.004, 1.125, 0, 0.056, 0.058)]
    neck = pick(neck, g.lod, (0, 2), (0, 2))
    if g.lod:
        neck = [(*row[:3], 0.046, 0.046) for row in neck]
    g.grid("neck", tube(neck, n), lambda p: between("torso", "head", step(1.05, 1.12, p[1])), closed=True, vs=np.linspace(0, 1, len(neck)))
    collar(g)
    # Belt over shirt and trousers.
    n = [16, 7, 5][g.lod]
    a = np.linspace(-np.pi, np.pi, n + 1)
    prof = ((0.578, 0.004), (0.582, 0.017), (0.616, 0.017), (0.620, 0.002)) if g.lod == 0 else ((0.575, 0.018), (0.622, 0.012))
    belt = lambda t, y, o: trunk_at(t, np.full(np.shape(t), 0.60), o) * [1, 0, 1] + [0, y, 0]
    if g.lod < 2:
        g.grid("belt", [belt(a, y, o) for y, o in prof], rigid("hip"), us=(a + np.pi) / 2 / np.pi, vs=np.linspace(0, 1, len(prof)) if g.lod == 0 else [0.2, 0.8], out=[0, 0.6, 0], gain=1.15)
    if g.lod:
        return
    x = trunk_at(np.array(0.0), np.array(0.60), 0.017)[0]
    ring = lambda k, d: np.array([[x + d, 0.599 + spow(np.sin(q), 0.4) * (0.0265 - k), spow(np.cos(q), 0.4) * (0.034 - k)] for q in np.arange(8) * np.pi / 4 + np.pi / 8])
    g.grid("buckle", [ring(0, -0.006), ring(0.001, 0.008), ring(0.0095, 0.004)], rigid("hip"), closed=True, out=np.array([x - 0.2, 0.599, 0]), gain=1.2)
    for z in (0.075,):
        p = on_chest(z, 0.60, 0.018)
        block(g, "loop", p + [0.002, 0, 0], (0.008, 0.029, 0.005), side_axis(p), "hip", mirror=True, n=4, corner=1.0)


def side_axis(p):
    n = np.array([p[0] * 1.3, 0, p[2]])
    return n / np.linalg.norm(n)


def collar(g):
    # inner fold line and free edge from the throat round to the nape: x offset from the shirt, y, z
    inner = np.array([(0.110, 0.978, 0.006), (0.096, 1.022, 0.030), (0.070, 1.068, 0.054), (0.012, 1.112, 0.073), (-0.050, 1.130, 0.056), (-0.074, 1.136, 0.0)])
    edge = np.array([(0.985, 0.075), (0.978, 0.100), (1.012, 0.118), (1.042, 0.122)])
    free = [on_chest(z, y, 0.016) for y, z in edge[:2]] + [np.array([0.052, 1.030, 0.124]), np.array([-0.012, 1.058, 0.124]), np.array([-0.070, 1.074, 0.088]), np.array([-0.104, 1.072, 0.0])]
    free = np.array(free)
    if g.lod:
        keep = [0, 1, 3, 5] if g.lod == 1 else [0, 3, 5]
        inner, free = inner[keep], free[keep]
    side = lambda r: np.concatenate([r, r[:-1][::-1] * [1, 1, -1]])
    s = np.linspace(0, 1, len(inner)) if g.lod == 0 else (np.array([0, 1, 3, 5]) / 5 if g.lod == 1 else np.array([0, 3, 5]) / 5)
    us = np.r_[s, s[:-1][::-1]]
    middle = np.array([-0.005, 0, 0])
    away = lambda r, k: r + unit((r - middle) * [1, 0, 1]) * k
    if g.lod == 0:
        inside = away(inner, -0.016) - [0, 0.030, 0]
        puff = away((inner + free) / 2, 0.009) + [0, 0.004, 0]
        under = away(free, -0.010) + [0, 0.003, 0]
        rows, vs = [side(r) for r in (inside, inner, away(inner, 0.008) - [0, 0.002, 0], puff, free, under)], [0, 0.2, 0.26, 0.6, 0.95, 1]
    else:
        rows, vs = [side(inner), side(away(free, 0.006) - [0, 0.018 * (g.lod - 1), 0])], [0.22, 0.95]
    g.grid("collar", rows, lambda p: between("torso", "head", 0.3 * step(1.06, 1.13, p[1])), us=us, vs=vs, out=[-0.005, 1.0, 0], gain=1.1)


def unit(v):
    return v / np.maximum(np.linalg.norm(v, axis=-1, keepdims=True), 1e-9)


def block(g, part, centre, half, forward, bone, up=(0, 1, 0), taper=0.86, mirror=False, gain=1.0, corner=0.45, n=8, bulge=0.0):
    """A padded box: half width, half height, half depth. The front is seen along `forward`."""
    forward, up = unit(np.asarray(forward, float)), np.asarray(up, float)
    across = unit(np.cross(up, forward))
    up = np.cross(forward, across)
    t = np.arange(n) * 2 * np.pi / n + np.pi / n
    s, c = spow(np.cos(t), corner), spow(np.sin(t), corner)
    k = max(np.abs(s).max(), 1e-6)
    s, c = s / k, c / k
    ring = lambda k_, d: centre + s[:, None] * across * half[0] * k_ + c[:, None] * up * half[1] * k_ + forward * d
    rows = [ring(1.0, -half[2]), ring(1.0, half[2] * 0.55), ring(taper, half[2]), ring(0, half[2] + bulge)]
    first, known = len(g.uv), part in g.charts
    g.grid(part, rows, rigid(bone), closed=True, vs=[0, 0.3, 0.45, 1], out=centre, mirror=mirror, gain=gain)
    # The chart is the picture of the front; the sides repeat its border.
    s_, c_ = np.r_[s, s[0]], np.r_[c, c[0]]
    size = {0.0: 0.97, 0.3: 0.99, 0.45: taper, 1.0: 0.0}
    for tri in g.uv[first:]:
        for i, (_, u, v) in enumerate(tri):
            k_, j = size[round(float(v), 2)], int(round(u * n))
            tri[i] = (part, 0.5 + 0.5 * s_[j] * k_, 0.5 + 0.5 * c_[j] * k_)
    if not known:
        g.charts[part] = (2 * half[0] * gain * 1.15, 2 * half[1] * gain * 1.15)
        del g.grids[part]


def gear(g):
    if g.lod == 2:
        return
    # Radio on his right chest with its coiled cord running round his side.
    p = on_chest(0.104, 0.962, 0.018)
    look = unit(np.array([0.93, 0.10, 0.30]))
    if g.lod == 0:
        block(g, "radio", p, (0.034, 0.054, 0.020), look, "torso", taper=0.88, gain=1.3, corner=0.5, bulge=0.003)
        way = [(0.108, 0.914, 0.020), (0.120, 0.862, 0.014), (0.126, 0.812, 0.014), (0.130, 0.775, 0.014), (0.146, 0.752, 0.013), (0.166, 0.770, 0.010), (0.174, 0.805, 0.002)]
        way = np.array(curve([(i, *w) for i, w in enumerate(way)], np.linspace(0, 6, 9))).T
        path = [(*on_chest(z, y, o + 0.003), r, r) for (z, y, o), r in zip(way, [0.008] + [0.0130, 0.0110] * 4)]
        g.grid("cord", tube(path, 4), lambda q: between("hip", "torso", step(0.60, 0.74, q[1])), closed=True)
        ys = np.linspace(1.035, 1.10, 60)
        slope = curve(TRUNK, ys)[0]
        for z, lift, corners in ((0.112, 0.004, 6), (0.152, 0.013, 4)):  # a round one and a square one
            y = float(np.interp(-z, -slope, ys))
            lean = (np.interp(-z - 0.01, -slope, ys) - np.interp(-z + 0.01, -slope, ys)) / 0.02
            n = unit(np.array([0.22, 1.0, -lean]))
            block(g, "epaulet", np.array([0.0, y, z]) + n * lift, (0.026, 0.0190, 0.010), n, "torso", up=(0, 0, 1), taper=0.84, mirror=True, gain=1.2, n=corners, corner=1)
        # Flaps that stand off the chest over the painted pockets.
        block(g, "chestflap", on_chest(0.086, 0.812, 0.002), (0.043, 0.024, 0.0110), side_axis(on_chest(0.060, 0.812)), "torso", mirror=True, taper=0.93, n=4, corner=1)
        q = on_chest(-0.086, 0.888, 0.004)
        shield(g, "star", q, [0.96, 0.02, -0.25], 0.027, 0.036, 0.007, "torso")
    else:
        block(g, "radio", p, (0.034, 0.054, 0.018), look, "torso", n=4, corner=1, taper=0.8)
        shield(g, "star", on_chest(-0.086, 0.888, 0.010), [0.96, 0.02, -0.25], 0.027, 0.036, 0.004, "torso")
    if g.lod == 0:
        # A strap runs from the belt up behind each arm.
        line = [(74, 0.622), (90, 0.720), (106, 0.820), (120, 0.905)]
        edge = lambda d, o: [trunk_at(np.radians(a + d), np.array(y + d * 0.0009), o) for a, y in line]
        g.grid("strap", [edge(-7, -0.002), edge(-6, 0.010), edge(6, 0.010), edge(7, -0.002)], lambda q: between("hip", "torso", step(0.60, 0.74, q[1])), vs=[0, 0.12, 0.88, 1], out=[0, 0.76, 0], mirror=True)
    # Holster on his right hip, a pouch on the left.
    n = [7, 4][g.lod]
    # A leather sheath: narrow toe, swelling body, waist under a wide mouth that leans back.
    path = [(0.022, 0.452, 0.190, 0.020, 0.028), (0.018, 0.482, 0.193, 0.031, 0.043), (0.002, 0.560, 0.204, 0.040, 0.062), (-0.010, 0.628, 0.213, 0.037, 0.056), (-0.030, 0.694, 0.226, 0.046, 0.083)]
    g.grid("holster", tube(pick(path, g.lod, (0, 4), ()), n, power=0.80, close=(g.lod == 0, True)), rigid("hip"), closed=True, vs=[0, 0.06, 0.2, 0.50, 0.74, 0.94, 1] if g.lod == 0 else [0.1, 0.9, 1])
    if g.lod:
        return
    path = [(-0.026, 0.670, 0.222, 0.022, 0.044), (-0.044, 0.706, 0.229, 0.022, 0.034), (-0.076, 0.724, 0.234, 0.023, 0.037), (-0.092, 0.730, 0.236, 0.016, 0.029)]
    g.grid("grip", tube(path, 5, power=0.8, close=(False, True)), rigid("hip"), closed=True)
    q = trunk_at(np.radians(-72.0), np.array(0.60), 0.028) * [1, 0, 1] + [0, 0.602, 0]
    block(g, "pouch", q, (0.030, 0.036, 0.022), side_axis(q), "hip", gain=1.1, n=6)
    q = trunk_at(np.radians(150.0), np.array(0.60), 0.026) * [1, 0, 1] + [0, 0.596, 0]
    block(g, "pouch", q, (0.034, 0.036, 0.020), side_axis(q), "hip", mirror=True, n=6)


# ---------------------------------------------------------------- arms
ELBOW = np.array([0.017, 0.847, 0.303])
WRIST = np.array([0.026, 0.655, 0.359])
DOWN = unit(WRIST - ELBOW)


def arm_weights(p):
    t = (p - ELBOW) @ DOWN
    if t > -0.045:
        return between("armR", "foreArmR", step(-0.045, 0.040, t)) if t < 0.10 else between("foreArmR", "handR", step(0.180, 0.222, t))
    return between("torso", "armR", step(0.150, 0.245, p[2] + 0.30 * (1.0 - p[1])))


def arm(g):
    n = [11, 5, 4][g.lod]
    sleeve = [
        (-0.008, 0.970, 0.110, 0.066, 0.070), (-0.008, 0.978, 0.150, 0.092, 0.092), (-0.008, 0.994, 0.188, 0.092, 0.095), (-0.008, 0.994, 0.232, 0.098, 0.102), (-0.006, 0.958, 0.268, 0.099, 0.103), (-0.002, 0.910, 0.283, 0.088, 0.094), (0.001, 0.888, 0.285, 0.080, 0.087),
        (0.001, 0.890, 0.281, 0.086, 0.092), (0.005, 0.852, 0.297, 0.088, 0.094), (0.006, 0.844, 0.300, 0.081, 0.088), (0.004, 0.860, 0.294, 0.060, 0.068),
    ]
    at = np.array([0, 0.12, 0.24, 0.37, 0.52, 0.68, 0.76, 0.79, 0.93, 0.97, 1.0])
    ids = [range(11), (0, 3, 8), (1, 4, 8)][g.lod]
    rings = tube([sleeve[i] for i in ids], n)
    vs = at[list(ids)]
    if g.lod:
        rings = np.concatenate([rings, np.tile(rings[-1].mean(0), (1, n, 1))])
        vs = np.r_[vs, 1.0]
    g.grid("sleeve", rings, arm_weights, closed=True, vs=vs, mirror=True)
    low = [(0.008, 0.900, 0.284, 0.055, 0.055), (0.012, 0.858, 0.298, 0.062, 0.062), (0.020, 0.815, 0.316, 0.068, 0.069), (0.026, 0.770, 0.330, 0.061, 0.063), (0.025, 0.722, 0.343, 0.046, 0.050), (0.026, 0.682, 0.352, 0.037, 0.043), (0.027, 0.650, 0.361, 0.034, 0.041)]
    low = pick(low, g.lod, (0, 6), (0, 6))
    n = [9, 5, 4][g.lod]
    hand_joined = g.lod == 2
    if hand_joined:
        low = [low[0], (0.032, 0.60, 0.385, 0.030, 0.050), (0.045, 0.49, 0.405, 0.012, 0.035)]
    arm_rings = tube(low, n, close=(False, hand_joined))
    g.grid("forearm", arm_rings, arm_weights, closed=True, vs=np.linspace(0, 1, 7) if g.lod == 0 else ([0.1, 1] if g.lod == 1 else [0.1, 0.9, 1, 1]), mirror=True)
    if g.lod == 0:
        path = [WRIST - DOWN * 0.028, WRIST - DOWN * 0.028, WRIST - DOWN * 0.004, WRIST - DOWN * 0.004]
        t = np.arange(10) * 2 * np.pi / 10
        a = unit(np.array([1.0, 0, 0]) - DOWN * DOWN[0])
        b = np.cross(DOWN, a)
        rings = [p + np.cos(t)[:, None] * a * (0.044 + o) + np.sin(t)[:, None] * b * (0.042 + o) for p, o in zip(path, (-0.002, 0.006, 0.006, -0.002))]
        g.grid("watch", np.array(rings) * [1, 1, -1], lambda p: [("foreArmL", 1.0)], closed=True, vs=[0, 0.2, 0.8, 1], gain=1.1)
    if g.lod < 2:
        hand(g, arm_rings[-1])


THUMB = unit(np.array([0.66, 0, -0.75]) - DOWN * (np.array([0.66, 0, -0.75]) @ DOWN))
PALM = np.cross(DOWN, THUMB)
PALM *= -np.sign(PALM[2])
HAND = 1.21


def hand(g, cuff):
    """The bearded man's relaxed hand (assets/skin.civilian-man-b), palm to the thigh, fingers half closed."""
    at = lambda t, a, o, w, h: (*(WRIST + (DOWN * t + THUMB * a + PALM * o) * HAND), h * HAND, w * HAND)
    if g.lod:
        rows = [at(-0.030, 0, 0, 0.038, 0.035), at(0.066, 0, 0, 0.057, 0.027), at(0.160, -0.002, 0.034, 0.038, 0.014)]
        g.grid("palm", tube(rows, 5, up=THUMB, close=(False, True)), arm_weights, closed=True, vs=[0, 0.45, 1, 1], mirror=True)
        rows = [at(0.010, 0.022, 0, 0.026, 0.026), at(0.078, 0.092, 0.018, 0.015, 0.015)]
        g.grid("finger", tube(rows, 3, up=PALM, close=(False, True)), arm_weights, closed=True, vs=[0, 0.9, 1], mirror=True)
        return
    # along, towards the thumb, out of the palm, half width, half thickness
    rows = [at(-0.018, 0, 0, 0.036, 0.034), at(0.004, 0, 0, 0.0365, 0.0315), at(0.028, 0.003, 0, 0.0460, 0.0335), at(0.054, 0.001, -0.001, 0.0540, 0.0275), at(0.074, -0.001, -0.001, 0.0520, 0.0195), at(0.087, -0.001, 0, 0.0450, 0.0110)]
    rings = tube(rows, 9, up=THUMB, close=(False, True))
    # The hand grows out of the last ring of the forearm.
    turns = [np.roll(cuff[::d], k, 0) for d in (1, -1) for k in range(9)]
    rings[0] = min(turns, key=lambda q: np.linalg.norm(q - rings[0], axis=1).sum())
    g.grid("palm", rings, arm_weights, closed=True, vs=[0, 0.18, 0.4, 0.62, 0.82, 0.93, 1], mirror=True, gain=1.15)
    for i, (a, long, fan) in enumerate(((0.0385, 0.96, 0.27), (0.0132, 1.06, 0.07), (-0.0128, 1.02, -0.11), (-0.0375, 0.84, -0.32))):
        rows, t, o, across, ang = [], 0.050, -0.0055, a * 0.98, 0.05
        for length, turn, k in ((0, 0, 1.0), (0.043, 0.16, 1.10), (0.033, 0.26, 1.08), (0.026, 0.25, 1.02), (0.014, 0.12, 0.68)):
            ang += turn * (1 + 0.14 * i)
            go = np.cos(ang) * length * long
            t, across, o = t + go, across + go * fan, o + np.sin(ang) * length * long
            r = (0.0172 - 0.0018 * (i == 3)) * k * (0.86 if length == 0 else 1)
            rows.append(at(t, across, o, r, r))
        # Rings turn about the thumb side: a finger curled past a right angle would flip them about the palm.
        g.grid("finger", tube(rows, 6, up=THUMB, start=np.pi / 2 * np.sign(PALM @ np.cross(DOWN, THUMB)), close=(False, True)), rigid("handR"), closed=True, vs=[0, 0.38, 0.66, 0.88, 0.97, 1], mirror=True, gain=1.3)
    rows = [at(0.004, 0.012, 0.004, 0.0260, 0.0240), at(0.026, 0.046, 0.009, 0.0240, 0.0235), at(0.044, 0.074, 0.015, 0.0200, 0.0195), at(0.063, 0.096, 0.022, 0.0185, 0.0190), at(0.074, 0.108, 0.027, 0.0110, 0.0120)]
    g.grid("finger", tube(rows, 6, up=PALM, close=(False, True)), rigid("handR"), closed=True, vs=[0, 0.3, 0.6, 0.85, 0.97, 1], mirror=True)


# ---------------------------------------------------------------- legs
LEG = [  # y, centre z, half width, front, back
    (0.606, 0.050, 0.108, 0.114, -0.114), (0.565, 0.078, 0.124, 0.124, -0.126), (0.520, 0.116, 0.142, 0.126, -0.128), (0.475, 0.158, 0.122, 0.122, -0.120), (0.425, 0.174, 0.110, 0.117, -0.110), (0.380, 0.184, 0.099, 0.112, -0.104), (0.335, 0.194, 0.092, 0.108, -0.100),
    (0.300, 0.202, 0.109, 0.126, -0.116), (0.278, 0.205, 0.094, 0.107, -0.102), (0.258, 0.206, 0.109, 0.124, -0.116), (0.236, 0.207, 0.093, 0.104, -0.101), (0.228, 0.207, 0.078, 0.086, -0.085), (0.260, 0.207, 0.043, 0.036, -0.066),
]
LEG_V = np.array([0, 0.10, 0.21, 0.32, 0.44, 0.55, 0.66, 0.75, 0.81, 0.87, 0.93, 0.96, 1.0])


def leg_ring(t, y, off=0.0):
    z, w, f, b = curve(LEG[:12], y)
    s, c = spow(np.sin(t), 0.88), spow(np.cos(t), 0.88)
    ring = np.stack([(f + b) / 2 + c * ((f - b) / 2 + off), np.asarray(y) * np.ones_like(t), z + s * (w + off)], -1)
    ring[..., 2] = np.maximum(ring[..., 2], np.where(ring[..., 1] > 0.50, -0.002, 0.010 + 0.10 * np.clip(0.50 - ring[..., 1], 0, 0.1)))
    return ring


def leg_weights(p):
    y = p[1]
    if y > 0.40:
        return between("hip", "legR", step(0.60, 0.44, y) * (0.25 + 0.75 * step(0.0, 0.11, p[2])))
    if y > 0.30:
        return between("legR", "shinR", step(0.425, 0.325, y))
    return between("shinR", "footR", 0.35 * step(0.27, 0.225, y))


def leg(g):
    n = [12, 5, 4][g.lod]
    t = np.arange(n) * 2 * np.pi / n
    ids = [range(13), (0, 2, 5, 9, 11), (0, 2, 6, 10)][g.lod]
    rings = []
    for i in ids:
        y, z, w, f, b = LEG[i]
        r = leg_ring(t, y) if i < 11 else np.column_stack([(f + b) / 2 + np.cos(t) * (f - b) / 2, np.full(n, y), z + np.sin(t) * w])
        if g.lod == 0 and 5 < i < 12:
            r[:, 1] += 0.006 * np.sin(t * 2 + i * 2.1) + 0.003 * np.sin(t * 5 + i)
        if g.lod == 0 and 2 < i < 11:
            r[:, [0, 2]] = [0, z] + (r[:, [0, 2]] - [0, z]) * (1 + 0.035 * (1 + np.sin(t * 3 + i * 1.9)))[:, None]
        rings.append(r)
    g.grid("leg", rings, leg_weights, closed=True, vs=LEG_V[list(ids)], mirror=True)
    if g.lod == 0:
        sheet(g, "cargo", np.radians([36, 50, 66, 82, 98, 112]), [0.385, 0.402, 0.450, 0.500], (0.010, 0.019, 0.020, 0.014))
        sheet(g, "flap", np.radians([32, 50, 66, 82, 98, 116]), [0.488, 0.496, 0.546], (0.024, 0.028, 0.010))
    boot(g)


def sheet(g, part, turns, ys, off):
    """A sewn-on pocket: the cloth stands off the leg and turns in along its border."""
    m, n = len(ys), len(turns)
    rows = np.array([leg_ring(turns, y, o) for y, o in zip(ys, off)])
    low = np.array([leg_ring(turns, y, -0.004) for y in ys])
    full = np.concatenate([low[:1], rows, low[-1:]])
    left = np.concatenate([low[:1, :1], low[:, :1], low[-1:, :1]])
    right = np.concatenate([low[:1, -1:], low[:, -1:], low[-1:, -1:]])
    full = np.concatenate([left, full, right], 1)
    pad = lambda a: np.r_[0, 0.05 + 0.90 * (a - a[0]) / (a[-1] - a[0]), 1]
    g.grid(part, full, leg_weights, us=pad(np.asarray(turns)), vs=pad(np.asarray(ys)), out=[0.0, 0.45, 0.17], mirror=True, gain=1.2)


BOOT = [  # y, heel, toe, half width: sole, welt, upper, toe cap, instep folds, shaft
    (0.000, -0.130, 0.174, 0.078), (0.005, -0.134, 0.180, 0.083), (0.042, -0.134, 0.182, 0.085), (0.046, -0.126, 0.170, 0.076), (0.050, -0.120, 0.165, 0.072), (0.078, -0.118, 0.170, 0.077), (0.106, -0.114, 0.158, 0.075), (0.127, -0.108, 0.128, 0.067),
    (0.136, -0.102, 0.092, 0.060), (0.156, -0.098, 0.064, 0.056), (0.200, -0.095, 0.054, 0.054), (0.274, -0.092, 0.050, 0.054),
]
BOOT_V = np.array([0, 0.03, 0.13, 0.16, 0.19, 0.30, 0.42, 0.54, 0.64, 0.73, 0.87, 1.0])


def boot(g):
    yaw, z0 = 0.16, 0.214
    n = [12, 5, 5][g.lod]
    t = np.arange(n) * 2 * np.pi / n

    def ring(y, heel, toe, half):
        s, c = spow(np.sin(t), 0.82), spow(np.cos(t), 0.82)
        x = (toe + heel) / 2 + c * (toe - heel) / 2
        along = np.clip((x - heel) / (toe - heel), 0, 1)
        side = s * half * (0.84 + 0.28 * np.sin(np.pi * np.clip(along * 0.95, 0, 1)) ** 0.8) if y < 0.13 else s * half
        return np.column_stack([-0.012 + x * np.cos(yaw) - side * np.sin(yaw), np.full(n, y), z0 + x * np.sin(yaw) + side * np.cos(yaw)])

    ids = [range(12), (0, 2, 6, 11), (0, 6, 11)][g.lod]
    rings = [ring(*BOOT[i]) for i in ids]
    vs = BOOT_V[list(ids)]
    rings.insert(0, np.tile(rings[0].mean(0), (n, 1)))
    weights = lambda p: between("footR", "shinR", 0.8 * step(0.150, 0.225, p[1]) + 0.2 * step(0.225, 0.27, p[1]))
    g.grid("boot", rings, weights, closed=True, us=np.r_[t, t[0] + 2 * np.pi] / 2 / np.pi, vs=np.r_[0, vs * 0.985 + 0.015], mirror=True, gain=1.1)


def wound(g, at, way, radius, hold, long=1.0, deep=0.25, mirror=True):
    """The raw end of what stays when a part comes off. It hangs inside the whole limb by the weights of the cloth around it."""
    way, at = unit(np.asarray(way, float)), np.asarray(at, float)
    n = 7 if g.lod == 0 else 3
    a = np.arange(n) * 2 * np.pi / n + np.pi / n
    across = unit(np.cross(way, [0.0, 0.1, 1.0]))
    ring = lambda k, h: at + (np.cos(a)[:, None] * across * long + np.sin(a)[:, None] * np.cross(way, across)) * radius * k + way * radius * h
    rows, vs = ([ring(1.0, 0), ring(0.62, deep * 0.75), ring(0, deep)], [0, 0.38, 1]) if g.lod == 0 else ([ring(1.0, 0), ring(0, deep)], [0, 1])
    g.grid("wound", rows, lambda p: hold, closed=True, vs=vs, out=at - way * 0.05, mirror=mirror, gain=1.2)


def knee(g):
    """The last ring of the thigh, closed: it hangs by the weights of that ring, so no bend parts them."""
    y = LEG[5][0]
    n = 8 if g.lod == 0 else 4
    t = np.arange(n) * 2 * np.pi / n + np.pi / n
    rim = leg_ring(t, y + 0.004, -0.001)
    middle = rim.mean(0)
    ring = lambda k, h: middle + (rim - middle) * k - [0, h, 0]
    rows, vs = ([ring(1.0, 0), ring(0.66, 0.026), ring(0, 0.034)], [0, 0.38, 1]) if g.lod == 0 else ([ring(1.0, 0), ring(0, 0.026)], [0, 1])
    hold = leg_weights(np.array([0.0, y, middle[2]]))
    g.grid("wound", rows, lambda p: hold, closed=True, vs=vs, out=middle + [0, 0.05, 0], mirror=True, gain=1.2)


def wounds(g):
    if g.lod < 2:
        wound(g, [-0.008, 0.992, 0.200 - 0.010 * g.lod], [0, 0.06, 1.0], 0.050 - 0.010 * g.lod, rigid("torso")(0), 1.0, 0.30)
    if g.lod == 2:  # too few rings to hide the others in
        return
    wound(g, ELBOW - DOWN * 0.017, DOWN, 0.056, rigid("armR")(0), 1.0, 0.36)
    # On his left the watch stays, and its strap frames the raw end.
    wound(g, ELBOW + DOWN * 0.172, DOWN, 0.0335, rigid("foreArmR")(0), 1.16, mirror=False)
    left = (ELBOW + DOWN * 0.199) * [1, 1, -1]
    wound(g, left, DOWN * [1, 1, -1], 0.0320, rigid("foreArmL")(0), 1.14, 0.55, mirror=False)
    wound(g, [0.0, 0.541, 0.100], [0, -1, 0.35], 0.096, leg_weights(np.array([0.0, 0.575, 0.030])), 1.05, 0.50)
    knee(g)
    if g.lod == 0:
        wound(g, [0.0, 1.082, 0.0], [0, 1, 0], 0.049, rigid("torso")(0), 1.0, 0.5, mirror=False)


def sculpt(lod):
    g = Body(lod)
    for piece in (head, hair, cap, trunk, gear, arm, leg, wounds):
        piece(g)
    g.n = normals(g)
    return g


def normals(g):
    """Smooth over each sheet. Curls light with the round of the head; sleeve and shoulder, finger and palm share theirs where they meet."""
    v, f, part = np.array(g.v), np.array(g.f), np.array(g.part)
    n = np.zeros_like(v)
    face = np.cross(v[f[:, 1]] - v[f[:, 0]], v[f[:, 2]] - v[f[:, 0]])
    for k in range(3):
        np.add.at(n, f[:, k], face)
    n = unit(n)
    # The few rings of the face would band the light across his cheeks.
    skin = np.flatnonzero(part == "face")
    near = cKDTree(v[skin]).query(v[skin], k=min(len(skin), 7))[1] if g.lod == 0 else None
    for _ in range(3 if g.lod == 0 else 0):
        n[skin] = unit(n[skin] + 0.8 * n[skin][near].mean(1))
    curls = part == "lock"
    n[curls] = unit(0.26 * n[curls] + 0.74 * unit(v[curls] - from_head([0.0, 0.10, 0.0])) + [0, 0.12, 0])
    old = n.copy()
    for one, two, reach in (("shirt", "sleeve", 0.07), ("sleeve", "shirt", 0.07), ("finger", "palm", 0.040), ("palm", "forearm", 0.012), ("forearm", "palm", 0.012)):
        a, b = np.flatnonzero(part == one), np.flatnonzero(part == two)
        if not len(a) or not len(b):
            continue
        far, i = cKDTree(v[b]).query(v[a], k=3)
        other_ = unit(old[b][i].mean(1))
        share = (0.85 if one == "finger" else 0.5) * step(reach, reach * 0.25, far[:, 0]) * step(0.0, 0.5, (old[a] * other_).sum(1))
        n[a] = unit(old[a] * (1 - share[:, None]) + other_ * share[:, None])
    return n


if __name__ == "__main__":
    for lod in range(3):
        b = sculpt(lod)
        names, count = np.unique([b.part[f[0]] for f in b.f], return_counts=True)
        v = np.array(b.v)
        print(lod, len(b.f), dict(zip(names.tolist(), count.tolist())), v.min(0).round(3), v.max(0).round(3))
