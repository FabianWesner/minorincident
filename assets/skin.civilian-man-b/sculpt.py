"""Bearded man in the grey hoodie, purple cap, dark sweatpants and orange trainers, authored from nothing on the
rest joints of his rig.

The head is drawn in its own frame (forward, up, side from the neck joint) and tipped up by TILT, as the
rig carries it. Limbs, ears and shoes are built for the right side and repeated on the left, which
shares their paint. `sculpt(lod)` returns the Body.
"""

import json
from pathlib import Path
import sys

import numpy as np
from scipy.interpolate import PchipInterpolator
from scipy.spatial import Delaunay, cKDTree

ROOT = Path(__file__).resolve().parents[2]
sys.path.insert(0, str(ROOT / "tools/blender/figures"))
from authored import Body, between, curve, rigid, side_of, spline, spow, step, tube, unit  # noqa: E402

RIG = json.loads((ROOT / ".cache/assets/figures/civilian-man-b.lod0.json").read_text())["bones"]
NAMES = [b["name"] for b in RIG]
J = {b["name"]: np.array(b["point"], float) for b in RIG}
TILT = 0.50
NECK = J["head"]
C, S = np.cos(TILT), np.sin(TILT)
# Eyes and mouth in the head frame: height, half spacing, half sizes. The living-face shader draws its lids here.
EYE_V, EYE_W, EYE_RW, EYE_RV = 0.145, 0.0500, 0.0330, 0.0385
MOUTH_V, MOUTH_W = 0.068, 0.027


def from_head(q):
    q = np.asarray(q, float)
    return np.stack([NECK[0] + q[..., 0] * C - q[..., 1] * S, NECK[1] + q[..., 0] * S + q[..., 1] * C, q[..., 2]], -1)


def to_head(p):
    x, y = p[..., 0] - NECK[0], p[..., 1] - NECK[1]
    return np.stack([x * C + y * S, -x * S + y * C, p[..., 2]], -1)


# ---------------------------------------------------------------- head
FACE = [
    # height, half width, front, back
    (0.006, 0.040, 0.108, -0.050), (0.012, 0.064, 0.131, -0.070), (0.024, 0.088, 0.148, -0.085), (0.044, 0.107, 0.158, -0.095), (0.072, 0.120, 0.162, -0.105),
    (0.105, 0.127, 0.161, -0.115), (0.145, 0.128, 0.158, -0.120), (0.190, 0.125, 0.155, -0.122), (0.240, 0.118, 0.148, -0.120), (0.290, 0.100, 0.132, -0.110),
]


def eye_r(w, v):
    return np.hypot((np.abs(w) - EYE_W) / EYE_RW, (v - EYE_V) / EYE_RV)


def smile(w):
    """The line between his lips, through the middle of the open mouth."""
    return MOUTH_V + 0.009 * (np.asarray(w) / MOUTH_W) ** 2


def beard_edge(a):
    """Upper limit of the full beard by the distance from the middle of the face."""
    return np.interp(a, [0, 0.022, 0.033, 0.042, 0.056, 0.080, 0.100, 0.112, 0.126], [0.036, 0.039, 0.050, 0.074, 0.082, 0.090, 0.104, 0.124, 0.190])


def moustache(a):
    """Middle line and half height of the moustache."""
    return np.interp(a, [0, 0.012, 0.026, 0.038, 0.045], [0.0945, 0.0965, 0.0925, 0.0800, 0.0640]), np.interp(a, [0, 0.012, 0.034, 0.045, 0.049], [0.0055, 0.0072, 0.0075, 0.0050, 0.0])


def beard(a, v):
    """1 inside the hair of beard and moustache."""
    mid, half = moustache(a)
    return np.maximum(step(0.003, -0.003, v - beard_edge(a)), step(1.25, 0.85, np.abs(v - mid) / np.maximum(half, 1e-4)))


def face_at(turn, v):
    """turn 0 is straight ahead, positive to his right."""
    w0, f, b = curve(FACE, v)
    s, c = np.sin(turn), np.cos(turn)
    w = spow(s, 0.92) * w0
    u = np.where(c > 0, spow(c, 0.80) * f, spow(c, 0.9) * -b)
    a = np.abs(w)
    ahead = step(0.0, 0.45, c)
    bump = lambda cw, cv, rw, rv: np.exp(-(((a - cw) / rw) ** 2) - ((v - cv) / rv) ** 2)
    e = eye_r(w, v)
    # A big round nose on a broad bridge.
    lift = 0.0405 * np.exp(-((a / 0.0255) ** 2.7) - (np.abs(v - 0.1225) / 0.0235) ** 3.0) + 0.017 * bump(0, 0.146, 0.013, 0.026) + 0.009 * bump(0.0205, 0.113, 0.010, 0.010)
    lift -= 0.006 * np.exp(-((e / 1.25) ** 4))
    lift += 0.013 * np.sqrt(np.clip(1 - (e / 1.02) ** 2, 0, 1))
    lift += 0.006 * bump(0.050, 0.204, 0.034, 0.012)
    lift += 0.007 * bump(0.080, 0.100, 0.028, 0.022)
    line = v - smile(w)
    lips = np.exp(-((a / (MOUTH_W * 0.95)) ** 4))
    lift += 0.0050 * lips * np.exp(-(((line + 0.0190) / 0.0065) ** 2)) - 0.0070 * lips * np.exp(-((line / 0.013) ** 4))
    lift += 0.007 * bump(0, 0.030, 0.034, 0.018)
    # The beard stands off the skin all round the jaw.
    lift = lift * ahead + 0.0085 * beard(a, v) * step(-0.35, 0.05, c)
    # The jaw climbs from the chin to the ear.
    jaw = 0.030 * step(0.62, -0.25, c) * step(0.105, 0.006, v)
    return np.stack([u + lift * np.clip(c + 0.25, 0, 1), v + jaw, w + np.sign(w) * lift * np.abs(s) * 0.8 * (beard(a, v) > 0.5)], -1)


def turn_of(w, v):
    w0 = curve(FACE, v)[0]
    return np.arcsin(np.clip(spow(np.clip(w / w0, -1, 1), 1 / 0.92), -1, 1))


def throat(points):
    """The neck stands in the shirt: its foot belongs to the chest."""
    return [between("torso", "head", step(0.990, 1.065, p[1])) for p in points]


def head(g):
    inside = from_head([0.02, 0.12, 0])
    neck = [(-0.004, 0.940, 0, 0.066, 0.064), (-0.002, 0.985, 0, 0.056, 0.055), (0.000, 1.020, 0, 0.052, 0.051), (0.006, 1.060, 0, 0.052, 0.052), (0.016, 1.110, 0, 0.055, 0.055), (0.026, 1.150, 0, 0.056, 0.056)]
    if g.lod:
        turns = np.radians([-112, -66, -26, 0, 26, 66, 112] if g.lod == 1 else [-100, -45, 45, 100])
        vs = [0.006, 0.040, 0.098, 0.245] if g.lod == 1 else [0.006, 0.070, 0.245]
        g.grid("face", from_head([face_at(turns, np.full(len(turns), v)) for v in vs]), rigid("head"), closed=False, out=inside, role=-1)
        g.grid("neck", tube([neck[1], (0.018, 1.125, 0, 0.052, 0.052)], 5 if g.lod == 1 else 4), throat, role=-1)
        if g.lod == 1:
            g.both(lambda side: g.add("ear", from_head(np.array([[0.030, 0.168, side * 0.128], [-0.034, 0.172, side * 0.168], [-0.030, 0.092, side * 0.158], [0.020, 0.084, side * 0.122]])), [(0, 1, 2), (0, 2, 3)], rigid("head"), out=from_head([-0.05, 0.10, side * 0.10]), role=-1))
        return
    pts = []
    ring = lambda n: np.linspace(0, 2 * np.pi, n, endpoint=False)
    for side in (-1, 1):
        for n, k in ((1, 0.0), (6, 0.6), (12, 1.02), (12, 1.30)):
            pts += [(turn_of(side * (EYE_W + np.cos(a) * EYE_RW * k), EYE_V + np.sin(a) * EYE_RV * k), EYE_V + np.sin(a) * EYE_RV * k) for a in ring(n)]
    for v, ws in ((0.158, (0, 0.010)), (0.143, (0, 0.012)), (0.132, (0, 0.012, 0.022)), (0.121, (0, 0.012, 0.024)), (0.110, (0, 0.011, 0.024)), (0.102, (0, 0.012))):
        pts += [(turn_of(s * w, v), v) for w in ws for s in ((1,) if w == 0 else (-1, 1))]
    # Lips and moustache.
    for w in (0, 0.012, 0.024, 0.034):
        mid = float(moustache(w)[0])
        for v in (mid + 0.0085, mid - 0.0075, 0.068, 0.053, 0.044) if w < 0.03 else (mid + 0.009, mid - 0.006, 0.069, 0.055):
            pts += [(turn_of(s * w, v), v) for s in ((1,) if w == 0 else (-1, 1))]
    # Both sides of the beard's edge, so it stands off the cheek.
    for a in (0.047, 0.062, 0.078, 0.093, 0.105, 0.115):
        for d in (0.0045, -0.0045):
            v = float(beard_edge(a)) + d
            pts += [(turn_of(s * a, v), v) for s in (-1, 1)]
    fixed = np.array(pts, float)
    for v in (0.006, 0.012, 0.022, 0.036, 0.056, 0.080, 0.110, 0.145, 0.188, 0.250):
        for t in np.radians([-118, -96, -80, -66, -53, -41, -28, -14, 0, 14, 28, 41, 53, 66, 80, 96, 118]):
            if abs(t) > 1.6 and v not in (0.006, 0.056, 0.145, 0.250):
                continue
            if np.min(np.hypot((fixed[:, 0] - t) * 0.14, fixed[:, 1] - v)) > 0.0150:
                pts.append((t, v))
    pts = np.array(pts, float)
    tri = Delaunay(pts * [0.14, 1]).simplices
    flat = lambda m: (m[:, 1, 0] - m[:, 0, 0]) * (m[:, 2, 1] - m[:, 0, 1]) - (m[:, 1, 1] - m[:, 0, 1]) * (m[:, 2, 0] - m[:, 0, 0])
    tri = tri[np.abs(flat(pts[tri] * [0.14, 1])) > 1e-6]
    turn = flat(pts[tri]) < 0
    tri[turn] = tri[turn][:, ::-1]
    n = len(pts)
    points = np.vstack([face_at(pts[:, 0], pts[:, 1]), [[0.02, 0.000, 0]]])
    low = np.flatnonzero(pts[:, 1] < 0.0065)
    low = low[np.argsort(pts[low, 0])]
    under = [(n, low[i + 1], low[i]) for i in range(len(low) - 1)]
    g.add("face", from_head(points), np.vstack([tri, under]), rigid("head"), np.vstack([pts, [[0, 0.0]]]), out=inside, role=-1)
    g.grid("neck", tube(neck, 10), throat, role=-1)
    g.both(lambda side: ear(g, side))


EAR_U, EAR_V = 0.010, 0.130


def ear(g, side):
    n = 10
    a = np.linspace(0, 2 * np.pi, n, endpoint=False)
    # An egg, wide above, leaning back; the outer rim folds over the cup.
    wide, tall = 0.036 * (1 + 0.18 * np.sin(a)), 0.047
    at = lambda k, z: np.column_stack([EAR_U + np.cos(a) * wide * k - 0.008 * np.sin(a) * k, EAR_V + np.sin(a) * tall * k, side * (z + 0.020 * -np.cos(a) * k)])
    g.grid("ear", from_head([at(0.66, 0.108), at(1.0, 0.141), at(0.86, 0.152), at(0.52, 0.136)]), rigid("head"), caps=(False, True), out=from_head([EAR_U, EAR_V, side * 0.10]), role=-1)


# ---------------------------------------------------------------- hair
HAIR_U, HAIR_V = -0.008, 0.190


def on_hair(turn, v, off=0.0):
    """A place over the scalp by bearing (degrees), height and distance."""
    a = np.radians(np.asarray(turn, float))
    v, off = np.broadcast_to(np.asarray(v, float), a.shape), np.broadcast_to(np.asarray(off, float), a.shape)
    c, s = np.cos(a), np.sin(a)
    r = np.sqrt(np.clip(1 - ((v - HAIR_V) / 0.300) ** 2, 0.0, 1))
    u, w = np.where(c > 0, 0.170, 0.142), 0.137
    out = unit(np.stack([c / u, 0 * v, s / w], -1))
    return np.stack([HAIR_U + spow(c, 0.94) * u * r, v, spow(s, 0.94) * w * r], -1) + out * off[..., None]


def lock(g, path, width, seed, steps=6, cols=4, high=0.72, ends=(0.60, 0.16), belly=(0.30, 0.66), lined=True):
    """A combed lock with a rounded back that thins out to a point. Lit as one smooth roll."""
    # Most rings go where the lock curls; its root is under the cap.
    fine = spline(path, 49)
    t = np.linspace(0, 1, steps) ** 0.85
    p = np.column_stack([np.interp(t, np.linspace(0, 1, 49), fine[:, i]) for i in range(3)])
    away = unit((p - [HAIR_U, HAIR_V, 0]) * [1, 0.5, 1])
    way = unit(np.gradient(p, axis=0))
    side = np.cross(way, away)
    # The roll follows on from ring to ring, so a lock that turns outwards never flips over.
    for i in range(1, steps):
        side[i] += 0.72 * unit(side[i - 1] - way[i] * (way[i] @ side[i - 1]))
        side[i] = unit(side[i])
    side = unit(side)
    up = np.cross(side, way)
    w = width * np.interp(t, [0, belly[0], belly[1], 0.86, 1], [ends[0], 1, 1.0, 0.74, ends[1]])
    s = np.linspace(-1, 1, cols)
    rings = p[:, None] + side[:, None] * (s[:, None] * w[:, None, None]) + up[:, None] * ((1 - s[:, None] ** 2) * high - 0.10) * w[:, None, None]
    normal = unit(up[:, None] * 0.8 + side[:, None] * s[:, None] * 1.3 + away[:, None] * 0.15)
    turn = lambda q: from_head(q) - from_head(np.zeros(3))
    u, v = np.meshgrid(np.linspace(0, 0.998, cols), t)
    core = np.repeat(rings.mean(1, keepdims=True), cols, 1)
    g.grid("lock", from_head(rings), rigid("head"), closed=False, out=from_head(core - up[:, None] * 0.02).reshape(-1, 3), local=np.column_stack([u.ravel() + np.floor(seed * 100), v.ravel()]), normal=turn(normal).reshape(-1, 3))
    if not lined:
        return
    # Its own dark inner side, so a lifted tip is never a lit shell from below.
    pick = np.arange(2, steps)
    g.grid("under", from_head(p[pick][:, None] + (rings[pick][:, [0, -1]] - p[pick][:, None]) * 0.97), rigid("head"), closed=False, out=from_head(p[pick].repeat(2, 0) + up[pick].repeat(2, 0) * 0.05), normal=-turn(up[pick].repeat(2, 0)), local=np.column_stack([np.tile([0, 1.0], len(pick)), np.repeat(t[pick], 2)]))


# Bearing (0 ahead, positive to his right), height, distance from the scalp; then half width.
LAID = [
    # A short fringe under the peak.
    ([(16, 0.262, 0.000), (8, 0.246, 0.012), (-1, 0.230, 0.018), (-8, 0.216, 0.018), (-4, 0.206, 0.018)], 0.017),
    ([(-4, 0.262, 0.000), (-12, 0.246, 0.012), (-20, 0.232, 0.018), (-27, 0.220, 0.018), (-24, 0.210, 0.018)], 0.018),
]
for q in (1, -1):
    LAID += [([(q * a, v, d) for a, v, d in row], w) for row, w in (
        # The sideburn runs down into the beard.
        ([(56, 0.255, 0.000), (62, 0.222, 0.012), (68, 0.186, 0.010), (70, 0.150, 0.006), (68, 0.104, 0.000)], 0.023),
        ([(66, 0.252, 0.000), (73, 0.224, 0.016), (79, 0.190, 0.014), (79, 0.156, 0.008), (77, 0.112, 0.000)], 0.022),
        # Combed back from the temple over the ear, tips flicked out behind it.
        ([(50, 0.262, 0.000), (68, 0.238, 0.020), (88, 0.216, 0.026), (108, 0.204, 0.031), (124, 0.212, 0.045)], 0.024),
        ([(58, 0.244, 0.004), (76, 0.216, 0.024), (95, 0.192, 0.028), (114, 0.178, 0.033), (130, 0.188, 0.049)], 0.025),
        ([(72, 0.228, 0.006), (90, 0.196, 0.026), (106, 0.168, 0.028), (122, 0.150, 0.033), (137, 0.158, 0.047)], 0.026),
        ([(96, 0.250, 0.000), (112, 0.224, 0.026), (128, 0.206, 0.030), (143, 0.200, 0.036), (154, 0.210, 0.050)], 0.028),
    )]


def curl(turn, high, low, off, flip, width):
    """A lock that swells out below the cap, dips to the neck and flicks its tip up to one side."""
    d = high - low
    return ([(turn, high, 0.0), (turn - 5 * flip, high - d * 0.30, off * 0.85), (turn - 5 * flip, high - d * 0.68, off), (turn + 4 * flip, low + d * 0.04, off + 0.001), (turn + 14 * flip, low + 0.004, off + 0.006), (turn + 20 * flip, low + 0.020, off + 0.012)], width)


LAID += [curl(t, 0.135, low, 0.012, f, 0.033) for t, low, f in ((112, 0.066, 1), (134, 0.046, -1), (158, 0.040, 1), (183, 0.034, 1), (-154, 0.040, -1), (-131, 0.046, 1), (-109, 0.066, -1))]
LAID += [curl(t, 0.180, low, 0.022, f, 0.034) for t, low, f in ((118, 0.112, 1), (140, 0.094, -1), (161, 0.088, 1), (184, 0.092, -1), (-157, 0.086, 1), (-136, 0.096, -1), (-115, 0.112, -1))]
LAID += [curl(t, 0.245, low, 0.026, f, 0.040) for t, low, f in ((156, 0.158, 1), (184, 0.150, -1), (-150, 0.156, 1))]
# These lie open to view from below.
LINED = 21


# Small strands over the large ones: bearing, height, distance; half width.
WISPS = []
for q in (1, -1):
    WISPS += [([(q * a, v, d) for a, v, d in row], w) for row, w in (
        ([(60, 0.252, 0.010), (78, 0.228, 0.030), (97, 0.208, 0.036), (115, 0.200, 0.045), (127, 0.212, 0.060)], 0.012),
        ([(66, 0.232, 0.014), (84, 0.204, 0.032), (102, 0.182, 0.038), (118, 0.170, 0.045), (129, 0.180, 0.060)], 0.012),
        ([(84, 0.214, 0.018), (99, 0.182, 0.032), (113, 0.158, 0.037), (127, 0.142, 0.043), (138, 0.150, 0.056)], 0.013),
        ([(118, 0.170, 0.024), (128, 0.132, 0.034), (140, 0.108, 0.036), (152, 0.098, 0.040), (161, 0.108, 0.051)], 0.014),
    )]


def hair(g):
    inside = from_head([HAIR_U, 0.15, 0])
    if g.lod:
        if g.lod == 1:
            turns = [0, 26, 52, 74, 98, 126, 154, 180, -154, -126, -98, -74, -52, -26]
            low = [0.226, 0.226, 0.212, 0.120, 0.176, 0.064, 0.044, 0.038, 0.044, 0.064, 0.176, 0.120, 0.212, 0.224]
            off = [0.018, 0.018, 0.016, 0.014, 0.036, 0.040, 0.032, 0.030, 0.032, 0.040, 0.036, 0.014, 0.016, 0.018]
            mid = [0.238, 0.238, 0.230, 0.200, 0.212, 0.150, 0.130, 0.130, 0.130, 0.150, 0.212, 0.200, 0.230, 0.236]
        else:
            turns = [0, 38, 66, 98, 140, 180, -140, -98, -66, -38]
            low = [0.226, 0.224, 0.130, 0.100, 0.052, 0.040, 0.052, 0.100, 0.130, 0.224]
            off = [0.018, 0.018, 0.016, 0.026, 0.040, 0.034, 0.040, 0.026, 0.016, 0.018]
            mid = low
        n, t = len(turns), np.radians(turns)
        rows = [on_hair(turns, low, off), on_hair(turns, mid, np.array(off) + 0.010), on_hair(turns, rim_v(t) + 0.010, 0.006)]
        rows = rows if g.lod == 1 else [rows[0], rows[2]]
        g.grid("hair", from_head(rows), rigid("head"), out=inside, local=np.column_stack([np.tile(t, len(rows)), np.repeat(np.linspace(0.1, 0.9, len(rows)), n)]))
        under = np.vstack([from_head(rows[0]), from_head([[-0.015, 0.030, 0]])])
        back = [i for i in range(n) if abs((turns[i] + turns[(i + 1) % n]) / 2) > 80 or turns[i] == 180]
        g.add("under", under, [(i, (i + 1) % n, n) for i in back], rigid("head"), out=from_head([0, 0.34, 0]), normal=np.tile(unit(np.array([0.8, -0.6, 0])), (n + 1, 1)))
        return
    # The dark scalp between the locks, from the hairline up under the cap.
    b = np.array([-66, -40, -14, 14, 40, 66, 84, 108, 136, 164, 196, 224, 252, 276])
    hem = np.interp(np.abs((b + 180.0) % 360 - 180), [0, 45, 66, 84, 108, 130, 180], [0.246, 0.240, 0.200, 0.190, 0.080, 0.050, 0.044])
    rows = [on_hair(b, hem, np.where(np.abs((b + 180) % 360 - 180) > 100, 0.010, 0.0)), on_hair(b, (hem + 0.250) / 2, 0.012), on_hair(b, 0.250, -0.006)]
    g.grid("hair", from_head(rows), rigid("head"), out=inside, local=np.column_stack([np.tile(np.radians(b), 3), np.repeat([0.1, 0.5, 0.9], len(b))]))
    core = np.vstack([from_head(rows[0]), from_head([[0.01, 0.10, 0]])])
    n = len(b)
    g.add("nape", core, [(i, (i + 1) % n, n) for i in range(6, n)], rigid("head"), np.column_stack([np.radians([*b, 180]), [0.1] * n + [0.9]]), out=from_head([0, 0.34, 0]), normal=np.tile(unit(np.array([0.9, 0.4, 0])), (n + 1, 1)))
    # Behind each ear the hair is closed from the cheek out to the curls.
    v = np.array([0.070, 0.120, 0.170, 0.225])
    for q in (1, -1):
        wall = np.stack([np.column_stack([np.full(4, -0.020), v, np.full(4, 0.105 * q)]), on_hair(np.full(4, 103.0 * q), v, [0.010, 0.022, 0.028, 0.022])], 1)
        g.grid("hair", from_head(wall), rigid("head"), closed=False, out=from_head([-0.2, 0.12, 0.13 * q]), local=np.column_stack([np.tile([0.0, 0.5], 4), np.repeat(v * 3, 2)]))
        # Before the ear it closes against the temple, so nothing shows between cheek and curls.
        v = np.array([0.130, 0.160, 0.192, 0.232])
        wall = np.stack([np.column_stack([np.full(4, 0.040), v, np.full(4, 0.108 * q)]), on_hair(np.full(4, 76.0 * q), v, [0.006, 0.014, 0.018, 0.014])], 1)
        g.grid("hair", from_head(wall), rigid("head"), closed=False, out=from_head([-0.2, 0.14, 0.13 * q]), local=np.column_stack([np.tile([0.0, 0.5], 4), np.repeat(v * 3, 2)]))
    for i, (rows, w) in enumerate(LAID):
        lock(g, on_hair(*np.array(rows, float).T), w, 0.01 * i, lined=i < LINED)
    for i, (rows, w) in enumerate(WISPS, len(LAID)):
        lock(g, on_hair(*np.array(rows, float).T), w, 0.01 * i, steps=5, cols=3, high=0.85, lined=False)


# ---------------------------------------------------------------- cap
CAP_U, CAP_TOP = 0.000, 0.382


def rim_v(turn):
    """The edge of the cap: over the brow, down to the back of the head."""
    a = np.degrees(np.abs((np.asarray(turn) + np.pi) % (2 * np.pi) - np.pi))
    return np.interp(a, [0, 40, 70, 100, 140, 180], [0.252, 0.244, 0.228, 0.216, 0.200, 0.192])


def cap_at(turn, k, off=0.0):
    """k runs from the edge (0) to the button (1)."""
    c, s = np.cos(turn), np.sin(turn)
    low = rim_v(turn)
    r = np.sqrt(np.clip(1 - k**2.6, 0, 1)) ** 0.92
    # The front panels stand up straight, the back slopes.
    front = np.where(c > 0, 0.182, 0.180)
    u = CAP_U - 0.010 * np.sin(k * np.pi / 2) * 1.0 + spow(c, 0.92) * (front + off) * r
    swell = 1 + 0.035 * np.sin(np.clip(k * 1.6, 0, 1) * np.pi)
    return np.stack([u * swell, low + (CAP_TOP + off - low) * k, spow(s, 0.96) * (0.156 + off) * r * swell], -1)


def peak(across, along):
    """The peak: across -1 to 1, along 0 at the cap to 1 at its edge. It arches and dips at the sides."""
    a = np.asarray(across, float)
    turn = a * np.radians(62)
    root = cap_at(turn, np.full_like(a, 0.02))
    reach = 0.134 * np.clip(1 - np.abs(a) ** 2.3, 0, 1) ** 0.62
    out = np.stack([np.ones_like(a), 0 * a, 0.26 * a], -1)
    # A deep arch: the sides hang lowest halfway out and come back up into the edge of the cap.
    side = np.abs(a) ** 2 * np.clip(1 - np.abs(a) ** 5, 0, 1) ** 0.8
    drop = 0.016 * np.sin(np.clip(along, 0, 1) * np.pi) * (1 - a * a) + along * (0.010 * (1 - a * a) - 0.060 * side) - 0.002
    q = root + out * (reach * along)[..., None]
    q[..., 1] += drop
    return q


def cap(g):
    inside = from_head([0, 0.22, 0])
    n = [24, 8, 6][g.lod]
    t = np.arange(n) * 2 * np.pi / n
    ks = ([0.0, 0.09, 0.30, 0.54, 0.75, 0.90, 0.98], [0.0, 0.42, 0.80], [0.0, 0.46, 0.84])[g.lod]
    rows = [cap_at(t, np.full(n, k)) for k in ks]
    if g.lod == 0:
        # The edge turns in under the cloth.
        rows = [cap_at(t, np.zeros(n), -0.036) + [0, 0.008, 0]] + rows
        ks = [-0.05, *ks]
    turn = np.tile(t, len(ks))
    g.grid("cap", from_head(rows), rigid("head"), caps=(False, True), out=inside, local=np.column_stack([turn, np.repeat(ks, n)]))
    m = [15, 5, 4][g.lod]
    a = np.sin(np.linspace(-1, 1, m) * np.pi / 2 * 0.86) / np.sin(np.pi / 2 * 0.86)
    along = [0.0, 0.5, 0.94, 1.0] if g.lod == 0 else [0.0, 1.0]
    top = np.array([peak(a, k) for k in along])
    low = top - [0, 0.013, 0]
    if g.lod == 0:
        top[-1, :, 1] -= 0.003
        low[0] -= [0.02, 0, 0]
        low[-1] = top[-1] - [0.001, 0.009, 0]
        # The stiff board inside gives the peak an edge of its own.
        top, along = np.vstack([top, low[-1:]]), [*along, 1.08]
    else:
        low[0, :, 1] -= 0.020
        low[1] = top[1] - [0, 0.003, 0]
    uv = lambda ks: np.column_stack([np.tile(a, len(ks)), np.repeat(ks, m)])
    core = np.array([*top[:-1], top[-2] - [0.05, 0, 0]]) if g.lod == 0 else top
    g.grid("peak", from_head(top), rigid("head"), closed=False, out=from_head(core - [0, 0.05, 0]).reshape(-1, 3), local=uv(along))
    g.grid("lining", from_head(low), rigid("head"), closed=False, out=from_head(low + [0, 0.05, 0]).reshape(-1, 3), local=uv(along[: len(low)]))


# ---------------------------------------------------------------- hoodie
TRUNK = [
    # y, half width, front, back
    (0.612, 0.157, 0.137, -0.126), (0.620, 0.166, 0.146, -0.134), (0.652, 0.167, 0.147, -0.134), (0.662, 0.177, 0.159, -0.143), (0.700, 0.177, 0.158, -0.143), (0.760, 0.167, 0.144, -0.137),
    (0.820, 0.162, 0.134, -0.135), (0.880, 0.163, 0.128, -0.138), (0.930, 0.160, 0.118, -0.136), (0.970, 0.142, 0.102, -0.126), (1.000, 0.110, 0.084, -0.110), (1.020, 0.080, 0.068, -0.090),
]
POWER = 0.88


def trunk_at(turn, y, off=0.0):
    w, f, b = curve(TRUNK, y)
    s, c = np.sin(turn), np.cos(turn)
    mid, half = (f + b) / 2, (f - b) / 2
    return np.stack([mid + spow(c, POWER) * (half + off), y * np.ones_like(turn), spow(s, POWER) * (w + off)], -1)


def front_at(y, z, off=0.0):
    """The cloth in front at a height and distance from the middle."""
    w = curve(TRUNK, y)[0]
    t = np.arcsin(np.clip(np.abs(z) / w, 0, 1) ** (1 / POWER)) * np.sign(z)
    return trunk_at(t, y, off)


def trunk_weights(points):
    return [between("hip", "torso", step(0.620, 0.780, p[1])) for p in points]


def drape(t, y):
    """Cloth sagging over the hem, in metres."""
    low = step(0.80, 0.72, y) * step(0.660, 0.675, y)
    return 0.0065 * np.sin(t * 3 + y * 60) * low + 0.0045 * np.sin(t * 5 - y * 45) * step(0.67, 0.72, y) * step(0.90, 0.84, y)


# The hood lies open round the neck. From the middle of the back round to the throat: foot of the lining,
# inner and outer lip, the roll, its foot, and where it runs into the cloth.
HOOD_S = [0.0, 0.22, 0.42, 0.62, 0.82, 1.0]
HOOD = [
    [(-0.060, 1.010, 0.000), (-0.050, 1.008, 0.040), (-0.014, 1.000, 0.062), (0.040, 0.988, 0.060), (0.086, 0.960, 0.034), (0.108, 0.932, 0.002)],
    [(-0.134, 1.086, 0.000), (-0.116, 1.084, 0.074), (-0.052, 1.074, 0.110), (0.036, 1.044, 0.102), (0.100, 0.998, 0.056), (0.131, 0.944, 0.001)],
    [(-0.162, 1.094, 0.000), (-0.138, 1.091, 0.094), (-0.060, 1.080, 0.133), (0.044, 1.048, 0.122), (0.114, 0.998, 0.074), (0.142, 0.938, 0.003)],
    [(-0.204, 1.044, 0.000), (-0.172, 1.042, 0.114), (-0.074, 1.032, 0.160), (0.056, 1.004, 0.144), (0.130, 0.960, 0.090), (0.150, 0.914, 0.003)],
    [(-0.200, 0.956, 0.000), (-0.172, 0.960, 0.104), (-0.076, 0.966, 0.152), (0.056, 0.958, 0.134), (0.128, 0.928, 0.082), (0.142, 0.898, 0.002)],
    [(-0.128, 0.896, 0.000), (-0.124, 0.908, 0.080), (-0.068, 0.936, 0.134), (0.048, 0.934, 0.116), (0.108, 0.914, 0.070), (0.124, 0.886, 0.001)],
]


def hood_row(k, s):
    p = PchipInterpolator(HOOD_S, PchipInterpolator(range(6), np.array(HOOD), axis=0)(k), axis=0)(np.abs(s))
    return p * np.column_stack([np.ones(len(s)), np.ones(len(s)), np.where(s < 0, -1.0, 1.0)])


def hoodie(g):
    n = [18, 9, 7][g.lod]
    t = np.arange(n) * 2 * np.pi / n + (np.pi / n if g.lod else 0)
    ys = [[0.612, 0.620, 0.652, 0.662, 0.705, 0.765, 0.840, 0.910, 0.960, 1.005], [0.616, 0.690, 0.900, 0.985], [0.616, 0.690, 0.960]][g.lod]
    rows = []
    for y in ys:
        q = trunk_at(t, np.full(n, float(y)), 0.0 if g.lod == 0 else 0.004)
        if g.lod == 0:
            soft = drape(t, y)
            q[:, 0] += soft * np.cos(t)
            q[:, 2] += soft * np.sin(t)
            # The neck of it is cut low in front.
            q[:, 1] -= 0.055 * step(0.90, 1.00, y) * np.clip(np.cos(t), 0, 1)
        rows.append(q)
    g.grid("shirt", rows, trunk_weights, caps=(False, g.lod > 0), out=np.array([0.01, 0.83, 0]), local=np.column_stack([np.tile(t, len(ys)), np.repeat(ys, n)]) if g.lod == 0 else None)
    hold = rigid("torso")
    s = np.linspace(-1, 1, [19, 7, 5][g.lod])
    m = len(s)
    pick = [(0, 1, 2, 2.5, 3.1, 4, 5), (1, 3, 5), (2, 4)][g.lod]
    rows = [hood_row(k, s) for k in pick]
    mid = hood_row(3, s) * 0.5 + hood_row(1, s) * 0.5
    core = np.array([mid - [0, 0.050, 0]] * len(rows))
    if g.lod == 0:
        core[0] = hood_row(0, s) + (hood_row(3, s) - hood_row(0, s)) * [1, 0, 1] - [0, 0.02, 0]
    g.grid("hood", rows, hold, closed=False, out=core.reshape(-1, 3), local=np.column_stack([np.tile(s, len(rows)), np.repeat([k / 5 for k in pick], m)]))
    if g.lod:
        a = np.arange(3) * 2 * np.pi / 3
        g.add("wound", [[np.cos(q) * 0.036 - 0.004, 1.010, np.sin(q) * 0.036] for q in a], [(0, 1, 2)], hold, out=[0, 0.9, 0])
        # The lining closes the hood behind the neck.
        rows = [hood_row(0, s) * [0.8, 1, 0.8], hood_row(pick[0], s)]
        g.grid("lining2", rows, hold, closed=False, out=(np.array(rows) * [2.5, 1, 2.5] - [0, 0.03, 0]).reshape(-1, 3))
        return
    # White shirt in the opening, a ribbed edge round the neck.
    a = np.radians([-180, -140, -100, -66, -33, 0, 33, 66, 100, 140])
    k = np.cos(a)
    rows = [np.column_stack([k * f + x, y - drop * step(-0.2, 1.0, k), np.sin(a) * w]) for f, w, x, y, drop in
            ((0.116, 0.104, 0.000, 0.985, 0.075), (0.098, 0.082, 0.000, 1.004, 0.036), (0.082, 0.070, 0.000, 1.022, 0.036), (0.066, 0.062, 0.000, 1.026, 0.034), (0.058, 0.057, 0.000, 1.004, 0.028))]
    g.grid("tee", rows, hold, out=np.vstack([np.tile([0.0, 0.90, 0.0], (30, 1)), np.tile([0.0, 0.94, 0.0], (20, 1))]), local=np.column_stack([np.tile(a, 5), np.repeat([0.0, 0.50, 0.62, 0.80, 1.0], 10)]))
    # What is left when the head comes off.
    a = np.arange(7) * 2 * np.pi / 7
    g.grid("plug", [np.column_stack([np.cos(a) * r - 0.005, np.full(7, y), np.sin(a) * r]) for r, y in ((0.0380, 1.000), (0.0370, 1.030), (0.0250, 1.062))], hold, caps=(False, True), out=[0, 0.9, 0])
    # The kangaroo pocket stands on the cloth.
    q = np.array([-1.0, -0.95, -0.5, 0, 0.5, 0.95, 1.0])
    ys = [0.666, 0.669, 0.690, 0.722, 0.758, 0.762]
    rows = [[front_at(y, k * POCKET(y), (0.0085 + drape(k * 1.0, y)) if 0 < j < 5 and abs(k) < 0.99 else -0.002) for k in q] for j, y in enumerate(ys)]
    g.grid("pocket", rows, trunk_weights, closed=False, out=np.array([0.0, 0.70, 0]), local=np.column_stack([np.tile(q, 6), np.repeat(ys, 7)]))
    g.both(lambda side: string(g, side))


def POCKET(y):
    """Half width of the pocket: slanted, curved openings above a broad foot."""
    return np.interp(y, [0.666, 0.690, 0.722, 0.762], [0.120, 0.114, 0.094, 0.080])


def string(g, side):
    """A drawstring from its eyelet in the hood down to a knot with a frayed end."""
    hold = trunk_weights
    top = [np.array([0.1390, 0.945, 0.042]), np.array([0.1510, 0.934, 0.042])]
    line = top + [front_at(y, z, o) for y, z, o in ((0.900, 0.042, 0.018), (0.860, 0.041, 0.0085), (0.808, 0.041, 0.0090))]
    g.grid("string", tube([(*(p * [1, 1, side]), 0.0062, 0.0058) for p in line], 4, up=(1, 0, 0), side=side), hold)
    c = [front_at(y, 0.041, o) for y, o in ((0.814, 0.0085), (0.803, 0.0110), (0.788, 0.0095), (0.768, 0.0110))]
    g.grid("knot", tube([(*(p * [1, 1, side]), r, r * 0.9) for p, r in zip(c, (0.0060, 0.0145, 0.0066, 0.0082))], 5, up=(1, 0, 0), side=side), hold, caps=(False, True))
    # Its eyelet: a metal ring in the edge of the hood.
    at = np.array([0.1400, 0.947, 0.0425 * side])
    out = unit(np.array([0.90, 0.10, 0.40 * side]))
    one = unit(np.cross(out, [0, 1, 0]))
    two = np.cross(one, out)
    a = np.arange(6) * 2 * np.pi / 6
    ring = lambda r_, o: at + out * o + np.cos(a)[:, None] * one * r_ + np.sin(a)[:, None] * two * r_
    g.grid("eyelet", [ring(0.0130, -0.002), ring(0.0105, 0.0070)], rigid("torso"), caps=(False, True), out=at - out * 0.02)


# ---------------------------------------------------------------- arms
def wound(g, at, way, r_, hold, long=1.0, deep=0.20, key="wound"):
    """What is left when a limb comes off. It hangs inside the limb by the weights of the cloth around it, so
    no bend brings it out; a cut limb folds away behind it. `deep` is how far it bulges, in radii."""
    n = 7
    a = np.arange(n) * 2 * np.pi / n
    across = unit(np.cross(way, [0.0, 0.1, 1.0]))
    rim = np.column_stack([np.cos(a), np.sin(a)])
    ring = lambda k: at + rim[:, :1] * across * r_ * long * k + rim[:, 1:] * np.cross(way, across) * r_ * k
    fan = [(i, (i + 1) % n, n) for i in range(n)]
    if deep <= 0.4:
        g.shared(key, lambda: g.add("wound", np.vstack([ring(1.0), at + way * r_ * deep]), fan, hold, np.vstack([rim, [[0, 0]]]), out=at - way))
        return
    rows = np.vstack([ring(1.0), ring(0.66) + way * r_ * deep * 0.72, at + way * r_ * deep])
    bands = [t for i in range(n) for t in ((i, (i + 1) % n, (i + 1) % n + n), (i, (i + 1) % n + n, i + n))]
    g.shared(key, lambda: g.add("wound", rows, bands + [(p + n, q + n, 2 * n) for p, q, _ in fan], hold, np.vstack([rim, rim * 0.60, [[0, 0]]]), out=at - way))


def far_wound(g, ring, hold, size, way, key):
    """The same for the far tiers: corners of a ring of the limb itself, drawn in, so it moves inside that ring."""
    n = len(ring)
    pick = list(range(n)) if n < 6 and g.lod == 1 else [0, 1, 3, 4] if g.lod == 1 else [0, 1, 3] if n > 4 else [0, 1, 2]
    mid = ring.mean(0)
    points = mid + (ring[pick] - mid) * size + way
    a = np.arange(len(pick)) * 2 * np.pi / len(pick)
    g.shared(key, lambda: g.add("wound", points, [(0, i, i + 1) for i in range(1, len(pick) - 1)], hold, np.column_stack([np.cos(a), np.sin(a)]), out=mid - np.asarray(way) * 9 - unit(np.asarray(way)) * 0.01))


SLEEVE = [
    # x, y, z, half across, half deep
    (-0.006, 0.956, 0.092, 0.046, 0.064), (-0.010, 0.948, 0.128, 0.061, 0.079), (-0.014, 0.922, 0.166, 0.072, 0.086), (-0.015, 0.896, 0.190, 0.077, 0.089), (-0.015, 0.866, 0.211, 0.081, 0.091), (-0.012, 0.838, 0.229, 0.080, 0.087),
    (-0.008, 0.808, 0.245, 0.086, 0.090), (-0.002, 0.777, 0.260, 0.087, 0.089), (0.005, 0.748, 0.271, 0.078, 0.081), (0.008, 0.732, 0.277, 0.066, 0.069), (0.012, 0.710, 0.283, 0.064, 0.066), (0.016, 0.686, 0.288, 0.059, 0.061), (0.021, 0.703, 0.287, 0.0340, 0.0340),
]


def sleeve(g):
    n = [12, 5, 4][g.lod]

    def one(side):
        k = side_of(side)
        path = SLEEVE if g.lod == 0 else [SLEEVE[i] for i in (1, 4, 8, 11)] if g.lod == 1 else [(-0.006, 0.948, 0.106, 0.053, 0.069), SLEEVE[5], SLEEVE[11]]
        rings = tube(path, n)
        if g.lod == 0:
            # The last ring turns back inside; it leans like the cuff.
            d = unit(np.array(SLEEVE[11][:3]) - np.array(SLEEVE[10][:3]))
            q = rings[11] - np.array(SLEEVE[11][:3])
            rings[12] = np.array(SLEEVE[12][:3]) + (q - np.outer(q @ d, d)) * SLEEVE[12][3] / SLEEVE[11][3]
            a = np.arange(n) * 2 * np.pi / n
            for i, much in ((2, 0.002), (3, 0.003), (4, 0.004), (5, 0.005), (6, 0.005), (7, 0.005), (8, 0.003)):
                rings[i] += (much * np.sin(a * 2 + i * 2.4))[:, None] * unit(rings[i] - np.array(path[i][:3]))
        elbow, wrist, shoulder = J["foreArm" + k], J["hand" + k], J["arm" + k]
        bend = unit(unit(wrist - elbow) + unit(elbow - shoulder))

        def hold(points):
            out = []
            for p in points:
                t = max(step(0.095, 0.205, abs(p[2]) + 0.30 * (0.97 - p[1])), step(0.84, 0.80, p[1]))
                e = step(-0.052, 0.052, (p - elbow) @ bend)
                out.append(between("torso", "arm" + k, t) if t < 0.999 else between("arm" + k, "foreArm" + k, e))
            return out

        mirror = np.array([1, 1, side])
        # A cut arm folds away behind this round of flesh (viewTraits shoulderCut).
        out = unit(np.array([0.0, -0.05, 1.0])) * mirror
        if g.lod:
            near = rings[0] * mirror
            far_wound(g, near, hold(near.mean(0)[None])[0], 0.66, unit((rings[1] - rings[0]).mean(0) * mirror) * 0.016, "shoulder")
            far_wound(g, rings[1] * mirror, hold(rings[1].mean(0)[None] * mirror)[0], 0.72, bend * 0.002, "elbow")
        else:
            at = np.array([-0.010, 0.948, 0.1290]) * mirror
            wound(g, at, out, 0.050, hold([at + [0, -0.004, 0.006 * side]])[0], 1.05, 0.90, "shoulder")
            # It leans on the bend a little more than its own place in the cloth, so it fronts the folded sleeve.
            wound(g, elbow - bend * 0.004, bend, 0.055, hold([elbow - bend * 0.028])[0])
            wound(g, WRIST * mirror - HAND_D * mirror * 0.019, HAND_D * mirror, 0.0350, rigid("foreArm" + k), 1.0, 0.30)
        m = len(rings)
        if g.lod:
            g.shared("cuff", lambda: g.add("under", rings[-1] * mirror, [(0, i, i + 1) for i in range(1, n - 1)], rigid("foreArm" + k), out=rings[-1].mean(0) * mirror - HAND_D * mirror))
        around = np.column_stack([np.tile(np.arange(n) / n, m), np.repeat(np.arange(m) / (m - 1), n)])
        g.grid("sleeve", rings * [1, 1, side], hold, caps=(False, False), local=around)

    g.both(one)


# The right hand: the way the fingers point, the way the thumb points, and the back of the hand.
HAND_D, HAND_T = unit(np.array([0.17, -0.98, 0.07])), np.array([0.62, 0.0, -0.78])
HAND_T = unit(HAND_T - HAND_D * (HAND_D @ HAND_T))
HAND_B = np.cross(HAND_T, HAND_D) * -1
WRIST = np.array([0.024, 0.680, 0.289])
HAND = 1.04


def hand_at(t, a=0.0, o=0.0):
    return WRIST + (HAND_D * t + HAND_T * a + HAND_B * o) * HAND


def hands(g):
    def one(side):
        k = side_of(side)
        mirror = np.array([1, 1, side])
        hold = rigid("hand" + k)
        cuff = lambda points: [between("foreArm" + k, "hand" + k, step(-0.012, 0.014, (p * mirror - WRIST) @ HAND_D)) for p in points]
        if g.lod:
            path = [(*hand_at(-0.034), 0.038, 0.038), (*hand_at(0.066), 0.027, 0.057), (*hand_at(0.166, -0.002, -0.034), 0.017, 0.040)]
            g.grid("hand", tube(path, 4 if g.lod == 1 else 3, up=HAND_T) * mirror, cuff, caps=(False, True), role=-1)
            far_wound(g, tube(path, 4, up=HAND_T)[0] * mirror, rigid("foreArm" + k), 0.54, HAND_D * mirror * 0.032, "wrist")
            if g.lod == 1:
                g.grid("hand", tube([(*hand_at(0.006, 0.022), 0.030, 0.030), (*hand_at(0.074, 0.100, -0.018), 0.018, 0.019)], 3, up=HAND_B) * mirror, hold, caps=(False, True), role=-1)
            return
        path = [(*hand_at(-0.034), 0.0370, 0.0390), (*hand_at(0.000), 0.0360, 0.0400), (*hand_at(0.026, 0.003), 0.0350, 0.0480), (*hand_at(0.054, 0.001, 0.001), 0.0275, 0.0540), (*hand_at(0.074, -0.001, 0.001), 0.0195, 0.0520), (*hand_at(0.087, -0.001, 0.000), 0.0110, 0.0450)]
        g.grid("hand", tube(path, 9, up=HAND_T) * mirror, cuff, caps=(False, True), role=-1)
        for i, (a, long, fan) in enumerate(((0.0375, 0.98, 0.20), (0.0130, 1.10, 0.05), (-0.0125, 1.05, -0.08), (-0.0365, 0.86, -0.24))):
            way = unit(HAND_D + HAND_T * fan)
            at, ang, p = hand_at(0.050, a * 0.98, 0.0055), 0.04, []
            r_ = 0.0172 - 0.0018 * (i == 3)
            for length, turn, w in ((0.0, 0.0, 0.94), (0.044, 0.22, 1.05), (0.034, 0.34, 1.0), (0.026, 0.26, 0.95), (0.013, 0.12, 0.62)):
                ang += turn * (1 + 0.14 * i)
                at = at + (way * np.cos(ang) - HAND_B * np.sin(ang)) * length * long * HAND
                p.append((*at, r_ * w * HAND, r_ * w * HAND))
            g.shared("finger", lambda: g.grid("finger", tube(p, 6, up=HAND_B) * mirror, hold, caps=(False, True), role=-1, local=np.vstack([np.column_stack([np.tile(np.arange(6) / 6, 5), np.repeat([0, 0.38, 0.66, 0.88, 1.0], 6)]), [[0, 1]]])))
        p = [(*hand_at(0.004, 0.012, -0.004), 0.0240, 0.0260), (*hand_at(0.026, 0.046, -0.009), 0.0235, 0.0240), (*hand_at(0.044, 0.076, -0.014), 0.0195, 0.0200), (*hand_at(0.062, 0.102, -0.020), 0.0195, 0.0185), (*hand_at(0.072, 0.117, -0.024), 0.0120, 0.0110)]
        g.grid("finger", tube(p, 6, up=HAND_B) * mirror, hold, caps=(False, True), role=-1, local=np.vstack([np.column_stack([np.tile(np.arange(6) / 6 + 2, 5), np.repeat(np.arange(5) / 4, 6)]), [[2, 1]]]))

    g.both(one)


# ---------------------------------------------------------------- legs
LEG = [
    # y, x, z, half across, half deep. Below the knee the cloth lies in three soft rolls over the shoe.
    (0.640, 0.004, 0.078, 0.070, 0.104), (0.590, 0.006, 0.087, 0.085, 0.114), (0.540, 0.006, 0.089, 0.0830, 0.108), (0.485, 0.004, 0.092, 0.0815, 0.100), (0.435, 0.000, 0.097, 0.0810, 0.096),
    (0.400, -0.003, 0.101, 0.0820, 0.095), (0.374, -0.006, 0.104, 0.0870, 0.100), (0.346, -0.008, 0.107, 0.0880, 0.101), (0.322, -0.011, 0.109, 0.0835, 0.095),
    (0.300, -0.012, 0.111, 0.0920, 0.104), (0.274, -0.013, 0.113, 0.0930, 0.105), (0.253, -0.013, 0.115, 0.0870, 0.098),
    (0.235, -0.012, 0.117, 0.0955, 0.107), (0.211, -0.011, 0.118, 0.0960, 0.106), (0.193, -0.010, 0.119, 0.0840, 0.094), (0.166, -0.008, 0.121, 0.0790, 0.089), (0.202, -0.012, 0.121, 0.0400, 0.044),
]
VALLEYS = (0.400, 0.322, 0.253, 0.193)


def leg_weights(p, k):
    if p[1] > 0.46:
        return between("hip", "leg" + k, step(0.630, 0.510, p[1]))
    if p[1] > 0.27:
        return between("leg" + k, "shin" + k, step(0.448, 0.316, p[1]))
    return between("shin" + k, "foot" + k, 0.40 * step(0.26, 0.17, p[1]))


def bunch(t, y):
    """The rolls of cloth run round the leg aslant and swell to one side: outwards, and up."""
    low = step(0.45, 0.37, y) * step(0.180, 0.205, y)
    return low * 0.0045 * np.sin(t * 2 + y * 40) + 0.0030 * np.sin(t * 3 + y * 30) * step(0.60, 0.52, y) * step(0.40, 0.46, y), low * 0.0085 * np.sin(t + 0.8 + y * 22)


def legs(g):
    n = [12, 6, 5][g.lod]
    t = np.arange(n) * 2 * np.pi / n
    ring = lambda y, x, z, w, d: np.column_stack([x + spow(np.cos(t), 0.92) * d, np.full(n, y), z + spow(np.sin(t), 0.92) * w])

    def one(side):
        k = side_of(side)
        mirror = np.array([1, 1, side])
        hold = lambda points: [leg_weights(p, k) for p in points]
        rows = [LEG[i] for i in ([*range(17)], (0, 5, 10, 15), (0, 5, 15))[g.lod]]
        rings = [ring(*q) for q in rows]
        if g.lod == 0:
            for q, row in zip(rings[:-1], rows):
                swell, rise = bunch(t, row[0])
                q[:, [0, 2]] += swell[:, None] * np.column_stack([np.cos(t), np.sin(t)])
                q[:, 1] += rise
                # The cloth hangs lower over the heel and rides up on the tongue.
                q[:, 1] += 0.012 * np.cos(t) * step(0.26, 0.17, row[0])
        for q in rings:
            q[:, 2] = np.maximum(q[:, 2], 0.004)
        axis = np.repeat([[q[1], q[0], q[2]] for q in rows], n, 0) * mirror
        if g.lod == 0:
            axis[-n:, 1] = 0.30
        g.grid("leg", np.array(rings) * mirror, hold, out=axis, local=np.column_stack([np.tile(t, len(rows)), np.repeat([q[0] for q in rows[:-1]] + [0.10], n)]) if g.lod == 0 else None)
        if g.lod:
            down = np.array([0.0, -1.0, 0.0])
            # Tilted out of the hip, so it also shows from the side and from behind.
            turn = np.arange(6)[:, None] * np.pi / 3
            stump = np.array([0.052, 0.580, 0.098]) + 0.033 * (np.cos(turn) * [1.0, 0.0, 0.0] + np.sin(turn) * [0.0, 0.8, 0.6])
            far_wound(g, stump * mirror, [("hip", 0.70), ("leg" + k, 0.30)], 1.0, np.array([0.0, -0.6, 0.8]) * mirror * 0.006, "thigh")
            far_wound(g, rings[1] * mirror, leg_weights([0, LEG[5][0], 0], k), 0.66, down * 0.004, "knee")
        for y, reach, name in () if g.lod else ((0.588, 0.90, "thigh"), (0.412, 0.88, "wound")):
            outer = np.array(rows[:-1])[::-1]
            x, z, w, d = (float(np.interp(y, outer[:, 0], outer[:, i])) for i in (1, 2, 3, 4))
            span = [q[0] for q in rows]
            i = next(i for i in range(len(span)) if span[i + 1] < y)
            # The weights of the cloth at this height: between the rings the cloth runs straight.
            share = (span[i] - y) / (span[i] - span[i + 1])
            hold_ = {}
            for row, much in ((span[i], 1 - share), (span[i + 1], share)):
                for n_, w_ in leg_weights([0, row, 0], k):
                    hold_[n_] = hold_.get(n_, 0) + w_ * much
            wound(g, np.array([x, y, z]) * mirror, np.array([0.0, -1.0, 0.0]), w * reach, [(n_, round(w_, 4)) for n_, w_ in hold_.items()], d / w, 0.36, name)

    g.both(one)
    # Seat and fly between them.
    m = [12, 4, 4][g.lod]
    t = np.pi / 4 * (g.lod > 0) + np.arange(m) * 2 * np.pi / m
    seat = [(0.655, 0.146, 0.122, -0.112), (0.600, 0.160, 0.118, -0.106), (0.555, 0.120, 0.106, -0.094), (0.520, 0.060, 0.062, -0.060)]
    seat = seat if g.lod == 0 else [seat[0], seat[2]]
    rows = [np.column_stack([(f + b) / 2 + spow(np.cos(t), 0.9) * (f - b) / 2, np.full(m, y), spow(np.sin(t), 0.9) * w]) for y, w, f, b in seat]

    def hold(points):
        out = []
        for p in points:
            low, right = float(step(0.62, 0.53, p[1])) * (0.55 + (0.35 if g.lod == 0 else 0.0) * float(step(0.03, 0.10, abs(p[2])))), float(step(-0.06, 0.06, p[2]))
            out.append([(q, round(w, 4)) for q, w in (("hip", 1 - low), ("legR", low * right), ("legL", low * (1 - right))) if w > 1e-3])
        return out

    g.grid("seat", rows, hold, caps=(False, True), out=np.array([0.0, 0.62, 0]))


YAW = 0.27
HEEL, TOE = -0.112, 0.206
SOLE = 0.052


def shoe_point(a, h, w, side=1):
    """Along the shoe, up, across towards the outside."""
    c = J["footR"]
    return np.stack([c[0] + a * np.cos(YAW) - w * np.sin(YAW), np.asarray(h, float) + 0 * a, (c[2] - 0.006 + a * np.sin(YAW) + w * np.cos(YAW)) * side], -1)


def shoe_ring(t, y, heel, toe, half, slope=0.0, side=1):
    s, co = spow(np.sin(t), 0.78), spow(np.cos(t), 0.80)
    a = (toe + heel) / 2 + co * (toe - heel) / 2
    along = np.clip((a - HEEL) / (TOE - HEEL), 0, 1)
    w = s * half * (0.84 + 0.22 * step(0.25, 0.80, along) - 0.05 * np.exp(-(((along - 0.42) / 0.16) ** 2)))
    return shoe_point(a, y + slope * along, w, side)


# Height and how far forward the top of the shoe reaches there.
FRONT = ((0.106, 0.158), (0.124, 0.126), (0.142, 0.103), (0.162, 0.080), (0.184, 0.060), (0.205, 0.050))


def shoes(g):
    n = [14, 6, 4][g.lod]
    t = np.arange(n) * 2 * np.pi / n + (np.pi / 4 if g.lod == 2 else 0)

    def one(side):
        k = side_of(side)
        ring = lambda *q: shoe_ring(t, *q, side=side)
        at = lambda a, h, w: shoe_point(np.array(float(a)), float(h), np.array(float(w)), side)
        core = at(0.03, 0.05, 0)
        foot = rigid("foot" + k)
        if g.lod:
            if g.lod == 1:
                rows = [ring(0.0, HEEL, TOE, 0.082), ring(0.052, HEEL, TOE, 0.083), ring(0.104, HEEL + 0.004, 0.160, 0.074), ring(0.180, -0.086, 0.062, 0.054)]
            else:
                rows = [ring(0.0, HEEL - 0.015, TOE + 0.020, 0.104), ring(0.078, HEEL - 0.012, TOE + 0.005, 0.098), ring(0.170, HEEL + 0.004, 0.085, 0.074)]
            g.grid("upper", rows, foot, caps=(g.lod == 1, g.lod == 1), out=core)
            return
        # A thick lugged sole; its bumper climbs over the toes.
        lift = 0.010 * step(0.3, 0.95, np.cos(t))
        rows = [ring(0.0, HEEL + 0.002, TOE - 0.007, 0.082), ring(0.034, HEEL - 0.003, TOE + 0.002, 0.086), ring(SOLE, HEEL + 0.001, TOE - 0.004, 0.0825), ring(SOLE + 0.002, HEEL + 0.009, TOE - 0.014, 0.0750)]
        for i in (1, 2, 3):
            rows[i][:, 1] += lift
        g.grid("sole", rows, foot, caps=(True, False), out=core)
        # A low heel with a hollow above it, then the sock, which goes up into the trousers with the shin.
        upper = [ring(SOLE - 0.006, HEEL + 0.010, TOE - 0.014, 0.0750), ring(0.082, HEEL + 0.003, TOE - 0.012, 0.0775), ring(0.106, HEEL + 0.003, TOE - 0.034, 0.0715), ring(0.112, HEEL + 0.008, 0.136, 0.0655, 0.018),
                 ring(0.126, HEEL + 0.013, 0.092, 0.0590, 0.044), ring(0.140, HEEL + 0.010, 0.056, 0.0570, 0.084), ring(0.236, HEEL + 0.052, 0.034, 0.0460)]
        ankle = lambda points: [between("foot" + k, "shin" + k, step(0.145, 0.205, p[1])) for p in points]
        g.grid("upper", upper, ankle, out=np.vstack([np.tile(at(0.03, 0.08, 0), (n * 5, 1)), np.tile(at(-0.02, 0.12, 0), (n, 1)), np.tile(at(-0.02, 0.20, 0), (n, 1))]), local=np.column_stack([np.tile(t, 7), np.repeat(np.arange(7.0), n)]))
        front = lambda h: np.interp(h, [q[0] for q in FRONT], [q[1] for q in FRONT])
        # The padded tongue stands up under the trousers.
        rows = [[at(x - 0.014 * q * q, h - 0.005 * q * q, q * w) for q in (-1, -0.5, 0, 0.5, 1)] for x, h, w in ((0.142, 0.121, 0.030), (0.076, 0.186, 0.038), (0.066, 0.212, 0.037), (0.048, 0.214, 0.034))]
        g.grid("tongue", rows, foot, closed=False, out=np.tile(at(0.0, 0.10, 0), (20, 1)), local=np.column_stack([np.tile([-1, -0.5, 0, 0.5, 1], 4), np.repeat([0, 0.75, 0.96, 1.0], 5)]))
        # Round laces cross over it from eyelet to eyelet.
        cord = 0.0082
        for i, h in enumerate((0.124, 0.143, 0.162)):
            for q in (-1, 1):
                w, up = 0.041, h + 0.020
                path = [(*at(front(h) - 0.003, h, -q * w), cord * 0.85, cord * 0.85), (*at(front(h) + 0.012, h + 0.007, -q * w * 0.45), cord, cord), (*at(front(up) + 0.010, up + 0.002, q * w * 0.45), cord, cord), (*at(front(up) - 0.004, up, q * w), cord * 0.85, cord * 0.85)]
                g.shared("lace", lambda: g.grid("lace", tube(path, 3, up=(0.4, 1, 0)), foot))

    g.both(one)


class Kit(Body):
    def __init__(self, lod):
        super().__init__(lod)
        self.first = {}

    def shared(self, key, build):
        """Pieces of one key take the paint of the first one."""
        start = len(self.f)
        build()
        if key in self.first:
            if not (self.pair and self.pair[0]):
                self.twin[start:] = list(range(self.first[key], self.first[key] + len(self.f) - start))
        else:
            self.first[key] = start


def sculpt(lod):
    g = Kit(lod)
    head(g)
    hair(g)
    cap(g)
    hoodie(g)
    sleeve(g)
    hands(g)
    legs(g)
    shoes(g)
    g.v, g.f, g.part, g.local, g.role = np.array(g.v), np.array(g.f), np.array(g.part), np.array(g.local), np.array(g.role)
    g.twin, g.flip = np.array(g.twin), np.array(g.flip)
    g.n = normals(g)
    return g


def normals(g):
    """Smooth over each sheet; pieces that meet (sleeve and shoulder, finger and palm) share theirs there."""
    n, f = np.zeros_like(g.v), g.f
    face = np.cross(g.v[f[:, 1]] - g.v[f[:, 0]], g.v[f[:, 2]] - g.v[f[:, 0]])
    for k in range(3):
        np.add.at(n, f[:, k], face)
    n = unit(n)
    own = np.array(g.n)
    mix = np.where((g.part == "lock")[:, None], unit(own + 0.35 * n), own)
    n = np.where(np.isfinite(own), mix, n)
    old = n.copy()
    for one, two, reach in (("shirt", "sleeve", 0.080), ("sleeve", "shirt", 0.080), ("leg", "seat", 0.05), ("seat", "leg", 0.05), ("finger", "hand", 0.040)):
        a, b = np.flatnonzero(g.part == one), np.flatnonzero(g.part == two)
        if not len(a) or not len(b):
            continue
        far, i = cKDTree(g.v[b]).query(g.v[a], k=3)
        other = unit(old[b][i].mean(1))
        # The inside of a hanging sleeve faces the trunk: only the shoulder is one cloth.
        share = (0.85 if one == "finger" else 0.5) * step(reach, 0.015, far[:, 0]) * step(0.0, 0.5, (old[a] * other).sum(1))
        n[a] = unit(old[a] * (1 - share[:, None]) + other * share[:, None])
    return n


if __name__ == "__main__":
    for lod in range(3):
        b = sculpt(lod)
        names, count = np.unique(b.part[b.f[:, 0]], return_counts=True)
        print(lod, len(b.f), dict(zip(names.tolist(), count.tolist())), b.v.min(0).round(3), b.v.max(0).round(3))
