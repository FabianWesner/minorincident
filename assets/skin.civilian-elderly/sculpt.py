"""Old man in the purple beret, argyle slipover, rolled sleeves and lace-up boots, authored from nothing on the
rest joints of his rig.

Game metres: x forward, y up, z to his right. Every piece is its own sheet with its own weights. The head is drawn
in its own frame (forward, up, side from the neck joint) and tipped up by TILT, as the rig carries it. Whatever
is the same on both sides is built for the right one and repeated on the left, which shares its paint.
`sculpt(lod)` returns the Body. The tools for sheets, tubes and rows are those of the young man in the polo.
"""

import json
from pathlib import Path

import numpy as np
from scipy.interpolate import CubicSpline, PchipInterpolator
from scipy.spatial import Delaunay, cKDTree

HERE = Path(__file__).resolve().parent
ROOT = HERE.parents[1]
RIG = json.loads((ROOT / ".cache/assets/figures/civilian-elderly.lod0.json").read_text())["bones"]
NAMES = [b["name"] for b in RIG]
J = {b["name"]: np.array(b["point"], float) for b in RIG}
TILT = 0.5
NECK = J["head"]
C, S = np.cos(TILT), np.sin(TILT)
# Eyes and mouth in the head frame: height, half spacing, half sizes. The living-face shader draws its lids here.
EYE_V, EYE_W, EYE_RW, EYE_RV = 0.180, 0.053, 0.0315, 0.0385
MOUTH_V, MOUTH_W = 0.098, 0.038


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


def tube(path, n, start=0.0, up=(1.0, 0.0, 0.0), power=1.0, side=1, along=None):
    """Rings along x, y, z, half width across `up`, half width along `up`. `up` may follow the path.
    A left limb winds the other way, so its palm borrows the paint of the right palm."""
    p = np.asarray(path, float)
    ups = np.broadcast_to(np.asarray(up, float), (len(p), 3))
    t = start + np.arange(n) * 2 * np.pi / n
    s, c = spow(np.sin(t), power) * side, spow(np.cos(t), power)
    out = []
    for i in range(len(p)):
        d = unit(p[min(i + 1, len(p) - 1), :3] - p[max(i - 1, 0), :3]) if along is None else along
        a = unit(ups[i] - d * (d @ ups[i]))
        b = np.cross(d, a)
        out.append(p[i, :3] + c[:, None] * a * p[i, 4] + s[:, None] * b * p[i, 3])
    return np.array(out)


def spline(rows, steps):
    p = np.asarray(rows, float)
    return PchipInterpolator(np.arange(len(p)), p, axis=0)(np.linspace(0, len(p) - 1, steps))


def side_of(side):
    return "R" if side > 0 else "L"



def camera():
    """The picture's eye and its pixel rays in the head frame, from the bench pose (paint/pose.npz)."""
    d = np.load(HERE / "paint/pose.npz")
    bone = dict(zip(d["names"], d["bones"]))["head"]
    m = np.linalg.inv(d["proj"] @ d["view"] @ bone)
    eye = to_head((np.linalg.inv(bone) @ np.append(d["eye"], 1))[:3])
    rows = []
    for x, y in ((0, 0), (900, 0), (0, 900)):
        px, py = x / PICTURE[0] + PICTURE[1], y / PICTURE[0] + PICTURE[2]
        q = m @ np.array([px / 784 * 2 - 1, 1 - py / 1069 * 2, 0.5, 1])
        q = to_head(q[:3] / q[3]) - eye
        rows.append(q / np.linalg.norm(q))
    # Rays are linear in the pixel once they share a plane across the view.
    ahead = unit(rows[0])
    rows = [q / (q @ ahead) for q in rows]
    return {"eye": eye, "fit": np.column_stack([(rows[1] - rows[0]) / 900, (rows[2] - rows[0]) / 900, rows[0]])}


# The target picture against the bench frame of 784 x 1069: scale and corner.
PICTURE = (2.1423, 174.2, 136.2)
_camera = camera()


# ---------------------------------------------------------------- head
FACE = [
    # height, half width, front, back
    (0.030, 0.054, 0.136, -0.050), (0.037, 0.086, 0.165, -0.080), (0.050, 0.115, 0.185, -0.100), (0.072, 0.137, 0.199, -0.115), (0.100, 0.148, 0.206, -0.125),
    (0.135, 0.149, 0.206, -0.130), (0.178, 0.145, 0.203, -0.130), (0.218, 0.140, 0.197, -0.130), (0.258, 0.131, 0.186, -0.130), (0.300, 0.117, 0.165, -0.120),
]
FACE_MID = 0.020


def eye_r(w, v):
    return np.hypot((np.abs(w) - EYE_W) / EYE_RW, (v - EYE_V) / EYE_RV)


def smile(w):
    """Height of the closed lips."""
    return MOUTH_V - 0.009 + 0.016 * np.minimum(np.abs(np.asarray(w) / MOUTH_W), 1.4) ** 2


def face_at(turn, v):
    """turn 0 is straight ahead, positive to his right."""
    w0, f, b = curve(FACE, v)
    s, c = np.sin(turn), np.cos(turn)
    w = spow(s, 0.90) * w0
    u = FACE_MID + np.where(c > 0, spow(c, 0.80) * (f - FACE_MID), spow(c, 0.9) * (FACE_MID - b))
    a = np.abs(w)
    ahead = step(0.0, 0.45, c)
    bump = lambda cw, cv, rw, rv: np.exp(-(((a - cw) / rw) ** 2) - ((v - cv) / rv) ** 2)
    e = eye_r(w, v)
    # A round button nose, turned up.
    lift = 0.068 * np.exp(-((a / 0.0250) ** 2.4) - (np.abs((v - 0.151) / 0.0220) ** 2.4)) + 0.008 * bump(0, 0.174, 0.013, 0.016) + 0.007 * bump(0.018, 0.142, 0.010, 0.010)
    lift -= 0.006 * np.exp(-((e / 1.2) ** 4))
    lift += 0.007 * np.sqrt(np.clip(1 - e**2, 0, 1))
    # Full cheeks beside the smile.
    lift += 0.013 * bump(0.074, 0.106, 0.034, 0.028)
    line = v - smile(w)
    lips = np.exp(-((a / (MOUTH_W * 0.75)) ** 4))
    lift += 0.0030 * lips * (np.exp(-(((line - 0.008) / 0.007) ** 2)) + 1.2 * np.exp(-(((line + 0.008) / 0.007) ** 2)))
    lift -= 0.006 * bump(MOUTH_W, MOUTH_V + 0.007, 0.008, 0.009)
    lift += 0.006 * bump(0, 0.052, 0.034, 0.015)
    lift += 0.005 * bump(0.050, 0.226, 0.038, 0.011)
    return np.stack([u + lift * ahead, v * np.ones_like(u), w], -1)


def turn_of(w, v):
    w0 = curve(FACE, v)[0]
    return np.arcsin(np.clip(spow(np.clip(w / w0, -1, 1), 1 / 0.90), -1, 1))


def head(g):
    inside = from_head([0.02, 0.15, 0])
    neck = [(-0.026, 1.030, 0, 0.074, 0.072), (-0.014, 1.080, 0, 0.066, 0.066), (0.000, 1.125, 0, 0.064, 0.066), (0.000, 1.226, 0, 0.066, 0.068)]
    if g.lod:
        turns = np.radians([-112, -66, -26, 0, 26, 66, 112] if g.lod == 1 else [-100, -45, 45, 100])
        vs = [0.028, 0.064, 0.140, 0.270] if g.lod == 1 else [0.030, 0.09, 0.27]
        rows = [face_at(turns, np.full(len(turns), v)) for v in vs]
        m = len(turns)
        points = np.vstack([np.concatenate(rows), [[0.0, 0.022, 0]]])
        faces = [q for j in range(len(vs) - 1) for i in range(m - 1) for q in ((j * m + i, j * m + i + 1, j * m + m + i + 1), (j * m + i, j * m + m + i + 1, j * m + m + i))]
        # The underside of the chin closes the throat.
        g.add("face", from_head(points), faces + [(len(points) - 1, i + 1, i) for i in range(m - 1)], rigid("head"), out=inside, role=-1)
        g.grid("neck", tube([neck[0], neck[-1]], 5 if g.lod == 1 else 4), rigid("head"), role=-1)
        g.both(lambda side: ear(g, side))
        return
    pts = []
    ring = lambda n: np.linspace(0, 2 * np.pi, n, endpoint=False)
    for side in (-1, 1):
        for n, k in ((1, 0.0), (6, 0.6), (12, 1.02), (11, 1.30)):
            pts += [(turn_of(side * (EYE_W + np.cos(a) * EYE_RW * k), EYE_V + np.sin(a) * EYE_RV * k), EYE_V + np.sin(a) * EYE_RV * k) for a in ring(n)]
    for v, ws in ((0.182, (0,)), (0.171, (0, 0.012)), (0.161, (0, 0.013, 0.0260)), (0.151, (0, 0.015, 0.029)), (0.139, (0, 0.015, 0.029)), (0.130, (0, 0.014)), (0.122, (0,))):
        pts += [(turn_of(s * w, v), v) for w in ws for s in ((1,) if w == 0 else (-1, 1))]
    for w in (0, 0.013, 0.026, 0.038):
        for d in (0.008, 0.0, -0.008, -0.017) if w < 0.038 else (0.0,):
            pts += [(turn_of(s * w, smile(w) + d), float(smile(w) + d)) for s in ((1,) if w == 0 else (-1, 1))]
    fixed = np.array(pts, float)
    for v in (0.030, 0.037, 0.048, 0.062, 0.080, 0.104, 0.135, 0.172, 0.215, 0.266):
        for t in np.radians([-150, -112, -86, -66, -52, -38, -25, -12, 0, 12, 25, 38, 52, 66, 86, 112, 150]):
            if abs(t) > 1.8 and v not in (0.030, 0.080, 0.172, 0.266):
                continue
            if np.min(np.hypot((fixed[:, 0] - t) * 0.16, fixed[:, 1] - v)) > 0.0165:
                pts.append((t, v))
    pts = np.array(pts, float)
    tri = Delaunay(pts * [0.16, 1]).simplices
    p2 = pts[tri] * [0.16, 1]
    flat = lambda m: (m[:, 1, 0] - m[:, 0, 0]) * (m[:, 2, 1] - m[:, 0, 1]) - (m[:, 1, 1] - m[:, 0, 1]) * (m[:, 2, 0] - m[:, 0, 0])
    tri = tri[np.abs(flat(p2)) > 1e-6]
    turn = flat(pts[tri]) < 0
    tri[turn] = tri[turn][:, ::-1]
    n = len(pts)
    points = np.vstack([face_at(pts[:, 0], pts[:, 1]), [[0.02, 0.022, 0]]])
    low = np.flatnonzero(pts[:, 1] < 0.0305)
    low = low[np.argsort(pts[low, 0])]
    under = [(n, low[i + 1], low[i]) for i in range(len(low) - 1)]
    g.add("face", from_head(points), np.vstack([tri, under]), rigid("head"), np.vstack([pts, [[0, 0.0]]]), out=inside, role=-1)
    g.grid("neck", tube(neck, 8), rigid("head"), role=-1)
    g.both(lambda side: ear(g, side))


EAR = np.array([-0.010, 0.118, 0.146])


def ear(g, side):
    """A shell with a rolled rim, turned a little to the front."""
    out = unit(np.array([0.52, 0.0, 0.85]))
    ahead, up = np.array([out[2], 0, -out[0]]), np.array([0.0, 1.0, 0.0])
    if g.lod:
        if g.lod == 2:
            return
        a = np.arange(5) * 2 * np.pi / 5 + 0.3
        rim = EAR + (np.cos(a) * 0.050)[:, None] * ahead + (np.sin(a) * 0.062)[:, None] * up + out * 0.022
        g.add("ear", from_head(np.vstack([rim, EAR + out * 0.010]) * [1, 1, side]), [(i, (i + 1) % 5, 5) for i in range(5)], rigid("head"), role=-1, out=from_head((EAR - out * 0.05) * [1, 1, side]))
        return
    a = np.arange(9) * 2 * np.pi / 9
    egg = lambda k, dx=0.0: (np.cos(a) * (0.0475 + 0.006 * np.sin(a)) * k + dx)[:, None] * ahead + (np.sin(a) * 0.061 * k)[:, None] * up + np.sin(a)[:, None] * -0.008 * ahead
    back = -0.5 * step(-0.3, 1.0, np.cos(a))
    rows = [EAR + egg(0.70) - out * 0.022, EAR + egg(1.0) + out * (0.022 + 0.018 * back)[:, None], EAR + egg(0.86) + out * (0.032 + 0.020 * back)[:, None], EAR + egg(0.60, 0.003) + out * (0.006 + 0.004 * back)[:, None]]
    u, v = np.meshgrid(a, np.linspace(0, 0.9, 4))
    local = np.column_stack([u.ravel(), v.ravel()])
    g.grid("ear", from_head(np.array(rows) * [1, 1, side]), rigid("head"), caps=(False, True), local=local, role=-1, out=from_head(np.repeat(((EAR - out * 0.05) * [1, 1, side])[None], 37, 0)))


# ---------------------------------------------------------------- hair under the beret
HAIR_U, HAIR_V = -0.004, 0.200
FRONT, BACK, UP, DOWN, WIDE = 0.204, 0.172, 0.150, 0.215, 0.158


def rim_v(turn):
    """The lower edge: a fringe over the brow, round the ear, down to the nape."""
    a = np.degrees(np.abs((turn + np.pi) % (2 * np.pi) - np.pi))
    return np.interp(a, [0, 25, 45, 58, 68, 82, 98, 112, 135, 180], [0.259, 0.257, 0.248, 0.215, 0.165, 0.160, 0.170, 0.085, 0.048, 0.042])


def shell_at(turn, k, off=0.0):
    """k runs 0 at the lower edge to 1 on the crown."""
    low = np.arcsin(np.clip((rim_v(turn) - HAIR_V) / np.where(rim_v(turn) > HAIR_V, UP, DOWN), -0.98, 0.98))
    a = low + (np.pi / 2 - low) * np.asarray(k, float)
    c, s = np.cos(turn), np.sin(turn)
    r = np.cos(np.clip(a, -0.8, 1.6)) ** 0.80
    return np.stack([HAIR_U + spow(c, 0.95) * (np.where(c > 0, FRONT, BACK) * r + off), HAIR_V + np.sin(a) * (np.where(np.sin(a) > 0, UP, DOWN) + off), spow(s, 0.95) * (WIDE * r + off)], -1)


def on_hair(turn, v, off=0.0):
    """A place over the mass by bearing (degrees) and height, and the way out of it."""
    a = np.radians(np.asarray(turn, float))
    v = np.asarray(v, float)
    low = np.arcsin(np.clip((v - HAIR_V) / np.where(v > HAIR_V, UP, DOWN), -0.98, 0.98))
    r = np.cos(low) ** 0.80
    c, s = np.cos(a), np.sin(a)
    out = unit(np.stack([c * r, np.sin(low) * 0.8, s * r], -1))
    return np.stack([HAIR_U + c * np.where(c > 0, FRONT, BACK) * r, v + 0 * r, s * WIDE * r], -1) + out * np.asarray(off)[..., None], out


def lock(g, path, width, shade, steps=6, whole=False, side=1):
    """A combed lock through head-frame points, thick near its root and running out into a curled point: a ridge
    between two edges, closed underneath where its back can be seen (`whole`). Locks of one build share their
    paint; `shade` 1 is the under layer."""
    p = np.asarray(path, float)
    far = np.concatenate([[0], np.cumsum(np.linalg.norm(np.diff(p, axis=0), axis=1) ** 0.5)])
    p = CubicSpline(far / far[-1], p)(np.linspace(0, 1, steps))
    t = np.linspace(0, 1, steps)
    size = width * np.interp(t, [0, 0.20, 0.45, 0.75, 1], [0.80, 1.0, 0.95, 0.60, 0.04])
    out = unit(p - [HAIR_U, HAIR_V - 0.03, 0])
    q = np.column_stack([from_head(p), size, size * 0.44])
    ups = from_head(out) - from_head(np.zeros(3))
    rings = tube(q, 3, up=ups)
    around = np.array([1 / 6, 0.5, 5 / 6])
    local = np.column_stack([np.tile(around, steps) + 2 * shade + whole, np.repeat(t, 3)])
    g.grid("lock", rings[:, [2, 0, 1]] * [1, 1, side], rigid("head"), closed=whole, local=local, like=("lock", steps, shade, whole), out=from_head(np.repeat(p - out * 0.02, 3, 0) * [1, 1, side]))


# Bearing (degrees from straight ahead), height and stand-off along each lock; half width; layer.
FRINGE = [
    # parted over his left eye: long pieces swept to the right temple, short ones to the left; the brows stay free
    ([(-16, 0.300, 0.004), (6, 0.308, 0.022), (30, 0.290, 0.028), (51, 0.244, 0.020)], 0.035, 0),
    ([(-10, 0.296, 0.004), (8, 0.296, 0.018), (24, 0.278, 0.022), (37, 0.252, 0.020)], 0.026, 0),
    ([(-14, 0.302, 0.006), (-2, 0.301, 0.024), (10, 0.280, 0.029), (18, 0.253, 0.022)], 0.022, 0),
    ([(-18, 0.300, 0.004), (-16, 0.297, 0.022), (-9, 0.274, 0.027), (2, 0.250, 0.024)], 0.022, 0),
    ([(-16, 0.302, 0.004), (-30, 0.302, 0.022), (-45, 0.280, 0.026), (-59, 0.232, 0.016)], 0.034, 0),
    ([(26, 0.290, 0.002), (42, 0.288, 0.016), (55, 0.256, 0.020), (64, 0.216, 0.014)], 0.028, 0),
    ([(-42, 0.288, 0.002), (-54, 0.280, 0.015), (-61, 0.250, 0.018), (-66, 0.214, 0.014)], 0.026, 0),
]
# Combed back over the ear; the same on both sides.
TEMPLE = [
    ([(52, 0.286, 0.002), (60, 0.262, 0.018), (74, 0.230, 0.026), (92, 0.204, 0.030)], 0.036, 0),
    ([(50, 0.262, 0.000), (60, 0.232, 0.016), (74, 0.204, 0.024), (90, 0.184, 0.032)], 0.034, 0),
    ([(66, 0.280, 0.004), (80, 0.262, 0.022), (96, 0.240, 0.030), (112, 0.214, 0.036)], 0.036, 0),
    ([(86, 0.276, 0.004), (100, 0.252, 0.022), (116, 0.222, 0.032), (129, 0.196, 0.054)], 0.036, 0),
    ([(104, 0.264, 0.000), (118, 0.228, 0.022), (132, 0.190, 0.032), (143, 0.176, 0.066)], 0.036, 0),
    # sideburn, two points in front of the ear
    ([(62, 0.200, 0.002), (66, 0.170, 0.016), (64, 0.138, 0.012), (59, 0.108, 0.004)], 0.022, 0),
    ([(66, 0.206, 0.002), (73, 0.180, 0.018), (74, 0.152, 0.016), (70, 0.118, 0.010)], 0.022, 1),
    ([(58, 0.206, 0.002), (59, 0.180, 0.010), (56, 0.158, 0.008), (52, 0.136, 0.004)], 0.018, 0),
    # behind the ear and down the nape, tips flicked out
    ([(108, 0.214, 0.000), (120, 0.182, 0.018), (132, 0.150, 0.028), (143, 0.146, 0.068)], 0.032, 1),
    ([(106, 0.180, 0.000), (118, 0.142, 0.014), (130, 0.108, 0.020), (141, 0.102, 0.060)], 0.032, 1),
    ([(108, 0.140, 0.000), (120, 0.100, 0.010), (132, 0.066, 0.014), (141, 0.056, 0.046)], 0.030, 1),
    ([(130, 0.230, 0.000), (146, 0.196, 0.022), (160, 0.158, 0.030), (170, 0.150, 0.068)], 0.036, 0),
    ([(136, 0.186, 0.000), (149, 0.144, 0.016), (162, 0.106, 0.022), (172, 0.098, 0.060)], 0.034, 0),
    ([(138, 0.136, 0.000), (149, 0.092, 0.010), (160, 0.058, 0.014), (169, 0.034, 0.028)], 0.032, 1),
    ([(160, 0.236, 0.000), (170, 0.204, 0.020), (176, 0.170, 0.026), (179, 0.146, 0.044)], 0.030, 1),
    ([(164, 0.128, 0.000), (172, 0.084, 0.010), (177, 0.050, 0.012), (178, 0.022, 0.022)], 0.028, 0),
]


def hair(g):
    inside = from_head([HAIR_U, HAIR_V, 0])
    if g.lod:
        n = 12 if g.lod == 1 else 8
        t = np.arange(n) * 2 * np.pi / n
        zig = (-1.0) ** np.arange(n)
        ks = (0, 0.42) if g.lod == 1 else (0, 0.45)
        rows = [shell_at(t, np.full(n, k), off + amp * zig * (-1) ** i) for i, (k, off, amp) in enumerate(zip(ks, (0.006, 0.024), (0.003, 0.004)))]
        rows[0][:, 1] -= 0.009 * zig * (np.cos(t) < -0.1) * (g.lod == 1)
        if g.lod == 2:
            rows[0][:, 1] = np.where(np.cos(t) > -0.1, np.maximum(rows[0][:, 1], 0.190), rows[0][:, 1])
        g.grid("hair", from_head(rows), rigid("head"), out=np.tile(inside, (2 * n, 1)))
        return
    n = 15
    t = np.arange(n) * 2 * np.pi / n
    ks = (0, 0.32, 0.62)
    rows = [shell_at(t, np.zeros(n), -0.040) + [0, 0.012, 0]] + [shell_at(t, np.full(n, k), 0.007 * (k == 0)) for k in ks]
    local = np.column_stack([np.tile(t, len(rows)), np.repeat([-0.1, *ks], n)])
    g.grid("hair", from_head(rows), rigid("head"), out=np.tile(inside, (4 * n, 1)), local=local)
    dice = np.random.default_rng(4)

    def strand(path, width, turn, side=1):
        """A thin one riding on its neighbour, its tip going its own way."""
        p = np.array(path, float)
        p += np.outer([0.5, 1.0, 1.15, 0.9], [turn, dice.uniform(-0.010, 0.012), 0.004]) + np.outer([0, 0, 0.2, 1.0], [turn * 0.7, dice.uniform(-0.006, 0.012), dice.uniform(0.004, 0.012)])
        lock(g, [on_hair(*q)[0] for q in p], width * dice.uniform(0.48, 0.62), 0, 4, side=side)

    for i, (path, width, shade) in enumerate(FRINGE):
        lock(g, [on_hair(*p)[0] for p in path], width, shade, 6)
        strand(path, width, (-1) ** i * dice.uniform(3, 8))

    def one(side):
        for i, (path, width, shade) in enumerate(TEMPLE):
            whole = path[-1][0] > 125
            lock(g, [on_hair(*p)[0] for p in path], width * 0.92, shade, 5, whole, side=side)
            if shade == 0 or i % 2:
                strand(path, width, (-1) ** i * dice.uniform(6, 10), side)

    one(1)
    one(-1)


# ---------------------------------------------------------------- beret
HAT = np.array([0.006, 0.256, 0.0])
LEAN = 0.235
# radius, height over the band, shift forward; the crown hangs over its band.
CROWN = [(0.170, -0.010, 0.0), (0.191, -0.005, 0.0), (0.187, 0.014, 0.0), (0.217, 0.010, 0.0), (0.236, 0.023, 0.0), (0.243, 0.044, 0.0), (0.238, 0.068, 0.0), (0.216, 0.098, 0.0), (0.166, 0.129, 0.0), (0.090, 0.151, 0.0)]


def hat_at(t, r, h, shift=0.0):
    """Around (0 ahead), radius, height over the band."""
    u, w = np.cos(t) * r * 1.06 + shift, np.sin(t) * r * 0.98
    # Felt that sags a little to the back.
    h = h - 0.014 * step(0.17, 0.235, r) * step(0.2, -1.0, np.cos(t)) + 0.012 * step(0.17, 0.235, r) * step(0.3, 1.0, np.cos(t))
    c, s = np.cos(LEAN), np.sin(LEAN)
    return HAT + np.stack([u * c - h * s, u * s + h * c, w], -1)


def beret(g):
    core = from_head(hat_at(np.array(0.0), 0.0, 0.055))
    n = [14, 8, 5][g.lod]
    rows = CROWN if g.lod == 0 else [CROWN[i] for i in (1, 5, 8)]
    turn = np.linspace(0, np.pi, n)

    def one(side):
        rings = []
        for r, h, d in rows:
            soft = 0.0 if g.lod else 0.003 * np.sin(turn * 5 + 1) * step(0.17, 0.22, r)
            rings.append(from_head(hat_at(turn, r, h + soft, d)) * [1, 1, side])
        u, v = np.meshgrid(turn, np.linspace(0, 1, len(rows)))
        local = np.column_stack([u.ravel(), v.ravel()])
        points = np.vstack([np.concatenate(rings), from_head(hat_at(np.array([0.0]), 0.0, 0.160))])
        faces = []
        for j in range(len(rows) - 1):
            for i in range(n - 1):
                a = j * n + i
                faces += [(a, a + 1, a + 1 + n), (a, a + 1 + n, a + n)]
        k = len(points) - 1
        faces += [(k - n + i, k - n + i + 1, k) for i in range(n - 1)]
        away = np.repeat(core[None], len(points), 0)
        if g.lod == 0:
            # The band looks at the hair from outside, the fold over it looks down.
            away[: 3 * n] = from_head(hat_at(turn, 0.10, 0.0)).repeat(1, 0)[None].repeat(3, 0).reshape(-1, 3) * [1, 1, side]
            away[3 * n : 5 * n] = (from_head(hat_at(turn, 0.20, 0.06))[None].repeat(2, 0).reshape(-1, 3)) * [1, 1, side]
        g.add("beret", points, faces, rigid("head"), np.vstack([local, [[np.pi / 2, 1.05]]]), out=away)

    g.both(one)
    if g.lod == 0:
        tip = from_head(hat_at(np.array([0.0]), 0.0, 0.155))[0]
        up = from_head(hat_at(np.array([0.0]), 0.0, 0.256))[0] - tip
        up = unit(up)
        g.grid("nib", tube([(*tip, 0.010, 0.010), (*(tip + up * 0.010), 0.011, 0.011), (*(tip + up * 0.014), 0.006, 0.006)], 4), rigid("head"), caps=(False, True))


# ---------------------------------------------------------------- spectacles
RING_W, RING_V, RING_RW, RING_RV = 0.0630, EYE_V - 0.006, 0.0510, 0.0505


def frame_front(w):
    """How far forward the frame stands; it wraps a little round the face."""
    return 0.236 - 0.9 * np.maximum(np.abs(w) - 0.05, 0) ** 1.5 * 6


def spectacles(g):
    # Far away they are painted on the face.
    if g.lod:
        return
    n = 16

    def one(side):
        a = np.arange(n) * 2 * np.pi / n
        # Thick over the brow and at the hinge, thinner below.
        thick = 0.0052 + 0.0026 * step(-0.55, 0.35, np.sin(a)) + 0.0018 * step(0.6, 1.0, np.cos(a))
        rows = []
        m = 4
        for k in range(m):
            b = k * 2 * np.pi / m + np.pi / 4
            r = np.cos(b) * thick * 1.15
            w = RING_W + np.cos(a) * (RING_RW + r)
            rows.append(np.column_stack([frame_front(w) + np.sin(b) * thick, RING_V + np.sin(a) * (RING_RV + r), w * side]))
        rows.append(rows[0])
        core = np.column_stack([frame_front(RING_W + np.cos(a) * RING_RW), RING_V + np.sin(a) * RING_RV, (RING_W + np.cos(a) * RING_RW) * side])
        u, v = np.meshgrid(a, np.linspace(0, 1, len(rows)))
        g.grid("frame", from_head(rows), rigid("head"), out=from_head(np.tile(core, (len(rows), 1))), local=np.column_stack([u.ravel(), v.ravel()]))
        # The arm runs from the hinge back over the ear.
        x = frame_front(RING_W + RING_RW)
        path = [(x + 0.002, RING_V + 0.012, 0.1120, 0.0130, 0.0075), (x - 0.016, RING_V + 0.012, 0.1330, 0.0125, 0.0070), (0.060, RING_V + 0.007, 0.1620, 0.0080, 0.0045), (-0.020, RING_V + 0.004, 0.1700, 0.0070, 0.0045)]
        p = np.array(path) * [1, 1, side, 1, 1]
        ups = from_head(np.tile([0.5, 0, 0.86 * side], (len(p), 1))) - from_head(np.zeros(3))
        q = np.column_stack([from_head(p[:, :3]), p[:, 3], p[:, 4]])
        g.grid("temple", tube(q, 4, start=np.pi / 4, up=ups), rigid("head"), caps=(True, False))

    g.both(one)
    if True:
        q = [(0.238, RING_V - 0.006, -0.0140, 0.0050, 0.0050), (0.247, RING_V + 0.004, -0.006, 0.0056, 0.0050), (0.247, RING_V + 0.004, 0.006, 0.0056, 0.0050), (0.238, RING_V - 0.006, 0.0140, 0.0050, 0.0050)]
        q = np.array(q)
        g.grid("temple", tube(np.column_stack([from_head(q[:, :3]), q[:, 3:]]), 4, up=(0.5, 1, 0)), rigid("head"))


# ---------------------------------------------------------------- trunk
TRUNK = [
    # y, half width, front, back
    (0.655, 0.186, 0.144, -0.214), (0.665, 0.194, 0.152, -0.222), (0.690, 0.195, 0.153, -0.222), (0.708, 0.187, 0.147, -0.214), (0.735, 0.199, 0.158, -0.222), (0.770, 0.201, 0.159, -0.221), (0.820, 0.193, 0.151, -0.212),
    (0.890, 0.182, 0.140, -0.200), (0.950, 0.177, 0.130, -0.190), (1.000, 0.170, 0.118, -0.176), (1.045, 0.170, 0.104, -0.156), (1.080, 0.154, 0.088, -0.130), (1.106, 0.112, 0.070, -0.104),
]


def square(y):
    """The chest is rounder at the belly, squarer under the shoulders."""
    return 0.90 - 0.13 * step(0.86, 0.97, y)


def trunk_at(turn, y, off=0.0):
    w, f, b = curve(TRUNK, y)
    power = square(y)
    s, c = np.sin(turn), np.cos(turn)
    mid, half = (f + b) / 2, (f - b) / 2
    y = np.asarray(y, float) - 0.008 * step(1.0, 1.09, y) * step(-0.25, 1.0, c)
    return np.stack([mid + spow(c, power) * (half + off), y * np.ones_like(turn), spow(s, power) * (w + off)], -1)


def on_shirt(z, y, off=0.0):
    """A place on the front of the trunk by its distance from the middle."""
    y, z = np.broadcast_arrays(np.asarray(y, float), np.asarray(z, float))
    w = curve(TRUNK, y)[0] + off
    return trunk_at(np.arcsin(np.clip(spow(z / w, 1 / square(y)), -1, 1)), y, off)


def trunk_weights(points):
    return [between("hip", "torso", step(0.660, 0.820, p[1])) for p in points]


def shirt_fold(t, y):
    """Knit sagging over its ribbed hem, in metres."""
    low = step(0.86, 0.76, y) * step(0.712, 0.735, y)
    return (0.005 * np.sin(np.abs(t) * 4 + y * 46) + 0.003 * np.sin(np.abs(t) * 7 - y * 60)) * low


# Edge of the neck opening: half width of the V by height.
VEE_LOW, VEE_TOP = 0.932, 1.088


def vee(y):
    t = np.clip((np.asarray(y, float) - VEE_LOW) / (VEE_TOP - VEE_LOW), 0, 1)
    return 0.080 * t**0.92


COLLAR = [
    [(-0.084, 1.085, 0.0), (-0.062, 1.085, 0.052), (-0.004, 1.080, 0.070), (0.044, 1.074, 0.054), (0.078, 1.060, 0.022)],
    [(-0.112, 1.136, 0.0), (-0.080, 1.136, 0.076), (-0.002, 1.130, 0.094), (0.056, 1.114, 0.070), (0.092, 1.088, 0.030)],
    [(-0.136, 1.118, 0.0), (-0.100, 1.116, 0.098), (0.000, 1.108, 0.120), (0.074, 1.090, 0.096), (0.108, 1.070, 0.056)],
    [(-0.148, 1.080, 0.0), (-0.114, 1.080, 0.106), (0.004, 1.078, 0.132), (0.080, 1.062, 0.112), (0.121, 1.031, 0.082)],
]


def collar_row(k, s):
    p = PchipInterpolator([0, 0.35, 0.62, 0.84, 1.0], np.array(COLLAR[k]), axis=0)(np.abs(s))
    return p * np.column_stack([np.ones(len(s)), np.ones(len(s)), np.where(s < 0, -1.0, 1.0)])


# Middle of the right armhole and the way out of it.
HOLE, HOLE_WAY = np.array([-0.026, 1.004, 0.164]), unit(np.array([0.02, 0.34, 0.94]))


def armhole(a, k, d):
    """A ring round it, 0 to the front and on over the top: size, and how far out."""
    fore = unit(np.cross([0, 1, 0], HOLE_WAY))
    up = np.cross(HOLE_WAY, fore)
    return HOLE + HOLE_WAY * d + (np.cos(a) * 0.106 * k)[:, None] * fore + (np.sin(a) * 0.117 * k)[:, None] * up


def vest(g):
    n = [12, 6, 4][g.lod]
    t = np.linspace(0, np.pi, n)
    ys = [[0.655, 0.665, 0.690, 0.708, 0.735, 0.770, 0.840, 0.940, 1.045, 1.080, 1.106], [0.655, 0.710, 0.78, 0.97, 1.090], [0.655, 0.80, 1.09]][g.lod]
    core = lambda m: np.tile([[-0.02, 0.86, 0]], (m, 1))

    def one(side):
        rows = []
        for y in ys:
            r = trunk_at(t, np.full(n, float(y)))
            if g.lod == 0:
                soft = shirt_fold(t, y)
                r[:, 0] += soft * np.cos(t)
                r[:, 2] += soft * np.sin(t)
            r[:, 2] = np.where((t < 1e-6) | (t > np.pi - 1e-6), 0, r[:, 2])
            rows.append(r * [1, 1, side])
        u, v = np.meshgrid(t, ys)
        out = np.concatenate([np.tile([[-0.02, y, 0.0]], (n, 1)) for y in ys]) * [1, 1, 1]
        out[-n:] -= [0, 0.05, 0]
        g.grid("vest", rows, trunk_weights, closed=False, out=out, local=np.column_stack([u.ravel(), v.ravel()]))
        if g.lod:
            return
        # The ribbed border of the neck stands on the knit.
        y = np.array([VEE_LOW - 0.012, 0.955, 0.985, 1.015, 1.045, 1.075])
        inner = np.maximum(vee(y), 0)
        inner[0] = 0
        wide = 0.0185
        rows = [on_shirt(inner, y, -0.002), on_shirt(inner + 0.001, y + 0.001, 0.0085), on_shirt(inner + wide, y - 0.011, 0.0085), on_shirt(inner + wide + 0.002, y - 0.012, -0.002)]
        rows[1][0, 2] = rows[0][0, 2] = 0
        for r in (rows[2], rows[3]):
            r[0] = on_shirt(np.array([0.0]), np.array([y[0] - 0.026]), 0.0085 if r is rows[2] else -0.002)[0]
        rows = [r * [1, 1, side] for r in rows]
        u, v = np.meshgrid(y, np.linspace(0, 1, 4))
        g.grid("neckrib", rows, trunk_weights, closed=False, out=np.tile(np.column_stack([0 * y - 0.05, y, inner * side + 0.009 * side]), (4, 1)), local=np.column_stack([u.ravel(), v.ravel()]))
        # The armhole: a ribbed ring the sleeve comes out of.
        m = 12
        a = np.arange(m) * 2 * np.pi / m
        mid, way = HOLE, HOLE_WAY
        ring = lambda k, d: armhole(a, k, d)
        rows = [ring(0.80, -0.070), ring(1.05, 0.000), ring(1.03, 0.022), ring(0.80, 0.018)]
        rows = [r * [1, 1, side] for r in rows]
        u, v = np.meshgrid(a, np.linspace(0, 1, 4))
        out = np.concatenate([np.tile(mid, (m, 1)) - way * 0.02, np.tile(mid, (m, 1)) - way * 0.02, ring(0.95, -0.02), ring(0.95, -0.02)]) * [1, 1, side]
        g.grid("armrib", rows, rigid("torso"), out=out, local=np.column_stack([u.ravel(), v.ravel()]))

    g.both(one)
    if g.lod:
        if g.lod == 1:
            s = np.array([-1.0, -0.6, 0, 0.6, 1.0])
            rows = [collar_row(1, s) + [0.006, 0.0, 0], collar_row(3, s) * [1.04, 1, 1.02] + [0.009, 0.016, 0]]
            g.grid("collar", rows, rigid("torso"), closed=False, out=np.tile([[-0.02, 1.0, 0]], (10, 1)))
        return
    # What is left when the head comes off; it stays under the collar.
    a = np.arange(8) * 2 * np.pi / 8
    g.grid("plug", [np.column_stack([np.cos(a) * d - 0.014, y - 0.020 * np.cos(a), np.sin(a) * w]) for w, d, y in ((0.086, 0.084, 1.062), (0.050, 0.050, 1.084))], rigid("torso"), caps=(False, True), out=[-0.01, 0.9, 0])
    s = np.linspace(-1, 1, 15)
    rows = [collar_row(k, s) for k in range(4)]
    under = rows[3] * [0.985, 1, 0.985] - [0, 0.005, 0]
    u, v = np.meshgrid(s, np.linspace(0, 1, 5))
    core_ = [collar_row(1, s) * [0.8, 0, 0.8] + [0, y, 0] for y in (1.20, 1.04, 1.0, 1.0, 1.2)]
    g.grid("collar", [*rows, under], rigid("torso"), closed=False, out=np.concatenate([rows[0] * [2, 1, 2], *core_[1:4], under + [0, 0.05, 0]]), local=np.column_stack([u.ravel(), v.ravel()]))
    # The button band and its buttons stand on the shirt.
    ys = np.array([0.940, 0.943, 0.970, 1.005, 1.036, 1.040])
    q = np.array([-1.0, -0.9, 0, 0.9, 1.0])
    half = np.minimum(0.0195, np.maximum(vee(ys) - 0.001, 0.001))
    rows = [on_shirt(0.003 + q * h, np.full(5, y), np.where((np.abs(q) < 0.99) & (0 < j < 5), 0.0050, -0.001)) for j, (y, h) in enumerate(zip(ys, half))]
    u, v = np.meshgrid(q, ys)
    g.grid("placket", rows, trunk_weights, closed=False, out=np.array([-0.05, 0.96, 0.0]), local=np.column_stack([u.ravel(), v.ravel()]))
    for y, r in ((1.022, 0.0118), (0.990, 0.0118), (0.962, 0.0085)):
        a = np.arange(6) * 2 * np.pi / 6
        ring = lambda k, off: on_shirt(0.003 + np.cos(a) * r * k, y + np.sin(a) * r * k, off)
        g.grid("button", [ring(1.0, 0.003), ring(0.95, 0.0105)], rigid("torso"), caps=(False, True), out=on_shirt(0.0, y, -0.01), like="button")


# ---------------------------------------------------------------- arms
def arm_weights(k):
    """Sleeve, its rolls and the arm inside bend as one."""
    def of(points):
        out = []
        for p in points:
            reach = abs(p[2]) + 0.30 * (1.07 - p[1])
            if reach < 0.225:
                out.append(between("torso", "arm" + k, step(0.158, 0.225, reach)))
            elif p[1] > 0.76:
                out.append(between("arm" + k, "foreArm" + k, step(0.930, 0.855, p[1])))
            else:
                out.append(between("foreArm" + k, "hand" + k, step(0.688, 0.640, p[1])))
        return out
    return of


def sleeve(g):
    n = [10, 5, 4][g.lod]

    def one(side):
        k = side_of(side)
        # x, y, z, half across, half deep: over the shoulder, down to two rolls at the elbow
        path = [(-0.022, 1.044, 0.124, 0.058, 0.080), (-0.027, 1.032, 0.158, 0.067, 0.088), (-0.030, 1.004, 0.198, 0.074, 0.086), (-0.030, 0.944, 0.231, 0.074, 0.088),
                (-0.024, 0.930, 0.228, 0.087, 0.107), (-0.020, 0.906, 0.238, 0.092, 0.112), (-0.016, 0.886, 0.246, 0.085, 0.104),
                (-0.014, 0.878, 0.249, 0.089, 0.107), (-0.010, 0.852, 0.258, 0.095, 0.112), (-0.006, 0.828, 0.266, 0.089, 0.104), (-0.006, 0.824, 0.267, 0.070, 0.080), (-0.008, 0.836, 0.262, 0.052, 0.058)]
        if g.lod:
            path = [path[i] for i in ((0, 3, 8, 9) if g.lod == 1 else (0, 9))]
            path[0] = (-0.024, 1.030, 0.104, 0.052, 0.076)
        rings = tube(path, n)
        if g.lod == 0:
            # Below the shoulder every ring is cut square to the upper arm, also where the cloth turns back inside.
            rings[3:] = tube(path[3:], n, along=unit(np.array([0.10, -0.93, 0.34])))
        if g.lod == 0:
            a = np.arange(n) * 2 * np.pi / n
            # It starts inside the armhole and is sewn to it: no gap opens when the arm goes up.
            rings[0], rings[1] = armhole(a, 0.84, -0.045), armhole(a, 0.89, 0.012)
            for i in (2, 3):
                rings[i] += (0.0045 * np.sin(a * 3 + i * 1.8))[:, None] * unit(rings[i] - np.array(path[i][:3]))
            # The rolls are laid by hand: they wave a little.
            for i in range(4, 10):
                rings[i] += (0.0060 * np.sin(a * 2 + (0.6 if i < 7 else 2.4)))[:, None] * np.array([0, 1.0, 0])
        u, v = np.meshgrid(np.arange(n) / n, np.linspace(0, 1, len(path)))
        core = np.concatenate([np.repeat([q[:3]], n, 0) for q in path])
        if g.lod == 0:
            core[-2 * n :] = np.repeat([[-0.030, 1.00, 0.20]], 2 * n, 0)
            core[-n:] = rings[-1] + unit(rings[-1] - np.array(path[-1][:3])) * 0.03
        bend = arm_weights(k)

        def hold(points):
            out = bend(points)
            if g.lod == 0:
                out[: 3 * n] = [rigid("torso")] * (2 * n) + [between("torso", "arm" + k, 0.56)] * n
                out[3 * n : 4 * n] = [rigid("arm" + k)] * n
            return out

        g.grid("sleeve", rings * [1, 1, side], hold, caps=(False, g.lod > 0), local=np.column_stack([u.ravel(), v.ravel()]), out=core * [1, 1, side] if g.lod == 0 else None)

    g.both(one)


# The right hand: the way the fingers point and the way the thumb points.
HAND_D, HAND_T = unit(np.array([0.20, -0.97, 0.10])), np.array([0.62, 0.0, -0.78])
HAND_T = unit(HAND_T - HAND_D * (HAND_D @ HAND_T))
HAND_B = np.cross(HAND_T, HAND_D) * -1
WRIST = np.array([0.022, 0.690, 0.306])


def hand_at(t, a=0.0, o=0.0):
    return WRIST + HAND_D * t + HAND_T * a + HAND_B * o


def arms(g):
    def one(side):
        k = side_of(side)
        weights = arm_weights(k)
        mirror = np.array([1, 1, side])
        if g.lod:
            if g.lod == 1:
                path = [(-0.010, 0.870, 0.252, 0.058, 0.060), (*WRIST, 0.043, 0.044), (*hand_at(0.075), 0.056, 0.027), (*hand_at(0.180, -0.004, -0.018), 0.030, 0.016)]
            else:
                path = [(-0.010, 0.870, 0.252, 0.058, 0.060), (*hand_at(-0.02), 0.048, 0.046), (*hand_at(0.170), 0.038, 0.020)]
            g.grid("arm", tube(path, 5 if g.lod == 1 else 4, up=HAND_B) * mirror, weights, caps=(False, True), role=-1)
            r = 0.022 if g.lod == 1 else 0.026
            g.grid("arm", tube([(*hand_at(0.030, 0.028), r, r), (*hand_at(0.100, 0.076, -0.010), r * 0.7, r * 0.6)], 3, up=HAND_B) * mirror, rigid("hand" + k), caps=(False, True), role=-1)
            return
        path = [(-0.022, 0.920, 0.232, 0.052, 0.056), (-0.012, 0.870, 0.252, 0.0590, 0.064), (-0.002, 0.825, 0.268, 0.0630, 0.067), (0.008, 0.775, 0.285, 0.0585, 0.061), (0.016, 0.730, 0.299, 0.0495, 0.051), (*WRIST, 0.0445, 0.044),
                (*hand_at(0.030, 0.001), 0.0520, 0.0380), (*hand_at(0.060, 0.001), 0.0560, 0.0300), (*hand_at(0.098, 0.000, -0.007), 0.0490, 0.0080)]
        ups = np.array([[0.3, 0.0, 0.95]] * 3 + [[0.45, 0, 0.9], [0.6, 0, 0.8]] + [HAND_B] * 4)
        g.grid("arm", tube(path, 9, up=ups) * mirror, weights, caps=(False, True), role=-1)
        for i, (a, long, fan) in enumerate(((0.0410, 1.00, 0.10), (0.0140, 1.12, 0.03), (-0.0130, 1.06, -0.06), (-0.0385, 0.88, -0.15))):
            way = unit(HAND_D + HAND_T * fan)
            at, ang, p = hand_at(0.050, a * 0.95, 0.002), 0.02, []
            r = 0.0180 - 0.0016 * (i == 3)
            for length, turn, w in ((0.0, 0.0, 0.80), (0.038, 0.20, 1.06), (0.034, 0.34, 1.03), (0.025, 0.28, 0.99), (0.013, 0.10, 0.86), (0.0080, 0.0, 0.52)):
                ang += turn * (1 + 0.14 * i)
                at = at + (way * np.cos(ang) - HAND_B * np.sin(ang)) * length * long
                p.append((*at, r * w, r * w))
            g.grid("finger", tube(p, 6, up=HAND_B) * mirror, rigid("hand" + k), caps=(False, True), role=-1, like="finger")
        p = [(*hand_at(-0.004, 0.012, -0.002), 0.0260, 0.0280), (*hand_at(0.034, 0.042, -0.008), 0.0250, 0.0250), (*hand_at(0.062, 0.066, -0.015), 0.0210, 0.0210), (*hand_at(0.088, 0.079, -0.022), 0.0208, 0.0195), (*hand_at(0.103, 0.083, -0.028), 0.0165, 0.0150), (*hand_at(0.109, 0.084, -0.031), 0.0085, 0.0080)]
        g.grid("thumb", tube(p, 6, up=HAND_B) * mirror, rigid("hand" + k), caps=(False, True), role=-1)
        # What is left when the hand or the forearm comes off: a wound inside the limb.
        for at, way, r, hold in ((J["handR"] - [0.003, 0, 0.002] + HAND_D * 0.006, HAND_D, 0.034, "foreArm"), (J["foreArmR"] + [0.001, -0.008, 0.003], np.array([0.16, -0.90, 0.36]), 0.055, "arm")):
            wound(g, at * mirror, unit(way) * mirror, r, rigid(hold + k))
        # Shirt cloth behind the sleeve: nobody looks into the armhole when the arm swings forward.
        a = np.arange(6) * 2 * np.pi / 6
        g.add("gusset", np.vstack([armhole(a, 0.86, -0.004), [HOLE + HOLE_WAY * 0.004]]) * mirror, [(i, (i + 1) % 6, 6) for i in range(6)], rigid("torso"), out=(HOLE - HOLE_WAY) * mirror)

    g.both(one)


def wound(g, at, way, r, hold):
    """A short stub of raw flesh. What is cut off shrinks into the joint, so the stub reaches past it."""
    a = np.arange(6) * 2 * np.pi / 6
    one = unit(np.cross(way, [1.0, 0.1, 0.0]))
    disc = at + (np.cos(a) * r)[:, None] * one + (np.sin(a) * r)[:, None] * np.cross(way, one)
    faces = [(i, (i + 1) % 6, 12) for i in range(6)] + [q for i in range(6) for q in ((i, (i + 1) % 6, 6 + (i + 1) % 6), (i, 6 + (i + 1) % 6, 6 + i))]
    ring = np.column_stack([np.cos(a), np.sin(a)])
    core = np.vstack([np.repeat([at - way * 0.012], 12, 0), [at - way]])
    g.add("wound", np.vstack([disc + way * 0.012, disc - way * 0.030, at + way * (0.012 + r * 0.14)]), faces, hold, np.vstack([ring, ring * 1.5, [[0, 0]]]), out=core, like="wound")


# ---------------------------------------------------------------- legs
LEG = [
    # y, x, z, half across, half deep
    (0.655, -0.032, 0.092, 0.092, 0.146), (0.600, -0.030, 0.097, 0.096, 0.139), (0.545, -0.026, 0.101, 0.0950, 0.128), (0.490, -0.022, 0.103, 0.0930, 0.118), (0.440, -0.022, 0.105, 0.0930, 0.113),
    (0.395, -0.026, 0.108, 0.0970, 0.117), (0.350, -0.031, 0.112, 0.0905, 0.107), (0.305, -0.036, 0.116, 0.1045, 0.123), (0.265, -0.040, 0.120, 0.0930, 0.109), (0.220, -0.044, 0.123, 0.1060, 0.123), (0.172, -0.045, 0.125, 0.0990, 0.118), (0.163, -0.045, 0.125, 0.0920, 0.110), (0.190, -0.042, 0.125, 0.068, 0.080),
]


def leg_weights(p, k):
    if p[1] > 0.49:
        return between("hip", "leg" + k, step(0.645, 0.530, p[1]))
    if p[1] > 0.29:
        return between("leg" + k, "shin" + k, step(0.475, 0.340, p[1]))
    return between("shin" + k, "foot" + k, 0.35 * step(0.27, 0.19, p[1]))


def crease(t, y):
    """Cloth bunched below the knee and over the boot."""
    return 0.0125 * (0.72 + 0.28 * np.sin(2 * t + 1)) * np.sin(y * 104 + 2.5 * np.sin(t + 0.6)) * step(0.42, 0.34, y) * step(0.165, 0.185, y) + 0.0040 * np.sin(y * 95 + 1.4 * np.sin(t * 2)) * step(0.54, 0.47, y) * step(0.36, 0.41, y)


def legs(g):
    n = [12, 6, 5][g.lod]
    t = np.arange(n) * 2 * np.pi / n
    ring = lambda y, x, z, w, d: np.column_stack([x + spow(np.cos(t), 0.92) * d, np.full(n, y), z + spow(np.sin(t), 0.92) * w])

    def one(side):
        k = side_of(side)
        mirror = [1, 1, side]
        hold = lambda points: [leg_weights(p, k) for p in points]
        rows = LEG if g.lod == 0 else [LEG[i] for i in (0, 4, 8, 10)] if g.lod == 1 else [LEG[0], LEG[5], LEG[10]]
        rings = [ring(*r) for r in rows]
        if g.lod == 0:
            for q, row in zip(rings, rows):
                q[:, [0, 2]] += crease(t, row[0])[:, None] * np.column_stack([np.cos(t), np.sin(t)])
                # The inside of the legs stays on its own side.
                q[:, 2] = np.maximum(q[:, 2], 0.004)
        axis = np.repeat([[r[1], r[0], r[2]] for r in rows], n, 0)
        if g.lod == 0:
            axis[-2 * n : -n] += [0, 0.05, 0]
            axis[-n:] = rings[-1] + (rings[-1] - np.array([rows[-1][1], rows[-1][0], rows[-1][2]])) * 0.5
        u, v = np.meshgrid(t, [r[0] for r in rows])
        if g.lod == 0:
            v[-1] = 0.0
        g.grid("leg", np.array(rings) * mirror, hold, out=axis * mirror, local=np.column_stack([u.ravel(), v.ravel()]))
        if g.lod == 0:
            wound(g, np.array([-0.016, J["shinR"][1], 0.106]) * mirror, np.array([0.0, -1.0, 0.0]), 0.076, rigid("leg" + k))
            wound(g, np.array([-0.030, J["legR"][1] - 0.02, 0.100]) * mirror, np.array([0.0, -1.0, 0.0]), 0.076, rigid("hip"))

    g.both(one)
    # Seat and fly between them.
    n = [12, 7, 6][g.lod]
    t = np.arange(n) * 2 * np.pi / n
    seat = [(0.690, 0.176, 0.126, -0.198), (0.625, 0.180, 0.108, -0.172), (0.575, 0.132, 0.096, -0.150), (0.540, 0.074, 0.050, -0.094)]
    seat = seat if g.lod == 0 else [seat[0], seat[2]]
    rows = [np.column_stack([(f + b) / 2 + spow(np.cos(t), 0.9) * (f - b) / 2, np.full(n, y), spow(np.sin(t), 0.9) * w]) for y, w, f, b in seat]

    def hold(points):
        out = []
        for p in points:
            low, right = 0.85 * float(step(0.645, 0.530, p[1])), float(step(-0.09, 0.09, p[2]))
            out.append([(n, round(w, 4)) for n, w in (("hip", 1 - low), ("legR", low * right), ("legL", low * (1 - right))) if w > 1e-3])
        return out

    u, v = np.meshgrid(t, [s[0] for s in seat])
    g.grid("seat", rows, hold, caps=(False, True), out=np.array([-0.02, 0.64, 0]), local=np.column_stack([u.ravel(), v.ravel()]))


YAW = 0.26
HEEL, TOE = -0.160, 0.208


def shoe_point(a, h, w, side=1):
    """Along the boot, up, across towards the outside."""
    c = J["footR"]
    return np.stack([c[0] - 0.012 + a * np.cos(YAW) - w * np.sin(YAW), np.asarray(h, float) + 0 * a, (c[2] - 0.012 + a * np.sin(YAW) + w * np.cos(YAW)) * side], -1)


def shoe_ring(t, y, heel, toe, half, slope=0.0, side=1):
    s, co = spow(np.sin(t), 0.80), spow(np.cos(t), 0.80)
    a = (toe + heel) / 2 + co * (toe - heel) / 2
    along = np.clip((a - HEEL) / (TOE - HEEL), 0, 1)
    w = s * half * (0.80 + 0.26 * step(0.25, 0.80, along))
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
            rows = [ring(0.0, HEEL, TOE, 0.096), ring(0.100, HEEL + 0.008, TOE - 0.010, 0.092), ring(0.215, -0.100, 0.070, 0.060)]
            g.grid("upper", rows if g.lod == 1 else [rows[0], ring(0.170, HEEL, TOE - 0.08, 0.070)], hold, caps=(True, True), out=core)
            return
        # A thick lugged sole with the welt standing out over it.
        local = np.column_stack([np.tile(t, 4), np.repeat([0.0, 0.5, 0.9, 1.0], n)])
        g.grid("sole", [ring(0.0, HEEL + 0.004, TOE - 0.004, 0.090), ring(0.040, HEEL - 0.003, TOE + 0.004, 0.098), ring(0.052, HEEL - 0.003, TOE + 0.004, 0.098), ring(0.054, HEEL + 0.008, TOE - 0.008, 0.086)], hold, caps=(True, False), out=core, local=np.vstack([local, [[0, 0]]]))
        # Bulging toe, then up the instep to the shaft.
        upper = [ring(0.052, HEEL + 0.008, TOE - 0.006, 0.087), ring(0.088, HEEL + 0.004, TOE + 0.001, 0.092), ring(0.126, HEEL + 0.008, TOE - 0.012, 0.087), ring(0.156, HEEL + 0.018, TOE - 0.050, 0.072), ring(0.184, HEEL + 0.034, 0.088, 0.064), ring(0.236, HEEL + 0.052, 0.050, 0.060)]
        u, v = np.meshgrid(t, np.linspace(0, 1, 6))
        g.grid("upper", upper, hold, out=np.tile(shoe_point(np.array(0.0), 0.08, np.array(0.0), side), (6 * n, 1)), local=np.column_stack([u.ravel(), v.ravel()]))
        at = lambda a, h, w: shoe_point(np.array(float(a)), float(h), np.array(float(w)), side)
        # Laces: round cords over the tongue, sunk into the leather at both ends.
        for x, h, w, lean in ((0.132, 0.1720, 0.046, 0.007), (0.108, 0.1830, 0.048, -0.007), (0.084, 0.1990, 0.046, 0.007)):
            path = [(*at(x - 0.016 + q * lean, h - 0.026 * abs(q) ** 2.2, q * w), 0.0080, 0.0070) for q in (-1, -0.5, 0, 0.5, 1)]
            g.grid("lace", tube(path, 4, start=np.pi / 4, up=(0.5, 1, 0)), hold, like="lace")

    g.both(one)


def sculpt(lod):
    g = Body(lod)
    head(g)
    hair(g)
    beret(g)
    spectacles(g)
    vest(g)
    sleeve(g)
    arms(g)
    legs(g)
    shoes(g)
    g.v, g.f, g.part, g.local, g.role = np.array(g.v), np.array(g.f), np.array(g.part), np.array(g.local), np.array(g.role)
    g.twin, g.flip = np.array(g.twin), np.array(g.flip)
    g.n = normals(g)
    return g


def normals(g):
    """Smooth over each sheet and across the middle; sheets that meet share theirs there."""
    n, f = np.zeros_like(g.v), g.f
    face = np.cross(g.v[f[:, 1]] - g.v[f[:, 0]], g.v[f[:, 2]] - g.v[f[:, 0]])
    for k in range(3):
        np.add.at(n, f[:, k], face)
    halves = np.isin(g.part, ("vest", "beret", "neckrib"))
    keys = np.column_stack([np.unique(g.part, return_inverse=True)[1], np.rint(g.v * 2e4)]).astype(int)
    _, same = np.unique(keys[halves], axis=0, return_inverse=True)
    same = same.ravel()
    total = np.zeros((same.max() + 1, 3))
    np.add.at(total, same, n[halves])
    n[halves] = total[same]
    n = unit(n)
    old = n.copy()
    for one, two, reach in (("leg", "seat", 0.05), ("seat", "leg", 0.05), ("finger", "arm", 0.050), ("thumb", "arm", 0.050)):
        if one not in g.part or two not in g.part:
            continue
        a, b = np.flatnonzero(g.part == one), np.flatnonzero(g.part == two)
        far, i = cKDTree(g.v[b]).query(g.v[a], k=3)
        share = (0.85 if two == "arm" else 0.5) * step(reach, 0.015, far[:, :1])
        n[a] = unit(old[a] * (1 - share) + old[b][i].mean(1) * share)
    # Locks take the light as one head of hair, not as so many rods.
    lock = g.part == "lock"
    away = unit(to_head(g.v[lock]) - [HAIR_U, HAIR_V - 0.05, 0])
    n[lock] = unit(0.45 * n[lock] + 0.85 * (from_head(away) - from_head(np.zeros(3))))
    return n


if __name__ == "__main__":
    for lod in range(3):
        b = sculpt(lod)
        names, count = np.unique(b.part[b.f[:, 0]], return_counts=True)
        print(lod, len(b.f), dict(zip(names.tolist(), count.tolist())), b.v.min(0).round(3), b.v.max(0).round(3))
