"""Young man in the olive polo, cuffed dark jeans and running shoes, authored from nothing on the rest joints of his rig.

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
RIG = json.loads((ROOT / ".cache/assets/figures/civilian-adult-m.lod0.json").read_text())["bones"]
NAMES = [b["name"] for b in RIG]
J = {b["name"]: np.array(b["point"], float) for b in RIG}
TILT = 0.5
NECK = J["head"]
C, S = np.cos(TILT), np.sin(TILT)
# Eyes and mouth in the head frame: height, half spacing, half sizes. The living-face shader draws its lids here.
EYE_V, EYE_W, EYE_RW, EYE_RV = 0.124, 0.049, 0.0275, 0.0350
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

    def grid(self, part, rings, weights, closed=True, caps=(False, False), out=None, local=None, role=-7, normal=None, like=None):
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
    return MOUTH_V - 0.008 + 0.013 * np.minimum(np.abs(np.asarray(w) / MOUTH_W), 1.4) ** 2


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
    lift = 0.030 * np.exp(-((a / 0.0155) ** 2) - ((v - 0.088) / 0.0145) ** 2) + 0.006 * bump(0, 0.104, 0.011, 0.016) + 0.005 * bump(0.012, 0.084, 0.008, 0.008)
    lift -= 0.006 * np.exp(-((e / 1.2) ** 4))
    lift += 0.007 * np.sqrt(np.clip(1 - e**2, 0, 1))
    lift += 0.009 * bump(0.066, 0.068, 0.030, 0.024)
    line = v - smile(w)
    lips = np.exp(-((a / (MOUTH_W * 0.75)) ** 4))
    lift += 0.0026 * lips * (np.exp(-(((line - 0.007) / 0.006) ** 2)) + 1.2 * np.exp(-(((line + 0.007) / 0.006) ** 2)))
    lift -= 0.005 * bump(MOUTH_W, MOUTH_V + 0.006, 0.007, 0.008)
    lift += 0.006 * bump(0, 0.019, 0.030, 0.014)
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
    g.grid("neck", tube(neck, 10), rigid("head"), role=-1)
    g.both(lambda side: ear(g, side))


EAR = np.array([-0.026, 0.084, 0.124])


def ear(g, side):
    """A shell with a rolled rim, turned a little to the front."""
    out = unit(np.array([0.42, 0.0, 0.91]))
    ahead, up = np.array([out[2], 0, -out[0]]), np.array([0.0, 1.0, 0.0])
    a = np.arange(8) * 2 * np.pi / 8
    egg = lambda k, dx=0.0: (np.cos(a) * (0.0415 + 0.006 * np.sin(a)) * k + dx)[:, None] * ahead + (np.sin(a) * 0.056 * k)[:, None] * up + np.sin(a)[:, None] * -0.010 * ahead
    back = -0.5 * step(-0.3, 1.0, np.cos(a))
    rows = [EAR + egg(0.72) - out * 0.018, EAR + egg(1.0) + out * (0.022 + 0.018 * back)[:, None], EAR + egg(0.86) + out * (0.030 + 0.020 * back)[:, None], EAR + egg(0.58, 0.003) + out * (0.014 + 0.004 * back)[:, None]]
    u, v = np.meshgrid(a, np.linspace(0, 0.9, 4))
    local = np.column_stack([u.ravel(), v.ravel()])
    g.grid("ear", from_head(np.array(rows) * [1, 1, side]), rigid("head"), caps=(False, True), local=local, role=-1, out=from_head(np.repeat(((EAR - out * 0.05) * [1, 1, side])[None], 33, 0)))


# Mass of the hair under the locks: centre and radii (front, back, up, down, side).
HAIR_U, HAIR_V = -0.018, 0.190
FRONT, BACK, UP, DOWN, WIDE = 0.166, 0.162, 0.142, 0.215, 0.148


def rim_v(turn):
    """The lower edge: a fringe over the brows, round the ear, down to the nape."""
    a = np.degrees(np.abs((turn + np.pi) % (2 * np.pi) - np.pi))
    return np.interp(a, [0, 25, 45, 60, 74, 98, 112, 135, 180], [0.190, 0.184, 0.170, 0.135, 0.112, 0.118, 0.060, 0.010, 0.004])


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
PICTURE = (2.1275, 165, 129)
_camera = camera()


def lock(g, path, width, shade, n=5, steps=8, flat=0.60):
    """A combed lock through head-frame points, thick near its root and running out into a point. Locks of one
    build share their paint; `shade` 1 is the under layer."""
    p = np.asarray(path, float)
    # Evenly along a round curve, a little closer where it flicks up.
    far = np.concatenate([[0], np.cumsum(np.linalg.norm(np.diff(p, axis=0), axis=1) ** 0.5)])
    p = CubicSpline(far / far[-1], p)(np.linspace(0, 1, steps))
    t = np.linspace(0, 1, steps)
    size = width * np.interp(t, [0, 0.20, 0.45, 0.75, 1], [0.55, 0.98, 1.0, 0.72, 0.04])
    out = unit(p - [HAIR_U, HAIR_V - 0.03, 0])
    q = np.column_stack([from_head(p), size, size * flat])
    ups = from_head(out) - from_head(np.zeros(3))
    rings = tube(q, n, up=ups)
    around = np.arange(n) / n
    local = np.column_stack([np.tile(around, steps) + 2 * shade, np.repeat(t, n)])
    g.grid("lock", rings, rigid("head"), local=local, like=("lock", n, steps, shade))


# Locks as the picture shows them: pixels along the lock, and how far they stand off the mass; half width; sides; steps.
LOCKS = [
    # the big roll over the crown and the horn that hooks round it
    ([(478, 196, 0.000), (530, 170, 0.034), (584, 176, 0.046), (602, 212, 0.050), (570, 236, 0.048), (520, 226, 0.030)], 0.056, 5, 8),
    ([(606, 206, 0.020), (580, 243, 0.052), (528, 248, 0.058), (480, 226, 0.052), (452, 196, 0.044), (447, 158, 0.056)], 0.040, 5, 8),
    # spikes along the top
    ([(596, 196, 0.004), (590, 162, 0.024), (572, 131, 0.040), (536, 105, 0.056)], 0.036, 5, 7),
    ([(540, 188, 0.000), (528, 154, 0.020), (516, 134, 0.032), (497, 117, 0.040)], 0.030, 4, 6),
    ([(602, 214, 0.006), (624, 194, 0.026), (637, 172, 0.034), (633, 142, 0.044)], 0.028, 5, 7),
    ([(462, 212, 0.004), (440, 188, 0.028), (424, 168, 0.036), (430, 137, 0.044)], 0.030, 5, 7),
    ([(446, 230, 0.004), (390, 206, 0.030), (350, 192, 0.040), (347, 153, 0.050)], 0.036, 5, 8),
    # fringe swept over the brow
    ([(618, 226, 0.014), (592, 266, 0.034), (538, 292, 0.036), (484, 292, 0.034), (458, 264, 0.040)], 0.032, 5, 8),
    ([(520, 250, 0.010), (474, 262, 0.030), (448, 292, 0.032), (446, 332, 0.022)], 0.031, 5, 7),
    ([(470, 214, 0.012), (416, 238, 0.036), (398, 288, 0.040), (420, 342, 0.036)], 0.036, 5, 8),
    ([(420, 214, 0.012), (366, 226, 0.036), (344, 268, 0.042), (362, 312, 0.042), (392, 306, 0.052)], 0.034, 5, 8),
    # in front of the ear
    ([(422, 292, 0.006), (404, 336, 0.022), (408, 374, 0.014), (424, 410, 0.002)], 0.025, 5, 7),
    # behind it, tips flicked back
    ([(372, 208, 0.006), (326, 206, 0.026), (300, 226, 0.034), (292, 214, 0.046)], 0.030, 4, 7),
    ([(368, 256, 0.004), (318, 262, 0.028), (280, 296, 0.044), (254, 270, 0.056)], 0.035, 5, 8),
    ([(364, 298, 0.004), (324, 310, 0.026), (292, 336, 0.040), (274, 316, 0.050)], 0.030, 5, 7),
    ([(352, 330, 0.004), (326, 346, 0.022), (308, 374, 0.026), (294, 352, 0.036)], 0.026, 4, 6),
    # over his left temple
    ([(598, 206, 0.010), (644, 216, 0.034), (674, 254, 0.040), (666, 300, 0.036), (640, 326, 0.034)], 0.048, 5, 8),
    ([(606, 252, 0.008), (636, 274, 0.028), (634, 316, 0.024), (612, 350, 0.014)], 0.028, 5, 7),
]


def rows_behind():
    """The rest by bearing, height and stand-off: overlapping rows from the crown round the back to the nape,
    each lock swept a little to one side with its tip flicked up. Path, half width, layer."""
    out = []
    dice = np.random.default_rng(7)
    for first, last, count, heights, offs, sweep, width, shade in (
        # nape, under and middle rows, then the crown
        (-114, -216, 7, (0.110, 0.064, 0.026, 0.004), (-0.012, 0.012, 0.016, 0.034), 10, 0.032, 1),
        (-98, -222, 6, (0.180, 0.128, 0.076, 0.066), (-0.012, 0.018, 0.026, 0.050), 14, 0.038, 0),
        (-78, -236, 7, (0.262, 0.205, 0.146, 0.142), (-0.012, 0.022, 0.032, 0.060), 15, 0.041, 0),
        (-66, -250, 6, (0.322, 0.282, 0.226, 0.236), (-0.014, 0.020, 0.036, 0.080), 17, 0.049, 0),
    ):
        for turn in np.linspace(first, last, count):
            turn, lift = turn + dice.uniform(-4, 4), dice.uniform(-0.008, 0.008)
            path = [(turn - sweep * k, v + lift, o) for k, v, o in zip((0, 0.45, 1.0, 1.75), heights, offs)]
            out.append((path, width * dice.uniform(0.92, 1.10), shade))
    # in front of his left ear
    out += [([(-60, 0.225, -0.012), (-68, 0.180, 0.022), (-68, 0.134, 0.020), (-60, 0.094, 0.004)], 0.036, 0), ([(-74, 0.200, -0.012), (-82, 0.160, 0.018), (-84, 0.128, 0.018), (-92, 0.112, 0.034)], 0.034, 0)]
    # the whorl round the crown
    for a, size in ((8, 0.046), (-66, 0.048), (-138, 0.048), (148, 0.048), (80, 0.044)):
        out.append(([(a, 0.330, -0.016), (a - 34, 0.326, 0.006), (a - 58, 0.308, 0.026), (a - 72, 0.316, 0.078)], size, 0))
    return out


BEHIND = rows_behind()


def hair(g):
    inside = from_head([HAIR_U, HAIR_V, 0])
    if g.lod:
        n = 14 if g.lod == 1 else 8
        t = np.arange(n) * 2 * np.pi / n + 0.2
        zig = (-1.0) ** np.arange(n)
        rows = [shell_at(t, np.full(n, k), off + amp * zig * (-1) ** i) for i, (k, off, amp) in enumerate(((0, 0.014, 0.006), (0.34, 0.040, 0.014), (0.74, 0.030, 0.012)))]
        rows[0][:, 1] -= 0.007 * zig * (np.cos(t) < 0.75)
        g.grid("hair", from_head(rows), rigid("head"), caps=(False, True), out=inside)
        if g.lod == 1:
            for i in (2, 3, 4, 6, 13):
                spike(g, LOCKS[i], None)
        else:
            for i in (2, 6, 13):
                spike(g, LOCKS[i], None)
        return
    n = 16
    t = np.arange(n) * 2 * np.pi / n
    ks = (0, 0.40, 0.75, 0.97)
    rows = [shell_at(t, np.zeros(n), -0.036) + [0, 0.010, 0]] + [shell_at(t, np.full(n, k)) for k in ks]
    local = np.column_stack([np.tile(t, len(rows)), np.repeat([-0.1, *ks], n)])
    g.grid("hair", from_head(rows), rigid("head"), caps=(False, True), out=inside, local=np.vstack([local]))
    for path, width, *_ in LOCKS:
        lock(g, [seen(*p) for p in path], width, 0, 5, 7)
    for path, width, shade in BEHIND:
        lock(g, [on_hair(*p)[0] for p in path], width, shade, 3, 6)


def spike(g, row, place):
    """What a lock leaves at a distance: a three-sided horn."""
    p = np.array([place(*q)[0] if place else seen(*q) for q in row[0]])
    p = p[[0, len(p) // 2, -1]]
    w = row[1] * np.array([0.9, 1.15, 0.05])
    out = unit(p - [HAIR_U, HAIR_V, 0])
    side = unit(np.cross(p[2] - p[0], out[1]))
    if g.lod == 2:
        points = np.array([p[0] - side * w[1], p[0] + side * w[1], p[1] + out[1] * w[1] * 0.7, p[2]])
        g.add("hair", from_head(points), [(0, 2, 3), (2, 1, 3), (0, 1, 2)], rigid("head"), out=from_head(p.mean(0) - out[1] * 0.02))
        return
    points = np.array([p[0] - side * w[0], p[0] + side * w[0], p[1] - side * w[1], p[1] + out[1] * w[1] * 0.75, p[1] + side * w[1], p[2]])
    g.add("hair", from_head(points), [(0, 3, 2), (0, 1, 3), (1, 4, 3), (2, 3, 5), (3, 4, 5)], rigid("head"), out=from_head(p.mean(0) - out[1] * 0.02))


# ---------------------------------------------------------------- trunk
TRUNK = [
    # y, half width, front, back
    (0.632, 0.168, 0.146, -0.138), (0.642, 0.173, 0.151, -0.143), (0.668, 0.172, 0.150, -0.142), (0.680, 0.165, 0.144, -0.136), (0.710, 0.167, 0.144, -0.136), (0.760, 0.152, 0.124, -0.127),
    (0.820, 0.147, 0.114, -0.125), (0.890, 0.159, 0.114, -0.130), (0.950, 0.174, 0.114, -0.134), (1.000, 0.180, 0.106, -0.130), (1.045, 0.170, 0.092, -0.118), (1.078, 0.134, 0.078, -0.100), (1.098, 0.092, 0.068, -0.082),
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
    return 0.006 * np.sin(t * 3 + y * 46) * low + 0.004 * np.sin(t * 5 - y * 60) * low


# The collar from the middle of the back round to the throat: inside, fold and outer edge.
COLLAR = [
    [(-0.062, 1.080, 0.0), (-0.042, 1.080, 0.050), (0.014, 1.066, 0.062), (0.058, 1.050, 0.040), (0.086, 1.020, 0.008)],
    [(-0.090, 1.128, 0.0), (-0.058, 1.128, 0.070), (0.014, 1.112, 0.086), (0.068, 1.080, 0.056), (0.100, 1.036, 0.013)],
    [(-0.112, 1.114, 0.0), (-0.078, 1.114, 0.092), (0.016, 1.094, 0.112), (0.083, 1.056, 0.086), (0.113, 1.016, 0.044)],
    [(-0.134, 1.066, 0.0), (-0.098, 1.066, 0.110), (0.016, 1.050, 0.140), (0.090, 1.024, 0.112), (0.115, 0.984, 0.078)],
]


def shirt(g):
    n = [20, 9, 7][g.lod]
    t = np.arange(n) * 2 * np.pi / n
    ys = [[0.640, 0.668, 0.680, 0.710, 0.750, 0.810, 0.920, 1.000, 1.045, 1.078, 1.098], [0.640, 0.80, 0.97, 1.085], [0.64, 0.95, 1.08]][g.lod]
    rows = []
    for y in ys:
        r = trunk_at(t, np.full(n, float(y)))
        if g.lod == 0:
            soft = shirt_fold(t, y)
            r[:, 0] += soft * np.cos(t)
            r[:, 2] += soft * np.sin(t)
        rows.append(r)
    u, v = np.meshgrid(t, ys)
    g.grid("shirt", rows, trunk_weights, caps=(False, g.lod > 0), out=np.array([0.02, 0.86, 0]), local=np.column_stack([u.ravel(), v.ravel()]))
    # The white shirt under it shows below the hem.
    m = 14
    if g.lod:
        if g.lod == 1:
            s = np.array([-1.0, -0.6, 0, 0.6, 1.0])
            rows = [collar_row(1, s) + [0.014, 0.006, 0], collar_row(3, s) * [1.12, 1, 1.05] + [0.012, 0.004, 0]]
            g.grid("collar", rows, rigid("torso"), closed=False, out=np.tile([[0.0, 1.0, 0]], (10, 1)))
        return
    a = np.arange(m) * 2 * np.pi / m
    g.grid("tee", [trunk_at(a, np.full(m, y), off) - [0, d, 0] for y, off, d in ((0.660, -0.006, 0.0), (0.636, -0.002, 0.024), (0.636, -0.012, 0.022))], trunk_weights, out=np.tile([[0.01, 0.66, 0]], (3 * m, 1)))
    m = 10
    a = np.arange(m) * 2 * np.pi / m
    band = [(0.077, 0.070, 1.076), (0.067, 0.062, 1.092), (0.055, 0.053, 1.070)]
    g.grid("tee", [np.column_stack([np.cos(a) * d + 0.004, y - 0.022 * np.cos(a), np.sin(a) * w]) for w, d, y in band], rigid("torso"), out=np.tile([[0, 1.0, 0]], (3 * m, 1)))
    # What is left when the head comes off.
    a = np.arange(8) * 2 * np.pi / 8
    g.grid("plug", [np.column_stack([np.cos(a) * d, y - 0.012 * np.cos(a), np.sin(a) * w]) for w, d, y in ((0.072, 0.070, 1.052), (0.056, 0.055, 1.066), (0.040, 0.040, 1.078))], rigid("torso"), caps=(False, True), out=[0, 0.9, 0])
    s = np.linspace(-1, 1, 13)
    rows = [collar_row(k, s) for k in range(4)]
    under = rows[3] * [0.985, 1, 0.985] - [0, 0.005, 0]
    u, v = np.meshgrid(s, np.linspace(0, 1, 5))
    core = [collar_row(1, s) * [0.8, 0, 0.8] + [0, y, 0] for y in (1.20, 1.04, 1.0, 1.0, 1.2)]
    g.grid("collar", [*rows, under], rigid("torso"), closed=False, out=np.concatenate([rows[0] * [2, 1, 2], *core[1:4], under + [0, 0.05, 0]]), local=np.column_stack([u.ravel(), v.ravel()]))
    # Placket, buttons and pocket stand on the cloth.
    raised(g, "placket", 0.000, 0.021, [0.866, 0.920, 0.970, 1.030], 0.0055)
    raised(g, "pocket", -0.074, 0.036, [0.868, 0.885, 0.955, 0.962], 0.0065, point=0.013)
    for y in (0.976, 0.918):
        a = np.arange(8) * 2 * np.pi / 8
        ring = lambda r, off: on_shirt(0.001 + np.cos(a) * r, y + np.sin(a) * r, off)
        g.grid("button", [ring(0.0135, 0.004), ring(0.0128, 0.0110)], rigid("torso"), caps=(False, True), out=on_shirt(0.0, y, -0.01))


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
def sleeve(g):
    n = [12, 5, 5][g.lod]

    def one(side):
        k = side_of(side)
        # height across the arm, then depth
        path = [(-0.014, 1.010, 0.098, 0.050, 0.072), (-0.022, 1.006, 0.139, 0.060, 0.086), (-0.032, 0.988, 0.169, 0.066, 0.094), (-0.041, 0.952, 0.196, 0.074, 0.096),
                (-0.045, 0.922, 0.219, 0.081, 0.092), (-0.045, 0.915, 0.222, 0.086, 0.097), (-0.045, 0.888, 0.232, 0.087, 0.098), (-0.045, 0.882, 0.234, 0.079, 0.090)]
        tee = [(-0.045, 0.900, 0.227, 0.074, 0.084), (-0.041, 0.850, 0.253, 0.0860, 0.0950), (-0.041, 0.848, 0.253, 0.0770, 0.0850), (-0.043, 0.884, 0.240, 0.0500, 0.0540)]
        if g.lod:
            path = [path[i] for i in ((0, 3, 6) if g.lod == 1 else (0, 6))]
        rings = tube(path, n)
        if g.lod == 0:
            a = np.arange(n) * 2 * np.pi / n
            for i in (2, 3):
                rings[i] += (0.004 * np.sin(a * 3 + i * 1.8))[:, None] * unit(rings[i] - np.array(path[i][:3]))
        hold = lambda points: [between("torso", "arm" + k, step(0.110, 0.215, abs(p[2]) + 0.30 * (1.05 - p[1]))) for p in points]
        u, v = np.meshgrid(np.arange(n) / n, np.linspace(0, 1, len(path)))
        g.grid("sleeve", rings * [1, 1, side], hold, caps=(False, g.lod > 0), local=np.column_stack([u.ravel(), v.ravel()]))
        if g.lod == 0:
            g.grid("tee", tube(tee, n) * [1, 1, side], hold, out=np.vstack([np.repeat(np.array([q[:3] for q in tee[:3]]) * [1, 1, side], n, 0), np.repeat([[-0.045, 1.05, 0.19 * side]], n, 0)]))

    g.both(one)


# The right hand: the way the fingers point and the way the thumb points.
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
                    out.append(between("arm" + k, "foreArm" + k, step(0.900, 0.795, p[1])))
                else:
                    out.append(between("foreArm" + k, "hand" + k, step(0.665, 0.610, p[1])))
            return out

        mirror = np.array([1, 1, side])
        if g.lod:
            if g.lod == 1:
                path = [(-0.044, 0.930, 0.224, 0.050, 0.050), (-0.006, 0.800, 0.286, 0.054, 0.052), (*WRIST, 0.036, 0.036), (*hand_at(0.075), 0.052, 0.024), (*hand_at(0.185, -0.004, -0.018), 0.026, 0.014)]
            else:
                path = [(-0.044, 0.930, 0.224, 0.050, 0.050), (*hand_at(-0.02), 0.042, 0.040), (*hand_at(0.180), 0.034, 0.018)]
            g.grid("arm", tube(path, 5 if g.lod == 1 else 4, up=HAND_B) * mirror, weights, caps=(False, True), role=-1)
            r = 0.020 if g.lod == 1 else 0.024
            g.grid("arm", tube([(*hand_at(0.030, 0.026), r, r), (*hand_at(0.100, 0.076, -0.010), r * 0.7, r * 0.6)], 3, up=HAND_B) * mirror, rigid("hand" + k), caps=(False, True), role=-1)
            return
        path = [(-0.044, 0.950, 0.212, 0.050, 0.054), (-0.038, 0.884, 0.243, 0.0550, 0.060), (-0.025, 0.838, 0.265, 0.0600, 0.065), (-0.010, 0.795, 0.281, 0.0620, 0.065), (0.004, 0.745, 0.293, 0.0555, 0.058), (0.010, 0.695, 0.296, 0.0470, 0.048), (*WRIST, 0.0390, 0.040),
                (*hand_at(0.044, 0.001), 0.0500, 0.0300), (*hand_at(0.076, 0.000), 0.0480, 0.0150)]
        ups = np.array([[0.3, 0.0, 0.95]] * 4 + [[0.45, 0, 0.9], [0.6, 0, 0.8]] + [HAND_B] * 3)
        g.grid("arm", tube(path, 9, up=ups) * mirror, weights, caps=(True, True), role=-1)
        for i, (a, long, fan) in enumerate(((0.0370, 1.00, 0.12), (0.0130, 1.12, 0.03), (-0.0120, 1.08, -0.07), (-0.0350, 0.90, -0.18))):
            way = unit(HAND_D + HAND_T * fan)
            at, ang, p = hand_at(0.052, a * 0.96, 0.005), 0.02, []
            r = 0.0160 - 0.0016 * (i == 3)
            for length, turn, w in ((0.0, 0.0, 1.0), (0.040, 0.16, 1.06), (0.036, 0.30, 1.0), (0.028, 0.26, 0.96), (0.013, 0.10, 0.70)):
                ang += turn * (1 + 0.12 * i)
                at = at + (way * np.cos(ang) - HAND_B * np.sin(ang)) * length * long
                p.append((*at, r * w, r * w))
            g.grid("finger", tube(p, 5, up=HAND_B) * mirror, rigid("hand" + k), caps=(False, True), role=-1, like="finger")
        p = [(*hand_at(0.006, 0.014, -0.004), 0.0230, 0.0250), (*hand_at(0.038, 0.042, -0.009), 0.0215, 0.0215), (*hand_at(0.066, 0.064, -0.015), 0.0185, 0.0185), (*hand_at(0.092, 0.074, -0.023), 0.0180, 0.0168), (*hand_at(0.107, 0.076, -0.029), 0.0125, 0.0115)]
        g.grid("finger", tube(p, 5, up=HAND_B) * mirror, rigid("hand" + k), caps=(False, True), role=-1)

        # What is left when the hand or the forearm comes off: a wound inside the limb.
        for at, way, r, hold in ((WRIST, HAND_D, 0.034, "foreArm"), (J["foreArmR"], np.array([0.12, -0.86, 0.42]), 0.040, "arm")):
            wound(g, at * mirror, unit(way) * mirror, r, rigid(hold + k))

    g.both(one)


def wound(g, at, way, r, hold):
    a = np.arange(6) * 2 * np.pi / 6
    one = unit(np.cross(way, [1.0, 0.1, 0.0]))
    disc = at + (np.cos(a) * r)[:, None] * one + (np.sin(a) * r)[:, None] * np.cross(way, one)
    g.add("wound", np.vstack([disc, at + way * r * 0.18]), [(i, (i + 1) % 6, 6) for i in range(6)], hold, np.vstack([np.column_stack([np.cos(a), np.sin(a)]), [[0, 0]]]), out=at - way, like="wound")


def watch(g):
    """On the left wrist, its face to the outside."""
    if g.lod == 2:
        return
    mid, way = np.array([0.014, 0.660, -0.297]), unit(np.array([0.03, -1.0, -0.02]))
    n = 10 if g.lod == 0 else 5
    ring = lambda t, r: tube([(*(mid + way * t), r, r), (*(mid + way * (t + 0.01)), r, r)], n, up=(0.5, 0, -0.86))[0]
    rows = [ring(-0.018, 0.040), ring(-0.017, 0.0465), ring(0.017, 0.0455), ring(0.018, 0.038)] if g.lod == 0 else [ring(-0.018, 0.047), ring(0.018, 0.046)]
    hold = rigid("foreArmL")
    g.grid("strap", rows, hold, out=np.repeat([mid + way * (0 if g.lod else t) for t in (-0.010, 0, 0, 0.010)][: len(rows)], n, 0))
    out = unit(np.array([0.50, 0.03, -0.86]))
    side = unit(np.cross(way, out))
    m = 10 if g.lod == 0 else 5
    a = np.arange(m) * 2 * np.pi / m
    disc = lambda r, o: mid + out * o + (np.cos(a) * r)[:, None] * way + (np.sin(a) * r)[:, None] * side
    g.grid("watch", [disc(0.029, 0.040), disc(0.030, 0.054), disc(0.0235, 0.0565)] if g.lod == 0 else [disc(0.029, 0.044), disc(0.027, 0.056)], hold, caps=(False, True), out=mid)


LEG = [
    # y, x, z, half across, half deep
    (0.630, 0.004, 0.080, 0.074, 0.100), (0.585, 0.008, 0.085, 0.081, 0.106), (0.535, 0.010, 0.086, 0.0800, 0.099), (0.485, 0.010, 0.087, 0.0770, 0.092), (0.435, 0.004, 0.088, 0.0750, 0.087),
    (0.385, -0.003, 0.091, 0.0735, 0.085), (0.330, -0.014, 0.095, 0.0750, 0.086), (0.298, -0.020, 0.097, 0.0785, 0.090), (0.272, -0.023, 0.099, 0.0775, 0.090), (0.248, -0.025, 0.100, 0.0720, 0.084),
]


def leg_weights(p, k):
    if p[1] > 0.47:
        return between("hip", "leg" + k, step(0.625, 0.515, p[1]))
    if p[1] > 0.27:
        return between("leg" + k, "shin" + k, step(0.462, 0.334, p[1]))
    return between("shin" + k, "foot" + k, 0.35 * step(0.27, 0.20, p[1]))


def crease(t, y):
    """Cloth bunched at the knee and over the cuff."""
    return 0.0075 * np.sin(y * 150 + 1.6 * np.sin(t + 0.6)) * step(0.38, 0.32, y) + 0.0035 * np.sin(y * 95 + 1.4 * np.sin(t * 2)) * step(0.50, 0.44, y) * step(0.33, 0.37, y)


def legs(g):
    n = [12, 6, 5][g.lod]
    t = np.arange(n) * 2 * np.pi / n
    ring = lambda y, x, z, w, d: np.column_stack([x + spow(np.cos(t), 0.92) * d, np.full(n, y), z + spow(np.sin(t), 0.92) * w])

    def one(side):
        k = side_of(side)
        mirror = [1, 1, side]
        hold = lambda points: [leg_weights(p, k) for p in points]
        rows = LEG if g.lod == 0 else [LEG[i] for i in (0, 4, 9)] if g.lod == 1 else [LEG[0], (0.262, -0.023, 0.099, 0.081, 0.092), (0.150, -0.020, 0.115, 0.076, 0.088)]
        rings = [ring(*r) for r in rows]
        if g.lod == 0:
            for q, row in zip(rings, rows):
                q[:, [0, 2]] += crease(t, row[0])[:, None] * np.column_stack([np.cos(t), np.sin(t)])
                # The inside of the thighs stays on its own side.
                q[:, 2] = np.maximum(q[:, 2], 0.004)
        axis = np.repeat([[r[1], r[0], r[2]] for r in rows], n, 0) * mirror
        u, v = np.meshgrid(t, [r[0] for r in rows])
        g.grid("leg", np.array(rings) * mirror, hold, out=axis, local=np.column_stack([u.ravel(), v.ravel()]))
        cuff = [(0.258, -0.024, 0.099, 0.0865, 0.098), (0.226, -0.025, 0.101, 0.0890, 0.100), (0.194, -0.025, 0.103, 0.0860, 0.097), (0.206, -0.022, 0.105, 0.0560, 0.064)]
        cuff = cuff if g.lod == 0 else [cuff[i] for i in ((0, 2) if g.lod == 1 else ())]
        if cuff:
            low = lambda points: [between("shin" + k, "foot" + k, 0.35 * step(0.27, 0.20, p[1])) for p in points]
            core = np.repeat([[c[1], 0.226, c[2]] if i < 3 else [c[1] * 1, 0.10, c[2]] for i, c in enumerate(cuff)], n, 0) * mirror
            u, v = np.meshgrid(t, [c[0] for c in cuff])
            v[-1] = 0.0 if g.lod == 0 else v[-1]
            g.grid("cuff", np.array([ring(*c) for c in cuff]) * mirror, low, out=core, local=np.column_stack([u.ravel(), v.ravel()]))
        if g.lod == 0:
            m = 6
            wound(g, np.array([-0.004, J["shinR"][1], 0.089]) * mirror, np.array([0.0, -1.0, 0.0]), 0.066, rigid("leg" + k))
            g.grid("sock", tube([(-0.014, 0.240, 0.106, 0.052, 0.060), (-0.004, 0.150, 0.132, 0.050, 0.060)], m) * mirror, lambda points: [between("shin" + k, "foot" + k, step(0.235, 0.170, p[1])) for p in points])

    g.both(one)
    # Seat and fly between them.
    n = [12, 7, 6][g.lod]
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
    n = [14, 7, 5][g.lod]
    t = np.arange(n) * 2 * np.pi / n

    def one(side):
        k = side_of(side)
        ring = lambda *r: shoe_ring(t, *r, side=side)
        core = shoe_point(np.array(0.04), 0.03, np.array(0.0), side)
        hold = rigid("foot" + k)
        if g.lod:
            rows = [ring(0.0, HEEL, TOE, 0.074), ring(0.092, HEEL + 0.004, TOE - 0.012, 0.072), ring(0.205, -0.090, 0.080, 0.054)]
            g.grid("upper", rows if g.lod == 1 else [rows[0], ring(0.165, HEEL, TOE - 0.09, 0.060)], hold, caps=(True, True), out=core)
            return
        # The sole curls up at the toe and stands out under the heel.
        g.grid("sole", [ring(0.0, HEEL + 0.008, TOE - 0.022, 0.072), ring(0.006, HEEL, TOE - 0.006, 0.081), ring(0.032, HEEL - 0.004, TOE + 0.003, 0.084, 0.010), ring(0.050, HEEL + 0.002, TOE - 0.002, 0.080, 0.012)], hold, caps=(True, False), out=core)
        upper = [ring(0.044, HEEL + 0.006, TOE - 0.008, 0.076, 0.012), ring(0.086, HEEL + 0.002, TOE - 0.005, 0.080, 0.006), ring(0.122, HEEL + 0.002, TOE - 0.026, 0.075), ring(0.146, HEEL + 0.006, 0.142, 0.067), ring(0.168, HEEL + 0.008, 0.100, 0.060), ring(0.194, HEEL + 0.004, 0.070, 0.061), ring(0.188, HEEL + 0.024, 0.040, 0.044)]
        g.grid("upper", upper, hold, caps=(False, True), out=shoe_point(np.array(-0.02), 0.08, np.array(0.0), side))
        at = lambda a, h, w: shoe_point(np.array(float(a)), float(h), np.array(float(w)), side)
        # Padded tongue standing up in front of the ankle.
        rows = [[at(x - 0.012 * abs(q), h - 0.006 * abs(q), q * w) for q in (-1, -0.5, 0.5, 1)] for x, h, w in ((0.118, 0.148, 0.034), (0.084, 0.200, 0.040), (0.078, 0.232, 0.038))]
        shift = lambda row, d: [p - (at(d, 0, 0) - at(0, 0, 0)) for p in row]
        g.grid("tongue", rows + [shift(rows[-1], 0.018), shift(rows[1], 0.024)], hold, closed=False, out=np.repeat([at(0.044, 0.18, 0)], 20, 0))
        # Laces: bars over the tongue and a bow.
        for x, h, w in ((0.158, 0.148, 0.043), (0.131, 0.166, 0.044), (0.106, 0.186, 0.044)):
            path = [(*at(x - 0.020, h - 0.020, -w * 1.10), 0.0095, 0.0080), (*at(x, h + 0.003, 0.0), 0.0105, 0.0085), (*at(x - 0.020, h - 0.020, w * 1.10), 0.0095, 0.0080)]
            g.grid("lace", tube(path, 4, up=(0.5, 1, 0)), hold, like="lace")
        for q in (-1, 1):
            path = [(*at(0.100, 0.202, 0), 0.0080, 0.0080), (*at(0.112, 0.208, q * 0.026), 0.0135, 0.0085), (*at(0.110, 0.190, q * 0.048), 0.0135, 0.0085), (*at(0.106, 0.166, q * 0.054), 0.0080, 0.0065)]
            g.grid("lace", tube(path, 4, up=(1, 0.3, 0)), hold, caps=(False, True))
        g.grid("lace", tube([(*at(0.092, 0.206, 0), 0.010, 0.011), (*at(0.117, 0.208, 0), 0.0085, 0.0095)], 4, up=(0, 1, 0)), hold, caps=(False, True))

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
    n[lock] = unit(0.62 * n[lock] + 0.70 * (from_head(away) - from_head(np.zeros(3))))
    return n


if __name__ == "__main__":
    for lod in range(3):
        b = sculpt(lod)
        names, count = np.unique(b.part[b.f[:, 0]], return_counts=True)
        print(lod, len(b.f), dict(zip(names.tolist(), count.tolist())), b.v.min(0).round(3), b.v.max(0).round(3))
