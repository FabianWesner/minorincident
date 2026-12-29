"""Bandaged shelter survivor: a freckled boy in a sand polo, his right forearm in a dressing, cuffed jeans, trainers;, authored from nothing on the rest joints of his rig.

Game metres: x forward, y up, z to his right. Every piece is its own sheet with its own weights, two joints
at most. The head is drawn in its own frame (forward, up, side from the neck joint) and tipped up by TILT,
as the rig carries it. Limbs, shoes and ears are built for the right side and repeated on the left, which
shares their paint. `sculpt(lod)` returns the Body.
"""

import json
from pathlib import Path

import numpy as np
from scipy.interpolate import CubicSpline, PchipInterpolator
from scipy.spatial import Delaunay, cKDTree

HERE = Path(__file__).resolve().parent
ROOT = HERE.parents[1]
RIG = json.loads((ROOT / ".cache/assets/figures/shelter-survivor.bandaged.lod0.json").read_text())["bones"]
NAMES = [b["name"] for b in RIG]
J = {b["name"]: np.array(b["point"], float) for b in RIG}
TILT = 0.5
NECK = J["head"]
C, S = np.cos(TILT), np.sin(TILT)
# Eyes and mouth in the head frame: height, half spacing, half sizes. The living-face shader draws its lids here.
EYE_V, EYE_W, EYE_RW, EYE_RV = 0.124, 0.049, 0.0300, 0.0335
MOUTH_V, MOUTH_W = 0.056, 0.029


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
    """Smooth columns against the first one."""
    r = np.array(sorted(rows), float)
    return [PchipInterpolator(r[:, 0], r[:, k])(np.clip(at, r[0, 0], r[-1, 0])) for k in range(1, r.shape[1])]


def spow(v, k):
    return np.sign(v) * np.abs(v) ** k


def unit(v):
    return v / np.maximum(np.linalg.norm(v, axis=-1, keepdims=True), 1e-9)


class Body:
    def __init__(self, lod):
        self.lod = lod
        self.v, self.f, self.part, self.w, self.local, self.role = [], [], [], [], [], []
        self.n = []
        self.flip, self.twin = [], []
        self.pair = None
        self.first = {}

    def add(self, part, points, faces, weights, local=None, out=None, role=-7, normal=None, like=None):
        """`out` is a point or one point per vertex the faces look away from. Sheets with the same `like` share the first one's paint."""
        points, faces = np.asarray(points, float), np.asarray(faces, int)
        tri = points[faces]
        n = np.cross(tri[:, 1] - tri[:, 0], tri[:, 2] - tri[:, 0])
        if out is None:
            flip = np.einsum("ij,ij->", tri[:, 0] - points.mean(0), n) < 0
        else:
            core = np.broadcast_to(np.asarray(out, float), points.shape)[faces].mean(1)
            flip = np.einsum("ij,ij->", tri.mean(1) - core, n) < 0
        base = len(self.v)
        if self.pair is not None and self.pair[0]:
            first = self.pair[1]
            self.twin += list(range(first, first + len(faces)))
            self.pair[1] += len(faces)
        elif like in self.first:
            self.twin += list(range(self.first[like], self.first[like] + len(faces)))
        else:
            if like is not None:
                self.first[like] = len(self.f)
            self.twin += [-1] * len(faces)
        self.flip += [bool(flip)] * len(faces)
        self.f += ((faces[:, ::-1] if flip else faces) + base).tolist()
        self.v += points.tolist()
        self.part += [part] * len(points)
        self.role += [role] * len(points)
        self.local += (np.zeros((len(points), 2)) if local is None else np.asarray(local, float)).tolist()
        self.n += (np.full((len(points), 3), np.nan) if normal is None else normal).tolist()
        self.w += weights(points) if callable(weights) else [weights] * len(points)

    def grid(self, part, rings, weights, closed=True, caps=(False, False), out=None, local=None, role=-7, normal=None, like=None, bulge=0.0):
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
                points = np.vstack([points, r[row].mean(0) + (bulge * unit(r[row].mean(0) - r[row - 1].mean(0)) if row else 0)])
                local = np.vstack([local, local[row * n : row * n + n].mean(0)])
                k = len(points) - 1
                for i in range(n):
                    a, b = row * n + i, row * n + (i + 1) % n
                    faces.append((k, b, a) if row == 0 else (k, a, b))
        self.add(part, points, faces, weights, local, out, role, normal, like)

    def both(self, build):
        """The right side first; the left one repeats its faces and borrows its paint."""
        start = len(self.f)
        build(1)
        self.pair = [True, start]
        build(-1)
        self.pair = None


def rigid(name):
    return [(name, 1.0)]


def between(a, b, t):
    t = float(np.clip(t, 0, 1))
    return [(n, round(w, 4)) for n, w in ((a, 1 - t), (b, t)) if w > 1e-3]


def tube(path, n, start=0.0, up=(1.0, 0.0, 0.0), power=1.0, side=1):
    """Rings along x, y, z, half width across `up`, half width along `up`. `up` may follow the path.
    A left limb winds the other way, so its palm borrows the paint of the right palm."""
    p = np.asarray(path, float)
    ups = np.broadcast_to(np.asarray(up, float), (len(p), 3))
    t = start + np.arange(n) * 2 * np.pi / n
    s, c = spow(np.sin(t), power) * side, spow(np.cos(t), power)
    out = []
    for i in range(len(p)):
        d = unit(p[min(i + 1, len(p) - 1), :3] - p[max(i - 1, 0), :3])
        a = unit(ups[i] - d * (d @ ups[i]))
        b = np.cross(d, a)
        out.append(p[i, :3] + c[:, None] * a * p[i, 4] + s[:, None] * b * p[i, 3])
    return np.array(out)


def spline(rows, steps):
    p = np.asarray(rows, float)
    return PchipInterpolator(np.arange(len(p)), p, axis=0)(np.linspace(0, len(p) - 1, steps))


def side_of(side):
    return "R" if side > 0 else "L"


# ---------------------------------------------------------------- head
FACE = [
    # height, half width, front, back
    (0.001, 0.040, 0.100, -0.050), (0.007, 0.060, 0.122, -0.075), (0.017, 0.080, 0.138, -0.090), (0.035, 0.099, 0.151, -0.100), (0.061, 0.114, 0.159, -0.110),
    (0.092, 0.120, 0.161, -0.120), (0.127, 0.120, 0.160, -0.125), (0.167, 0.117, 0.156, -0.125), (0.207, 0.110, 0.148, -0.120), (0.257, 0.095, 0.130, -0.105),
]


def eye_r(w, v):
    return np.hypot((np.abs(w) - EYE_W) / EYE_RW, (v - EYE_V) / EYE_RV)


def smile(w):
    """Height of the closed lips."""
    return MOUTH_V - 0.010 + 0.017 * np.minimum(np.abs(np.asarray(w) / MOUTH_W), 1.4) ** 2


def face_at(turn, v):
    """turn 0 is straight ahead, positive to his right."""
    w0, f, b = curve(FACE, v)
    s, c = np.sin(turn), np.cos(turn)
    w = spow(s, 0.90) * w0
    u = np.where(c > 0, spow(c, 0.82) * f, spow(c, 0.9) * -b)
    a = np.abs(w)
    ahead = step(0.0, 0.45, c)
    bump = lambda cw, cv, rw, rv: np.exp(-(((a - cw) / rw) ** 2) - ((v - cv) / rv) ** 2)
    e = eye_r(w, v)
    # A small round nose, turned up.
    lift = 0.0225 * np.exp(-(((a / 0.0185) ** 2 + ((v - 0.088) / 0.0165) ** 2) ** 1.5)) + 0.006 * bump(0, 0.104, 0.011, 0.016) + 0.005 * bump(0.012, 0.084, 0.008, 0.008)
    lift -= 0.006 * np.exp(-((e / 1.2) ** 4))
    lift += 0.007 * np.sqrt(np.clip(1 - e**2, 0, 1))
    lift += 0.009 * bump(0.066, 0.068, 0.030, 0.024)
    line = v - smile(w)
    lips = np.exp(-((a / (MOUTH_W * 0.75)) ** 4))
    lift += 0.0026 * lips * (np.exp(-(((line - 0.007) / 0.006) ** 2)) + 1.2 * np.exp(-(((line + 0.007) / 0.006) ** 2)))
    lift -= 0.005 * bump(MOUTH_W, MOUTH_V + 0.006, 0.007, 0.008)
    lift += 0.006 * bump(0, 0.019, 0.030, 0.014)
    # The temples stay under the hair.
    lift -= 0.010 * step(0.160, 0.182, v) * step(0.055, 0.085, a)
    # The brow stands over the eye.
    lift += 0.005 * bump(0.047, 0.172, 0.036, 0.010)
    return np.stack([u + lift * ahead, v * np.ones_like(u), w], -1)


def turn_of(w, v):
    w0 = curve(FACE, v)[0]
    return np.arcsin(np.clip(spow(np.clip(w / w0, -1, 1), 1 / 0.90), -1, 1))


def head(g):
    inside = from_head([0.02, 0.10, 0])
    neck = [(-0.004, 1.040, 0, 0.066, 0.064), (0.002, 1.080, 0, 0.058, 0.056), (0.010, 1.125, 0, 0.054, 0.053), (0.018, 1.180, 0, 0.056, 0.056)]
    if g.lod:
        turns = np.radians([-112, -66, -26, 0, 26, 66, 112] if g.lod == 1 else [-100, -45, 45, 100])
        vs = [-0.004, 0.030, 0.085, 0.200] if g.lod == 1 else [-0.003, 0.05, 0.20]
        rows = [face_at(turns, np.full(len(turns), v)) for v in vs]
        g.grid("face", from_head(rows), rigid("head"), closed=False, out=inside, role=-1)
        g.grid("neck", tube([neck[0], neck[-1]], 5 if g.lod == 1 else 4), rigid("head"), role=-1)
        if g.lod == 1:
            def flap(side):
                q = np.array([[-0.004, 0.036, 0.112], [-0.014, 0.142, 0.118], [-0.066, 0.134, 0.146], [-0.052, 0.056, 0.140]]) * [1, 1, side]
                g.add("ear", from_head(q), [(0, 1, 2), (0, 2, 3)], rigid("head"), [[4.7, 0.3], [1.6, 0.3], [2.6, 0.3], [3.6, 0.3]], role=-1, out=from_head(np.repeat([[0.02, 0.09, 0]], 4, 0)))

            g.both(flap)
        return
    pts = []
    ring = lambda n: np.linspace(0, 2 * np.pi, n, endpoint=False)
    for side in (-1, 1):
        for n, k in ((1, 0.0), (6, 0.6), (12, 1.02), (11, 1.30)):
            pts += [(turn_of(side * (EYE_W + np.cos(a) * EYE_RW * k), EYE_V + np.sin(a) * EYE_RV * k), EYE_V + np.sin(a) * EYE_RV * k) for a in ring(n)]
    for v, ws in ((0.117, (0,)), (0.104, (0, 0.010)), (0.096, (0, 0.009, 0.018)), (0.087, (0, 0.010, 0.020)), (0.079, (0, 0.010, 0.021)), (0.072, (0, 0.012))):
        pts += [(turn_of(s * w, v), v) for w in ws for s in ((1,) if w == 0 else (-1, 1))]
    for w in (0, 0.010, 0.020, 0.029):
        for d in (0.007, 0.0, -0.007, -0.015) if w < 0.029 else (0.0,):
            pts += [(turn_of(s * w, smile(w) + d), float(smile(w) + d)) for s in ((1,) if w == 0 else (-1, 1))]
    fixed = np.array(pts, float)
    for v in (0.001, 0.007, 0.017, 0.031, 0.047, 0.068, 0.094, 0.125, 0.170, 0.215):
        for t in np.radians([-150, -112, -86, -66, -52, -38, -25, -12, 0, 12, 25, 38, 52, 66, 86, 112, 150]):
            if abs(t) > 1.8 and v not in (0.001, 0.047, 0.125, 0.215):
                continue
            if np.min(np.hypot((fixed[:, 0] - t) * 0.13, fixed[:, 1] - v)) > 0.0140:
                pts.append((t, v))
    pts = np.array(pts, float)
    tri = Delaunay(pts * [0.13, 1]).simplices
    p2 = pts[tri] * [0.13, 1]
    flat = lambda m: (m[:, 1, 0] - m[:, 0, 0]) * (m[:, 2, 1] - m[:, 0, 1]) - (m[:, 1, 1] - m[:, 0, 1]) * (m[:, 2, 0] - m[:, 0, 0])
    tri = tri[np.abs(flat(p2)) > 1e-6]
    turn = flat(pts[tri]) < 0
    tri[turn] = tri[turn][:, ::-1]
    n = len(pts)
    points = np.vstack([face_at(pts[:, 0], pts[:, 1]), [[0.02, -0.005, 0]]])
    low = np.flatnonzero(pts[:, 1] < 0.002)
    low = low[np.argsort(pts[low, 0])]
    under = [(n, low[i + 1], low[i]) for i in range(len(low) - 1)]
    g.add("face", from_head(points), np.vstack([tri, under]), rigid("head"), np.vstack([pts, [[0, -0.03]]]), out=inside, role=-1)
    g.grid("neck", tube(neck, 8), rigid("head"), role=-1)
    g.both(lambda side: ear(g, side))


EAR = np.array([-0.026, 0.084, 0.124])


def ear(g, side):
    """A shell with a rolled rim, turned a little to the front."""
    out = unit(np.array([0.42, 0.0, 0.91]))
    ahead, up = np.array([out[2], 0, -out[0]]), np.array([0.0, 1.0, 0.0])
    a = np.arange(10) * 2 * np.pi / 10
    egg = lambda k, dx=0.0: (np.cos(a) * (0.0415 + 0.006 * np.sin(a)) * k + dx)[:, None] * ahead + (np.sin(a) * 0.056 * k)[:, None] * up + np.sin(a)[:, None] * -0.010 * ahead
    back = -0.5 * step(-0.3, 1.0, np.cos(a))
    rows = [EAR + egg(0.72) - out * 0.018, EAR + egg(1.0) + out * (0.022 + 0.018 * back)[:, None], EAR + egg(0.86) + out * (0.030 + 0.020 * back)[:, None], EAR + egg(0.62, 0.003) + out * (0.019 + 0.006 * back)[:, None]]
    u, v = np.meshgrid(a, np.linspace(0, 0.9, 4))
    local = np.column_stack([u.ravel(), v.ravel()])
    g.grid("ear", from_head(np.array(rows) * [1, 1, side]), rigid("head"), caps=(False, True), local=local, role=-1, out=from_head(np.repeat(((EAR - out * 0.05) * [1, 1, side])[None], 41, 0)))


# Mass of the hair under the locks: centre and radii (front, back, up, down, side).
HAIR_U, HAIR_V = -0.018, 0.190
FRONT, BACK, UP, DOWN, WIDE = 0.166, 0.162, 0.142, 0.215, 0.148


def rim_v(turn):
    """The lower edge: a fringe over the brows, round the ear, down to the nape."""
    a = np.degrees(np.abs((turn + np.pi) % (2 * np.pi) - np.pi))
    return np.interp(a, [0, 25, 45, 60, 74, 98, 112, 135, 180], [0.190, 0.184, 0.170, 0.140, 0.136, 0.146, 0.060, 0.010, 0.004])


def shell_at(turn, k, off=0.0):
    """k runs 0 at the lower edge to 1 on the crown."""
    low = np.arcsin(np.clip((rim_v(turn) - HAIR_V) / DOWN, -0.98, 0.98))
    a = low + (np.pi / 2 - low) * np.asarray(k, float)
    c, s = np.cos(turn), np.sin(turn)
    r = np.cos(np.clip(a, -0.8, 1.6)) ** 0.86
    return np.stack([HAIR_U + spow(c, 0.95) * (np.where(c > 0, FRONT, BACK) * r + off), HAIR_V + np.sin(a) * (np.where(np.sin(a) > 0, UP, DOWN) + off), spow(s, 0.95) * (WIDE * r + off)], -1)


def on_hair(turn, v, off=0.0):
    """A place over the mass by bearing (degrees) and height, and the way out of it."""
    a = np.radians(np.asarray(turn, float))
    v = np.asarray(v, float)
    low = np.arcsin(np.clip((v - HAIR_V) / np.where(v > HAIR_V, UP, DOWN), -0.98, 0.98))
    r = np.cos(low) ** 0.86
    c, s = np.cos(a), np.sin(a)
    out = unit(np.stack([c * r, np.sin(low) * 0.8, s * r], -1))
    return np.stack([HAIR_U + c * np.where(c > 0, FRONT, BACK) * r, v + 0 * r, s * WIDE * r], -1) + out * np.asarray(off)[..., None], out


def seen(x, y, off):
    """Where a spot of the target picture lies on the hair (head frame): the mass grown by `off`, or beside it."""
    d = _camera
    e, way = d["eye"], unit(d["fit"] @ np.array([x, y, 1.0]))
    mid = np.array([HAIR_U, HAIR_V, 0.0])
    size = np.array([FRONT, UP, WIDE]) + off
    p, q = (e - mid) / size, way / size
    b_, a_, c_ = p @ q, q @ q, p @ p - 1
    root = b_ * b_ - a_ * c_
    return e + way * ((-b_ - np.sqrt(root)) / a_ if root > 0 else -b_ / a_)


def camera():
    """The picture's eye and its pixel rays in the head frame, from the bench pose (paint/pose.npz)."""
    d = np.load(HERE / "paint/pose.npz")
    bone = dict(zip(d["names"], d["bones"]))["head"]
    m = np.linalg.inv(d["proj"] @ d["view"] @ bone)
    eye = to_head((np.linalg.inv(bone) @ np.append(d["eye"], 1))[:3])
    rows = []
    for x, y in ((0, 0), (900, 0), (0, 900)):
        px, py = x / PICTURE[0] + PICTURE[1], y / PICTURE[0] + PICTURE[2]
        q = m @ np.array([px / 784 * 2 - 1, 1 - py / 1049 * 2, 0.5, 1])
        q = to_head(q[:3] / q[3]) - eye
        rows.append(q / np.linalg.norm(q))
    # Rays are linear in the pixel once they share a plane across the view.
    ahead = unit(rows[0])
    rows = [q / (q @ ahead) for q in rows]
    return {"eye": eye, "fit": np.column_stack([(rows[1] - rows[0]) / 900, (rows[2] - rows[0]) / 900, rows[0]])}


# The target picture against the bench frame of 784 x 1049: scale and corner.
PICTURE, BODY = (2.21, 183.5, 129.5), (2.21, 179, 128)
_camera = camera()


def lock(g, path, width, shade, n=5, steps=8, flat=0.78, whole=False):
    """A combed lock through head-frame points, full and round, running out into a soft point. A lock that lies on
    the others is open underneath. Locks of one build share their paint; `shade` 1 is the under layer."""
    p = np.asarray(path, float)
    # Evenly along a round curve, a little closer where it flicks up.
    far = np.concatenate([[0], np.cumsum(np.linalg.norm(np.diff(p, axis=0), axis=1) ** 0.5)])
    t = 1 - (1 - np.linspace(0, 1, steps)) ** 1.3
    p = CubicSpline(far / far[-1], p)(t)
    size = width * PchipInterpolator([0, 0.16, 0.42, 0.66, 0.88, 1], [0.62, 0.96, 1.06, 0.86, 0.36, 0.05])(t)
    out = unit(p - [HAIR_U, HAIR_V - 0.03, 0])
    axis = from_head(p)
    ups = from_head(out) - from_head(np.zeros(3))
    a = np.arange(n) * 2 * np.pi / n if whole else np.radians(np.linspace(-118, 118, n))
    rows = []
    for i in range(steps - 1):
        d = unit(axis[i + 1] - axis[max(i - 1, 0)])
        up = unit(ups[i] - d * (d @ ups[i]))
        rows.append(axis[i] + np.cos(a)[:, None] * up * size[i] * flat + np.sin(a)[:, None] * np.cross(d, up) * size[i])
    points = np.vstack([*rows, axis[-1:]])
    m, tip = steps - 1, (steps - 1) * n
    faces = []
    for i in range(n if whole else n - 1):
        k = (i + 1) % n
        for j in range(m - 1):
            faces += [(j * n + i, j * n + k, j * n + n + k), (j * n + i, j * n + n + k, j * n + n + i)]
        faces.append(((m - 1) * n + i, (m - 1) * n + k, tip))
    around = (a / (2 * np.pi)) % 1
    local = np.column_stack([np.append(np.tile(around, m), 0.0) + 2 * shade, np.append(np.repeat(t[:-1], n), 1.0)])
    core = np.vstack([np.repeat(axis[:-1], n, 0) - 0.3 * width * np.repeat(ups[:-1], n, 0), axis[-2:-1] - 0.3 * width * ups[-1:]])
    g.add("lock", points, faces, rigid("head"), local, core, like=("lock", n, steps, shade, whole))


# Locks as the picture shows them: pixels along the lock, and how far they stand off the mass; half width; sides; steps.
LOCKS = [
    # spikes along the top, from his right to his left
    ([(430, 222, 0.000), (398, 200, 0.030), (381, 172, 0.044), (397, 134, 0.056)], 0.036, 4, 6),
    ([(474, 206, 0.000), (470, 178, 0.026), (484, 150, 0.042), (492, 114, 0.054)], 0.037, 4, 6),
    ([(516, 192, 0.000), (530, 164, 0.026), (562, 146, 0.042), (600, 136, 0.050)], 0.035, 4, 6),
    ([(616, 216, 0.004), (640, 192, 0.030), (652, 166, 0.040), (634, 134, 0.050)], 0.035, 4, 6),
    # rolls behind them
    ([(520, 200, 0.000), (468, 186, 0.034), (424, 184, 0.046), (402, 198, 0.050), (412, 216, 0.044)], 0.027, 4, 6),
    ([(490, 214, 0.000), (446, 224, 0.036), (410, 222, 0.048), (393, 238, 0.052), (408, 256, 0.044)], 0.029, 4, 6),
    # the whorl with its horn over the brow
    ([(620, 214, 0.012), (592, 186, 0.040), (552, 176, 0.050), (522, 190, 0.048)], 0.034, 4, 6),
    ([(616, 208, 0.016), (574, 226, 0.050), (532, 216, 0.060), (512, 186, 0.062), (527, 155, 0.068)], 0.037, 5, 7),
    # the big sweep to his left, ending in a horn
    ([(536, 238, 0.018), (594, 214, 0.050), (656, 218, 0.060), (706, 186, 0.078)], 0.040, 5, 7),
    ([(536, 246, 0.016), (590, 252, 0.052), (644, 250, 0.058), (690, 226, 0.060)], 0.038, 5, 6),
    ([(534, 262, 0.016), (574, 296, 0.046), (624, 304, 0.052), (662, 268, 0.050)], 0.038, 4, 6),
    ([(536, 284, 0.014), (572, 316, 0.036), (616, 330, 0.040), (650, 312, 0.036)], 0.026, 4, 6),
    # the fringe hanging over the forehead
    ([(506, 192, 0.006), (478, 224, 0.046), (476, 276, 0.050), (500, 332, 0.034)], 0.040, 5, 7),
    ([(514, 200, 0.006), (516, 244, 0.044), (522, 286, 0.044), (508, 322, 0.032)], 0.030, 4, 6),
    ([(470, 240, 0.004), (426, 260, 0.038), (420, 294, 0.042), (456, 322, 0.034)], 0.030, 4, 6),
    ([(454, 214, 0.004), (396, 244, 0.038), (370, 286, 0.044), (378, 336, 0.034)], 0.034, 5, 6),
    # in front of the ear
    ([(446, 282, 0.008), (408, 320, 0.028), (404, 366, 0.020), (430, 414, 0.004)], 0.028, 4, 6),
    ([(462, 300, 0.008), (444, 330, 0.022), (434, 366, 0.012)], 0.020, 4, 5),
    # behind it, tips flicked back
    ([(420, 204, 0.000), (376, 200, 0.032), (340, 212, 0.044), (322, 232, 0.044)], 0.030, 4, 6),
    ([(404, 222, 0.000), (358, 226, 0.030), (322, 238, 0.044), (312, 206, 0.058)], 0.034, 4, 6),
    ([(376, 256, 0.000), (332, 268, 0.030), (296, 278, 0.046), (280, 246, 0.060)], 0.035, 4, 6),
    ([(366, 296, 0.000), (328, 310, 0.028), (298, 316, 0.042), (291, 286, 0.050)], 0.031, 4, 6),
    ([(356, 330, 0.000), (330, 342, 0.022), (308, 354, 0.032), (298, 336, 0.040)], 0.026, 4, 6),
    # the strip behind the ear, down to the collar
    ([(362, 338, 0.000), (336, 376, 0.022), (346, 428, 0.022), (398, 482, 0.016)], 0.034, 4, 6),
    # over his left temple
    ([(640, 226, 0.010), (690, 272, 0.044), (708, 322, 0.046), (692, 366, 0.044), (654, 384, 0.036)], 0.038, 5, 7),
    ([(644, 268, 0.008), (672, 310, 0.034), (664, 352, 0.028), (638, 378, 0.018)], 0.028, 4, 6),
    ([(646, 306, 0.006), (646, 350, 0.020), (624, 398, 0.004)], 0.022, 4, 5),
]


def rows_behind():
    """The rest by bearing, height and stand-off: overlapping rows from the crown round the back to the nape,
    each lock swept a little to one side with its tip flicked up. Path, half width, layer."""
    out = []
    dice = np.random.default_rng(7)
    for first, last, count, heights, offs, sweep, width, shade in (
        # nape, under and middle rows, then the crown
        (-114, -216, 6, (0.110, 0.064, 0.026, 0.004), (-0.012, 0.014, 0.020, 0.046), 10, 0.032, 1),
        (-98, -222, 5, (0.180, 0.124, 0.076, 0.056), (-0.012, 0.024, 0.032, 0.074), 14, 0.043, 0),
        (-78, -236, 6, (0.262, 0.202, 0.146, 0.130), (-0.012, 0.028, 0.040, 0.080), 15, 0.041, 0),
        (-66, -250, 5, (0.322, 0.278, 0.224, 0.214), (-0.014, 0.028, 0.048, 0.092), 17, 0.054, 0),
    ):
        for turn in np.linspace(first, last, count):
            turn, lift = turn + dice.uniform(-4, 4), dice.uniform(-0.008, 0.008)
            curl = sweep * dice.uniform(0.3, 2.0)
            path = [(turn - curl * k, v + lift, o) for k, v, o in zip((0, 0.35, 1.0, 1.75), heights, offs)]
            out.append((path, width * dice.uniform(0.92, 1.22), shade))
    # in front of his left ear
    out += [([(-60, 0.225, -0.012), (-68, 0.180, 0.022), (-68, 0.134, 0.020), (-60, 0.094, 0.004)], 0.036, 0), ([(-74, 0.200, -0.012), (-82, 0.160, 0.018), (-84, 0.128, 0.018), (-92, 0.112, 0.034)], 0.034, 0)]
    # over his left temple, under the fringe
    out += [([(-22, 0.286, -0.010), (-34, 0.250, 0.026), (-46, 0.204, 0.036), (-46, 0.152, 0.032)], 0.040, 0), ([(-46, 0.272, -0.010), (-56, 0.232, 0.024), (-62, 0.186, 0.034), (-62, 0.136, 0.030)], 0.038, 0)]
    # over his right ear, where the picture looks past them
    out += [([(58, 0.262, -0.012), (66, 0.214, 0.024), (72, 0.168, 0.024), (80, 0.128, 0.010)], 0.038, 0), ([(80, 0.258, -0.012), (88, 0.212, 0.022), (94, 0.168, 0.024), (104, 0.140, 0.026)], 0.038, 0)]
    # the whorl round the crown
    for a, size in ((8, 0.046), (-66, 0.048), (-138, 0.048), (148, 0.048), (80, 0.044)):
        out.append(([(a, 0.330, -0.016), (a - 34, 0.324, 0.016), (a - 60, 0.300, 0.034), (a - 84, 0.306, 0.074)], size, 0))
    return out


BEHIND = rows_behind()


def hair(g):
    inside = from_head([HAIR_U, HAIR_V, 0])
    if g.lod:
        # One closed mass whose own corners stand out as the tips: nothing floats beside it.
        n = 12 if g.lod == 1 else 8
        t = np.arange(n) * 2 * np.pi / n + 0.2
        zig = (-1.0) ** np.arange(n)
        levels = ((0, 0.010, 0.0), (0.30, 0.040, 0.016), (0.58, 0.040, -0.022), (0.84, 0.034, 0.022)) if g.lod == 1 else ((0, 0.010, 0.0), (0.40, 0.042, 0.016), (0.80, 0.040, -0.016))
        rows = [shell_at(t, np.full(n, k), off + amp * zig) for k, off, amp in levels]
        rows[0][:, 1] -= 0.007 * zig * (np.cos(t) < 0.75)
        rows[-1][:, 1] += (0.014, 0.010)[g.lod - 1] * np.sign(levels[-1][2]) * zig
        g.grid("hair", from_head(rows), rigid("head"), caps=(True, True), out=inside)
        return
    n = 10
    t = np.arange(n) * 2 * np.pi / n
    ks = (0, 0.40, 0.75, 0.97)
    rows = [shell_at(t, np.zeros(n), -0.036) + [0, 0.010, 0]] + [shell_at(t, np.full(n, k)) for k in ks]
    local = np.column_stack([np.tile(t, len(rows)), np.repeat([-0.1, *ks], n)])
    g.grid("hair", from_head(rows), rigid("head"), caps=(False, True), out=inside, local=np.vstack([local]))
    for i, (path, width, sides, steps) in enumerate(LOCKS):
        # The spikes along the top stand free and show their backs.
        whole = i < 4
        lift = (0, 0, 0.014, 0.036) if whole else (0,) * (len(path) - 1) + (0.010,)
        lock(g, [seen(x, y, o + k) for (x, y, o), k in zip(path, lift)], width, 0, 5, steps + (i in (7, 8, 12, 24)), whole=whole)
    for path, width, shade in BEHIND:
        lock(g, [on_hair(*p)[0] for p in path], width, shade, 4, 6)


# ---------------------------------------------------------------- trunk
TRUNK = [
    # y, half width, front, back
    (0.632, 0.172, 0.146, -0.138), (0.642, 0.177, 0.151, -0.143), (0.668, 0.175, 0.150, -0.142), (0.680, 0.167, 0.143, -0.135), (0.708, 0.174, 0.149, -0.142), (0.760, 0.156, 0.126, -0.128),
    (0.820, 0.146, 0.112, -0.120), (0.890, 0.160, 0.118, -0.128), (0.950, 0.180, 0.123, -0.136), (1.000, 0.188, 0.114, -0.134), (1.045, 0.176, 0.096, -0.120), (1.078, 0.138, 0.079, -0.101), (1.098, 0.092, 0.068, -0.082),
]


def trunk_at(turn, y, off=0.0, power=0.90):
    w, f, b = curve(TRUNK, y)
    s, c = np.sin(turn), np.cos(turn)
    mid, half = (f + b) / 2, (f - b) / 2
    y = np.asarray(y, float) - 0.030 * step(1.0, 1.09, y) * step(-0.25, 1.0, c)
    # The hem hangs a little lower in front.
    y = y - 0.008 * step(0.72, 0.65, y) * c
    return np.stack([mid + spow(c, power) * (half + off), y * np.ones_like(turn), spow(s, power) * (w + off)], -1)


def on_shirt(z, y, off=0.0):
    """A place on the front of the shirt by its distance from the middle."""
    y, z = np.broadcast_arrays(np.asarray(y, float), np.asarray(z, float))
    w = curve(TRUNK, y)[0] + off
    return trunk_at(np.arcsin(np.clip(spow(z / w, 1 / 0.90), -1, 1)), y, off)


def trunk_weights(points):
    return [between("hip", "torso", step(0.640, 0.800, p[1])) for p in points]


def shirt_fold(t, y):
    """Cloth sagging over the hem, in metres."""
    low = step(0.86, 0.73, y) * step(0.676, 0.700, y)
    return 0.008 * np.sin(t * 3 + y * 46) * low + 0.005 * np.sin(t * 5 - y * 60) * low


# The collar from the middle of the back round to the throat: inside, fold and outer edge.
COLLAR = [
    [(-0.062, 1.080, 0.0), (-0.042, 1.080, 0.050), (0.014, 1.066, 0.062), (0.058, 1.050, 0.040), (0.086, 1.020, 0.008)],
    [(-0.090, 1.128, 0.0), (-0.058, 1.128, 0.070), (0.014, 1.112, 0.086), (0.068, 1.080, 0.056), (0.100, 1.036, 0.013)],
    [(-0.112, 1.114, 0.0), (-0.078, 1.114, 0.092), (0.016, 1.094, 0.112), (0.083, 1.056, 0.086), (0.113, 1.016, 0.044)],
    [(-0.134, 1.066, 0.0), (-0.098, 1.066, 0.110), (0.016, 1.050, 0.140), (0.090, 1.024, 0.112), (0.115, 0.984, 0.078)],
]


def shirt(g):
    n = [18, 8, 6][g.lod]
    t = np.arange(n) * 2 * np.pi / n
    ys = [[0.640, 0.668, 0.680, 0.710, 0.750, 0.810, 0.920, 1.000, 1.045, 1.078, 1.098], [0.640, 0.80, 0.97, 1.085], [0.64, 0.95, 1.08]][g.lod]
    rows = []
    for y in ys:
        r = trunk_at(t, np.full(n, float(y)))
        if g.lod == 0:
            soft = shirt_fold(t, y)
            r[:, 0] += soft * np.cos(t)
            r[:, 2] += soft * np.sin(t)
            # Hollow under the sleeves, so a swinging one never brings the torn shoulder to light.
            r[:, 2] *= 1 - 0.13 * np.exp(-(((r[:, 0] - RAW[0][0][0]) / 0.085) ** 4) - ((r[:, 1] - 0.985) / 0.070) ** 4) * (np.abs(r[:, 2]) > 0.10)
        rows.append(r)
    # The hem turns back inside and closes on the trousers.
    rows.insert(0, trunk_at(t, np.full(n, 0.650), -0.030))
    u, v = np.meshgrid(t, [0.620, *ys])
    g.grid("shirt", rows, trunk_weights, caps=(False, g.lod > 0), out=np.concatenate([np.tile([[0.0, 0.90, 0.0]], (n, 1)), np.tile([[0.02, 0.86, 0.0]], (len(ys) * n + (g.lod > 0), 1))]), local=np.vstack([np.column_stack([u.ravel(), v.ravel()]), np.tile([[0.0, 1.1]], (int(g.lod > 0), 1))]))
    if g.lod:
        if g.lod == 1:
            s = np.array([-1.0, -0.6, 0, 0.6, 1.0])
            rows = [collar_row(1, s) + [0.014, 0.006, 0], collar_row(3, s) * [1.12, 1, 1.05] + [0.012, 0.004, 0]]
            g.grid("collar", rows, rigid("torso"), closed=False, out=np.tile([[0.0, 1.0, 0]], (10, 1)))
        return
    m = 10
    a = np.arange(m) * 2 * np.pi / m
    band = [(0.077, 0.070, 1.076), (0.067, 0.062, 1.092), (0.055, 0.053, 1.070)]
    g.grid("tee", [np.column_stack([np.cos(a) * d + 0.004, y - 0.022 * np.cos(a), np.sin(a) * w]) for w, d, y in band], rigid("torso"), out=np.tile([[0, 1.0, 0]], (3 * m, 1)))
    # What is left when the head comes off.
    a = np.arange(8) * 2 * np.pi / 8
    g.grid("plug", [np.column_stack([np.cos(a) * d, y - 0.012 * np.cos(a), np.sin(a) * w]) for w, d, y in ((0.074, 0.070, 1.046), (0.047, 0.045, 1.064), (0.030, 0.029, 1.077))], rigid("torso"), caps=(False, True), out=[0, 0.9, 0])
    s = np.linspace(-1, 1, 13)
    rows = [collar_row(k, s) for k in range(4)]
    under = rows[3] * [0.985, 1, 0.985] - [0, 0.005, 0]
    u, v = np.meshgrid(s, np.linspace(0, 1, 5))
    core = [collar_row(1, s) * [0.8, 0, 0.8] + [0, y, 0] for y in (1.20, 1.04, 1.0, 1.0, 1.2)]
    g.grid("collar", [*rows, under], rigid("torso"), closed=False, out=np.concatenate([rows[0] * [2, 1, 2], *core[1:4], under + [0, 0.05, 0]]), local=np.column_stack([u.ravel(), v.ravel()]))
    # Placket and buttons stand on the cloth.
    raised(g, "placket", 0.000, 0.0195, [0.892, 0.935, 0.980, 1.030], 0.0055)
    for y in BUTTONS:
        a = np.arange(6) * 2 * np.pi / 6
        ring = lambda r, off: on_shirt(0.001 + np.cos(a) * r, y + np.sin(a) * r, off)
        g.grid("button", [ring(0.0105, 0.004), ring(0.0095, 0.0105)], rigid("torso"), caps=(False, True), out=on_shirt(0.0, y, -0.01))


BUTTONS = (0.984, 0.936)


def raised(g, part, z, half, ys, off, point=0.0):
    ys = np.array([ys[0] - 0.001, *ys, ys[-1] + 0.001])
    q = np.array([-1.0, -0.93, 0, 0.93, 1.0])
    rows = []
    for j, y in enumerate(ys):
        edge = j in (0, len(ys) - 1)
        drop = point * (1 - np.abs(q)) if j < 2 else 0
        rows.append([on_shirt(z + k * half, y - d, off if not edge and abs(k) < 0.99 else -0.001) for k, d in zip(q, np.broadcast_to(drop, 5))])
    u, v = np.meshgrid(q * half, ys)
    g.grid(part, rows, trunk_weights, closed=False, out=np.array([0.0, 0.9, z]), local=np.column_stack([u.ravel(), v.ravel()]))


def collar_row(k, s):
    p = PchipInterpolator([0, 0.35, 0.62, 0.84, 1.0], np.array(COLLAR[k]), axis=0)(np.abs(s))
    return p * np.column_stack([np.ones(len(s)), np.ones(len(s)), np.where(s < 0, -1.0, 1.0)])


# ---------------------------------------------------------------- limbs
SLEEVE = [
    # x, y, z, half across, half deep: the puffed cap, the tuck, the rolled cuff, its lining
    (-0.014, 1.012, 0.098, 0.052, 0.074), (-0.020, 1.009, 0.140, 0.064, 0.090), (-0.027, 0.995, 0.182, 0.0710, 0.097), (-0.032, 0.962, 0.204, 0.0745, 0.0960), (-0.035, 0.928, 0.215, 0.0775, 0.0935),
    (-0.035, 0.904, 0.226, 0.0775, 0.0900), (-0.035, 0.896, 0.230, 0.0715, 0.0825), (-0.035, 0.890, 0.232, 0.0765, 0.0880), (-0.034, 0.864, 0.242, 0.0765, 0.0865), (-0.034, 0.860, 0.243, 0.0700, 0.0790), (-0.034, 0.888, 0.234, 0.0520, 0.0560),
]


# Raw ends that a raised or bent arm may bring to light: where, and how wide. The living figure wears them in the colour
# of what they lie under; only the turned one shows them as flesh (paint.py).
RAW = ((np.array([0.006, 0.984, 0.176]), 0.034), (np.array([-0.025, 0.838, 0.265]), 0.0500))


def sleeve(g):
    n = [11, 5, 5][g.lod]

    def one(side):
        k = side_of(side)
        path = SLEEVE if g.lod == 0 else [SLEEVE[i] for i in ((0, 3, 8) if g.lod == 1 else (0, 8))]
        rings = tube(path, n)
        if g.lod == 0:
            a = np.arange(n) * 2 * np.pi / n
            for i, much in ((2, 0.003), (3, 0.005), (4, 0.005), (5, 0.003)):
                rings[i] += (much * np.sin(a * 3 + i * 1.8))[:, None] * unit(rings[i] - np.array(path[i][:3]))
        # The armhole belongs to the shirt: an arm that reaches out stretches the sleeve and never uncovers the shoulder.
        share = [0, 0, 0, 0.30, 0.80, 1, 1, 1, 1, 1, 1] if g.lod == 0 else [0, 0.45, 1] if g.lod == 1 else [0.10, 1]
        # The rolled cuff hangs over the elbow and gives a little when it bends.
        give = [0, 0, 0, 0, 0, 0.06, 0.10, 0.13, 0.22, 0.22, 0.22] if g.lod == 0 else [0] * 3

        def hold(points):
            row = [min(i // n, len(share) - 1) for i in range(len(points))]
            return [between("arm" + k, "foreArm" + k, give[j]) if share[j] == 1 else between("torso", "arm" + k, share[j]) for j in row]

        mirror = np.array([1, 1, side])
        core = np.repeat(np.array([q[:3] for q in path]), n, 0)
        if g.lod == 0:
            # The lining looks inwards, at the arm.
            core[-n:] = np.array([-0.034, 0.95, 0.21])
        else:
            core = np.vstack([core, core[-1:] - [0, -0.05, 0]])
        u, v = np.meshgrid(np.arange(n) / n, np.linspace(0, 1, len(path)))
        local = np.column_stack([u.ravel(), v.ravel()])
        g.grid("sleeve", rings * mirror, hold, caps=(False, g.lod > 0), local=local, out=core * mirror)
        # The raw shoulder hangs well inside the sleeve and stays when a cut arm folds into the armhole.
        if g.lod == 0:
            wound(g, RAW[0][0] * mirror, np.array([0.0, -0.45, 1.0]) * mirror, RAW[0][1], between("torso", "arm" + k, 0.12), 1.25, 0.60, "shoulder")

    g.both(one)


HAND_D, HAND_T = unit(np.array([0.17, -0.98, 0.07])), np.array([0.55, 0.0, -0.84])
HAND_T = unit(HAND_T - HAND_D * (HAND_D @ HAND_T))
HAND_B = np.cross(HAND_T, HAND_D) * -1
WRIST = np.array([0.016, 0.638, 0.298])


def hand_at(t, a=0.0, o=0.0):
    return WRIST + HAND_D * t + HAND_T * a + HAND_B * o


def arms(g):
    def one(side):
        k = side_of(side)

        def weights(points):
            out = []
            for p in points:
                if p[1] > 0.74:
                    out.append(between("arm" + k, "foreArm" + k, step(0.862, 0.778, p[1])))
                else:
                    out.append(between("foreArm" + k, "hand" + k, step(0.692, 0.640, p[1])))
            return out

        mirror = np.array([1, 1, side])
        if g.lod:
            if g.lod == 1:
                fat = 1.18 if side > 0 else 1.0
                path = [(-0.044, 0.930, 0.224, 0.050, 0.050), (-0.028, 0.845, 0.262, 0.056 * fat, 0.056 * fat), (-0.004, 0.780, 0.286, 0.054 * fat, 0.054 * fat), (*WRIST, 0.036, 0.036), (*hand_at(0.075), 0.052, 0.024), (*hand_at(0.185, -0.004, -0.018), 0.026, 0.014)]
            else:
                path = [(-0.044, 0.930, 0.224, 0.050, 0.050), (*hand_at(-0.02), 0.042, 0.040), (*hand_at(0.180), 0.034, 0.018)]
            g.grid("arm", tube(path, 5 if g.lod == 1 else 4, up=HAND_B) * mirror, weights, caps=(False, True), role=-1)
            if g.lod == 2:
                return
            r = 0.020
            g.grid("arm", tube([(*hand_at(0.030, 0.026), r, r), (*hand_at(0.100, 0.076, -0.010), r * 0.7, r * 0.6)], 3, up=HAND_B) * mirror, rigid("hand" + k), caps=(False, True), role=-1)
            return
        path = [(-0.038, 0.912, 0.230, 0.036, 0.040), (-0.036, 0.880, 0.245, 0.0520, 0.056), (-0.025, 0.838, 0.265, 0.0575, 0.0615), (-0.010, 0.795, 0.281, 0.0590, 0.0615), (0.004, 0.745, 0.293, 0.0555, 0.058), (0.010, 0.695, 0.296, 0.0470, 0.048), (*WRIST, 0.0390, 0.040),
                (*hand_at(0.044, 0.001), 0.0500, 0.0300), (*hand_at(0.080, 0.000), 0.0460, 0.0105)]
        ups = np.array([[0.3, 0.0, 0.95]] * 4 + [[0.45, 0, 0.9], [0.6, 0, 0.8]] + [HAND_B] * 3)
        g.grid("arm", tube(path, 9, up=ups) * mirror, weights, caps=(True, True), role=-1)
        for i, (a, long, fan) in enumerate(((0.0370, 1.00, 0.12), (0.0130, 1.12, 0.03), (-0.0120, 1.08, -0.07), (-0.0350, 0.90, -0.18))):
            way = unit(HAND_D + HAND_T * fan)
            at, ang, p = hand_at(0.046, a * 0.96, 0.001), 0.00, []
            r = 0.0160 - 0.0016 * (i == 3)
            for length, turn, w in ((0.0, 0.06, 0.78), (0.040, 0.24, 1.05), (0.036, 0.38, 1.01), (0.027, 0.34, 0.95), (0.010, 0.14, 0.72)):
                ang += turn * (0.96 + 0.05 * i)
                at = at + (way * np.cos(ang) - HAND_B * np.sin(ang)) * length * long
                p.append((*at, r * w, r * w))
            g.grid("finger", tube(p, 5, up=HAND_B) * mirror, rigid("hand" + k), caps=(False, True), role=-1, like="finger", bulge=0.0065)
        p = [(*hand_at(0.006, 0.014, -0.004), 0.0230, 0.0250), (*hand_at(0.038, 0.042, -0.009), 0.0215, 0.0215), (*hand_at(0.066, 0.064, -0.015), 0.0185, 0.0185), (*hand_at(0.092, 0.074, -0.023), 0.0180, 0.0168), (*hand_at(0.107, 0.076, -0.029), 0.0125, 0.0115)]
        g.grid("finger", tube(p, 5, up=HAND_B) * mirror, rigid("hand" + k), caps=(False, True), role=-1, bulge=0.0065)

        # What is left when the hand or the forearm comes off.
        bend = unit(np.array([0.10, -0.90, 0.34]))
        wound(g, RAW[1][0] * mirror, bend * mirror, RAW[1][1], weights([RAW[1][0]])[0], 1.0, 0.30, "elbow")
        wound(g, (WRIST + [-0.004, 0.038, -0.001]) * mirror, HAND_D * mirror, 0.0435 if side < 0 else 0.0470, rigid("foreArm" + k), 1.0, 0.34, "wrist")

    if g.lod:
        # The dressing is only paint here, so each arm has its own.
        one(1)
        one(-1)
        return
    g.both(one)
    dressing(g)


def wound(g, at, way, r, hold, long=1.0, deep=0.20, key="wound"):
    """What is left when a limb comes off. It hangs inside the limb by the weights of the cloth around it, so no
    bend brings it out; a cut limb folds away behind it. `deep` is how far it bulges, in radii."""
    part = "raw" if key in ("shoulder", "elbow") else "wound"
    n = [6, 4, 3][g.lod]
    way = unit(np.asarray(way, float))
    a = np.arange(n) * 2 * np.pi / n
    across = unit(np.cross(way, [0.0, 0.1, 1.0]))
    rim = np.column_stack([np.cos(a), np.sin(a)])
    ring = lambda k: at + rim[:, :1] * across * r * long * k + rim[:, 1:] * np.cross(way, across) * r * k
    if g.lod:
        g.add(part, ring(0.62), [(0, i, i + 1) for i in range(1, n - 1)], hold, rim, out=at - way, like=key)
        return
    rows = np.vstack([ring(1.0), ring(0.62) + way * r * deep * 0.72, at + way * r * deep])
    bands = [t for i in range(n) for t in ((i, (i + 1) % n, (i + 1) % n + n), (i, (i + 1) % n + n, i + n))]
    g.add(part, rows, bands + [(i + n, (i + 1) % n + n, 2 * n) for i in range(n)], hold, np.vstack([rim, rim * 0.60, [[0, 0]]]), out=at - way, like=key if part == "raw" else "wound")


# The dressing on his right forearm: over the elbow and down to the wrist, along the arm. Height, x, z, half sizes.
DRESSING = [
    (0.838, -0.026, 0.263, 0.0640, 0.0675), (0.812, -0.018, 0.273, 0.0690, 0.0730), (0.785, -0.007, 0.283, 0.0670, 0.0695), (0.752, 0.002, 0.291, 0.0635, 0.0660),
    (0.720, 0.007, 0.294, 0.0590, 0.0605), (0.688, 0.011, 0.297, 0.0545, 0.0555), (0.660, 0.013, 0.298, 0.0510, 0.0520),
]
TURNS = (0.838, 0.803, 0.776, 0.739, 0.712, 0.678, 0.660)


def dressing(g):
    n = [8, 5][g.lod]
    at = lambda y: [float(np.interp(y, [r[0] for r in DRESSING[::-1]], [r[i] for r in DRESSING[::-1]])) for i in (1, 2, 3, 4)]
    if g.lod:
        ys, off = (0.830, 0.752, 0.664), (0, 0, 0)
    else:
        ys, off = [TURNS[0]], [-0.014]
        for a, b in zip(TURNS, TURNS[1:]):
            ys += [a - 0.002, b + 0.003]
            off += [0.0042, 0.0004]
        ys, off = [*ys, TURNS[-1]], [*off, -0.010]
    path = []
    for y, o in zip(ys, off):
        x, z, w, d = at(y)
        path.append((x, y, z, w + o, d + o))
    ups = np.array([unit(np.array([0.3, 0, 0.95]) + (HAND_B - [0.3, 0, 0.95]) * step(0.80, 0.66, y)) for y in ys])
    rings = tube(path, n, up=ups)
    if g.lod == 0:
        a = np.arange(n) * 2 * np.pi / n
        for i in range(1, len(ys) - 1):
            # Wound aslant, each turn its own way.
            rings[i, :, 1] += 0.0075 * np.sin(a + 0.5 + 0.7 * ((i - 1) // 2)) * (1 - 0.6 * (i in (1, len(ys) - 2)))
    hold = lambda points: [between("armR", "foreArmR", step(0.862, 0.778, p[1])) if p[1] > 0.74 else between("foreArmR", "handR", 0.6 * step(0.660, 0.605, p[1])) for p in points]
    u, v = np.meshgrid(np.arange(n) / n, np.arange(len(path)) if g.lod == 0 else np.linspace(0, 1, len(path)))
    g.grid("wrap", rings, hold, local=np.column_stack([u.ravel(), v.ravel()]), out=np.repeat(np.array([q[:3] for q in path]) + ([[0, -0.03, 0]] + [[0, 0, 0]] * (len(path) - 2) + [[0, 0.03, 0]] if g.lod == 0 else np.zeros(3)), n, 0))


def watch(g):
    """On the left wrist, its face to the outside."""
    if g.lod:
        return
    mid, way = np.array([0.011, 0.694, -0.297]), unit(np.array([0.03, -1.0, -0.02]))
    n = 9 if g.lod == 0 else 5
    ring = lambda t, r: tube([(*(mid + way * t), r, r), (*(mid + way * (t + 0.01)), r, r)], n, up=(0.5, 0, -0.86))[0]
    rows = [ring(-0.017, 0.043), ring(-0.016, 0.0510), ring(0.016, 0.0490), ring(0.017, 0.041)] if g.lod == 0 else [ring(-0.018, 0.047), ring(0.018, 0.046)]
    hold = rigid("foreArmL")
    g.grid("strap", rows, hold, out=np.repeat([mid + way * (0 if g.lod else t) for t in (-0.010, 0, 0, 0.010)][: len(rows)], n, 0))
    out = unit(np.array([0.50, 0.03, -0.86]))
    side = unit(np.cross(way, out))
    m = 8
    a = np.arange(m) * 2 * np.pi / m
    disc = lambda r, o: mid + out * o + (np.cos(a) * r)[:, None] * way + (np.sin(a) * r)[:, None] * side
    g.grid("watch", [disc(0.027, 0.040), disc(0.028, 0.0555), disc(0.0225, 0.0585)] if g.lod == 0 else [disc(0.029, 0.044), disc(0.027, 0.056)], hold, caps=(False, True), out=mid)


LEG = [
    # y, x, z, half across, half deep
    (0.630, 0.004, 0.080, 0.074, 0.100), (0.580, 0.008, 0.085, 0.081, 0.106), (0.530, 0.010, 0.086, 0.0800, 0.099), (0.485, 0.012, 0.087, 0.0770, 0.093), (0.445, 0.008, 0.088, 0.0760, 0.089),
    (0.408, 0.002, 0.090, 0.0745, 0.087), (0.372, -0.005, 0.092, 0.0740, 0.086), (0.338, -0.012, 0.095, 0.0760, 0.087), (0.306, -0.018, 0.097, 0.0785, 0.090), (0.276, -0.022, 0.099, 0.0790, 0.091), (0.246, -0.025, 0.100, 0.0720, 0.084),
]


def leg_weights(p, k):
    if p[1] > 0.47:
        return between("hip", "leg" + k, step(0.625, 0.515, p[1]))
    if p[1] > 0.27:
        return between("leg" + k, "shin" + k, step(0.462, 0.334, p[1]))
    return between("shin" + k, "foot" + k, 0.35 * step(0.27, 0.20, p[1]))


def crease(t, y):
    """Cloth bunched over the cuff and at the knee: rolls that run round the leg aslant. How far out, how far up."""
    low = step(0.44, 0.36, y) * step(0.250, 0.275, y)
    knee = step(0.56, 0.50, y) * step(0.40, 0.45, y)
    return low * (0.0105 * np.sin(y * 88 + 1.7 * np.sin(t + 0.6)) + 0.0035 * np.sin(t * 3 + y * 40)) + 0.0055 * np.sin(y * 66 + 1.8 * np.sin(t + 2.0)) * knee, low * 0.008 * np.sin(t + 0.8 + y * 22)


def legs(g):
    n = [11, 6, 5][g.lod]
    t = np.arange(n) * 2 * np.pi / n
    ring = lambda y, x, z, w, d: np.column_stack([x + spow(np.cos(t), 0.92) * d, np.full(n, y), z + spow(np.sin(t), 0.92) * w])

    def one(side):
        k = side_of(side)
        mirror = [1, 1, side]
        hold = lambda points: [leg_weights(p, k) for p in points]
        rows = LEG if g.lod == 0 else [LEG[i] for i in (0, 4, 10)] if g.lod == 1 else [LEG[0], (0.262, -0.023, 0.099, 0.081, 0.092), (0.150, -0.020, 0.115, 0.076, 0.088)]
        rings = [ring(*r) for r in rows]
        if g.lod == 0:
            for q, row in zip(rings, rows):
                swell, rise = crease(t, row[0])
                q[:, [0, 2]] += swell[:, None] * np.column_stack([np.cos(t), np.sin(t)])
                q[:, 1] += rise
                # The inside of the thighs stays on its own side.
                q[:, 2] = np.maximum(q[:, 2], 0.004)
        axis = np.repeat([[r[1], r[0], r[2]] for r in rows], n, 0) * mirror
        u, v = np.meshgrid(t, [r[0] for r in rows])
        g.grid("leg", np.array(rings) * mirror, hold, out=axis, local=np.column_stack([u.ravel(), v.ravel()]))
        cuff = [(0.252, -0.024, 0.099, 0.0770, 0.089), (0.243, -0.024, 0.100, 0.0835, 0.095), (0.193, -0.025, 0.104, 0.0830, 0.094), (0.206, -0.022, 0.106, 0.0540, 0.062)]
        cuff = cuff if g.lod == 0 else [cuff[i] for i in ((0, 2) if g.lod == 1 else ())]
        if cuff:
            low = lambda points: [between("shin" + k, "foot" + k, 0.35 * step(0.27, 0.20, p[1])) for p in points]
            core = np.repeat([[c[1], 0.224, c[2]] if i < 3 else [c[1] * 1, 0.10, c[2]] for i, c in enumerate(cuff)], n, 0) * mirror
            u, v = np.meshgrid(t, [c[0] for c in cuff])
            v[-1] = 0.0 if g.lod == 0 else v[-1]
            g.grid("cuff", np.array([ring(*c) for c in cuff]) * mirror, low, out=core, local=np.column_stack([u.ravel(), v.ravel()]))
        if g.lod == 0:
            m = 6
            g.grid("sock", tube([(-0.014, 0.240, 0.106, 0.054, 0.062), (-0.022, 0.166, 0.134, 0.036, 0.048)], m) * mirror, lambda points: [between("shin" + k, "foot" + k, step(0.235, 0.170, p[1])) for p in points])

    g.both(one)
    # The raw ends of thigh and knee hang in the trouser leg by the weights of its cloth.
    rows = np.array(LEG)[::-1]
    for y, reach, key in ((0.585, 0.88, "thigh"), (0.412, 0.86, "knee")):
        x, z, w, d = (float(np.interp(y, rows[:, 0], rows[:, i])) for i in (1, 2, 3, 4))
        g.both(lambda side: wound(g, np.array([x, y, z * side]), np.array([0.0, -1.0, 0.0]), w * reach, leg_weights([0, y, 0], side_of(side)), d / w, 0.30, key))
    # Seat and fly between them.
    n = [9, 6, 5][g.lod]
    t = np.arange(n) * 2 * np.pi / n
    seat = [(0.660, 0.158, 0.132, -0.122), (0.600, 0.160, 0.112, -0.100), (0.555, 0.120, 0.103, -0.088), (0.524, 0.070, 0.060, -0.060)]
    seat = seat if g.lod == 0 else [seat[0], seat[2]]
    rows = [np.column_stack([(f + b) / 2 + spow(np.cos(t), 0.9) * (f - b) / 2, np.full(n, y), spow(np.sin(t), 0.9) * w]) for y, w, f, b in seat]

    def hold(points):
        out = []
        for p in points:
            low, right = 0.55 * float(step(0.60, 0.52, p[1])), float(step(-0.09, 0.09, p[2]))
            out.append([(n, round(w, 4)) for n, w in (("hip", 1 - low), ("legR", low * right), ("legL", low * (1 - right))) if w > 1e-3])
        return out

    u, v = np.meshgrid(t, [s[0] for s in seat])
    g.grid("seat", rows, hold, caps=(False, True), out=np.array([0.0, 0.62, 0]), local=np.column_stack([u.ravel(), v.ravel()]))


YAW = 0.27
HEEL, TOE = -0.128, 0.214


def shoe_point(a, h, w, side=1):
    """Along the shoe, up, across towards the outside."""
    c = J["footR"]
    return np.stack([c[0] + a * np.cos(YAW) - w * np.sin(YAW), np.asarray(h, float) + 0 * a, (c[2] - 0.014 + a * np.sin(YAW) + w * np.cos(YAW)) * side], -1)


def shoe_ring(t, y, heel, toe, half, slope=0.0, side=1):
    s, co = spow(np.sin(t), 0.80), spow(np.cos(t), 0.80)
    a = (toe + heel) / 2 + co * (toe - heel) / 2
    along = np.clip((a - HEEL) / (TOE - HEEL), 0, 1)
    w = s * half * (0.82 + 0.24 * step(0.25, 0.80, along))
    return shoe_point(a, y + slope * along, w, side)


def shoes(g):
    n = [13, 7, 5][g.lod]
    t = np.arange(n) * 2 * np.pi / n

    def one(side):
        k = side_of(side)
        ring = lambda *r: shoe_ring(t, *r, side=side)
        core = shoe_point(np.array(0.04), 0.03, np.array(0.0), side)
        hold = rigid("foot" + k)
        if g.lod:
            rows = [ring(0.0, HEEL, TOE, 0.076), ring(0.092, HEEL + 0.004, TOE - 0.012, 0.074), ring(0.205, -0.090, 0.080, 0.054)]
            if g.lod == 1:
                g.grid("upper", rows, hold, caps=(True, True), out=core)
            else:
                g.grid("upper", [rows[0], ring(0.100, HEEL, TOE - 0.012, 0.074), ring(0.200, -0.100, 0.070, 0.056)], hold, caps=(False, True), out=core)
            return
        # The sole curls up at the toe and stands out under the heel.
        g.grid("sole", [ring(0.0, HEEL + 0.012, TOE - 0.030, 0.070), ring(0.008, HEEL + 0.002, TOE - 0.008, 0.079, 0.004), ring(0.027, HEEL - 0.002, TOE + 0.002, 0.083, 0.010), ring(0.042, HEEL + 0.003, TOE - 0.002, 0.079, 0.012)], hold, caps=(True, False), out=core)
        upper = [ring(0.037, HEEL + 0.007, TOE - 0.008, 0.076, 0.012), ring(0.074, HEEL + 0.002, TOE - 0.003, 0.081, 0.012), ring(0.112, HEEL + 0.003, TOE - 0.020, 0.077, 0.004), ring(0.142, HEEL + 0.008, 0.150, 0.068), ring(0.168, HEEL + 0.010, 0.104, 0.060), ring(0.192, HEEL + 0.001, 0.074, 0.0655), ring(0.204, HEEL + 0.010, 0.064, 0.058), ring(0.190, HEEL + 0.026, 0.040, 0.044)]
        g.grid("upper", upper, hold, caps=(False, True), out=shoe_point(np.array(-0.02), 0.08, np.array(0.0), side))
        at = lambda a, h, w: shoe_point(np.array(float(a)), float(h), np.array(float(w)), side)
        # Padded tongue standing up in front of the ankle.
        rows = [[at(x - 0.012 * abs(q), h - 0.008 * abs(q) ** 3, q * w) for q in (-1, -0.5, 0.5, 1)] for x, h, w in ((0.118, 0.148, 0.036), (0.086, 0.196, 0.043), (0.082, 0.226, 0.042), (0.076, 0.236, 0.036))]
        shift = lambda row, d: [p - (at(d, 0, 0) - at(0, 0, 0)) for p in row]
        g.grid("tongue", rows + [shift(rows[3], 0.014), shift(rows[1], 0.026)], hold, closed=False, out=np.repeat([at(0.044, 0.18, 0)], 24, 0))
        # Flat laces that cross over the tongue, close to the leather; one of each pair lies on the other.
        eyes = [(0.148, 0.136, 0.044), (0.118, 0.157, 0.047), (0.088, 0.178, 0.048)]
        for (x, h, w), (x2, h2, w2) in zip(eyes, eyes[1:]):
            for q in (-1, 1):
                path = [at(x, h, q * w), at(x + (x2 - x) * 0.32 + 0.010, h + (h2 - h) * 0.32 + 0.011, q * w * 0.40), at(x + (x2 - x) * 0.68 + 0.010, h + (h2 - h) * 0.68 + 0.011 + 0.004 * (q > 0), -q * w * 0.40), at(x2, h2, -q * w2)]
                lie = unit(at(0.06, 0.09, 0) - at(0, 0, 0))
                rows = []
                for i, p in enumerate(path):
                    d = unit(path[min(i + 1, 3)] - path[max(i - 1, 0)])
                    rows.append([p + np.cross(d, lie) * c * 0.0088 + lie * o for c, o in ((-1, -0.003), (0, 0.004), (1, -0.003))])
                g.grid("lace", rows, hold, closed=False, out=np.repeat([p - lie * 0.03 for p in path], 3, 0), like="lace")
        # The bow: two loops falling to the sides.
        for q in (-1, 1):
            loop = [at(0.112, 0.186, 0.002 * q), at(0.120, 0.194, 0.020 * q), at(0.124, 0.184, 0.044 * q), at(0.118, 0.166, 0.056 * q), at(0.112, 0.172, 0.036 * q), at(0.108, 0.178, 0.006 * q)]
            g.grid("lace", tube([(*p, 0.0072, 0.0052) for p in loop], 3, up=unit(at(0.04, 0.09, 0) - at(0, 0, 0))), hold, like="bow")

    g.both(one)


def sculpt(lod):
    g = Body(lod)
    head(g)
    hair(g)
    shirt(g)
    sleeve(g)
    arms(g)
    watch(g)
    legs(g)
    shoes(g)
    g.v, g.f, g.part, g.local, g.role = np.array(g.v), np.array(g.f), np.array(g.part), np.array(g.local), np.array(g.role)
    g.twin, g.flip = np.array(g.twin), np.array(g.flip)
    g.n = normals(g)
    return g


def normals(g):
    """Smooth over each sheet; sheets that meet (sleeve and shoulder, leg and seat) share theirs there."""
    n, f = np.zeros_like(g.v), g.f
    face = np.cross(g.v[f[:, 1]] - g.v[f[:, 0]], g.v[f[:, 2]] - g.v[f[:, 0]])
    for k in range(3):
        np.add.at(n, f[:, k], face)
    n = unit(n)
    old = n.copy()
    for one, two, reach in (("shirt", "sleeve", 0.075), ("sleeve", "shirt", 0.075), ("leg", "seat", 0.05), ("seat", "leg", 0.05), ("finger", "arm", 0.045)):
        if one not in g.part or two not in g.part:
            continue
        a, b = np.flatnonzero(g.part == one), np.flatnonzero(g.part == two)
        far, i = cKDTree(g.v[b]).query(g.v[a], k=3)
        share = (0.85 if one == "finger" else 0.5) * step(reach, 0.015, far[:, :1])
        n[a] = unit(old[a] * (1 - share) + old[b][i].mean(1) * share)
    # Locks take the light as one head of hair, not as so many rods.
    lock = g.part == "lock"
    away = unit(to_head(g.v[lock]) - [HAIR_U, HAIR_V - 0.05, 0])
    n[lock] = unit(0.80 * n[lock] + 0.55 * (from_head(away) - from_head(np.zeros(3))))
    return n


if __name__ == "__main__":
    for lod in range(3):
        b = sculpt(lod)
        names, count = np.unique(b.part[b.f[:, 0]], return_counts=True)
        print(lod, len(b.f), dict(zip(names.tolist(), count.tolist())), b.v.min(0).round(3), b.v.max(0).round(3))
