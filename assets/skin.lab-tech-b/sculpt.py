"""Lab technician B, authored from nothing on the rest joints of her rig: dark curls round a bun in a hair net,
an open lab coat over a plum scrub suit, a surgical mask pulled under the chin, a photo badge, blue gloves, white clogs.

The head is drawn in its own frame (forward, up, side from the neck joint) and tipped up by TILT, as the
rig carries it. Limbs and shoes are built for the right side and repeated on the left, which shares their
paint. `sculpt(lod)` returns the Body.
"""

import json
from pathlib import Path
import sys

import numpy as np
from scipy.spatial import Delaunay, cKDTree

ROOT = Path(__file__).resolve().parents[2]
sys.path.insert(0, str(ROOT / "tools/blender/figures"))
from authored import Body, between, curve, rigid, side_of, spline, spow, step, tube, unit  # noqa: E402

RIG = json.loads((ROOT / ".cache/assets/figures/lab-tech-b.lod0.json").read_text())["bones"]
NAMES = [b["name"] for b in RIG]
# Her rig is the shared one drawn this much larger; everything below is measured before that and grows in paint.py.
SCALE = 1.04214
J = {b["name"]: np.array(b["point"], float) / SCALE for b in RIG}
TILT = 0.45
# faceBands.json and infectedLandmarks.json carry the same places.
HEAD = 0.94
NECK = J["head"]
C, S = np.cos(TILT), np.sin(TILT)
# Eyes, nose and mouth in the head frame: height, half spacing, half sizes. The living-face shader draws its lids here.
EYE_V, EYE_W, EYE_RW, EYE_RV = 0.098, 0.0525, 0.0325, 0.0275
NOSE_V = 0.052
MOUTH_V, MOUTH_W = 0.012, 0.034


def from_head(q):
    q = np.asarray(q, float) * HEAD
    return np.stack([NECK[0] + q[..., 0] * C - q[..., 1] * S, NECK[1] + q[..., 0] * S + q[..., 1] * C, q[..., 2]], -1)


def to_head(p):
    x, y = p[..., 0] - NECK[0], p[..., 1] - NECK[1]
    return np.stack([x * C + y * S, -x * S + y * C, p[..., 2]], -1) / HEAD


# ---------------------------------------------------------------- head
FACE = [
    # height, half width, front, back
    (-0.066, 0.024, 0.104, -0.040), (-0.058, 0.044, 0.130, -0.070), (-0.045, 0.063, 0.145, -0.090), (-0.022, 0.087, 0.154, -0.105), (0.006, 0.106, 0.158, -0.115),
    (0.040, 0.118, 0.159, -0.125), (0.080, 0.122, 0.157, -0.130), (0.125, 0.122, 0.157, -0.135), (0.165, 0.118, 0.154, -0.130), (0.210, 0.106, 0.142, -0.115),
]


def eye_r(w, v):
    return np.hypot((np.abs(w) - EYE_W) / EYE_RW, (v - EYE_V) / EYE_RV)


def smile(w):
    """Height of the closed lips; a small smile, up a little more on her right."""
    q = np.asarray(w) / MOUTH_W
    return MOUTH_V - 0.004 + 0.0065 * q**2 + 0.0014 * q


def face_at(turn, v):
    """turn 0 is straight ahead, positive to her right."""
    w0, f, b = curve(FACE, v)
    s, c = np.sin(turn), np.cos(turn)
    w = spow(s, 0.90) * w0
    u = np.where(c > 0, spow(c, 0.80) * f, spow(c, 0.9) * -b)
    a = np.abs(w)
    ahead = step(0.0, 0.45, c)
    bump = lambda cw, cv, rw, rv: np.exp(-(((a - cw) / rw) ** 2) - ((v - cv) / rv) ** 2)
    e = eye_r(w, v)
    # A short nose with a round ball at its end.
    lift = 0.0325 * np.exp(-((a / 0.0225) ** 3.0) - (np.abs(v - NOSE_V - 0.002) / 0.0205) ** 4.4) + 0.006 * bump(0, NOSE_V + 0.032, 0.012, 0.020) + 0.007 * bump(0.0205, NOSE_V - 0.004, 0.0085, 0.009)
    lift -= 0.008 * np.exp(-((e / 1.25) ** 4))
    lift += 0.009 * np.sqrt(np.clip(1 - (e / 1.0) ** 2, 0, 1))
    lift += 0.004 * bump(0.046, EYE_V + 0.046, 0.034, 0.014)
    lift += 0.009 * bump(0.072, NOSE_V - 0.010, 0.030, 0.026)
    line = v - smile(w)
    lips = np.exp(-((a / (MOUTH_W * 0.72)) ** 4))
    lift += 0.0036 * lips * (np.exp(-(((line - 0.006) / 0.005) ** 2)) + 1.3 * np.exp(-(((line + 0.007) / 0.006) ** 2)))
    lift -= 0.005 * bump(MOUTH_W, MOUTH_V + 0.004, 0.007, 0.008)
    lift += 0.007 * bump(0, -0.042, 0.028, 0.015)
    # The jaw climbs from the chin to the ear.
    jaw = 0.040 * step(0.62, -0.25, c) * step(0.04, -0.064, v)
    return np.stack([u + lift * ahead, v + jaw, w], -1)


def turn_of(w, v):
    w0 = curve(FACE, v)[0]
    return np.arcsin(np.clip(spow(np.clip(w / w0, -1, 1), 1 / 0.90), -1, 1))


def throat(points):
    """The neck stands in the collar: its foot belongs to the chest."""
    return [between("torso", "head", step(1.000, 1.070, p[1])) for p in points]


def head(g):
    inside = from_head([0.02, 0.03, 0])
    neck = [(0.004, 0.925, 0, 0.074, 0.072), (0.008, 0.965, 0, 0.062, 0.062), (0.014, 1.010, 0, 0.060, 0.060), (0.020, 1.050, 0, 0.060, 0.060), (0.016, 1.120, 0, 0.062, 0.056)]
    if g.lod:
        turns = np.radians([-112, -66, -26, 0, 26, 66, 112] if g.lod == 1 else [-100, -45, 45, 100])
        vs = [-0.066, -0.036, NOSE_V, 0.200] if g.lod == 1 else [-0.064, -0.010, 0.200]
        g.grid("face", from_head([face_at(turns, np.full(len(turns), v)) for v in vs]), rigid("head"), closed=False, out=inside, role=-1)
        g.grid("neck", tube([neck[1], neck[4]], 5 if g.lod == 1 else 3), throat, role=-1)
        g.both(lambda side: ear(g, side))
        return
    pts = []
    ring = lambda n: np.linspace(0, 2 * np.pi, n, endpoint=False)
    for side in (-1, 1):
        for n, k in ((1, 0.0), (6, 0.6), (12, 1.02), (10, 1.34)):
            pts += [(turn_of(side * (EYE_W + np.cos(a) * EYE_RW * k), EYE_V + np.sin(a) * EYE_RV * k), EYE_V + np.sin(a) * EYE_RV * k) for a in ring(n)]
    for d, ws in ((0.042, (0, 0.011)), (0.028, (0, 0.014)), (0.016, (0, 0.013, 0.025)), (0.003, (0, 0.014, 0.027, 0.036)), (-0.010, (0, 0.013, 0.026)), (-0.021, (0, 0.014))):
        pts += [(turn_of(s * w, NOSE_V + d), NOSE_V + d) for w in ws for s in ((1,) if w == 0 else (-1, 1))]
    for w in (0, 0.012, 0.024, 0.034):
        for d in (0.012, 0.005, 0.0, -0.007, -0.015) if w < 0.03 else (0.0,):
            pts += [(turn_of(s * w, smile(s * w) + d), float(smile(s * w) + d)) for s in ((1,) if w == 0 else (-1, 1))]
    fixed = np.array(pts, float)
    for v in (-0.066, -0.059, -0.050, -0.036, -0.016, 0.010, 0.040, 0.072, 0.106, 0.142, 0.176, 0.204):
        for t in np.radians([-118, -96, -80, -66, -53, -41, -28, -14, 0, 14, 28, 41, 53, 66, 80, 96, 118]):
            if abs(t) > 1.8 and v not in (-0.066, -0.016, 0.072, 0.180):
                continue
            if np.min(np.hypot((fixed[:, 0] - t) * 0.14, fixed[:, 1] - v)) > 0.0175:
                pts.append((t, v))
    pts = np.array(pts, float)
    tri = Delaunay(pts * [0.14, 1]).simplices
    flat = lambda m: (m[:, 1, 0] - m[:, 0, 0]) * (m[:, 2, 1] - m[:, 0, 1]) - (m[:, 1, 1] - m[:, 0, 1]) * (m[:, 2, 0] - m[:, 0, 0])
    tri = tri[np.abs(flat(pts[tri] * [0.14, 1])) > 1e-6]
    turn = flat(pts[tri]) < 0
    tri[turn] = tri[turn][:, ::-1]
    n = len(pts)
    points = np.vstack([face_at(pts[:, 0], pts[:, 1]), [[0.02, -0.070, 0]]])
    low = np.flatnonzero(pts[:, 1] < -0.065)
    low = low[np.argsort(pts[low, 0])]
    under = [(n, low[i + 1], low[i]) for i in range(len(low) - 1)]
    g.add("face", from_head(points), np.vstack([tri, under]), rigid("head"), np.vstack([pts, [[0, -0.1]]]), out=inside, role=-1)
    g.grid("neck", tube(neck, 9), throat, role=-1)
    g.both(lambda side: ear(g, side))


EAR = (0.000, 0.047)


def ear(g, side):
    n = [9, 4, 3][g.lod]
    a = np.linspace(0, 2 * np.pi, n, endpoint=False)
    # An egg, wide above, leaning back; the outer rim folds over the cup.
    wide, tall = 0.031 * (1 + 0.20 * np.sin(a)), 0.047
    at = lambda k, z: np.column_stack([EAR[0] + np.cos(a) * wide * k - 0.008 * np.sin(a) * k, EAR[1] + np.sin(a) * tall * k, side * (z + 0.014 * -np.cos(a) * k)])
    if g.lod:
        g.grid("ear", from_head([at(1.0, 0.142)]), rigid("head"), caps=(False, True), out=from_head([EAR[0] + 0.02, EAR[1], side * 0.05]), role=-1)
        return
    g.grid("ear", from_head([at(0.72, 0.104), at(1.02, 0.130), at(0.92, 0.143), at(0.55, 0.129)]), rigid("head"), caps=(False, True), out=from_head([EAR[0], EAR[1], side * 0.10]), role=-1)
    # A small silver star in the lobe.
    c, m = np.array([0.012, 0.004, 0.139 * side]), 4
    q = np.arange(m) * np.pi / 2
    ring = lambda r, z: c + np.column_stack([np.cos(q) * r, np.sin(q) * r, np.full(m, z * side)])
    g.grid("stud", from_head([ring(0.0110, -0.004), ring(0.0085, 0.006)]), rigid("head"), caps=(False, True), out=from_head(c - [0, 0, 0.02 * side]))


# ---------------------------------------------------------------- hair
HAIR_U, HAIR_V = -0.036, 0.150
UP, DOWN = 0.180, 0.290


def rim_v(turn):
    """The hairline: over the brow, down the temple, round the ear and to the nape."""
    a = np.degrees(np.abs((turn + np.pi) % (2 * np.pi) - np.pi))
    return np.interp(a, [0, 34, 46, 54, 62, 76, 90, 100, 115, 150, 180], [0.180, 0.172, 0.150, 0.120, 0.105, 0.108, 0.094, 0.020, -0.030, -0.046, -0.050])


def radius(turn, v):
    """How far the head of hair reaches at a height, by bearing."""
    c = np.cos(turn)
    r = np.sqrt(np.clip(1 - ((v - HAIR_V) / np.where(np.asarray(v) > HAIR_V, UP, DOWN)) ** 2, 0.0, 1))
    return spow(r, 0.90), np.where(c > 0, 0.184, 0.158), 0.166


def on_hair(turn, v, off=0.0):
    """A place over the scalp by bearing (degrees), height and distance."""
    a = np.radians(np.asarray(turn, float))
    v, off = np.broadcast_to(np.asarray(v, float), a.shape), np.broadcast_to(np.asarray(off, float), a.shape)
    r, u, w = radius(a, v)
    c, s = np.cos(a), np.sin(a)
    out = unit(np.stack([c / u * r, (v - HAIR_V) / np.where(v > HAIR_V, UP, 0.6) / UP, s / w * r], -1))
    return np.stack([HAIR_U + spow(c, 0.94) * u * r, v, spow(s, 0.94) * w * r], -1) + out * off[..., None]


def shell(g, n, rows):
    """The dark mass under the curls, from the hairline up to the net."""
    t = np.arange(n) * 2 * np.pi / n
    out = []
    for k in rows:
        low = rim_v(t)
        v = low + (HAIR_V + UP - 0.004 - low) * np.sin(np.clip(k, 0, 1) * np.pi / 2) ** 1.1
        out.append(on_hair(np.degrees(t), v, np.full(n, 0.012 if k > 0 else -0.040)))
    g.grid("hair", from_head(out), rigid("head"), caps=(False, True), out=from_head([HAIR_U, 0.10, 0]), local=np.column_stack([np.tile(t, len(rows)), np.repeat(np.array(rows, float), n)]))


# The bun in its net: middle, radii forward, up and across, and how it leans back.
BUN = np.array([-0.066, 0.236, 0.0])
BUN_R = np.array([0.150, 0.158, 0.148])


def bun(g):
    n = [14, 7, 5][g.lod]
    t = np.arange(n) * 2 * np.pi / n
    rows = np.radians([4, 26, 46, 64, 79] if g.lod == 0 else [10, 36, 64] if g.lod == 1 else [15, 55])
    p = np.array([[BUN[0] + np.cos(t) * np.cos(h) * BUN_R[0], BUN[1] + 0 * t + np.sin(h) * BUN_R[1], np.sin(t) * np.cos(h) * BUN_R[2]] for h in rows]).transpose(0, 2, 1)
    if g.lod == 0:
        # Wound hair presses against the net.
        p[:4] += ((0.0045 * np.sin(t * 5 + rows[:4, None] * 4))[..., None]) * unit(p[:4] - BUN)
    top = BUN + [0, BUN_R[1], 0]
    points = np.vstack([p.reshape(-1, 3), top])
    m = len(rows)
    faces = [q for j in range(m - 1) for i in range(n) for q in ((j * n + i, j * n + (i + 1) % n, (j + 1) * n + (i + 1) % n), (j * n + i, (j + 1) * n + (i + 1) % n, (j + 1) * n + i))]
    faces += [((m - 1) * n + i, (m - 1) * n + (i + 1) % n, m * n) for i in range(n)]
    g.add("net", from_head(points), faces, rigid("head"), np.vstack([np.column_stack([np.tile(t, m), np.repeat(rows, n)]), [[0, np.pi / 2]]]), out=from_head(BUN))


def curl_paths():
    """Every lock as (bearing, height, distance) from root to tip, its half width, and its twist: reach and turns."""
    rng = np.random.default_rng(23)
    out = [
        # From the parting over her left eye the fringe sweeps across to the right temple.
        ([(-25, 0.254, 0.010), (-2, 0.234, 0.030), (20, 0.200, 0.034), (40, 0.166, 0.026), (56, 0.122, 0.018)], 0.027, 0.014, 1.7, 0.0),
        ([(-24, 0.274, 0.006), (6, 0.262, 0.036), (34, 0.226, 0.042), (56, 0.172, 0.034), (66, 0.112, 0.016)], 0.031, 0.016, 1.8, 2.2),
        ([(-22, 0.296, 0.004), (16, 0.288, 0.022), (48, 0.248, 0.034), (72, 0.190, 0.028), (80, 0.120, 0.012)], 0.036, 0.014, 1.8, 4.0),
        ([(8, 0.226, 0.010), (26, 0.200, 0.022), (42, 0.166, 0.020), (47, 0.136, 0.018), (40, 0.128, 0.014)], 0.022, 0.003, 0.8, 0.5),
        ([(58, 0.170, 0.012), (66, 0.128, 0.025), (60, 0.092, 0.024), (68, 0.064, 0.024), (60, 0.048, 0.012)], 0.0190, 0.006, 1.2, 0.0),
        # On her left it falls straight to the side.
        ([(-20, 0.262, 0.006), (-36, 0.242, 0.026), (-52, 0.196, 0.020), (-62, 0.146, 0.012), (-60, 0.098, 0.008)], 0.031, 0.012, 1.7, 2.0),
        ([(-20, 0.290, 0.004), (-46, 0.278, 0.020), (-68, 0.232, 0.020), (-80, 0.172, 0.016), (-82, 0.112, 0.012)], 0.038, 0.014, 1.8, 3.0),
        ([(-60, 0.168, 0.010), (-67, 0.128, 0.020), (-61, 0.092, 0.020), (-69, 0.064, 0.017), (-62, 0.046, 0.010)], 0.0190, 0.006, 1.2, 1.0),
    ]
    # Rows of ringlets hang over each other from under the net down to the nape.
    for first, last, count, top, long, wide, off in ((76, 284, 7, 0.246, 0.140, 0.0440, 0.018), (99, 261, 7, 0.176, 0.128, 0.0400, 0.028), (110, 250, 8, 0.102, 0.126, 0.0355, 0.026), (118, 242, 6, 0.036, 0.092, 0.0240, 0.010)):
        for b in np.linspace(first, last, count):
            b += rng.uniform(-4, 4)
            v, l, w = top + rng.uniform(-0.014, 0.014), long * rng.uniform(0.88, 1.14), wide * rng.uniform(0.86, 1.14)
            bend = rng.uniform(5, 11) * (1 if rng.random() < 0.5 else -1)
            hang = [(b, v, off * 0.35), (b + bend, v - l * 0.24, off * 1.25), (b - bend * 0.5, v - l * 0.55, off * 1.15), (b + bend * 0.5, v - l * 0.84, off * 0.95), (b - bend * 0.7, v - l * 0.98, off * 1.25)]
            out.append((hang, w, 0.0145 * w / 0.034, rng.uniform(1.0, 1.35), rng.uniform(0, 6.28)))
    return out


def curls(g):
    """Soft rolled locks: a round back, a wave along the way, thin at the root and the tip."""
    for i, (path, wide, reach, turns, phase) in enumerate(curl_paths()):
        # The sweep over the brow is seen closest and gets the finest bends.
        steps, cols = (10, 5) if i in (0, 1, 2, 5, 6) else (8, 4) if i < 8 else (7, 4)
        t, s = np.linspace(0, 1, steps), np.linspace(-1, 1, cols)
        q = spline(np.array(path, float), steps)
        c = on_hair(q[:, 0], q[:, 1], q[:, 2])
        o = unit(on_hair(q[:, 0], q[:, 1], q[:, 2] + 0.01) - c)
        along = unit(np.gradient(c, axis=0))
        side = unit(np.cross(along, o))
        # The lock winds like a loose spring.
        way = phase + t * turns * 2 * np.pi
        c = c + side * (np.sin(way) * reach)[:, None] + o * (np.cos(way) * reach * 0.8)[:, None]
        along = unit(np.gradient(c, axis=0))
        side = unit(np.cross(along, o))
        o = np.cross(side, along)
        w = wide * np.interp(t, [0, 0.16, 0.40, 0.72, 0.90, 1], [0.52, 0.88, 1.0, 0.92, 0.74, 0.30])
        rings = c[:, None] + side[:, None] * (s[:, None] * w[:, None, None]) + o[:, None] * ((1 - s**2)[:, None] * 0.62 - 0.40 * np.abs(s[:, None]) ** 3) * w[:, None, None]
        normal = unit(side[:, None] * s[:, None] * 0.75 + o[:, None] * 0.85 + along[:, None] * ((t - 0.4) * 0.4)[:, None, None])
        normal[..., 1] = np.where(normal[..., 1] > 0, normal[..., 1] * 0.70, normal[..., 1])
        local = np.column_stack([np.tile(s, steps) + 10.0 * (i + 1), np.repeat(t, cols)])
        g.grid("lock", from_head(rings), rigid("head"), closed=False, out=from_head((c - o * 0.06).repeat(cols, 0)), local=local, normal=unit(from_head(unit(normal).reshape(-1, 3)) - from_head(np.zeros(3))))


# ---------------------------------------------------------------- mask
def mask(g):
    """The surgical mask, pulled down under the chin, its loops still round the ears."""
    if g.lod:
        return
    m = 9
    turns = np.radians(np.linspace(-74, 74, m))
    k = np.abs(np.linspace(-1, 1, m))
    # It hangs from the loops: high at the corners, low under the mouth.
    rows = []
    for low, high, off in ((-0.026, 0.004, 0.001), (-0.028, 0.002, 0.0085), (-0.040, -0.008, 0.0120), (-0.053, -0.019, 0.0125), (-0.066, -0.030, 0.0080)):
        v = low + (high - low) * k**1.8
        p = face_at(turns, v)
        p = p + unit(p * [1, 0, 1]) * off * (1 + 0.9 * k**3)[:, None]
        rows.append(p)
    under = rows[-1] * [0.72, 1, 0.72] + [0, -0.010, 0]
    rows = np.array([*rows, under])
    core = np.repeat([[0.02, -0.01, 0]], 6 * m, 0)
    core[:m] = 2 * rows[0] - core[:m]
    core[-m:] = [0.02, 0.02, 0]
    g.grid("mask", from_head(rows), rigid("head"), closed=False, out=from_head(core), local=np.column_stack([np.tile(np.linspace(-1, 1, m), 6), np.repeat(np.linspace(0, 1, 6), m)]))

    def loops(side):
        for a, b in (((73, 0.002), (84, 0.074)), ((73, -0.026), (88, 0.010))):
            q = np.linspace(0, 1, 3)
            turn, v = np.radians(a[0] + (b[0] - a[0]) * q) * side, a[1] + (b[1] - a[1]) * q
            p = face_at(turn, v)
            p = p + unit(p * [0.4, 0, 1]) * (0.0065 + 0.006 * q)[:, None]
            g.grid("loop", from_head(tube(np.column_stack([p, np.full((3, 2), 0.0028)]), 3, up=(0, 0, 1.0))), rigid("head"), out=from_head(np.repeat(p, 3, 0)))

    g.both(loops)


CORNER = np.array([(-1, -0.72), (-0.72, -1), (0.72, -1), (1, -0.72), (1, 0.72), (0.72, 1), (-0.72, 1), (-1, 0.72)])


def block(g, part, c, a, u, o, wide, high, deep, hold, turn=lambda p: p, inset=0.90, bend=0.0, corners=CORNER, place=None, base=-0.006):
    """A rounded slab on a surface: its middle, its axes across, up and out."""
    rows = [[c + a * x * wide * k + u * y * high * k + o * (h - bend * x * x) for x, y in corners] for k, h in ((1.0, base), (inset, deep))]
    n = pillow(rows, c, o, 0.55)
    m = len(corners)
    local = np.vstack([np.tile(corners, (2, 1)) * np.repeat([1.0, inset], m)[:, None], [[0, 0]]])
    if place is not None:
        local = np.column_stack([local[:, 0] * 0 + 0.2, np.full(len(local), place)])
    rows = np.array(rows)
    if turn is from_head:
        n = unit(from_head(n) - from_head(np.zeros(3)))
    g.grid(part, turn(rows), hold, normal=n, caps=(False, True), out=turn(c - o * 0.05), local=local)


def far_hair(g):
    if g.lod == 1:
        turns = np.array([0, 40, 62, 90, 116, 148, 180, -148, -116, -90, -62, -40.0])
        hem = [0.200, 0.176, 0.080, 0.090, -0.024, -0.062, -0.070, -0.062, -0.024, 0.090, 0.080, 0.176]
        zig = 0.018 * (-1.0) ** np.arange(12)
        rows = [on_hair(turns, hem, np.where(np.abs(turns) < 60, -0.016, 0.022)), on_hair(turns, np.maximum(np.array(hem) + 0.070, 0.130), 0.040 + zig), on_hair(turns + 12, np.full(12, 0.236), 0.038 - zig), on_hair(turns, np.full(12, 0.290), 0.020)]
    else:
        turns = np.array([0, 58, 102, 128, 180, -128, -102, -58.0])
        hem = [0.206, 0.136, 0.040, -0.040, -0.056, -0.040, 0.040, 0.136]
        rows = [on_hair(turns, hem, np.where(np.abs(turns) < 80, -0.004, 0.022)), on_hair(turns, np.maximum(np.array(hem) + 0.060, 0.180), 0.042), on_hair(turns, np.full(8, 0.280), 0.020)]
    n = len(turns)
    t = np.radians(turns)
    g.grid("hair", from_head(rows), rigid("head"), caps=(False, g.lod == 2), out=from_head([HAIR_U, 0.10, 0]), local=np.column_stack([np.tile(t, len(rows)), np.repeat(np.linspace(0.1, 0.9, len(rows)), n)]))
    under = np.vstack([from_head(rows[0]), from_head([[0.02, 0.080, 0]])])
    behind = [i for i in range(n) if 85 <= min(turns[i] % 360, turns[(i + 1) % n] % 360) and max(turns[i] % 360, turns[(i + 1) % n] % 360) <= 275]
    g.add("under", under, [(i, (i + 1) % n, n) for i in behind], rigid("head"), out=from_head([0, 0.30, 0]), normal=np.tile(unit(np.array([0.8, -0.6, 0])), (n + 1, 1)))


def hair(g):
    bun(g)
    if g.lod:
        far_hair(g)
        return
    shell(g, 12, (-0.02, 0.10, 0.38, 0.66))
    # The dark inner side of the hair, towards the neck.
    b = np.array([97, 122, 152, 180, 208, 238, 263.0])
    inner = from_head([on_hair(b, np.full(7, 0.100), -0.040), on_hair(b, rim_v(np.radians(b)), -0.0385), on_hair(b, rim_v(np.radians(b)) - 0.006, -0.004)])
    near = from_head(np.stack([on_hair(b, np.full(7, 0.060), -0.090)] * 3))
    g.grid("under", inner, rigid("head"), closed=False, out=2 * inner.reshape(-1, 3) - near.reshape(-1, 3), normal=unit(unit(near - inner) * 0.4 + unit(np.array([0.9, -0.4, 0]))).reshape(-1, 3))
    curls(g)


# ---------------------------------------------------------------- jacket and shirt
TRUNK = [
    # y, half width, front, back
    (0.426, 0.235, 0.162, -0.166), (0.455, 0.244, 0.171, -0.176), (0.520, 0.240, 0.172, -0.171), (0.570, 0.219, 0.170, -0.156), (0.612, 0.189, 0.162, -0.134), (0.640, 0.174, 0.158, -0.122), (0.690, 0.172, 0.156, -0.118),
    (0.750, 0.180, 0.150, -0.118), (0.810, 0.188, 0.140, -0.118), (0.870, 0.194, 0.126, -0.116), (0.920, 0.192, 0.112, -0.112), (0.958, 0.176, 0.100, -0.106), (0.990, 0.140, 0.086, -0.098), (1.012, 0.102, 0.076, -0.088),
]
HEM = 0.428
POWER = 0.86
# Half width of the opening by height; the badge hangs in it.
OPEN = [(0.42, 0.064), (0.54, 0.048), (0.64, 0.040), (0.70, 0.038), (0.78, 0.044), (0.86, 0.058), (0.94, 0.076), (1.02, 0.082)]
# The front folds back in a lapel: height, width, how far its outer edge hangs.
LAPEL = np.array([(0.752, 0.003, 0.0), (0.800, 0.030, 0.0), (0.846, 0.052, 0.0), (0.868, 0.069, 0.004), (0.886, 0.078, 0.009), (0.902, 0.066, 0.003)])


def trunk_at(turn, y, off=0.0):
    w, f, b = curve(TRUNK, y)
    s, c = np.sin(turn), np.cos(turn)
    return np.stack([(f + b) / 2 + spow(c, POWER) * ((f - b) / 2 + off), y * np.ones_like(turn), spow(s, POWER) * (w + off)], -1)


def turn_at(z, y):
    """Bearing of a place on the front by its distance from the middle."""
    w = curve(TRUNK, y)[0]
    return np.arcsin(np.clip(spow(np.clip(np.asarray(z) / w, -1, 1), 1 / POWER), -1, 1))


def on_front(z, y, off=0.0):
    return trunk_at(turn_at(z, y), np.asarray(y, float), off)


def gap_at(y):
    return curve(OPEN, y)[0]


def jacket_fold(t, y):
    """Soft pulls at the waist, a wave in the skirt; the paint shades the same folds."""
    return 0.0050 * np.sin(t * 6 + y * 34) * step(0.76, 0.68, y) * step(0.56, 0.62, y) + 0.0070 * np.sin(t * 5 + 0.7) * step(0.56, 0.46, y)


def trunk_weights(points):
    """The skirt lies on the thighs and goes with them, so no stride or lean pushes a leg through it."""
    out = []
    for p in points:
        t = float(step(0.622, 0.780, p[1]))
        ahead = float(step(-0.10, 0.09, p[0]))
        leg = float(step(0.632, 0.505, p[1])) * (0.80 + 0.12 * ahead) * (1 - 0.12 * (1 - ahead) * float(step(0.14, 0.0, abs(p[2]))))
        rest = [(n, round(w * (1 - leg), 4)) for n, w in between("hip", "torso", t)]
        reach = 0.13 - 0.09 * ahead
        out.append(rest if leg < 0.01 else rest + [(n, round(w * leg, 4)) for n, w in between("legL", "legR", step(-reach, reach, p[2]))])
    return out


def jacket(g):
    if g.lod:
        n = [0, 9, 6][g.lod]
        t = np.arange(n) * 2 * np.pi / n + (np.pi / n if g.lod == 2 else 0)
        ys = [[], [HEM, 0.540, 0.650, 0.860, 0.960, 1.012], [HEM, 0.640, 0.900, 1.000]][g.lod]
        g.grid("jacket", [trunk_at(t, np.full(n, y), 0.004) for y in ys], trunk_weights, caps=(True, True), out=np.repeat([[0.0, y, 0] for y in ys], n, 0).tolist() + [[0, 0.60, 0], [0, 0.9, 0]], local=np.array([(a, y) for y in ys for a in t]))
        return
    ys = np.array([HEM + 0.003, HEM, HEM + 0.014, 0.505, 0.566, 0.612, 0.650, 0.710, 0.785, 0.860, 0.918, 0.960, 0.990, 1.010])
    m = 20
    rows, local, core = [], [], []
    for i, y in enumerate(ys):
        edge = float(turn_at(gap_at(y), y))
        s = np.linspace(0, 1, m - 4)
        # Closer columns in front, where the thighs lift it.
        s = s + 0.055 * np.sin(4 * np.pi * s) / 2
        t = np.concatenate([[edge + 0.02, edge], edge + 0.012 + s * (2 * np.pi - 2 * edge - 0.024), [2 * np.pi - edge, 2 * np.pi - edge - 0.02]])
        off = np.zeros(m)
        off[[0, -1]] = -0.016
        off[[1, -2]] = -0.004
        if i == 0:
            off[:] = np.minimum(off, -0.012)
        signed = np.where(t > np.pi, t - 2 * np.pi, t)
        r = trunk_at(signed, np.full(m, y), off + jacket_fold(signed, y))
        r[:, 1] += 0.007 * np.sin(signed * 3 + 0.8) * step(0.50, 0.44, y)
        # The corners of the skirt round off.
        r[:, 1] += 0.016 * step(0.30, 0.0, np.minimum(t - edge, 2 * np.pi - edge - t)) * step(0.50, 0.44, y)
        rows.append(r)
        local += [(a, y) for a in signed]
        core.append(np.column_stack([np.zeros(m), np.full(m, y), np.zeros(m)]))
    rows, core = np.array(rows), np.array(core)
    core[0] += [0, 0.03, 0]
    g.grid("jacket", rows, trunk_weights, closed=False, out=core.reshape(-1, 3), local=np.array(local))
    # Its inner side, seen under the swinging hem and in the opening.
    n = 11
    lo = []
    for y in (HEM + 0.004, 0.500, 0.572):
        edge = float(turn_at(gap_at(y), y)) + 0.02
        t = np.linspace(edge, 2 * np.pi - edge, n)
        r = trunk_at(t, np.full(n, y), -0.022)
        if y < 0.5:
            signed = np.where(t > np.pi, t - 2 * np.pi, t)
            r[:, 1] += 0.007 * np.sin(signed * 3 + 0.8) + 0.018 * step(0.30, 0.0, np.minimum(t - edge, 2 * np.pi - edge - t))
        lo.append(r)
    lo = np.array(lo)
    axis = np.column_stack([np.zeros(3 * n), lo.reshape(-1, 3)[:, 1], np.zeros(3 * n)])
    g.grid("lining", lo, trunk_weights, closed=False, out=2 * lo.reshape(-1, 3) - axis, normal=unit((axis - lo.reshape(-1, 3)) + [0, -0.05, 0]))
    lapels(g)
    hip_pockets(g)
    breast(g)


def lapels(g):
    """The front folds back in a broad lapel; the collar leaf runs on from its notch round the nape."""

    def lapel(side):
        ys, wide, drop = LAPEL.T
        rows = []
        for k, off, more in ((-0.05, -0.008, 0.0), (0.0, 0.0075, 0.0), (0.97, 0.0090, 0.0), (1.0, -0.002, 0.0)):
            y = ys + drop * max(k, 0)
            rows.append(on_front(gap_at(ys) - 0.003 + wide * k, y, off) * [1, 1, side])
        rows = np.array(rows)
        g.grid("lapel", rows, trunk_weights, closed=False, out=rows.reshape(-1, 3) - np.array([0.05, 0, 0.012 * side]), local=np.column_stack([np.repeat([-0.05, 0, 0.97, 1.0], 6), np.tile(ys, 4)]))

    g.both(lapel)
    # The collar: in front it starts at the notch, over the shoulders it stands against the shirt.
    a = np.array([1, 0.92, 0.80, 0.64, 0.45, 0.23, 0, 0.23, 0.45, 0.64, 0.80, 0.92, 1])
    m = len(a)
    k = a * np.sign(np.arange(m) - m // 2)
    turn = np.pi + k * (np.pi - 0.74)
    fall = step(0.45, 1.0, a)
    c, s = np.cos(turn), np.sin(turn)
    rows = []
    for w, d, back, front, push, tip in ((0.074, 0.082, 1.000, 0.940, 0.000, 0.0), (0.078, 0.086, 1.036, 0.962, 0.016, 0.0), (0.092, 0.098, 1.038, 0.960, 0.0190, 0.010), (0.142, 0.128, 0.988, 0.880, 0.0175, 0.062), (0.140, 0.126, 0.984, 0.877, 0.000, 0.060)):
        y = back + (front - back) * fall
        # Each leaf ends in a point on the coat's own edge, a notch above the lapel, and never hangs into the opening.
        end = step(0.60, 0.97, a)
        y = y + (0.916 - tip * 0.10 - y) * end
        z = np.abs(s) * w
        z = z + (gap_at(y) - 0.002 + tip - z) * end
        push = push * (1 - 0.25 * end)
        ring = np.column_stack([-0.006 + c * d, y, np.sign(s) * z])
        # In front it lies on the chest.
        lying = on_front(np.abs(ring[:, 2]), y, push)[:, 0]
        ring[:, 0] = np.where(c > 0, ring[:, 0] + (lying - ring[:, 0]) * step(0.55, 0.85, a), ring[:, 0])
        rows.append(ring)
    rows = np.array(rows)
    core = np.repeat([[0.0, 0.96, 0]], m * 5, 0)
    core[:m] = 2 * rows[0] - core[:m]
    g.grid("revers", rows, rigid("torso"), closed=False, out=core, local=np.column_stack([np.tile(k, 5), np.repeat([-0.3, 0, 0.12, 0.96, 1.0], m)]))


def slab(g, part, side, z, y, wide, high, deep, hold, tip=0.0, inset=0.92):
    """A sewn-on piece of cloth on the round of the coat: it follows the trunk and stands off it by `deep`."""
    t = float(turn_at(z, y))
    r = float(np.linalg.norm(trunk_at(np.array(t + 0.05), np.array(y)) - trunk_at(np.array(t - 0.05), np.array(y)))) / 0.1
    m = np.array([1, 1, side])
    xs = np.linspace(-1, 1, 4)
    rim = [(-1, -0.80), (-0.86, -1)] + [(x, -1) for x in (0.0,)] + [(0.86, -1), (1, -0.80), (1, 0.86), (0.9, 1), (0.0, 1), (-0.9, 1), (-1, 0.86)]
    rim = np.array(rim, float)
    at = lambda x, h, off: trunk_at(t + np.asarray(x) * wide / r, y + np.asarray(h) * high, off)
    rows = [at(rim[:, 0], rim[:, 1], -0.004), at(rim[:, 0] * inset, rim[:, 1] * inset, deep + tip * (rim[:, 1] < 0))]
    c = at(0.0, 0.0, deep * 1.25 + tip * 0.5)
    k = len(rim)
    points = np.vstack([rows[0], rows[1], c]) * m
    faces = [q for i in range(k) for q in ((i, (i + 1) % k, k + (i + 1) % k), (i, k + (i + 1) % k, k + i), (k + i, k + (i + 1) % k, 2 * k))]
    o = unit(np.array([1.0, 0.0, 0.0]) * np.cos(t) + np.array([0, 0, 1.0]) * np.sin(t))
    n = unit(np.vstack([rows[0], rows[1], c]) - at(0.0, 0.0, 0.0) - 0.0)
    n = unit(o + 0.35 * np.vstack([n[:k] * 1.8, n[k:2 * k], 0 * n[2 * k:]])) * m
    local = np.vstack([rim, rim * inset, [[0, 0]]])
    g.add(part, points, faces, hold, local, out=(at(0.0, 0.0, 0.0) - o * 0.06) * m, normal=n)


def hip_pockets(g):
    """A big patch pocket on each skirt and the small flap over the slit above it."""

    def one(side):
        slab(g, "pocket", side, 0.150, 0.516, 0.078, 0.064, 0.013, trunk_weights)
        slab(g, "flap", side, 0.118, 0.655, 0.043, 0.019, 0.009, trunk_weights, tip=0.006)

    g.both(one)


def breast(g):
    """Her left chest pocket with three violet pens."""
    y, z = 0.782, 0.118
    slab(g, "pocket2", -1, z, y, 0.038, 0.052, 0.011, trunk_weights)
    m = np.array([1, 1, -1])
    for dz, h, lean, long in ((-0.020, 0.052, -0.05, 0.034), (0.000, 0.066, 0.05, 0.040), (0.018, 0.054, 0.12, 0.034)):
        # The pens stand in the pocket, their lower ends behind its cloth.
        a, b = (on_front(np.array(z + dz + lean * k), np.array(y + h + k), off) for k, off in ((-long, -0.003), (long, 0.009)))
        g.grid("pen", tube([(*a, 0.0078, 0.0078), (*b, 0.0078, 0.0078)], 4) * m, trunk_weights, caps=(False, True), out=np.vstack([np.repeat([a, b], 4, 0), a[None]]) * m)


def shirt(g):
    if g.lod:
        return
    # Only the strip in the opening shows, so the scrub top is a bib that tucks in behind the fronts.
    ys = [0.560, 0.620, 0.700, 0.770, 0.840, 0.900, 0.958]
    x = np.array([-1, -0.45, 0, 0.45, 1.0])
    rows, local = [], []
    for y in ys:
        z = x * (gap_at(y) + 0.030 + 0.016 * step(0.80, 0.90, y))
        r = trunk_at(np.sign(z) * turn_at(np.abs(z), y), np.full(5, y), -0.016 - 0.007 * np.abs(x) ** 2)
        r[:, 0] += 0.0035 * np.sin(y * 90 + x * 4)
        rows.append(r)
        local += [(b, y) for b in z]
    # Her chest runs on up into the neck, so no edge lies under the chin.
    for y, w, d in ((0.984, 0.0660, 0.0690), (1.004, 0.0615, 0.0625)):
        a = x * 1.35
        rows.append(np.column_stack([0.014 + np.cos(a) * d, np.full(5, y), np.sin(a) * w]))
        local += [(b, y) for b in rows[-1][:, 2]]
        ys.append(y)
    g.grid("shirt", rows, trunk_weights, closed=False, out=np.repeat([[-0.2, y, 0] for y in ys], 5, 0), local=np.array(local))
    # Shoulders under the collar close the trunk.
    n = 12
    t = np.arange(n) * 2 * np.pi / n
    ring = lambda w, f, b, h: np.column_stack([(f + b) / 2 + np.cos(t) * (f - b) / 2, h - 0.055 * np.clip(np.cos(t), 0, 1) ** 3, np.sin(t) * w])
    g.grid("yoke", [ring(0.128, 0.088, -0.098, 0.985), ring(0.070, 0.074, -0.062, 1.005)], rigid("torso"), out=[0, 0.90, 0])
    # Inside the neck, at the ring that still belongs to the chest.
    wound(g, np.array([0.014, 1.012, 0.0]), np.array([0.10, 1.0, 0.0]), 0.053, rigid("torso"))


BADGE = np.array([0.172, 0.672, -0.004])


def lanyard(g):
    """A black cord from under the collar to the reel, and the photo badge on its clip."""
    if g.lod == 2:
        return
    hold = lambda points: trunk_weights([np.array([p[0], max(p[1], 0.64), p[2]]) for p in points])
    o = unit(np.array([1.0, 0.10, 0.0]))
    a, u = np.array([0, 0, 1.0]), np.cross(np.array([0, 0, 1.0]), o)
    if g.lod == 1:
        q = [BADGE + a * x * 0.032 + u * y * 0.054 for x, y in ((-1, -1), (1, -1), (1, 1), (-1, 1))]
        g.grid("badge", [np.array(q) - o * 0.02, q], hold, caps=(False, True), out=BADGE - o * 0.05, local=np.vstack([np.tile([(-1, -1), (1, -1), (1, 1), (-1, 1)], (2, 1)), [[0, 0]]]))
        return
    for side in (-1, 1):
        y = np.array([0.996, 0.946, 0.886, 0.832, 0.792])
        z = np.array([0.080, 0.061, 0.038, 0.018, 0.006]) * side
        p = trunk_at(np.sign(z) * turn_at(np.abs(z), y), y, -0.006)
        g.grid("ribbon", tube(np.column_stack([p, np.full((5, 2), 0.0058)]), 4, up=(1.0, 0, 0)), hold, out=np.repeat(p, 4, 0))
    top = np.array([0.170, 0.780, -0.002])
    eight = np.array([(np.cos(q), np.sin(q)) for q in np.arange(8) * np.pi / 4 + np.pi / 8])
    block(g, "reel", top, a, u, o, 0.0175, 0.0200, 0.016, hold, corners=eight, inset=0.80)
    block(g, "clip", top - u * 0.036 + o * 0.002, a, u, o, 0.0075, 0.0180, 0.010, hold)
    corners = np.array([(-1, -0.88), (-0.80, -1), (0.80, -1), (1, -0.88), (1, 0.88), (0.80, 1), (-0.80, 1), (-1, 0.88)])
    block(g, "badge", BADGE, a, u, o, 0.0345, 0.0560, 0.016, hold, corners=corners, inset=0.94)


def pillow(rings, middle, out_, soft=0.45):
    """Normals of a block: its face looks out, its edge rounds off."""
    o = unit(np.array(out_, float))
    r = np.array(rings, float)
    rim = r - np.array(middle, float)
    rim = unit(rim - (rim @ o)[..., None] * o)
    n = [unit(rim + o * k) for rim, k in zip(rim, [0.1, 1 / soft] if len(r) == 2 else [0.1, 0.5, 1 / soft])]
    return np.vstack([np.concatenate(n), o])


# ---------------------------------------------------------------- arms
def wound(g, at, way, r, hold, long=1.0, tip=None):
    """What is left when a limb comes off, hidden inside it until then."""
    a = np.arange(8) * np.pi / 4
    across = unit(np.cross(way, [0.0, 0.1, 1.0]))
    rim = np.column_stack([np.cos(a), np.sin(a)])
    disc = at + rim[:, :1] * across * r * long + rim[:, 1:] * np.cross(way, across) * r
    g.add("wound", np.vstack([disc, at + way * r * 0.20 if tip is None else tip]), [(i, (i + 1) % 8, 8) for i in range(8)], hold, np.vstack([rim, [[0, 0]]]), out=at - way)


# x, y, z, half across, half deep; then how far the ring follows the arm.
SLEEVE = [
    (-0.008, 0.892, 0.105, 0.0880, 0.0860, 0), (-0.008, 0.906, 0.172, 0.0970, 0.0920, 0.12), (-0.004, 0.884, 0.226, 0.0920, 0.0920, 0.37), (0.001, 0.846, 0.272, 0.0855, 0.0865, 0.86), (0.006, 0.802, 0.300, 0.0770, 0.0810, 1),
    (0.011, 0.752, 0.322, 0.0710, 0.0800, 1), (0.013, 0.738, 0.327, 0.0790, 0.0880, 1), (0.021, 0.690, 0.347, 0.0720, 0.0800, 1), (0.024, 0.676, 0.353, 0.0600, 0.0680, 1), (0.016, 0.720, 0.334, 0.0500, 0.0580, 1),
]


def sleeve(g):
    n = [13, 4, 4][g.lod]

    def one(side):
        k = side_of(side)
        path = SLEEVE if g.lod == 0 else [SLEEVE[i] for i in ((0, 2, 4, 7) if g.lod == 1 else (0, 3, 7))]
        rings = tube([p[:5] for p in path], n)
        if g.lod == 0:
            # The cuff's rings lean alike, square to the arm.
            d = unit(np.array(SLEEVE[7][:3]) - np.array(SLEEVE[4][:3]))
            base = tube([SLEEVE[i][:5] for i in (3, 4, 7)], n)[1] - np.array(SLEEVE[4][:3])
            base = base - np.outer(base @ d, d)
            a = np.arange(n) * 2 * np.pi / n
            for i in range(5, 10):
                rings[i] = np.array(SLEEVE[i][:3]) + base * SLEEVE[i][3] / SLEEVE[4][3]
                # Rolled by hand: the roll wanders a little up and down the arm.
                rings[i] += np.outer(0.006 * np.sin(a + 0.6) + 0.004 * np.sin(a * 2 + i), d)
            # The turned-in cloth closes on the forearm, so nobody looks through the cuff.
            up, down = J["foreArmR"], J["handR"]
            at = up + (down - up) * 0.73
            rings[9] = at + base * 0.037 / SLEEVE[4][3]
            for i in (2, 3, 4):
                rings[i] += (0.0060 * np.sin(a * 3 + i * 1.7))[:, None] * unit(rings[i] - np.array(path[i][:3]))
        # Which ring of SLEEVE each one is; two more round the cap of the shoulder.
        at, follow = np.arange(len(rings), dtype=float), np.array([p[5] for p in path] if g.lod == 0 else [0, 0.45, 1, 1] if g.lod == 1 else [0, 0.70, 1], float)
        middles = np.array([p[:3] for p in path])
        if g.lod == 0:
            halfway = lambda q, i: (9 * (q[i] + q[i + 1]) - q[i - 1] - q[i + 2]) / 16
            for i in (3, 2):
                rings, middles = (np.insert(q, i + 1, halfway(q, i), 0) for q in (rings, middles))
                follow, at = np.insert(follow, i + 1, 0.66 if i == 2 else 0.96), np.insert(at, i + 1, i + 0.5)
            # Less cloth behind the elbow, or a bent arm shows a square corner there.
            for i, less in ((3, 0.90), (4, 0.74), (5, 0.68), (6, 0.70), (7, 0.88)):
                back = rings[i][:, 0] - middles[i][0]
                rings[i][:, 0] = middles[i][0] + np.where(back < 0, back * less, back)
        elbow, wrist, shoulder = J["foreArm" + k], J["hand" + k], J["arm" + k]
        bend = unit(unit(wrist - elbow) + unit(elbow - shoulder))

        def hold(points):
            out = []
            for i, p in enumerate(points):
                t = follow[min(i // n, len(follow) - 1)]
                # A wide sleeve rounds the elbow over its whole width; half-way weights at the shoulder would pinch a raised arm.
                e = float(step(-0.125, 0.135, (p - elbow) @ bend)) * float(step(0.5, 0.9, t))
                out.append([(j, round(w, 4)) for j, w in (("torso", 1 - t), ("arm" + k, t * (1 - e)), ("foreArm" + k, t * e)) if w > 1e-3])
            return out

        mirror = np.array([1, 1, side])
        if g.lod == 0:
            # The raw end is a ring of the sleeve drawn in a little and moves with it, so no raised arm ever bares it.
            mid = np.array(SLEEVE[2][:3])
            disc = np.vstack([mid + (rings[2] - mid) * 0.61 + [0, 0, 0.026], mid + [0, -0.004, 0.044]]) * mirror
            rim = np.column_stack([np.cos(np.arange(n) * 2 * np.pi / n), np.sin(np.arange(n) * 2 * np.pi / n)])
            g.add("wound", disc, [(i, (i + 1) % n, n) for i in range(n)], lambda points: [between("torso", "arm" + k, SLEEVE[2][5]) for _ in points], np.vstack([rim, [[0, 0]]]), out=(mid - [0, 0, 0.2]) * mirror)
            # Flesh stands out of the cloth, which draws back up the arm when the forearm is gone.
            stump = np.array([0.010, 0.851, 0.297]) * mirror
            wound(g, stump, bend, 0.040, rigid("arm" + k), tip=stump + bend * 0.020)
            hand = hand_frame(side)[2]
            wound(g, wrist - hand * 0.014, hand, 0.0340, rigid("foreArm" + k))
        m = len(rings)
        around = np.column_stack([np.tile(np.arange(n) / n, m), np.repeat(at / at[-1], n)])
        mid = np.repeat(middles, n, 0) * mirror
        if g.lod == 0:
            mid[-n:] = (rings[-1] * 2 - rings[-1].mean(0)) * mirror
        if g.lod:
            g.grid("sleeve", rings * mirror, hold, caps=(False, True), out=np.vstack([mid, mid[:1]]))
            return
        g.grid("sleeve", rings * mirror, hold, local=around, out=mid)

    g.both(one)


def hand_frame(side):
    k = side_of(side)
    flip = np.array([1, 1, side])
    d = unit(np.array([0.16, -0.95, 0.25])) * flip
    thumb = np.array([1.0, 0.12, -0.42]) * flip
    thumb = unit(thumb - d * (d @ thumb))
    return J["foreArm" + k], J["hand" + k], d, thumb, np.cross(d, thumb) * side


HAND = 1.20
# Place across the palm, length, fan.
FINGERS = ((0.0325, 1.00, 0.17), (0.0110, 1.12, 0.04), (-0.0112, 1.06, -0.09), (-0.0320, 0.86, -0.24))


def arms(g):
    def one(side):
        k = side_of(side)
        elbow, wrist, d, thumb, back = hand_frame(side)
        shoulder = J["arm" + k]
        fore = unit(wrist - elbow)
        long = np.linalg.norm(wrist - elbow)
        above = lambda t: elbow + (shoulder - elbow) * t
        mid = lambda t: elbow + fore * long * t

        def weights(points):
            out = []
            for p in points:
                if (p - elbow) @ fore < 0.085:
                    out.append(between("arm" + k, "foreArm" + k, step(-0.040, 0.040, (p - elbow) @ unit(fore + unit(elbow - shoulder)))))
                else:
                    out.append(between("foreArm" + k, "hand" + k, step(-0.050, 0.030, (p - wrist) @ fore)))
            return out

        hand = lambda t, a=0.0, o=0.0: wrist + (d * t + thumb * a + back * o) * HAND
        if g.lod:
            m = 4 if g.lod == 1 else 3
            g.grid("arm", tube([(*mid(0.74), 0.026, 0.028), (*mid(0.92), 0.034, 0.037)], m, up=thumb, side=side), weights, role=-1)
            path = [(*mid(0.84), 0.043, 0.047), (*hand(0.060), 0.030, 0.064), (*hand(0.142, 0, -0.030), 0.013, 0.042)]
            g.grid("glove", tube(path, m, up=thumb, side=side), weights, caps=(False, True))
            g.grid("glove", tube([(*hand(0.010, 0.018), 0.024, 0.024), (*hand(0.068, 0.066, -0.010), 0.016, 0.016)], 3, up=back, side=side), rigid("hand" + k), caps=(False, False))
            return
        path = [(*mid(0.34), 0.0260, 0.028), (*mid(0.48), 0.0360, 0.039), (*mid(0.66), 0.0410, 0.045), (*mid(0.95), 0.0370, 0.041)]
        g.grid("arm", tube(path, 9, up=thumb, side=side), weights, role=-1, local=np.column_stack([np.tile(np.arange(9) / 9, 4), np.repeat(np.arange(4) / 3, 9)]))
        # The rubber glove: a rolled rim, the wrist drawn in, a full palm.
        path = [(*mid(0.90), 0.0340, 0.038), (*mid(0.825), 0.0420, 0.0460), (*mid(0.865), 0.0435, 0.0475), (*mid(0.915), 0.0390, 0.0435), (*hand(0.006), 0.0365, 0.0445), (*hand(0.024, 0.002), 0.0375, 0.0570), (*hand(0.046, 0.001), 0.0320, 0.0615), (*hand(0.064, -0.001), 0.0205, 0.0560), (*hand(0.075, -0.002), 0.0090, 0.0440)]
        mids = np.array([p[:3] for p in path])
        ref = np.vstack([np.repeat(mids, 9, 0), mids[-1:] - d * 0.02])
        rings = tube(path[1:], 9, up=thumb, side=side)
        rim = mids[1] + fore * 0.016 + (rings[0] - mids[1]) * 0.76
        rings = np.concatenate([rim[None], rings])
        ref[:9] = 2 * rings[0] - ref[:9]
        g.grid("glove", rings, weights, caps=(False, True), out=ref, local=np.vstack([np.column_stack([np.tile(np.arange(9) / 9, 9), np.repeat([0, 1 / 7, 1.5 / 7, 2 / 7, 3 / 7, 4 / 7, 5 / 7, 6 / 7, 1], 9)]), [[0, 1]]]))
        for i, (a, size, fan) in enumerate(FINGERS):
            way = unit(d + thumb * fan)
            at, ang, p = hand(0.050, a, 0.002), 0.02, []
            r = 0.0190 - 0.0018 * (i == 3)
            for length, turn, w in ((0.0, -0.10, 1.04), (0.036, 0.04, 1.00), (0.024, 0.14, 0.93), (0.017, 0.13, 0.84), (0.0070, 0.06, 0.50)):
                ang += turn * (1 + 0.18 * i)
                at = at + (way * np.cos(ang) - back * np.sin(ang)) * length * size * HAND
                p.append((*at, r * w, r * w))
            g.grid("finger", tube(p, 5, up=back, side=side), rigid("hand" + k), caps=(False, True), local=np.vstack([np.column_stack([np.tile(np.arange(5) / 5 + i * 2, 5), np.repeat([0, 0.5, 0.76, 0.92, 1.0], 5)]), [[i * 2, 1]]]))
        p = [(*hand(0.004, 0.012, -0.004), 0.0255, 0.0270), (*hand(0.024, 0.034, -0.008), 0.0245, 0.0255), (*hand(0.042, 0.053, -0.012), 0.0205, 0.0245), (*hand(0.072, 0.076, -0.017), 0.0165, 0.0165), (*hand(0.078, 0.079, -0.018), 0.0090, 0.0090)]
        g.grid("finger", tube(p, 5, up=back, side=side), rigid("hand" + k), caps=(False, True), local=np.vstack([np.column_stack([np.tile(np.arange(5) / 5 + 8, 5), np.repeat([0, 0.3, 0.60, 0.92, 1.0], 5)]), [[8, 1]]]))

    g.both(one)


# ---------------------------------------------------------------- legs
LEG = [
    # y, x, z, half width, half depth
    (0.585, 0.014, 0.066, 0.034, 0.042), (0.548, 0.014, 0.090, 0.056, 0.062), (0.496, 0.010, 0.119, 0.086, 0.092), (0.430, 0.004, 0.134, 0.101, 0.111), (0.372, 0.007, 0.141, 0.094, 0.104), (0.332, 0.005, 0.145, 0.098, 0.108), (0.300, 0.002, 0.148, 0.089, 0.097),
    (0.266, 0.005, 0.151, 0.097, 0.100), (0.238, 0.002, 0.154, 0.089, 0.094), (0.196, 0.000, 0.158, 0.096, 0.101), (0.168, -0.002, 0.162, 0.086, 0.091), (0.180, -0.016, 0.167, 0.038, 0.041),
]


def leg_weights(k):
    def weights(points):
        out = []
        for p in points:
            if p[1] > 0.455:
                out.append(between("leg" + k, "hip", step(0.507, 0.630, p[1])))
            else:
                out.append(between("leg" + k, "shin" + k, step(0.440, 0.318, p[1])))
        return out

    return weights


def legs(g):
    n = [10, 6, 4][g.lod]
    t = np.arange(n) * 2 * np.pi / n + (np.pi / n if g.lod == 2 else 0)
    rows = LEG if g.lod == 0 else [LEG[i] for i in ((2, 4, 6, 10) if g.lod == 1 else (2, 5, 10))]

    def one(side):
        k = side_of(side)
        rings = np.array([np.column_stack([x + spow(np.cos(t), 0.93) * d, np.full(n, y), np.maximum(z + spow(np.sin(t), 0.93) * w, 0.004)]) for y, x, z, w, d in rows])
        if g.lod:
            # Well inside the skirt: a coarse ring has corners where the skirt has flats.
            rings[0] = rings[0].mean(0) + (rings[0] - rings[0].mean(0)) * (0.84 if g.lod == 1 else 0.62)
        if g.lod == 0:
            for i in range(3, 10):
                rings[i] += (0.0050 * np.sin(t * 3 + i * 2.1))[:, None] * unit(rings[i] - rings[i].mean(0))
                rings[i][:, 1] += 0.007 * np.sin(t * 2 + i * 1.7 + 0.6)
            rings[9:12, :, 1] += 0.004 * np.sin(t + 1.0)
        mirror = np.array([1, 1, side])
        axis = np.repeat([[r[1], r[0], r[2]] for r in rows], n, 0)
        if g.lod == 0:
            axis[-n:] = rings[-1] + (rings[-1] - axis[-n:])
        u, v = np.meshgrid(np.arange(n) / n, np.arange(len(rows)) / (len(rows) - 1))
        g.grid("leg", rings * mirror, leg_weights(k), caps=(False, g.lod == 1), out=np.vstack([axis, axis[-1:] + [0, 0.05, 0]]) * mirror if g.lod == 1 else axis * mirror, local=np.column_stack([u.ravel(), v.ravel()]))
        if g.lod == 0:
            wound(g, np.array([0.006, J["shinR"][1] - 0.012, 0.143]) * mirror, np.array([0.0, -1.0, 0.0]), 0.078, rigid("leg" + k))
            wound(g, np.array([0.000, J["legR"][1] - 0.032, 0.104]) * mirror, np.array([0.0, -1.0, 0.0]), 0.066, rigid("hip"), 1.05)
            # The cargo pocket on the outer thigh and its flap.
            turn = np.radians(62.0)
            o = np.array([np.cos(turn), 0.0, np.sin(turn)])
            a = np.array([-np.sin(turn), 0.0, np.cos(turn)])
            c = np.array([0.006 + 0.105 * np.cos(turn), 0.362, 0.142 + 0.092 * np.sin(turn)])
            # It goes with the thigh, so the knee never tears it.
            on = lambda points: [between("leg" + k, "shin" + k, 0.35 * step(0.385, 0.330, p[1])) for p in points]
            block(g, "cargo", c * mirror, a * mirror, np.array([0, 1.0, 0]), o * mirror, 0.053, 0.060, 0.022, on, bend=0.016)
            block(g, "cargoflap", (c + [0, 0.049, 0]) * mirror, a * mirror, np.array([0, 1.0, 0]), (o + [0, 0.08, 0]) * mirror, 0.056, 0.022, 0.030, on, bend=0.017, inset=0.90)

    g.both(one)
    if g.lod == 2:
        return
    m = [8, 6][g.lod]
    t = np.arange(m) * 2 * np.pi / m
    ring = lambda y, w, f, b: np.column_stack([(f + b) / 2 + spow(np.cos(t), 0.9) * (f - b) / 2, np.full(m, y), spow(np.sin(t), 0.9) * w])
    # Flat behind: on all fours the thighs draw the skirt down on it.
    rows = [ring(0.655, 0.112, 0.134, -0.050), ring(0.612, 0.116, 0.140, -0.044), ring(0.550, 0.110, 0.128, -0.030), ring(0.496, 0.050, 0.084, -0.016)]
    g.grid("pelvis", rows if g.lod == 0 else [rows[1], rows[3]], rigid("hip"), caps=(False, True), out=[0.0, 0.60, 0])


YAW = 0.12
HEEL, TOE = -0.118, 0.204


def boot_point(a, h, w, side=1):
    """Along the boot, up, across towards the outside."""
    c = J["footR"]
    return np.stack([c[0] + a * np.cos(YAW) - w * np.sin(YAW), np.asarray(h, float) + 0 * a, (c[2] + 0.000 + a * np.sin(YAW) + w * np.cos(YAW)) * side], -1)


def boot_ring(t, y, heel, toe, half, slope=0.0, side=1, waist=0.10):
    s, co = spow(np.sin(t), 0.80), spow(np.cos(t), 0.80)
    a = (toe + heel) / 2 + co * (toe - heel) / 2
    along = np.clip((a - HEEL) / (TOE - HEEL), 0, 1)
    w = s * half * (0.90 + 0.16 * step(0.35, 0.80, along) - waist * np.exp(-(((along - 0.42) / 0.16) ** 2)))
    return boot_point(a, y + slope * along, w, side)


def shoe_skin(rings, side):
    """Where the drawn shoe is, by the place along it and the bearing round it (0 up, positive outwards), `off` above its leather."""
    r = np.array(rings)
    i, j = np.meshgrid(np.linspace(0, len(r) - 1.001, 90), np.linspace(0, r.shape[1] - 0.001, 240), indexing="ij")
    a, b = i.astype(int), j.astype(int)
    u, v, n = (i - a)[..., None], (j - b)[..., None], r.shape[1]
    p = (r[a, b] * (1 - v) + r[a, (b + 1) % n] * v) * (1 - u) + (r[a + 1, b] * (1 - v) + r[a + 1, (b + 1) % n] * v) * u
    c = J["footR"]
    x, z = p[..., 0].ravel() - c[0], p[..., 2].ravel() * side - c[2]
    along, out, up = x * np.cos(YAW) + z * np.sin(YAW), -x * np.sin(YAW) + z * np.cos(YAW), p[..., 1].ravel() - 0.080
    bearing, reach = np.arctan2(out, up), np.hypot(out, up)

    def at(x, turn, off):
        near = np.argsort((along - x) ** 2 + (0.09 * (bearing - turn)) ** 2)[:12]
        d = reach[near].max() + off
        return boot_point(np.array(float(x)), 0.080 + np.cos(turn) * d, np.array(np.sin(turn) * d), side)

    return at


def clogs(g):
    n = [12, 6, 4][g.lod]
    t = np.arange(n) * 2 * np.pi / n + (np.pi / 4 if g.lod == 2 else 0)

    def one(side):
        k = side_of(side)
        ring = lambda *r, **m: boot_ring(t, *r, side=side, **m)
        foot = rigid("foot" + k)
        at = lambda a, h, w: boot_point(np.array(float(a)), float(h), np.array(float(w)), side)
        core = at(0.03, 0.05, 0.0)
        if g.lod:
            rows = [ring(0.0, HEEL, TOE, 0.092), ring(0.092, HEEL + 0.002, TOE - 0.004, 0.092), ring(0.200, HEEL + 0.050, 0.060, 0.052)]
            g.grid("upper", rows, foot, caps=(g.lod == 1, g.lod == 2), out=core)
            return
        # A thick white sole with a step under the arch.
        sole = np.arange(12) * 2 * np.pi / 12
        rows = [boot_ring(sole, *r, side=side) for r in ((0.0, HEEL + 0.004, TOE - 0.006, 0.0900), (0.040, HEEL - 0.001, TOE + 0.002, 0.0950), (0.047, HEEL + 0.007, TOE - 0.007, 0.087))]
        g.grid("sole", rows, foot, caps=(True, False), out=core)
        # A swollen round toe, the instep climbing to a wide mouth that is low at the heel.
        upper = [ring(0.044, HEEL + 0.008, TOE - 0.009, 0.0860, waist=0.06), ring(0.072, HEEL + 0.003, TOE - 0.001, 0.0930, waist=0.05), ring(0.100, HEEL + 0.004, TOE - 0.006, 0.0910, waist=0.04), ring(0.124, HEEL + 0.008, TOE - 0.026, 0.0800, 0.004, waist=0.02),
                 ring(0.134, HEEL + 0.012, TOE - 0.062, 0.0700, 0.018, waist=0.0), ring(0.136, HEEL + 0.014, 0.104, 0.0660, 0.044, waist=0.0), ring(0.136, HEEL + 0.018, 0.078, 0.0620, 0.072, waist=0.0), ring(0.132, HEEL + 0.028, 0.066, 0.0530, 0.068, waist=0.0), ring(0.104, HEEL + 0.034, 0.058, 0.0480, 0.060, waist=0.0)]
        mid = np.concatenate([np.tile(at(0.02, 0.08, 0.0), (5 * n, 1)), np.tile(at(-0.02, 0.110, 0.0), (2 * n, 1)), np.zeros((2 * n, 3))])
        mid[-2 * n:] = 2 * np.concatenate(upper[-2:]) - np.tile(at(-0.02, 0.110, 0.0), (2 * n, 1))
        mid[-2 * n: -n] = upper[-2] - [0, 0.05, 0]
        g.grid("upper", upper, foot, out=mid)
        # Bare ankle between shoe and trouser.
        g.grid("ankle", tube([(*at(-0.018, 0.090, 0), 0.044, 0.048), (*at(-0.014, 0.215, 0), 0.044, 0.048)], 7, up=(1.0, 0, 0), side=side), between_shin(k), role=-1)
        # The strap over the instep and its button.
        m = 9
        q = np.linspace(-1, 1, m)
        arc = q * np.radians(108)
        skin = shoe_skin(upper[:7], side)
        rows = []
        for a, off in ((-0.024, -0.003), (-0.020, 0.0055), (0.020, 0.0055), (0.024, -0.003)):
            along = 0.090 + a - 0.066 * np.abs(q) ** 1.5
            rows.append(np.array([skin(x, b, off) for x, b in zip(along, arc)]))
        g.grid("strap", rows, foot, closed=False, out=np.tile(at(0.05, 0.09, 0), (4 * m, 1)), local=np.column_stack([np.tile(q, 4), np.repeat([-1.1, -0.95, 0.95, 1.1], m)]))
        six = np.array([(np.cos(a), np.sin(a)) for a in np.arange(6) * np.pi / 3])
        c, o = skin(0.041, np.radians(82), 0.0055), unit(at(0.030, 0.112, 0.130) - at(0.030, 0.104, 0.0945))
        a = unit(np.cross([0, 1.0, 0], o))
        block(g, "button", c, a, np.cross(o, a), o, 0.0155, 0.0155, 0.009, foot, corners=six, inset=0.80)

    g.both(one)


def between_shin(k):
    """The ankle goes with the foot and yields into the trouser."""
    return lambda points: [between("foot" + k, "shin" + k, step(0.120, 0.200, p[1])) for p in points]


def sculpt(lod):
    g = Body(lod)
    head(g)
    hair(g)
    mask(g)
    jacket(g)
    shirt(g)
    lanyard(g)
    sleeve(g)
    arms(g)
    legs(g)
    clogs(g)
    g.v, g.f, g.part, g.local, g.role = np.array(g.v), np.array(g.f), np.array(g.part), np.array(g.local), np.array(g.role)
    g.twin, g.flip = np.array(g.twin), np.array(g.flip)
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
    # Authored rolls keep half of their true facing: turned away from the viewer they would glow in the edge light.
    mix = np.where((g.part == "lock")[:, None], unit(own + 0.12 * n), own)
    n = np.where(np.isfinite(own), mix, n)
    if g.lod == 0:
        # The turned-in trouser hem faces outwards like the cloth above it; facing the road it glows brown.
        rows = np.flatnonzero((g.part == "leg") & (g.local[:, 1] > 0.85))
        axis = np.where(g.v[rows, 2] > 0, 1, -1)[:, None] * [0, 0, 0.162] + [-0.006, 0, 0]
        n[rows] = unit((g.v[rows] - axis) * [1, 0, 1])
    a, b = np.flatnonzero(g.part == "jacket"), np.flatnonzero(g.part == "sleeve")
    old = n.copy()
    for one, two in ((a, b), (b, a)):
        far, i = cKDTree(g.v[two]).query(g.v[one], k=3)
        share = 0.5 * step(0.110, 0.020, far[:, :1])
        n[one] = unit(old[one] * (1 - share) + old[two][i].mean(1) * share)
    return n


if __name__ == "__main__":
    for lod in range(3):
        b = sculpt(lod)
        names, count = np.unique(b.part[b.f[:, 0]], return_counts=True)
        print(lod, len(b.f), dict(zip(names.tolist(), count.tolist())), b.v.min(0).round(3), b.v.max(0).round(3))
