"""The foreman Alpha, authored from nothing on the rest joints of his rig.

Rig metres: x forward, y up, z to his right. He rests in a deep crouch with both arms held out. Every
piece is its own sheet with its own weights, so a raised arm never drags the vest. The head is drawn in
its own frame (forward, up, side from the head joint, in units of SIZE) and tipped up by TILT, as the rig
carries it. `sculpt(lod)` returns the Body.
"""

import json
from pathlib import Path

import numpy as np
from scipy.interpolate import PchipInterpolator
from scipy.spatial import Delaunay

ROOT = Path(__file__).resolve().parents[2]
RIG = json.loads((ROOT / ".cache/assets/figures/inf.alpha-worker.lod0.json").read_text())["bones"]
NAMES = [b["name"] for b in RIG]
J = {b["name"]: np.array(b["point"], float) for b in RIG}
TILT, SIZE = 0.14, 1.21
SHIFT = np.array([0.108, -0.038])
NECK = np.array([J["head"][0], J["head"][1], 0.0])
C, S = np.cos(TILT), np.sin(TILT)
# Eyes and mouth in the head frame: height, half spacing, half sizes.
EYE_V, EYE_W, EYE_RW, EYE_RV = 0.199, 0.073, 0.028, 0.0150
MOUTH_V, MOUTH_W, MOUTH_H = 0.095, 0.082, 0.052
BRIM_V, HELMET_U, HELMET_W = 0.326, 0.040, 0.220
# How square the face is seen from above; 1 is round.
SQUARE = 0.74
# Where the neck is severed.
NECK_TOP = 1.955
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
    (-0.050, 0.128, 0.134, -0.040), (-0.030, 0.172, 0.164, -0.070), (0.000, 0.192, 0.176, -0.100), (0.050, 0.196, 0.182, -0.130), (0.100, 0.197, 0.188, -0.150),
    (0.160, 0.205, 0.192, -0.165), (0.220, 0.202, 0.190, -0.170), (0.280, 0.192, 0.182, -0.170), (0.340, 0.172, 0.165, -0.160), (0.400, 0.140, 0.140, -0.135),
]


def mouth_r(w, v):
    """1 on the edge of the opening. It gapes wider below than above."""
    y = (v - MOUTH_V) / MOUTH_H
    wide = MOUTH_W * (1 - 0.10 * y)
    return (np.abs(w / wide) ** 2.3 + np.abs(y) ** 2.3) ** (1 / 2.3)


def eye_r(w, v):
    a = np.abs(w) - EYE_W
    return np.hypot(a / EYE_RW, (v - EYE_V - a * 0.16) / EYE_RV)


def face_at(turn, v):
    """turn 0 is straight ahead, positive to his right."""
    w0, f, b = curve(FACE, v)
    s, c = np.sin(turn), np.cos(turn)
    w = spow(s, SQUARE) * w0
    u = np.where(c > 0, spow(c, 0.62) * f, spow(c, 0.9) * -b)
    a = np.abs(w)
    ahead = step(0.0, 0.45, c)
    bump = lambda cw, cv, rw, rv: np.exp(-(((a - cw) / rw) ** 2) - ((v - cv) / rv) ** 2)
    e, m = eye_r(w, v), mouth_r(w, v)
    lift = 0.048 * np.exp(-((a / 0.027) ** 2)) * step(0.245, 0.184, v) * step(0.162, 0.176, v)
    lift += 0.034 * bump(0.031, 0.180, 0.015, 0.014) + 0.012 * bump(0, 0.236, 0.018, 0.03)
    lift += 0.046 * np.exp(-(((v - 0.227 - (a - 0.05) * 0.36) / 0.015) ** 2)) * step(0.012, 0.03, a) * step(0.17, 0.12, a)
    lift -= 0.026 * np.exp(-((e / 1.75) ** 4))
    lift += 0.019 * np.sqrt(np.clip(1 - (e / 1.02) ** 2, 0, 1))
    lift += 0.030 * bump(0.132, 0.158, 0.036, 0.022)
    lift += 0.020 * np.exp(-(((m - 1.0) / 0.55) ** 2)) + 0.012 * np.exp(-(((m - 1.13) / 0.11) ** 2))
    lift -= 0.024 * bump(0.142, 0.092, 0.026, 0.034)
    # The corner of the jaw.
    lift += 0.020 * bump(0.140, 0.012, 0.036, 0.024)
    lift += 0.022 * bump(0, -0.006, 0.046, 0.026)
    lift -= 0.066 * step(1.02, 0.72, m)
    return np.stack([u + lift * ahead, v * np.ones_like(u), w], -1)


def turn_of(w, v):
    w0 = curve(FACE, v)[0]
    return np.arcsin(np.clip(spow(np.clip(w / w0, -1, 1), 1 / SQUARE), -1, 1))


def head(g):
    if g.lod:
        turns = np.radians([-180, -90, -45, 0, 45, 90, 180] if g.lod == 1 else [-180, -90, -40, 0, 40, 90, 180])
        vs = [-0.045, 0.02, 0.092, 0.17, 0.37] if g.lod == 1 else [-0.04, 0.09, 0.37]
        rows = []
        for v in vs:
            r = face_at(turns, np.full(len(turns), v))
            if v == 0.092 or v == 0.09:
                r[:, 0] = np.maximum(r[:, 0], 0.115 * np.cos(turns))
            rows.append(r)
        g.grid("face", from_head(rows), rigid("head"), closed=False, caps=(True, False), out=from_head([0, 0.15, 0]))
        return
    pts = []  # turn, v
    ring = lambda n, k, fn: [fn(a, k) for a in np.linspace(0, 2 * np.pi, n, endpoint=False)]

    def lip(a, k):
        y = MOUTH_V + spow(np.sin(a), 2 / 2.3) * MOUTH_H * k
        w = spow(np.cos(a), 2 / 2.3) * MOUTH_W * k * (1 - 0.10 * (y - MOUTH_V) / MOUTH_H)
        return w, y

    for n, k in ((8, 0.34), (16, 0.72), (22, 0.90), (24, 1.02), (24, 1.15), (20, 1.36)):
        pts += [(turn_of(w, v), v) for w, v in ring(n, k, lip) if v > -0.030]
    for side in (-1, 1):
        def lid(a, k, side=side):
            x = np.cos(a) * EYE_RW * k
            return side * (EYE_W + x), EYE_V + np.sin(a) * EYE_RV * k + x * 0.16

        for n, k in ((1, 0.0), (8, 0.55), (14, 0.98), (14, 1.30), (12, 1.95)):
            pts += [(turn_of(w, v), v) for w, v in ring(n, k, lid)]
    for v, ws in ((0.250, (0, 0.016)), (0.230, (0, 0.013, 0.026)), (0.212, (0, 0.013)), (0.196, (0, 0.012, 0.026)), (0.184, (0, 0.011, 0.024, 0.036)), (0.173, (0, 0.012, 0.028)), (0.165, (0, 0.02, 0.042))):
        pts += [(turn_of(s * w, v), v) for w in ws for s in ((1,) if w == 0 else (-1, 1))]
    fixed = np.array(pts, float)
    for v in (-0.05, -0.026, 0.005, 0.050, 0.100, 0.150, 0.200, 0.250, 0.335):
        for t in np.radians([-180, -130, -96, -76, -60, -46, -34, -22, -11, 0, 11, 22, 34, 46, 60, 76, 96, 130, 180]):
            q = np.array([t, v])
            if abs(t) < 1.5 and eye_r(np.sin(t) * 0.17, v) < 2.4:
                continue
            if np.min(np.hypot((fixed[:, 0] - t) * 0.17, fixed[:, 1] - v)) > 0.0165:
                w = np.sin(t) * 0.16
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
    points = np.vstack([q, [[0.045, -0.062, 0]]])
    low = np.flatnonzero(pts[:, 1] < -0.049)
    low = low[np.argsort(pts[low, 0])]
    # One winding for the whole sheet.
    turn = flat(pts[tri]) < 0
    tri[turn] = tri[turn][:, ::-1]
    under = [(n, low[i + 1], low[i]) for i in range(len(low) - 1)]
    g.add("face", from_head(points), np.vstack([tri, under]), rigid("head"), np.vstack([pts, [[0, -0.06]]]), out=from_head([0.0, 0.15, 0]))
    teeth(g)
    # Tongue.
    t = np.array([(0.105, 0.052, 0, 0.040, 0.012), (0.135, 0.056, 0, 0.040, 0.011), (0.155, 0.049, 0, 0.030, 0.009), (0.164, 0.045, 0, 0.012, 0.004)])
    g.grid("tongue", from_head(tube(t, 5, up=(0, 1, 0))), rigid("head"), caps=(False, True))
    for side in (-1, 1):
        ear(g, side)


def teeth(g):
    # Angle round the opening, length, half width. Uneven on purpose.
    up = [(28, 0.017, 0.0085), (43, 0.022, 0.0100), (58, 0.031, 0.0110), (73, 0.021, 0.0115), (90, 0.024, 0.0125), (107, 0.022, 0.0115), (122, 0.034, 0.0110), (137, 0.021, 0.0100), (152, 0.017, 0.0085)]
    down = [(206, 0.018, 0.0085), (220, 0.023, 0.0095), (235, 0.029, 0.0105), (250, 0.022, 0.0110), (264, 0.026, 0.0110), (279, 0.022, 0.0110), (293, 0.023, 0.0105), (308, 0.031, 0.0105), (321, 0.021, 0.0095), (334, 0.017, 0.0080)]
    for deg, long, r in up + down:
        a = np.radians(deg)
        s = 1 if deg < 180 else -1
        k = 0.955
        y = MOUTH_V + spow(np.sin(a), 2 / 2.3) * MOUTH_H * k
        w = spow(np.cos(a), 2 / 2.3) * MOUTH_W * k * (1 - 0.10 * (y - MOUTH_V) / MOUTH_H)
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
    at = lambda k, z, lift: np.column_stack([0.028 + wide * k, 0.196 + tall * k, side * (z + 0.027 + lift * flare)])
    rings = [at(0.80, 0.160, 0.0), at(1.0, 0.176, 0.030), at(0.92, 0.182, 0.034), at(0.70, 0.176, 0.024), at(0.34, 0.174, 0.006)]
    g.grid("ear", from_head(rings), rigid("head"), caps=(False, True), out=from_head([0.025, 0.196, side * 0.13]), local=np.column_stack([np.tile(np.arange(8) / 8, 5), np.repeat([1.3, 1.0, 0.9, 0.66, 0.3], 8)]))


def ring_at(turn, ru, rw, v, power=0.94):
    return np.stack([HELMET_U + spow(np.cos(turn), power) * ru, v * np.ones_like(turn), spow(np.sin(turn), power) * rw], -1)


DOME = [(0.0, 1.0), (0.048, 0.990), (0.092, 0.950), (0.135, 0.875), (0.172, 0.762), (0.202, 0.605), (0.222, 0.425), (0.233, 0.225), (0.236, 0.0)]


def dome(turn, k):
    """k runs 0 at the brim to 1 on the crown."""
    d = np.array(DOME)
    at = np.linspace(0, 1, len(d))
    h, r = np.interp(k, at, d[:, 0]), np.interp(k, at, d[:, 1])
    return ring_at(turn, 0.232 * r, HELMET_W * r, BRIM_V + 0.010 + h)


def helmet(g):
    n = [22, 7, 5][g.lod]
    t = np.arange(n) * 2 * np.pi / n + (0 if g.lod == 0 else np.pi / n)
    ks = [np.linspace(0, 0.945, 6), [0, 0.40, 0.68], [0, 0.5]][g.lod]
    core = from_head([HELMET_U, BRIM_V, 0])
    g.grid("shell", from_head([dome(t, k) for k in ks]), rigid("head"), caps=(False, g.lod == 0), out=core)
    if g.lod:
        top = np.vstack([dome(t, ks[-1]), [[HELMET_U, BRIM_V + 0.243, 0]]])
        g.add("shell", from_head(top), [(i, (i + 1) % n, n) for i in range(n)], rigid("head"), out=core)
    # Brim: longer in front, its rolled lip a little lower at the sides.
    ahead = 0.030 * np.clip(np.cos(t), 0, 1) ** 1.5
    lip = lambda k, dv: ring_at(t, 0.232 * k, HELMET_W * k, BRIM_V + dv) + np.column_stack([ahead * np.clip((k - 1) / 0.2, 0, 1), -0.006 * np.abs(np.sin(t)) * np.clip((k - 1) / 0.2, 0, 1), 0 * t])
    rows = [[(0.74, 0.006), (1.175, -0.016), (1.212, -0.004), (1.195, 0.012), (0.985, 0.022)], [(0.7, 0.0), (1.2, -0.002), (0.98, 0.018)], [(1.2, 0.0), (0.96, 0.018)]][g.lod]
    g.grid("brim", from_head([lip(*r) for r in rows]), rigid("head"), out=ring_core(g, t, rows))
    if g.lod == 2:
        return
    if g.lod == 0:
        # Webbing across the inside, so nobody looks through the hat.
        g.grid("liner", from_head([ring_at(t[::2], 0.232 * k, HELMET_W * k, BRIM_V + 0.012 + dv) for k, dv in ((0.80, 0.0), (0.4, 0.05))]), rigid("head"), caps=(False, True), out=from_head([HELMET_U, BRIM_V + 0.3, 0]))
    # The raised band from the brim in front over the crown to the back.
    m = [9, 4][g.lod]
    run = np.concatenate([[(0.0, k) for k in np.linspace(0.02, 0.97, m)], [(np.pi, k) for k in np.linspace(0.9, 0.04, m - 2 if g.lod == 0 else 3)]])
    c = np.array([dome(np.array(a), k) for a, k in run])
    d = np.gradient(c, axis=0)
    d /= np.linalg.norm(d, axis=1, keepdims=True)
    up = np.column_stack([-d[:, 1], d[:, 0], 0 * d[:, 0]])
    up *= np.sign(np.einsum("ij,ij->i", up, c - [HELMET_U, BRIM_V, 0]))[:, None]
    half = 0.050 - 0.010 * np.sin(np.linspace(0, np.pi, len(c)))
    z = np.array([0, 0, 1.0])
    prof = [(-1.16, -0.014), (-1.0, 0.012), (-0.6, 0.018), (0.6, 0.018), (1.0, 0.012), (1.16, -0.014)] if g.lod == 0 else [(-1.1, -0.012), (0, 0.022), (1.1, -0.012)]
    # The band lies on the round shell: its edges sink with it.
    sag = lambda e: -0.10 * e * e * 0.047
    g.grid("ridge", from_head([[p + z * e * h + u * (l + sag(e)) for e, l in prof] for p, u, h in zip(c, up, half)]), rigid("head"), closed=False, out=core)
    if g.lod:
        return
    for a in (88,):
        for side in (-1, 1):
            lug(g, np.radians(a) * side)


def lug(g, turn):
    """A slotted block where the harness clips in."""
    p, q = (ring_at(np.array(turn), 0.232, HELMET_W, 0.0)), (ring_at(np.array(turn + 0.02), 0.232, HELMET_W, 0.0))
    along = (q - p) / np.linalg.norm(q - p)
    out = np.cross(along, [0, 1, 0])
    out *= np.sign(out @ (p - [HELMET_U, 0, 0]))
    base = np.array([p[0], BRIM_V + 0.014, p[2]])
    box = lambda k, d, top: [base + along * 0.031 * a * k + out * d + np.array([0, b, 0]) for a, b in ((-1, 0), (1, 0), (0.86, top), (-0.86, top))]
    g.grid("lug", from_head([box(1.06, -0.016, 0.046), box(1.0, 0.020, 0.040), box(0.86, 0.026, 0.033)]), rigid("head"), caps=(False, True), out=from_head(base - out * 0.05 + [0, 0.018, 0]))


def ring_core(g, t, rows):
    """The middle of the brim's own section, per vertex."""
    mid = from_head(ring_at(t, 0.232 * 1.06, HELMET_W * 1.06, BRIM_V + 0.003))
    return np.tile(mid, (len(rows), 1))


# turn from ahead, top height, tip height, tip turn, half width, how far it stands off
LOCKS = [
    (73, 0.318, 0.205, 77, 0.026, 0.012), (84, 0.320, 0.262, 74, 0.030, 0.022), (101, 0.322, 0.175, 112, 0.036, 0.044), (110, 0.318, 0.215, 124, 0.038, 0.092), (122, 0.310, 0.135, 138, 0.044, 0.094),
    (138, 0.312, 0.180, 150, 0.042, 0.092), (150, 0.310, 0.085, 158, 0.048, 0.080), (168, 0.312, 0.150, 176, 0.044, 0.096), (172, 0.308, 0.070, 166, 0.044, 0.072),
]


def hair(g):
    if g.lod == 2:
        return
    if g.lod:
        t = np.radians([84, 132, 180, 228, 276] if g.lod == 1 else [80, 180, 280])
        rows = [np.array([np.append(face_at(np.array(a), np.array(v))[:2], np.sign(np.sin(a)) * abs(face_at(np.array(a), np.array(v))[2])) * [1, 1, 1] + [0.018 * np.cos(a), 0, 0.036 * np.sin(a)] for a in t]) for v in (0.31, 0.11)]
        g.grid("hair", from_head(rows), rigid("head"), closed=False, out=from_head([0.05, 0.2, 0]))
        return
    t = np.radians(np.linspace(100, 260, 9))
    rows = []
    for v, off in ((0.315, 0.012), (0.23, 0.014), (0.15, 0.010), (0.075, -0.012)):
        r = face_at(t, np.full(len(t), v))
        off = np.where((np.arange(9) == 0) | (np.arange(9) == 8), -0.012, off)
        rows.append(r + np.column_stack([np.cos(t) * off, 0 * t, np.sin(t) * off]))
    g.grid("hair", from_head(rows), rigid("head"), closed=False, out=from_head([0.05, 0.2, 0]), local=np.column_stack([np.repeat(0.5, 36), np.tile(np.linspace(0, 1, 9), 4)]))
    for i, (a, top, tip, b, half, off) in enumerate(LOCKS):
        for side in (-1, 1):
            # Not a mirror image: one side hangs a little longer.
            low = tip - (0.012 if side > 0 else 0.0) + 0.006 * ((i * 7 + side) % 3 - 1)
            path = []
            for k, wide, out in ((0, 0.9, 0.0), (0.4, 1.05, 0.55), (0.75, 0.7, 0.85), (1, 0.06, 1.35)):
                ang, v = np.radians(a + (b - a) * k + side * 1.5 * (i % 3)), top + (low - top) * k
                p = face_at(np.array(ang * side), np.array(v))
                p = p + np.array([np.cos(ang), 0, np.sin(ang) * side]) * (0.004 + off * out)
                path.append((*p, half * wide, 0.0085 * wide + 0.001))
            normal = (np.cos(np.radians(a)), 0.0, np.sin(np.radians(a)) * side)
            rings = tube(np.array(path), 3, up=normal)
            g.grid("hair", from_head(rings), rigid("head"), caps=(False, True), local=np.column_stack([np.repeat([0, 0.4, 0.75, 1], 3), np.full(12, (i * 0.37 + side * 0.11) % 1)]))


# ---------------------------------------------------------------- trunk
TRUNK = [
    # y, half width, front, back
    (0.860, 0.400, 0.215, -0.330), (0.900, 0.410, 0.225, -0.360), (0.960, 0.425, 0.235, -0.392), (1.020, 0.418, 0.242, -0.408), (1.100, 0.402, 0.262, -0.412), (1.200, 0.402, 0.300, -0.396),
    (1.300, 0.415, 0.348, -0.352), (1.400, 0.420, 0.396, -0.288), (1.500, 0.405, 0.432, -0.204), (1.580, 0.388, 0.452, -0.120), (1.660, 0.360, 0.460, -0.040), (1.740, 0.318, 0.448, 0.036),
    (1.800, 0.262, 0.415, 0.096), (1.850, 0.190, 0.370, 0.150),
]


def trunk_at(turn, y, off=0.0, power=0.80):
    w, f, b = curve(TRUNK, y)
    w = w * 0.92
    s, c = np.sin(turn), np.cos(turn)
    mid, half = (f + b) / 2, (f - b) / 2
    return np.stack([mid + spow(c, power) * (half + off), y * np.ones_like(turn), spow(s, power) * (w + off)], -1)


def spine(y):
    """The middle of the trunk at a height."""
    _, f, b = curve(TRUNK, y)
    return np.stack([(f + b) / 2, y * np.ones_like(f), 0 * f], -1)


def trunk_weights(points):
    return [between("hip", "torso", step(0.94, 1.26, p[1])) for p in points]


# Front opening of the vest: height, distance of its edge from the middle, outward flare.
OPEN = [(0.88, 0.178, 0.060), (1.00, 0.160, 0.046), (1.15, 0.134, 0.036), (1.30, 0.120, 0.032), (1.45, 0.130, 0.030), (1.60, 0.195, 0.030), (1.74, 0.225, 0.028), (1.85, 0.170, 0.020)]


def vest_edge(y):
    """The turn at which the front edge sits."""
    e = curve(OPEN, y)[0]
    w = curve(TRUNK, y)[0]
    return np.arcsin(np.clip((e / (w + 0.03)), 0, 1) ** (1 / 0.80))


def vest(g):
    n = [19, 8, 7][g.lod]
    ys = [[0.880, 0.945, 1.040, 1.150, 1.270, 1.390, 1.500, 1.600, 1.690, 1.775, 1.845], [0.880, 1.15, 1.58, 1.83], [0.880, 1.30, 1.83]][g.lod]
    rows = []
    for y in ys:
        first = float(vest_edge(y))
        s = np.linspace(-1, 1, n)
        t = first + (2 * np.pi - 2 * first) * (s + 1) / 2
        flare = float(curve(OPEN, y)[1]) + (0.0, 0.012, 0.016)[g.lod]
        r = trunk_at(t, np.full(n, y), flare)
        if g.lod == 0 and y < 0.9:
            # A hem that has been through a lot; the sides hang lower.
            k = np.arange(n)
            r[:, 1] += 0.007 * np.sin(k * 2.3) + 0.006 * np.sin(k * 5.1) - 0.010 - 0.030 * step(2.0, 2.6, np.pi - np.abs(t - np.pi)) 
        if g.lod == 0:
            # Heavy cloth: soft folds run up from the waist.
            away = np.array(r) - spine(np.full(n, y))
            away /= np.linalg.norm(away, axis=1, keepdims=True)
            r += away * (0.009 * np.sin(t * 7 + y * 9) * step(1.35, 0.95, y) * step(0.0, 0.5, np.minimum(t - first, 2 * np.pi - first - t)))[:, None]
        rows.append(r)
    rows = np.array(rows)
    core = lambda r: np.stack([np.interp(r[..., 1], *_SPINE), r[..., 1], 0 * r[..., 2]], -1)
    if g.lod:
        # The front edges tuck in to the shirt, so lying down they do not gape.
        for k in (0, -1):
            rows[:, k] += (core(rows[:, k]) - rows[:, k]) * (0.10, 0.13)[g.lod - 1]
        g.grid("vest", rows, trunk_weights, closed=False, out=core(rows).reshape(-1, 3))
        return
    # Thickness: the sheet folds over its edge and comes back a little way inside.
    inward = lambda r, k: r + (core(r) - r) / np.maximum(np.linalg.norm(core(r) - r, axis=-1, keepdims=True), 1e-6) * k
    # Behind, the lining runs in to the seat: lying down, nobody looks through between hem and trousers.
    behind = step(1.7, 2.3, np.minimum(t, 2 * np.pi - t))[:, None]
    lining = inward(rows[1], 0.045) * (1 - behind) + (inward(rows[0], 0.19) + [0, 0.012, 0]) * behind
    sheet = np.concatenate([[lining], [inward(rows[0], 0.026) + [0, 0.006, 0]], rows])
    left, right = inward(sheet[:, :1], 0.026), inward(sheet[:, -1:], 0.026)
    for side in (left, right):
        side[:, 0, 2] -= 0.006 * np.sign(side[:, 0, 2])
    sheet = np.concatenate([inward(sheet[:, 2:3], 0.045), left, sheet, right, inward(sheet[:, -3:-2], 0.045)], axis=1)
    u = np.concatenate([[-0.05, -0.02], np.linspace(0, 1, n), [1.02, 1.05]])
    v = np.concatenate([[-0.06, -0.02], np.linspace(0, 1, len(ys))])
    g.grid("vest", sheet, trunk_weights, closed=False, out=core(sheet).reshape(-1, 3), local=np.stack(np.meshgrid(u, v), -1).reshape(-1, 2))


_Y = np.linspace(0.80, 1.90, 60)
_SPINE = (_Y, spine(_Y)[:, 0])


def shirt(g):
    # Only the chest shows; the rest hides under the vest.
    n = [11, 4, 3][g.lod]
    ys = [[0.90, 1.02, 1.16, 1.30, 1.42, 1.52, 1.61], [0.90, 1.35, 1.62], [0.90, 1.78]][g.lod]
    t = np.radians(np.linspace(-62, 62, n))
    rows = []
    for y in ys:
        r = trunk_at(t, np.full(n, float(y)), (0.006, -0.040, -0.055)[g.lod])
        if g.lod == 0:
            # Open neck: the cloth falls away from the bare chest. The button band stands proud below.
            dip = step(1.38, 1.56, y) * np.exp(-((r[:, 2] / (0.018 + 0.42 * max(0, y - 1.36))) ** 2))
            r[:, 0] -= 0.030 * dip
            r[:, 0] += 0.008 * np.exp(-((r[:, 2] / 0.026) ** 4)) * (y < 1.40)
        rows.append(r)
    g.grid("shirt", rows, trunk_weights, closed=False, out=np.repeat(spine(np.array(ys)), n, 0))
    neck(g)


def neck(g):
    """The bare neck rises out of the open shirt and shuts the trunk under the collar; it stays when the head is lost."""
    n = [12, 6, 4][g.lod]
    t = np.arange(n) * 2 * np.pi / n
    # middle, half depth, half width, height and how much lower it lies in front
    rows = [(0.255, 0.168, 0.285, 1.660, 0.105), (0.246, 0.142, 0.168, 1.785, 0.085), (0.262, 0.120, 0.126, 1.855, 0.030), (0.276, 0.112, 0.114, NECK_TOP, 0.0)][:: 1 if g.lod == 0 else 3]
    rings = [np.column_stack([m + np.cos(t) * a, y - np.cos(t) * d, np.sin(t) * w]) for m, a, w, y, d in rows]
    core = [[0.26, 1.60, 0], [0.26, 1.75, 0], [0.265, 1.83, 0], [0.276, NECK_TOP, 0]][:: 1 if g.lod == 0 else 3]
    lean = lambda points: [between("torso", "head", 0.25 * step(1.74, 1.88, p[1])) for p in points]
    g.grid("neck", rings, lean, out=np.repeat(core, n, 0))


def collar(g):
    """Shirt collar: a stand round the neck and two broad leaves lying over the vest."""
    if g.lod == 2:
        return
    n = [9, 4][g.lod]
    turn = np.pi + np.linspace(-1, 1, n) * (np.pi - 1.25)
    profile = ((0.138, 1.830), (0.150, 1.905), (0.166, 1.903), (0.184, 1.815))
    rows = [np.column_stack([0.255 + np.cos(turn) * d, y - 0.045 * (np.abs(turn - np.pi) / 1.9) ** 3, np.sin(turn) * d]) for d, y in (profile if g.lod == 0 else profile[1::2])]
    m = len(rows)
    g.grid("collar", rows, rigid("torso"), closed=False, out=np.repeat([[0.235, 1.78, 0]], n * m, 0), local=np.column_stack([np.tile(np.linspace(0, 1, n), m), np.repeat([0, 0.2, 0.3, 0.5][:m], n)]))
    # Leaf: neck line, crest and free edge, from the opening back to under the ear.
    lines = np.array([
        [(0.492, 1.650, 0.072), (0.450, 1.735, 0.128), (0.382, 1.815, 0.158), (0.302, 1.862, 0.140)],
        [(0.538, 1.610, 0.110), (0.492, 1.695, 0.172), (0.412, 1.795, 0.200), (0.307, 1.862, 0.156)],
        [(0.532, 1.540, 0.172), (0.496, 1.625, 0.236), (0.424, 1.725, 0.250), (0.313, 1.785, 0.188)],
    ])
    # The leaves lie on the vest.
    for row, off in ((1, 0.066), (2, 0.044)):
        w, f, b = curve(TRUNK, lines[row, :3, 1])
        across = np.clip(lines[row, :3, 2] / (w * 0.92), 0, 0.98) ** (1 / 0.80)
        lines[row, :3, 0] = np.minimum(lines[row, :3, 0], (f + b) / 2 + (1 - across**2) ** 0.4 * (f - b) / 2 + off)
    if g.lod:
        lines = lines[::2, ::3] + [0.012, 0, 0]
    for side in (-1, 1):
        sheet, vs = lines, [0, 1]
        if g.lod == 0:
            sheet, vs = np.concatenate([lines[:1] - [0.030, 0.02, 0], lines, lines[2:] - [0.020, 0, 0.008], lines[1:2] - [0.030, 0, 0.008]]), [-0.1, 0, 0.5, 1, 1.05, 1.1]
        u, v = np.meshgrid(np.linspace(0, 1, lines.shape[1]), vs)
        g.grid("leaf", sheet * [1, 1, side], rigid("torso"), closed=False, out=np.repeat([[0.2, 1.65, 0]], u.size, 0), local=np.column_stack([u.ravel(), v.ravel()]))


def chain(g):
    """A broken chain slung from the collar across the open shirt: links as a flat twisting cord."""
    if g.lod:
        return
    spots = [(0.215, 1.600), (0.205, 1.550), (0.190, 1.490), (0.155, 1.440), (0.110, 1.452), (0.075, 1.500), (0.030, 1.512), (-0.020, 1.490), (-0.075, 1.510), (-0.125, 1.555), (-0.170, 1.605)]
    m = 17
    s = spline(spots, m)
    x = np.array([trunk_at(np.arcsin(np.sign(z) * (abs(z) / float(curve(TRUNK, y)[0])) ** 1.25), np.array(y), 0.0)[0] for z, y in s])
    lift = 0.024 + 0.026 * step(0.10, 0.15, np.abs(s[:, 0]))
    path = np.column_stack([x + lift, s[:, 1], s[:, 0], np.where(np.arange(m) % 2, 0.0165, 0.0050), np.where(np.arange(m) % 2, 0.0060, 0.0075)])
    g.grid("chain", tube(path, 4), rigid("torso"), caps=(True, True))


def belt(g):
    if g.lod == 2:
        return
    n = [12, 6][g.lod]
    t = np.radians(np.linspace(-105, 105, n))
    prof = ((0.864, 0.004), (0.868, 0.026), (0.950, 0.026)) if g.lod == 0 else ((0.850, 0.020), (0.952, 0.018))
    g.grid("belt", [trunk_at(t, np.full(n, y), o) for y, o in prof], rigid("hip"), closed=False, out=np.repeat(spine(np.array([p[0] for p in prof])), n, 0))
    if g.lod:
        return
    # A big worn frame buckle.
    o = np.array([0.262, 0.908, 0.004])
    ring = lambda k, d: np.array([[o[0] + d, o[1] + spow(np.sin(a), 0.5) * (0.055 - k), o[2] + spow(np.cos(a), 0.5) * (0.068 - k)] for a in np.linspace(0, 2 * np.pi, 8, endpoint=False) + np.pi / 8])
    g.grid("buckle", [ring(0.0, -0.022), ring(0.001, 0.010), ring(0.018, 0.012), ring(0.022, -0.018)], rigid("hip"), out=np.tile(ring(0.010, -0.006), (4, 1)))
    g.grid("buckle", tube([(0.272, 0.908, 0.072, 0.007, 0.005), (0.276, 0.908, -0.045, 0.008, 0.006)], 4, up=(1, 0, 0)), rigid("hip"), caps=(True, True))


# ---------------------------------------------------------------- limbs
def side_of(side):
    return "R" if side > 0 else "L"


ELBOW, WRIST = np.array([0.300, 1.335, 0.660]), np.array([0.575, 1.432, 0.728])


def wound(g, part, at, facing, r, holds):
    """The raw end that shows when a limb or the head is lost: a torn rim, a bowl of flesh and the bone in it."""
    if g.lod and part != "head":
        return
    n = [12 if part == "head" else 6, 6, 4][g.lod]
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
    # A heavy sleeve from inside the vest to the fat roll below the elbow.
    path = [row(at(-0.270, 0.02), 0.060, 0.065), row(at(-0.150, 0.005), 0.146, 0.158), row(at(-0.010, 0.010), 0.196, 0.202), row(at(0.100, 0.040), 0.190, 0.194), row(at(0.190, 0.040), 0.176, 0.178), row(at(0.265, 0.035), 0.172, 0.172), row(on(0.060), 0.152, 0.152)]
    roll = [row(on(0.000), 0.085, 0.085), row(on(-0.034), 0.140, 0.140), row(on(-0.018), 0.178, 0.178), row(on(0.030), 0.186, 0.186), row(on(0.084), 0.182, 0.182), row(on(0.106), 0.150, 0.150), row(on(0.060), 0.100, 0.100)]

    def weights(points):
        out = []
        for p in points:
            q = np.array([p[0], p[1], p[2] * side])
            t = (q - b) @ axis + 0.35 * max(0.0, (q - ELBOW) @ fore)
            if t > -0.09:
                out.append(between("arm" + k, "foreArm" + k, step(-0.10, 0.050, t)))
            else:
                # The cap of the shoulder stays with the trunk.
                out.append(between("torso", "arm" + k, step(-0.170, 0.045, (q - a) @ axis)))
        return out

    flip = lambda rings: np.asarray(rings) * [1, 1, side]
    n = [12, 5, 4][g.lod]
    up = (0.2, 1, 0.2)

    def crumpled(rings, much=1.0):
        # Cloth pushed up the arm.
        rings = np.array(rings)
        mid = rings.mean(1, keepdims=True)
        turn = np.arange(n) * 2 * np.pi / n
        wave = [0.05 * np.sin(turn * 3 + i * 1.9 + side) + 0.035 * np.sin(turn * 5 - i * 2.3) for i in range(len(rings))]
        return mid + (rings - mid) * (1 + much * np.array(wave)[:, :, None] * np.interp(np.arange(len(rings)), [0, 3, 5], [0, 0.5, 1])[:, None, None])

    if g.lod == 0:
        g.grid("sleeve", flip(crumpled(tube(path, n, up=up))), weights, caps=(True, False))
        core = np.array([row(on(0.026), 0.145, 0.145), row(on(0.030), 0.145, 0.145)])
        g.grid("cuff", flip(crumpled(tube(roll, n, up=up), 0.35)), rigid("foreArm" + k), out=np.tile(flip(tube(core, n, up=up)[0]), (len(roll), 1)))
    elif g.lod == 1:
        g.grid("sleeve", flip(tube([path[1], path[3], roll[2], roll[5]], n, up=up)), weights, caps=(False, True))
    else:
        g.grid("sleeve", flip(tube([path[1], path[3], roll[4]], n, up=up)), weights, caps=(False, True))
    welt(g, side, at, axis)
    hand(g, side, on, fore)
    wound(g, "arm", at(-0.110, 0.01) * [1, 1, side], axis * [1, 1, side], 0.132, "torso")
    wound(g, "foreArm", at(0.250, 0.036) * [1, 1, side], axis * [1, 1, side], 0.146, "arm" + k)
    wound(g, "hand", on(0.238) * [1, 1, side], fore * [1, 1, side], 0.086, "foreArm" + k)


def welt(g, side, at, axis):
    """The padded edge of the vest's armhole."""
    if g.lod:
        return
    n = 11
    u = np.array([0.304, 0.876, 0.375])
    w = np.cross(axis, u)
    t = np.arange(n) * 2 * np.pi / n
    far = np.array([-0.270, -0.150, -0.010, 0.100, 0.190])
    wide, deep, low = [0.060, 0.146, 0.196, 0.190, 0.176], [0.065, 0.158, 0.202, 0.194, 0.178], [0.020, 0.005, 0.010, 0.040, 0.040]
    # Where the sleeve comes out of the vest.
    edge = []
    for a in t:
        spot = None
        for q in np.linspace(-0.24, 0.12, 70):
            o = np.interp(q, far, low)
            spot = at(q, o) + u * np.cos(a) * np.interp(q, far, deep) + w * np.sin(a) * np.interp(q, far, wide)
            tw, tf, tb = (float(x) for x in curve(TRUNK, spot[1]))
            tw = tw * 0.92 + 0.034
            reach = (abs(spot[2]) / tw) ** 2.5 + (abs(spot[0] - (tf + tb) / 2) / ((tf - tb) / 2 + 0.034)) ** 2.5
            if reach > 1 or spot[1] > 1.85:
                break
        edge.append(spot)
    edge = np.array(edge)
    edge = (np.roll(edge, 1, 0) + 2 * edge + np.roll(edge, -1, 0)) / 4
    mid = edge.mean(0)
    out = edge - mid
    out -= np.outer(out @ axis, axis)
    out /= np.linalg.norm(out, axis=1, keepdims=True)
    line = lambda r, d: edge + out * r + axis * d
    rows = [line(-0.030, -0.046), line(0.010, -0.016), line(-0.026, 0.022)]
    g.grid("welt", np.array(rows) * [1, 1, side], rigid("torso"), out=np.tile(line(-0.026, -0.014) * [1, 1, side], (3, 1)), local=np.column_stack([np.tile(t, 3), np.repeat([0.1, 0.5, 0.9], n)]))


def hand(g, side, on, fore):
    k = side_of(side)
    flip = lambda rings: np.asarray(rings) * [1, 1, side]
    reach = np.linalg.norm(WRIST - ELBOW)
    hold = lambda points: [between("foreArm" + k, "hand" + k, step(-0.060, 0.020, (np.array([p[0], p[1], p[2] * side]) - WRIST) @ fore)) for p in points]
    W = WRIST
    #      x from the wrist, up, side, half width, half thickness
    palm = [(0.030, 0.012, -0.002, 0.106, 0.082), (0.080, 0.030, -0.004, 0.128, 0.084), (0.130, 0.040, -0.004, 0.138, 0.078), (0.172, 0.034, -0.002, 0.134, 0.062), (0.196, 0.018, 0.0, 0.118, 0.042)]
    arm_ = [(*on(0.040), 0.114, 0.118), (*on(0.130), 0.120, 0.124), (*on(0.190), 0.114, 0.114), (*on(0.250), 0.098, 0.096)]
    rows = np.array(arm_ + [(W[0] + x, W[1] + y, W[2] + z, w, h) for x, y, z, w, h in palm])
    up = (0, 1, 0)
    if g.lod:
        tip = [(W[0] + 0.285, W[1] - 0.050, W[2], 0.112, 0.040), (W[0] + 0.330, W[1] - 0.170, W[2], 0.090, 0.028)]
        far = [rows[0], rows[5], tip[0], tip[1]] if g.lod == 1 else [rows[1], rows[6], tip[1]]
        g.grid("hand", flip(tube(far, [5, 4][g.lod - 1], start=0.5, up=up)), hold, caps=(False, True))
        if g.lod == 1:
            thumb = [(W[0] + 0.05, W[1], W[2] - 0.09, 0.05, 0.05), (W[0] + 0.19, W[1] - 0.06, W[2] - 0.215, 0.030, 0.030)]
            g.grid("hand", flip(tube(thumb, 4, up=up)), hold, caps=(False, True))
        return
    g.grid("hand", flip(tube(rows[[0, 2, 3, 4, 5, 6, 7, 8]], 10, up=up)), hold, caps=(False, True))
    # Thick fingers hang from the knuckles, curled towards the palm; the little finger curls most.
    for i, (z, long, curl) in enumerate(((-0.102, 1.18, 0.80), (-0.034, 1.32, 0.86), (0.034, 1.26, 0.94), (0.098, 1.06, 1.06))):
        x, y, ang, p = W[0] + 0.128, W[1] + 0.052, 0.05, []
        r = 0.0420 - 0.003 * (i == 3)
        for length, turn, w in ((0.0, 0.0, 0.80), (0.044, 0.12, 1.14), (0.062, 0.42, 0.98), (0.058, 0.56, 1.04), (0.056, 0.36, 0.92), (0.022, 0.14, 0.60)):
            ang += turn * curl
            x += np.cos(ang) * length * long
            y -= np.sin(ang) * length * long
            p.append((x, y, W[2] + z * (1 + 0.07 * len(p)), r * w, r * w))
        g.grid("finger", flip(tube(p, 6, up=up)), hold, caps=(False, True), local=np.column_stack([np.repeat(np.linspace(0, 1, 6), 6), np.tile(np.arange(6) / 6, 6) + i]))
    # The thumb stands well away, inward and down.
    p = [(0.020, -0.006, -0.066, 0.054, 0.052), (0.090, -0.012, -0.142, 0.055, 0.052), (0.142, -0.026, -0.190, 0.046, 0.045), (0.190, -0.046, -0.226, 0.049, 0.046), (0.226, -0.066, -0.246, 0.040, 0.038), (0.244, -0.080, -0.252, 0.020, 0.020)]
    g.grid("finger", flip(tube([(W[0] + x, W[1] + y, W[2] + z, a, b) for x, y, z, a, b in p], 7, up=up)), hold, caps=(False, True), local=np.column_stack([np.repeat(np.linspace(0, 1, 6), 7), np.tile(np.arange(7) / 7, 6) + 4]))


LEG = [
    # x, y, z, half width, half depth: baggy trousers that stack up on the boot
    (-0.055, 0.975, 0.192, 0.196, 0.262), (-0.040, 0.890, 0.208, 0.200, 0.276), (0.018, 0.800, 0.240, 0.198, 0.254), (0.085, 0.708, 0.266, 0.186, 0.220), (0.142, 0.622, 0.288, 0.176, 0.196),
    (0.156, 0.545, 0.302, 0.182, 0.198), (0.108, 0.478, 0.314, 0.174, 0.192), (0.044, 0.430, 0.322, 0.208, 0.214), (0.012, 0.388, 0.328, 0.170, 0.178), (-0.012, 0.352, 0.332, 0.190, 0.194), (-0.038, 0.300, 0.338, 0.158, 0.168), (-0.050, 0.352, 0.342, 0.088, 0.108),
]


def leg(g, side):
    k = side_of(side)
    hip, knee, foot = J["legR"], J["shinR"], J["footR"]
    n = [12, 6, 4][g.lod]
    rows = LEG if g.lod == 0 else [LEG[i] for i in ((0, 3, 5, 10) if g.lod == 1 else (0, 5, 10))]
    rings = tube(rows, n, start=0 if g.lod == 0 else np.pi / n, power=0.88)
    turn = np.arange(n) * 2 * np.pi / n
    for i, ring in enumerate(rings):
        y = rows[i][1]
        # The inner seam meets its twin at the crotch.
        ring[:, 2] = np.maximum(ring[:, 2], -0.012 if y > 0.76 else 0.052)
        if g.lod == 0 and i > 1:
            deep = 0.0 if i > 9 else 0.030 if i > 5 else 0.022
            mid = ring.mean(0)
            ring[:] = mid + (ring - mid) * (1 + deep * np.sin(turn * 2 + i * 2.1 + side) + deep * 0.7 * np.sin(turn * 5 - i * 1.3))[:, None]
            ring[:, 1] += (0.008 if 6 < i < 9 else 0.0) * np.sin(turn * 2 + i * 1.7 + side)
        ring *= [1, 1, side]
    down, shin = (knee - hip) / np.linalg.norm(knee - hip), (foot - knee) / np.linalg.norm(foot - knee)
    fold = down - shin
    fold /= np.linalg.norm(fold)

    def weights(points):
        out = []
        for p in points:
            q = np.array([p[0], p[1], p[2] * side])
            # Split the knee along the plane that halves the bend, so neither side folds into the other.
            t = (q - knee) @ (down + shin) / np.linalg.norm(down + shin)
            if q[1] > 0.70:
                # The seat follows the pelvis, the outside of the thigh the leg.
                out.append(between("hip", "leg" + k, step(1.00, 0.74, q[1]) * step(-0.02, 0.17, q[2])))
            elif q[1] > 0.36:
                out.append(between("leg" + k, "shin" + k, step(-0.075, 0.090, t)))
            else:
                out.append(between("shin" + k, "foot" + k, 0.5 * step(0.40, 0.30, q[1])))
        return out

    core = [[r[0], r[1], r[2] * side] for r in rows]
    if g.lod == 0:
        # The turned-in hem has its own vertices, so the outside keeps clean normals.
        shaft = lambda points: [between("shin" + k, "foot" + k, 0.5) if p[1] < 0.33 else between("foot" + k, "shin" + k, 0.6 * step(0.26, 0.39, p[1])) for p in points]
        g.grid("hem", rings[-2:], shaft, out=np.repeat([[core[-2][0], core[-2][1] + 0.3, core[-2][2]]], 2 * n, 0), local=np.column_stack([np.tile(np.linspace(0, 1, n), 2), np.repeat([1.0, 1.0], n)]))
        rings, core = rings[:-1], core[:-1]
    g.grid("leg", rings, weights, caps=(False, g.lod == 1), out=np.repeat(core, n, 0))
    if g.lod == 0:
        # Shut on top, so nobody looks up through the trunk once he lies down.
        lid = np.vstack([rings[0], [rings[0].mean(0)]])
        g.add("leg", lid, [(i, (i + 1) % n, n) for i in range(n)], weights, out=lid - [0, 0.2, 0])
    boot(g, side)
    wound(g, "leg", [0.010, 0.815, 0.225 * side], [0.40, -1, 0.15 * side], 0.176, "hip")
    wound(g, "shin", [0.143, 0.612, 0.289 * side], [0.15, -1, 0.06 * side], 0.150, "leg" + k)


def boot(g, side):
    """Footprint rows from the lug sole to the shaft; the toe turned out."""
    k = side_of(side)
    yaw = 0.10
    n = [12, 6, 4][g.lod]
    t = np.arange(n) * 2 * np.pi / n

    def ring(y, heel, toe, half, slope=0.0, power=0.80):
        s, co = spow(np.sin(t), power), spow(np.cos(t), power)
        x = (toe + heel) / 2 + co * (toe - heel) / 2
        along = np.clip((x - heel) / (toe - heel), 0, 1)
        w = half * (0.84 + 0.26 * np.sin(np.pi * np.clip(along * 1.02 - 0.10, 0, 1)) ** 0.8)
        z = s * w
        return np.column_stack([x * np.cos(yaw) - z * np.sin(yaw), y + slope * along, 0.342 + (x - 0.02) * np.sin(yaw) + z * np.cos(yaw)]) * [1, 1, side]

    sole = [(0.000, -0.244, 0.352, 0.152), (0.082, -0.250, 0.360, 0.160), (0.096, -0.218, 0.322, 0.134)]
    upper = [(0.082, -0.226, 0.328, 0.136), (0.135, -0.232, 0.348, 0.154), (0.200, -0.224, 0.340, 0.154), (0.252, -0.212, 0.302, 0.138), (0.284, -0.204, 0.214, 0.116), (0.304, -0.198, 0.126, 0.106), (0.340, -0.190, 0.090, 0.106), (0.385, -0.150, 0.060, 0.100)]
    shaft = lambda p: [between("foot" + k, "shin" + k, 0.6 * step(0.26, 0.39, q[1])) for q in p]
    if g.lod:
        far = [(0.0, -0.245, 0.344, 0.150), (0.086, -0.246, 0.346, 0.150), (0.235, -0.212, 0.285, 0.132), (0.420, -0.150, 0.060, 0.096)]
        far = [far[0], far[2], far[3]] if g.lod == 1 else [far[0], (0.215, -0.212, 0.300, 0.136), (0.420, -0.150, 0.060, 0.098)]
        g.grid("boot", [ring(*r) for r in far], shaft, caps=(True, False), out=[0.03, 0.12, 0.342 * side])
        return
    g.grid("sole", [ring(*r) for r in sole], rigid("foot" + k), caps=(True, False), out=[0.05, 0.045, 0.345 * side])
    g.grid("boot", [ring(*r) for r in upper], shaft, out=[0.03, 0.14, 0.342 * side])
    # Laces: cords zigzag over the tongue.
    for i, (x, y, half) in enumerate(((0.232, 0.284, 0.052), (0.182, 0.302, 0.056), (0.136, 0.322, 0.056))):
        lean = 0.020 * (1 if i % 2 else -1)
        ps = [(x - 0.030, y - 0.022, -half), (x + lean * 0.3, y + 0.012, 0.0), (x - 0.030 + lean, y - 0.020, half)]
        path = [(a * np.cos(yaw) - z * np.sin(yaw), h, 0.342 + (a - 0.02) * np.sin(yaw) + z * np.cos(yaw), 0.0105, 0.0105) for a, h, z in ps]
        g.grid("lace", tube(path, 3, up=(0, 1, 0)) * [1, 1, side], rigid("foot" + k))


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
            rings.append(np.column_stack([deep + slope + [0.003 + 0.016 * np.sqrt(1 - k * k), 0.012, 0.012][g.lod], v, w]))
        a = np.tile(np.linspace(0, 2 * np.pi, n, endpoint=False), m)
        k = np.repeat((1.0, 0.72, 0.36)[:m], n)
        g.grid("eye", from_head(rings), rigid("head"), caps=(False, True), out=from_head([0.05, EYE_V, side * 0.05]), local=np.column_stack([np.cos(a) * k, np.sin(a) * k]), role=2)


def sculpt(lod):
    g = Body(lod)
    head(g)
    eyes(g)
    helmet(g)
    hair(g)
    shirt(g)
    collar(g)
    chain(g)
    vest(g)
    belt(g)
    wound(g, "head", [0.276, NECK_TOP + 0.012, 0], [0.04, 1, 0], [0.112, 0.112, 0.11][lod], "torso")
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
