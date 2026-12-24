"""Skater kid, authored from nothing on the rest joints of his rig.

Game metres: x forward, y up, z to his right. Every piece is its own sheet with its own weights. The head is
drawn in its own frame (forward, up, side from under the chin, in units of SCALE). Hands are drawn as the
target picture holds them and carried back to rest through the pose in paint/pose.npz. `sculpt(lod)` returns the Body.
"""

import json
from pathlib import Path

import numpy as np
from scipy.interpolate import PchipInterpolator
from scipy.spatial import Delaunay

ROOT = Path(__file__).resolve().parents[2]
RIG = json.loads((ROOT / ".cache/assets/figures/inf.skater.lod0.json").read_text())["bones"]
NAMES = [b["name"] for b in RIG]
J = {b["name"]: np.array(b["point"], float) for b in RIG}
_pose = np.load(Path(__file__).parent / "paint/pose.npz")
POSE = dict(zip(_pose["names"].tolist(), _pose["bones"]))
SCALE = 0.655
CHIN = np.array([-0.0165, 0.942, 0.0])
# Eyes and mouth in the head frame: height, half spacing, half sizes.
EYE_V, EYE_W, EYE_RW, EYE_RV, EYE_SLOPE = 0.234, 0.0800, 0.0375, 0.0180, 0.02
MOUTH_V, MOUTH_W, MOUTH_H = 0.1010, 0.071, 0.050


# Joints of the drawn right arm at rest, mirrored for the left one: armSockets of viewTraits.ts holds the same numbers.
WRIST, KNUCKLES = (0.060, 0.738, 0.300), (0.061, 0.680, 0.397)


def _seat(name, parent, joint):
    m = POSE[name].copy()
    m[:3, 3] += (POSE[parent] @ np.r_[joint, 1] - m @ np.r_[joint, 1])[:3]
    POSE[name] = m


for _s, _k in (("R", 1), ("L", -1)):
    _seat("foreArm" + _s, "arm" + _s, np.multiply(WRIST, (1, 1, _k)))
    _seat("hand" + _s, "foreArm" + _s, np.multiply(KNUCKLES, (1, 1, _k)))


def from_head(q):
    return CHIN + SCALE * np.asarray(q, float)


def to_head(p):
    return (np.asarray(p, float) - CHIN) / SCALE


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
        # Where the weights that hold a point in the target picture are not those it moves with.
        self.drawn = {}
        self.nails = []
        # Faces no camera reaches: they still shape the shading round them, but are not exported.
        self.unseen = []

    def add(self, part, points, faces, weights, local=None, out=None, role=-7):
        """`out` is a point or one point per vertex the faces look away from."""
        points, faces = np.asarray(points, float), np.asarray(faces, int)
        tri = points[faces]
        n = np.cross(tri[:, 1] - tri[:, 0], tri[:, 2] - tri[:, 0])
        if out is None:
            flip = np.einsum("ij,ij->", tri[:, 0] - points.mean(0), n) < 0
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
        out = None if out is None else np.broadcast_to(np.asarray(out, float), points.shape)
        for on, row in zip(caps, (0, m - 1)):
            if on and self.lod:
                # Far off an end is closed flat, without a point in its middle.
                a = row * n
                faces += [(a, a + i + 1, a + i) if row == 0 else (a, a + i, a + i + 1) for i in range(1, n - 1)]
            elif on:
                points = np.vstack([points, r[row].mean(0)])
                local = np.vstack([local, local[row * n : row * n + n].mean(0)])
                out = None if out is None else np.vstack([out, out[row * n : row * n + n].mean(0)])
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
    (-0.040, 0.058, 0.120, 0.000), (-0.020, 0.102, 0.164, -0.030), (0.010, 0.133, 0.178, -0.070), (0.050, 0.152, 0.184, -0.110), (0.100, 0.163, 0.187, -0.140),
    (0.160, 0.167, 0.188, -0.160), (0.220, 0.171, 0.186, -0.170), (0.280, 0.169, 0.182, -0.170), (0.340, 0.158, 0.168, -0.160), (0.400, 0.130, 0.140, -0.135),
]


def mouth_r(w, v):
    """1 on the edge of the opening. It gapes wider below than above."""
    y = (v - MOUTH_V) / MOUTH_H
    wide = MOUTH_W * (1 - 0.06 * y)
    return (np.abs(w / wide) ** 2.3 + np.abs(y) ** 2.3) ** (1 / 2.3)


def eye_r(w, v):
    a = np.abs(w) - EYE_W
    return np.hypot(a / EYE_RW, (v - EYE_V - a * EYE_SLOPE) / EYE_RV)


def brow_v(a):
    """Height of the middle of a brow at that distance from the nose."""
    return 0.266 + (np.asarray(a, float) - 0.05) * 0.22


def face_at(turn, v):
    """turn 0 is straight ahead, positive to his right."""
    w0, f, b = curve(FACE, v)
    s, c = np.sin(turn), np.cos(turn)
    w = spow(s, 0.84) * w0
    u = np.where(c > 0, spow(c, 0.80) * f, spow(c, 0.9) * -b)
    a = np.abs(w)
    ahead = step(0.0, 0.45, c)
    bump = lambda cw, cv, rw, rv: np.exp(-(((a - cw) / rw) ** 2) - ((v - cv) / rv) ** 2)
    e, m = eye_r(w, v), mouth_r(w, v)
    lift = 0.056 * np.exp(-((a / 0.029) ** 2)) * step(0.272, 0.200, v) * step(0.172, 0.190, v)
    lift += 0.034 * bump(0.033, 0.193, 0.016, 0.015) + 0.010 * bump(0, 0.262, 0.018, 0.03)
    # A heavy scowl: the brows come down to the lids over the nose and hang out over the eyes.
    lift += 0.034 * np.exp(-(((v - brow_v(a) - 0.003) / 0.0145) ** 2)) * (0.45 + 0.55 * step(0.040, 0.075, a)) * step(0.008, 0.026, a) * step(0.155, 0.110, a)
    lift -= 0.012 * bump(0.0, 0.246, 0.010, 0.012)
    lift -= 0.010 * np.exp(-((e / 1.45) ** 4))
    lift += 0.006 * np.sqrt(np.clip(1 - (e / 1.02) ** 2, 0, 1))
    # Cheeks pushed up by the open mouth, with the fold from nostril to jaw below them.
    lift += 0.025 * bump(0.104, 0.178, 0.030, 0.024)
    lift -= 0.011 * np.exp(-(((a - 0.050 - (0.200 - v) * 0.62) / 0.009) ** 2)) * step(0.095, 0.125, v) * step(0.205, 0.185, v)
    lift += 0.016 * np.exp(-(((m - 1.0) / 0.55) ** 2)) + (0.016 + 0.008 * step(MOUTH_V, MOUTH_V - MOUTH_H, v)) * np.exp(-(((m - 1.14) / 0.12) ** 2))
    lift += 0.006 * bump(0.117, 0.095, 0.03, 0.045)
    lift += 0.012 * bump(0, 0.004, 0.046, 0.024)
    lift -= 0.066 * step(1.02, 0.72, m)
    # A short chin.
    v = v + 0.018 * step(0.045, -0.040, v)
    return np.stack([u + lift * ahead, v * np.ones_like(u), w], -1)


def turn_of(w, v):
    w0 = curve(FACE, v)[0]
    return np.arcsin(np.clip(spow(np.clip(w / w0, -1, 1), 1 / 0.84), -1, 1))


def head(g):
    if g.lod:
        turns = np.radians([-180, -100, -52, 0, 52, 100, 180] if g.lod == 1 else [-180, -75, 0, 75, 180])
        vs = [-0.028, 0.055, 0.15, 0.355] if g.lod == 1 else [-0.02, 0.09, 0.355]
        rows = [face_at(turns, np.full(len(turns), v)) for v in vs]
        for r in rows:
            r[:, 0] = np.maximum(r[:, 0], 0.165 * np.cos(turns)) + 0.008 * (np.cos(turns) > 0.9)
        # A broad chin: few rows would draw it out to a wedge.
        rows[0] = rows[0] * [1, 1, 1.35]
        # Hair and cap cover the back of the head.
        low = 3 if g.lod == 1 else len(rows)
        g.grid("face", from_head(rows[:low]), rigid("head"), closed=False, caps=(True, False), out=from_head([0, 0.15, 0]))
        if g.lod == 1:
            g.grid("face", from_head(np.array(rows[2:])[:, 1:-1]), rigid("head"), closed=False, out=from_head([0, 0.15, 0]))
        return
    pts = []
    ring = lambda n, k, fn: [fn(a, k) for a in np.linspace(0, 2 * np.pi, n, endpoint=False)]

    def lip(a, k):
        y = MOUTH_V + spow(np.sin(a), 2 / 2.3) * MOUTH_H * k
        w = spow(np.cos(a), 2 / 2.3) * MOUTH_W * k * (1 - 0.06 * (y - MOUTH_V) / MOUTH_H)
        return w, y

    for n, k in ((7, 0.34), (14, 0.72), (20, 0.92), (20, 1.03), (20, 1.17), (15, 1.38)):
        pts += [(turn_of(w, v), v) for w, v in ring(n, k, lip) if v > -0.024]
    for side in (-1, 1):
        def lid(a, k, side=side):
            x = np.cos(a) * EYE_RW * k
            return side * (EYE_W + x), EYE_V + np.sin(a) * EYE_RV * k + x * EYE_SLOPE

        for n, k in ((1, 0.0), (8, 0.55), (14, 0.98), (14, 1.22), (12, 1.62)):
            pts += [(turn_of(w, v), v) for w, v in ring(n, k, lid)]
    for v, ws in ((0.272, (0, 0.016)), (0.252, (0, 0.013, 0.026)), (0.232, (0, 0.013)), (0.213, (0, 0.012, 0.026)), (0.198, (0, 0.012, 0.026, 0.038)), (0.186, (0, 0.012, 0.030)), (0.177, (0, 0.02, 0.042))):
        pts += [(turn_of(s * w, v), v) for w in ws for s in ((1,) if w == 0 else (-1, 1))]
    fixed = np.array(pts, float)
    for v in (-0.04, -0.018, 0.008, 0.036, 0.068, 0.102, 0.138, 0.172, 0.210, 0.250, 0.284, 0.312, 0.345):
        for t in np.radians([-180, -140, -108, -88, -72, -58, -46, -34, -22, -11, 0, 11, 22, 34, 46, 58, 72, 88, 108, 140, 180]):
            if abs(t) < 1.5 and eye_r(np.sin(t) * 0.17, v) < 1.95:
                continue
            if np.min(np.hypot((fixed[:, 0] - t) * 0.17, fixed[:, 1] - v)) > 0.0225:
                if abs(t) < 1.4 and mouth_r(np.sin(t) * 0.16, v) < 1.3:
                    continue
                pts.append((t, v))
    pts = np.array(pts, float)
    tri = Delaunay(pts * [0.17, 1]).simplices
    q = face_at(pts[:, 0], pts[:, 1])
    flat = lambda m: (m[:, 1, 0] - m[:, 0, 0]) * (m[:, 2, 1] - m[:, 0, 1]) - (m[:, 1, 1] - m[:, 0, 1]) * (m[:, 2, 0] - m[:, 0, 0])
    tri = tri[np.abs(flat(pts[tri] * [0.17, 1])) > 1e-6]
    n = len(q)
    points = np.vstack([q, [[0.055, -0.040, 0]]])
    low = np.flatnonzero(pts[:, 1] < -0.039)
    low = low[np.argsort(pts[low, 0])]
    turn = flat(pts[tri]) < 0
    tri[turn] = tri[turn][:, ::-1]
    under = [(n, low[i + 1], low[i]) for i in range(len(low) - 1)]
    g.add("face", from_head(points), np.vstack([tri, under]), rigid("head"), np.vstack([pts, [[0, -0.05]]]), out=from_head([0.0, 0.15, 0]))
    teeth(g)
    # It lies on the floor of the mouth and bulges up behind the lower teeth.
    t = np.array([(0.104, 0.050, 0.002, 0.046, 0.012), (0.130, 0.062, 0.002, 0.054, 0.016), (0.156, 0.064, 0.000, 0.048, 0.015), (0.178, 0.056, -0.002, 0.030, 0.008)])
    g.grid("tongue", from_head(tube(t, 8, up=(0, 1, 0))), rigid("head"), caps=(False, True))
    for side in (-1, 1):
        ear(g, side)


def teeth(g):
    # Angle round the opening, length, half width. Uneven on purpose.
    up = [(30, 0.009, 0.0070), (44, 0.013, 0.0085), (59, 0.0165, 0.0095), (75, 0.0115, 0.0085), (90, 0.0145, 0.0105), (106, 0.0125, 0.0095), (121, 0.0165, 0.0090), (136, 0.010, 0.0085), (150, 0.0085, 0.0065)]
    down = [(206, 0.012, 0.0085), (222, 0.0155, 0.0095), (238, 0.0135, 0.0090), (253, 0.0165, 0.0100), (268, 0.0135, 0.0092), (283, 0.0160, 0.0098), (299, 0.0125, 0.0090), (314, 0.0155, 0.0095), (331, 0.011, 0.0080)]
    for deg, long, r in up + down:
        a = np.radians(deg)
        s = 1 if deg < 180 else -1
        k = 0.955
        y = MOUTH_V + spow(np.sin(a), 2 / 2.3) * MOUTH_H * k
        w = spow(np.cos(a), 2 / 2.3) * MOUTH_W * k
        root = face_at(turn_of(np.array(w * 1.06), np.array(y)), np.array(MOUTH_V + (y - MOUTH_V) * 1.1))
        root = np.array([min(root[0] - 0.008, 0.200), y + s * 0.006, w])
        lean = np.array([0.02 + 0.14 * np.sin(deg * 1.7), -s, -np.sign(w) * 0.12 * abs(w) / MOUTH_W + 0.10 * np.sin(deg * 2.9)])
        across = np.array([-abs(w) / MOUTH_W * np.sign(w) - w * 2, 0, 1.0])
        across /= np.linalg.norm(across)
        deep = np.cross(across, lean)
        deep /= np.linalg.norm(deep)
        face = deep * (np.sign(deep[0]) or 1)
        rows = []
        for t, k in ((0, 0.92), (0.6, 1.0), (1.0, 0.62 if s > 0 else 0.70)):
            c = root + lean * long * 0.86 * t
            rows.append([c + across * r * k, c + face * r * 0.7 * k, c - across * r * k])
        g.grid("tooth", from_head(rows), rigid("head"), closed=False, out=from_head(root - face * 0.05))


def ear(g, side):
    n = 8
    a = np.linspace(0, 2 * np.pi, n, endpoint=False)
    wide, tall = 0.040 * (1 + 0.24 * np.sin(a)), 0.066 * (1 + 0.14 * np.clip(np.sin(a), 0, 1) ** 4)
    at = lambda k, z: np.column_stack([-0.022 + np.cos(a) * wide * k - 0.014 * np.sin(a) * k, 0.190 + np.sin(a) * tall * k, side * (z + 0.026 * -np.cos(a) * k)])
    rings = [at(0.72, 0.146), at(1.0, 0.186), at(0.86, 0.203), at(0.48, 0.174)]
    g.grid("ear", from_head(rings), rigid("head"), caps=(False, True), out=from_head([-0.012, 0.190, side * 0.13]))


# ---------------------------------------------------------------- cap
CAP_X, CAP_RX, CAP_RZ, CAP_H = -0.083, 0.170, 0.159, 0.166
DOME = [(0.0, 1.0), (0.20, 1.0), (0.40, 0.985), (0.59, 0.935), (0.75, 0.83), (0.875, 0.665), (0.955, 0.44), (0.99, 0.22), (1.0, 0.0)]


def rim_y(turn):
    """The edge sits high over the brow and drops behind the ears."""
    return 1.142 + 0.022 * np.cos(turn) - 0.006 * np.sin(turn) ** 2


def dome(turn, k, off=0.0):
    """k runs 0 at the edge to 1 on the crown, whose top leans forward."""
    d = np.array(DOME)
    at = np.linspace(0, 1, len(d))
    h, r = np.interp(k, at, d[:, 0]), np.interp(k, at, d[:, 1])
    y = rim_y(turn)
    x = CAP_X + spow(np.cos(turn), 0.94) * (CAP_RX + off) * r + 0.028 * h
    return np.stack([x, y + (1.150 + CAP_H - y) * h + off * h, spow(np.sin(turn), 0.94) * (CAP_RZ + off) * r], -1)


def hat(g):
    n = [18, 9, 6][g.lod]
    t = np.arange(n) * 2 * np.pi / n
    core = [CAP_X, 1.14, 0]
    if g.lod == 0:
        inner = dome(t, 0.0, -0.016)
        lip = dome(t, 0.0, -0.002) - [0, 0.004, 0]
        rows = [inner, lip] + [dome(t, k) for k in (0.16, 0.34, 0.52, 0.68, 0.82, 0.93)]
        g.grid("cap", rows, rigid("head"), caps=(True, True), out=core)
        a = np.arange(6) * np.pi * 2 / 6
        top = np.array([-0.066, 1.158 + CAP_H, 0])
        g.grid("button", [top + np.column_stack([np.cos(a) * r, 0 * a + h, np.sin(a) * r]) for r, h in ((0.022, -0.014), (0.025, 0.004), (0.017, 0.013))], rigid("head"), caps=(False, True), out=top - [0, 0.02, 0])
    else:
        g.grid("cap", [dome(t, k) for k in ([0, 0.42, 0.74] if g.lod == 1 else [0, 0.62])], rigid("head"), caps=(True, True), out=core)
    # The bill: springs from the front of the edge, bends down at both corners.
    m = [13, 6, 4][g.lod]
    s = np.sin(np.linspace(-1, 1, m) * np.pi / 2)
    turn = s * np.radians([52, 52, 44][g.lod])
    root = dome(turn, 0.02, [-0.004, 0.006, -0.012][g.lod])
    if g.lod == 2:
        # On the flat sides of the six-cornered cap.
        front, corner = dome(np.array([0.0]), 0.02, 0.004)[0], dome(np.array([-np.pi / 3, np.pi / 3]), 0.02, 0.004)
        root = np.array([front + (corner[int(k > 0)] - front) * abs(k) for k in (-0.75, -0.36, 0.36, 0.75)])
    reach = [0.093, 0.093, 0.105][g.lod] * np.clip(1 - np.abs(s) ** 2.1, 0, 1) ** 0.92
    out = np.column_stack([np.cos(turn * 0.42), 0 * s, np.sin(turn * 0.42)])
    droop = lambda k: -k * (0.010 + 0.036 * np.abs(s) ** 1.7) * np.sqrt(reach / reach.max())
    edge = lambda k, dv: root + out * (reach * k)[:, None] + np.column_stack([0 * s, droop(k) + dv, 0 * s])
    if g.lod == 0:
        rows = [edge(0, 0.013), edge(0.5, 0.014), edge(0.95, 0.005), edge(1.02, -0.001), edge(0.95, -0.006), edge(-0.05, -0.008)]
    else:
        rows = [edge(0, 0.014 if g.lod == 1 else 0.034), edge(1.0, 0.0), edge(0.0, -0.012)][: 3 if g.lod == 1 else 2]
    mid = np.tile(root + out * (reach * 0.5)[:, None] - [0, 0.004 if g.lod < 2 else 0.05, 0], (len(rows), 1))
    g.grid("bill", rows, rigid("head"), closed=False, out=mid, local=np.column_stack([np.tile(s, len(rows)), np.repeat(np.linspace(0, 1, len(rows)), m)]))


# ---------------------------------------------------------------- hair
# turn from ahead, root height, tip as outward, up and turn change, half width
LOCKS = [
    (124, 1.116, 0.052, -0.050, 12, 0.030), (140, 1.124, 0.058, -0.036, 9, 0.033), (158, 1.118, 0.054, -0.050, 7, 0.036), (134, 1.080, 0.046, -0.066, 11, 0.032), (155, 1.082, 0.044, -0.070, 7, 0.038),
    (171, 1.106, 0.050, -0.060, -7, 0.038), (146, 1.046, 0.042, -0.086, 9, 0.042), (168, 1.046, 0.040, -0.092, -6, 0.044), (112, 1.090, 0.044, -0.046, 13, 0.029),
]
# Tufts behind the ear, sprung out by the cap: root, tip, half width.
TUFTS = [
    ((-0.122, 1.150, 0.146), (-0.196, 1.176, 0.180), 0.022), ((-0.138, 1.134, 0.148), (-0.262, 1.142, 0.176), 0.034), ((-0.120, 1.122, 0.156), (-0.196, 1.100, 0.222), 0.024),
    ((-0.112, 1.106, 0.156), (-0.226, 1.064, 0.186), 0.036), ((-0.080, 1.100, 0.158), (-0.120, 1.058, 0.212), 0.022), ((-0.056, 1.104, 0.154), (-0.112, 1.022, 0.182), 0.028),
]
# In front of the ear: height above, height of the tip, turn.
BURNS = [(74, 1.128, 1.058, 68, 0.015), (64, 1.130, 1.086, 55, 0.014)]


def skull_at(deg, y, off=0.0):
    a = np.radians(deg)
    p = from_head(face_at(np.array(a), np.array((y - CHIN[1]) / SCALE)))
    return p + np.array([np.cos(a), 0, np.sin(a)]) * off


def hair(g):
    if g.lod:
        t = [95, 135, 180, 225, 265] if g.lod == 1 else [100, 180, 260]
        rows = [[skull_at(a, 1.172, 0.046) for a in t], [skull_at(a, 1.020, 0.030) for a in t]]
        g.grid("hair", rows, rigid("head"), closed=False, out=[0, 1.12, 0])
        return
    t = np.linspace(86, 274, 10)
    rows = []
    for y, off in ((1.152, 0.034), (1.095, 0.034), (1.045, 0.022), (0.995, -0.004)):
        rows.append([skull_at(a, y, off if 0 < i < 9 else -0.006) for i, a in enumerate(t)])
    g.grid("hair", rows, rigid("head"), closed=False, out=[0.0, 1.07, 0], local=np.column_stack([np.repeat(0.5, 40), np.tile(np.linspace(0, 1, 10), 4)]))
    for i, (a, y, far, up, swing, half) in enumerate(LOCKS):
        for side in (-1, 1):
            k = 1 + 0.12 * ((i * 5 + side) % 3 - 1)
            path = []
            for s, wide in ((0, 0.95), (0.5, 0.92), (1, 0.05)):
                # Out first, then flicked up at the end.
                p = skull_at((a + swing * s) * side, y - 0.004, 0.006 + far * k * s**0.9)
                p[1] += (up - 0.012) * k * s**1.7 - 0.026 * np.sin(np.pi * s)
                path.append((*p, half * 0.98 * wide, 0.020 * wide + 0.001))
            rings = tube(np.array(path), 3, up=(0, 1, 0.2 * side))
            g.grid("hair", rings, rigid("head"), caps=(False, True), local=np.column_stack([np.repeat([0, 0.5, 1], 3), np.full(9, (i * 0.37 + side * 0.11) % 1)]))
    # Every tuft parts into two slim strands of their own length, curved like a hook.
    for i, (root, tip, half) in enumerate(TUFTS):
        for side in (-1, 1):
            for twin in (-1, 1):
                a, b = np.array(root), np.array(tip) + [-0.030, 0.004, -0.018] + [0.012 * (side < 0) * ((i % 3) - 1), 0.008 * (side < 0) * ((i % 2) * 2 - 1), 0]
                a = a + [0, 0.011 * twin, 0]
                b = a + (b - a) * (1.06 if twin * (1 - 2 * (i % 2)) > 0 else 0.78) + [0, 0.015 * twin, 0.008 * twin]
                path = []
                for s, wide in ((0, 0.85), (0.36, 1.0), (0.72, 0.74), (1, 0.04)):
                    q = a + (b - a) * s
                    q[1] -= (0.024 + 0.010 * (i % 2)) * np.sin(np.pi * s**0.8)
                    q[2] += 0.012 * np.sin(np.pi * s) * ((i * 2) % 3 - 1)
                    path.append((*q, 0.017 * wide + 0.001, half * 0.80 * wide))
                rings = tube(np.array(path), 3, start=0.5 + i * 1.3 + twin * 0.4, up=(0, 1, 0.9 * ((i * 2) % 5 - 2) / 2)) * [1, 1, side]
                g.grid("hair", rings, rigid("head"), caps=(False, True), local=np.column_stack([np.repeat([0, 0.4, 0.75, 1], 3), np.full(12, (i * 0.29 + side * 0.13 + twin * 0.21 + 0.5) % 1)]))
    for i, (a, top, tip, b, half) in enumerate(BURNS):
        for side in (-1, 1):
            path = []
            for s, wide in ((0, 1.0), (0.45, 1.0), (1, 0.08)):
                p = skull_at((a + (b - a) * s) * side, top + (tip - top) * s, 0.006 + 0.004 * np.sin(np.pi * s))
                path.append((*p, half * wide, 0.006 * wide + 0.001))
            normal = (np.cos(np.radians(a)), 0, np.sin(np.radians(a)) * side)
            g.grid("hair", tube(np.array(path), 3, up=normal), rigid("head"), caps=(False, True), local=np.column_stack([np.repeat([0, 0.5, 1], 3), np.full(9, (i * 0.31 + 0.2) % 1)]))


# ---------------------------------------------------------------- trunk
TRUNK = [
    # y, half width, front, back
    (0.480, 0.150, 0.130, -0.125), (0.498, 0.176, 0.170, -0.150), (0.512, 0.196, 0.190, -0.160), (0.540, 0.208, 0.200, -0.166), (0.580, 0.208, 0.196, -0.168), (0.640, 0.202, 0.170, -0.174), (0.700, 0.197, 0.143, -0.186),
    (0.760, 0.196, 0.116, -0.198), (0.810, 0.210, 0.090, -0.206), (0.850, 0.234, 0.064, -0.208), (0.880, 0.222, 0.042, -0.194), (0.905, 0.165, 0.018, -0.165), (0.920, 0.100, 0.000, -0.140),
]


def trunk_at(turn, y, off=0.0, power=0.82):
    w, f, b = curve(TRUNK, y)
    s, c = np.sin(turn), np.cos(turn)
    mid, half = (f + b) / 2, (f - b) / 2
    return np.stack([mid + spow(c, power) * (half + off), y * np.ones_like(turn), spow(s, power) * (w + off)], -1)


def on_front(z, y, off=0.0):
    """The cloth of the front at z, y."""
    w = curve(TRUNK, y)[0]
    return trunk_at(np.arcsin(np.sign(z) * np.clip(np.abs(z) / (w + off), 0, 1) ** (1 / 0.82)), np.asarray(y, float), off)


def trunk_weights(points):
    return [between("hip", "torso", step(0.50, 0.66, p[1])) for p in points]


def hoodie(g):
    n = [20, 8, 6][g.lod]
    t = np.arange(n) * 2 * np.pi / n + (np.pi / n if g.lod == 2 else 0)
    ys = [[0.480, 0.508, 0.545, 0.590, 0.650, 0.725, 0.800, 0.866, 0.905], [0.500, 0.61, 0.875], [0.505, 0.875]][g.lod]
    rows = []
    for i, y in enumerate(ys):
        # Heavy cloth: long shallow folds pulled in over the pocket.
        fold = 0.0045 * np.sin(t * 5 + y * 26) * step(0.52, 0.60, y) * step(0.86, 0.78, y) * step(0.45, 0.2, np.cos(t)) if g.lod == 0 else 0
        # Far off, the top of the trunk tucks in under the hood.
        r = trunk_at(t, np.full(n, float(y)), -0.045 if g.lod and i == len(ys) - 1 else 0.0)
        r[:, 0] += np.cos(t) * fold
        r[:, 2] += np.sin(t) * fold
        rows.append(r)
    g.grid("hoodie", rows, trunk_weights, caps=(g.lod == 0, g.lod == 0), out=np.array([-0.01, 0.7, 0]))
    if g.lod:
        return
    # Kangaroo pocket: a sheet with a rolled edge.
    out_z = [(0.520, 0.130), (0.540, 0.166), (0.566, 0.190), (0.594, 0.186), (0.645, 0.150), (0.700, 0.120)]
    m = 9
    u = np.linspace(-1, 1, m)
    core, rim = [], []
    for y, half in out_z:
        core.append(on_front(u * half, np.full(m, y), 0.019 + 0.004 * np.exp(-(((y - 0.58) / 0.04) ** 2))))
    core = np.array(core)
    sink = lambda r: r - [0.016, 0, 0]
    rows = np.concatenate([[sink(core[0]) - [0, 0.004, 0]], core, [sink(core[-1]) + [0, 0.004, 0]]])
    left, right = rows[:, :1] - [0.014, 0, 0.004], rows[:, -1:] - [0.014, 0, -0.004]
    rows = np.concatenate([left, rows, right], 1)
    a, b = np.meshgrid(np.concatenate([[-1.05], u, [1.05]]), np.linspace(0, 1, len(rows)))
    g.grid("pocket", rows, trunk_weights, closed=False, out=np.array([-0.05, 0.62, 0]), local=np.column_stack([a.ravel(), b.ravel()]))
    # Drawstrings from the hood, with metal ends.
    for path, part in (
        # Where the picture has them.
        ([(0.094, 0.878), (0.097, 0.852), (0.100, 0.822), (0.099, 0.792), (0.097, 0.766)], "string"),
        ([(-0.058, 0.866), (-0.059, 0.838), (-0.063, 0.806), (-0.071, 0.772), (-0.083, 0.735)], "string"),
    ):
        q = np.array(path)
        p = on_front(q[:, 0], q[:, 1], 0.0030)
        r = np.array([0.0060, 0.0056, 0.0054, 0.0072, 0.0050])
        g.grid(part, tube(np.column_stack([p, r, r]), 5), trunk_weights, caps=(False, True))
    # The braided cord sewn across the chest.
    cord = [
        [(0.200, 0.800), (0.169, 0.835), (0.139, 0.850), (0.100, 0.868)],
        [(0.099, 0.832), (0.078, 0.858), (0.060, 0.886), (0.028, 0.877), (-0.004, 0.858), (-0.028, 0.866), (-0.056, 0.878)],
        [(-0.064, 0.868), (-0.095, 0.849), (-0.122, 0.827), (-0.146, 0.786)],
    ]
    for row in cord:
        q = np.array(row)
        p = on_front(q[:, 0], q[:, 1], 0.0060)
        g.grid("cord", tube(np.column_stack([p, np.full(len(p), 0.0076), np.full(len(p), 0.0076)]), 3), trunk_weights)


# Round the neck: turn, then forward, up, side of the inner edge, the crest, the outer shoulder and the lower drape.
HOOD = [
    (0, (0.030, 0.866, 0.0), (0.048, 0.868, 0.0), (0.060, 0.854, 0.0), (0.054, 0.838, 0.0)),
    (32, (0.026, 0.908, 0.056), (0.044, 0.914, 0.072), (0.060, 0.896, 0.088), (0.062, 0.862, 0.096)),
    (62, (-0.006, 0.936, 0.098), (0.004, 0.948, 0.124), (0.008, 0.920, 0.156), (0.016, 0.882, 0.184)),
    (95, (-0.066, 0.950, 0.122), (-0.074, 0.964, 0.152), (-0.086, 0.934, 0.212), (-0.084, 0.884, 0.246)),
    (130, (-0.134, 0.952, 0.098), (-0.170, 0.968, 0.128), (-0.218, 0.924, 0.204), (-0.214, 0.846, 0.230)),
    (180, (-0.160, 0.952, 0.0), (-0.212, 0.972, 0.0), (-0.296, 0.912, 0.0), (-0.268, 0.796, 0.0)),
]


def hood_at(turn):
    a = np.degrees(np.abs(np.asarray(turn, float)))
    at = np.array([h[0] for h in HOOD], float)
    rows = [PchipInterpolator(at, np.array([h[k] for h in HOOD], float))(a) for k in (1, 2, 3, 4)]
    for r in rows:
        r[:, 2] *= np.where(np.asarray(turn) < 0, -1, 1)
    return rows


def hood_weights(points):
    return rigid("torso")


def hood(g):
    n = [16, 8, 6][g.lod]
    t = np.arange(n) * 2 * np.pi / n + (np.pi / 6 if g.lod == 2 else 0)
    t = (t + np.pi) % (2 * np.pi) - np.pi
    a, b, c, d = hood_at(t)
    middle = np.column_stack([-0.05 + 0 * t, 0.90 + 0 * t, 0 * t])
    if g.lod:
        rows = [(middle + (a - middle) * 0.45) * [1, 0, 1] + [0, 0.905, 0], b * 0.45 + c * 0.55, trunk_at(t, np.full(n, 0.800), -0.026)]
        neck = [(-0.075, 0.850, 0, 0.084, 0.070), (-0.036, 1.000, 0, 0.076, 0.070)]
        g.grid("neck", tube(neck, 7 - 2 * g.lod), lambda p: [between("torso", "head", step(0.875, 0.965, q[1])) for q in p])
        # The lower edge bends with the few rows of the trunk under it.
        share = [0.0, 0.07, 0.20][g.lod]
        g.grid("hood", rows, lambda p: [between("torso", "hip", share * (q[1] < 0.81)) for q in p], out=np.tile(middle - [0, 0.1, 0], (len(rows), 1)))
        return
    deep = a + (middle - a) * [0.10, 0, 0.10] - [0, 0.050, 0]
    # The roll closes against the hoodie, so nothing shows between them when he bends or lies down.
    under = trunk_at(t, np.clip(d[:, 1] - 0.012, 0.6, 0.90), -0.004)
    half = b * 0.42 + c * 0.58 + [0, 0.014, 0]
    core = (b + d) / 2 * 0.7 + a * 0.3
    core = core - [0, 0.03, 0]
    fold = 0.005 * np.sin(np.degrees(t) / 17)[:, None] * [0, 1, 0]
    rows = [deep, a, b, half + fold, c, (c + d) / 2 + (c - middle) * [0.05, 0, 0.05], d, under]
    g.grid("hood", rows, rigid("torso"), out=np.tile(core, (len(rows), 1)))
    neck = [(-0.075, 0.840, 0, 0.084, 0.070), (-0.058, 0.925, 0, 0.076, 0.065), (-0.036, 1.010, 0, 0.076, 0.070)]
    g.grid("neck", tube(neck, 7), lambda p: [between("torso", "head", step(0.875, 0.965, q[1])) for q in p])


def tails(g):
    """What hangs out below the hoodie: the pale shirt's edge and a long torn flap on his right hip."""
    if g.lod:
        return
    a = np.radians(np.array([8, 30, 52, 74, 94, 114, 134]))
    long = np.array([0.026, 0.050, 0.062, 0.118, 0.232, 0.120, 0.040])
    # Torn into strips.
    fine = np.linspace(a[0], a[-1], 17) + 0.03 * np.sin(np.arange(17) * 2.3)
    long = PchipInterpolator(a, long)(fine) * (1 + np.array([0, -0.14, 0.05, -0.10, 0.06, -0.16, 0.02, -0.07, 0.07, -0.15, 0.03, -0.20, 0.06, -0.08, 0.09, -0.16, 0]))
    flap(g, fine, long)
    # It ends at the side: behind, it would cut through the seat of the trousers.
    a = np.radians(np.array([-12, -40, -64, -84, -100, -116, -132]))
    long = np.array([0.018, 0.030, 0.046, 0.072, 0.086, 0.050, 0.020])
    flap(g, a, long)


def flap(g, a, long):
    rows = []
    for k in (0.0, 0.5, 1.0):
        y = 0.505 - long * k
        ragged = 0.024 * np.sin(np.arange(len(a)) * 2.6) * k * (len(a) < 8)
        p = trunk_at(a, np.full(len(a), 0.505), -0.026 + 0.034 * k + (0.186 * k - 0.080 * k * k) * step(0.05, 0.12, long))
        # Limp cloth waves.
        wave = 0.011 * np.sin(np.arange(len(a)) * 1.7 + 0.6) * k
        p += np.column_stack([np.cos(a), 0 * a, np.sin(a)]) * wave[:, None]
        p[:, 1] = y + ragged
        rows.append(p)
    rows = np.array(rows)
    back = rows[[2, 0]] - np.column_stack([np.cos(a), 0 * a, np.sin(a)]) * 0.006
    sheet = np.concatenate([rows, back])
    core = np.tile(rows[1] - np.column_stack([np.cos(a), 0 * a, np.sin(a)]) * 0.003, (5, 1))
    u, v = np.meshgrid(np.linspace(0, 1, len(a)), [0, 0.5, 1, 1, 0])
    follow = lambda points: [between("hip", "leg" + ("R" if p[2] > 0 else "L"), 0.95 * step(0.505, 0.42, p[1]) * step(0.05, 0.14, abs(p[2]))) for p in points]
    g.grid("tail", sheet, follow, closed=False, out=core, local=np.column_stack([u.ravel(), v.ravel()]))


def raw(g, middle, facing, radius, weights, rise=0.22, n=None):
    """A torn end inside the cloth or skin around it. It shows once what hangs beyond it is folded away."""
    n = n or [8, 3, 3][g.lod]
    d = np.asarray(facing, float) / np.linalg.norm(facing)
    u = np.cross(d, [0.31, 0.2, 0.93])
    u /= np.linalg.norm(u)
    v = np.cross(d, u)
    a = np.arange(n) * 2 * np.pi / n
    k = radius * (1 + 0.08 * np.sin(a * 3))
    ring = np.asarray(middle, float) + (np.cos(a) * k)[:, None] * u + (np.sin(a) * k)[:, None] * v
    if g.lod:
        g.add("raw", ring, [(0, i, i + 1) for i in range(1, n - 1)], weights, np.column_stack([np.full(n, 0.5), a]), out=np.asarray(middle, float) - d * 0.1)
        return
    points = np.vstack([ring, [np.asarray(middle, float) + d * radius * rise]])
    g.add("raw", points, [(i, (i + 1) % n, n) for i in range(n)], weights, np.vstack([np.column_stack([np.ones(n), a]), [[0, 0]]]), out=np.asarray(middle, float) - d * 0.1)


SEAT = [(0.512, 0.168, 0.140, -0.142), (0.458, 0.150, 0.122, -0.130), (0.424, 0.112, 0.088, -0.100), (0.402, 0.056, 0.044, -0.056)]


def seat(g):
    """The trousers' closed bottom: it stays with the hips and fills in between spread thighs."""
    n = [12, 4, 4][g.lod]
    t = np.arange(n) * 2 * np.pi / n
    rows = [np.column_stack([(f + b) / 2 + np.cos(t) * (f - b) / 2, np.full(n, y), np.sin(t) * w]) for y, w, f, b in (SEAT, [(0.565, *SEAT[0][1:]), SEAT[2]], [(0.565, *SEAT[0][1:])])[g.lod]]
    if g.lod == 2:
        g.add("seat", np.vstack([rows[0], [[-0.01, 0.40, 0]]]), [(i, (i + 1) % n, n) for i in range(n)], rigid("hip"), out=[0, 0.52, 0])
    else:
        g.grid("seat", rows, rigid("hip"), caps=(False, True), out=[0, 0.52, 0])
    if g.lod < 2:
        raw(g, (-0.056, 0.912 - 0.030 * (g.lod > 0), 0), (0.1, 1, 0), [0.058, 0.070, 0.070][g.lod], rigid("torso"), n=[8, 4, 3][g.lod])



# ---------------------------------------------------------------- limbs
def side_of(side):
    return "R" if side > 0 else "L"


# Centre line from the shoulder to the wrist: share of the way, radius. Two fat rolls and a cuff.
SLEEVE = [(-0.06, 0.058), (0.08, 0.099), (0.28, 0.099), (0.46, 0.085), (0.53, 0.094), (0.63, 0.100), (0.725, 0.085), (0.79, 0.096), (0.88, 0.102), (0.97, 0.081), (1.05, 0.062), (1.01, 0.042)]
ARM_LINE = {1: [(-0.070, 0.856, 0.190), (0.004, 0.808, 0.233), (0.071, 0.740, 0.294)], -1: [(-0.060, 0.852, -0.186), (0.008, 0.798, -0.230), (0.062, 0.734, -0.290)]}
HANDS = {
    1: {
        "palm": [(0.048, 0.757, 0.286, 0.040), (0.074, 0.729, 0.318, 0.038), (0.088, 0.712, 0.350, 0.041), (0.090, 0.692, 0.380, 0.041), (0.088, 0.670, 0.396, 0.034)],
        "thumb": [(0.080, 0.722, 0.352, 0.026), (0.112, 0.712, 0.342, 0.023), (0.138, 0.701, 0.314, 0.020), (0.149, 0.687, 0.292, 0.021), (0.161, 0.678, 0.279, 0.012)],
        "index": [(0.100, 0.704, 0.380, 0.021), (0.143, 0.695, 0.383, 0.0195), (0.175, 0.673, 0.368, 0.0190), (0.184, 0.652, 0.343, 0.0185), (0.187, 0.635, 0.321, 0.012)],
        "middle": [(0.092, 0.686, 0.400, 0.021), (0.136, 0.669, 0.407, 0.0195), (0.163, 0.640, 0.390, 0.0190), (0.173, 0.623, 0.354, 0.0180), (0.176, 0.609, 0.324, 0.012)],
        "ring": [(0.078, 0.670, 0.408, 0.020), (0.110, 0.641, 0.412, 0.0185), (0.127, 0.611, 0.390, 0.0175), (0.137, 0.595, 0.358, 0.0165), (0.150, 0.588, 0.334, 0.011)],
        "little": [(0.062, 0.660, 0.410, 0.018), (0.075, 0.629, 0.415, 0.017), (0.082, 0.603, 0.398, 0.016), (0.092, 0.589, 0.374, 0.015), (0.100, 0.582, 0.354, 0.010)],
    },
    -1: {
        "palm": [(0.052, 0.744, -0.276, 0.040), (0.064, 0.726, -0.316, 0.038), (0.090, 0.713, -0.346, 0.040), (0.112, 0.700, -0.370, 0.040), (0.118, 0.682, -0.386, 0.033)],
        "thumb": [(0.090, 0.727, -0.342, 0.025), (0.106, 0.719, -0.320, 0.023), (0.116, 0.699, -0.299, 0.021), (0.115, 0.682, -0.295, 0.020), (0.107, 0.670, -0.300, 0.012)],
        "index": [(0.116, 0.720, -0.378, 0.020), (0.143, 0.710, -0.390, 0.0195), (0.157, 0.688, -0.370, 0.0185), (0.154, 0.673, -0.345, 0.0180), (0.153, 0.662, -0.328, 0.012)],
        "middle": [(0.120, 0.703, -0.388, 0.021), (0.146, 0.683, -0.402, 0.0195), (0.151, 0.657, -0.373, 0.0190), (0.149, 0.641, -0.338, 0.0180), (0.143, 0.632, -0.317, 0.012)],
        "ring": [(0.118, 0.688, -0.394, 0.020), (0.126, 0.662, -0.410, 0.0185), (0.122, 0.637, -0.388, 0.0175), (0.120, 0.616, -0.345, 0.0165), (0.116, 0.608, -0.323, 0.011)],
        "little": [(0.110, 0.676, -0.392, 0.018), (0.106, 0.642, -0.402, 0.017), (0.096, 0.622, -0.390, 0.016), (0.089, 0.608, -0.360, 0.015), (0.086, 0.604, -0.340, 0.010)],
    },
}


def carried(points, weights, side):
    """From the arm's place in the picture back to rest."""
    arm = POSE["arm" + side_of(side)]
    out = []
    for p, w in zip(np.asarray(points, float), weights):
        m = sum(k * POSE[n] for n, k in w)
        out.append((np.linalg.inv(m) @ (arm @ np.r_[p, 1]))[:3])
    return np.array(out)


def arm(g, side):
    k = side_of(side)
    n = [10, 5, 4][g.lod]
    line = np.array(ARM_LINE[side])
    along = lambda t: PchipInterpolator([0, 0.5, 1], line, axis=0, extrapolate=True)(t)
    rows = SLEEVE if g.lod == 0 else [SLEEVE[i] for i in ((1, 2, 5, 9) if g.lod == 1 else (1, 8))]
    path = [(*along(t), r, r * 1.02) for t, r in rows]
    if g.lod == 0:
        path[0] = (-0.072, 0.822, 0.150 * side, *path[0][3:])
    else:
        # The open end lies well inside the trunk, or it gapes from behind.
        path[0] = (-0.065, 0.815, 0.115 * side, 0.070, 0.070) if g.lod == 1 else (-0.060, 0.800, 0.125 * side, 0.066, 0.066)
    rings = tube(path, n, start=0.0, up=(0.5, 0.86, 0))
    if g.lod == 0:
        # Cloth hangs: rolls sag below and wander round the arm.
        a = np.arange(n) * 2 * np.pi / n
        axis = (line[2] - line[0]) / np.linalg.norm(line[2] - line[0])
        for i in range(2, len(rings) - 3):
            rings[i] += axis * (0.009 * np.sin(a * 2 + i * 0.7) + 0.005 * np.sin(a * 3 + i))[:, None]
            rings[i][:, 1] -= 0.010 * np.clip(-np.cos(a), 0, 1)

    def hold(points):
        # The first ring stays sewn to the trunk, so a raised arm stretches the cloth instead of opening it.
        share = [[0.0, 0.42, 0.88], [0.0, 0.5], [0.0]][g.lod]
        return [between("torso", "arm" + k, (share + [1.0] * 20)[i // n]) for i in range(len(points))]

    g.grid("sleeve", rings, hold, caps=(False, g.lod > 0), out=None if g.lod == 0 else np.repeat([p[:3] for p in path], n, 0))
    if g.lod == 0:
        raw(g, (-0.048, 0.822, 0.222 * side), (0.25, -0.30, side), 0.070, rigid("torso"), 0.24, 12)
    hand(g, side)


def hand(g, side):
    k = side_of(side)
    H = HANDS[side]
    # The forearm joint of this rig sits in the palm: it carries the whole hand, so a cut takes all of it.
    grasp = lambda share: [w for w in (("foreArm" + k, 1 - share[1]), ("hand" + k, share[1])) if w[1] > 1e-3]
    a, b = (np.array(H["palm"][i][:3]) for i in (0, 1))
    raw(g, a + (b - a) * (0.54 if g.lod else 0.95), b - a, 0.032 if g.lod else 0.044, rigid("arm" + k))
    FINGER = [(0.15, 0.0), (0.45, 0.15), (0.30, 0.60), (0.10, 0.90), (0.0, 1.0)]
    if g.lod:
        palm, mid = H["palm"], np.array(H["middle"]) * 0.5 + np.array(H["ring"]) * 0.5
        rows = [(*palm[0][:3], 0.036, 0.036), (*palm[3][:3], 0.056, 0.034), (*mid[2][:3], 0.052, 0.022), (*mid[4][:3], 0.040, 0.012)]
        share = [(0, 0), (0, 0), FINGER[2], FINGER[4]]
        if g.lod == 2:
            rows, share = [rows[0], (*rows[1][:3], 0.060, 0.040), rows[3]], [share[0], share[1], share[3]]
        n = [4, 3][g.lod - 1]
        rings = tube(rows, n, up=(0.75, 0.5, 0.35 * side))
        w = [rigid("arm" + k) if i == 0 else grasp(s) for i, s in enumerate(share) for _ in range(n)]
        rest = carried(rings.reshape(-1, 3), w, side).reshape(rings.shape)
        tip = rest[-1].mean(0)
        g.grid("hand", rest, lambda p, w=w: w + [w[-1]] * (len(p) - len(w)), caps=(False, True))
        if g.lod == 1:
            t = H["thumb"]
            w = rigid("foreArm" + k)
            rest = carried(tube([(*t[0][:3], 0.024, 0.024), (*t[4][:3], 0.014, 0.014)], 3).reshape(-1, 3), [w] * 6, side)
            g.grid("hand", rest.reshape(2, 3, 3), w)
        return
    # Flat palm, wide across the knuckles.
    p = np.array(H["palm"])
    across = np.array(H["index"][0][:3]) - np.array(H["little"][0][:3])
    wide, thick = [0.039, 0.039, 0.047, 0.052, 0.044], [0.039, 0.036, 0.033, 0.030, 0.022]
    share = [(0, 0), (0, 0), (0, 0), (0.04, 0), (0.15, 0)]
    rings = tube(np.column_stack([p[:, :3], thick, wide]), 10, up=across)
    w = [rigid("arm" + k) if i == 0 else grasp(s) for i, s in enumerate(share) for _ in range(10)]
    rest = carried(rings.reshape(-1, 3), w, side).reshape(rings.shape)
    g.grid("hand", rest, lambda q, w=w: w + [w[0], w[-1]], caps=(True, True))
    # The palm's upper end looks back up the sleeve.
    g.unseen += range(len(g.f) - 20, len(g.f) - 10)
    # Cloth of the cuff hides the first ring; it stays with the sleeve.
    for i, name in enumerate(("index", "middle", "ring", "little", "thumb")):
        q = np.array(H[name])
        # Knuckles swell, the last joint rounds off.
        fine = PchipInterpolator(np.arange(5), q, axis=0)([0, 1.0, 2.0, 3.1, 4.0])
        fine[:, 3] *= [1, 1.06, 1.05, 1.02, 0.78]
        s = [(0.0, 0.0)] * 5 if name == "thumb" else PchipInterpolator(np.arange(5), np.array(FINGER), axis=0)([0, 1.0, 2.0, 3.1, 4.0]).tolist()
        n = 5
        rings = tube(np.column_stack([fine[:, :3], fine[:, 3], fine[:, 3]]), n, up=across)
        w = [grasp(x) for x in s for _ in range(n)]
        rest = carried(rings.reshape(-1, 3), w, side).reshape(rings.shape)
        # The nail sits outside the curl.
        tip = q[4, :3] - q[3, :3]
        tip /= np.linalg.norm(tip)
        away = q[2, :3] - (q[0, :3] + q[4, :3]) / 2
        away -= tip * (away @ tip)
        away /= np.linalg.norm(away)
        c = q[3, :3] * 0.30 + q[4, :3] * 0.70
        g.nails.append((carried([c + away * q[3, 3] * 0.8, c + away * q[3, 3] * 0.8 + tip * 0.01], [grasp(s[-1])] * 2, side)))
        g.grid("finger", rest, lambda q, w=w: w + [w[-1]] * (len(q) - len(w)), caps=(False, True), local=np.column_stack([np.repeat(np.linspace(0, 1, 5), n), np.full(5 * n, i / 4)]))


LEG = [
    # y, centre z, half width, front, back for his right; the left leg stands further back
    (0.500, 0.080, 0.083, 0.142, -0.142), (0.455, 0.092, 0.091, 0.146, -0.142), (0.410, 0.116, 0.099, 0.146, -0.126), (0.360, 0.144, 0.110, 0.150, -0.118), (0.310, 0.172, 0.119, 0.152, -0.122),
    (0.270, 0.194, 0.136, 0.156, -0.144), (0.236, 0.206, 0.150, 0.166, -0.148), (0.208, 0.214, 0.122, 0.150, -0.126), (0.180, 0.224, 0.139, 0.168, -0.134), (0.146, 0.232, 0.112, 0.150, -0.106), (0.160, 0.240, 0.080, 0.104, -0.088),
]


def leg_shift(y, side):
    """How far this leg stands off the right one's drawing."""
    if side > 0:
        return 0.0, 0.0
    at = [0.10, 0.30, 0.51]
    dx = np.interp(y, at, [J["footL"][0] - J["footR"][0], J["shinL"][0] - J["shinR"][0], -0.012])
    dz = np.interp(y, at, [-J["footL"][2] - J["footR"][2], -J["shinL"][2] - J["shinR"][2], 0.0])
    return dx, dz


def leg(g, side):
    k = side_of(side)
    rows = LEG[:2] + LEG[3:] if g.lod == 0 else [LEG[i] for i in ((0, 3, 6, 9) if g.lod == 1 else (0, 6, 9))]
    if g.lod:
        # Up inside the hoodie, or a stretched body shows daylight at the waist.
        rows[0] = (0.590, 0.080, 0.078, 0.110, -0.125)
        # The hem sits low round the shoe, moves with it and is closed: no daylight between them.
        rows[-1] = (0.126, 0.232, 0.108, 0.168, -0.112)
    n = [14, 6, 4][g.lod]
    t = np.arange(n) * 2 * np.pi / n + (np.pi / 4 if g.lod == 2 else 0)
    rings, core = [], []
    for i, (y, z, w, f, r) in enumerate(rows):
        dx, dz = leg_shift(y, side)
        s, co = spow(np.sin(t), 0.88), spow(np.cos(t), 0.88)
        ring = np.column_stack([dx + (f + r) / 2 + co * (f - r) / 2, np.full(n, y), z + dz + s * w])
        if y > 0.40:
            ring[:, 2] = np.maximum(ring[:, 2], -0.003)
        elif y > 0.33:
            ring[:, 2] = np.maximum(ring[:, 2], 0.012)
        if g.lod == 0 and i > 2:
            ring[:, 1] += 0.008 * np.sin(t * 2 + i * 0.9 + side) + 0.003 * np.sin(t * 5 + i)
        ring[:, 1] += 0.012 * np.clip(-np.sin(t), 0, 1) ** 1.2 * step(0.29, 0.16, y)
        if g.lod == 0:
            # The lowest roll sags over the heel and the outer side.
            ring[:, 1] -= 0.013 * np.clip(0.6 * np.sin(t) - 0.8 * np.cos(t), 0, 1) * step(0.21, 0.17, y)
        # Bunched up in front, where it rides on the shoe.
        ring[:, 1] += 0.010 * np.clip(np.cos(t), 0, 1) ** 1.3 * step(0.27, 0.16, y)
        if g.lod and y < 0.2:
            ring[:, 1] = y
        rings.append(ring * [1, 1, side])
        core += [[dx + (f + r) / 2, y, (z + dz) * side]] * n

    foot, shin, thigh = "foot" + k, "shin" + k, "leg" + k
    ahead = np.concatenate([np.clip(np.cos(t), 0, 1)] * len(rows) + [np.zeros(1)])

    def weights(points):
        out = []
        for i, p in enumerate(points):
            # By the ring, not the height, so a fold bends as one. Knee and ankle are the drawn ones (motion/legSockets.ts).
            y = rows[i // n][0] if i < n * len(rows) else rows[0][0]
            if y > 0.355:
                inner = float(step(-0.01, 0.10, p[2] * side))
                if g.lod == 0 and y < 0.40:
                    # Down here the inside goes with the thigh, or it hangs back as a point under a raised knee.
                    inner = 0.75 + 0.25 * inner
                out.append(between("hip", thigh, step(0.52, 0.375, p[1]) * inner))
            else:
                # The bunched front rides on the shoe: on a leaning shin alone it would dip past the toe.
                low = float(step(0.280 + 0.110 * ahead[i], 0.145, y)) if g.lod == 0 else 1.0 if y < 0.2 else 0.4 * (y < 0.25)
                up = (1 - float(step(0.385, 0.220, y))) * (1 - low)
                if g.lod == 0:
                    # The front hangs from knee to instep: turning with the shin it would fold under, into a pointed flap.
                    loose, high = 0.8 * ahead[i] * (1 - up - low), float(step(0.24, 0.38, y))
                    up, low = up + loose * high, low + loose * (1 - high)
                out.append([(q, round(w, 4)) for q, w in ((thigh, up), (shin, 1 - up - low), (foot, low)) if w > 1e-3])
        return out

    def drawn(i, p):
        y = rows[i // n][0] if i < n * len(rows) else rows[0][0]
        if y > 0.355:
            return between("hip", thigh, step(0.52, 0.375, p[1]) * step(-0.01, 0.10, p[2] * side))
        low, up = float(step(0.295, 0.160, y)), 1 - float(step(0.355, 0.180, y))
        up = min(up, 1 - low)
        return [(q, w) for q, w in ((thigh, up), (shin, 1 - up - low), (foot, low)) if w > 1e-3]

    first = len(g.v)
    g.grid("leg", rings, weights, caps=(g.lod == 0, g.lod > 0), out=np.array(core))
    g.drawn.update({first + i: drawn(i, p) for i, p in enumerate(g.v[first:])})
    shoe(g, side)
    dx, dz = leg_shift(0.335, side)
    if g.lod == 0:
        # In the mouth of what a lost shin leaves of the trouser leg.
        raw(g, (0.0 if side > 0 else -0.086, 0.312, 0.158 * side), (-0.30, -1, 0.35 * side), 0.080, rigid(thigh), 0.45, 12)
        raw(g, (-0.012 + dx * 0.3, 0.416, 0.094 * side), (0, -0.85, 0.5 * side), 0.084, rigid("hip"), 0.30, 12)
    if g.lod == 0 and side > 0:
        # Waist cord of the trousers, knotted off centre.
        for path in ([(0.170, 0.500, -0.004), (0.166, 0.462, -0.004), (0.166, 0.428, 0.000)], [(0.170, 0.498, 0.012), (0.170, 0.456, 0.012), (0.172, 0.408, 0.010)]):
            p = np.array(path)
            g.grid("string", tube(np.column_stack([p, [0.007, 0.0065, 0.009], [0.007, 0.0065, 0.009]]), 3), rigid("hip"), caps=(False, True))


def shoe(g, side):
    """A fat skate shoe: footprint rows from the sole to the ankle, the toe a little out."""
    k = side_of(side)
    c = J["foot" + k]
    yaw = 0.20
    x0, z0 = c[0] + (0.0 if side > 0 else 0.006), abs(c[2]) + 0.002
    n = [14, 6, 4][g.lod]
    t = np.arange(n) * 2 * np.pi / n + (np.pi / n if g.lod else 0)

    def place(x, h, z):
        return np.column_stack([x0 + x * np.cos(yaw) - z * np.sin(yaw), h, z0 + x * np.sin(yaw) + z * np.cos(yaw)]) * [1, 1, side]

    def ring(y, heel, toe, half, slope=0.0):
        s, co = spow(np.sin(t), 0.78), spow(np.cos(t), 0.78)
        x = (toe + heel) / 2 + co * (toe - heel) / 2
        along = np.clip((x - heel) / (toe - heel), 0, 1)
        w = half * (0.86 + 0.20 * np.sin(np.pi * np.clip(along * 1.02 - 0.05, 0, 1)) ** 0.8)
        # Rockered toe.
        return place(x, np.full(n, float(y)) + slope * step(0.62, 1.0, along), s * w)

    mid = np.array([x0 + 0.08 * np.cos(yaw), 0.05, (z0 + 0.08 * np.sin(yaw)) * side])
    ankle = lambda p: [between("foot" + k, "shin" + k, 0.12 * step(0.17, 0.225, q[1])) for q in p]
    if g.lod:
        rows = [(0.0, -0.108, 0.280, 0.098), (0.095, -0.102, 0.285, 0.096), (0.150, -0.030, 0.160, 0.050)]
        g.grid("shoe", [ring(*r) for r in rows], ankle, out=np.tile(mid, (n * 3, 1)))
        return
    sole = [(0.0, -0.096, 0.270, 0.084, 0.022), (0.010, -0.110, 0.298, 0.099, 0.020), (0.046, -0.113, 0.308, 0.102, 0.010), (0.055, -0.098, 0.290, 0.090, 0.008)]
    g.grid("sole", [ring(*r) for r in sole], rigid("foot" + k), caps=(True, False), out=np.tile(mid - [0, 0.02, 0], (n * 4, 1)))
    upper = [(0.048, -0.098, 0.292, 0.091), (0.090, -0.098, 0.294, 0.094), (0.124, -0.095, 0.274, 0.088), (0.146, -0.091, 0.236, 0.078), (0.166, -0.084, 0.182, 0.069), (0.194, -0.064, 0.108, 0.050)]
    g.grid("shoe", [ring(*r) for r in upper], ankle, out=np.tile(mid, (n * 6, 1)))
    # Straps over the instep.
    for x, half, top, lean in ((0.206, 0.086, 0.166, 0.012), (0.166, 0.082, 0.184, 0.006), (0.122, 0.064, 0.174, 0.0)):
        a = np.linspace(-1, 1, 6)
        z = np.sin(a * np.pi / 2) * half
        h = 0.070 + (top - 0.070) * np.clip(1 - np.abs(a) ** 2.6, 0, 1) ** 0.8
        rows = []
        for dx, up in ((-0.021, -0.012), (-0.002, 0.010), (0.019, -0.012)):
            drop = -0.40 * dx * np.clip(1 - np.abs(a), 0, 1)
            rows.append(place(x + dx - 0.030 * np.abs(a) ** 2 + lean * a, h + up + drop, z * (1 + up * 1.5)))
        g.grid("strap", rows, rigid("foot" + k), closed=False, out=np.tile(mid, (18, 1)), local=np.column_stack([np.tile(a, 3), np.repeat([0, 0.5, 1], 6)]))


def sculpt(lod):
    g = Body(lod)
    head(g)
    hat(g)
    hair(g)
    hoodie(g)
    hood(g)
    tails(g)
    seat(g)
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
