"""Grove woman in the cat shirt and patchwork skirt, authored from nothing on the rest joints of her rig.

Game metres: x forward, y up, z to her right. Every piece is its own sheet with its own weights, two joints
at most. The head is drawn in its own frame (forward, up, side from the neck joint) and tipped up by TILT,
as the rig carries it. Limbs, shoes and curls are built for the right side and repeated on the left, which
shares their paint. `sculpt(lod)` returns the Body.
"""

import json
from pathlib import Path

import numpy as np
from scipy.interpolate import PchipInterpolator
from scipy.spatial import Delaunay, cKDTree

ROOT = Path(__file__).resolve().parents[2]
RIG = json.loads((ROOT / ".cache/assets/figures/civilian-woman-a.lod0.json").read_text())["bones"]
NAMES = [b["name"] for b in RIG]
J = {b["name"]: np.array(b["point"], float) for b in RIG}
TILT = 0.5
NECK = J["head"]
C, S = np.cos(TILT), np.sin(TILT)
# Eyes and mouth in the head frame: height, half spacing, half sizes. The living-face shader draws its lids here.
EYE_V, EYE_W, EYE_RW, EYE_RV = 0.125, 0.054, 0.031, 0.032
MOUTH_V, MOUTH_W = 0.056, 0.030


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
    (0.001, 0.044, 0.110, -0.050), (0.007, 0.066, 0.136, -0.080), (0.017, 0.088, 0.155, -0.100), (0.035, 0.108, 0.170, -0.110), (0.061, 0.123, 0.179, -0.120),
    (0.092, 0.130, 0.182, -0.130), (0.127, 0.130, 0.181, -0.135), (0.167, 0.127, 0.177, -0.135), (0.207, 0.120, 0.168, -0.130), (0.257, 0.105, 0.150, -0.115),
]


def eye_r(w, v):
    return np.hypot((np.abs(w) - EYE_W) / EYE_RW, (v - EYE_V) / EYE_RV)


def smile(w):
    """Height of the closed lips."""
    return MOUTH_V - 0.006 + 0.009 * (np.asarray(w) / MOUTH_W) ** 2


def face_at(turn, v):
    """turn 0 is straight ahead, positive to her right."""
    w0, f, b = curve(FACE, v)
    s, c = np.sin(turn), np.cos(turn)
    w = spow(s, 0.90) * w0
    u = np.where(c > 0, spow(c, 0.82) * f, spow(c, 0.9) * -b)
    a = np.abs(w)
    ahead = step(0.0, 0.45, c)
    bump = lambda cw, cv, rw, rv: np.exp(-(((a - cw) / rw) ** 2) - ((v - cv) / rv) ** 2)
    e = eye_r(w, v)
    lift = 0.029 * np.exp(-((a / 0.0155) ** 2) - ((v - 0.091) / 0.0125) ** 2) + 0.007 * bump(0, 0.107, 0.012, 0.016) + 0.006 * bump(0.013, 0.087, 0.008, 0.008)
    lift -= 0.006 * np.exp(-((e / 1.2) ** 4))
    lift += 0.007 * np.sqrt(np.clip(1 - (e / 1.0) ** 2, 0, 1))
    lift += 0.011 * bump(0.076, 0.070, 0.032, 0.026)
    line = v - smile(w)
    lips = np.exp(-((a / (MOUTH_W * 0.72)) ** 4))
    lift += 0.0036 * lips * (np.exp(-(((line - 0.006) / 0.005) ** 2)) + 1.15 * np.exp(-(((line + 0.007) / 0.006) ** 2)))
    lift -= 0.004 * bump(MOUTH_W, MOUTH_V + 0.003, 0.007, 0.008)
    lift += 0.007 * bump(0, 0.019, 0.030, 0.014)
    return np.stack([u + lift * ahead, v * np.ones_like(u), w], -1)


def turn_of(w, v):
    w0 = curve(FACE, v)[0]
    return np.arcsin(np.clip(spow(np.clip(w / w0, -1, 1), 1 / 0.90), -1, 1))


def head(g):
    inside = from_head([0.02, 0.10, 0])
    if g.lod:
        turns = np.radians([-112, -66, -26, 0, 26, 66, 112] if g.lod == 1 else [-100, -45, 45, 100])
        vs = [-0.004, 0.030, 0.085, 0.215] if g.lod == 1 else [-0.003, 0.05, 0.21]
        rows = [face_at(turns, np.full(len(turns), v)) for v in vs]
        g.grid("face", from_head(rows), rigid("head"), closed=False, out=inside, role=-1)
        if g.lod:
            g.grid("neck", tube([(0.0, 1.02, 0, 0.064, 0.064), (0.012, 1.125, 0, 0.048, 0.048)], 5 if g.lod == 1 else 4), rigid("head"))
        return
    pts = []
    ring = lambda n: np.linspace(0, 2 * np.pi, n, endpoint=False)
    for side in (-1, 1):
        for n, k in ((1, 0.0), (6, 0.6), (12, 1.02), (12, 1.30)):
            pts += [(turn_of(side * (EYE_W + np.cos(a) * EYE_RW * k), EYE_V + np.sin(a) * EYE_RV * k), EYE_V + np.sin(a) * EYE_RV * k) for a in ring(n)]
    for v, ws in ((0.119, (0,)), (0.105, (0, 0.012)), (0.097, (0, 0.009, 0.018)), (0.089, (0, 0.010, 0.020)), (0.081, (0, 0.011, 0.022)), (0.075, (0, 0.012))):
        pts += [(turn_of(s * w, v), v) for w in ws for s in ((1,) if w == 0 else (-1, 1))]
    for w in (0, 0.010, 0.020, 0.030):
        for d in (0.012, 0.005, 0.0, -0.007, -0.015) if w < 0.03 else (0.0,):
            pts += [(turn_of(s * w, smile(w) + d), float(smile(w) + d)) for s in ((1,) if w == 0 else (-1, 1))]
    fixed = np.array(pts, float)
    for v in (0.001, 0.007, 0.017, 0.031, 0.047, 0.068, 0.094, 0.125, 0.162, 0.198, 0.240):
        for t in np.radians([-150, -118, -96, -80, -66, -53, -41, -28, -14, 0, 14, 28, 41, 53, 66, 80, 96, 118, 150]):
            if abs(t) > 1.8 and v not in (0.001, 0.047, 0.125, 0.240):
                continue
            if np.min(np.hypot((fixed[:, 0] - t) * 0.14, fixed[:, 1] - v)) > 0.0145:
                pts.append((t, v))
    pts = np.array(pts, float)
    tri = Delaunay(pts * [0.14, 1]).simplices
    p2 = pts[tri] * [0.14, 1]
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
    g.grid("neck", tube([(-0.002, 1.030, 0, 0.066, 0.064), (0.002, 1.060, 0, 0.053, 0.052), (0.010, 1.09, 0, 0.044, 0.044), (0.016, 1.135, 0, 0.046, 0.046)], 10), rigid("head"), role=-1)


# Mass of the hair: centre and radii.
HAIR_U, HAIR_V = -0.020, 0.165


def rim_v(turn):
    """The lower edge: a swept fringe over the brow, long to the jaw at the sides and the nape."""
    a = np.degrees(np.abs((turn + np.pi) % (2 * np.pi) - np.pi))
    return np.interp(a, [0, 25, 42, 56, 72, 95, 140, 180], [0.200, 0.192, 0.172, 0.130, 0.040, 0.004, -0.014, -0.018])


def shell_at(turn, k, off=0.0):
    """k runs 0 at the lower edge to 1 on the crown."""
    low = np.arcsin(np.clip((rim_v(turn) - HAIR_V) / 0.215, -0.98, 0.98))
    a = low + (np.pi / 2 - low) * np.asarray(k, float)
    c, s = np.cos(turn), np.sin(turn)
    r = np.cos(np.clip(a, -0.55, 1.6)) ** 0.86
    # Broad waves, combed back from the fringe.
    r = r * (1 + 0.030 * np.sin(turn * 5 + k * 4.0) * np.clip(1 - k, 0, 1))
    bu = np.where(c > 0, 0.224, 0.182)
    return np.stack([HAIR_U + spow(c, 0.92) * (bu * r + off), HAIR_V + np.sin(a) * (np.where(np.sin(a) > 0, 0.182, 0.215) + off), spow(s, 0.92) * (0.192 * r + off)], -1)


def on_hair(turn, v, off=0.0):
    """A place over the mass by bearing (degrees) and height, and the way out of it."""
    a = np.radians(np.asarray(turn, float))
    low = np.arcsin(np.clip((v - HAIR_V) / np.where(np.asarray(v) > HAIR_V, 0.182, 0.215), -0.98, 0.98))
    r = np.cos(np.clip(low, -0.55, 1.6)) ** 0.86
    c, s = np.cos(a), np.sin(a)
    out = unit(np.stack([c * r, np.sin(low) * 0.8, s * r], -1))
    return np.stack([HAIR_U + c * np.where(c > 0, 0.224, 0.182) * r, v + 0 * r, s * 0.192 * r], -1) + out * np.asarray(off)[..., None], out


def bun_at(turn, a, k=1.0):
    turn, a = np.broadcast_arrays(np.asarray(turn, float), a)
    r = np.cos(a)
    return np.stack([-0.010 + np.cos(turn) * r * 0.094 * k, 0.334 + np.sin(a) * 0.076 * k, np.sin(turn) * r * 0.102 * k], -1)


def ribbon(g, path, width, out=None, high=0.6, core=(HAIR_U, HAIR_V, 0), ends=(0.6, 0.35), closed=False, paint=0):
    """A rounded strand, lit as one smooth roll. One that lies on the hair stays open underneath.
    Strands of one build and `paint` share a chart, so each gets the detail of all."""
    p = np.asarray(path, float)
    m = len(p)
    t = np.linspace(0, 1, m)
    away = unit(p - core) if out is None else out
    way = unit(np.gradient(p, axis=0))
    side = unit(np.cross(way, away))
    up = np.cross(side, way)
    w = width * np.interp(t, [0, 0.22, 0.70, 0.90, 1], [ends[0], 1, 1, 0.5 + 0.5 * ends[1], ends[1]])
    # The underside of a closed strand has its own two columns, so neither its chart nor its light folds over.
    s = np.array([-1, 0, 1, 1, -1.0] if closed else [-1, 0, 1.0])
    rings = p[:, None] + side[:, None] * (s[:, None] * w[:, None, None]) + up[:, None] * ((1 - s[:, None] ** 2) * high - 0.12) * w[:, None, None]
    normal = unit(up[:, None] + side[:, None] * s[:, None] * 0.70 + away[:, None] * 0.75)
    normal[:, 3:] = unit(side[:, None] * s[3:, None] * 0.5 - up[:, None])
    turn = lambda q: from_head(q) - from_head(np.zeros(3))
    u, v = np.meshgrid([0, 0.5, 1, 1, 1.4] if closed else [0, 0.5, 1], t)
    inner = np.repeat(rings[:, :3].mean(1, keepdims=True), len(s), 1) if closed else rings - up[:, None] * 0.05
    build = f"{m} {closed} {paint}"
    row = [*g.first].index(build) if build in g.first else len(g.first)
    n = len(s)
    faces = [f for j in range(m - 1) for i in range(n - 1) if i != 2 for a in (j * n + i,) for f in ((a, a + 1, a + 1 + n), (a, a + 1 + n, a + n))]
    g.add("lock", from_head(rings).reshape(-1, 3), faces, rigid("head"), np.column_stack([u.ravel() + row * 10, v.ravel()]), from_head(inner).reshape(-1, 3), normal=turn(normal).reshape(-1, 3), like=build)


def curl(g, turn, v0, v1, width, side=1, sway=0.016, waves=1.6, phase=0.0, off=(0.004, 0.026), hook=0.026, way=1, flick=0.0, steps=8, arc=6, closed=True, paint=0):
    """A soft wave falling over the hair whose tip rolls up into a ring, along the hair or (`flick`) away from it."""
    t = np.linspace(0, 1, steps)
    v = v0 + (v1 - v0) * t
    grow = step(0, 0.35, t)
    p, out = on_hair(np.full(steps, turn * side), v, off[0] + (off[1] - off[0]) * t + 0.010 * grow * np.cos(phase + waves * 2 * np.pi * t))
    a = np.radians(turn * side)
    across = np.array([-np.sin(a), 0, np.cos(a)]) * way * side
    p = p + across * (sway * grow * np.sin(phase + waves * 2 * np.pi * t))[:, None]
    if arc:
        d = unit(p[-1] - p[-2])
        lean = across * (1 - abs(flick)) + out[-1] * flick
        r = unit(lean - d * (d @ lean))
        q = np.radians(np.linspace(0, 285, arc + 1))[1:, None]
        size = hook * np.linspace(1, 0.62, arc)[:, None]
        p = np.vstack([p, p[-1] + r * hook - r * np.cos(q) * size + d * np.sin(q) * size + out[-1] * 0.006 * q * (1 - abs(flick))])
        out = np.vstack([out, np.repeat(out[-1:], arc, 0) if flick < 0.3 else r * np.cos(q) - d * np.sin(q)])
    ribbon(g, p, width, out, 0.85 if arc else 0.55, ends=(0.5, 0.30 if arc else 0.4), closed=closed, paint=paint)


def hair(g):
    inside = from_head([HAIR_U, HAIR_V, 0])
    if g.lod:
        n = 10
        t = np.arange(n) * 2 * np.pi / n + np.pi / n
        rows = [shell_at(t, np.full(n, k), off + 0.012 * (-1.0) ** (np.arange(n) + i) * (np.cos(t) < 0.5)) for i, (k, off) in enumerate(((0, 0.010), (0.36, 0.028), (0.74, 0.018)))]
        rows[0][:, 1] = np.maximum(rows[0][:, 1], -0.012) - 0.018 * (np.cos(t) < 0.3) - 0.026 * (np.arange(n) % 2) * (np.cos(t) < 0.3)
        g.grid("hair", from_head(rows), rigid("head"), caps=(False, True), out=inside)
        a = np.arange(6) * np.pi / 3
        g.grid("bun", from_head([bun_at(a + 0.5 * i, e, 1.05) for i, e in enumerate((-0.55, 0.20, 1.0))]), rigid("head"), caps=(False, True), out=from_head([-0.01, 0.33, 0]))
        if g.lod == 1:
            for side in (-1, 1):
                for turn, v0, v1 in ((76, 0.19, -0.010), (112, 0.23, 0.00), (152, 0.20, -0.035)):
                    curl(g, turn, v0, v1, 0.036, side, sway=0.030, waves=0.8, off=(0.016, 0.030), steps=4, arc=0)
        return
    n = 18
    t = np.arange(n) * 2 * np.pi / n
    ks = (0, 0.16, 0.36, 0.58, 0.80)
    rows = [shell_at(t, np.zeros(n), -0.040) + [0, 0.012, 0]] + [shell_at(t, np.full(n, k), 0.010 * (k > 0)) for k in ks]
    local = np.column_stack([np.tile(t, len(rows)), np.repeat([-0.1, *ks], n)])
    g.grid("hair", from_head(rows), rigid("head"), caps=(False, True), out=inside, local=local)
    # The dark underside between the curls and the neck.
    behind = t[np.cos(t) < 0.25]
    g.grid("under", from_head([shell_at(behind, np.zeros(len(behind)), -0.012)]), rigid("head"), caps=(True, False), out=from_head([0.0, 0.40, 0]))
    m = 8
    a = np.arange(m) * 2 * np.pi / m
    g.grid("bun", from_head([bun_at(a, e, 1.10) for e in (-1.0, -0.35, 0.35, 1.1)]), rigid("head"), caps=(False, True), out=from_head([-0.01, 0.33, 0]))
    # Strands swirling up out of the hair and over the bun, their tips tucked in at the top.
    for i in range(6):
        a0, long = 60 * i + (12 if i % 2 else 0), (150, 120, 165, 130, 145, 115)[i]
        k = np.linspace(0, 1, 9)
        rise = -0.75 + 2.15 * k ** 0.85
        p = bun_at(np.radians(a0 + long * k), rise, 1.02 - 0.07 * step(0.72, 1.0, k) + (0.02 if i % 2 else 0) * np.sin(np.pi * k))
        ribbon(g, p, (0.034, 0.028, 0.032, 0.029, 0.034, 0.028)[i], core=(-0.010, 0.330, 0), high=0.80, ends=(0.8, 0.5), paint=i % 2)

    # The big rolls over the brow, combed from her right temple over to the left and back.
    def sweep(pts, w, paint=0, steps=10, closed=False):
        p = np.asarray(pts, float)
        way = unit(p - [HAIR_U, HAIR_V, 0])
        p[0] -= way[0] * 0.026
        p[-1] -= way[-1] * 0.020
        ribbon(g, spline(p, steps), w, high=0.50, ends=(0.22, 0.20), closed=closed, paint=paint)

    sweep([(0.070, 0.312, 0.070), (0.148, 0.300, 0.026), (0.192, 0.274, -0.040), (0.180, 0.240, -0.110), (0.132, 0.205, -0.158), (0.100, 0.150, -0.176)], 0.041)
    sweep([(0.108, 0.276, 0.120), (0.178, 0.256, 0.070), (0.212, 0.234, 0.012), (0.212, 0.215, -0.040), (0.190, 0.200, -0.085)], 0.036, 1)
    sweep([(0.140, 0.250, -0.085), (0.150, 0.215, -0.135), (0.122, 0.160, -0.172), (0.092, 0.105, -0.184), (0.100, 0.055, -0.176), (0.122, 0.036, -0.158), (0.136, 0.056, -0.146)], 0.028, 0, 12, True)
    sweep([(0.150, 0.250, 0.110), (0.194, 0.216, 0.090), (0.180, 0.186, 0.122), (0.142, 0.160, 0.156), (0.092, 0.156, 0.190), (0.066, 0.184, 0.200)], 0.028, 1)
    sweep([(0.196, 0.236, 0.030), (0.214, 0.208, 0.054), (0.194, 0.182, 0.094), (0.158, 0.158, 0.130), (0.138, 0.128, 0.152)], 0.022)
    sweep([(0.010, 0.330, 0.075), (0.085, 0.322, 0.078), (0.128, 0.290, 0.105), (0.120, 0.244, 0.146), (0.070, 0.205, 0.186)], 0.035, 0)

    # A lock beside her left cheek fills the hollow behind the long roll.
    sweep([(0.168, 0.205, -0.098), (0.150, 0.150, -0.138), (0.132, 0.090, -0.150), (0.122, 0.040, -0.146), (0.134, 0.014, -0.136)], 0.026, 1, 8)
    # A thin strand that slips out of the fringe beside the brow.
    sweep([(0.206, 0.216, -0.050), (0.206, 0.192, -0.078), (0.186, 0.172, -0.104), (0.158, 0.150, -0.128)], 0.017, 0, 7)

    # Waves combed up from the temples and the nape to the bun.
    for i, (a0, a1, v0, v1, w, bow) in enumerate(((66, 96, 0.215, 0.316, 0.036, 9), (104, 128, 0.215, 0.316, 0.038, -9), (142, 160, 0.215, 0.316, 0.038, 9), (-70, -100, 0.215, 0.316, 0.036, -9), (-108, -132, 0.215, 0.316, 0.038, 9), (-146, -168, 0.215, 0.316, 0.038, -9))):
        k = np.linspace(0, 1, 7)
        p, out = on_hair(a0 + (a1 - a0) * k + bow * np.sin(k * 2 * np.pi), v0 + (v1 - v0) * np.sin(k * np.pi / 2), 0.012 * np.sin(np.pi * k) - 0.004)
        ribbon(g, p, w, out, ends=(0.6, 0.7), paint=i % 2)

    def curls(side):
        # bearing, top, foot, half width, sway, waves, phase, ring, way it rolls, share that rolls outward
        for i, (turn, v0, v1, w, sw, tr, ph, hook, way, flick) in enumerate((
            (65, 0.150, 0.050, 0.021, 0.012, 0.8, 0.4, 0.022, -1, 0.0),
            (81, 0.170, 0.026, 0.029, 0.018, 0.8, 2.2, 0.030, 1, 0.0),
            (99, 0.150, 0.016, 0.030, 0.020, 0.8, 0.2, 0.034, -1, 0.80),
            (117, 0.160, 0.010, 0.033, 0.022, 0.8, 3.4, 0.032, 1, 0.45),
            (136, 0.150, 0.020, 0.031, 0.022, 0.8, 1.25, 0.036, -1, 0.80),
            (155, 0.170, 0.010, 0.033, 0.022, 0.8, 4.2, 0.032, 1, 0.50),
            (173, 0.150, 0.020, 0.030, 0.020, 0.8, 0.8, 0.034, -1, 0.70),
            (88, 0.262, 0.150, 0.030, 0.016, 0.7, 1.4, 0.034, 1, 0.0),
            (108, 0.290, 0.168, 0.030, 0.018, 0.7, 4.0, 0.038, -1, 0.85),
            (130, 0.270, 0.130, 0.034, 0.022, 0.8, 0.6, 0.035, 1, 0.55),
            (151, 0.290, 0.176, 0.030, 0.018, 0.7, 3.0, 0.039, -1, 0.85),
        )):
            low = i < 7
            out = flick > 0
            curl(g, turn, v0, v1, w, side, sw, tr, ph if side > 0 else ph + 0.8, (0.000, 0.012) if low else (0.000, 0.026), hook, way, flick, 6 if low else 7, 6 if low and not out else 7, out or 0 < i < 7, i % 2)

    g.both(curls)
    # One long tail curls up behind her right shoulder.
    ribbon(g, spline([(-0.120, 0.010, 0.120), (-0.128, -0.045, 0.140), (-0.120, -0.066, 0.176), (-0.108, -0.045, 0.206), (-0.106, -0.008, 0.212)], 13), 0.016, high=0.9, ends=(0.8, 0.1), closed=True)
    # The zigzag stitched along the lowest roll of the fringe.
    m = 12
    p = PchipInterpolator(np.arange(5), [(0.108, 0.276, 0.120), (0.178, 0.256, 0.070), (0.212, 0.234, 0.012), (0.212, 0.215, -0.040), (0.190, 0.200, -0.085)], axis=0)(np.linspace(0.8, 3.5, m))
    p = p + unit(p - [HAIR_U, HAIR_V, 0]) * 0.0205 + np.column_stack([np.zeros(m), 0.0055 * (-1.0) ** np.arange(m) - 0.003, np.zeros(m)])
    g.grid("grip", from_head(np.array([p - [0, 0.0024, 0], p + [0, 0.0024, 0]])), rigid("head"), closed=False, out=np.tile(from_head([HAIR_U, HAIR_V, 0]), (2 * m, 1)))
    # Two crossed grips.
    for a, b in (((0.128, 0.215, 0.150), (0.098, 0.190, 0.178)), ((0.090, 0.214, 0.172), (0.126, 0.188, 0.166)), ((0.168, 0.196, 0.128), (0.148, 0.172, 0.146))):
        g.grid("grip", from_head(np.array(tube([(*a, 0.0032, 0.0032), (*b, 0.0032, 0.0032)], 3, up=(0.4, 0, 1)))), rigid("head"), caps=(True, True))


# ---------------------------------------------------------------- trunk
TRUNK = [
    # y, half width, front, back
    (0.632, 0.150, 0.152, -0.122), (0.638, 0.196, 0.206, -0.158), (0.668, 0.225, 0.244, -0.184), (0.715, 0.226, 0.236, -0.178), (0.790, 0.196, 0.198, -0.152), (0.860, 0.180, 0.173, -0.138),
    (0.930, 0.170, 0.154, -0.127), (0.990, 0.156, 0.132, -0.118), (1.030, 0.124, 0.108, -0.104), (1.056, 0.094, 0.086, -0.088), (1.070, 0.076, 0.072, -0.074),
]


def droop(turn):
    """The bloused hem hangs lowest at her left front."""
    return -0.032 * np.cos(turn + 0.75) + 0.013 * np.sin(turn * 3 + 0.6)


def trunk_at(turn, y, off=0.0, power=0.88):
    w, f, b = curve(TRUNK, y)
    s, c = np.sin(turn), np.cos(turn)
    mid, half = (f + b) / 2, (f - b) / 2
    y = np.asarray(y, float) + droop(turn) * step(0.80, 0.69, y)
    # The neckline is lower in front.
    y = y - 0.020 * step(1.0, 1.07, y) * (0.5 + 0.5 * c)
    return np.stack([mid + spow(c, power) * (half + off), y * np.ones_like(turn), spow(s, power) * (w + off)], -1)


def trunk_weights(points):
    # The bagged hem gives way to a lifted thigh, so it stays on top of the skirt when she sits.
    rows = []
    for p in points:
        lift, right, up = 0.42 * float(step(0.77, 0.67, p[1])), float(step(-0.180, 0.180, p[2])), float(step(0.70, 0.90, p[1]))
        rows.append([(n, round(w, 4)) for n, w in (("hip", (1 - up) * (1 - lift)), ("torso", up * (1 - lift)), ("legR", lift * right), ("legL", lift * (1 - right))) if w > 1e-3])
    return rows


def shirt_fold(t, y):
    """Cloth sagging into the bloused hem, in metres; the paint shades the same folds."""
    return 0.016 * np.sin(t * 5 + y * 34) * step(0.88, 0.73, y) * step(0.632, 0.664, y) + 0.004 * np.sin(t * 7 - y * 26) * step(1.0, 0.9, y)


def swag(t, y):
    """Creases swinging round the hem where the cloth bags over the waistband: how round the roll is, how deep its groove."""
    roll = np.abs(np.sin(t + y * 46 + 0.7 * np.sin(t * 3)))
    deep = np.clip(0.35 + 0.75 * np.sin(t * 3 + 0.9 + y * 9), 0, 1) * step(0.880, 0.790, y) * step(0.655, 0.680, y)
    return roll, deep


def shirt(g):
    n = [23, 8, 7][g.lod]
    t = np.arange(n) * 2 * np.pi / n
    ys = [[0.632, 0.640, 0.672, 0.718, 0.780, 0.860, 0.930, 0.990, 1.030, 1.056, 1.070], [0.676, 0.72, 0.90, 1.035], [0.68, 0.76, 1.02]][g.lod]
    rows = []
    for y in ys:
        r = trunk_at(t, np.full(n, float(y)))
        if g.lod == 0:
            soft = shirt_fold(t, y)
            r[:, 0] += soft * np.cos(t)
            r[:, 2] += soft * np.sin(t)
        rows.append(r)
    g.grid("shirt", rows, trunk_weights, caps=(False, g.lod > 0), out=np.array([0.02, 0.88, 0]))
    if g.lod:
        return
    # Ribbed neckband.
    m = 11
    t = np.arange(m) * 2 * np.pi / m
    band = [(0.084, 0.080, 1.060), (0.080, 0.076, 1.075), (0.067, 0.065, 1.083), (0.052, 0.051, 1.066)]
    g.grid("collar", [np.column_stack([np.cos(t) * d - 0.001, y - 0.022 * (0.5 + 0.5 * np.cos(t)), np.sin(t) * w]) for w, d, y in band], rigid("torso"), out=np.tile([[0, 1.0, 0]], (4 * m, 1)))
    # What is left when the head comes off.
    a = np.arange(8) * 2 * np.pi / 8
    g.grid("plug", [np.column_stack([np.cos(a) * d, y - 0.010 * np.cos(a), np.sin(a) * w]) for w, d, y in ((0.072, 0.070, 1.040), (0.043, 0.043, 1.044), (0.030, 0.030, 1.060))], rigid("torso"), caps=(False, True), out=[0, 0.9, 0])


SKIRT = [(0.306, 0.236, 0.244, -0.196), (0.318, 0.238, 0.246, -0.198), (0.400, 0.222, 0.227, -0.184), (0.500, 0.202, 0.205, -0.168), (0.600, 0.176, 0.175, -0.146), (0.680, 0.160, 0.156, -0.132), (0.720, 0.152, 0.146, -0.126)]


def skirt_at(turn, y, off=0.0):
    w, f, b = curve(SKIRT, y)
    s, c = np.sin(turn), np.cos(turn)
    fold = 0.021 * step(0.68, 0.36, y) * np.sin(turn * 8 + 0.5 + 0.5 * np.sin(turn * 3)) + 0.006 * np.sin(turn * 16) * step(0.5, 0.68, y)
    mid, half = (f + b) / 2, (f - b) / 2
    return np.stack([mid + spow(c, 0.92) * (half + off + fold), y * np.ones_like(turn) + 0.006 * step(0.4, 0.3, y) * np.sin(turn * 5), spow(s, 0.92) * (w + off + fold)], -1)


def skirt_weights(points):
    """The cloth follows a lifted thigh and hangs over the knee with the shin, so it lies on her lap when she sits.
    A point takes four joints: the hip lets go before the shins take hold, or the cloth would tear between them.
    In front the unused backpack socket takes the shins' place: motion/apron.ts lets it sink onto her lap."""
    rows = []
    for row, p in zip(thigh_weights(points, 1.0, 0.210), points):
        front = float(step(-0.02, 0.15, p[0]))
        hang = 0.52 * float(step(0.46, 0.31, p[1])) * (1 - front)
        lap = LAP * front * float(step(0.58, 0.33, p[1]))
        rows.append([(n, round(w * (1 - lap), 4)) for name, k in row for n, w in (((name, k),) if name == "hip" else ((name, k * (1 - hang)), ("shin" + name[-1], k * hang))) if w > 1e-3] + ([("backpackSocket", round(lap, 4))] if lap > 1e-3 else []))
    return rows


LAP = 0.28


def thigh_weights(points, most=1.0, wide=0.150):
    # Both thighs carry the cloth and hand it over to each other across the front and the back,
    # so it rounds from one knee to the other instead of parting in the middle.
    rows = []
    for p in points:
        low, right = most * float(step(0.70, 0.47, p[1])), float(step(-wide, wide, p[2]))
        rows.append([(n, round(w, 4)) for n, w in (("hip", 1 - low), ("legR", low * right), ("legL", low * (1 - right))) if w > 1e-3])
    return rows


def worn(points):
    """The sides and the back of the cloth hang by a share on the unused left weapon socket too: motion/skirtCloth.ts lets it move as
    the thighs would, and lays the skirt flat on the road and over her legs when she lies on her back."""
    out = []
    for row, p in zip(skirt_weights(points), np.asarray(points, float)):
        share = 0.42 * float(step(0.10, -0.02, p[0]) * step(0.68, 0.42, p[1]))
        w = {n: k for n, k in dict(row).items() if k > 1e-3}
        if share > 0.02:
            # A point takes four joints.
            while len(w) > 3:
                del w[min((n for n in w if n != "backpackSocket"), key=w.get)]
            total = sum(w.values())
            w = {n: k * (1 - share) / total for n, k in w.items()} | {"weaponSocketL": share}
        out.append([(n, round(k, 4)) for n, k in w.items()])
    return out


def skirt(g):
    n = [32, 9, 8][g.lod]
    t = (np.arange(n) + 0.5) * 2 * np.pi / n
    ys = [[0.306, 0.318, 0.400, 0.500, 0.600, 0.712], [0.306, 0.48, 0.70], [0.306, 0.70]][g.lod]
    rows = [skirt_at(t, np.full(n, y)) for y in ys]
    if g.lod == 0:
        # A frayed edge.
        rows[0][:, 1] += np.random.default_rng(3).uniform(-0.007, 0.004, n) + 0.005 * (-1.0) ** np.arange(n)
    g.grid("skirt", rows, worn, out=np.array([0.02, 0.5, 0]))
    # The inside hangs from the very edge and moves with the cloth, so it never swings out below the hem.
    m = [16, 5, 4][g.lod]
    t = t[:: n // m][:m]
    inner = [rows[0][:: n // m][:m], *(skirt_at(t, np.full(m, y), -0.010) for y in ([0.45, 0.60] if g.lod == 0 else [0.52])), np.tile([0.02, 0.665, 0], (m, 1))]
    normal = unit(np.array([0.02, 0.45, 0]) - np.concatenate(inner))
    g.grid("lining", inner, worn, out=np.concatenate(inner) + np.concatenate(inner) * [1, 0, 1] + [0, 0.02, 0], normal=normal)


# ---------------------------------------------------------------- limbs
def wound(g, at, way, r, hold, tip=0.35):
    """What is left when a limb comes off, hidden inside it until then."""
    a = np.arange(8) * np.pi / 4
    across = unit(np.cross(way, [0.0, 0.1, 1.0]))
    rim = np.column_stack([np.cos(a), np.sin(a)])
    disc = at + (rim[:, :1] * across + rim[:, 1:] * np.cross(way, across)) * r
    g.add("wound", np.vstack([disc, at + way * r * tip]), [(i, (i + 1) % 8, 8) for i in range(8)], hold, np.vstack([rim, [[0, 0]]]), out=at - way)


def sleeve(g):
    n = [12, 5, 5][g.lod]

    def one(side):
        k = side_of(side)
        path = [(-0.004, 0.990, 0.070, 0.040, 0.066), (-0.004, 0.972, 0.118, 0.054, 0.084), (0.002, 0.954, 0.162, 0.059, 0.092), (0.010, 0.932, 0.202, 0.067, 0.098), (0.016, 0.910, 0.224, 0.079, 0.104), (0.020, 0.892, 0.234, 0.087, 0.108), (0.023, 0.872, 0.241, 0.091, 0.110)]
        path = path if g.lod == 0 else [path[i] for i in ((1, 3, 6) if g.lod == 1 else (2, 6))]
        rings = tube(path, n)
        if g.lod == 0:
            a = np.arange(n) * 2 * np.pi / n
            for i in (3, 4, 5):
                rings[i] += (0.005 * np.sin(a * 3 + i * 1.8))[:, None] * unit(rings[i] - np.array(path[i][:3]))
        hold = lambda points: [between("torso", "arm" + k, step(0.165, 0.250, abs(p[2]) + 0.22 * (1.03 - p[1]))) for p in points]
        if g.lod:
            g.grid("sleeve", rings * [1, 1, side], hold, caps=(False, True))
            return
        # Rim and inside follow the hem's own ring: a path turning back on itself would twist them shut.
        mid = rings[-1].mean(0)
        rings = np.concatenate([rings, [mid + (rings[-1] - mid) * 0.92 - [0, 0.005, 0], np.array([0.012, 0.925, 0.208]) + (rings[-1] - mid) * 0.52]])
        g.grid("sleeve", rings[:-1] * [1, 1, side], hold, out=np.tile(np.array([0.014, 0.93, 0.205]) * [1, 1, side], (n * (len(rings) - 1), 1)))
        # The dark inside of the open sleeve.
        inner = rings[-2:] * [1, 1, side]
        g.grid("cuff", inner, hold, caps=(False, True), out=np.vstack([(inner * 2 - inner.mean(1, keepdims=True)).reshape(-1, 3), inner[-1:].mean(1) + [0, 0.1, 0]]))
        elbow, wrist, d = J["foreArm" + k], J["hand" + k], ARMS[side][2]
        bend = unit(elbow - J["arm" + k])
        wound(g, np.array([0.006, 0.974, 0.158 * side]), unit(np.array([0.03, 0.10, 0.98 * side])), 0.034, rigid("torso"), 0.4)
        wound(g, elbow - bend * 0.020, bend, 0.030, rigid("arm" + k), 0.3)
        wound(g, wrist - unit(wrist - elbow) * 0.010, unit(wrist - elbow), 0.0220, rigid("foreArm" + k), 0.45)

    g.both(one)


# Each hand: elbow, wrist, the way the fingers point, the way the thumb points, how far the fingers close.
ARMS = {
    1: (J["foreArmR"], J["handR"], unit(np.array([0.36, -0.90, 0.20])), np.array([1.0, 0.1, -0.35]), 0.55),
    -1: (J["foreArmL"], J["handL"], unit(np.array([0.53, 0.84, -0.02])), np.array([-0.62, 0.20, 0.75]), 1.05),
}


def arms(g):
    def one(side):
        k = side_of(side)
        elbow, wrist, d, thumb, curl = ARMS[side]
        shoulder = J["arm" + k]
        thumb = unit(thumb - d * (d @ thumb))
        back = np.cross(d, thumb) * side
        fore = unit(wrist - elbow)
        above = lambda t: elbow + (shoulder - elbow) * t

        def weights(points):
            out = []
            for p in points:
                along, past = (p - elbow) @ unit(elbow - shoulder), (p - wrist) @ fore
                bend = 0.5 * along / 0.035 + 0.5
                if (p - elbow) @ fore < 0.075:
                    out.append(between("arm" + k, "foreArm" + k, step(-0.034, 0.034, (p - elbow) @ unit(fore + unit(elbow - shoulder)))))
                else:
                    out.append(between("foreArm" + k, "hand" + k, step(-0.030, 0.014, past)))
            return out

        hand = lambda t, a=0.0, o=0.0: wrist + (d * t + thumb * a + back * o) * 1.1
        if g.lod:
            if g.lod == 1:
                path = [(*above(0.30), 0.022, 0.022), (*(elbow + fore * 0.03), 0.032, 0.032), (*hand(-0.004), 0.026, 0.026), (*hand(0.060), 0.021, 0.040), (*hand(0.128, 0.0, -0.010), 0.010, 0.024)]
            else:
                path = [(*above(0.1), 0.024, 0.024), (*hand(0.0), 0.028, 0.030), (*hand(0.125), 0.012, 0.026)]
            g.grid("arm", tube(path, 4, up=thumb, side=side), weights, caps=(False, True), role=-1)
            r = 0.017 if g.lod == 1 else 0.021
            g.grid("arm", tube([(*hand(0.010, 0.012), r, r), (*hand(0.060, 0.048, -0.014), r * 0.7, r * 0.6)], 3, up=back, side=side), rigid("hand" + k), caps=(False, g.lod == 1), role=-1)
            return
        mid = lambda t: elbow + fore * np.linalg.norm(wrist - elbow) * t
        path = [(*above(0.24), 0.030, 0.031), (*above(0.12), 0.037, 0.038), (*(mid(0.03) + unit(fore + unit(shoulder - elbow)) * 0.008), 0.037, 0.039), (*mid(0.30), 0.036, 0.037), (*mid(0.66), 0.031, 0.032), (*mid(0.96), 0.0245, 0.028),
                (*hand(0.024, 0.002), 0.0245, 0.034), (*hand(0.052, 0.001), 0.0245, 0.0415), (*hand(0.070, -0.001), 0.0125, 0.0385)]
        g.grid("arm", tube(path, 10, up=thumb, side=side), weights, caps=(False, True), role=-1)
        for i, (a, long, fan) in enumerate(((0.0275, 1.10, 0.20), (0.0092, 1.22, 0.05), (-0.0096, 1.16, -0.11), (-0.0275, 0.94, -0.28))):
            way = unit(d + thumb * fan * (1.0 if side > 0 else 1.6))
            at, ang, p = hand(0.054, a, 0.001), 0.10, []
            r = 0.0122 - 0.0014 * (i == 3)
            for length, turn, w in ((0.0, 0.0, 1.0), (0.025, 0.20, 1.04), (0.024, 0.40, 0.98), (0.020, 0.34, 0.95), (0.008, 0.10, 0.55)):
                ang += turn * curl * (1 + 0.15 * i)
                at = at + (way * np.cos(ang) - back * np.sin(ang)) * length * long
                p.append((*at, r * w, r * w))
            g.grid("finger", tube(p, 5, up=thumb, side=side), rigid("hand" + k), caps=(False, True), role=-1)
        p = [(*hand(0.008, 0.014, -0.004), 0.0175, 0.0190), (*hand(0.030, 0.037, -0.012), 0.0150, 0.0160), (*hand(0.047, 0.055, -0.020), 0.0132, 0.0138), (*hand(0.066, 0.062, -0.030), 0.0130, 0.0130), (*hand(0.079, 0.061, -0.038), 0.0070, 0.0070)]
        g.grid("finger", tube(p, 5, up=back, side=side), rigid("hand" + k), caps=(False, True), role=-1)

    g.both(one)


def legs(g):
    n = [10, 5, 4][g.lod]
    rows = [(0.610, 0.024, 0.088, 0.058, 0.064), (0.520, 0.024, 0.097, 0.060, 0.066), (0.440, 0.022, 0.104, 0.060, 0.065), (0.370, 0.018, 0.112, 0.059, 0.064), (0.300, 0.014, 0.119, 0.055, 0.059), (0.235, 0.004, 0.127, 0.052, 0.056), (0.170, -0.003, 0.137, 0.044, 0.048), (0.105, -0.002, 0.148, 0.037, 0.040)]
    rows = rows if g.lod == 0 else [rows[i] for i in ((2, 5, 7) if g.lod == 1 else (2, 7))]

    def one(side):
        k = side_of(side)

        def weights(points):
            # The thigh top moves with the skirt over it, so it never comes through.
            return [thigh_weights([p])[0] if p[1] > 0.41 else between("leg" + k, "shin" + k, step(0.375, 0.300, p[1])) if p[1] > 0.20 else between("shin" + k, "foot" + k, 0.8 * step(0.165, 0.110, p[1])) for p in points]

        if g.lod == 0:
            wound(g, np.array([0.016, J["shin" + k][1] + 0.026, 0.114 * side]), np.array([0.0, -1.0, 0.0]), 0.047, rigid("leg" + k), 0.2)
            wound(g, np.array([0.024, 0.570, 0.093 * side]), np.array([0.0, -1.0, 0.0]), 0.046, between("hip", "leg" + k, 0.45), 0.2)
        g.grid("leg", np.array([tube([(x, y, z, w, d), (x, y - 0.1, z, w, d)], n)[0] for y, x, z, w, d in rows]) * [1, 1, side], weights, role=-1)

    g.both(one)


YAW = 0.20
HEEL, TOE = -0.072, 0.200


def shoe_point(a, h, w, side=1):
    """Along the shoe, up, across towards the outside."""
    c = J["footR"]
    return np.stack([c[0] + a * np.cos(YAW) - w * np.sin(YAW), np.asarray(h, float) + 0 * a, (c[2] - 0.004 + a * np.sin(YAW) + w * np.cos(YAW)) * side], -1)


def shoe_ring(t, y, heel, toe, half, slope=0.0, side=1):
    s, co = spow(np.sin(t), 0.86), spow(np.cos(t), 0.86)
    a = (toe + heel) / 2 + co * (toe - heel) / 2
    along = np.clip((a - HEEL) / (TOE - HEEL), 0, 1)
    w = s * half * (0.84 + 0.22 * step(0.15, 0.75, along))
    return shoe_point(a, y + slope * along, w, side)


def shoes(g):
    n = [14, 6, 4][g.lod]
    t = np.arange(n) * 2 * np.pi / n

    def one(side):
        k = side_of(side)
        c = J["foot" + k]
        ring = lambda *r: shoe_ring(t, *r, side=side)
        core = shoe_point(np.array(0.05), 0.03, np.array(0.0), side)
        if g.lod:
            rows = [ring(0.0, HEEL, TOE, 0.060), ring(0.070, HEEL + 0.004, TOE - 0.008, 0.058), ring(0.150, -0.054, 0.050, 0.044)]
            g.grid("upper", rows if g.lod == 1 else [rows[0], ring(0.100, HEEL, TOE - 0.05, 0.054)], rigid("foot" + k), caps=(True, True), out=core)
            return
        g.grid("sole", [ring(0.0, HEEL + 0.006, TOE - 0.006, 0.057), ring(0.005, HEEL, TOE, 0.062), ring(0.040, HEEL - 0.001, TOE + 0.001, 0.063), ring(0.046, HEEL + 0.008, TOE - 0.008, 0.055)], rigid("foot" + k), caps=(True, False), out=core)
        upper = [ring(0.040, HEEL + 0.005, TOE - 0.007, 0.056), ring(0.070, HEEL + 0.002, TOE - 0.007, 0.058), ring(0.092, HEEL + 0.004, TOE - 0.024, 0.054), ring(0.108, HEEL + 0.006, 0.136, 0.049), ring(0.119, HEEL + 0.007, 0.082, 0.047), ring(0.134, HEEL + 0.004, 0.052, 0.050), ring(0.130, HEEL + 0.018, 0.040, 0.038)]
        g.grid("upper", upper, rigid("foot" + k), caps=(False, True), out=shoe_point(np.array(0.02), 0.05, np.array(0.0), side))
        at = lambda a, h, w: shoe_point(np.array(float(a)), float(h), np.array(float(w)), side)
        # Padded tongue standing up in front of the ankle.
        rows = [[at(x + 0.010 * (abs(q) - 1) * -1, h, q * w) for q in (-1, -0.5, 0.5, 1)] for x, h, w in ((0.090, 0.110, 0.027), (0.060, 0.136, 0.029), (0.047, 0.162, 0.027))]
        behind = [[p - (at(0.012, 0, 0) - at(0, 0, 0)) for p in rows[-1]], [p - (at(0.014, 0, 0) - at(0, 0, 0)) for p in rows[1]]]
        g.grid("tongue", rows + behind[:1], rigid("foot" + k), closed=False, out=np.repeat([at(0.02, 0.13, 0)], 16, 0))
        # Laces: three bars and a bow.
        for x, h, w in ((0.130, 0.112, 0.033), (0.106, 0.120, 0.033), (0.084, 0.129, 0.032)):
            path = [(*at(x - 0.012, h - 0.016, -w * 1.1), 0.0062, 0.0050), (*at(x, h + 0.004, 0.0), 0.0062, 0.0050), (*at(x - 0.012, h - 0.016, w * 1.1), 0.0062, 0.0050)]
            g.grid("lace", tube(path, 4, up=(0.5, 1, 0)), rigid("foot" + k))
        for q in (-1, 1):
            path = [(*at(0.076, 0.141, 0), 0.0050, 0.0050), (*at(0.080, 0.153, q * 0.024), 0.0125, 0.0065), (*at(0.074, 0.149, q * 0.047), 0.0135, 0.0065), (*at(0.070, 0.137, q * 0.055), 0.0060, 0.0040)]
            g.grid("lace", tube(path, 4, up=(1, 0.3, 0)), rigid("foot" + k), caps=(False, True))
        g.grid("lace", tube([(*at(0.070, 0.141, 0), 0.009, 0.010), (*at(0.088, 0.144, 0), 0.008, 0.009)], 4, up=(0, 1, 0)), rigid("foot" + k), caps=(False, True))

    g.both(one)


def sculpt(lod):
    g = Body(lod)
    head(g)
    hair(g)
    shirt(g)
    skirt(g)
    sleeve(g)
    arms(g)
    legs(g)
    shoes(g)
    g.v, g.f, g.part, g.local, g.role = np.array(g.v), np.array(g.f), np.array(g.part), np.array(g.local), np.array(g.role)
    g.twin, g.flip = np.array(g.twin), np.array(g.flip)
    # A left curl borrows from a right one that may borrow itself.
    while len(again := np.flatnonzero((g.twin >= 0) & (g.twin[g.twin] >= 0))):
        g.twin[again] = g.twin[g.twin[again]]
    g.n = normals(g)
    return g


def normals(g):
    """Smooth over each sheet; a sleeve and the shoulder it leaves share theirs where they meet."""
    n, f = np.zeros_like(g.v), g.f
    face = np.cross(g.v[f[:, 1]] - g.v[f[:, 0]], g.v[f[:, 2]] - g.v[f[:, 0]])
    for k in range(3):
        np.add.at(n, f[:, k], face)
    n = unit(n)
    own = np.array(g.n)
    n = np.where(np.isfinite(own), own, n)
    a, b = np.flatnonzero(g.part == "shirt"), np.flatnonzero(g.part == "sleeve")
    old = n.copy()
    for one, two in ((a, b), (b, a)):
        far, i = cKDTree(g.v[two]).query(g.v[one], k=3)
        share = 0.5 * step(0.120, 0.025, far[:, :1])
        n[one] = unit(old[one] * (1 - share) + old[two][i].mean(1) * share)
    return n


if __name__ == "__main__":
    for lod in range(3):
        b = sculpt(lod)
        names, count = np.unique(b.part[b.f[:, 0]], return_counts=True)
        print(lod, len(b.f), dict(zip(names.tolist(), count.tolist())), b.v.min(0).round(3), b.v.max(0).round(3))
