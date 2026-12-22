"""Infected delivery driver, authored from nothing on the rest joints of his rig.

Game metres: x forward, y up, z to his right. Every piece is its own sheet with its own weights. The
head is drawn in its own frame (forward, up, side from the neck joint) and tipped up by TILT, as the
rig carries it. The satchel box rides on the spine, never on the head. `sculpt(lod)` returns the Body.
"""

import json
from pathlib import Path

import numpy as np
from scipy.interpolate import PchipInterpolator
from scipy.spatial import Delaunay

ROOT = Path(__file__).resolve().parents[2]
RIG = json.loads((ROOT / ".cache/assets/figures/inf.delivery-driver.lod0.json").read_text())["bones"]
NAMES = [b["name"] for b in RIG]
J = {b["name"]: np.array(b["point"], float) for b in RIG}
TILT = 0.39
# The head hangs a little forward and low between the shoulders.
NECK = J["head"] + [0.030, -0.024, 0.0]
C, S = np.cos(TILT), np.sin(TILT)
# Eyes and mouth in the head frame: height, half spacing, half sizes.
EYE_V, EYE_W, EYE_RW, EYE_RV = 0.206, 0.073, 0.034, 0.0140
MOUTH_V, MOUTH_W, MOUTH_H = 0.093, 0.078, 0.038
FACE_U = 0.12
CAP_V, CAP_U, CAP_RU, CAP_RW = 0.312, 0.142, 0.208, 0.200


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
    # height, half width, front, back (from FACE_U)
    (-0.002, 0.044, 0.105, -0.060), (0.012, 0.080, 0.146, -0.090), (0.034, 0.106, 0.163, -0.115), (0.065, 0.125, 0.168, -0.135), (0.105, 0.138, 0.168, -0.150),
    (0.155, 0.149, 0.170, -0.158), (0.210, 0.156, 0.170, -0.162), (0.260, 0.157, 0.168, -0.165), (0.310, 0.153, 0.160, -0.165), (0.370, 0.135, 0.145, -0.150),
]


def mouth_r(w, v):
    """1 on the edge of the opening: a square shout, wider below."""
    y = (v - MOUTH_V) / MOUTH_H
    wide = MOUTH_W * (1 - 0.07 * y)
    return (np.abs(w / wide) ** 2.7 + np.abs(y) ** 2.7) ** (1 / 2.7)


def eye_r(w, v):
    a = np.abs(w) - EYE_W
    return np.hypot(a / EYE_RW, (v - EYE_V - a * 0.24) / EYE_RV)


def face_at(turn, v):
    """turn 0 is straight ahead, positive to his right."""
    w0, f, b = curve(FACE, v)
    s, c = np.sin(turn), np.cos(turn)
    w = spow(s, 0.84) * w0
    u = FACE_U + np.where(c > 0, spow(c, 0.78) * f, spow(c, 0.9) * -b)
    a = np.abs(w)
    ahead = step(0.0, 0.45, c)
    bump = lambda cw, cv, rw, rv: np.exp(-(((a - cw) / rw) ** 2) - ((v - cv) / rv) ** 2)
    e, m = eye_r(w, v), mouth_r(w, v)
    lift = 0.034 * np.exp(-((a / 0.022) ** 2)) * step(0.240, 0.178, v) * step(0.150, 0.166, v)
    lift += 0.016 * bump(0.020, 0.170, 0.012, 0.011) + 0.010 * bump(0, 0.225, 0.016, 0.02)
    lift += 0.026 * np.exp(-(((v - 0.240 - (a - 0.05) * 0.36) / 0.013) ** 2)) * step(0.008, 0.024, a) * step(0.13, 0.09, a)
    lift -= 0.017 * np.exp(-((e / 1.5) ** 4))
    lift += 0.013 * np.sqrt(np.clip(1 - (e / 1.02) ** 2, 0, 1))
    lift += 0.013 * bump(0.098, 0.165, 0.026, 0.022)
    lift += 0.014 * np.exp(-(((m - 1.0) / 0.5) ** 2)) + 0.013 * np.exp(-(((m - 1.14) / 0.12) ** 2))
    lift -= 0.010 * bump(0.105, 0.095, 0.018, 0.04)
    lift += 0.014 * bump(0, 0.020, 0.036, 0.022)
    lift -= 0.058 * step(1.02, 0.72, m)
    return np.stack([u + lift * ahead, v * np.ones_like(u), w], -1)


def turn_of(w, v):
    w0 = curve(FACE, v)[0]
    return np.arcsin(np.clip(spow(np.clip(w / w0, -1, 1), 1 / 0.84), -1, 1))


def lip(a, k):
    y = MOUTH_V + spow(np.sin(a), 2 / 2.7) * MOUTH_H * k
    w = spow(np.cos(a), 2 / 2.7) * MOUTH_W * k * (1 - 0.07 * (y - MOUTH_V) / MOUTH_H)
    return w, y


def head(g):
    inside = from_head([FACE_U, 0.15, 0])
    if g.lod:
        turns = np.radians([-120, -62, -24, 24, 62, 120] if g.lod == 1 else [-140, -75, -28, 28, 75, 140])
        vs = [0.0, 0.05, 0.10, 0.19, 0.335] if g.lod == 1 else [0.0, 0.335]
        rows = []
        for v in vs:
            r = face_at(turns, np.full(len(turns), v))
            r[:, 0] = np.maximum(r[:, 0], FACE_U + 0.155 * np.cos(turns))
            rows.append(r)
        g.grid("face", from_head(rows), rigid("head"), closed=False, out=inside)
        return
    pts = []  # turn, v
    for n, k in ((6, 0.36), (12, 0.74), (18, 0.94), (20, 1.06), (20, 1.19), (16, 1.42)):
        pts += [(turn_of(w, v), v) for w, v in (lip(a, k) for a in np.linspace(0, 2 * np.pi, n, endpoint=False)) if v > 0.0]
    for side in (-1, 1):
        def lid(a, k, side=side):
            x = np.cos(a) * EYE_RW * k
            return side * (EYE_W + x), EYE_V + np.sin(a) * EYE_RV * k + x * 0.24

        for n, k in ((1, 0.0), (6, 0.55), (12, 0.98), (12, 1.25), (10, 1.7)):
            pts += [(turn_of(w, v), v) for w, v in (lid(a, k) for a in np.linspace(0, 2 * np.pi, n, endpoint=False))]
    for v, ws in ((0.243, (0, 0.016)), (0.225, (0, 0.011, 0.023)), (0.206, (0, 0.011)), (0.188, (0, 0.010, 0.022)), (0.175, (0, 0.010, 0.020, 0.031)), (0.163, (0, 0.010, 0.023)), (0.155, (0, 0.018, 0.036))):
        pts += [(turn_of(s * w, v), v) for w in ws for s in ((1,) if w == 0 else (-1, 1))]
    fixed = np.array(pts, float)
    for v in (-0.002, 0.014, 0.032, 0.054, 0.082, 0.115, 0.150, 0.186, 0.222, 0.255, 0.285, 0.335):
        for t in np.radians([-180, -130, -100, -80, -64, -50, -38, -26, -13, 0, 13, 26, 38, 50, 64, 80, 100, 130, 180]):
            if abs(t) > 1.7 and v not in (-0.002, 0.054, 0.150, 0.335):
                continue
            if abs(t) < 1.5 and eye_r(np.sin(t) * 0.15, v) < 2.0:
                continue
            if np.min(np.hypot((fixed[:, 0] - t) * 0.15, fixed[:, 1] - v)) > 0.0165:
                if abs(t) < 1.4 and mouth_r(np.sin(t) * 0.14, v) < 1.36:
                    continue
                pts.append((t, v))
    pts = np.array(pts, float)
    tri = Delaunay(pts * [0.15, 1]).simplices
    q = face_at(pts[:, 0], pts[:, 1])
    p2 = pts[tri] * [0.15, 1]
    flat = lambda m: (m[:, 1, 0] - m[:, 0, 0]) * (m[:, 2, 1] - m[:, 0, 1]) - (m[:, 1, 1] - m[:, 0, 1]) * (m[:, 2, 0] - m[:, 0, 0])
    tri = tri[np.abs(flat(p2)) > 1e-6]
    turn = flat(pts[tri]) < 0
    tri[turn] = tri[turn][:, ::-1]
    n = len(q)
    points = np.vstack([q, [[FACE_U, -0.008, 0]]])
    low = np.flatnonzero(pts[:, 1] < -0.001)
    low = low[np.argsort(pts[low, 0])]
    under = [(n, low[i + 1], low[i]) for i in range(len(low) - 1)]
    g.add("face", from_head(points), np.vstack([tri, under]), rigid("head"), np.vstack([pts, [[0, -0.02]]]), out=inside)
    teeth(g)
    t = np.array([(0.195, 0.070, 0, 0.034, 0.011), (0.235, 0.076, 0, 0.034, 0.011), (0.262, 0.070, 0, 0.026, 0.009), (0.272, 0.066, 0, 0.010, 0.004)])
    g.grid("tongue", from_head(tube(t, 6, up=(0, 1, 0))), rigid("head"), caps=(False, True))
    for side in (-1, 1):
        ear(g, side)


def teeth(g):
    # Two dense, crooked rows that follow the lips: half width share of the mouth, then each tooth's length.
    up = (0.017, 0.021, 0.019, 0.025, 0.021, 0.022, 0.024, 0.019, 0.021, 0.016)
    down = (0.016, 0.020, 0.024, 0.019, 0.021, 0.018, 0.024, 0.020, 0.015)
    for s, row in ((1, up), (-1, down)):
        r = 0.86 * MOUTH_W / len(row)
        for i, long in enumerate(row):
            w = -0.86 * MOUTH_W + r * (2 * i + 1)
            y = MOUTH_V + s * MOUTH_H * 0.95 * (1 - abs(w / MOUTH_W) ** 2.7) ** (1 / 2.7)
            root = face_at(turn_of(np.array(w * 1.04), np.array(y)), np.array(MOUTH_V + (y - MOUTH_V) * 1.1))
            root = np.array([root[0] - 0.009, y + s * 0.006, w])
            lean = np.array([0.06, -s, -np.sign(w) * 0.05 * abs(w) / MOUTH_W + 0.05 * np.sin(i * 2.3 + s)])
            across = np.array([-w / MOUTH_W * 0.9, 0, 1.0])
            across /= np.linalg.norm(across)
            deep = np.cross(across, lean)
            deep /= np.linalg.norm(deep)
            face = deep * (np.sign(deep[0]) or 1)
            rows = [[root + lean * long * 0.88 * t + across * r * k, root + lean * long * t + face * r * 0.7 * k, root + lean * long * 0.92 * t - across * r * k] for t, k in ((0, 1.12), (0.65, 1.06), (1.0, 0.72))]
            g.grid("tooth", from_head(rows), rigid("head"), closed=False, out=from_head(root - face * 0.05))


def ear(g, side):
    a = np.linspace(0, 2 * np.pi, 8, endpoint=False)
    wide, tall = 0.028 * (1 + 0.22 * np.sin(a)), 0.041 * (1 + 0.16 * np.clip(np.sin(a), 0, 1) ** 4)
    at = lambda k, z: np.column_stack([0.108 + np.cos(a) * wide * k - 0.010 * np.sin(a) * k, 0.205 + np.sin(a) * tall * k, side * (z - 0.010 - 0.010 * np.cos(a) * k)])
    g.grid("ear", from_head([at(0.72, 0.135), at(1.0, 0.159), at(0.92, 0.168), at(0.62, 0.158)]), rigid("head"), caps=(False, True), out=from_head([0.108, 0.205, side * 0.12]))


DOME = [(0.0, 1.0), (0.030, 1.012), (0.070, 1.005), (0.108, 0.955), (0.140, 0.855), (0.166, 0.700), (0.184, 0.490), (0.194, 0.250), (0.197, 0.0)]


def cap_at(turn, k, off=0.0):
    """k runs 0 at the band to 1 on the crown."""
    d = np.array(DOME)
    x = np.linspace(0, 1, len(d))
    h, r = PchipInterpolator(x, d[:, 0])(k), PchipInterpolator(x, d[:, 1])(k)
    s, c = np.sin(turn), np.cos(turn)
    # The front panels stand a little prouder and taller than the back.
    u = CAP_U + spow(c, 0.92) * (CAP_RU * r + off) * (1 + 0.02 * c)
    return np.stack([u, CAP_V + h * (1 + 0.05 * c * r) * np.ones_like(turn) - 0.006 * (1 - k) * c, spow(s, 0.92) * (CAP_RW * r + off)], -1)


def brim_at(turn, k):
    """k runs 0 at the band to 1 at the edge; the sides droop."""
    p = cap_at(turn, 0.02)
    reach = 0.122 * np.clip(np.cos(turn * 1.22), 0, 1) ** 0.55
    out = np.stack([np.ones_like(turn), 0 * turn, 0.36 * np.sin(turn)], -1)
    p = p + out * reach[..., None] * k
    p[..., 1] += 0.010 + 0.004 * k - 0.052 * k * np.sin(turn) ** 2 - 0.008 * k * k
    return p


def cap(g):
    n = [24, 7, 6][g.lod]
    t = np.arange(n) * 2 * np.pi / n
    ks = [np.linspace(0, 0.92, 7), [0, 0.42, 0.75], [0, 0.55]][g.lod]
    core = from_head([CAP_U, CAP_V, 0])
    rows = [cap_at(t, k) for k in ks]
    if g.lod == 0:
        # A rolled band edge closes the hat over the hair.
        band = cap_at(t, 0.0, -0.030) + [0, 0.008, 0]
        # In front it runs back to the forehead, so nothing shows between them from below.
        brow = face_at(t, np.full(n, CAP_V + 0.012))
        band += (brow - [0.012, 0, 0] - band) * step(-0.1, 0.35, np.cos(t))[:, None]
        rows = [band, cap_at(t, 0.0, -0.004) - [0, 0.006, 0], *rows]
    g.grid("cap", from_head(rows), rigid("head"), caps=(g.lod > 0, True), out=core)
    m = [13, 5, 3][g.lod]
    b = np.radians(np.linspace(-68, 68, m) if g.lod < 2 else [-65, 0, 65])
    top = [brim_at(b, k) for k in ([0, 0.35, 0.7, 0.96, 1.0] if g.lod == 0 else [0, 1.0])]
    if g.lod == 0:
        rows = [*top, brim_at(b, 0.985) - [0, 0.012, 0], brim_at(b, 0.6) - [0, 0.013, 0], brim_at(b, 0.0) - [0, 0.014, 0]]
        u, v = np.meshgrid(np.linspace(-1, 1, m), [0, 0.35, 0.7, 0.96, 1.0, 1.05, 1.5, 2.0])
        mid = np.tile((brim_at(b, 0.55) - [0, 0.0065, 0]), (len(rows), 1))
        g.grid("brim", from_head(rows), rigid("head"), closed=False, out=from_head(mid), local=np.column_stack([u.ravel(), v.ravel()]))
        # The covered button.
        a = np.arange(5) * 2 * np.pi / 5
        crown = CAP_V + 0.199
        g.grid("button", from_head([np.column_stack([CAP_U + np.cos(a) * r, 0 * a + crown + h, np.sin(a) * r]) for r, h in ((0.019, -0.008), (0.018, 0.006), (0.010, 0.013))]), rigid("head"), caps=(False, True))
    else:
        rows = [*top, brim_at(b, 0.0) - [0, 0.02, 0]]
        g.grid("brim", from_head(rows), rigid("head"), closed=False, out=np.tile(from_head(brim_at(b, 0.5) - [0, 0.012, 0]), (len(rows), 1)))


# turn from ahead, top height, tip height, tip turn, half width, how far the curl stands off, upward flick
LOCKS = [
    (64, 0.320, 0.200, 56, 0.018, 0.014, 0.004), (77, 0.320, 0.206, 65, 0.028, 0.046, 0.020), (92, 0.320, 0.226, 86, 0.036, 0.086, 0.044), (105, 0.315, 0.196, 113, 0.035, 0.080, 0.040),
    (119, 0.315, 0.160, 128, 0.037, 0.078, 0.036), (134, 0.310, 0.205, 145, 0.037, 0.084, 0.044), (147, 0.310, 0.130, 153, 0.037, 0.066, 0.032), (168, 0.310, 0.130, 174, 0.040, 0.058, 0.032),
]


def hair(g):
    inside = from_head([FACE_U, 0.2, 0])
    if g.lod:
        t = np.radians([74, 135, 225, 286] if g.lod == 1 else [72, 130, 230, 288])
        rows = []
        for v, off in ((0.340, 0.020), (0.245, 0.042), (0.08, 0.002)) if g.lod == 1 else ((0.34, 0.02), (0.05, 0.012)):
            r = face_at(t, np.full(len(t), v))
            rows.append(r + np.column_stack([np.cos(t) * off, 0 * t, np.sin(t) * off]))
        g.grid("hair", from_head(rows), rigid("head"), closed=False, out=inside)
        return
    t = np.radians(np.linspace(96, 264, 7))
    rows = []
    for v, off in ((0.322, 0.016), (0.22, 0.020), (0.095, -0.010)):
        r = face_at(t, np.full(len(t), v))
        off = np.where((np.arange(7) == 0) | (np.arange(7) == 6), -0.012, off)
        rows.append(r + np.column_stack([np.cos(t) * off, 0 * t, np.sin(t) * off]))
    g.grid("hair", from_head(rows), rigid("head"), closed=False, out=inside, local=np.column_stack([np.repeat(0.5, 21), np.tile(np.linspace(0, 1, 7), 3)]))
    for i, (a, top, tip, b, half, off, flick) in enumerate(LOCKS):
        for side in (-1, 1):
            # Thicker and further out on the side the picture shows.
            uneven = 1 + 0.16 * np.sin(i * 2.6 + side)
            half, off = (LOCKS[i][4] * 1.2, LOCKS[i][5] * 1.25) if side > 0 else (LOCKS[i][4], LOCKS[i][5])
            low = tip - (0.012 if side > 0 else 0.0) + 0.008 * ((i * 7 + side) % 3 - 1)
            path = []
            for k, wide, out, up in ((0, 0.8, 0.1, 0), (0.28, 1.05, 0.55, 0), (0.58, 0.96, 0.62, 0), (0.84, 0.72, 0.70, 0), (1.0, 0.42, 1.05, 0.35), (1.0, 0.04, 1.42, 1.25)):
                ang, v = np.radians(a + (b - a) * k + side * 2.0 * (i % 3) + 5 * np.sin(k * 5 + i * 1.9)), top + (low - top) * k + flick * up
                p = face_at(np.array(ang * side), np.array(v)) + np.array([np.cos(ang), 0, np.sin(ang) * side]) * (0.012 + off * out)
                path.append((*p, half * uneven * wide, 0.021 * wide + 0.001))
            normal = (np.cos(np.radians(a)), 0.25, np.sin(np.radians(a)) * side)
            g.grid("hair", from_head(tube(np.array(path), 4, up=normal)), rigid("head"), caps=(False, True), local=np.column_stack([np.repeat([0, 0.28, 0.6, 0.85, 0.95, 1], 4), np.full(24, (i * 0.37 + side * 0.11) % 1)]))


# ---------------------------------------------------------------- trunk
TRUNK = [
    # y, half width, front, back
    (0.560, 0.206, 0.144, -0.176), (0.600, 0.204, 0.146, -0.172), (0.640, 0.214, 0.156, -0.170), (0.700, 0.222, 0.155, -0.162), (0.800, 0.230, 0.150, -0.152), (0.900, 0.238, 0.146, -0.146),
    (1.000, 0.250, 0.140, -0.146), (1.080, 0.258, 0.130, -0.150), (1.140, 0.244, 0.112, -0.148), (1.185, 0.200, 0.092, -0.135), (1.220, 0.145, 0.072, -0.115), (1.250, 0.105, 0.055, -0.098),
]


def shift(y):
    """The shoulders lean a little to his right, under the head."""
    return 0.030 * step(0.90, 1.22, y)


def trunk_at(turn, y, off=0.0, power=0.80):
    w, f, b = curve(TRUNK, y)
    s, c = np.sin(turn), np.cos(turn)
    mid, half = (f + b) / 2, (f - b) / 2
    return np.stack([mid + spow(c, power) * (half + off), y * np.ones_like(turn), shift(y) + spow(s, power) * (w + off)], -1)


def trunk_weights(points):
    return [between("hip", "torso", step(0.60, 0.78, p[1])) for p in points]


def shirt(g):
    n = [22, 8, 6][g.lod]
    t = np.arange(n) * 2 * np.pi / n
    ys = [[0.612, 0.625, 0.660, 0.740, 0.840, 0.940, 1.030, 1.105, 1.165, 1.215], [0.565, 0.80, 1.05, 1.215], [0.57, 1.05, 1.21]][g.lod]
    rows = []
    for y in ys:
        # Bloused over the belt.
        puff = 0.018 * step(0.612, 0.635, y) * step(0.78, 0.66, y) if g.lod == 0 else 0
        r = trunk_at(t, np.full(n, float(y)), puff)
        if g.lod == 0:
            soft = 0.005 * np.sin(t * 5 + y * 31) * step(0.80, 0.66, y) + 0.003 * np.sin(t * 3 - y * 23)
            r[:, 0] += soft * np.cos(t)
            r[:, 2] += soft * np.sin(t)
            # Button placket.
            r[:, 0] += 0.004 * np.exp(-(((r[:, 2] - shift(y)) / 0.018) ** 4)) * (np.cos(t) > 0.5)
        rows.append(r)
    if g.lod == 0:
        rows = [trunk_at(t, np.full(n, 0.634), -0.012), *rows]
    g.grid("shirt", rows, trunk_weights, caps=(False, g.lod > 0), out=np.array([-0.01, 0.92, 0.01]))
    neck = [0.012, 1.258, 0.034]
    if g.lod < 2:
        wound(g, "torso", neck, (0.22, 1, 0), 0.066, 0.066, 0.024)
    if g.lod:
        return
    # What is left when the head comes off, then the neck that goes with it.
    t = np.arange(10) * 2 * np.pi / 10
    ring = lambda w, d, y, x=0.0: np.column_stack([x + np.cos(t) * d, 0 * t + y, 0.032 + np.sin(t) * w])
    g.grid("stub", [ring(0.116, 0.088, 1.192, -0.022), ring(0.070, 0.068, 1.180), ring(0.067, 0.067, 1.257, 0.012) + [0, 0.004, 0] * np.sin(t * 3)[:, None]], rigid("torso"), out=[0.0, 1.0, 0.032])
    neck = [(-0.026, 1.12, 0.032, 0.082, 0.078), (-0.004, 1.19, 0.034, 0.080, 0.076), (0.020, 1.27, 0.035, 0.078, 0.076)]
    g.grid("neck", tube(neck, 8), rigid("head"))


def wound(g, joint, at, way, wide, deep, long, up=(1.0, 0.0, 0.0)):
    """Torn flesh that waits inside a whole limb and closes what a cut leaves: a ragged dome with the bone end in it."""
    n = [7, 3, 3][g.lod]
    a, d = np.arange(n) * 2 * np.pi / n, np.asarray(way, float) / np.linalg.norm(way)
    u = np.asarray(up, float) - d * (d @ np.asarray(up, float))
    u /= np.linalg.norm(u)
    v = np.cross(d, u)
    ring = lambda k, h, rag=0.0: np.asarray(at) + (np.cos(a)[:, None] * u * deep + np.sin(a)[:, None] * v * wide) * k + d * (h * long + rag * np.sin(a * 4 + 1)[:, None])
    # Radius, height along the limb.
    shape = ((1.0, 0.0, 0.004), (0.46, 0.75, 0.002), (0.27, 1.30, 0.0)) if g.lod == 0 else ((1.0, 0.0, 0.0),)
    k = np.array([s[0] for s in shape])
    r = [ring(*s) for s in shape]
    at_tip = np.asarray(at) + d * long * (1.30 if g.lod == 0 else 0.8)
    points = np.vstack([*r, [at_tip]])
    faces = [f for j in range(len(r) - 1) for i in range(n) for f in ((j * n + i, j * n + (i + 1) % n, j * n + n + (i + 1) % n), (j * n + i, j * n + n + (i + 1) % n, j * n + n + i))]
    faces += [((len(r) - 1) * n + i, (len(r) - 1) * n + (i + 1) % n, len(points) - 1) for i in range(n)]
    g.add("plug", points, faces, joint if isinstance(joint, list) else rigid(joint), np.column_stack([np.append(np.repeat(k, n), 0), np.zeros(len(points))]), out=np.asarray(at) - d * 0.10)


def collar(g):
    """A stand round the neck and two broad leaves lying on the chest."""
    if g.lod == 2:
        return
    n = 11 if g.lod == 0 else 6
    turn = np.pi + np.linspace(-1, 1, n) * (np.pi - 0.30)
    a = np.abs(np.linspace(-1, 1, n))
    rows = []
    prof = ((0.098, 0.082, 1.200, 1.130), (0.106, 0.092, 1.268, 1.172), (0.118, 0.104, 1.264, 1.168), (0.150, 0.132, 1.218, 1.140))
    for w, d, back, front in prof if g.lod == 0 else (prof[1], prof[3]):
        y = back + (front - back) * step(0.35, 0.95, a)
        rows.append(np.column_stack([-0.018 + np.cos(turn) * d * (1 + 0.32 * step(0.5, 1, a)), y, 0.032 + np.sin(turn) * w]))
    m = len(rows)
    g.grid("collar", rows, rigid("torso"), closed=False, out=np.tile([[-0.02, 1.15, 0.03]], (n * m, 1)), local=np.column_stack([np.tile(np.linspace(0, 1, n), m), np.repeat(np.linspace(0, 1, m), n)]))
    if g.lod:
        return
    # Leaf: neck line, middle and free edge, from the opening back to under the ear.
    lines = np.array([[(0.024, 1.146), (0.058, 1.178), (0.090, 1.214), (0.106, 1.248)], [(0.064, 1.126), (0.100, 1.156), (0.130, 1.190), (0.142, 1.224)], [(0.112, 1.094), (0.136, 1.134), (0.158, 1.168), (0.166, 1.200)]])
    lift = np.array([[0.014, 0.022, 0.028, 0.028], [0.022, 0.028, 0.032, 0.030], [0.012, 0.018, 0.022, 0.018]])
    for side in (-1, 1):
        top = []
        for row, off in zip(lines, lift):
            z, y = row.T
            w, f, b = curve(TRUNK, y)
            c = (1 - np.clip(z / (w + off), 0, 0.96) ** 2.5) ** 0.40
            top.append(np.column_stack([(f + b) / 2 + c * ((f - b) / 2 + off), y, shift(y) + z * side]))
        top = np.array(top)
        sheet = np.concatenate([top, top[2:] - [0.012, 0, 0], top[1:2] - [0.016, 0, 0]])
        u, v = np.meshgrid(np.linspace(0, 1, 4), [0, 0.5, 1, 1.05, 1.1])
        g.grid("leaf", sheet, rigid("torso"), closed=False, out=np.repeat([[-0.05, 1.05, 0.02]], 20, 0), local=np.column_stack([u.ravel(), v.ravel()]))


def pack_rings(n, rows, off=0.0):
    t = np.arange(n) * 2 * np.pi / n + np.pi / n
    s, c = spow(np.sin(t), 0.34), spow(np.cos(t), 0.34)
    return [np.column_stack([(a + b) / 2 + c * ((a - b) / 2 + off), np.full(n, y), 0.0 + s * (w + off)]) for y, a, b, w in rows]


#        y, front, back, half width
PACK = [(0.606, -0.150, -0.485, 0.296), (0.620, -0.128, -0.518, 0.326), (0.650, -0.122, -0.528, 0.338), (0.800, -0.114, -0.502, 0.342), (0.980, -0.112, -0.476, 0.344), (1.160, -0.116, -0.452, 0.338), (1.206, -0.130, -0.438, 0.324), (1.226, -0.160, -0.412, 0.292)]


def pack(g):
    """The insulated delivery box, slung on the shoulders."""
    n = [16, 8, 4][g.lod]
    rows = PACK if g.lod == 0 else [PACK[i] for i in (1, 6)]
    rings = pack_rings(n, rows)
    g.grid("pack", rings, rigid("torso"), caps=(g.lod < 2, g.lod < 2))
    if g.lod == 2:
        for ring in rings:
            g.add("pack", ring, [(0, 1, 2), (0, 2, 3)], rigid("torso"), out=[-0.30, 0.9, 0])
    if g.lod:
        return
    # Side pockets with a rolled flap, and one pocket behind.
    for side in (-1, 1):
        if g.lod == 0:
            box = lambda y, z, k: [(-0.470 + 0.10 * (y - 0.62), y, z), (-0.470 + 0.10 * (y - 0.62) + 0.012, y, z + k), (-0.270, y, z + k), (-0.258, y, z)]
            rows = [[(x, y, q * side) for x, y, q in box(y, 0.335, k)] for y, k in ((0.640, 0.003), (0.660, 0.018), (0.800, 0.021), (0.900, 0.014), (0.908, 0.034), (0.960, 0.037), (0.985, 0.004))]
            u, v = np.meshgrid(np.linspace(0, 1, 4), np.linspace(0, 1, 7))
            g.grid("pocket", rows, rigid("torso"), closed=False, out=np.tile([[-0.37, 0.80, 0.30 * side]], (28, 1)), local=np.column_stack([u.ravel(), v.ravel()]))
    # Straps over the shoulders.
    for side in (-1, 1):
        run = [(-0.175, 1.130), (-0.125, 1.205), (-0.060, 1.238), (0.010, 1.232), (0.070, 1.195), (0.106, 1.160), (0.124, 1.120), (0.118, 1.085)]
        run = run if g.lod == 0 else run[::3][:3]
        c = np.array(run)
        d = np.gradient(c, axis=0)
        d /= np.linalg.norm(d, axis=1, keepdims=True)
        up = np.column_stack([-d[:, 1], d[:, 0]]) * -1
        up *= np.sign((up * (c - [-0.02, 1.0])).sum(1))[:, None]
        z = np.interp(np.arange(len(run)), [0, len(run) - 1], [0.158, 0.190]) if g.lod == 0 else np.full(len(run), 0.17)
        prof = [(-0.024, -0.016), (-0.022, 0.009), (0.022, 0.007), (0.024, -0.018)] if g.lod == 0 else [(-0.034, 0.006), (0.034, 0.006)]
        # The shoulder falls away outwards.
        fall = lambda e, i: -0.55 * (e + 0.03) * np.clip(1 - abs(c[i, 0] + 0.03) / 0.12, 0, 1)
        rows = [[(c[i, 0] + up[i, 0] * h, c[i, 1] + up[i, 1] * h + fall(e, i), shift(c[i, 1]) + (z[i] + e) * side) for e, h in prof] for i in range(len(run))]
        g.grid("strap", rows, rigid("torso"), closed=False, out=np.tile([[-0.02, 1.0, 0.18 * side]], (len(run) * len(prof), 1)))


def belt(g):
    if g.lod:
        return
    n = 20
    t = np.arange(n) * 2 * np.pi / n
    prof = ((0.568, 0.004), (0.574, 0.016), (0.618, 0.016))
    g.grid("belt", [trunk_at(t, np.full(n, y), o) for y, o in prof], rigid("hip"), out=np.array([-0.01, 0.595, 0]))
    o = np.array([0.166, 0.594, 0.006])
    ring = lambda k, d: np.array([[o[0] + d, o[1] + spow(np.sin(a), 0.4) * (0.027 - k), o[2] + spow(np.cos(a), 0.4) * (0.044 - k)] for a in np.linspace(0, 2 * np.pi, 10, endpoint=False) + np.pi / 10])
    g.grid("buckle", [ring(0.0, -0.010), ring(0.003, 0.007), ring(0.012, -0.008)], rigid("hip"), out=np.tile(ring(0.006, -0.010), (3, 1)))
    # The scanner clipped to his chest.
    q = lambda k, d: [(d + 0.146 + 0.0, 0.962 + b * 0.052 * k, 0.196 + e * 0.032 * k) for e, b in ((-0.8, -1), (0.8, -1), (1, -0.8), (1, 0.8), (0.8, 1), (-0.8, 1), (-1, 0.8), (-1, -0.8))]
    tip = lambda r: [(x - 0.45 * max(0, z - 0.150), y, z) for x, y, z in r]
    g.grid("scanner", [tip(q(1.04, -0.022)), tip(q(1.0, 0.010)), tip(q(0.82, 0.014)), tip(q(0.60, 0.009))], trunk_weights, caps=(False, True), out=[0.08, 0.962, 0.190])


# ---------------------------------------------------------------- limbs
def side_of(side):
    return "R" if side > 0 else "L"


def arm(g, side):
    k = side_of(side)
    flip = lambda rings: np.asarray(rings) * [1, 1, side]
    n = [11, 5, 4][g.lod]
    #        x, y, z, half across, half fore and aft
    path = [(-0.018, 1.164, 0.170, 0.040, 0.074), (-0.018, 1.146, 0.214, 0.070, 0.098), (-0.016, 1.098, 0.250, 0.083, 0.113), (-0.012, 1.038, 0.271, 0.084, 0.118), (-0.006, 0.985, 0.288, 0.092, 0.122), (0.0, 0.938, 0.298, 0.100, 0.128), (0.002, 0.948, 0.298, 0.088, 0.115), (0.0, 0.990, 0.294, 0.060, 0.076)]
    path = [(x, y, z + side * 0.5 * float(shift(y)), w, h) for x, y, z, w, h in path]

    def weights(points):
        # The shoulder cap stays with the trunk; the hem already swings with the arm.
        return [between("torso", "arm" + k, step(1.10, 0.88, p[1])) for p in points]

    if g.lod:
        # A few wide faces: tuck the shoulder in so no corner stands up beside the head.
        x, y, z, w, h = path[1]
        path[1] = (x, y - 0.012, z - 0.040, w * 0.62, h * 0.62)
    # The flesh a cut leaves at the shoulder (viewTraits shoulderCut) and at the wrist (wristCut).
    # It leans with the limb, so that no reach pulls it through the cloth or the skin.
    wound(g, between("torso", "arm" + k, 0.30), (-0.010, 0.992, 0.287 * side), (0.08, -1, 0.40 * side), 0.064, 0.080, 0.046)
    wound(g, between("arm" + k, "hand" + k, 0.35), (0.140, 0.806, 0.361 * side), (0.94, -0.10, 0.33 * side), 0.045, 0.041, 0.038, up=(0, 1, 0))
    sleeve = np.array(tube(path if g.lod == 0 else [path[i] for i in ((1, 3, 5) if g.lod == 1 else (1, 5))], n, up=(1, 0, 0)))
    if g.lod == 0:
        # A torn hem.
        t = np.arange(n)
        for row, k_ in ((4, 0.4), (5, 1.0), (6, 0.9)):
            sleeve[row, :, 1] += k_ * (0.010 * np.sin(t * 2.4 + side) + 0.008 * np.sin(t * 5.3))
    g.grid("sleeve", flip(sleeve), weights, caps=(g.lod == 0, False))
    hand(g, side)


def hand(g, side):
    k = side_of(side)
    flip = lambda rings: np.asarray(rings) * [1, 1, side]
    #      x, y, z, half across, half thick
    bone = [(-0.004, 0.985, 0.300, 0.048, 0.054), (0.000, 0.915, 0.314, 0.056, 0.062), (0.022, 0.856, 0.326, 0.058, 0.063), (0.070, 0.820, 0.338, 0.055, 0.056), (0.130, 0.808, 0.358, 0.049, 0.047), (0.180, 0.800, 0.378, 0.048, 0.042), (0.225, 0.792, 0.398, 0.066, 0.046), (0.272, 0.774, 0.416, 0.080, 0.043), (0.314, 0.746, 0.431, 0.064, 0.026)]

    def weights(points):
        # Past the wrist the hand belongs to its own joints, so a cut takes all of it.
        return [between("torso", "arm" + k, step(1.10, 0.88, p[1])) if p[1] > 0.88 else between("arm" + k, "hand" + k, step(0.100, 0.205, p[0])) for p in points]

    if g.lod:
        far = [bone[i] for i in ((1, 3, 5, 8) if g.lod == 1 else (1, 8))]
        far = far + [(0.330, 0.655, 0.462, 0.050, 0.022)] if g.lod == 1 else [*far[:1], (0.29, 0.765, 0.42, 0.072, 0.045), (0.325, 0.655, 0.462, 0.040, 0.022)]
        tip = lambda points: [between("arm" + k, "hand" + k, step(0.075, 0.220, p[0])) for p in points]
        g.grid("hand", flip(tube(far, 4 if g.lod == 1 else 3, up=(0, 1, 0))), tip, caps=(False, True))
        if g.lod == 1:
            g.grid("hand", flip(tube([(0.225, 0.775, 0.365, 0.020, 0.022), (0.325, 0.690, 0.350, 0.012, 0.014)], 3, up=(0, 1, 0))), weights, caps=(False, True))
        return
    g.grid("hand", flip(tube(bone, 9, up=(0, 1, 0))), weights, caps=(False, True))
    d = np.array([0.94, 0, 0.33]) / np.hypot(0.94, 0.33)
    across = np.array([-0.33, 0, 0.94]) / np.hypot(0.94, 0.33)
    for i, (a, long, curl) in enumerate(((-0.056, 0.92, 0.94), (-0.019, 1.02, 0.98), (0.020, 0.98, 1.04), (0.057, 0.84, 1.12))):
        p, at, ang = [], np.array([0.282, 0.758 - 0.006 * (i == 3), 0.420]) + across * a, 0.35
        r = 0.0235 - 0.0020 * (i == 3)
        for length, turn, w in ((0.0, 0.0, 0.95), (0.034, 0.20, 1.08), (0.030, 0.45, 1.0), (0.028, 0.44, 1.04), (0.030, 0.14, 0.92), (0.018, 0.02, 0.50)):
            ang += turn * curl
            at = at + (d * np.cos(ang) - np.array([0, 1, 0]) * np.sin(ang)) * length * long + across * a * 0.10 * length / 0.03
            p.append((*at, r * w, r * w * 0.95))

        g.grid("finger", flip(tube(p, 5, up=across)), weights, caps=(False, True), local=np.column_stack([np.repeat(np.linspace(0, 1, 6), 5), np.full(30, i / 4)]))
    p = [(0.196, 0.786, 0.362, 0.028, 0.030), (0.234, 0.766, 0.346, 0.030, 0.030), (0.270, 0.738, 0.336, 0.027, 0.026), (0.297, 0.708, 0.336, 0.026, 0.024), (0.312, 0.682, 0.341, 0.022, 0.020), (0.317, 0.668, 0.344, 0.011, 0.010)]
    g.grid("finger", flip(tube(p, 5, up=(0.7, 0.7, 0))), weights, caps=(False, True), local=np.column_stack([np.repeat(np.linspace(0, 1, 6), 5), np.full(30, 1.0)]))


LEG = [
    # y, centre z, half width, front, back. Wide and bunched: two deep folds over the shoe.
    (0.590, 0.100, 0.106, 0.138, -0.170), (0.540, 0.124, 0.126, 0.146, -0.182), (0.485, 0.166, 0.144, 0.148, -0.182), (0.430, 0.206, 0.150, 0.146, -0.174), (0.375, 0.240, 0.147, 0.144, -0.166), (0.325, 0.263, 0.141, 0.144, -0.164),
    (0.292, 0.273, 0.132, 0.138, -0.160), (0.268, 0.279, 0.155, 0.168, -0.188), (0.246, 0.281, 0.130, 0.138, -0.160), (0.220, 0.282, 0.155, 0.164, -0.186), (0.192, 0.282, 0.148, 0.150, -0.176), (0.180, 0.282, 0.128, 0.124, -0.154), (0.200, 0.280, 0.092, 0.088, -0.118),
]


def leg_at(t, y, off=0.0):
    z, w, f, r = curve(LEG[:-2], y)
    s, co = spow(np.sin(t), 0.86), spow(np.cos(t), 0.86)
    return np.stack([(f + r) / 2 + co * ((f - r) / 2 + off), y * np.ones_like(t), z + s * (w + off)], -1)


def leg_weights(g, side):
    k = side_of(side)

    def weights(points):
        out = []
        for p in points:
            y = p[1]
            if g.lod and y < 0.15:
                # Far away the trouser end is sewn to the shoe: nothing opens between them.
                out.append(rigid("foot" + k))
            elif y > 0.30:
                # The seat follows the pelvis, the outside of the thigh the leg.
                out.append(between("hip", "leg" + k, step(0.62, 0.44, y) * step(-0.02, 0.09, p[2] * side)))
            else:
                # The rig's knee sits down at the hem, where it flips with every step. The cloth ignores it:
                # it hangs from the thigh and only leans with the shoe.
                out.append(between("leg" + k, "foot" + k, (0.5 if g.lod else 0.28) * step(0.27, 0.17, y)))
        return out

    return weights


def leg(g, side):
    rows = LEG if g.lod == 0 else [LEG[i] for i in ((0, 3, 6, 10) if g.lod == 1 else (0, 3, 10))]
    if g.lod:
        # Far away the hem reaches into the shoe: no cuff to hide the gap.
        y, z, w, f, r = rows[-1]
        rows = [*rows[:-1], (0.125, z, w * 0.80, f * 0.72, r * 0.80)]
    n = [14, 5, 4][g.lod]
    t = np.arange(n) * 2 * np.pi / n
    rings = []
    for i, (y, z, w, f, r) in enumerate(rows):
        s, co = spow(np.sin(t), 0.86), spow(np.cos(t), 0.86)
        ring = np.column_stack([(f + r) / 2 + co * (f - r) / 2, np.full(n, y), z + s * w])
        # The inner seam meets its twin at the crotch.
        if y > 0.44:
            ring[:, 2] = np.maximum(ring[:, 2], -0.003)
        if g.lod == 0 and i > 4:
            ring[:, 1] += 0.007 * np.sin(t * 2 + i * 1.7 + side) + 0.004 * np.sin(t * 5 + i)
        rings.append(ring * [1, 1, side])
    core = np.repeat([[(f + r) / 2, y, z * side] for y, z, w, f, r in rows], n, 0)
    g.grid("leg", rings, leg_weights(g, side), out=core)
    if g.lod == 0:
        # Cargo pocket on the outside of the thigh.
        a = np.radians([38, 46, 72, 98, 106])
        sheet = [[*(leg_at(np.array(q), np.array(y), -0.006 if e in (0, 4) else k) * [1, 1, side])] for y, k in ((0.545, -0.004), (0.536, 0.012), (0.500, 0.017), (0.494, 0.009), (0.375, 0.015), (0.360, -0.006)) for e, q in enumerate(a)]
        sheet = np.array(sheet).reshape(6, 5, 3)
        u, v = np.meshgrid(np.linspace(0, 1, 5), np.linspace(0, 1, 6))
        g.grid("cargo", sheet, leg_weights(g, side), closed=False, out=np.tile([[0, 0.45, 0.18 * side]], (30, 1)), local=np.column_stack([u.ravel(), v.ravel()]))
    k = side_of(side)
    if g.lod == 0:
        wound(g, "hip", (-0.018, 0.545, 0.130 * side), (0, -1, 0.10 * side), 0.078, 0.100, 0.030)
    wound(g, "leg" + k, (-0.018, 0.232, 0.280 * side), (0.15, -1, 0.15 * side), 0.092, 0.100, 0.044)
    shoe(g, side)


YAW = 0.36
FEET = {1: np.array([-0.008, 0.0, 0.276]), -1: np.array([-0.036, 0.0, 0.262])}


def shoe(g, side):
    """A fat skate shoe: thick sole, bumper, round toe, stubby tongue."""
    k, FOOT = side_of(side), FEET[side]
    n = [14, 5, 4][g.lod]
    t = np.arange(n) * 2 * np.pi / n

    def ring(y, heel, toe, half, slope=0.0):
        s, co = spow(np.sin(t), 0.80), spow(np.cos(t), 0.80)
        x = (toe + heel) / 2 + co * (toe - heel) / 2
        along = np.clip((x - heel) / (toe - heel), 0, 1)
        w = half * (0.82 + 0.23 * np.sin(np.pi * np.clip(along * 1.02 - 0.05, 0, 1)) ** 0.8)
        z = s * w
        return np.column_stack([FOOT[0] + x * np.cos(YAW) - z * np.sin(YAW), y + slope * along, FOOT[2] + x * np.sin(YAW) + z * np.cos(YAW)]) * [1, 1, side]

    mid = [FOOT[0] + 0.03, 0.09, (FOOT[2] + 0.01) * side]
    if g.lod:
        rows = [(0.0, -0.172, 0.276, 0.118), (0.105, -0.168, 0.268, 0.114), (0.235, -0.130, 0.075, 0.080)]
        rows = rows if g.lod == 1 else rows
        g.grid("shoe", [ring(*r) for r in rows], rigid("foot" + k), caps=(g.lod == 1, False), out=mid)
        return
    sole = [(0.0, -0.150, 0.250, 0.104), (0.008, -0.172, 0.274, 0.118), (0.052, -0.176, 0.280, 0.120), (0.062, -0.166, 0.268, 0.113)]
    g.grid("sole", [ring(*r) for r in sole], rigid("foot" + k), caps=(True, False), out=[mid[0], 0.03, mid[2]])
    upper = [(0.050, -0.164, 0.264, 0.112), (0.090, -0.166, 0.266, 0.112), (0.126, -0.160, 0.246, 0.106), (0.148, -0.154, 0.210, 0.098), (0.172, -0.146, 0.142, 0.088), (0.206, -0.138, 0.090, 0.080), (0.236, -0.134, 0.078, 0.076), (0.226, -0.112, 0.056, 0.058)]
    g.grid("shoe", [ring(*r) for r in upper], rigid("foot" + k), caps=(False, True), out=mid)
    place = lambda a, h, z: (FOOT[0] + a * np.cos(YAW) - z * np.sin(YAW), h, FOOT[2] + a * np.sin(YAW) + z * np.cos(YAW))
    for i, (x, y, half) in enumerate(((0.196, 0.166, 0.044), (0.164, 0.182, 0.046), (0.134, 0.200, 0.045), (0.112, 0.222, 0.042))):
        lean = 0.012 * (1 if i % 2 else -1)
        path = [(*place(x - 0.026, y - 0.018, -half), 0.008, 0.008), (*place(x + lean * 0.3, y + 0.004, 0.0), 0.009, 0.009), (*place(x - 0.026, y - 0.018, half), 0.008, 0.008)]
        g.grid("lace", tube(path, 3, up=(0, 1, 0)) * [1, 1, side], rigid("foot" + k))


def sculpt(lod):
    g = Body(lod)
    head(g)
    cap(g)
    hair(g)
    shirt(g)
    collar(g)
    pack(g)
    belt(g)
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
