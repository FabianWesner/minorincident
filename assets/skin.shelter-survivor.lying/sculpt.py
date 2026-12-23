"""Resting shelter survivor: a freckled boy in a grey polo with a pale pocket, pale patches on his left forearm, cuffed jeans, trainers; authored from nothing on the rest joints of his rig.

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
RIG = json.loads((ROOT / ".cache/assets/figures/shelter-survivor.lying.lod0.json").read_text())["bones"]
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
        self.locks = 0

    def add(self, part, points, faces, weights, local=None, out=None, role=-7, normal=None, like=None, own=False):
        """`out` is a point or one point per vertex the faces look away from. Sheets with the same `like` share the first one's paint;
        a left one of its `own` borrows none."""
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
            self.twin += [-1] * len(faces) if own else list(range(first, first + len(faces)))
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

    def grid(self, part, rings, weights, closed=True, caps=(False, False), out=None, local=None, role=-7, normal=None, like=None, bulge=0.0, own=False):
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
        self.add(part, points, faces, weights, local, out, role, normal, like, own)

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
    lift = 0.0210 * np.exp(-(((a / 0.0200) ** 2 + ((v - 0.088) / 0.0180) ** 2) ** 1.7)) + 0.006 * bump(0, 0.104, 0.011, 0.016) + 0.005 * bump(0.012, 0.084, 0.008, 0.008)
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
    # The neck stays rooted in the shirt when the head tips back.
    throat = lambda points: [between("torso", "head", step(1.030, 1.115, p[1])) for p in points]
    neck = [(-0.004, 1.026, 0, 0.066, 0.064), (0.002, 1.080, 0, 0.058, 0.056), (0.010, 1.125, 0, 0.054, 0.053), (0.018, 1.180, 0, 0.056, 0.056)]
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
    g.grid("neck", tube(neck, 8), throat, role=-1)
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
PICTURE, BODY = (2.07, 170.5, 127.0), (2.07, 170.5, 127.0)
_camera = camera()


LOCK_HALF = 0.34


def lock(g, path, width, shade, n=5, steps=8, flat=0.78, whole=False, closed=False):
    """A combed lock through head-frame points, full and round, running out into a soft point. A lock that lies on
    the others is open underneath. All locks wear one of the strand paints: `shade` 0 plain, 1 the under layer, 2 sunlit;
    every other lock wears it mirrored."""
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
    if closed and not whole:
        # A tip that flicks up shows its underside.
        i, k = n - 1, 0
        j = m - 2
        faces += [(j * n + i, j * n + k, j * n + n + k), (j * n + i, j * n + n + k, j * n + n + i), ((m - 1) * n + i, (m - 1) * n + k, tip)]
    # Across the strands from -LOCK_HALF to LOCK_HALF; the back of a whole lock folds back onto the front.
    c = (a / (2 * np.pi) + 0.5) % 1 - 0.5
    c = np.where(np.abs(c) > LOCK_HALF, np.sign(c) * (2 * LOCK_HALF - np.abs(c)), c) * (-1) ** g.locks
    g.locks += 1
    local = np.column_stack([np.append(np.tile(c, m), 0.0) + 2 * shade, np.append(np.repeat(t[:-1], n), 1.0)])
    core = np.vstack([np.repeat(axis[:-1], n, 0) - 0.3 * width * np.repeat(ups[:-1], n, 0), axis[-2:-1] - 0.3 * width * ups[-1:]])
    g.add("lock", points, faces, rigid("head"), local, core)


# Locks as the picture shows them: pixels along the lock, and how far they stand off the mass; half width; steps.
LOCKS = [
    # along the top, from the back to his left
    ([(400, 192, 0.000), (364, 194, 0.034), (343, 184, 0.052), (347, 156, 0.070)], 0.023, 6),
    ([(446, 206, 0.000), (412, 190, 0.036), (404, 160, 0.054), (439, 134, 0.066)], 0.031, 7),
    ([(524, 166, 0.000), (496, 144, 0.030), (470, 150, 0.038), (458, 164, 0.034)], 0.019, 6),
    ([(548, 176, 0.000), (536, 146, 0.036), (516, 131, 0.050), (494, 115, 0.060)], 0.025, 6),
    ([(604, 186, 0.000), (594, 148, 0.036), (566, 134, 0.046), (536, 147, 0.048)], 0.032, 7),
    ([(600, 214, 0.016), (616, 196, 0.044), (632, 180, 0.054), (642, 160, 0.060)], 0.027, 6),
    # the whorl over the brow: two sweeps and the fringe under them
    ([(616, 200, 0.016), (592, 194, 0.050), (560, 218, 0.064), (526, 236, 0.066), (496, 226, 0.072)], 0.047, 7),
    ([(618, 226, 0.016), (602, 262, 0.050), (560, 280, 0.056), (516, 266, 0.052), (498, 244, 0.050)], 0.041, 7),
    ([(616, 244, 0.012), (606, 282, 0.042), (574, 300, 0.044), (534, 292, 0.040), (504, 274, 0.034)], 0.032, 7),
    # beside it, tips to his right
    ([(538, 184, 0.000), (506, 174, 0.036), (482, 182, 0.044), (460, 194, 0.042)], 0.030, 6),
    ([(534, 218, 0.010), (494, 222, 0.048), (460, 212, 0.060), (447, 193, 0.064), (453, 174, 0.068)], 0.037, 7),
    ([(446, 200, 0.000), (404, 214, 0.038), (372, 218, 0.048), (348, 206, 0.054)], 0.032, 7),
    ([(466, 206, 0.006), (436, 224, 0.044), (424, 248, 0.050), (430, 272, 0.046)], 0.032, 6),
    ([(474, 238, 0.018), (464, 270, 0.048), (436, 282, 0.054), (411, 274, 0.056), (416, 252, 0.056)], 0.033, 7),
    ([(424, 234, 0.000), (386, 250, 0.040), (356, 256, 0.050), (346, 276, 0.050), (358, 294, 0.046)], 0.030, 7),
    ([(416, 288, 0.008), (386, 292, 0.038), (364, 304, 0.044), (376, 326, 0.042), (410, 334, 0.036)], 0.031, 7),
    ([(444, 282, 0.016), (424, 304, 0.040), (430, 326, 0.038), (454, 340, 0.030)], 0.027, 6),
    ([(508, 258, 0.024), (484, 284, 0.044), (472, 308, 0.042), (475, 334, 0.034)], 0.029, 6),
    ([(506, 232, 0.024), (482, 252, 0.046), (480, 274, 0.044), (494, 292, 0.036)], 0.026, 6),
    # in front of the ear
    ([(404, 316, 0.018), (388, 344, 0.028), (396, 378, 0.018), (422, 418, 0.006)], 0.027, 6),
    ([(390, 312, 0.000), (352, 332, 0.028), (346, 350, 0.022), (376, 354, 0.010)], 0.028, 6),
    # behind it, tips flicked back
    ([(374, 194, 0.000), (344, 198, 0.030), (326, 208, 0.036), (322, 226, 0.034)], 0.024, 6),
    ([(364, 210, 0.000), (334, 220, 0.032), (314, 238, 0.040), (316, 258, 0.038)], 0.029, 6),
    ([(370, 238, 0.000), (338, 266, 0.030), (302, 280, 0.044), (281, 274, 0.054), (275, 244, 0.068)], 0.030, 7),
    ([(376, 286, 0.000), (340, 306, 0.026), (312, 328, 0.034), (300, 350, 0.030)], 0.030, 6),
    ([(344, 298, 0.000), (306, 312, 0.034), (276, 308, 0.048), (258, 278, 0.066)], 0.029, 7),
    ([(334, 334, 0.000), (306, 352, 0.022), (286, 354, 0.034), (269, 338, 0.044)], 0.024, 6),
    ([(350, 334, 0.000), (324, 352, 0.020), (311, 374, 0.026), (295, 390, 0.036)], 0.026, 6),
    ([(326, 368, 0.000), (328, 410, 0.014), (352, 446, 0.016), (402, 476, 0.012)], 0.030, 7),
    # over his left temple
    ([(612, 220, 0.004), (646, 240, 0.036), (660, 282, 0.040), (638, 326, 0.032)], 0.042, 7),
    ([(612, 252, 0.004), (634, 292, 0.028), (628, 332, 0.022), (604, 358, 0.010)], 0.036, 7),
]


def rows_behind():
    """The rest by bearing, height and stand-off: curls in staggered rows from the crown round the back to the nape. Each
    rolls down off the mass, round to one side and flicks its tip out; neighbours roll against each other."""
    out = []
    dice = np.random.default_rng(11)

    def curl(turn, v, size, way, shade, flick):
        # Down the head, then round to one side by about a hundred degrees.
        bend = 1.95
        u = np.linspace(0, 1, 5)
        x, y = size * 2.5 / bend * (1 - np.cos(bend * u)), -size * 2.5 / bend * np.sin(bend * u)
        x, y = x - x.mean(), y - y.mean()
        path = [(turn + way * a * 57.3 / 0.165, v + b, o) for a, b, o in zip(x, y, (-0.012, 0.020, 0.034, 0.036, flick))]
        out.append((path, size * 0.70, shade))

    # The under layer first, then nape to crown; the ears stay free.
    for first, last, count, v, size, shade in ((-136, -224, 4, 0.040, 0.050, 1), (-128, -232, 5, 0.108, 0.056, 0), (-92, -266, 7, 0.176, 0.058, 0), (-70, -262, 7, 0.244, 0.058, 0), (-62, -240, 4, 0.302, 0.052, 2)):
        for i, turn in enumerate(np.linspace(first, last, count)):
            a = abs((turn + 180) % 360 - 180)
            over = 0.034 * float(step(128, 108, a)) * (v < 0.2)
            curl(turn + dice.uniform(-4, 4), v + over + dice.uniform(-0.008, 0.008), size * dice.uniform(0.94, 1.12), 1 if (i + (v > 0.2)) % 2 else -1, shade, dice.uniform(0.050, 0.076))
    # in front of his left ear, and the hollow of the temple behind the fringe
    out += [([(-60, 0.225, -0.012), (-68, 0.180, 0.022), (-68, 0.134, 0.020), (-60, 0.094, 0.004)], 0.036, 0), ([(-38, 0.262, -0.012), (-48, 0.222, 0.016), (-52, 0.176, 0.016), (-46, 0.146, 0.004)], 0.044, 1)]
    # the whorl round the crown
    for a in (10, -80, -170):
        out.append(([(a, 0.330, -0.014), (a - 34, 0.324, 0.014), (a - 62, 0.300, 0.026), (a - 88, 0.300, 0.050)], 0.044, 2))
    return out


BEHIND = rows_behind()
# Traced locks that lie in the shadow of the others.
UNDER = (8, 15, 16, 17, 19, 20, 27, 28)


def hair(g):
    inside = from_head([HAIR_U, HAIR_V, 0])
    if g.lod:
        # One closed mass whose own corners stand out as the tips: nothing floats beside it.
        n = 12 if g.lod == 1 else 8
        t = np.arange(n) * 2 * np.pi / n + 0.2
        zig = (-1.0) ** np.arange(n)
        levels = ((0, 0.010, 0.0), (0.28, 0.042, 0.013), (0.58, 0.046, -0.015), (0.85, 0.036, 0.009)) if g.lod == 1 else ((0, 0.010, 0.0), (0.40, 0.046, 0.008), (0.80, 0.042, -0.006))
        rows = [shell_at(t, np.full(n, k), off + amp * zig) for k, off, amp in levels]
        rows[0][:, 1] -= 0.007 * zig * (np.cos(t) < 0.75)
        rows[-1][:, 1] += (0.004, 0.003)[g.lod - 1] * np.sign(levels[-1][2]) * zig
        g.grid("hair", from_head(rows), rigid("head"), caps=(True, True), out=inside)
        return
    n = 9
    t = np.arange(n) * 2 * np.pi / n
    ks = (0, 0.40, 0.75, 0.97)
    rows = [shell_at(t, np.zeros(n), -0.036) + [0, 0.010, 0]] + [shell_at(t, np.full(n, k), 0.008) for k in ks]
    local = np.column_stack([np.tile(t, len(rows)), np.repeat([-0.1, *ks], n)])
    g.grid("hair", from_head(rows), rigid("head"), caps=(False, True), out=inside, local=np.vstack([local]))
    for i, (path, width, steps) in enumerate(LOCKS):
        # The spikes along the top stand free and show their backs.
        lock(g, [seen(*p) for p in path], width, 1 if i in UNDER else 2 if i < 8 else 0, 5, steps, 0.85, whole=i in (3, 4), closed=i in (0, 1, 5, 22))
    for path, width, shade in BEHIND:
        lock(g, [on_hair(*p)[0] for p in path], width, shade, 4, 6, 0.85)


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
    y = y - 0.020 * step(0.78, 0.67, y)
    # The hem hangs a little lower in front.
    y = y - 0.008 * step(0.72, 0.65, y) * c
    return np.stack([mid + spow(c, power) * (half + off), y * np.ones_like(turn), spow(s, power) * (w + off)], -1)


def on_shirt(z, y, off=0.0):
    """A place on the front of the shirt by its distance from the middle."""
    y, z = np.broadcast_arrays(np.asarray(y, float), np.asarray(z, float))
    w = curve(TRUNK, y)[0] + off
    return trunk_at(np.arcsin(np.clip(spow(z / w, 1 / 0.90), -1, 1)), y, off)


def trunk_weights(points):
    """The hem lies on the thighs: in front it rises some of the way with them, so a seated lap never cuts through it."""
    out = []
    for p in points:
        up = float(step(0.640, 0.800, p[1]))
        lap = 0.38 * float(step(0.735, 0.640, p[1]) * step(-0.06, 0.09, p[0]))
        right = float(step(-0.07, 0.07, p[2]))
        out.append([(n, round(w, 4)) for n, w in (("hip", 1 - up - lap * (1 - up)), ("torso", up), ("legR", lap * right * (1 - up)), ("legL", lap * (1 - right) * (1 - up))) if w > 1e-3])
    return out


def shirt_fold(t, y):
    """Cloth sagging over the hem, in metres."""
    low = step(0.86, 0.73, y) * step(0.676, 0.700, y)
    return low * (0.0095 * np.sin(y * 118 + 1.5 * np.sin(t - 0.5)) + 0.005 * np.sin(t * 3 + y * 46))


# The collar from the middle of the back round to the throat: inside, fold and outer edge.
COLLAR = [
    [(-0.062, 1.080, 0.0), (-0.042, 1.080, 0.050), (0.014, 1.066, 0.062), (0.058, 1.050, 0.040), (0.086, 1.020, 0.008)],
    [(-0.090, 1.128, 0.0), (-0.058, 1.128, 0.070), (0.014, 1.112, 0.082), (0.068, 1.080, 0.054), (0.100, 1.036, 0.013)],
    [(-0.108, 1.112, 0.0), (-0.074, 1.112, 0.086), (0.016, 1.093, 0.102), (0.083, 1.056, 0.078), (0.113, 1.016, 0.040)],
    [(-0.128, 1.070, 0.0), (-0.092, 1.070, 0.102), (0.016, 1.056, 0.126), (0.090, 1.026, 0.098), (0.115, 0.980, 0.066)],
]


def shirt(g):
    n = [18, 8, 6][g.lod]
    t = np.arange(n) * 2 * np.pi / n
    ys = [[0.640, 0.668, 0.680, 0.702, 0.728, 0.760, 0.815, 0.920, 1.000, 1.045, 1.078, 1.098], [0.640, 0.80, 0.97, 1.085], [0.64, 0.95, 1.08]][g.lod]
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
    inner = int(g.lod < 2)
    if inner:
        rows.insert(0, trunk_at(t, np.full(n, 0.650), -0.030))
    u, v = np.meshgrid(t, [0.620, *ys][1 - inner :])
    g.grid("shirt", rows, trunk_weights, caps=(False, g.lod > 0), out=np.concatenate([np.tile([[0.0, 0.90, 0.0]], (n * inner, 1)), np.tile([[0.02, 0.86, 0.0]], (len(ys) * n + (g.lod > 0), 1))]), local=np.vstack([np.column_stack([u.ravel(), v.ravel()]), np.tile([[0.0, 1.1]], (int(g.lod > 0), 1))]))
    if g.lod:
        # Shows once the head is gone.
        wound(g, np.array([0.002, 1.093 if g.lod == 1 else 1.089, 0.0]), np.array([0.0, 1.0, 0.0]), 0.062, rigid("torso"), key="neck")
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
    g.grid("plug", [np.column_stack([np.cos(a) * d, y - 0.012 * np.cos(a), np.sin(a) * w]) for w, d, y in ((0.070, 0.066, 1.032), (0.042, 0.040, 1.048), (0.034, 0.033, 1.065), (0.019, 0.018, 1.073))], rigid("torso"), caps=(False, True), out=[0, 0.9, 0])
    s = np.linspace(-1, 1, 13)
    rows = [collar_row(k, s) for k in range(4)]
    under = rows[3] * [0.985, 1, 0.985] - [0, 0.005, 0]
    u, v = np.meshgrid(s, np.linspace(0, 1, 5))
    core = [collar_row(1, s) * [0.8, 0, 0.8] + [0, y, 0] for y in (1.20, 1.04, 1.0, 1.0, 1.2)]
    g.grid("collar", [*rows, under], rigid("torso"), closed=False, out=np.concatenate([rows[0] * [2, 1, 2], *core[1:4], under + [0, 0.05, 0]]), local=np.column_stack([u.ravel(), v.ravel()]))
    # Placket and buttons stand on the cloth.
    raised(g, "placket", 0.000, 0.0195, [PLACKET, 0.905, 0.945, 0.985, 1.030], 0.0055)
    raised(g, "pocket", POCKET[0], POCKET[1], [POCKET[2], (POCKET[2] + POCKET[3]) / 2, POCKET[3]], 0.0045, 0.010)
    for y in BUTTONS:
        a = np.arange(7) * 2 * np.pi / 7
        ring = lambda r, off: on_shirt(0.001 + np.cos(a) * r, y + np.sin(a) * r, off)
        g.grid("button", [ring(0.0108, 0.004), ring(0.0098, 0.0100)], rigid("torso"), caps=(False, True), out=on_shirt(0.0, y, -0.01))


PLACKET = 0.848
BUTTONS = (0.968, 0.926, 0.882)
# Middle, half width, foot and top of the pocket on his left breast.
POCKET = (-0.088, 0.032, 0.862, 0.936)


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
    (-0.014, 1.012, 0.098, 0.052, 0.074), (-0.020, 1.009, 0.140, 0.064, 0.090), (-0.027, 0.994, 0.176, 0.0690, 0.095), (-0.032, 0.964, 0.200, 0.0735, 0.0960), (-0.035, 0.928, 0.215, 0.0775, 0.0935),
    (-0.035, 0.904, 0.226, 0.0775, 0.0900), (-0.035, 0.896, 0.230, 0.0715, 0.0825), (-0.035, 0.890, 0.232, 0.0765, 0.0880), (-0.034, 0.864, 0.242, 0.0765, 0.0865), (-0.034, 0.860, 0.243, 0.0700, 0.0790), (-0.034, 0.888, 0.234, 0.0520, 0.0560),
]


# Raw ends that a raised or bent arm may bring to light: where, and how wide. The living figure wears them in the colour
# of what they lie under; only the turned one shows them as flesh (paint.py).
RAW = ((np.array([0.000, 0.988, 0.150]), 0.024), (np.array([-0.025, 0.838, 0.265]), 0.0500))


def sleeve(g):
    n = [10, 5, 5][g.lod]

    def one(side):
        k = side_of(side)
        path = SLEEVE if g.lod == 0 else [SLEEVE[i] for i in ((0, 3, 8) if g.lod == 1 else (0, 8))]
        rings = tube(path, n)
        if g.lod == 0:
            a = np.arange(n) * 2 * np.pi / n
            for i, much in ((2, 0.003), (3, 0.005), (4, 0.005), (5, 0.003)):
                rings[i] += (much * np.sin(a * 3 + i * 1.8))[:, None] * unit(rings[i] - np.array(path[i][:3]))
        # The armhole belongs to the shirt: an arm that reaches out stretches the sleeve and never uncovers the shoulder.
        share = [0, 0, 0.10, 0.40, 0.76, 0.94, 1, 1, 1, 1, 1] if g.lod == 0 else [0, 0.45, 1] if g.lod == 1 else [0.10, 1]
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


# His hands are large.
BIG = 1.24


def hand_at(t, a=0.0, o=0.0):
    return WRIST + (HAND_D * t + HAND_T * a + HAND_B * o) * BIG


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
                path = [(-0.042, 0.905, 0.232, 0.036, 0.036), (-0.028, 0.835, 0.262, 0.057, 0.058), (-0.004, 0.780, 0.286, 0.057, 0.058), (*WRIST, 0.036, 0.036), (*hand_at(0.075), 0.064, 0.030), (*hand_at(0.185, -0.004, -0.018), 0.033, 0.018)]
            else:
                path = [(-0.042, 0.890, 0.236, 0.040, 0.040), (*hand_at(-0.012), 0.040, 0.038), (*hand_at(0.070), 0.070, 0.034), (*hand_at(0.180, 0, -0.016), 0.040, 0.022)]
            g.grid("arm", tube(path, 5 if g.lod == 1 else 4, up=HAND_B) * mirror, weights, caps=(False, True), role=-1)
            wound(g, np.array([-0.028, 0.832, 0.264]) * mirror, np.array([0.1, -0.9, 0.34]) * mirror, (0.066, 0.030)[g.lod - 1], rigid("arm" + k))
            wound(g, np.array([0.006, 0.728, 0.2925]) * mirror, HAND_D * mirror, (0.052, 0.050)[g.lod - 1], rigid("foreArm" + k))
            if g.lod == 2:
                return
            r = 0.026
            g.grid("arm", tube([(*hand_at(0.030, 0.026), r, r), (*hand_at(0.100, 0.076, -0.010), r * 0.7, r * 0.6)], 3, up=HAND_B) * mirror, rigid("hand" + k), caps=(False, True), role=-1)
            return
        path = [(-0.038, 0.912, 0.230, 0.036, 0.040), (-0.036, 0.880, 0.245, 0.0520, 0.056), (-0.025, 0.838, 0.265, 0.0575, 0.0615), (-0.010, 0.795, 0.281, 0.0590, 0.0615), (0.004, 0.745, 0.293, 0.0555, 0.058), (0.010, 0.695, 0.296, 0.0470, 0.048), (*WRIST, 0.0420, 0.042),
                (*hand_at(0.036, 0.001, -0.001), 0.0590, 0.0330), (*hand_at(0.066, 0.001, -0.003), 0.0610, 0.0225), (*hand_at(0.086, 0.000, -0.006), 0.0540, 0.0100)]
        ups = np.array([[0.3, 0.0, 0.95]] * 4 + [[0.45, 0, 0.9], [0.6, 0, 0.8]] + [HAND_B] * 4)
        g.grid("arm", tube(path, 8, up=ups) * mirror, weights, caps=(True, True), role=-1, own=True)
        for i, (a, long, fan) in enumerate(((0.0370, 1.00, 0.12), (0.0130, 1.12, 0.03), (-0.0120, 1.08, -0.07), (-0.0350, 0.90, -0.18))):
            way = unit(HAND_D + HAND_T * fan)
            at, ang, p = hand_at(0.050, a * 0.96, -0.001), 0.00, []
            r = (0.0160 - 0.0016 * (i == 3)) * BIG
            for length, turn, w in ((0.0, 0.06, 0.98), (0.032, 0.22, 1.08), (0.036, 0.40, 1.06), (0.030, 0.36, 0.95), (0.012, 0.14, 0.86)):
                ang += turn * (0.96 + 0.05 * i)
                at = at + (way * np.cos(ang) - HAND_B * np.sin(ang)) * length * long * BIG
                p.append((*at, r * w, r * w))
            g.grid("finger", tube(p, 5, up=HAND_B) * mirror, rigid("hand" + k), caps=(False, True), role=-1, like="finger", bulge=0.0025)
        p = [(*hand_at(0.006, 0.014, -0.004), 0.0290, 0.0310), (*hand_at(0.038, 0.042, -0.009), 0.0272, 0.0272), (*hand_at(0.066, 0.064, -0.015), 0.0235, 0.0235), (*hand_at(0.092, 0.074, -0.023), 0.0228, 0.0213), (*hand_at(0.107, 0.076, -0.029), 0.0160, 0.0146)]
        g.grid("finger", tube(p, 5, up=HAND_B) * mirror, rigid("hand" + k), caps=(False, True), role=-1, bulge=0.0080)

        # What is left when the hand or the forearm comes off.
        bend = unit(np.array([0.10, -0.90, 0.34]))
        wound(g, RAW[1][0] * mirror, bend * mirror, RAW[1][1], weights([RAW[1][0]])[0], 1.0, 0.75, "elbow")
        wound(g, (WRIST + [-0.005, 0.054, -0.001]) * mirror, HAND_D * mirror, 0.0435, rigid("foreArm" + k), 1.0, 0.60, "wrist")

    if g.lod:
        # His left forearm is pale in patches, so each arm has its own paint.
        one(1)
        one(-1)
        return
    g.both(one)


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
    if g.lod == 1 and key == "wound":
        # A blunt cone, so the flesh shows from the side as well.
        a = np.arange(3) * 2 * np.pi / 3
        rim = np.column_stack([np.cos(a), np.sin(a)])
        g.add(part, np.vstack([ring(0.70), at + way * r * 0.55]), [(0, 1, 3), (1, 2, 3), (2, 0, 3)], hold, np.vstack([rim, [[0, 0]]]), out=at - way, like="cone")
        return
    if g.lod:
        g.add(part, ring(0.62), [(0, i, i + 1) for i in range(1, n - 1)], hold, rim, out=at - way, like=key)
        return
    rows = np.vstack([ring(1.0), ring(0.62) + way * r * deep * 0.72, at + way * r * deep])
    bands = [t for i in range(n) for t in ((i, (i + 1) % n, (i + 1) % n + n), (i, (i + 1) % n + n, i + n))]
    g.add(part, rows, bands + [(i + n, (i + 1) % n + n, 2 * n) for i in range(n)], hold, np.vstack([rim, rim * 0.60, [[0, 0]]]), out=at - way, like=key if part == "raw" else "wound")


LEG = [
    # y, x, z, half across, half deep
    (0.630, 0.004, 0.080, 0.074, 0.100), (0.585, 0.008, 0.085, 0.081, 0.106), (0.540, 0.010, 0.086, 0.0805, 0.101), (0.496, 0.012, 0.087, 0.0780, 0.095), (0.455, 0.009, 0.088, 0.0760, 0.090),
    (0.418, 0.004, 0.090, 0.0745, 0.087), (0.384, -0.003, 0.091, 0.0740, 0.086), (0.350, -0.010, 0.094, 0.0755, 0.087), (0.318, -0.016, 0.096, 0.0785, 0.090), (0.290, -0.021, 0.098, 0.0805, 0.092), (0.264, -0.024, 0.099, 0.0780, 0.090), (0.244, -0.025, 0.100, 0.0720, 0.084),
]


def leg_weights(p, k):
    if p[1] > 0.47:
        return between("hip", "leg" + k, step(0.625, 0.515, p[1]))
    if p[1] > 0.27:
        return between("leg" + k, "shin" + k, step(0.462, 0.334, p[1]))
    return between("shin" + k, "foot" + k, 0.50 * step(0.27, 0.19, p[1]))


def crease(t, y):
    """Cloth bunched over the cuff and at the knee: rolls that run round the leg aslant. How far out, how far up."""
    low = step(0.44, 0.36, y) * step(0.250, 0.275, y)
    knee = step(0.56, 0.50, y) * step(0.40, 0.45, y)
    return low * 0.0060 * np.sin(y * 60 + 1.5 * np.sin(t + 0.6)) + 0.0035 * np.sin(y * 52 + 1.8 * np.sin(t + 2.0)) * knee, low * 0.007 * np.sin(t + 0.8 + y * 18)


def legs(g):
    n = [11, 6, 5][g.lod]
    t = np.arange(n) * 2 * np.pi / n
    ring = lambda y, x, z, w, d: np.column_stack([x + spow(np.cos(t), 0.92) * d, np.full(n, y), z + spow(np.sin(t), 0.92) * w])

    def one(side):
        k = side_of(side)
        mirror = [1, 1, side]
        hold = lambda points: [leg_weights(p, k) for p in points]
        rows = LEG if g.lod == 0 else [LEG[i] for i in (0, 4, 11)] if g.lod == 1 else [LEG[0], (0.262, -0.023, 0.099, 0.081, 0.092), (0.150, -0.020, 0.115, 0.076, 0.088)]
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
        cuff = [(0.252, -0.024, 0.099, 0.0770, 0.089), (0.243, -0.024, 0.100, 0.0835, 0.095), (0.183, -0.025, 0.105, 0.0820, 0.094), (0.200, -0.022, 0.106, 0.0520, 0.060)]
        cuff = cuff if g.lod == 0 else [cuff[i] for i in ((0, 2) if g.lod == 1 else ())]
        if cuff:
            low = lambda points: [between("shin" + k, "foot" + k, 0.50 * step(0.27, 0.19, p[1])) for p in points]
            core = np.repeat([[c[1], 0.224, c[2]] if i < 3 else [c[1] * 1, 0.10, c[2]] for i, c in enumerate(cuff)], n, 0) * mirror
            u, v = np.meshgrid(t, [c[0] for c in cuff])
            v[-1] = 0.0 if g.lod == 0 else v[-1]
            g.grid("cuff", np.array([ring(*c) for c in cuff]) * mirror, low, out=core, local=np.column_stack([u.ravel(), v.ravel()]))
        if g.lod == 0:
            m = 6
            g.grid("sock", tube([(-0.024, 0.236, 0.102, 0.066, 0.076), (-0.026, 0.145, 0.122, 0.050, 0.060)], m) * mirror, lambda points: [between("shin" + k, "foot" + k, step(0.240, 0.165, p[1])) for p in points])

    g.both(one)
    # The raw ends of thigh and knee hang in the trouser leg by the weights of its cloth.
    rows = np.array(LEG)[::-1]
    for y, reach, key in ((0.585, 0.88, "thigh"), (0.412, 0.86, "knee")):
        if key == "knee" and g.lod:
            y, reach = ((0.440, 0.90), (0.500, 0.66))[g.lod - 1]
        if key == "thigh" and g.lod:
            reach = 0.62
        x, z, w, d = (float(np.interp(y, rows[:, 0], rows[:, i])) for i in (1, 2, 3, 4))
        g.both(lambda side: wound(g, np.array([x, y, z * side]), np.array([0.0, -1.0, 0.0]), w * reach, leg_weights([0, y, 0], side_of(side)) if g.lod == 0 or key == "thigh" else rigid("leg" + side_of(side)), d / w, 0.75, key))
    # Seat and fly between them.
    n = [9, 6, 5][g.lod]
    t = np.arange(n) * 2 * np.pi / n
    seat = [(0.700, 0.150, 0.124, -0.116), (0.600, 0.160, 0.112, -0.100), (0.555, 0.120, 0.103, -0.088), (0.524, 0.070, 0.060, -0.060)]
    seat = seat if g.lod == 0 else [seat[0], seat[2]]
    rows = [np.column_stack([(f + b) / 2 + spow(np.cos(t), 0.9) * (f - b) / 2, np.full(n, y), spow(np.sin(t), 0.9) * w]) for y, w, f, b in seat]

    def hold(points):
        out = []
        for p in points:
            low, right = 0.92 * float(step(0.64, 0.53, p[1])), float(step(-0.09, 0.09, p[2]))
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
            rows = [ring(0.0, HEEL, TOE, 0.076), ring(0.092, HEEL + 0.004, TOE - 0.012, 0.074), ring(0.186, -0.096, 0.086, 0.056)]
            if g.lod == 1:
                g.grid("upper", rows, hold, caps=(True, True), out=core)
            else:
                g.grid("upper", [rows[0], ring(0.100, HEEL, TOE - 0.012, 0.074), ring(0.200, -0.100, 0.070, 0.056)], hold, caps=(False, True), out=core)
            return
        # The sole curls up at the toe and stands out under the heel.
        g.grid("sole", [ring(0.0, HEEL + 0.012, TOE - 0.030, 0.070), ring(0.008, HEEL + 0.002, TOE - 0.008, 0.079, 0.004), ring(0.027, HEEL - 0.002, TOE + 0.002, 0.083, 0.010), ring(0.042, HEEL + 0.003, TOE - 0.002, 0.079, 0.012)], hold, caps=(True, False), out=core)
        upper = [ring(0.037, HEEL + 0.007, TOE - 0.008, 0.076, 0.012), ring(0.074, HEEL + 0.002, TOE - 0.003, 0.081, 0.012), ring(0.112, HEEL + 0.003, TOE - 0.020, 0.077, 0.004), ring(0.136, HEEL + 0.008, 0.152, 0.068), ring(0.156, HEEL + 0.008, 0.110, 0.061), ring(0.172, HEEL + 0.001, 0.084, 0.0640), ring(0.180, HEEL + 0.010, 0.072, 0.056), ring(0.160, HEEL + 0.026, 0.050, 0.044)]
        g.grid("upper", upper, hold, caps=(False, True), out=shoe_point(np.array(-0.02), 0.08, np.array(0.0), side))
        at = lambda a, h, w: shoe_point(np.array(float(a)), float(h), np.array(float(w)), side)
        # Padded tongue standing up in front of the ankle.
        rows = [[at(x - 0.012 * abs(q), h - 0.008 * abs(q) ** 3, q * w) for q in (-1, -0.5, 0.5, 1)] for x, h, w in ((0.120, 0.146, 0.036), (0.092, 0.184, 0.043), (0.086, 0.208, 0.041), (0.080, 0.217, 0.033))]
        shift = lambda row, d: [p - (at(d, 0, 0) - at(0, 0, 0)) for p in row]
        g.grid("tongue", rows + [shift(rows[3], 0.014), shift(rows[1], 0.026)], hold, closed=False, out=np.repeat([at(0.044, 0.18, 0)], 24, 0))
        # Flat laces that cross over the tongue, close to the leather; one of each pair lies on the other.
        eyes = [(0.150, 0.132, 0.044), (0.122, 0.150, 0.047), (0.095, 0.168, 0.048)]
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
            loop = [at(0.116, 0.176, 0.002 * q), at(0.124, 0.184, 0.020 * q), at(0.128, 0.174, 0.044 * q), at(0.122, 0.156, 0.056 * q), at(0.116, 0.162, 0.036 * q), at(0.112, 0.168, 0.006 * q)]
            g.grid("lace", tube([(*p, 0.0072, 0.0052) for p in loop], 3, up=unit(at(0.04, 0.09, 0) - at(0, 0, 0))), hold, like="bow")

    g.both(one)


def sculpt(lod):
    g = Body(lod)
    head(g)
    hair(g)
    shirt(g)
    sleeve(g)
    arms(g)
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
