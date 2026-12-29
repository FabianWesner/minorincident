"""Infected jogger, authored from nothing on the rest joints of her rig.

Game metres: x forward, y up, z to her right. Every piece is its own sheet with its own weights. The
head is drawn in its own frame (forward, up, side from the head joint) and tipped up by TILT, as the
rig carries it. At rest her left leg stands behind the right one. `sculpt(lod)` returns the Body.
"""

import json
from pathlib import Path

import numpy as np
from scipy.interpolate import CubicSpline, PchipInterpolator
from scipy.spatial import Delaunay

ROOT = Path(__file__).resolve().parents[2]
RIG = json.loads((ROOT / ".cache/assets/figures/inf.jogger.lod0.json").read_text())["bones"]
NAMES = [b["name"] for b in RIG]
J = {b["name"]: np.array(b["point"], float) for b in RIG}
TILT = 0.39
NECK = J["head"]
C, S = np.cos(TILT), np.sin(TILT)
# Eyes and mouth in the head frame: height, half spacing, half sizes.
EYE_V, EYE_W, EYE_RW, EYE_RV = 0.094, 0.053, 0.0275, 0.0145
MOUTH_V, MOUTH_W, MOUTH_H = 0.018, 0.049, 0.027

SQUARE = 3.4


def from_head(q):
    q = np.asarray(q, float)
    return np.stack([NECK[0] + q[..., 0] * C - q[..., 1] * S, NECK[1] + q[..., 0] * S + q[..., 1] * C, NECK[2] + q[..., 2]], -1)


def to_head(p):
    x, y = p[..., 0] - NECK[0], p[..., 1] - NECK[1]
    return np.stack([x * C + y * S, -x * S + y * C, p[..., 2] - NECK[2]], -1)


def step(a, b, x):
    t = np.clip((np.asarray(x, float) - a) / (b - a), 0, 1)
    return t * t * (3 - 2 * t)


def curve(rows, at):
    """Smooth columns against the first one."""
    r = np.array(sorted(rows), float)
    return [PchipInterpolator(r[:, 0], r[:, k])(np.clip(at, r[0, 0], r[-1, 0])) for k in range(1, r.shape[1])]


def spow(v, k):
    return np.sign(v) * np.abs(v) ** k


class Body:
    def __init__(self, lod):
        self.lod = lod
        self.v, self.f, self.part, self.w, self.local, self.role = [], [], [], [], [], []
        self.ends = []

    def add(self, part, points, faces, weights, local=None, out=None, role=-7):
        """`out` is a point or one point per vertex the faces look away from."""
        points, faces = np.asarray(points, float), np.asarray(faces, int)
        tri = points[faces]
        n = np.cross(tri[:, 1] - tri[:, 0], tri[:, 2] - tri[:, 0])
        if out is None:
            volume = np.einsum("ij,ij->", tri[:, 0] - points.mean(0), n)
            flip = volume < 0
        else:
            core = np.broadcast_to(np.asarray(out, float), points.shape)[faces].mean(1)
            flip = np.einsum("ij,ij->", tri.mean(1) - core, n) < 0
        if flip:
            faces = faces[:, ::-1]
        keep = np.linalg.norm(n, axis=1) > 1e-9
        base = len(self.v)
        self.v += points.tolist()
        self.f += (faces[keep] + base).tolist()
        self.part += [part] * len(points)
        self.role += [role] * len(points)
        self.local += (np.zeros((len(points), 2)) if local is None else np.asarray(local, float)).tolist()
        self.w += weights(points) if callable(weights) else [weights] * len(points)

    def grid(self, part, rings, weights, closed=True, caps=(False, False), out=None, local=None, role=-7):
        r = np.asarray(rings, float)
        m, n = r.shape[:2]
        faces = []
        for j in range(m - 1):
            for i in range(n if closed else n - 1):
                a, b = j * n + i, j * n + (i + 1) % n
                faces += [(a, b, b + n), (a, b + n, a + n)]
        points = r.reshape(-1, 3)
        if local is None:
            u, v = np.meshgrid(np.linspace(0, 1, n), np.linspace(0, 1, m))
            local = np.column_stack([u.ravel(), v.ravel()])
        for on, row in zip(caps, (0, m - 1)):
            if on:
                points = np.vstack([points, r[row].mean(0)])
                local = np.vstack([local, local[row * n : row * n + n].mean(0)])
                k = len(points) - 1
                for i in range(n):
                    a, b = row * n + i, row * n + (i + 1) % n
                    faces.append((k, b, a) if row == 0 else (k, a, b))
        self.add(part, points, faces, weights, local, out, role)


def rigid(name):
    return [(name, 1.0)]


def between(a, b, t):
    t = float(np.clip(t, 0, 1))
    return [(n, round(w, 4)) for n, w in ((a, 1 - t), (b, t)) if w > 1e-3]


def tube(path, n, start=0.0, up=(1.0, 0.0, 0.0), power=1.0):
    """Rings along x, y, z, half width across `up`, half width along `up`."""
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
    return np.array(out)


def spline(rows, steps):
    p = np.asarray(rows, float)
    at = np.linspace(0, len(p) - 1, steps)
    return PchipInterpolator(np.arange(len(p)), p, axis=0)(at)


# ---------------------------------------------------------------- head
FACE = [
    # height, half width, front, back
    (-0.046, 0.024, 0.092, -0.010), (-0.036, 0.044, 0.116, -0.030), (-0.016, 0.066, 0.127, -0.050), (0.012, 0.082, 0.130, -0.070), (0.045, 0.094, 0.131, -0.085),
    (0.080, 0.102, 0.131, -0.095), (0.120, 0.107, 0.129, -0.100), (0.160, 0.110, 0.124, -0.105), (0.215, 0.108, 0.112, -0.105),
]


def mouth_r(w, v):
    """1 on the edge of the opening: a square shout, wider below."""
    y = (v - MOUTH_V) / MOUTH_H
    wide = MOUTH_W * (1 - 0.10 * y)
    return (np.abs(w / wide) ** SQUARE + np.abs(y) ** SQUARE) ** (1 / SQUARE)


def eye_r(w, v):
    a = np.abs(w) - EYE_W
    return np.hypot(a / EYE_RW, (v - EYE_V - a * 0.24) / EYE_RV)


def face_at(turn, v):
    """turn 0 is straight ahead, positive to her right."""
    w0, f, b = curve(FACE, v)
    s, c = np.sin(turn), np.cos(turn)
    w = spow(s, 0.86) * w0
    u = np.where(c > 0, spow(c, 0.74) * f, spow(c, 0.9) * -b)
    a = np.abs(w)
    ahead = step(0.0, 0.45, c)
    bump = lambda cw, cv, rw, rv: np.exp(-(((a - cw) / rw) ** 2) - ((v - cv) / rv) ** 2)
    e, m = eye_r(w, v), mouth_r(w, v)
    # A small upturned nose under a frown.
    lift = 0.016 * np.exp(-((a / 0.012) ** 2)) * step(0.112, 0.078, v) * step(0.060, 0.070, v)
    lift += 0.009 * bump(0.0, 0.074, 0.013, 0.009) + 0.006 * bump(0, 0.108, 0.012, 0.012)
    lift += 0.014 * np.exp(-(((v - 0.115 - (a - 0.035) * 0.34) / 0.0085) ** 2)) * step(0.006, 0.018, a) * step(0.092, 0.066, a)
    lift -= 0.011 * np.exp(-((e / 1.5) ** 4))
    lift += 0.0095 * np.sqrt(np.clip(1 - (e / 1.02) ** 2, 0, 1))
    lift += 0.008 * bump(0.070, 0.062, 0.018, 0.015)
    lift += 0.009 * np.exp(-(((m - 1.0) / 0.5) ** 2)) + 0.009 * np.exp(-(((m - 1.15) / 0.13) ** 2))
    lift += 0.008 * bump(0, -0.034, 0.026, 0.012)
    lift -= 0.007 * bump(0.084, 0.022, 0.018, 0.020)
    lift -= 0.042 * step(1.02, 0.72, m)
    return np.stack([u + lift * ahead, v * np.ones_like(u), w], -1)


def turn_of(w, v):
    w0 = curve(FACE, v)[0]
    return np.arcsin(np.clip(spow(np.clip(w / w0, -1, 1), 1 / 0.86), -1, 1))


def lip(a, k):
    y = MOUTH_V + spow(np.sin(a), 2 / SQUARE) * MOUTH_H * k
    w = spow(np.cos(a), 2 / SQUARE) * MOUTH_W * k * (1 - 0.10 * (y - MOUTH_V) / MOUTH_H)
    return w, y


FLAT = 0.105


def head(g):
    inside = from_head([0.0, 0.08, 0])
    if g.lod:
        turns = np.radians([-100, -64, -26, 26, 64, 100] if g.lod == 1 else [-110, -45, 45, 110])
        vs = [-0.044, 0.0, 0.045, 0.10, 0.20] if g.lod == 1 else [-0.040, 0.182]
        rows = []
        for v in vs:
            r = face_at(turns, np.full(len(turns), v))
            r[:, 0] = np.maximum(r[:, 0], 0.118 * np.cos(turns))
            # The drawn eyes and mouth lie on one plane: so does the front of the far face.
            front = np.abs(turns) < 1
            if 0 < v < 0.15 or g.lod == 2:
                r[front, 0], r[front, 2] = 0.130 if v < 0.15 else 0.108, np.sign(turns[front]) * (0.062 if v > 0.02 else 0.046)
            rows.append(r)
        g.grid("face", from_head(rows), rigid("head"), closed=False, out=inside)
        return
    pts = []  # turn, v
    for n, k in ((6, 0.36), (12, 0.74), (18, 0.94), (20, 1.06), (20, 1.20), (16, 1.42)):
        pts += [(turn_of(w, v), v) for w, v in (lip(a, k) for a in np.linspace(0, 2 * np.pi, n, endpoint=False)) if v > -0.034]
    for side in (-1, 1):
        def lid(a, k, side=side):
            x = np.cos(a) * EYE_RW * k
            return side * (EYE_W + x), EYE_V + np.sin(a) * EYE_RV * k + x * 0.24

        for n, k in ((1, 0.0), (6, 0.55), (12, 0.98), (12, 1.25), (10, 1.7)):
            pts += [(turn_of(w, v), v) for w, v in (lid(a, k) for a in np.linspace(0, 2 * np.pi, n, endpoint=False))]
    for v, ws in ((0.112, (0, 0.012)), (0.098, (0, 0.012)), (0.086, (0, 0.008, 0.017)), (0.075, (0, 0.007, 0.014, 0.024)), (0.066, (0, 0.007, 0.016)), (0.059, (0, 0.013, 0.026))):
        pts += [(turn_of(s * w, v), v) for w in ws for s in ((1,) if w == 0 else (-1, 1))]
    fixed = np.array(pts, float)
    low, high = FACE[0][0], 0.205
    for v in (low, -0.036, -0.022, -0.002, 0.020, 0.042, 0.064, 0.088, 0.112, 0.134, 0.158, high):
        for t in np.radians([-180, -130, -100, -80, -64, -50, -38, -26, -13, 0, 13, 26, 38, 50, 64, 80, 100, 130, 180]):
            if abs(t) > 1.5 and v not in (low, -0.022, 0.042, 0.112, high):
                continue
            if abs(t) < 1.5 and eye_r(np.sin(t) * 0.104, v) < 2.0:
                continue
            if np.min(np.hypot((fixed[:, 0] - t) * FLAT, fixed[:, 1] - v)) > 0.0125:
                if abs(t) < 1.4 and mouth_r(np.sin(t) * 0.09, v) < 1.36:
                    continue
                pts.append((t, v))
    pts = np.array(pts, float)
    tri = Delaunay(pts * [FLAT, 1]).simplices
    q = face_at(pts[:, 0], pts[:, 1])
    flat = lambda m: (m[:, 1, 0] - m[:, 0, 0]) * (m[:, 2, 1] - m[:, 0, 1]) - (m[:, 1, 1] - m[:, 0, 1]) * (m[:, 2, 0] - m[:, 0, 0])
    tri = tri[np.abs(flat(pts[tri] * [FLAT, 1])) > 1e-6]
    turn = flat(pts[tri]) < 0
    tri[turn] = tri[turn][:, ::-1]
    n = len(q)
    points = np.vstack([q, [[0.03, low - 0.004, 0]]])
    rim = np.flatnonzero(pts[:, 1] < low + 0.001)
    rim = rim[np.argsort(pts[rim, 0])]
    under = [(n, rim[i + 1], rim[i]) for i in range(len(rim) - 1)]
    g.add("face", from_head(points), np.vstack([tri, under]), rigid("head"), np.vstack([pts, [[0, low - 0.012]]]), out=inside)
    teeth(g)
    t = np.array([(0.078, -0.004, 0, 0.022, 0.008), (0.104, 0.002, 0, 0.022, 0.008), (0.122, -0.001, 0, 0.017, 0.006), (0.128, -0.004, 0, 0.006, 0.003)])
    g.grid("tongue", from_head(tube(t, 6, up=(0, 1, 0))), rigid("head"), caps=(False, True))
    for side in (-1, 1):
        ear(g, side)


def teeth(g):
    # Two crooked rows that follow the lips: each tooth's length.
    up = (0.0075, 0.0115, 0.0072, 0.0118, 0.0098, 0.0074, 0.0128, 0.0075)
    down = (0.0085, 0.0150, 0.0088, 0.0130, 0.0082, 0.0122, 0.0158, 0.0085)
    for s, row in ((1, up), (-1, down)):
        r = 0.86 * MOUTH_W / len(row)
        for i, long in enumerate(row):
            w = -0.86 * MOUTH_W + r * (2 * i + 1)
            y = MOUTH_V + s * MOUTH_H * 0.95 * (1 - abs(w / MOUTH_W) ** SQUARE) ** (1 / SQUARE)
            root = face_at(turn_of(np.array(w * 1.04), np.array(y)), np.array(MOUTH_V + (y - MOUTH_V) * 1.1))
            root = np.array([root[0] - 0.006, y + s * 0.004, w])
            lean = np.array([0.06, -s, -np.sign(w) * 0.05 * abs(w) / MOUTH_W + 0.10 * np.sin(i * 2.3 + s)])
            across = np.array([-w / MOUTH_W * 0.9 + 0.12 * np.sin(i * 3.1 + s), 0, 1.0])
            across *= (1 + 0.16 * np.sin(i * 1.7 + 2 * s)) / np.linalg.norm(across)
            deep = np.cross(across, lean)
            deep /= np.linalg.norm(deep)
            face = deep * (np.sign(deep[0]) or 1)
            rows = [[root + lean * long * 0.88 * t + across * r * k, root + lean * long * t + face * r * 0.7 * k, root + lean * long * 0.92 * t - across * r * k] for t, k in ((0, 1.08), (0.62, 1.04), (1.0, 0.42 if long > 0.0121 else 0.84))]
            g.grid("tooth", from_head(rows), rigid("head"), closed=False, out=from_head(root - face * 0.05))


def ear(g, side):
    a = np.linspace(0, 2 * np.pi, 6, endpoint=False)
    wide, tall = 0.021 * (1 + 0.22 * np.sin(a)), 0.033 * (1 + 0.20 * np.clip(np.sin(a), 0, 1) ** 4)
    at = lambda k, z: np.column_stack([0.012 + np.cos(a) * wide * k - 0.010 * np.sin(a) * k, 0.090 + np.sin(a) * tall * k, side * (z - 0.010 * np.cos(a) * k)])
    g.grid("ear", from_head([at(0.72, 0.092), at(1.0, 0.116), at(0.92, 0.123), at(0.62, 0.114)]), rigid("head"), caps=(False, True), out=from_head([0.012, 0.090, side * 0.08]))


def skull_at(turn, k, off=0.0, far=False):
    """Hair pulled up over the skull. k runs 0 at its hem to 1 at the tie."""
    s, c = np.sin(turn), np.cos(turn)
    hem = 0.178 * step(0.55, 0.95, c) + 0.100 * (1 - step(0.55, 0.95, c)) - 0.116 * step(0.12, -0.16, c)
    if far:
        # A coarse ring would hang a drawn temple over the eyes.
        hem = 0.178 * step(0.25, 0.9, c) + 0.118 * (1 - step(0.25, 0.9, c)) - 0.125 * step(0.02, -0.50, c)
    v = hem + (0.332 - hem) * np.asarray(k, float) ** 0.86
    y = np.clip((v - 0.150) / 0.182, -1, 1)
    r = np.where(y > 0, np.sqrt(np.clip(1 - np.abs(y) ** 2.7, 0, 1)), 1 - np.where(c < 0, 0.44, 0.32) * y * y)
    u = -0.022 - 0.050 * np.clip(y, 0, 1) ** 2 + spow(c, 0.95) * (0.152 * r + off)
    return np.stack([u, v, spow(s, 0.95) * (0.151 * r + off)], -1)


def hair(g):
    n = [18, 7, 5][g.lod]
    t = np.arange(n) * 2 * np.pi / n + (np.pi / n if g.lod else 0)
    ks = [(0.0, 0.18, 0.38, 0.58, 0.76, 0.90, 0.985), (0.0, 0.45, 0.84), (0.0, 0.42, 0.84)][g.lod]
    core = from_head([-0.02, 0.15, 0])
    rows = [skull_at(t, k, far=g.lod > 0) for k in ks]
    if g.lod:
        # The far tiers have no nape locks: their hair itself reaches down to the collar.
        rows[0][:, 1] -= 0.045 * step(0.1, -0.5, np.cos(t))
    if g.lod == 0:
        # At the nape it ends in wisps, not in one straight cut; the hem turns in to the skin.
        fray = step(0.0, -0.45, np.cos(t)) * np.array([0.026, -0.016, 0.012, -0.022, 0.030, -0.010])[np.arange(n) % 6]
        rows[0][:, 1] -= fray
        rows[0][:, 0] -= 0.5 * np.clip(fray, 0, 1)
        # It closes on the skin at the temples and behind the ears.
        rows = [skull_at(t, 0.0, -0.050) + np.column_stack([0 * t, 0.004 + 0.055 * step(0.0, -0.45, np.cos(t)), 0 * t]), *rows]
    u, v = np.meshgrid(np.linspace(0, 1, n), np.linspace(0, 1, len(rows)))
    g.grid("skull", from_head(rows), rigid("head"), caps=(False, True), out=core, local=np.vstack([np.column_stack([u.ravel(), v.ravel()])]))
    if g.lod == 2:
        t = np.array([(-0.076, 0.262, -0.008, 0.034, 0.034), (-0.096, 0.400, -0.030, 0.072, 0.066), (-0.116, 0.385, -0.140, 0.052, 0.044), (-0.120, 0.290, -0.215, 0.018, 0.016)])
        g.grid("lock", from_head(tube(t, 3)), rigid("head"), caps=(False, True))
        return
    # The pink tie.
    m = 7 if g.lod == 0 else 4
    a = np.arange(m) * 2 * np.pi / m
    ring = lambda r, h: np.column_stack([-0.082 + np.cos(a) * r, 0.338 + h + 0.10 * np.cos(a) * r, -0.012 + np.sin(a) * r])
    prof = ((0.028, -0.021), (0.043, -0.008), (0.042, 0.008), (0.026, 0.018)) if g.lod == 0 else ((0.044, -0.014), (0.040, 0.014))
    g.grid("tie", from_head([ring(*p) for p in prof]), rigid("head"), out=from_head([-0.082, 0.338, -0.012]))
    for i, (steps, sides, half, thick, path) in enumerate(LOCKS):
        if g.lod == 1:
            if i in (0, 1, 3, 14):
                p = np.array([(*q, half * w * 1.15, thick * w * 1.2) for q, w in zip([path[0], path[1 if i == 0 else len(path) // 2], path[-2 if i == 0 else -1]], (1.0, 0.95, 0.25))])
                p[0, :3] += [0.012, -0.050, 0.004]
                g.grid("lock", from_head(tube(p, 3)), rigid("head"), caps=(False, True))
            continue
        # Thick through the middle, drawn out to a round tip, and curled over at the end.
        p = np.array(path, float)
        x = np.linspace(0, 1, steps)
        at = CubicSpline(np.linspace(0, 1, len(p)), p, axis=0)(x)
        w = np.interp(x, [0, 0.12, 0.40, 0.70, 0.90, 1.0], [0.80, 1.05, 1.14, 1.0, 0.66, 0.16])
        side, turn = np.sign(p[-1, 2]) or 1, 5.2 * np.clip(x - 0.42, 0, 1) / 0.58
        curl = (0.017 if i in MAIN else 0.012) * np.clip(x - 0.42, 0, 1) / 0.58
        at[:, 2] += side * curl * np.sin(turn + i)
        at[:, 1] += curl * (1 - np.cos(turn))
        at[:, 0] -= curl * np.cos(turn + i) * 0.6
        rows = np.column_stack([at, half * w, thick * w])
        out = at.mean(0) - [-0.03, 0.15, 0]
        local = np.column_stack([np.repeat(x, sides), np.full(steps * sides, (i * 0.37) % 1)])
        g.grid("lock", from_head(tube(rows, sides, up=out)), rigid("head"), caps=(False, True), local=local)


# rings, sides, half width, half thickness, path in the head frame
MAIN = {0, 1, 2, 3, 14}
LOCKS = [
    (7, 5, 0.032, 0.029, [(-0.085, 0.322, -0.012), (-0.090, 0.378, 0.010), (-0.092, 0.412, 0.004), (-0.092, 0.434, -0.022), (-0.088, 0.450, -0.026), (-0.080, 0.456, -0.004), (-0.074, 0.444, 0.022)]),
    (8, 6, 0.061, 0.053, [(-0.085, 0.322, -0.022), (-0.100, 0.386, -0.055), (-0.112, 0.404, -0.092), (-0.122, 0.388, -0.130), (-0.128, 0.352, -0.160), (-0.128, 0.318, -0.180), (-0.120, 0.296, -0.198)]),
    (8, 5, 0.036, 0.031, [(-0.085, 0.325, -0.020), (-0.110, 0.372, -0.020), (-0.140, 0.384, -0.056), (-0.160, 0.350, -0.100), (-0.164, 0.300, -0.126), (-0.150, 0.262, -0.150)]),
    (8, 5, 0.028, 0.024, [(-0.125, 0.330, -0.172), (-0.120, 0.300, -0.200), (-0.120, 0.289, -0.236), (-0.114, 0.264, -0.264), (-0.108, 0.232, -0.262), (-0.104, 0.210, -0.234)]),
    (6, 5, 0.021, 0.020, [(-0.082, 0.330, -0.008), (-0.074, 0.354, 0.034), (-0.070, 0.358, 0.064), (-0.066, 0.345, 0.090), (-0.062, 0.322, 0.099), (-0.060, 0.303, 0.086)]),
    (6, 4, 0.013, 0.012, [(-0.090, 0.345, -0.004), (-0.092, 0.385, 0.040), (-0.090, 0.404, 0.050), (-0.086, 0.424, 0.064)]),
    (6, 5, 0.025, 0.020, [(-0.030, 0.262, 0.100), (-0.024, 0.258, 0.134), (-0.018, 0.230, 0.160), (-0.012, 0.196, 0.166), (-0.008, 0.156, 0.146)]),
    (6, 5, 0.022, 0.018, [(-0.020, 0.140, 0.108), (-0.026, 0.132, 0.134), (-0.024, 0.106, 0.150), (-0.014, 0.066, 0.138), (-0.004, 0.026, 0.100)]),
    (6, 5, 0.016, 0.013, [(0.066, 0.160, 0.096), (0.074, 0.110, 0.101), (0.074, 0.060, 0.104), (0.072, 0.022, 0.108), (0.072, -0.012, 0.088)]),
    (6, 5, 0.016, 0.013, [(0.066, 0.160, -0.100), (0.074, 0.110, -0.106), (0.074, 0.060, -0.104), (0.074, 0.020, -0.100), (0.074, -0.020, -0.084)]),
    (6, 5, 0.016, 0.013, [(-0.060, 0.236, -0.130), (-0.056, 0.214, -0.178), (-0.052, 0.190, -0.206), (-0.050, 0.154, -0.198)]),
    (6, 5, 0.021, 0.017, [(-0.030, 0.140, -0.108), (-0.036, 0.120, -0.142), (-0.034, 0.080, -0.146), (-0.026, 0.026, -0.108)]),
    (6, 5, 0.023, 0.019, [(-0.120, 0.080, 0.070), (-0.140, 0.040, 0.074), (-0.136, -0.010, 0.066), (-0.160, -0.052, 0.058)]),
    (6, 5, 0.023, 0.019, [(-0.120, 0.080, -0.070), (-0.142, 0.036, -0.072), (-0.138, -0.016, -0.062), (-0.164, -0.056, -0.052)]),
    (8, 5, 0.038, 0.033, [(-0.090, 0.325, -0.016), (-0.150, 0.372, -0.050), (-0.190, 0.340, -0.070), (-0.204, 0.280, -0.074), (-0.190, 0.220, -0.060), (-0.212, 0.180, -0.044)]),
    (6, 5, 0.023, 0.021, [(-0.084, 0.330, -0.012), (-0.066, 0.388, -0.030), (-0.062, 0.420, -0.062), (-0.068, 0.424, -0.100), (-0.076, 0.404, -0.128), (-0.080, 0.392, -0.150)]),
    (6, 5, 0.021, 0.018, [(-0.092, 0.334, -0.010), (-0.132, 0.392, 0.012), (-0.150, 0.420, -0.020), (-0.156, 0.410, -0.066), (-0.160, 0.376, -0.100), (-0.176, 0.352, -0.120)]),
    (6, 4, 0.012, 0.011, [(-0.100, 0.385, -0.090), (-0.090, 0.412, -0.130), (-0.088, 0.408, -0.170), (-0.092, 0.384, -0.200), (-0.096, 0.384, -0.224)]),
    (6, 5, 0.023, 0.020, [(-0.090, 0.328, -0.006), (-0.150, 0.366, 0.024), (-0.184, 0.330, 0.044), (-0.190, 0.274, 0.040), (-0.210, 0.250, 0.030)]),
]


def band_at(turn, k, off=0.0):
    """The visor's band, 0 at its seam with the brim to 1 on top. It dips towards the ears."""
    s, c = np.sin(turn), np.cos(turn)
    v = 0.192 - 0.058 * (1 - np.clip(c, -0.25, 1)) + k * (0.034 + 0.020 * np.clip(c, 0, 1))
    r = 1.0 - 0.055 * k * np.clip(c, 0, 1)
    # Behind the ears it runs on as a narrow strap.
    v = v - 0.010 * k * step(0.0, -0.6, c)
    off = off + 0.0025
    return np.stack([-0.020 + spow(c, 0.95) * (np.where(c > 0, 0.168, 0.155) * r + off), v, spow(s, 0.95) * (0.150 * r + off)], -1)


def brim_at(turn, k):
    """k runs 0 at the band to 1 at the edge; the sides droop."""
    p = band_at(turn, 0.04)
    reach = 0.066 * np.clip(np.cos(turn * 1.20), 0, 1) ** 0.5
    p = p + np.stack([np.ones_like(turn), 0 * turn, 0.45 * np.sin(turn)], -1) * reach[..., None] * k
    # It runs out into the band at the temples.
    p[..., 1] += 0.006 * k - 0.050 * k * np.abs(np.sin(turn)) ** 1.4 * step(1.30, 0.92, np.abs(turn)) - 0.006 * k * k
    return p


def visor(g):
    core = from_head([-0.02, 0.19, 0])
    m = [19, 4, 4][g.lod]
    b = np.radians(np.linspace(-180, 180, m) if g.lod < 1 else [-95, -32, 32, 95])
    prof = ((0.0, -0.012), (0.0, 0.002), (0.5, 0.004), (1.0, 0.0)) if g.lod == 0 else ((0.0, 0.006 * g.lod), (1.0, 0.006 * g.lod))
    rows = [band_at(b, k, off) for k, off in prof]
    u, v = np.meshgrid(b, [k for k, _ in prof])
    g.grid("band", from_head(rows), rigid("head"), closed=False, out=core, local=np.column_stack([u.ravel(), v.ravel()]))
    m = [11, 4, 3][g.lod]
    b = np.radians(np.linspace(-74, 74, m))
    if g.lod:
        rows = [brim_at(b, 0), brim_at(b, 1.0)]
        g.grid("brim", from_head([*rows, brim_at(b, 0) - [0, 0.016, 0]][: 4 - g.lod]), rigid("head"), closed=False, out=np.tile(from_head(brim_at(b, 0.5) - [0, 0.010, 0]), (4 - g.lod, 1)))
        return
    prof = ((0, 0), (0.5, 0.001), (0.93, 0.002), (1.0, -0.005), (0.92, -0.011), (0.0, -0.012))
    thin = 0.15 + 0.85 * step(1.30, 1.0, np.abs(b))
    rows = [brim_at(b, k) + np.column_stack([0 * b, h * thin, 0 * b]) for k, h in prof]
    mid = np.tile(brim_at(b, 0.6) - [0, 0.005, 0], (len(rows), 1))
    u, v = np.meshgrid(b, [0, 0.5, 0.93, 1.0, 1.08, 2.0])
    g.grid("brim", from_head(rows), rigid("head"), closed=False, out=from_head(mid), local=np.column_stack([u.ravel(), v.ravel()]))


# ---------------------------------------------------------------- trunk
TRUNK = [
    # y, half width, front, back
    (0.400, 0.138, 0.082, -0.134), (0.440, 0.143, 0.094, -0.128), (0.480, 0.139, 0.104, -0.116), (0.515, 0.120, 0.104, -0.080), (0.545, 0.094, 0.097, -0.062), (0.575, 0.079, 0.092, -0.064),
    (0.605, 0.083, 0.095, -0.080), (0.635, 0.099, 0.106, -0.104), (0.665, 0.113, 0.108, -0.120), (0.695, 0.120, 0.096, -0.137), (0.725, 0.124, 0.064, -0.148),
    (0.755, 0.124, 0.022, -0.155), (0.785, 0.112, -0.014, -0.157), (0.810, 0.086, -0.036, -0.156), (0.832, 0.058, -0.048, -0.152), (0.850, 0.046, -0.052, -0.146),
]


def trunk_at(turn, y, off=0.0, power=0.84):
    w, f, b = curve(TRUNK, y)
    s, c = np.sin(turn), np.cos(turn)
    mid, half = (f + b) / 2, (f - b) / 2
    return np.stack([mid + spow(c, power) * (half + off), y * np.ones_like(turn), spow(s, power) * (w + off)], -1)


def trunk_weights(points):
    return [between("hip", "torso", step(0.47, 0.62, p[1])) for p in points]


def seam_front(z):
    """Height of the shirt's neckline in front."""
    return 0.728 + 0.118 * (np.abs(z) / 0.068) ** 2.6


def shirt_edge(p):
    """Metres inside the tank top's cloth: positive on it, 0 along its seams."""
    x, y, z = p[..., 0], p[..., 1], np.abs(p[..., 2])
    front = step(-0.075, -0.055, x)
    neck = np.where(z < 0.075, seam_front(z), 9) * front + (1 - front) * (0.800 + 0.05 * (z / 0.06) ** 3)
    # The strap runs over the shoulder between neck and armhole.
    collar = np.minimum((neck - y) * 0.7, 1) if np.ndim(y) == 0 else np.minimum((neck - y) * 0.7, 1.0)
    collar = np.maximum(collar, z - 0.062)
    hole = np.interp(y, [0.655, 0.680, 0.72, 0.76, 0.80, 0.85], [0.150, 0.116, 0.098, 0.090, 0.088, 0.092]) - z
    return np.minimum(np.minimum(collar, hole), y - 0.584)


def trunk(g):
    n = [18, 7, 5][g.lod]
    t = np.arange(n) * 2 * np.pi / n
    ys = [[0.516, 0.552, 0.588, 0.614, 0.650, 0.674, 0.700, 0.726, 0.754, 0.782, 0.806, 0.830, 0.850], [0.53, 0.665, 0.75, 0.835], [0.53, 0.67, 0.83]][g.lod]
    rows = []
    for y in ys:
        r = trunk_at(t, np.full(n, float(y)))
        # The bust, and a small waist fold.
        z = np.abs(r[:, 2])
        out = 0.024 * np.exp(-(((z - 0.050) / 0.034) ** 2) - ((y - 0.697) / 0.032) ** 2) * (np.cos(t) > 0.05)
        out += -0.006 * np.exp(-((z / 0.016) ** 2) - ((y - 0.690) / 0.030) ** 2) * (np.cos(t) > 0.3)
        r[:, 0] += out
        if g.lod == 0:
            r += np.column_stack([np.cos(t), 0 * t, np.sin(t)]) * (0.0045 * step(-0.004, 0.006, shirt_edge(r)))[:, None]
        rows.append(r)
    g.grid("trunk", rows, trunk_weights, caps=(False, g.lod > 0), out=np.array([-0.02, 0.68, 0.0]))
    if g.lod == 0:
        # The cropped hem hangs clear of the belly.
        prof = ((0.604, 0.004), (0.590, 0.012), (0.576, 0.012), (0.578, -0.004))
        g.grid("hem", [trunk_at(t, np.full(n, y) + 0.004 * np.sin(t * 3 + 1), o) for y, o in prof], trunk_weights, out=np.tile([[-0.0, 0.59, 0.0]], (n * 4, 1)))
    if g.lod < 2:
        wound(g, "torso", [-0.100, 0.848, -0.003], (0.30, 1, 0), 0.042, 0.044, 0.034)
    m = [9, 5, 3][g.lod]
    neck = [(-0.100, 0.822, -0.003, 0.054, 0.052), (-0.098, 0.856, -0.004, 0.045, 0.046), (-0.088, 0.885, -0.005, 0.043, 0.048), (-0.076, 0.920, -0.005, 0.042, 0.050)]
    bend = lambda points: [between("torso", "head", step(0.822, 0.880, p[1])) for p in points]
    g.grid("neck", tube(neck if g.lod == 0 else [neck[0], neck[2]], m), bend, out=np.array([-0.09, 0.86, -0.003]) if g.lod else None)


def wound(g, joint, at, way, wide, deep, long, up=(1.0, 0.0, 0.0)):
    """Torn flesh in the collar that closes the neck once the head is gone."""
    if g.lod == 2:
        return
    n = [6, 3][g.lod]
    at, d = np.asarray(at, float), np.asarray(way, float) / np.linalg.norm(way)
    u, v = square(d, up)
    a = np.arange(n) * 2 * np.pi / n
    ring = lambda k, h, rag=0.0: at + (np.cos(a)[:, None] * u * deep + np.sin(a)[:, None] * v * wide) * k + d * (h * long + rag * np.sin(a * 4 + 1)[:, None])
    # Radius, height along the limb.
    shape = ((1.0, 0.0, 0.005), (0.52, 0.72, 0.004)) if g.lod == 0 else ((1.0, 0.0, 0.0),)
    k = np.array([s[0] for s in shape])
    r = [ring(*s) for s in shape]
    points = np.vstack([*r, [at + d * long * (1.30 if g.lod == 0 else 0.8)]])
    faces = [f for j in range(len(r) - 1) for i in range(n) for f in ((j * n + i, j * n + (i + 1) % n, j * n + n + (i + 1) % n), (j * n + i, j * n + n + (i + 1) % n, j * n + n + i))]
    faces += [((len(r) - 1) * n + i, (len(r) - 1) * n + (i + 1) % n, len(points) - 1) for i in range(n)]
    g.add("plug", points, faces, rigid(joint), np.column_stack([np.append(np.repeat(k, n), 0), np.zeros(len(points))]), out=at - d * 0.10)


def square(d, up):
    u = np.asarray(up, float) - d * (d @ np.asarray(up, float))
    u /= np.linalg.norm(u)
    return u, np.cross(d, u)


# Cap codes that show only a lost limb's own raw end (src/render/assets/crowdParts.ts capNames).
OWN_ENDS = ["armL", "armR", "foreArmL", "foreArmR", "legL", "legR", "shinL", "shinR", "handL", "handR"]
# Linear colours of a raw end: torn rim, two of wet muscle, fat and bone.
RIM, MUSCLE, WET, FAT, BONE = (0.045, 0.002, 0.003), (0.13, 0.004, 0.006), (0.24, 0.006, 0.009), (0.26, 0.04, 0.026), (0.50, 0.36, 0.21)


def raw_end(g, names, joint, at, way, wide, deep, long, up=(1.0, 0.0, 0.0)):
    """The raw end of a lost limb. It hides as a cap until the cut, so no bent joint lets one poke through."""
    at, d = np.asarray(at, float), np.asarray(way, float) / np.linalg.norm(way)
    u, v = square(d, up)
    for name in names:
        n = [8, 4, 3][g.lod] if len(names) == 1 else [5, 4, 3][g.lod]
        a = np.arange(n) * 2 * np.pi / n + 0.4
        # A frayed edge, a hollow of muscle, and the bone broken off beside its middle.
        ring = lambda k, h, rag, aside: (at + (np.cos(a)[:, None] * u * deep + np.sin(a)[:, None] * v * wide) * k * (1 + rag * np.sin(a * 2 + 2)[:, None]) + d * long * (h + 1.5 * rag * np.sin(a * 3 + 1))[:, None] + u * deep * aside).tolist()
        if g.lod:
            rings, colors = [ring(1.0, 0, 0, 0), [(at + d * long).tolist()]], [[RIM, MUSCLE], [WET]]
            if g.lod == 2:
                rings, colors = [ring(1.2, 0.3, 0, 0)], [[MUSCLE]]
        else:
            rings, colors = [ring(1.0, 0, 0.04, 0), ring(0.70, 0.50, 0.08, 0)], [[RIM, RIM, MUSCLE], [WET, MUSCLE, FAT, MUSCLE, WET]]
        g.ends.append(dict(code=len(OWN_ENDS) + 1 + OWN_ENDS.index(name), joints={joint: 1}, rings=rings, colors=colors))
        if g.lod == 0:
            k = np.arange(3) * 2 * np.pi / 3
            bone = lambda r, h: (at + (np.cos(k)[:, None] * u + np.sin(k)[:, None] * v) * min(wide, deep) * r + d * long * (h + 0.12 * np.cos(k * 2 + 1))[:, None] + u * deep * 0.10).tolist()
            g.ends.append(dict(code=len(OWN_ENDS) + 1 + OWN_ENDS.index(name), joints={joint: 1}, rings=[bone(0.25, 0.50), bone(0.21, 1.25)], colors=[[FAT], [BONE, BONE, FAT]]))


# ---------------------------------------------------------------- limbs
def side_of(side):
    return "R" if side > 0 else "L"


ARM = [
    # x, y, z, half across, half up
    (-0.074, 0.739, 0.074, 0.028, 0.032), (-0.072, 0.735, 0.098, 0.052, 0.057), (-0.067, 0.728, 0.138, 0.058, 0.062), (-0.062, 0.722, 0.188, 0.046, 0.049),
    (-0.067, 0.712, 0.234, 0.046, 0.048), (-0.067, 0.697, 0.264, 0.048, 0.050), (-0.058, 0.680, 0.296, 0.042, 0.044), (-0.047, 0.661, 0.326, 0.034, 0.036), (-0.036, 0.638, 0.354, 0.030, 0.032), (-0.027, 0.618, 0.374, 0.016, 0.017),
]
WRIST = np.array([-0.026, 0.617, 0.376])


def arm(g, side):
    k = side_of(side)
    flip = lambda rings: np.asarray(rings) * [1, 1, side]

    def weights(points):
        out = []
        for p in points:
            z = abs(p[2])
            # The rig's elbow sits down at the wrist (motion/armSockets.ts puts it right on it): the arm swings
            # whole and the hand hangs on the forearm joint. The rig's own hand joint only curls the fingers.
            past = 0 if z < 0.30 else (p[1] - 0.640) / -0.034
            out.append(between("torso", "arm" + k, step(0.060, 0.085, z)) if z < 0.20 else between("arm" + k, "foreArm" + k, step(0, 1, past)))
        return out

    n = [9, 5, 3][g.lod]
    raw_end(g, ["arm" + k], "torso", (-0.067, 0.731, 0.110 * side), (0.03, -0.10, side), 0.058, 0.054, 0.026, up=(0, 1, 0))
    raw_end(g, ["foreArm" + k, "hand" + k], "arm" + k, (-0.032, 0.630, 0.363 * side), (0.30, -0.64, 0.70 * side), 0.041, 0.041, 0.022, up=(1, 0, 0))
    path = ARM if g.lod == 0 else [(-0.074, 0.739, 0.060, 0.046, 0.052), ARM[4], ARM[8]]
    g.grid("arm", flip(tube(path, n, up=(0, 1, 0))), weights)
    d = np.array([0.30, -0.64, 0.70])
    d /= np.linalg.norm(d)
    mid = np.array([-0.040, 0.646, 0.346])
    prof = ((-0.029, 0.029), (-0.018, 0.0465), (0.014, 0.0480), (0.027, 0.026)) if g.lod == 0 else ((-0.026, 0.044), (0.026, 0.044))
    if g.lod < 2:
        # The ring's rows share one axis, also where the profile folds back.
        a = np.arange(n) * 2 * np.pi / n
        u = np.array([0, 1.0, 0]) - d * d[1]
        u /= np.linalg.norm(u)
        v = np.cross(d, u)
        # Soft towelling: the roll bunches unevenly round the wrist.
        soft = 0.0 if g.lod else 1.0
        rings = [mid + d * (h + soft * 0.003 * np.sin(a * 2 + 1)[:, None]) + (np.cos(a)[:, None] * u + np.sin(a)[:, None] * v) * (r + soft * 0.0022 * np.sin(a * 3 + h * 160)[:, None]) for h, r in prof]
        g.grid("cuff", flip(rings), rigid("arm" + k), out=np.tile(mid * [1, 1, side], (len(rings) * n, 1)))
    hand(g, side, weights)


# base, knuckle bend and tip of index, middle, ring and little finger, then the thumb: x, y, z, radius
FINGERS = [
    [(0.020, 0.578, 0.402, 0.0130), (0.036, 0.570, 0.390, 0.0118), (0.047, 0.562, 0.368, 0.0122), (0.050, 0.554, 0.345, 0.0105), (0.047, 0.549, 0.329, 0.0055)],
    [(0.016, 0.560, 0.407, 0.0135), (0.032, 0.549, 0.396, 0.0122), (0.043, 0.539, 0.373, 0.0125), (0.045, 0.531, 0.349, 0.0108), (0.041, 0.527, 0.333, 0.0056)],
    [(0.006, 0.543, 0.406, 0.0130), (0.020, 0.530, 0.396, 0.0118), (0.029, 0.520, 0.374, 0.0120), (0.030, 0.513, 0.352, 0.0104), (0.026, 0.510, 0.337, 0.0054)],
    [(-0.007, 0.531, 0.401, 0.0116), (0.005, 0.519, 0.391, 0.0104), (0.012, 0.511, 0.372, 0.0106), (0.012, 0.506, 0.354, 0.0092), (0.008, 0.505, 0.341, 0.0048)],
    [(-0.020, 0.604, 0.372, 0.0160), (0.002, 0.604, 0.358, 0.0160), (0.022, 0.607, 0.347, 0.0138), (0.055, 0.607, 0.330, 0.0112), (0.063, 0.604, 0.325, 0.0056)],
]


def hand(g, side, weights):
    flip = lambda rings: np.asarray(rings) * [1, 1, side]
    if g.lod:
        path = [(-0.042, 0.648, 0.344, 0.034, 0.034), (0.004, 0.565, 0.398, 0.038, 0.026), (0.036, 0.535, 0.345, 0.032, 0.016)]
        path = path if g.lod == 1 else path[::2]
        g.grid("hand", flip(tube(path, 4 if g.lod == 1 else 3, up=(0, 0, 1))), weights, caps=(False, True))
        if g.lod == 1:
            g.grid("hand", flip(tube([(-0.012, 0.604, 0.366, 0.016, 0.016), (0.060, 0.604, 0.328, 0.010, 0.010)], 3)), weights, caps=(False, True))
        return
    #      x, y, z, half across, half thick
    palm = [(-0.040, 0.646, 0.350, 0.026, 0.026), (-0.028, 0.620, 0.374, 0.030, 0.029), (-0.016, 0.598, 0.388, 0.035, 0.027), (-0.006, 0.578, 0.396, 0.040, 0.024), (0.000, 0.562, 0.399, 0.037, 0.021), (0.002, 0.548, 0.397, 0.027, 0.015)]
    # The palm lies along the fingers' row, its back to the outside.
    g.grid("hand", flip(tube(palm, 8, up=(0, 0, 1), power=0.9)), rigid("foreArm" + side_of(side)), caps=(False, True), out=np.vstack([np.repeat(np.array(palm)[:, :3], 8, 0), palm[-2][:3]]) * [1, 1, side])
    for i, p in enumerate(FINGERS):
        p = np.array(p)
        if i < 4:
            # Rooted deep in the palm: the knuckle never opens.
            p[0, :3] += (WRIST - p[0, :3]) * 0.38
        up = (0, 1, 0) if i < 4 else (0.3, 1, 0)
        t = np.repeat(np.linspace(0, 1, 5), 5)
        curl = [between("foreArm" + side_of(side), "hand" + side_of(side), 0.24 * step(0.25, 0.95, x)) for x in (*t, 1)]
        g.grid("finger", flip(tube(np.column_stack([p, p[:, 3]]), 5, up=up)), lambda _, curl=curl: curl, caps=(False, True), out=np.vstack([np.repeat(p[:, :3], 5, 0), p[-2, :3]]) * [1, 1, side], local=np.column_stack([t, np.full(25, i / 4)]))


# y, then centre x and z and half depth and width of the right leg, and centre x and z of the left one.
LEGS = [
    (0.500, -0.012, 0.070, 0.090, 0.056, -0.040, 0.070), (0.455, -0.020, 0.094, 0.092, 0.064, -0.058, 0.092), (0.410, -0.030, 0.112, 0.082, 0.066, -0.080, 0.108), (0.365, -0.040, 0.132, 0.070, 0.063, -0.104, 0.126),
    (0.320, -0.046, 0.157, 0.060, 0.056, -0.128, 0.146), (0.280, -0.047, 0.182, 0.056, 0.050, -0.143, 0.170), (0.248, -0.049, 0.203, 0.058, 0.050, -0.149, 0.188), (0.220, -0.055, 0.219, 0.053, 0.046, -0.150, 0.203),
    (0.190, -0.062, 0.230, 0.047, 0.041, -0.150, 0.216), (0.150, -0.066, 0.236, 0.042, 0.037, -0.152, 0.222),
]


def leg_rows(side, ys):
    r = np.array(sorted(LEGS))
    at = lambda i: PchipInterpolator(r[:, 0], r[:, i])(ys)
    # Her left thigh is drawn a little slimmer, as the picture shows it.
    slim = 1.0 if side > 0 else 0.92
    return np.column_stack([at(1 if side > 0 else 5), ys, at(2 if side > 0 else 6), at(3), at(4) * slim])


def leg_weights(g, side):
    k = side_of(side)

    def weights(points):
        out = []
        for p in points:
            y, z = p[1], p[2] * side
            if y > 0.372:
                out.append(between("hip", "leg" + k, step(0.530, 0.410, y) * step(-0.012, 0.050, z)))
            else:
                # Knee and ankle are the drawn ones (motion/legSockets.ts): the shin turns between them, and
                # where it enters the collar it is the shoe's own.
                out.append(between("leg" + k, "shin" + k, step(0.360, 0.292, y)) if y > 0.245 else between("shin" + k, "foot" + k, step(0.224, 0.176, y)))
        return out

    return weights


def leg(g, side):
    n = [10, 4, 3][g.lod]
    t = np.arange(n) * 2 * np.pi / n + (np.pi / n if g.lod else 0)
    s, c = spow(np.sin(t), 0.94), spow(np.cos(t), 0.94)
    ys = np.array([[0.468, 0.415, 0.372, 0.346, 0.322, 0.296, 0.266, 0.234, 0.200, 0.160], [0.43, 0.32, 0.235, 0.150], [0.42, 0.27, 0.150]][g.lod])
    rows = []
    for x, y, z, d, w in leg_rows(side, ys):
        ring = np.column_stack([x + c * d, np.full(n, y), z + s * w])
        # A knee in front, a calf behind.
        ring[:, [0, 2]] = [x, z] + (ring[:, [0, 2]] - [x, z]) * (0.93 if y > 0.45 else 1)
        ring[:, 0] += 0.008 * np.exp(-(((y - 0.325) / 0.018) ** 2)) * (c > 0.6) - 0.009 * np.exp(-(((y - 0.268) / 0.03) ** 2)) * (c < -0.6)
        rows.append(ring * [1, 1, side])
    g.grid("leg", rows, leg_weights(g, side), out=np.repeat([[x, y, z * side] for x, y, z, _, _ in leg_rows(side, ys)], n, 0))
    k = side_of(side)
    x, y, z, d, w = leg_rows(side, np.array([0.445]))[0]
    raw_end(g, ["leg" + k], "hip", (x, y, (z - 0.006) * side), (0, -1, 0.25 * side), w * 0.86, d * 0.80, 0.052)
    x, y, z, d, w = leg_rows(side, np.array([0.350]))[0]
    raw_end(g, ["shin" + k], "leg" + k, (x + 0.002, y + 0.001, (z + 0.008) * side), (0, -1, 0.15 * side), w * 0.97, d * 0.97, 0.034)
    shoe(g, side)


HEM = 0.392


def shorts_ring(side, n, h, off):
    """h runs 1 at the hem to 0 up in the seat. The hem climbs on the outside, where the leg is slit."""
    t = np.arange(n) * 2 * np.pi / n
    s, c = spow(np.sin(t), 0.90), spow(np.cos(t), 0.90)
    y = 0.500 + (HEM - 0.500) * h + h * (0.054 * np.clip(s, 0, 1) ** 3 - 0.012 * np.clip(-s, 0, 1))
    q = leg_rows(side, y)
    # Loose in front and behind, close on the outside.
    p = np.column_stack([q[:, 0] + c * (q[:, 3] + off), y, q[:, 2] + s * (q[:, 4] + off * (1 - 0.35 * np.clip(s, 0, 1)))])
    # Outside it runs down from the seat without a step.
    wide = np.interp(y, [0.40, 0.44, 0.48, 0.50], [0.170, 0.158, 0.146, 0.138]) - 0.25 * np.abs(p[:, 0] - q[:, 0])
    p[:, 2] = np.where(p[:, 2] > wide, wide + 0.35 * (p[:, 2] - wide), p[:, 2])
    # The inner seam meets its twin at the crotch.
    if h < 0.75:
        p[:, 2] = np.maximum(p[:, 2], -0.004)
    return p * [1, 1, side]


# Rings of a leg of the shorts: h as in shorts_ring, metres off the thigh.
SHORTS_NEAR = ((0.0, -0.020), (0.17, -0.003), (0.42, 0.004), (0.86, 0.004), (1.0, 0.007), (1.01, 0.001), (0.80, -0.006))


def shorts(g):
    n = [18, 6, 5][g.lod]
    t = np.arange(n) * 2 * np.pi / n
    prof = [((0.548, -0.004), (0.553, 0.008), (0.522, 0.010), (0.480, 0.003), (0.445, -0.014)), ((0.552, 0.006), (0.450, 0.000)), ((0.552, 0.006), (0.450, 0.000))][g.lod]
    # The band dips in front.
    dip = lambda y, x: y - 0.012 * np.clip(np.cos(t), 0, 1) * (y > 0.5)
    rows = [trunk_at(t, np.full(n, y), o) for y, o in prof]
    for r in rows:
        r[:, 1] = dip(r[:, 1], 0)
    if g.lod == 0:
        rows.append(trunk_at(t, np.full(n, 0.414), -0.046))
    # The band moves with the belly it holds: no slit opens between them.
    g.grid("seat", rows, trunk_weights, caps=(False, True), out=np.array([-0.01, 0.47, 0.0]))
    for side in (-1, 1):
        n = [14, 5, 3][g.lod]
        prof = [SHORTS_NEAR, ((0.0, -0.016), (1.0, 0.012)), ((0.0, -0.016), (1.0, 0.012))][g.lod]
        rows = [shorts_ring(side, n, h, o) for h, o in prof]
        mid = np.repeat([[q[0], y, q[2] * side] for y, q in ((np.mean(r[:, 1]), leg_rows(side, np.array([np.mean(r[:, 1])]))[0]) for r in rows)], n, 0)
        if g.lod == 0:
            # Inside the fold the cloth looks inwards.
            mid[-n:] = rows[-2] + (rows[-2] - mid[-n:]) * 0.4
        u, v = np.meshgrid(np.linspace(0, 1, n), [h for h, _ in prof])
        g.grid("shorts", rows, leg_weights(g, side), out=mid, local=np.column_stack([u.ravel(), v.ravel()]))


YAW = {1: 0.20, -1: 0.16}
FEET = {1: np.array([-0.002, 0.0, 0.242]), -1: np.array([-0.098, 0.0, 0.229])}


def place(side, a, h, z):
    f, w = FEET[side], YAW[side]
    return np.stack([f[0] + a * np.cos(w) - z * np.sin(w), h * np.ones_like(np.asarray(a, float)), f[2] + a * np.sin(w) + z * np.cos(w)], -1)


def shoe(g, side):
    """A swollen trainer: wedge sole with a red toe, padded collar, high heel tab."""
    k = side_of(side)
    n = [14, 5, 4][g.lod]
    t = np.arange(n) * 2 * np.pi / n

    def ring(y, heel, toe, half, rise=0.0, spring=0.0):
        s, co = spow(np.sin(t), 0.82), spow(np.cos(t), 0.82)
        x = (toe + heel) / 2 + co * (toe - heel) / 2
        along = np.clip((x - heel) / (toe - heel), 0, 1)
        w = half * (0.84 + 0.20 * np.sin(np.pi * np.clip(along * 1.02 - 0.05, 0, 1)) ** 0.8)
        p = place(side, x, 0.0, s * w)
        p[:, 1] = y + rise * step(0.6, 0.0, along) + spring * step(0.72, 1.0, along)
        return p * [1, 1, side]

    mid = place(side, 0.0, 0.08, 0.0) * [1, 1, side]
    if g.lod:
        rows = [(0.0, -0.130, 0.128, 0.086), (0.085, -0.132, 0.136, 0.086), (0.195, -0.118, 0.016, 0.064)]
        g.grid("shoe", [ring(*r) for r in rows], rigid("foot" + k), caps=(True, False), out=mid)
        return
    sole = [(0.0, -0.126, 0.117, 0.080, 0, 0.006), (0.046, -0.136, 0.143, 0.089, 0.006, 0.022), (0.056, -0.128, 0.134, 0.082, 0.006, 0.022)]
    g.grid("sole", [ring(*r) for r in sole], rigid("foot" + k), caps=(True, False), out=mid * [1, 0.35, 1])
    upper = [(0.050, -0.127, 0.134, 0.081, 0.006, 0.018), (0.090, -0.131, 0.136, 0.085, 0.004, 0.006), (0.126, -0.127, 0.096, 0.075), (0.154, -0.113, 0.030, 0.059, 0.004),
             (0.166, -0.121, 0.032, 0.071, 0.010), (0.186, -0.124, 0.028, 0.074, 0.016), (0.201, -0.111, 0.012, 0.060, 0.018), (0.184, -0.101, -0.008, 0.043, 0.012)]
    core = np.tile(mid, (len(upper) * n, 1))
    for i in (7,):
        # Down inside the collar the lining looks at the ankle.
        core[i * n : i * n + n] = ring(*upper[i][:1], -0.20, 0.08, 0.12)
    g.grid("shoe", [ring(*r) for r in upper], rigid("foot" + k), out=core)
    q = lambda a, h, z: place(side, np.array(a), h, np.array(z)) * [1, 1, side]
    tongue = [[q(a, h + lift, z) for z, lift in ((-0.030, -0.006), (0.0, 0.004), (0.030, -0.006))] for a, h in ((0.070, 0.142), (0.042, 0.166), (0.022, 0.190), (0.018, 0.210), (0.008, 0.209), (0.004, 0.180))]
    g.grid("tongue2", tongue, rigid("foot" + k), closed=False, out=np.tile(q(-0.02, 0.10, 0.0), (18, 1)))
    for i, (x, y, half) in enumerate(((0.080, 0.141, 0.036), (0.058, 0.157, 0.038), (0.036, 0.174, 0.038))):
        lean = 0.010 * (1 if i % 2 else -1)
        path = [(*q(x - 0.020, y - 0.014, -half), 0.007, 0.006), (*q(x + lean * 0.3, y + 0.008, 0.0), 0.0075, 0.0065), (*q(x - 0.020, y - 0.014, half), 0.007, 0.006)]
        g.grid("lace", tube(path, 3, up=(0, 1, 0)), rigid("foot" + k))


def sculpt(lod):
    g = Body(lod)
    head(g)
    hair(g)
    visor(g)
    trunk(g)
    shorts(g)
    for side in (-1, 1):
        arm(g, side)
        leg(g, side)
    g.v, g.f, g.part, g.local, g.role = np.array(g.v), np.array(g.f), np.array(g.part), np.array(g.local), np.array(g.role)
    return g


if __name__ == "__main__":
    for lod in range(3):
        b = sculpt(lod)
        names, count = np.unique(b.part[b.f[:, 0]], return_counts=True)
        print(lod, len(b.f), dict(zip(names.tolist(), count.tolist())), b.v.min(0).round(3), b.v.max(0).round(3))
