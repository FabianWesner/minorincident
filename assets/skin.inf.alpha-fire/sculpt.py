"""The fire Alpha, authored from nothing on the rest joints of his rig.

Rig metres: x forward, y up, z to his right. He rests in a deep crouch with both arms held out. Every
piece is its own sheet with its own weights, so a raised arm never drags the coat. The head is drawn in
its own frame (forward, up, side from the head joint, in units of SIZE) and tipped up by TILT, as the rig
carries it. `sculpt(lod)` returns the Body.
"""

import json
from pathlib import Path

import numpy as np
from scipy.interpolate import PchipInterpolator
from scipy.spatial import Delaunay

ROOT = Path(__file__).resolve().parents[2]
RIG = json.loads((ROOT / ".cache/assets/figures/inf.alpha-fire.lod0.json").read_text())["bones"]
NAMES = [b["name"] for b in RIG]
J = {b["name"]: np.array(b["point"], float) for b in RIG}
TILT, SIZE = 0.28, 0.96
SHIFT = np.array([0.170, 0.050])
NECK = np.array([J["head"][0], J["head"][1], 0.0])
C, S = np.cos(TILT), np.sin(TILT)
# Eyes and mouth in the head frame: height, half spacing, half sizes.
EYE_V, EYE_W, EYE_RW, EYE_RV = 0.199, 0.062, 0.036, 0.0225
MOUTH_V, MOUTH_W, MOUTH_H = 0.043, 0.063, 0.046
# Near 2 is round, below it has corners; TAPER draws the upper lip together under the nose and spreads the jaw.
SNARL, TAPER = 1.62, 0.28
# Helmet: height of the brim, middle, half depth and half width of the dome, reach of the brim.
BRIM_V, HELMET_U, HAT_U, HAT_W, REACH = 0.272, 0.066, 0.230, 0.228, 1.390
# Where the neck is severed, and which way it faces.
SEVER, SEVER_WAY = np.array([0.395, 1.800, 0.0]), np.array([0.40, 0.92, 0.0])
# The raw end leans a little with the head, so it never shows below a lifted chin; it still belongs to the trunk.
SEVERED = [("torso", 0.75), ("head", 0.25)]


def from_head(q):
    q = np.asarray(q, float)
    u, v = q[..., 0] * SIZE + SHIFT[0], q[..., 1] * SIZE + SHIFT[1]
    return np.stack([NECK[0] + u * C - v * S, NECK[1] + u * S + v * C, q[..., 2] * SIZE], -1)


def to_head(p):
    x, y = p[..., 0] - NECK[0], p[..., 1] - NECK[1]
    return np.stack([(x * C + y * S - SHIFT[0]) / SIZE, (-x * S + y * C - SHIFT[1]) / SIZE, p[..., 2] / SIZE], -1)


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
            if on and self.lod:
                # Far away a flat lid does without a middle.
                k = row * n
                faces += [(k, k + i + 1, k + i) if row == 0 else (k, k + i, k + i + 1) for i in range(1, n - 1)]
            elif on:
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
    (-0.095, 0.048, 0.146, -0.030), (-0.074, 0.070, 0.184, -0.055), (-0.040, 0.088, 0.190, -0.085), (0.010, 0.106, 0.186, -0.120), (0.070, 0.124, 0.184, -0.145),
    (0.140, 0.150, 0.188, -0.163), (0.210, 0.156, 0.186, -0.170), (0.280, 0.170, 0.180, -0.170), (0.340, 0.168, 0.165, -0.160), (0.400, 0.130, 0.140, -0.135),
]


def mouth_r(w, v):
    """1 on the edge of the opening. It gapes wider below than above."""
    y = (v - MOUTH_V) / MOUTH_H
    wide = MOUTH_W * (1 - TAPER * y)
    return (np.abs(w / wide) ** SNARL + np.abs(y) ** SNARL) ** (1 / SNARL)


def eye_r(w, v):
    a = np.abs(w) - EYE_W
    return np.hypot(a / EYE_RW, (v - EYE_V - a * 0.16) / EYE_RV)


def face_at(turn, v):
    """turn 0 is straight ahead, positive to his right."""
    w0, f, b = curve(FACE, v)
    s, c = np.sin(turn), np.cos(turn)
    w = spow(s, 0.84) * w0
    u = np.where(c > 0, spow(c, 0.62) * f, spow(c, 0.9) * -b)
    a = np.abs(w)
    ahead = step(0.0, 0.45, c)
    bump = lambda cw, cv, rw, rv: np.exp(-(((a - cw) / rw) ** 2) - ((v - cv) / rv) ** 2)
    e, m = eye_r(w, v), mouth_r(w, v)
    # Nose, nostrils and the bridge.
    lift = 0.084 * np.exp(-((a / 0.022) ** 2)) * step(0.262, 0.150, v) * step(0.122, 0.140, v)
    lift += 0.032 * bump(0.025, 0.146, 0.013, 0.015) + 0.022 * bump(0, 0.225, 0.017, 0.03)
    # A heavy brow over deep sockets, high cheekbones and the hollow below them.
    lift += 0.044 * np.exp(-(((v - 0.238 - (a - 0.05) * 0.34) / 0.016) ** 2)) * step(0.012, 0.03, a) * step(0.14, 0.09, a)
    lift -= 0.026 * np.exp(-((e / 1.75) ** 4))
    lift += 0.019 * np.sqrt(np.clip(1 - (e / 1.02) ** 2, 0, 1))
    lift += 0.036 * bump(0.104, 0.146, 0.026, 0.022)
    lift -= 0.036 * bump(0.099, 0.070, 0.022, 0.044)
    lift += 0.020 * np.exp(-(((m - 1.0) / 0.55) ** 2)) + 0.013 * np.exp(-(((m - 1.13) / 0.11) ** 2))
    lift += 0.036 * bump(0, -0.054, 0.036, 0.022)
    lift -= 0.070 * step(1.02, 0.72, m)
    return np.stack([u + lift * ahead, v * np.ones_like(u), w], -1)


def turn_of(w, v):
    w0 = curve(FACE, v)[0]
    return np.arcsin(np.clip(spow(np.clip(w / w0, -1, 1), 1 / 0.84), -1, 1))


def head(g):
    if g.lod:
        turns = np.radians([-110, -45, 0, 45, 110] if g.lod == 1 else [-110, -40, 0, 40, 110])
        vs = [-0.088, -0.01, 0.070, 0.16, 0.37] if g.lod == 1 else [-0.08, 0.07, 0.37]
        rows = []
        for v in vs:
            r = face_at(turns, np.full(len(turns), v))
            if v == 0.070:
                r[:, 0] = np.maximum(r[:, 0], 0.115 * np.cos(turns))
            rows.append(r)
        g.grid("face", from_head(rows), rigid("head"), closed=False, out=from_head([0, 0.15, 0]))
        return
    pts = []  # turn, v
    ring = lambda n, k, fn: [fn(a, k) for a in np.linspace(0, 2 * np.pi, n, endpoint=False)]

    def lip(a, k):
        y = MOUTH_V + spow(np.sin(a), 2 / SNARL) * MOUTH_H * k
        w = spow(np.cos(a), 2 / SNARL) * MOUTH_W * k * (1 - TAPER * (y - MOUTH_V) / MOUTH_H)
        return w, y

    for n, k in ((8, 0.34), (16, 0.72), (22, 0.90), (24, 1.02), (24, 1.15), (20, 1.36)):
        pts += [(turn_of(w, v), v) for w, v in ring(n, k, lip) if v > -0.074]
    for side in (-1, 1):
        def lid(a, k, side=side):
            x = np.cos(a) * EYE_RW * k
            return side * (EYE_W + x), EYE_V + np.sin(a) * EYE_RV * k + x * 0.16

        for n, k in ((1, 0.0), (8, 0.55), (14, 0.98), (14, 1.30), (12, 1.95)):
            pts += [(turn_of(w, v), v) for w, v in ring(n, k, lid)]
    for v, ws in ((0.250, (0, 0.016)), (0.230, (0, 0.013, 0.026)), (0.212, (0, 0.013)), (0.190, (0, 0.011, 0.023)), (0.168, (0, 0.010, 0.021)), (0.156, (0, 0.010, 0.022, 0.033)), (0.143, (0, 0.011, 0.026)), (0.130, (0, 0.018, 0.038))):
        pts += [(turn_of(s * w, v), v) for w in ws for s in ((1,) if w == 0 else (-1, 1))]
    fixed = np.array(pts, float)
    for v in (-0.095, -0.070, -0.034, 0.012, 0.060, 0.106, 0.150, 0.200, 0.250, 0.335):
        for t in np.radians([-180, -96, -76, -60, -46, -34, -22, -11, 0, 11, 22, 34, 46, 60, 76, 96, 180]):
            q = np.array([t, v])
            if abs(t) < 1.5 and eye_r(np.sin(t) * 0.15, v) < 2.4:
                continue
            if np.min(np.hypot((fixed[:, 0] - t) * 0.17, fixed[:, 1] - v)) > 0.0165:
                w = np.sin(t) * 0.12
                if abs(t) < 1.4 and mouth_r(w, v) < 1.3:
                    continue
                pts.append(tuple(q))
    pts = np.array(pts, float)
    # The seam behind is the same place twice.
    tri = Delaunay(pts * [0.17, 1]).simplices
    q = face_at(pts[:, 0], pts[:, 1])
    p2 = pts[tri] * [0.17, 1]
    flat = lambda m: (m[:, 1, 0] - m[:, 0, 0]) * (m[:, 2, 1] - m[:, 0, 1]) - (m[:, 1, 1] - m[:, 0, 1]) * (m[:, 2, 0] - m[:, 0, 0])
    area = np.abs(flat(p2))
    tri = tri[area > 1e-6]
    n = len(q)
    points = np.vstack([q, [[0.045, -0.106, 0]]])
    low = np.flatnonzero(pts[:, 1] < -0.094)
    low = low[np.argsort(pts[low, 0])]
    # One winding for the whole sheet.
    turn = flat(pts[tri]) < 0
    tri[turn] = tri[turn][:, ::-1]
    under = [(n, low[i + 1], low[i]) for i in range(len(low) - 1)]
    g.add("face", from_head(points), np.vstack([tri, under]), rigid("head"), np.vstack([pts, [[0, -0.105]]]), out=from_head([0.0, 0.15, 0]))
    teeth(g)
    # Tongue.
    t = np.array([(0.105, 0.018, 0, 0.034, 0.012), (0.135, 0.022, 0, 0.034, 0.011), (0.155, 0.015, 0, 0.026, 0.009), (0.164, 0.011, 0, 0.011, 0.004)])
    g.grid("tongue", from_head(tube(t, 5, up=(0, 1, 0))), rigid("head"), caps=(False, True))
    for side in (-1, 1):
        ear(g, side)


def teeth(g):
    # Angle round the opening, length, half width. Uneven on purpose.
    up = [(28, 0.017, 0.0085), (43, 0.022, 0.0100), (58, 0.031, 0.0110), (73, 0.021, 0.0115), (90, 0.024, 0.0125), (107, 0.022, 0.0115), (122, 0.034, 0.0110), (138, 0.021, 0.0110)]
    down = [(206, 0.018, 0.0085), (220, 0.023, 0.0095), (235, 0.029, 0.0105), (250, 0.022, 0.0110), (264, 0.026, 0.0110), (279, 0.022, 0.0110), (293, 0.023, 0.0105), (308, 0.031, 0.0105), (321, 0.021, 0.0095)]
    for deg, long, r in up + down:
        r, long = r * 0.80, long * 0.72
        a = np.radians(deg)
        s = 1 if deg < 180 else -1
        k = 0.955
        y = MOUTH_V + spow(np.sin(a), 2 / SNARL) * MOUTH_H * k
        w = spow(np.cos(a), 2 / SNARL) * MOUTH_W * k * (1 - TAPER * (y - MOUTH_V) / MOUTH_H)
        root = face_at(turn_of(np.array(w * 1.06), np.array(y)), np.array(MOUTH_V + (y - MOUTH_V) * 1.1))
        root = np.array([min(root[0] - 0.008, 0.205), y + s * 0.006, w])
        lean = np.array([0.06, -s, -np.sign(w) * 0.12 * abs(w) / MOUTH_W])
        across = np.array([-abs(w) / MOUTH_W * 1.0 * np.sign(w) - w * 2, 0, 1.0])
        across /= np.linalg.norm(across)
        deep = np.cross(across, lean)
        deep /= np.linalg.norm(deep)
        face = deep * (np.sign(deep[0]) or 1)
        rows = []
        for t, k in ((0, 0.86), (0.5, 1.0), (1.0, 0.45)):
            c = root + lean * long * t
            rows.append([c + across * r * k, c + face * r * 0.7 * k, c - across * r * k])
        g.grid("tooth", from_head(rows), rigid("head"), closed=False, out=from_head(root - face * 0.05))


def ear(g, side):
    """A flat shell against the skull: broad above, a lobe below, its back edge standing off, a hollow inside the rim."""
    a = np.radians([90, 45, 5, -35, -80, -120, 175, 130])
    tall, wide = np.array([0.054, 0.050, 0.010, -0.022, -0.052, -0.046, 0.004, 0.040]), np.array([-0.004, -0.028, -0.040, -0.030, -0.010, 0.010, 0.018, 0.016])
    # The front edge grows out of the cheek, the back edge flares.
    flare = 0.5 - wide / 0.058
    at = lambda k, z, lift: np.column_stack([0.028 + wide * k, 0.196 + tall * k, side * (z + lift * flare)])
    rings = [at(0.80, 0.137, 0.0), at(1.0, 0.155, 0.032), at(0.72, 0.154, 0.026), at(0.34, 0.151, 0.006)]
    g.grid("ear", from_head(rings), rigid("head"), caps=(False, True), out=from_head([0.025, 0.196, side * 0.13]), local=np.column_stack([np.tile(np.arange(8) / 8, 4), np.repeat([1.3, 1.0, 0.66, 0.3], 8)]))


def ring_at(turn, ru, rw, v, power=0.96):
    return np.stack([HELMET_U + spow(np.cos(turn), power) * ru, v * np.ones_like(turn), spow(np.sin(turn), power) * rw], -1)


DOME = [(0.0, 1.0), (0.056, 0.985), (0.108, 0.940), (0.160, 0.860), (0.206, 0.745), (0.244, 0.595), (0.272, 0.415), (0.289, 0.215), (0.296, 0.0)]


def dome(turn, k):
    """k runs 0 at the brim to 1 on the crown."""
    d = np.array(DOME)
    at = np.linspace(0, 1, len(d))
    h, r = np.interp(k, at, d[:, 0]), np.interp(k, at, d[:, 1])
    q = ring_at(turn, HAT_U * r, HAT_W * r, BRIM_V + 0.008 + h)
    # The crown sits a little forward, as leather helmets do.
    q[..., 0] += 0.045 * (h / 0.296) ** 2
    return q


def brim_at(turn, k, dv=0.0):
    """The wide brim: longer behind and drooping there and at the sides."""
    q = ring_at(turn, HAT_U * k, HAT_W * k * (1 + 0.03 * (k - 1)), BRIM_V + dv)
    out = np.clip((k - 1) / (REACH - 1), 0, 1.2)
    q[..., 0] += out * (0.012 * np.clip(np.cos(turn), 0, 1) - 0.022 * np.clip(-np.cos(turn), 0, 1))
    q[..., 1] += out * (0.006 * np.cos(2 * turn) - 0.012 * np.clip(-np.cos(turn), 0, 1))
    return q


def helmet(g):
    n = [24, 8, 6][g.lod]
    t = np.arange(n) * 2 * np.pi / n + (0 if g.lod == 0 else np.pi / n)
    ks = [[0, 0.20, 0.42, 0.61, 0.77, 0.90], [0, 0.40, 0.70], [0, 0.5]][g.lod]
    core = from_head([HELMET_U, BRIM_V, 0])
    # Eight gores: the seams stand proud of the panels.
    gore = lambda k: dome(t, k) + (np.column_stack([np.cos(t), 0.3 + 0 * t, np.sin(t)]) * (0.007 * (np.arange(n) % 3 == 0))[:, None] * (1 - k**3) if g.lod == 0 else 0)
    top = np.vstack([gore(ks[-1]), [dome(np.array(0.0), 1.0)]])
    g.grid("shell", from_head([gore(k) for k in ks]), rigid("head"), out=core)
    g.add("shell", from_head(top), [(i, (i + 1) % n, n) for i in range(n)], rigid("head"), out=core)
    rows = [[(0.80, 0.004), (REACH - 0.02, -0.016), (REACH + 0.026, 0.000), (REACH - 0.025, 0.015), (0.985, 0.018)], [(0.7, 0.0), (REACH + 0.02, 0.0), (0.98, 0.022)], [(REACH, 0.0), (0.96, 0.020)]][g.lod]
    mid = from_head(brim_at(t, 1.17, 0.002))
    g.grid("brim", from_head([brim_at(t, *r) for r in rows]), rigid("head"), out=np.tile(mid, (len(rows), 1)), local=np.column_stack([np.tile(t, len(rows)), np.repeat([r[0] for r in rows], n)]))
    if g.lod:
        # The inside is shut, so nobody looks through the hat once he lies down.
        g.grid("liner", from_head([ring_at(t, HAT_U * 0.98, HAT_W * 0.98, BRIM_V + 0.004)]), rigid("head"), caps=(False, True), out=from_head([HELMET_U, BRIM_V + 0.3, 0]))
    if g.lod == 0:
        # Webbing across the inside, so nobody looks through the hat.
        g.grid("liner", from_head([ring_at(t[::2], HAT_U * k, HAT_W * k, BRIM_V + 0.012 + dv) for k, dv in ((0.97, 0.0), (0.4, 0.05))]), rigid("head"), caps=(False, True), out=from_head([HELMET_U, BRIM_V + 0.3, 0]))
        band(g, t)
        comb(g, core)
    shield(g)


def band(g, t):
    """The strap round the foot of the dome."""
    t = t[::2]
    rows = [ring_at(t, HAT_U * k, HAT_W * k, BRIM_V + dv) for k, dv in ((1.055, 0.010), (1.050, 0.044), (0.98, 0.052))]
    g.grid("strap", from_head(rows), rigid("head"), out=np.tile(from_head([HELMET_U, BRIM_V + 0.03, 0]), (3 * len(t), 1)))


def comb(g, core):
    """The raised ridge from the crest of the shield over the crown to the back."""
    run = [(0.0, k) for k in (0.52, 0.66, 0.80, 0.93)] + [(np.pi, k) for k in (0.93, 0.78, 0.60, 0.40, 0.18)]
    c = np.array([dome(np.array(a), k) for a, k in run])
    d = np.gradient(c, axis=0)
    d /= np.linalg.norm(d, axis=1, keepdims=True)
    up = np.column_stack([-d[:, 1], d[:, 0], 0 * d[:, 0]])
    up *= np.sign(np.einsum("ij,ij->i", up, c - [HELMET_U, BRIM_V, 0]))[:, None]
    prof = [(-0.030, -0.012), (-0.013, 0.016), (0.013, 0.016), (0.030, -0.012)]
    high = np.array([0.6, 1.0, 1.25, 1.3, 1.25, 1.1, 1.0, 0.9, 0.6])
    g.grid("ridge", from_head([[p + [0, 0, w] + u * l * h for w, l in prof] for p, u, h in zip(c, up, high)]), rigid("head"), closed=False, out=core)


# The shield's outline: height on the dome, half width in turn, how far it stands off.
SHIELD = [(0.030, 0.62, 0.030), (0.045, 0.70, 0.034), (0.110, 0.74, 0.030), (0.180, 0.80, 0.030), (0.200, 0.52, 0.030), (0.232, 0.22, 0.034), (0.250, 0.05, 0.036)]


def shield_at(s, h, half, off):
    """s runs -1 to 1 from his left to his right."""
    d = np.array(DOME)
    r = np.interp(h, d[:, 0], d[:, 1])
    turn = s * half * np.minimum(1.0, 1 / r**0.4)
    q = ring_at(turn, HAT_U * r + off, HAT_W * r + off, BRIM_V + 0.008 + h)
    q[..., 0] += 0.045 * (h / 0.296) ** 2 + 0.012 * h / 0.2
    return q


def shield(g):
    """The leather front piece with the number on it, pointed at the top."""
    rows = SHIELD if g.lod == 0 else [SHIELD[0], SHIELD[3], SHIELD[6]] if g.lod == 1 else [SHIELD[0], SHIELD[3]]
    s = np.linspace(-1, 1, [7, 3, 2][g.lod])
    face = np.array([shield_at(s, *r) for r in rows])
    if g.lod == 2:
        face[:, :, 0] += 0.04
    u, v = np.meshgrid(s, [r[0] for r in rows])
    core = from_head([HELMET_U, BRIM_V + 0.10, 0])
    # `local` holds real metres across and up, for the number.
    across = face[..., 2]
    g.grid("shield", from_head(face), rigid("head"), closed=False, out=core, local=np.column_stack([across.ravel(), v.ravel()]))
    if g.lod:
        return
    # Its thickness, back to the dome.
    line = np.concatenate([face[:, 0], face[-1, 1:], face[::-1, -1][1:], face[0, ::-1][1:-1]])
    inner = np.stack([HELMET_U + (line[:, 0] - HELMET_U) * 0.86, line[:, 1] - 0.004, line[:, 2] * 0.90], -1)
    g.grid("edge", from_head([line, inner]), rigid("head"), out=np.tile(from_head([HELMET_U + 0.2, BRIM_V + 0.10, 0]), (2 * len(line), 1)))
    # The bright stud under the peak.
    o = shield_at(np.array(0.0), 0.206, 0.5, 0.030)
    a = np.linspace(0, 2 * np.pi, 7, endpoint=False)
    disc = lambda r, d: o + np.column_stack([0 * a + d - 0.35 * r * np.sin(a), r * np.sin(a), r * np.cos(a)])
    g.grid("stud", from_head([disc(0.021, 0.0), disc(0.017, 0.014)]), rigid("head"), caps=(False, True), out=from_head(o - [0.05, 0, 0]))


# turn from ahead, top height, tip height, tip turn, half width, how far it stands off: long waves blown back over the shoulders
LOCKS = [
    (82, 0.250, 0.105, 84, 0.022, 0.006), (98, 0.262, 0.070, 112, 0.044, 0.110), (112, 0.256, 0.015, 124, 0.056, 0.215), (126, 0.262, -0.030, 136, 0.060, 0.290), (140, 0.256, 0.050, 148, 0.060, 0.315),
    (153, 0.262, -0.035, 160, 0.062, 0.330), (168, 0.256, 0.000, 172, 0.062, 0.345), (160, 0.236, 0.080, 178, 0.058, 0.235),
]


def hair(g):
    if g.lod:
        t = np.radians([84, 132, 180, 228, 276] if g.lod == 1 else [95, 150, 210, 265])
        rows = []
        for v, off in ((0.275, 0.10), (-0.05, 0.13)):
            r = face_at(np.abs((t + np.pi) % (2 * np.pi) - np.pi), np.full(len(t), v))
            r[:, 2] = np.abs(r[:, 2]) * np.sign(np.sin(t))
            back = np.clip(-np.cos(t) + 0.4, 0, 1)
            rows.append(r + np.column_stack([np.cos(t) * off * back, 0 * t, np.sin(t) * off * back]))
        g.grid("hair", from_head(rows), rigid("head"), closed=False, out=from_head([0.05, 0.2, 0]))
        return
    t = np.radians(np.linspace(96, 264, 9))
    rows = []
    for v, off in ((0.275, 0.030), (0.19, 0.045), (0.10, 0.060), (0.02, 0.050)):
        r = face_at(t, np.full(len(t), v))
        off = np.where((np.arange(9) == 0) | (np.arange(9) == 8), -0.012, off)
        rows.append(r + np.column_stack([np.cos(t) * off, 0 * t, np.sin(t) * off]))
    g.grid("hair", from_head(rows), rigid("head"), closed=False, out=from_head([0.05, 0.2, 0]), local=np.column_stack([np.repeat(0.5, 36), np.tile(np.linspace(0, 1, 9), 4)]))
    for i, (a, top, tip, b, half, off) in enumerate(LOCKS):
        for side in (-1, 1):
            # Not a mirror image: his right side hangs longer and fuller.
            low = tip - (0.110 if side > 0 else 0.050) + 0.006 * ((i * 7 + side) % 3 - 1)
            path = []
            for k, wide, out in ((0, 1.0, 0.0), (0.22, 1.45, 0.40), (0.45, 1.45, 0.60), (0.68, 1.35, 0.86), (0.88, 0.85, 1.02), (1, 0.08, 1.26)):
                ang, v = np.radians(a + (b - a) * k + side * 1.5 * (i % 3) + 5 * np.sin(k * 8 + i * 1.7)), top + (low - top) * k
                p = face_at(np.array(ang), np.array(v)) * [1, 1, side]
                p = p + np.array([np.cos(ang), 0, np.sin(ang) * side]) * (0.004 + 1.12 * off * out + 0.022 * np.sin(k * 9 + i * 2.1))
                path.append((*p, half * wide, 0.020 * wide + 0.001))
            normal = (np.cos(np.radians(a)), 0.25, np.sin(np.radians(a)) * side)
            m = len(path)
            rings = tube(np.array(path), 3, up=normal)
            g.grid("hair", from_head(rings), rigid("head"), local=np.column_stack([np.repeat(np.linspace(0, 1, m), 3), np.full(3 * m, (i * 0.37 + side * 0.11) % 1)]))


# ---------------------------------------------------------------- trunk
TRUNK = [
    # y, half width, front, back: a skirt, two rolled folds, a narrow waist and a broad chest
    (0.835, 0.448, 0.340, -0.360), (0.920, 0.424, 0.318, -0.350), (0.965, 0.372, 0.262, -0.330), (1.000, 0.372, 0.284, -0.334), (1.055, 0.330, 0.240, -0.308), (1.100, 0.346, 0.282, -0.322), (1.140, 0.330, 0.272, -0.314), (1.168, 0.302, 0.244, -0.304), (1.210, 0.308, 0.268, -0.302),
    (1.330, 0.348, 0.338, -0.282), (1.430, 0.372, 0.388, -0.236), (1.520, 0.378, 0.424, -0.164), (1.600, 0.356, 0.434, -0.084), (1.680, 0.298, 0.422, -0.006), (1.745, 0.205, 0.385, 0.068),
]


def trunk_at(turn, y, off=0.0, power=0.84):
    w, f, b = curve(TRUNK, y)
    # The skirt is squarer than the chest: both thighs fill its corners.
    power = power - 0.20 * step(1.02, 0.90, y)
    s, c = np.sin(turn), np.cos(turn)
    mid, half = (f + b) / 2, (f - b) / 2
    return np.stack([mid + spow(c, power) * (half + off), y * np.ones_like(turn), spow(s, power) * (w + off)], -1)


def spine(y):
    """The middle of the trunk at a height."""
    _, f, b = curve(TRUNK, y)
    return np.stack([(f + b) / 2, y * np.ones_like(f), 0 * f], -1)


def trunk_weights(points):
    out = []
    for p in points:
        t = float(step(0.94, 1.26, p[1]))
        # The skirt gives way to a lifted thigh.
        leg = float(step(1.04, 0.86, p[1]) * (0.30 + 0.55 * step(-0.25, 0.10, p[0])))
        rest = [(n, round(w * (1 - leg), 4)) for n, w in between("hip", "torso", t)]
        # The middle hangs between both, so no point of the hem stays behind.
        out.append(rest if leg < 0.01 else rest + [(n, round(w * leg, 4)) for n, w in between("legL", "legR", step(-0.20, 0.20, p[2]))])
    return out


# The coat hangs open over the shirt above the waist: height, half width of the gap, how far he wears it off the middle.
OPEN = [(1.18, 0.000, -0.010), (1.22, 0.070, -0.012), (1.35, 0.082, -0.016), (1.48, 0.092, -0.018), (1.60, 0.108, -0.010), (1.70, 0.130, 0.000), (1.78, 0.150, 0.000)]


def open_at(p):
    """Metres from the coat's front edge, negative on the shirt."""
    half, mid = curve(OPEN, p[..., 1])
    gap = np.abs(p[..., 2] - mid) - half
    return np.where((p[..., 0] > spine(p[..., 1])[..., 0]) & (p[..., 1] > 1.18), gap, 0.5)


def coat(g):
    front = [0, 8, 13.5, 20, 32, 48, 68, 92, 120, 150, 180]
    turns = np.radians(front + [-a for a in front[-2:0:-1]]) if g.lod == 0 else np.arange(8 if g.lod == 1 else 6) * 2 * np.pi / (8 if g.lod == 1 else 6)
    ys = [[r[0] for r in TRUNK], [0.835, 1.02, 1.20, 1.50, 1.70], [0.835, 1.18, 1.52, 1.72]][g.lod]
    n = len(turns)
    rows = []
    for j, y in enumerate(ys):
        r = trunk_at(turns, np.full(n, y))
        if g.lod == 0:
            k = np.arange(n)
            away = r - spine(np.full(n, y))
            away /= np.linalg.norm(away, axis=1, keepdims=True)
            # Heavy cloth: folds run up from the waist, the skirt waves, the rolls sag unevenly.
            r += away * (0.010 * np.sin(turns * 6 + y * 11) * step(1.42, 1.25, y) * step(1.16, 1.20, y) + 0.014 * np.sin(turns * 5 + 1.0) * step(0.94, 0.835, y))[:, None]
            if 0.96 < y < 1.16:
                r[:, 1] += 0.016 * np.sin(turns * 1.0 + (0.6 if y < 1.05 else 2.4)) + 0.006 * np.sin(turns * 4 + j)
            if y < 0.88:
                # The hem hangs lower at the sides and behind, and has been through a lot.
                r[:, 1] += 0.014 * (-1.0) ** k + 0.006 * np.sin(k * 5.1) + 0.020 - 0.035 * step(0.4, 1.5, np.abs((turns + np.pi) % (2 * np.pi) - np.pi))
            # The shirt lies deeper than the coat's edges.
            gap = open_at(r)
            r -= away * (0.022 * step(0.012, -0.010, gap) * step(1.19, 1.26, y))[:, None]
            r += away * (0.008 * np.exp(-(((gap - 0.014) / 0.016) ** 2)) * step(1.19, 1.26, y))[:, None]
        rows.append(r)
    rows = np.array(rows)
    core = np.stack([np.interp(rows[..., 1], *_SPINE), rows[..., 1], 0 * rows[..., 2]], -1)
    local = np.stack(np.meshgrid(np.linspace(0, 1, n), ys), -1)
    if g.lod:
        g.grid("coat", rows, trunk_weights, caps=(True, g.lod == 2), out=core.reshape(-1, 3), local=local.reshape(-1, 2))
        return
    g.grid("coat", rows, trunk_weights, out=core.reshape(-1, 3), local=local.reshape(-1, 2))
    # Inside the skirt the lining runs up to the seat and shuts, so nobody looks through him from below.
    hem = rows[0]
    inside = lambda k, dy: core[0] + (hem - core[0]) * [k, 0, k] + [0, dy, 0]
    lining = np.array([hem, inside(0.86, 0.05)])
    g.grid("lining", lining, trunk_weights, caps=(False, True), out=[0.0, 3.0, 0.0], local=np.column_stack([np.tile(np.linspace(0, 1, n), 2), np.repeat([0, 1], n)]))


_Y = np.linspace(0.70, 1.90, 60)
_SPINE = (_Y, spine(_Y)[:, 0])


def neck(g):
    """The bare neck leans forward out of the coat and shuts the trunk; it stays when the head is lost."""
    n = [10, 5, 4][g.lod]
    t = np.arange(n) * 2 * np.pi / n
    way = SEVER_WAY / np.linalg.norm(SEVER_WAY)
    flat = np.array([way[1], -way[0], 0])
    level = np.array([1.0, 0, 0])
    rows = [((0.245, 1.700, 0), 0.215, 0.250, 0.0), ((0.285, 1.715, 0), 0.150, 0.165, 0.35), ((0.345, 1.760, 0), 0.120, 0.126, 0.8), (SEVER, 0.108, 0.110, 1.0)]
    rows = rows if g.lod == 0 else [rows[0], rows[3]]
    rings, core = [], []
    for m, a, w, k in rows:
        d = level * (1 - k) + flat * k
        d /= np.linalg.norm(d)
        rings.append(np.asarray(m) + np.cos(t)[:, None] * a * d + np.sin(t)[:, None] * w * np.array([0, 0, 1.0]))
        core.append(np.asarray(m) - way * 0.05)
    if g.lod < 2:
        # The throat runs on into the jaw and bends with the head; it goes with it.
        rings.append(from_head(np.column_stack([0.040 + 0.092 * np.cos(t), np.full(n, -0.024), 0.076 * np.sin(t)])))
        core.append(from_head([0.040, -0.024, 0]))
    ends = len(rings) * n - n if g.lod < 2 else 10**6
    lean = lambda points: [rigid("head") if i >= ends else between("torso", "head", 0.25 * step(1.72, 1.80, p[1])) for i, p in enumerate(points)]
    g.grid("neck", rings, lean, out=np.repeat(core, n, 0))


# Collar leaf: neck line, crest and free edge, from the opening back past the ear.
LEAF = np.array([
    [(0.452, 1.650, 0.082), (0.415, 1.730, 0.132), (0.355, 1.790, 0.170), (0.255, 1.790, 0.190)],
    [(0.482, 1.655, 0.112), (0.440, 1.770, 0.168), (0.365, 1.840, 0.200), (0.255, 1.835, 0.212)],
    [(0.465, 1.625, 0.232), (0.415, 1.735, 0.286), (0.335, 1.850, 0.268), (0.235, 1.865, 0.236)],
])


def collar(g):
    """The storm collar stands up round the nape, its two leaves folded open."""
    if g.lod == 2:
        return
    n = [9, 3][g.lod]
    turn = np.linspace(np.radians(97), np.radians(263), n)
    row = lambda d, w, y: np.column_stack([0.262 + np.cos(turn) * d, np.full(n, y) + 0.012 * np.cos(2 * turn), np.sin(turn) * w])
    rows = [row(0.190, 0.190, 1.740), row(0.208, 0.210, 1.830), row(0.232, 0.236, 1.862), row(0.246, 0.250, 1.830), row(0.236, 0.256, 1.700)]
    rows = rows if g.lod == 0 else [rows[2], rows[4]]
    m = len(rows)
    core = [[0.262, y, 0] for y in (1.85, 1.70)]
    if g.lod == 0:
        # Seen from inside and outside: the sheet folds over its top edge.
        mid = np.array(row(0.232, 0.232, 1.82))
        g.grid("collar", rows, rigid("torso"), closed=False, out=np.tile(mid, (m, 1)), local=np.column_stack([np.tile(np.linspace(0, 1, n), m), np.repeat([0, 0.4, 0.5, 0.6, 1.0], n)]))
    else:
        g.grid("collar", rows, rigid("torso"), closed=False, out=np.repeat(core, n, 0))
    for side in (-1, 1):
        if g.lod:
            sheet = LEAF[[0, 2]][:, [0, 1, 3]] + [0.01, 0, 0]
            g.grid("leaf", sheet * [1, 1, side], rigid("torso"), closed=False, out=np.array([0.2, 1.65, 0]))
            continue
        # A closed slab: throat side, crest, free edge and the back of the leaf.
        ring = np.stack([LEAF[0], LEAF[1], LEAF[2], LEAF[2] - [0.018, 0.008, 0.002], LEAF[0] + [-0.034, -0.040, 0.030]], 1)
        v = np.array([0, 0.45, 1, 1.06, 1.5])
        g.grid("leaf", ring * [1, 1, side], rigid("torso"), caps=(True, True), local=np.column_stack([np.repeat(np.linspace(0, 1, 4), 5), np.tile(v, 4)]))


# ---------------------------------------------------------------- limbs
def side_of(side):
    return "R" if side > 0 else "L"


ELBOW, WRIST = np.array([0.300, 1.340, 0.660]), np.array([0.540, 1.460, 0.792])


def wound(g, part, at, facing, r, holds):
    """The raw end that shows when a limb or the head is lost: a torn rim, a bowl of flesh and the bone in it."""
    if g.lod and part != "head":
        return
    n = [8 if part == "head" else 6, 6, 4][g.lod]
    d = np.asarray(facing, float) / np.linalg.norm(facing)
    a = np.cross(d, [0, 1, 0] if abs(d[1]) < 0.8 else [1, 0, 0])
    a /= np.linalg.norm(a)
    b = np.cross(d, a)
    t = np.arange(n) * 2 * np.pi / n
    ring = lambda k, h, rough=0: np.asarray(at) + (np.cos(t) * r * k * (1 + rough * np.sin(t * 3 + 1)))[:, None] * a + (np.sin(t) * r * k * (1 + rough * np.sin(t * 5)))[:, None] * b + d * h
    rows = [ring(1.0, -0.020 if part in ("head", "hand") else -0.055), ring(0.80, 0.012, 0.10), ring(0.34, -0.006)] if g.lod == 0 else [ring(1.0, 0.0)]
    g.grid("wound", rows, SEVERED if part == "head" else rigid(holds), caps=(False, True), out=np.asarray(at) - d * 0.2, local=np.column_stack([np.tile(t, len(rows)), np.repeat(np.linspace(0, 1, len(rows)), n)]))


def arm(g, side):
    k = side_of(side)
    a, b = J["armR"].copy(), J["foreArmR"].copy()
    axis = (b - a) / np.linalg.norm(b - a)
    low = -np.array([0.304, 0.876, 0.375])
    at = lambda t, o: a + axis * t + low * o
    fore = (WRIST - ELBOW) / np.linalg.norm(WRIST - ELBOW)
    on = lambda t: ELBOW + fore * t
    row = lambda p, w, h: (*p, w, h)
    # The coat's sleeve from inside the shoulder to the reflective band, then the wide lined cuff.
    path = [row(at(-0.165, 0.040), 0.085, 0.090), row(at(-0.110, 0.040), 0.140, 0.140), row(at(-0.020, 0.028), 0.164, 0.162), row(at(0.080, 0.018), 0.162, 0.164), row(at(0.165, 0.020), 0.156, 0.158), row(at(0.178, 0.022), 0.168, 0.170), row(at(0.258, 0.028), 0.164, 0.166)]
    cuff = [row(at(0.232, 0.030), 0.158, 0.160), row(at(0.285, 0.036), 0.166, 0.166), row(on(0.030), 0.160, 0.160), row(on(0.062), 0.176, 0.176), row(on(0.105), 0.174, 0.174), row(on(0.148), 0.186, 0.186), row(on(0.156), 0.166, 0.166), row(on(0.050), 0.104, 0.104)]

    def weights(points):
        out = []
        for p in points:
            q = np.array([p[0], p[1], p[2] * side])
            t = (q - b) @ axis + 0.35 * max(0.0, (q - ELBOW) @ fore)
            if t > -0.09:
                out.append(between("arm" + k, "foreArm" + k, step(-0.10, 0.050, t)))
            else:
                # The whole sleeve turns about the shoulder, so none of it stays on when the arm is lost.
                out.append(rigid("arm" + k))
        return out

    flip = lambda rings: np.asarray(rings) * [1, 1, side]
    n = [12, 6, 4][g.lod]
    up = (0.2, 1, 0.2)

    def crumpled(rings, much=1.0):
        # Cloth pushed up the arm.
        rings = np.array(rings)
        mid = rings.mean(1, keepdims=True)
        turn = np.arange(n) * 2 * np.pi / n
        wave = [0.035 * np.sin(turn * 3 + i * 1.9 + side) + 0.025 * np.sin(turn * 5 - i * 2.3) for i in range(len(rings))]
        return mid + (rings - mid) * (1 + much * np.array(wave)[:, :, None])

    if g.lod == 0:
        g.grid("sleeve", flip(crumpled(tube(path, n, up=up), 0.8)), weights, caps=(True, False), local=np.column_stack([np.tile(np.arange(n) / n, 7), np.repeat(np.arange(7), n)]))
        rings = crumpled(tube(cuff, n, up=up), 0.8)
        # The path doubles back for the turned-in part; it keeps the lip's own outline.
        for i in (6, 7):
            rings[i] = cuff[i][:3] + (rings[5] - rings[5].mean(0)) * cuff[i][3] / cuff[5][3]
        core = np.array([r.mean(0) + (r - r.mean(0)) * 0.86 for r in rings])
        # The turned-in part looks at the arm.
        core[-2:] = np.array([r.mean(0) + (r - r.mean(0)) * 1.2 for r in rings[-2:]])
        g.grid("cuff", flip(rings), weights, out=flip(core).reshape(-1, 3), local=np.column_stack([np.tile(np.arange(n) / n, len(cuff)), np.repeat(np.arange(len(cuff)), n)]))
    elif g.lod == 1:
        g.grid("sleeve", flip(tube([path[0], path[3], cuff[1], cuff[5]], n, up=up)), weights)
    else:
        g.grid("sleeve", flip(tube([path[0], cuff[1], row(on(0.170), 0.138, 0.138)], n, up=up)), weights)
    hand(g, side, on, fore)
    wound(g, "arm", [0.150, 1.530, 0.366 * side], [0.04, -0.10, side], 0.094, "torso")
    wound(g, "foreArm", at(0.300, 0.036) * [1, 1, side], axis * [1, 1, side], 0.142, "arm" + k)
    wound(g, "hand", on(0.238) * [1, 1, side], fore * [1, 1, side], 0.086, "foreArm" + k)


def hand(g, side, on, fore):
    k = side_of(side)
    flip = lambda rings: np.asarray(rings) * [1, 1, side]
    hold = lambda points: [between("foreArm" + k, "hand" + k, step(-0.060, 0.020, (np.array([p[0], p[1], p[2] * side]) - WRIST) @ fore)) for p in points]
    W = WRIST
    #      x from the wrist, up, side, half width, half thickness
    palm = [(0.030, 0.012, 0.002, 0.092, 0.070), (0.075, 0.030, 0.004, 0.112, 0.072), (0.120, 0.042, 0.006, 0.122, 0.066), (0.158, 0.040, 0.008, 0.118, 0.052), (0.180, 0.030, 0.008, 0.104, 0.036)]
    arm_ = [(*on(0.040), 0.106, 0.108), (*on(0.120), 0.112, 0.116), (*on(0.185), 0.104, 0.104), (*on(0.250), 0.086, 0.084)]
    rows = np.array(arm_ + [(W[0] + x, W[1] + y, W[2] + z, w, h) for x, y, z, w, h in palm])
    up = (0, 1, 0)
    if g.lod:
        tip = [(W[0] + 0.255, W[1] - 0.030, W[2], 0.105, 0.036), (W[0] + 0.300, W[1] - 0.140, W[2], 0.085, 0.026)]
        far = [rows[0], rows[5], tip[0], tip[1]] if g.lod == 1 else [rows[0], (W[0] + 0.262, W[1] - 0.070, W[2], 0.118, 0.052)]
        g.grid("hand", flip(tube(far, [5, 4][g.lod - 1], start=0.5, up=up)), hold, caps=(False, True))
        if g.lod == 1:
            thumb = [(W[0] + 0.05, W[1], W[2] - 0.08, 0.045, 0.045), (W[0] + 0.16, W[1] - 0.05, W[2] - 0.200, 0.028, 0.028)]
            g.grid("hand", flip(tube(thumb, 4, up=up)), hold)
        return
    g.grid("hand", flip(tube(rows[[0, 2, 3, 4, 5, 6, 8]], 9, up=up)), hold, caps=(False, True))
    # Spread claws: each finger arches out of its knuckle and hooks at the tip.
    for i, (z, long, curl, fan) in enumerate(((-0.094, 1.08, 0.80, -0.34), (-0.032, 1.26, 0.92, -0.10), (0.034, 1.20, 1.04, 0.12), (0.096, 1.00, 1.14, 0.38))):
        x, y, s, ang, p = W[0] + 0.122, W[1] + 0.050, z + 0.006, -0.10, []
        r = 0.0360 - 0.003 * (i == 3)
        for length, turn, w in ((0.0, 0.0, 0.85), (0.042, 0.10, 1.16), (0.056, 0.36, 0.96), (0.054, 0.56, 1.06), (0.040, 0.40, 1.00), (0.026, 0.16, 0.82), (0.012, 0.06, 0.42)):
            ang += turn * curl
            x += np.cos(ang) * length * long * np.cos(fan)
            y -= np.sin(ang) * length * long
            s += length * long * np.sin(fan) * max(0.3, np.cos(ang))
            p.append((x, y, W[2] + s, r * w, r * w))
        # Framed across the hand, as a hooked finger points along its own back; the first corner is still the back.
        g.grid("finger", flip(tube(p, 6, start=-np.pi / 2, up=(0, 0, 1))), hold, caps=(False, True), local=np.column_stack([np.repeat([0, 0.2, 0.4, 0.6, 0.78, 0.93, 1], 6), np.tile(np.arange(6) / 6, 7) + i]))
    # The thumb stands well away, inward and up.
    p = [(0.020, 0.006, -0.056, 0.046, 0.046), (0.072, 0.020, -0.120, 0.048, 0.046), (0.112, 0.036, -0.168, 0.040, 0.040), (0.150, 0.050, -0.208, 0.043, 0.041), (0.184, 0.056, -0.232, 0.036, 0.034), (0.200, 0.056, -0.240, 0.018, 0.018)]
    g.grid("finger", flip(tube([(W[0] + x, W[1] + y, W[2] + z, a, b) for x, y, z, a, b in p], 6, up=up)), hold, caps=(False, True), local=np.column_stack([np.repeat(np.linspace(0, 1, 6), 6), np.tile(np.arange(6) / 6, 6) + 4]))


LEG = [
    # x, y, z, half width, half depth: heavy trousers with a banded cuff rolled over the boot
    (-0.050, 0.965, 0.178, 0.165, 0.205), (-0.030, 0.890, 0.198, 0.178, 0.222), (0.018, 0.800, 0.226, 0.176, 0.216), (0.080, 0.712, 0.260, 0.180, 0.214), (0.132, 0.632, 0.286, 0.174, 0.202),
    (0.146, 0.562, 0.300, 0.170, 0.200), (0.112, 0.502, 0.312, 0.176, 0.210), (0.092, 0.480, 0.316, 0.190, 0.226), (0.050, 0.415, 0.322, 0.190, 0.224), (0.012, 0.368, 0.330, 0.180, 0.206), (-0.012, 0.322, 0.336, 0.150, 0.172), (-0.040, 0.350, 0.342, 0.070, 0.085),
]


def leg(g, side):
    k = side_of(side)
    hip, knee, foot = J["legR"], J["shinR"], J["footR"]
    n = [12, 6, 4][g.lod]
    rows = LEG if g.lod == 0 else [LEG[i] for i in ((0, 3, 5, 8, 10) if g.lod == 1 else (0, 5, 10))]
    rings = tube(rows, n, start=0 if g.lod == 0 else np.pi / n, power=0.90)
    turn = np.arange(n) * 2 * np.pi / n
    if g.lod == 0:
        # The path doubles back for the turned-in hem; it keeps the outline above.
        for i in (9, 10, 11):
            rings[i] = np.array(rows[i][:3]) + (rings[8] - rings[8].mean(0)) * [rows[i][4] / rows[8][4], 0, rows[i][3] / rows[8][3]]
    for i, ring in enumerate(rings):
        y = rows[i][1]
        # The inner seam meets its twin at the crotch.
        ring[:, 2] = np.maximum(ring[:, 2], -0.012 if y > 0.76 else 0.075)
        if y < 0.55:
            # Level rings, dipping to the front.
            ring[:, 1] = y - 0.20 * (ring[:, 0] - rows[i][0]) * step(0.56, 0.48, y)
        if g.lod == 0 and i > 1:
            deep = 0.0 if i > 10 else 0.026 if i > 6 else 0.060
            mid = ring.mean(0)
            ring[:] = mid + (ring - mid) * (1 + deep * np.sin(turn * 2 + i * 2.1 + side) + deep * 0.7 * np.sin(turn * 5 - i * 1.3))[:, None]
        if g.lod == 0:
            # The loaded cargo pocket stands off the outside of the thigh.
            ring[:, 2] += 0.030 * step(0.60, 0.66, y) * step(0.83, 0.78, y) * step(0.10, 0.15, ring[:, 2] - rows[i][2])
        ring *= [1, 1, side]
    down, shin = (knee - hip) / np.linalg.norm(knee - hip), (foot - knee) / np.linalg.norm(foot - knee)

    def weights(points):
        out = []
        for p in points:
            q = np.array([p[0], p[1], p[2] * side])
            # Split the knee along the plane that halves the bend, so neither side folds into the other.
            t = (q - knee) @ (down + shin) / np.linalg.norm(down + shin)
            if q[1] > 0.70:
                # The seat follows the pelvis, the outside of the thigh the leg.
                out.append(between("hip", "leg" + k, step(1.00, 0.74, q[1]) * step(-0.02, 0.17, q[2])))
            else:
                out.append(between("leg" + k, "shin" + k, step(-0.085, 0.075, t)))
        return out

    core = np.array([ring.mean(0) for ring in rings])
    core = np.repeat(core[:, None], n, 1)
    if g.lod == 0:
        # The turned-in end looks down and at the boot.
        core[-1] = rings[-1] + (rings[-1] - rings[-1].mean(0)) * 0.5
        core[-2, :, 1] += 0.05
    g.grid("leg", rings, weights, out=core.reshape(-1, 3), local=np.column_stack([np.tile(np.arange(n) / n, len(rows)), np.repeat(np.arange(len(rows)), n)]))
    if g.lod == 0:
        # Shut on top, so nobody looks up through the trunk once he lies down.
        lid = np.vstack([rings[0], [rings[0].mean(0)]])
        g.add("leg", lid, [(i, (i + 1) % n, n) for i in range(n)], weights, out=lid - [0, 0.2, 0])
    boot(g, side)
    wound(g, "leg", [0.010, 0.815, 0.225 * side], [0.40, -1, 0.15 * side], 0.176, "hip")
    wound(g, "shin", [0.143, 0.612, 0.289 * side], [0.15, -1, 0.06 * side], 0.160, "leg" + k)


def boot(g, side):
    """Footprint rows from the cut lugs to the shaft; the toe turned out."""
    k = side_of(side)
    yaw = 0.10

    def ring(t, y, heel, toe, half, slope=0.0, power=0.80):
        s, co = spow(np.sin(t), power), spow(np.cos(t), power)
        x = (toe + heel) / 2 + co * (toe - heel) / 2
        along = np.clip((x - heel) / (toe - heel), 0, 1)
        w = half * (0.86 + 0.22 * np.sin(np.pi * np.clip(along * 1.04 - 0.14, 0, 1)) ** 0.8)
        z = s * w
        return np.column_stack([x * np.cos(yaw) - z * np.sin(yaw), y + slope * along, 0.342 + (x - 0.02) * np.sin(yaw) + z * np.cos(yaw)]) * [1, 1, side]

    n = [12, 6, 4][g.lod]
    t = np.arange(n) * 2 * np.pi / n
    if g.lod == 2:
        # Corners fore and aft of the ankle, inside the square trouser leg.
        t = t + np.pi / 4
        ring = lambda *a, _ring=ring: _ring(*a, power=0.60)
    upper = [(0.092, -0.236, 0.212, 0.140), (0.140, -0.244, 0.226, 0.154), (0.200, -0.240, 0.216, 0.150), (0.252, -0.230, 0.158, 0.126), (0.312, -0.210, 0.080, 0.109), (0.395, -0.160, 0.070, 0.096)]
    shaft = lambda p: [between("foot" + k, "shin" + k, step(0.24, 0.40, q[1])) for q in p]
    if g.lod:
        far = [(0.0, -0.258, 0.228, 0.158), (0.220, -0.236, 0.200, 0.142), (0.420, -0.170, 0.090, 0.110)]
        far = far if g.lod == 1 else [far[0], (0.200, -0.232, 0.205, 0.146), (0.440, -0.100, 0.120, 0.090)]
        g.grid("boot", [ring(t, *r) for r in far], shaft, caps=(True, False), out=[0.0, 0.12, 0.342 * side])
        return
    # Eight even lugs, spaced along the outline.
    m = 32
    fine = np.linspace(0, 2 * np.pi, 361)
    line = ring(fine, 0.0, -0.256, 0.232, 0.158)
    run = np.r_[0, np.cumsum(np.linalg.norm(np.diff(line, axis=0), axis=1))]
    a = np.interp([(k + d) / 8 * run[-1] for k in range(8) for d in (0.0, 0.74, 0.77, 0.97)], run, fine)
    cut = np.isin(np.arange(m) % 4, (2, 3))
    base = ring(a, 0.0, -0.256, 0.232, 0.158)
    base[:, 1] = np.where(cut, 0.034, 0.0)
    # The arch between heel and ball.
    base[:, 1] = np.maximum(base[:, 1], 0.046 * step(0.045, 0.024, np.abs(base[:, 0] + 0.085)))
    rows = [base, ring(a, 0.048, -0.262, 0.238, 0.162), ring(a, 0.088, -0.258, 0.234, 0.160)]
    g.grid("sole", rows, rigid("foot" + k), caps=(True, False), out=[0.0, 0.045, 0.342 * side])
    g.grid("welt", [ring(t, 0.088, -0.258, 0.234, 0.160), ring(t, 0.096, -0.232, 0.206, 0.136)], rigid("foot" + k), out=[0.0, -0.2, 0.342 * side])
    g.grid("boot", [ring(t, *r) for r in upper], shaft, caps=(False, True), out=[-0.03, 0.14, 0.342 * side])
    # Laces: cords zigzag over the tongue.
    for i, (x, y, half) in enumerate(((0.180, 0.246, 0.066), (0.132, 0.272, 0.068), (0.098, 0.304, 0.066), (0.086, 0.340, 0.064))):
        lean = 0.022 * (1 if i % 2 else -1)
        ps = [(x - 0.034, y - 0.010, -half), (x + lean * 0.3 + 0.003, y + 0.004, 0.0), (x - 0.034 + lean * 0.6, y - 0.008, half)]
        path = [(a_ * np.cos(yaw) - z * np.sin(yaw), h, 0.342 + (a_ - 0.02) * np.sin(yaw) + z * np.cos(yaw), 0.0085, 0.0085) for a_, h, z in ps]
        g.grid("lace", tube(path, 3, up=(0, 1, 0)) * [1, 1, side], shaft)


def eyes(g):
    """Glowing balls sunk in the painted sockets. Once the glow is out their own paint is a closed lid."""
    n, m = [(10, 3), (6, 1), (4, 1)][g.lod]
    big = [1.0, 1.15, 1.45][g.lod]
    for side in (-1, 1):
        rings = []
        for k in ((1.0, 0.72, 0.36) if m == 3 else (1.0,)):
            a = np.linspace(0, 2 * np.pi, n, endpoint=False)
            w = side * (EYE_W + np.cos(a) * EYE_RW * k * big)
            v = EYE_V + np.sin(a) * EYE_RV * k * big + np.cos(a) * EYE_RW * k * big * 0.16
            deep = face_at(turn_of(np.array(side * EYE_W), np.array(EYE_V)), np.array(EYE_V))[0]
            slope = -0.55 * np.cos(a) * EYE_RW * k * big
            rings.append(np.column_stack([deep + slope + [0.003 + 0.016 * np.sqrt(1 - k * k), 0.036, 0.012][g.lod], v, w]))
        a = np.tile(np.linspace(0, 2 * np.pi, n, endpoint=False), m)
        k = np.repeat((1.0, 0.72, 0.36)[:m], n)
        g.grid("eye", from_head(rings), rigid("head"), caps=(False, True), out=from_head([0.05, EYE_V, side * 0.05]), local=np.column_stack([np.cos(a) * k, np.sin(a) * k]), role=2)


def sculpt(lod):
    g = Body(lod)
    head(g)
    eyes(g)
    helmet(g)
    hair(g)
    coat(g)
    neck(g)
    collar(g)
    wound(g, "head", SEVER - SEVER_WAY * 0.030, SEVER_WAY, [0.084, 0.108, 0.106][lod], "torso")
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
