"""The little brother, authored from nothing on the rest joints of his rig: school cap with a star, curls,
open zip jacket with striped sleeves, blue school bag, cargo shorts and laced high-tops.

The head is drawn in its own frame (forward, up, side from the neck joint) and tipped up by TILT, as the
rig carries it. Limbs, pockets and shoes are built for the right side and repeated on the left, which
shares their paint. `sculpt(lod)` returns the Body.
"""

import json
from pathlib import Path
import sys

import numpy as np
from scipy.spatial import Delaunay, cKDTree

ROOT = Path(__file__).resolve().parents[2]
sys.path.insert(0, str(ROOT / "tools/blender/figures"))
from authored import Body, between, curve, rigid, side_of, spline, spow, step, tube, unit  # noqa: E402

RIG = json.loads((ROOT / ".cache/assets/figures/brother.lod0.json").read_text())["bones"]
NAMES = [b["name"] for b in RIG]
J = {b["name"]: np.array(b["point"], float) for b in RIG}
TILT = 0.50
NECK = J["head"]
C, S = np.cos(TILT), np.sin(TILT)
# Eyes and mouth in the head frame: height, half spacing, half sizes. The living-face shader draws its lids here.
EYE_V, EYE_W, EYE_RW, EYE_RV = 0.137, 0.0545, 0.0305, 0.0300
MOUTH_V, MOUTH_W = 0.067, 0.030


def from_head(q):
    q = np.asarray(q, float)
    return np.stack([NECK[0] + q[..., 0] * C - q[..., 1] * S, NECK[1] + q[..., 0] * S + q[..., 1] * C, q[..., 2]], -1)


def to_head(p):
    x, y = p[..., 0] - NECK[0], p[..., 1] - NECK[1]
    return np.stack([x * C + y * S, -x * S + y * C, p[..., 2]], -1)


# ---------------------------------------------------------------- head
FACE = [
    # height, half width, front, back
    (0.027, 0.032, 0.100, -0.050), (0.033, 0.056, 0.125, -0.070), (0.044, 0.079, 0.142, -0.085), (0.060, 0.102, 0.153, -0.095), (0.084, 0.121, 0.159, -0.105),
    (0.112, 0.130, 0.160, -0.115), (0.145, 0.129, 0.158, -0.120), (0.185, 0.125, 0.156, -0.122), (0.230, 0.118, 0.150, -0.120), (0.280, 0.100, 0.135, -0.110),
]


def eye_r(w, v):
    return np.hypot((np.abs(w) - EYE_W) / EYE_RW, (v - EYE_V) / EYE_RV)


def smile(w):
    """Height of the closed lips."""
    q = np.asarray(w) / MOUTH_W
    return MOUTH_V - 0.004 + 0.0075 * q**2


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
    # A round button nose.
    lift = 0.0290 * np.exp(-((a / 0.0205) ** 2.5) - (np.abs(v - 0.0960) / 0.0175) ** 2.4) + 0.006 * bump(0, 0.120, 0.011, 0.018) + 0.006 * bump(0.0145, 0.092, 0.008, 0.007)
    lift -= 0.006 * np.exp(-((e / 1.25) ** 4))
    lift += 0.010 * np.sqrt(np.clip(1 - (e / 1.0) ** 2, 0, 1))
    lift += 0.004 * bump(0.052, 0.186, 0.030, 0.010)
    lift += 0.009 * bump(0.078, 0.082, 0.030, 0.024)
    line = v - smile(w)
    lips = np.exp(-((a / (MOUTH_W * 0.72)) ** 4))
    lift += 0.0030 * lips * (np.exp(-(((line - 0.005) / 0.005) ** 2)) + 1.2 * np.exp(-(((line + 0.006) / 0.006) ** 2)))
    lift -= 0.004 * bump(MOUTH_W, MOUTH_V + 0.005, 0.007, 0.007)
    lift += 0.006 * bump(0, 0.047, 0.022, 0.009)
    # The jaw climbs from the chin to the ear.
    jaw = 0.028 * step(0.62, -0.25, c) * step(0.115, 0.028, v)
    return np.stack([u + lift * ahead, v + jaw, w], -1)


def turn_of(w, v):
    w0 = curve(FACE, v)[0]
    return np.arcsin(np.clip(spow(np.clip(w / w0, -1, 1), 1 / 0.92), -1, 1))


def throat(points):
    """The neck stands in the collar: its foot belongs to the chest."""
    return [between("torso", "head", step(0.800, 0.876, p[1])) for p in points]


def head(g):
    inside = from_head([0.02, 0.12, 0])
    neck = [(-0.006, 0.735, 0, 0.060, 0.056), (-0.004, 0.785, 0, 0.051, 0.049), (0.000, 0.812, 0, 0.043, 0.043), (0.005, 0.838, 0, 0.041, 0.041), (0.014, 0.868, 0, 0.043, 0.043), (0.030, 0.920, 0, 0.044, 0.044)]
    if g.lod:
        turns = np.radians([-112, -66, -26, 0, 26, 66, 112] if g.lod == 1 else [-100, -45, 45, 100])
        vs = [0.026, 0.056, 0.098, 0.235] if g.lod == 1 else [0.026, 0.076, 0.235]
        g.grid("face", from_head([face_at(turns, np.full(len(turns), v)) for v in vs]), rigid("head"), closed=False, out=inside, role=-1)
        g.grid("neck", tube([neck[1], (0.010, 0.895, 0, 0.040, 0.040)], 5 if g.lod == 1 else 4), throat, role=-1)
        if g.lod == 1:
            g.both(lambda side: g.add("ear", from_head(np.array([[0.024, 0.124, side * 0.128], [-0.030, 0.130, side * 0.160], [-0.026, 0.066, side * 0.150], [0.014, 0.056, side * 0.120]])), [(0, 1, 2), (0, 2, 3)], rigid("head"), out=from_head([-0.05, 0.10, side * 0.10]), role=-1))
        return
    pts = []
    ring = lambda n: np.linspace(0, 2 * np.pi, n, endpoint=False)
    for side in (-1, 1):
        for n, k in ((1, 0.0), (6, 0.6), (12, 1.02), (12, 1.30)):
            pts += [(turn_of(side * (EYE_W + np.cos(a) * EYE_RW * k), EYE_V + np.sin(a) * EYE_RV * k), EYE_V + np.sin(a) * EYE_RV * k) for a in ring(n)]
    for v, ws in ((0.132, (0, 0.009)), (0.116, (0, 0.011)), (0.106, (0, 0.010, 0.019)), (0.096, (0, 0.010, 0.021)), (0.087, (0, 0.010, 0.021)), (0.080, (0, 0.011))):
        pts += [(turn_of(s * w, v), v) for w in ws for s in ((1,) if w == 0 else (-1, 1))]
    for w in (0, 0.010, 0.021, 0.031):
        for d in (0.010, 0.004, 0.0, -0.006, -0.013) if w < 0.03 else (0.0,):
            pts += [(turn_of(s * w, smile(s * w) + d), float(smile(s * w) + d)) for s in ((1,) if w == 0 else (-1, 1))]
    fixed = np.array(pts, float)
    for v in (0.027, 0.033, 0.042, 0.053, 0.066, 0.084, 0.110, 0.140, 0.172, 0.200, 0.244):
        for t in np.radians([-118, -96, -80, -66, -53, -41, -28, -14, 0, 14, 28, 41, 53, 66, 80, 96, 118]):
            if abs(t) > 1.6 and v not in (0.027, 0.066, 0.140, 0.244):
                continue
            if np.min(np.hypot((fixed[:, 0] - t) * 0.14, fixed[:, 1] - v)) > 0.0145:
                pts.append((t, v))
    pts = np.array(pts, float)
    tri = Delaunay(pts * [0.14, 1]).simplices
    flat = lambda m: (m[:, 1, 0] - m[:, 0, 0]) * (m[:, 2, 1] - m[:, 0, 1]) - (m[:, 1, 1] - m[:, 0, 1]) * (m[:, 2, 0] - m[:, 0, 0])
    tri = tri[np.abs(flat(pts[tri] * [0.14, 1])) > 1e-6]
    turn = flat(pts[tri]) < 0
    tri[turn] = tri[turn][:, ::-1]
    n = len(pts)
    points = np.vstack([face_at(pts[:, 0], pts[:, 1]), [[0.02, 0.020, 0]]])
    low = np.flatnonzero(pts[:, 1] < 0.028)
    low = low[np.argsort(pts[low, 0])]
    under = [(n, low[i + 1], low[i]) for i in range(len(low) - 1)]
    g.add("face", from_head(points), np.vstack([tri, under]), rigid("head"), np.vstack([pts, [[0, 0.0]]]), out=inside, role=-1)
    g.grid("neck", tube(neck, 10), throat, role=-1)
    g.both(lambda side: ear(g, side))


EAR_U, EAR_V = 0.016, 0.098


def ear(g, side):
    n = 8
    a = np.linspace(0, 2 * np.pi, n, endpoint=False)
    # An egg, wide above, leaning back; the outer rim folds over the cup.
    wide, tall = 0.031 * (1 + 0.18 * np.sin(a)), 0.040
    at = lambda k, z: np.column_stack([EAR_U + np.cos(a) * wide * k - 0.008 * np.sin(a) * k, EAR_V + np.sin(a) * tall * k, side * (z + 0.020 * -np.cos(a) * k)])
    g.grid("ear", from_head([at(0.62, 0.106), at(1.0, 0.139), at(0.82, 0.148), at(0.50, 0.132)]), rigid("head"), caps=(False, True), out=from_head([EAR_U, EAR_V, side * 0.10]), role=-1)


# ---------------------------------------------------------------- hair
HAIR_U, HAIR_V = -0.008, 0.180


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
    # The fringe falls out from under the peak, most of it over his left brow.
    ([(-2, 0.250, 0.000), (-12, 0.222, 0.016), (-22, 0.200, 0.024), (-27, 0.186, 0.023), (-22, 0.175, 0.022)], 0.026),
    ([(-20, 0.250, 0.000), (-31, 0.222, 0.018), (-41, 0.200, 0.024), (-46, 0.185, 0.024), (-41, 0.174, 0.023)], 0.024),
    ([(-38, 0.245, 0.000), (-50, 0.215, 0.018), (-60, 0.184, 0.022), (-66, 0.160, 0.024), (-62, 0.142, 0.026)], 0.023),
    ([(12, 0.250, 0.000), (6, 0.224, 0.018), (-3, 0.198, 0.026), (-9, 0.176, 0.026), (-4, 0.160, 0.024)], 0.018),
    ([(4, 0.250, 0.000), (16, 0.228, 0.018), (29, 0.208, 0.022), (42, 0.194, 0.024), (55, 0.190, 0.032)], 0.021),
    ([(24, 0.245, 0.000), (38, 0.222, 0.018), (53, 0.197, 0.022), (66, 0.172, 0.024), (77, 0.166, 0.036)], 0.023),
    # Over and in front of the ears, tips curling forward or up.
    ([(58, 0.225, 0.000), (67, 0.192, 0.018), (71, 0.155, 0.020), (68, 0.118, 0.016), (61, 0.090, 0.018)], 0.024),
    ([(74, 0.220, 0.000), (83, 0.188, 0.028), (81, 0.154, 0.036), (72, 0.132, 0.032), (61, 0.128, 0.034)], 0.033),
    ([(84, 0.215, 0.000), (94, 0.190, 0.032), (101, 0.160, 0.042), (109, 0.146, 0.048), (117, 0.156, 0.060)], 0.035),
    ([(-56, 0.225, 0.000), (-68, 0.192, 0.018), (-73, 0.155, 0.020), (-69, 0.120, 0.016), (-62, 0.094, 0.018)], 0.024),
    ([(-72, 0.220, 0.000), (-84, 0.190, 0.028), (-82, 0.156, 0.036), (-74, 0.134, 0.034), (-63, 0.132, 0.036)], 0.033),
    ([(-86, 0.215, 0.000), (-96, 0.190, 0.032), (-102, 0.162, 0.042), (-110, 0.148, 0.048), (-118, 0.158, 0.060)], 0.035),
]


def curl(turn, high, low, off, flip, width):
    """A lock that swells out below the cap, dips to the neck and flicks its tip up to one side."""
    d = high - low
    return ([(turn, high, 0.0), (turn - 5 * flip, high - d * 0.30, off * 0.85), (turn - 5 * flip, high - d * 0.68, off), (turn + 3 * flip, low + d * 0.04, off + 0.001), (turn + 12 * flip, low + 0.004, off + 0.004), (turn + 17 * flip, low + 0.022, off + 0.006)], width)


LAID += [curl(t, 0.130, low, 0.022, f, 0.040) for t, low, f in ((110, 0.052, 1), (134, 0.034, -1), (158, 0.040, 1), (183, 0.028, 1), (-154, 0.040, -1), (-131, 0.032, 1), (-109, 0.052, -1))]
LAID += [curl(t, 0.165, low, 0.040, f, 0.041) for t, low, f in ((100, 0.108, 1), (123, 0.088, -1), (146, 0.080, 1), (171, 0.086, -1), (-165, 0.078, 1), (-142, 0.086, -1), (-120, 0.084, 1), (-101, 0.110, -1))]


# Small curls over the large ones: bearing, height, distance; half width.
WISPS = [
    ([(-12, 0.244, 0.012), (-20, 0.214, 0.030), (-27, 0.193, 0.034), (-24, 0.176, 0.030), (-15, 0.170, 0.034)], 0.013),
    ([(-30, 0.240, 0.012), (-40, 0.212, 0.031), (-49, 0.190, 0.034), (-49, 0.172, 0.032), (-41, 0.163, 0.036)], 0.013),
    ([(14, 0.244, 0.012), (22, 0.222, 0.030), (33, 0.205, 0.033), (44, 0.200, 0.036), (52, 0.210, 0.044)], 0.012),
]
for q in (1, -1):
    WISPS += [([(q * a, v, d) for a, v, d in row], w) for row, w in (
        ([(60, 0.218, 0.014), (72, 0.190, 0.036), (86, 0.168, 0.048), (99, 0.164, 0.054), (108, 0.176, 0.066)], 0.017),
        ([(56, 0.200, 0.016), (66, 0.170, 0.034), (76, 0.145, 0.046), (87, 0.140, 0.052), (95, 0.150, 0.064)], 0.015),
        ([(92, 0.196, 0.018), (104, 0.166, 0.050), (117, 0.140, 0.058), (129, 0.134, 0.062), (138, 0.147, 0.074)], 0.018),
        ([(118, 0.150, 0.030), (128, 0.110, 0.056), (140, 0.080, 0.058), (152, 0.072, 0.062), (160, 0.086, 0.074)], 0.018),
    )]


def hair(g):
    inside = from_head([HAIR_U, 0.15, 0])
    if g.lod:
        if g.lod == 1:
            turns = [0, 22, 48, 72, 98, 126, 154, 180, -154, -126, -98, -72, -48, -24]
            low = [0.182, 0.196, 0.186, 0.142, 0.138, 0.040, 0.034, 0.030, 0.034, 0.040, 0.138, 0.142, 0.150, 0.156]
            off = [0.026, 0.024, 0.026, 0.022, 0.040, 0.036, 0.040, 0.038, 0.040, 0.036, 0.040, 0.022, 0.028, 0.026]
            mid = [0.215, 0.215, 0.205, 0.180, 0.180, 0.110, 0.090, 0.090, 0.090, 0.110, 0.180, 0.180, 0.200, 0.205]
        else:
            turns = [0, 58, 98, 140, 180, -140, -98, -50]
            low = [0.180, 0.160, 0.140, 0.036, 0.034, 0.036, 0.140, 0.140]
            off = [0.026, 0.026, 0.038, 0.040, 0.040, 0.040, 0.038, 0.028]
            mid = [0.215, 0.200, 0.180, 0.110, 0.105, 0.110, 0.180, 0.200]
        n, t = len(turns), np.radians(turns)
        rows = [on_hair(turns, low, off), on_hair(turns, mid, np.array(off) + 0.010), on_hair(turns, rim_v(t) + 0.010, 0.006)]
        rows = rows if g.lod == 1 else [rows[0], rows[2]]
        g.grid("hair", from_head(rows), rigid("head"), out=inside, local=np.column_stack([np.tile(t, len(rows)), np.repeat(np.linspace(0.1, 0.9, len(rows)), n)]))
        under = np.vstack([from_head(rows[0]), from_head([[0.02, 0.150, 0]])])
        back = [i for i in range(n) if abs((turns[i] + turns[(i + 1) % n]) / 2) > 80 or turns[i] == 180]
        g.add("under", under, [(i, (i + 1) % n, n) for i in back], rigid("head"), out=from_head([0, 0.34, 0]), normal=np.tile(unit(np.array([0.8, -0.6, 0])), (n + 1, 1)))
        return
    # The dark scalp between the locks, from the hairline up under the cap.
    b = np.array([-66, -40, -14, 14, 40, 66, 84, 108, 136, 164, 196, 224, 252, 276])
    hem = np.interp(np.abs((b + 180.0) % 360 - 180), [0, 45, 66, 84, 108, 130, 180], [0.226, 0.215, 0.180, 0.160, 0.060, 0.040, 0.036])
    rows = [on_hair(b, hem, np.where(np.abs((b + 180) % 360 - 180) > 100, 0.024, 0.0)), on_hair(b, (hem + 0.235) / 2, 0.018), on_hair(b, 0.235, -0.006)]
    g.grid("hair", from_head(rows), rigid("head"), out=inside, local=np.column_stack([np.tile(np.radians(b), 3), np.repeat([0.1, 0.5, 0.9], len(b))]))
    core = np.vstack([from_head(rows[0]), from_head([[0.01, 0.10, 0]])])
    n = len(b)
    g.add("nape", core, [(i, (i + 1) % n, n) for i in range(6, n)], rigid("head"), np.column_stack([np.radians([*b, 180]), [0.1] * n + [0.9]]), out=from_head([0, 0.34, 0]), normal=np.tile(unit(np.array([0.9, 0.4, 0])), (n + 1, 1)))
    # Behind each ear the hair is closed from the cheek out to the curls.
    v = np.array([0.050, 0.100, 0.150, 0.205])
    for q in (1, -1):
        wall = np.stack([np.column_stack([np.full(4, -0.020), v, np.full(4, 0.105 * q)]), on_hair(np.full(4, 103.0 * q), v, [0.016, 0.034, 0.040, 0.030])], 1)
        g.grid("hair", from_head(wall), rigid("head"), closed=False, out=from_head([-0.2, 0.12, 0.13 * q]), local=np.column_stack([np.tile([0.0, 0.5], 4), np.repeat(v * 3, 2)]))
        # Before the ear it closes against the temple, so nothing shows between cheek and curls.
        v = np.array([0.112, 0.140, 0.172, 0.215])
        wall = np.stack([np.column_stack([np.full(4, 0.040), v, np.full(4, 0.108 * q)]), on_hair(np.full(4, 76.0 * q), v, [0.010, 0.026, 0.030, 0.020])], 1)
        g.grid("hair", from_head(wall), rigid("head"), closed=False, out=from_head([-0.2, 0.14, 0.13 * q]), local=np.column_stack([np.tile([0.0, 0.5], 4), np.repeat(v * 3, 2)]))
    for i, (rows, w) in enumerate(LAID):
        lock(g, on_hair(*np.array(rows, float).T), w, 0.01 * i, lined=i < len(LAID) - 8)
    for i, (rows, w) in enumerate(WISPS, len(LAID)):
        lock(g, on_hair(*np.array(rows, float).T), w, 0.01 * i, cols=3, high=0.85, lined=False)


# ---------------------------------------------------------------- cap
CAP_U, CAP_TOP = 0.000, 0.376


def rim_v(turn):
    """The edge of the cap: over the brow, down to the back of the head."""
    a = np.degrees(np.abs((np.asarray(turn) + np.pi) % (2 * np.pi) - np.pi))
    return np.interp(a, [0, 40, 70, 100, 140, 180], [0.238, 0.226, 0.200, 0.172, 0.126, 0.112])


def cap_at(turn, k, off=0.0):
    """k runs from the edge (0) to the button (1)."""
    c, s = np.cos(turn), np.sin(turn)
    low = rim_v(turn)
    r = np.sqrt(np.clip(1 - k**2.6, 0, 1)) ** 0.92
    # The front panels stand up straight, the back slopes.
    front = np.where(c > 0, 0.178, 0.184)
    u = CAP_U - 0.010 * np.sin(k * np.pi / 2) * 1.0 + spow(c, 0.92) * (front + off) * r
    swell = 1 + 0.035 * np.sin(np.clip(k * 1.6, 0, 1) * np.pi)
    return np.stack([u * swell, low + (CAP_TOP + off - low) * k, spow(s, 0.96) * (0.167 + off) * r * swell], -1)


def peak(across, along):
    """The peak: across -1 to 1, along 0 at the cap to 1 at its edge. It arches and dips at the sides."""
    a = np.asarray(across, float)
    turn = a * np.radians(60)
    root = cap_at(turn, np.full_like(a, 0.02))
    reach = 0.126 * np.clip(1 - np.abs(a) ** 2.6, 0, 1) ** 0.52
    out = np.stack([np.ones_like(a), 0 * a, 0.34 * a], -1)
    drop = 0.014 * np.sin(np.clip(along, 0, 1) * np.pi) - 0.012 * along - 0.046 * along * np.abs(a) ** 2.2 - 0.002
    q = root + out * (reach * along)[..., None]
    q[..., 1] += drop
    return q


STAR_FACES = [f for i in range(10) for f in ((i, (i + 1) % 10, 10 + (i + 1) % 10), (i, 10 + (i + 1) % 10, 10 + i), (10 + i, 10 + (i + 1) % 10, 20))]


def star_shape():
    t = np.arange(10) * np.pi / 5 + np.pi / 2
    r = np.where(np.arange(10) % 2 == 0, 1.0, 0.50)
    return t, r, np.column_stack([np.cos(t) * r, np.sin(t) * r])


def star(g, part, centre, across, up_, size, deep, hold):
    a, d = unit(np.array(across, float)), unit(np.array(up_, float))
    o = np.cross(a, d)
    c = np.array(centre, float)
    _, _, flat = star_shape()
    rim = c + (flat[:, :1] * a + flat[:, 1:] * d) * size
    top = rim * 0.90 + c * 0.10 + o * deep
    pts = np.vstack([rim, top, c + o * deep * 1.5])
    g.add(part, pts, STAR_FACES, hold, np.vstack([flat, flat * 0.9, [[0, 0]]]), out=c - o * 0.03)


def cap(g):
    inside = from_head([0, 0.22, 0])
    n = [24, 10, 7][g.lod]
    t = np.arange(n) * 2 * np.pi / n
    ks = ([0.0, 0.09, 0.30, 0.52, 0.72, 0.88, 0.97], [0.0, 0.42, 0.80], [0.0, 0.46, 0.84])[g.lod]
    rows = [cap_at(t, np.full(n, k)) for k in ks]
    if g.lod == 0:
        # The edge turns in under the cloth.
        rows = [cap_at(t, np.zeros(n), -0.012) + [0, 0.012, 0]] + rows
        ks = [-0.05, *ks]
    turn = np.tile(t, len(ks))
    g.grid("cap", from_head(rows), rigid("head"), caps=(False, True), out=inside, local=np.column_stack([turn, np.repeat(ks, n)]))
    m = [15, 5, 4][g.lod]
    a = np.linspace(-1, 1, m)
    along = [0.0, 0.5, 0.92, 1.0] if g.lod == 0 else [0.0, 1.0]
    top = np.array([peak(a, k) for k in along])
    uv = np.column_stack([np.tile(a, len(along)), np.repeat(along, m)])
    if g.lod == 0:
        top[-1, :, 1] -= 0.004
    g.grid("peak", from_head(top), rigid("head"), closed=False, out=from_head(top - [0, 0.05, 0]).reshape(-1, 3), local=uv)
    low = top - [0, 0.015 if g.lod == 0 else 0.004, 0]
    if g.lod == 0:
        low[-1] = top[-1]
        low[0] -= [0.02, 0, 0]
    pick = [0, 1, 2, 3] if g.lod == 0 else [0, 1]
    g.grid("lining", from_head(low[pick]), rigid("head"), closed=False, out=from_head(low[pick] + [0, 0.05, 0]).reshape(-1, 3), local=np.column_stack([np.tile(a, len(pick)), np.repeat([along[i] for i in pick], m)]))
    if g.lod:
        return
    a = np.arange(5) * np.pi / 2.5
    dot = [np.column_stack([-0.010 + np.cos(a) * r, np.full(5, v), np.sin(a) * r]) for r, v in ((0.017, CAP_TOP - 0.006), (0.013, CAP_TOP + 0.006))]
    g.grid("button", from_head(dot), rigid("head"), caps=(False, True), out=from_head([-0.010, CAP_TOP - 0.03, 0]))
    # The star is sewn on: it follows the curve of the cloth.
    a, r, flat = star_shape()

    def laid(q, off):
        k = 0.57 + q[:, 1] * 0.050 / 0.150
        near = cap_at(np.zeros(len(q)), k)[:, 0] - CAP_U
        return cap_at(q[:, 0] * 0.050 / near, k, off)

    middle = np.zeros((1, 2))
    pts = from_head(np.vstack([laid(flat, -0.001), laid(flat * 0.90, 0.0038), laid(middle, 0.0046)]))
    g.add("star", pts, STAR_FACES, rigid("head"), np.vstack([flat * [-1, 1], flat * [-0.9, 0.9], middle]), out=pts.mean(0) - from_head([0.05, 0, 0]) + from_head(np.zeros(3)))


# ---------------------------------------------------------------- jacket
TRUNK = [
    # y, half width, front, back
    (0.510, 0.136, 0.126, -0.098), (0.516, 0.146, 0.136, -0.106), (0.548, 0.147, 0.137, -0.106), (0.556, 0.155, 0.147, -0.112), (0.590, 0.156, 0.148, -0.112),
    (0.640, 0.147, 0.137, -0.108), (0.690, 0.136, 0.124, -0.102), (0.735, 0.124, 0.108, -0.094), (0.765, 0.106, 0.092, -0.084), (0.788, 0.080, 0.072, -0.070), (0.804, 0.054, 0.050, -0.054),
]
POWER = 0.84


def gap(y):
    """Half the width of the shirt seen between the zip's two sides."""
    return np.interp(y, [0.51, 0.60, 0.66, 0.72, 0.765, 0.804], [0.013, 0.013, 0.016, 0.032, 0.048, 0.054])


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
    return [between("hip", "torso", step(0.50, 0.64, p[1])) for p in points]


def jacket(g):
    if g.lod:
        n = [0, 8, 8][g.lod]
        t = np.arange(n) * 2 * np.pi / n + np.pi / n
        ys = [0.512, 0.575, 0.700, 0.785] if g.lod == 1 else [0.512, 0.600, 0.765, 0.842]
        g.grid("jacket", [trunk_at(t, np.full(n, y), 0.022 if y > 0.8 else 0.006) for y in ys], trunk_weights, caps=(False, True), out=np.array([0.02, 0.66, 0]))
        if g.lod == 1:
            k = np.linspace(-1, 1, 6)
            turn = np.pi + k * (np.pi - 0.72)
            rows = [np.column_stack([np.cos(turn) * r, y - h * np.abs(k) ** 3, np.sin(turn) * r * 1.05]) for r, y, h in ((0.070, 0.780, 0.006), (0.092, 0.862, 0.006))]
            g.grid("collar", rows, rigid("torso"), closed=False, out=np.repeat([[0.0, 0.8, 0]], 12, 0), local=np.column_stack([np.tile(np.linspace(0, 1, 6), 2), np.repeat([0.6, 1.0], 6)]))
        return
    # Two columns follow the zip on each side: the shirt lies deeper than the jacket.
    ys = np.array([0.512, 0.548, 0.556, 0.590, 0.645, 0.705, 0.752, 0.785, 0.804])
    side = np.array([0.44, 0.78, 1.14, 1.56, 2.05, 2.60])
    rows, local = [], []
    for y in ys:
        w = curve(TRUNK, y)[0]
        g_ = np.arcsin(np.clip(np.array([gap(y) * 0.92, gap(y) * 1.10]) / w, 0, 1) ** (1 / POWER))
        s = np.maximum(side, g_[1] + 0.10 + 0.05 * np.arange(len(side)))
        t = np.concatenate([[0], g_, s, [np.pi], -s[::-1], -g_[::-1]])
        r = trunk_at(t, np.full(len(t), y))
        r[[0, 1, -1], 0] -= 0.009
        soft = 0.0045 * np.sin(t * 5 + y * 44) * step(0.70, 0.60, y) * step(0.552, 0.566, y) + 0.003 * np.sin(t * 7 - y * 60) * step(0.60, 0.70, y) * step(0.78, 0.74, y)
        soft[[0, 1, 2, -1, -2]] = 0
        r[:, 0] += soft * np.cos(t)
        r[:, 2] += soft * np.sin(t)
        rows.append(r)
        local += [(a, y) for a in t]
    g.grid("jacket", rows, trunk_weights, caps=(False, True), out=np.array([0.02, 0.66, 0]), local=np.array(local + [(0, 0.81)]))
    # Zip bands stand up along both edges.
    z_y = np.array([0.512, 0.545, 0.585, 0.630, 0.680, 0.725, 0.765])

    def band(side):
        edge = [front_at(y, gap(y) * side + 0, 0.0) for y in z_y]
        rows = [[e + [h, 0, side * d] for e in edge] for d, h in ((-0.0035, -0.006), (-0.0025, 0.0045), (0.0030, 0.0050), (0.0065, -0.002))]
        g.grid("zip", rows, trunk_weights, closed=False, out=np.tile(np.array(edge) - [0.03, 0, 0], (4, 1)), local=np.column_stack([np.repeat([0, 0.3, 0.7, 1], len(z_y)), np.tile(z_y, 4)]))

    g.both(band)
    # Its slider hangs below the throat.
    y = 0.665
    c = front_at(y, 0.0, 0.0) + [0.002, 0, 0.002]
    corners = np.array([(-1, -0.7), (-0.6, -1), (0.6, -1), (1, -0.7), (0.7, 0.8), (0.4, 1), (-0.4, 1), (-0.7, 0.8)])
    rows = [[c + [h, 0.028 * b * k, 0.0105 * a * k] for a, b in corners] for h, k in ((-0.006, 1.0), (0.009, 0.92))]
    g.grid("pull", rows, trunk_weights, caps=(False, True), out=c - [0.03, 0, 0], local=np.vstack([corners, corners * 0.92, [[0, 0]]]))
    collar(g)
    # The ribbed neckline stands round the foot of the neck.
    a = np.radians([-100, -66, -33, 0, 33, 66, 100])
    rows = [np.column_stack([np.cos(a) * f - 0.004, y + 0.010 * (1 - np.cos(a)), np.sin(a) * w]) for f, w, y in ((0.0660, 0.0600, 0.7860), (0.0590, 0.0555, 0.8010), (0.0520, 0.0500, 0.8020), (0.0480, 0.0470, 0.7900))]
    g.grid("tee", rows, rigid("torso"), closed=False, out=np.tile([0.0, 0.780, 0.0], (28, 1)), local=np.column_stack([np.tile(a, 4), np.repeat([0.0, 0.6, 0.8, 1.0], 7)]))
    # What is left when the head comes off.
    a = np.arange(7) * 2 * np.pi / 7
    g.grid("plug", [np.column_stack([np.cos(a) * r, np.full(7, y), np.sin(a) * r]) for r, y in ((0.0400, 0.800), (0.0350, 0.813), (0.0240, 0.825))], rigid("torso"), caps=(False, True), out=[0, 0.7, 0])


def collar(g):
    """A stand collar worn open: the front corners fall away from the neck."""
    m = 13
    k = np.linspace(-1, 1, m)
    a = np.abs(k)
    turn = np.pi + k * (np.pi - 0.60)
    open_ = step(0.40, 1.0, a)
    base = 0.786 - 0.042 * open_
    high = 0.866 - 0.010 * open_
    # The front corners lie back like lapels, their faces to the front.
    ahead = np.sign(np.cos(turn)) * np.abs(np.cos(turn)) ** (1 - 0.62 * open_)
    ring = lambda r, y, flare: np.column_stack([-0.004 + ahead * r * (1 + flare * open_), y, np.sin(turn) * r * 1.12 * (1 + flare * open_ * 1.05)])
    rows = [ring(0.052, base, 0.24), ring(0.063, (base + high) / 2, 0.34), ring(0.073, high - 0.002, 0.50), ring(0.078, high + 0.002, 0.52), ring(0.082, high - 0.007, 0.48), ring(0.077, (base + high) / 2, 0.34), ring(0.077, base - 0.008, 0.10)]
    # Both layers meet along the zip.
    for i in (4, 5, 6):
        rows[i][[0, -1]] = rows[i][[0, -1]] * 0.2 + rows[6 - i][[0, -1]] * 0.8
    core = np.concatenate([[r.mean(0) * 0 + p for p in (rows[1] if i > 2 else rows[5])] for i, r in enumerate(rows)])
    core = np.where(np.repeat(np.arange(7) > 2, m)[:, None], core * [0.5, 1, 0.5], core * [1.4, 1, 1.4])
    v = np.array([0.0, 0.25, 0.46, 0.5, 0.54, 0.75, 1.0])
    for part, pick in (("inner", [0, 1, 2, 3]), ("collar", [3, 4, 5, 6])):
        g.grid(part, np.array(rows)[pick], rigid("torso"), closed=False, out=core.reshape(7, m, 3)[pick].reshape(-1, 3), local=np.column_stack([np.tile(np.linspace(0, 1, m), len(pick)), np.repeat(v[pick], m)]))


# ---------------------------------------------------------------- bag
def strap_path():
    rows = [front_at(y, z, 0.004) for y, z in ((0.592, 0.138), (0.628, 0.130), (0.666, 0.118), (0.705, 0.109), (0.745, 0.101))]
    return np.array(rows + [np.array(q, float) for q in ((0.064, 0.788, 0.099), (0.026, 0.814, 0.099), (-0.022, 0.815, 0.098), (-0.070, 0.792, 0.094), (-0.112, 0.750, 0.088))])


def slab(centre, across, down, out_, half, high, deep, round_=0.75):
    """Rings of a soft-edged block: across and down lie on the cloth, out_ stands off it."""
    a, d, o = (unit(np.array(v, float)) for v in (across, down, out_))
    c = np.array(centre, float)
    corner = [(-1, -round_), (-round_, -1), (round_, -1), (1, -round_), (1, round_), (round_, 1), (-round_, 1), (-1, round_)]
    ring = lambda k, z: np.array([c + a * half * k * x + d * high * k * y + o * z for x, y in corner])
    return [ring(1.0, 0.0), ring(0.94, deep)]


CORNERS = np.array([(-1, -0.75), (-0.75, -1), (0.75, -1), (1, -0.75), (1, 0.75), (0.75, 1), (-0.75, 1), (-1, 0.75)])


def pillow(rings, middle, out_, soft=0.45):
    """Normals of a block: its face looks out, its edge rounds off."""
    o = unit(np.array(out_, float))
    r = np.array(rings, float)
    rim = r - np.array(middle, float)
    rim = unit(rim - (rim @ o)[..., None] * o)
    n = [unit(rim + o * k) for rim, k in zip(rim, [0.1, 1 / soft] if len(r) == 2 else [0.1, 0.5, 1 / soft])]
    return np.vstack([np.concatenate(n), o])


def straps(g):
    path = strap_path()
    if g.lod == 2:
        return
    if g.lod == 1:
        def one(side):
            p = path[[0, 3, 6, 9]] * [1, 1, side]
            up = unit(p - [0, 0.68, 0]) * 0.012
            g.grid("strap", [p + up + [0, 0, 0.030 * side], p + up - [0, 0, 0.026 * side]], trunk_weights, closed=False, out=[0, 0.68, 0])
        g.both(one)
        return

    def one(side):
        flip = np.array([1, 1, side])
        p = path * flip
        way = unit(np.gradient(p, axis=0))
        over = unit(p - [0, 0.70, 0] - np.outer(p[:, 2], [0, 0, 0.8]))
        across = unit(np.array([0, 0, 1.0]) * side - way * way[:, 2:3] * side)
        up = unit(np.cross(way, across))
        up *= np.sign((up * over).sum(1))[:, None]
        half = np.interp(np.arange(len(p)), [0, 2, 9], [0.022, 0.030, 0.031])[:, None]
        rings = [p + across * half * a + up * h for a, h in ((-1, -0.006), (-0.92, 0.009), (0, 0.0125), (0.92, 0.009), (1, -0.006))]
        m = len(p)
        g.grid("strap", np.array(rings), trunk_weights, closed=False, out=np.tile(p - up * 0.03, (5, 1)), local=np.column_stack([np.repeat([0, 0.1, 0.5, 0.9, 1], m), np.tile(np.linspace(0, 1, m), 5)]))
        # Its underside shows where it leaves the shoulder for the bag.
        g.grid("strap", np.array([rings[0], rings[4]])[:, 6:], trunk_weights, closed=False, out=np.tile(p[6:] + up[6:] * 0.05, (2, 1)), local=np.full((8, 2), 0.02))
        # Buckle at the foot and the web that runs back under the arm.
        at, o = path[0] + up[0] * flip * 0.003 + [0, -0.012, 0.001], up[0] * flip
        rings = np.array(slab(at, (0, 0, 1), path[1] - path[0], o, 0.017, 0.018, 0.010)) * flip
        g.grid("buckle", rings, normal=pillow(rings, at * flip, o * flip), weights=trunk_weights, caps=(False, True), out=(at - o * 0.02) * flip, local=np.vstack([CORNERS, CORNERS, [[0, 0]]]))
        # The web lies on the jacket and runs back under the arm to the bag.
        web = np.array([at + o * 0.002, *(trunk_at(np.radians(d), y, 0.004) for d, y in ((66, 0.572), (88, 0.572), (116, 0.578))), np.array([-0.118, 0.590, 0.118])]) * flip
        n_ = unit((web - [0.0, 0.57, 0]) * [1, 0, 1])
        g.grid("web", [web + n_ * 0.004 - [0, 0.011, 0], web + n_ * 0.004 + [0, 0.011, 0]], trunk_weights, closed=False, out=np.tile(web * [0.3, 1, 0.3], (2, 1)), local=np.column_stack([np.repeat([0.0, 1.0], 5), np.tile(np.linspace(0, 1, 5), 2)]))

    g.both(one)
    # A gold star lies flat on his left strap.
    q = (path[2] * 0.4 + path[3] * 0.6) * [1, 1, -1]
    way = unit((path[3] - path[2]) * [1, 1, -1])
    across = unit(np.array([0, 0, 1.0]) - way * way[2])
    o = np.cross(way, across)
    o *= np.sign(o[0])
    star(g, "badge", q + o * 0.0115, np.cross(way, o), way, 0.027, 0.0045, trunk_weights)


BAG = np.array([-0.172, 0.590, 0.0])


def bag_weights(points):
    """The soft bag bends with the back it lies on, a little less at its foot."""
    return [between("hip", "torso", 0.10 + 0.90 * step(0.47, 0.66, p[1])) for p in points]


def bag_ring(t, x, k, n=None):
    y = spow(np.sin(t), 0.78) * 0.166 * k
    lean = 0.004 * (y / 0.176)
    return np.column_stack([BAG[0] + x + lean, BAG[1] + y, spow(np.cos(t), 0.78) * 0.200 * k * (1 - 0.14 * np.clip(y / 0.176, 0, 1))])


def bag(g):
    n = [14, 6, 6][g.lod]
    t = np.arange(n) * 2 * np.pi / n + (np.pi / n if g.lod == 2 else 0)
    shape = ((0.088, 0.84), (0.060, 0.97), (0.006, 1.04), (-0.042, 0.98), (-0.076, 0.82), (-0.096, 0.56), (-0.102, 0.26)) if g.lod == 0 else ((0.104, 0.90), (-0.016, 1.04), (-0.090, 0.66)) if g.lod == 1 else ((0.116, 0.94), (-0.084, 0.80))
    g.grid("bag", [bag_ring(t, x, k) for x, k in shape], bag_weights, caps=(False, True), out=BAG, local=np.column_stack([np.tile(t, len(shape)), np.repeat([s[0] for s in shape], n)]) if g.lod < 0 else None)
    if g.lod:
        return
    # The front pocket.
    n = 10
    t = (np.arange(n) + 0.5) * 2 * np.pi / n
    rows = [np.column_stack([np.full(n, x) + 0.010 * np.sin(t), BAG[1] - 0.074 + spow(np.sin(t), 0.6) * 0.086 * k, spow(np.cos(t), 0.6) * 0.112 * k]) for x, k in ((-0.236, 1.0), (-0.274, 0.95), (-0.290, 0.72))]
    g.grid("pocket", rows, bag_weights, caps=(False, True), out=[-0.22, 0.55, 0])
    # Grab loop.
    path = [(-0.122, 0.744, -0.030, 0.004, 0.007), (-0.134, 0.766, -0.016, 0.004, 0.007), (-0.134, 0.766, 0.016, 0.004, 0.007), (-0.122, 0.744, 0.030, 0.004, 0.007)]
    g.grid("loop", tube(path, 3), rigid("torso"))


# ---------------------------------------------------------------- arms
def wound(g, at, way, r, hold, long=1.0):
    """What is left when a limb comes off, hidden inside it until then. It fronts the joint the limb folds into."""
    a = np.arange(8) * np.pi / 4
    across = unit(np.cross(way, [0.0, 0.1, 1.0]))
    rim = np.column_stack([np.cos(a), np.sin(a)])
    disc = at + rim[:, :1] * across * r * long + rim[:, 1:] * np.cross(way, across) * r
    g.add("wound", np.vstack([disc, at + way * r * 0.20]), [(i, (i + 1) % 8, 8) for i in range(8)], hold, np.vstack([rim, [[0, 0]]]), out=at - way)


SLEEVE = [
    (-0.004, 0.768, 0.078, 0.040, 0.046), (-0.001, 0.758, 0.118, 0.052, 0.059), (0.003, 0.722, 0.158, 0.056, 0.063), (0.006, 0.686, 0.181, 0.058, 0.064),
    (0.010, 0.652, 0.197, 0.061, 0.066), (0.014, 0.624, 0.209, 0.062, 0.066), (0.016, 0.608, 0.215, 0.055, 0.058), (0.017, 0.602, 0.217, 0.046, 0.049), (0.021, 0.570, 0.227, 0.043, 0.046), (0.021, 0.566, 0.228, 0.038, 0.041), (0.018, 0.585, 0.222, 0.032, 0.034),
]


def sleeve(g):
    n = [12, 4, 4][g.lod]

    def one(side):
        k = side_of(side)
        path = SLEEVE if g.lod == 0 else [SLEEVE[i] for i in (1, 3, 5, 8)] if g.lod == 1 else [(0.000, 0.745, 0.085, 0.026, 0.034), SLEEVE[5], SLEEVE[8]]
        rings = tube(path, n)
        if g.lod == 0:
            # The last ring turns back inside; it leans like the cuff.
            d = unit(np.array(SLEEVE[8][:3]) - np.array(SLEEVE[7][:3]))
            for i in (9, 10):
                q = rings[8] - np.array(SLEEVE[8][:3])
                rings[i] = np.array(SLEEVE[i][:3]) + (q - np.outer(q @ d, d)) * SLEEVE[i][3] / SLEEVE[8][3]
            a = np.arange(n) * 2 * np.pi / n
            for i in (2, 3, 4, 5):
                rings[i] += (0.0042 * np.sin(a * 3 + i * 2.2))[:, None] * unit(rings[i] - np.array(path[i][:3]))
        elbow, wrist, shoulder = J["foreArm" + k], J["hand" + k], J["arm" + k]
        bend = unit(unit(wrist - elbow) + unit(elbow - shoulder))

        def hold(points):
            out = []
            for p in points:
                t = max(step(0.080, 0.165, abs(p[2]) + 0.25 * (0.79 - p[1])), step(0.72, 0.67, p[1]))
                e = step(-0.040, 0.040, (p - elbow) @ bend)
                out.append(between("torso", "arm" + k, t) if t < 0.999 else between("arm" + k, "foreArm" + k, e))
            return out

        if g.lod == 0:
            mirror = np.array([1, 1, side])
            wound(g, np.array([0.000, 0.760, 0.137]) * mirror, np.array([0.0, -0.35, 0.94]) * mirror, 0.038, rigid("torso"))
            wound(g, elbow + bend * 0.003, bend, 0.047, rigid("arm" + k))
            hand = hand_frame(side)[2]
            wound(g, wrist + hand * 0.009, hand, 0.0305, rigid("foreArm" + k))
        m = len(rings)
        around = np.column_stack([np.tile(np.arange(n) / n, m), np.repeat(np.arange(m) / (m - 1), n)])
        g.grid("sleeve", rings * [1, 1, side], hold, caps=(False, g.lod == 0), local=np.vstack([around, [[0, 1]]]))

    g.both(one)


def hand_frame(side):
    k = side_of(side)
    flip = np.array([1, 1, side])
    d = unit(np.array([0.16, -0.95, 0.22])) * flip
    thumb = np.array([1.0, 0.1, -0.24]) * flip
    thumb = unit(thumb - d * (d @ thumb))
    return J["foreArm" + k], J["hand" + k], d, thumb, np.cross(d, thumb) * side


HAND = 1.14
FINGERS = ((0.0335, 0.98, 0.24), (0.0115, 1.10, 0.07), (-0.0115, 1.04, -0.08), (-0.0325, 0.86, -0.26))


def hands(g):
    def one(side):
        k = side_of(side)
        elbow, wrist, d, thumb, back = hand_frame(side)
        hold = rigid("hand" + k)
        hand = lambda t, a=0.0, o=0.0: wrist + (d * t + thumb * a + back * o) * HAND
        cuff = lambda points: [between("foreArm" + k, "hand" + k, step(0.004, 0.026, (p - wrist) @ d)) for p in points]
        if g.lod:
            m = 4 if g.lod == 1 else 3
            path = [(*hand(-0.030), 0.030, 0.032), (*hand(0.058), 0.024, 0.048), (*hand(0.142, 0, -0.030), 0.012, 0.030)]
            g.grid("hand", tube(path, m, up=thumb, side=side), cuff, caps=(False, True), role=-1)
            g.grid("hand", tube([(*hand(0.012, 0.018), 0.018, 0.018), (*hand(0.066, 0.066, -0.014), 0.012, 0.013)], 3, up=back, side=side), hold, caps=(False, g.lod == 1), role=-1)
            return
        path = [(*hand(-0.032), 0.0330, 0.0350), (*hand(0.000), 0.0320, 0.0365), (*hand(0.026, 0.002), 0.0325, 0.0470), (*hand(0.054, 0.000), 0.0300, 0.0525), (*hand(0.076, -0.002), 0.0230, 0.0495), (*hand(0.084, -0.002), 0.0130, 0.0410)]
        g.grid("hand", tube(path, 10, up=thumb, side=side), cuff, caps=(False, True), role=-1)
        for i, (a, long, fan) in enumerate(FINGERS):
            way = unit(d + thumb * fan)
            at, ang, p = hand(0.060, a, 0.002), 0.02, []
            r = 0.0154 - 0.0016 * (i == 3)
            for length, turn, w in ((0.0, 0.0, 0.96), (0.038, 0.32, 1.0), (0.023, 0.40, 0.92), (0.013, 0.18, 0.56)):
                ang += turn * (1 + 0.16 * i)
                at = at + (way * np.cos(ang) - back * np.sin(ang)) * length * long * HAND
                p.append((*at, r * w, r * w))
            g.grid("finger", tube(p, 5, up=back, side=side), hold, caps=(False, True), role=-1, local=np.vstack([np.column_stack([np.tile(np.arange(5) / 5 + i * 2, 4), np.repeat([0, 0.5, 0.78, 1.0], 5)]), [[i * 2, 1]]]))
        p = [(*hand(0.006, 0.014, -0.004), 0.0215, 0.0225), (*hand(0.028, 0.038, -0.009), 0.0205, 0.0215), (*hand(0.046, 0.056, -0.013), 0.0172, 0.0178), (*hand(0.064, 0.069, -0.017), 0.0172, 0.0172), (*hand(0.079, 0.076, -0.020), 0.0100, 0.0100)]
        g.grid("finger", tube(p, 5, up=back, side=side), hold, caps=(False, True), role=-1, local=np.vstack([np.column_stack([np.tile(np.arange(5) / 5 + 8, 5), np.repeat(np.arange(5) / 4, 5)]), [[8, 1]]]))

    g.both(one)


# ---------------------------------------------------------------- legs
SHORTS = [
    # y, x, z, half width, half depth
    (0.516, 0.014, 0.066, 0.064, 0.108), (0.490, 0.015, 0.072, 0.070, 0.112), (0.450, 0.018, 0.075, 0.073, 0.108), (0.392, 0.022, 0.077, 0.075, 0.101), (0.346, 0.024, 0.080, 0.076, 0.096),
    (0.341, 0.024, 0.080, 0.081, 0.101), (0.311, 0.024, 0.081, 0.081, 0.101), (0.305, 0.024, 0.081, 0.076, 0.096), (0.326, 0.022, 0.081, 0.058, 0.074),
]


def thigh_weights(k):
    def weights(points):
        out = []
        for p in points:
            if p[1] > 0.385:
                out.append(between("leg" + k, "hip", step(0.415, 0.515, p[1])))
            else:
                out.append(between("leg" + k, "shin" + k, 0.40 * step(0.365, 0.295, p[1])))
        return out

    return weights


def leg_ring(row, t, side):
    y, x, z, w, d = row
    return np.column_stack([x + spow(np.cos(t), 0.88) * d, np.full(len(t), y), (z + spow(np.sin(t), 0.88) * w) * side])


def shorts(g):
    n = [12, 6, 4][g.lod]
    t = np.arange(n) * 2 * np.pi / n + (np.pi / n if g.lod else 0)
    rows = [SHORTS[i] for i in (range(9), (0, 3, 7), (0, 7))[g.lod]]

    def one(side):
        k = side_of(side)
        rings = np.array([leg_ring(r, t, side) for r in rows])
        if g.lod == 0:
            for i in (2, 3, 4):
                rings[i] += (0.0035 * np.sin(t * 3 + i * 2.1))[:, None] * unit(rings[i] - rings[i].mean(0))
        g.grid("leg", rings, thigh_weights(k), caps=(False, g.lod > 1), out=np.repeat([[r[1], r[0], r[2] * side] for r in rows], n, 0).tolist() + [[0.02, 0.6, 0.08 * side]] * (g.lod > 1))
        pockets(g, side, k)
        if g.lod == 0:
            mirror = np.array([1, 1, side])
            wound(g, np.array([0.049, 0.413, 0.102]) * mirror, unit(np.array([0.10, -0.86, 0.50])) * mirror, 0.050, between("leg" + k, "hip", 0.7), 1.1)
            wound(g, np.array([0.012, 0.313, 0.084]) * mirror, np.array([0.0, -1.0, 0.0]), 0.037, rigid("leg" + k), 1.05)

    g.both(one)
    m = [7, 6, 4][g.lod]
    t = np.arange(m) * 2 * np.pi / m
    ring = lambda y, w, f, b: np.column_stack([(f + b) / 2 + spow(np.cos(t), 0.85) * (f - b) / 2, np.full(m, y), spow(np.sin(t), 0.85) * w])
    rows = [ring(0.530, 0.138, 0.124, -0.096), ring(0.470, 0.128, 0.118, -0.092), ring(0.428, 0.050, 0.080, -0.064)]
    g.grid("pelvis", rows if g.lod == 0 else [rows[0], rows[2]] if g.lod == 1 else [rows[0]], rigid("hip"), caps=(False, True), out=[0.01, 0.56, 0])


def pockets(g, side, k):
    """A bulging cargo pocket on the outer thigh with its flap."""
    hold = thigh_weights(k)
    turn = np.radians(68.0)
    o = np.array([np.cos(turn), 0.0, np.sin(turn) * side])
    a = np.array([np.sin(turn), 0.0, -np.cos(turn) * side])
    c = np.array([0.018, 0.0, 0.077 * side])
    corners = np.array([(-1, -0.8), (-0.8, -1), (0.8, -1), (1, -0.8), (1, 0.8), (0.8, 1), (-0.8, 1), (-1, 0.8)])

    def box(part, y, half, high, base, deep):
        shape = [(1.0, base), (0.97, base + deep * 0.7), (0.80, base + deep)] if part == "cargo" else [(1.0, base), (0.94, base + deep)]
        rows = []
        for r, z in shape:
            rows.append([c + [0, y, 0] + a * half * x * r + np.array([0, high * h * r, 0]) + o * (z - 0.012 * x * x) for x, h in corners])
        g.grid(part, rows, hold, normal=pillow(rows, c + [0, y, 0], o, 0.6), caps=(False, True), out=c + [0, y, 0] + o * (base - 0.05), local=np.vstack([*(corners * k for k, _ in shape), [[0, 0]]]))

    if g.lod:
        if g.lod == 1:
            rows = [[c + [0, y, 0] + a * x * 0.052 + o * z for x, y in ((-1, 0.362), (1, 0.362), (1, 0.478), (-1, 0.478))] for z in (0.060, 0.092)]
            g.grid("cargo", rows, hold, caps=(False, True), out=c + [0, 0.42, 0])
        return
    box("cargo", 0.416, 0.051, 0.050, 0.066, 0.028)
    box("flap", 0.464, 0.054, 0.020, 0.070, 0.031)


SHIN = [(0.340, 0.017, 0.083, 0.050, 0.058), (0.258, 0.011, 0.089, 0.050, 0.058), (0.205, 0.008, 0.093, 0.045, 0.051)]
SOCK = [(0.214, 0.009, 0.0930, 0.045, 0.051), (0.224, 0.010, 0.0925, 0.0505, 0.0565), (0.190, 0.006, 0.0945, 0.0470, 0.0515), (0.132, 0.000, 0.0990, 0.0385, 0.0420)]


def legs(g):
    n = [10, 5, 3][g.lod]
    t = np.arange(n) * 2 * np.pi / n + (np.pi / 3 if g.lod == 2 else 0)

    def one(side):
        k = side_of(side)
        knee = lambda points: [between("leg" + k, "shin" + k, step(0.355, 0.270, p[1])) if p[1] > 0.2 else between("shin" + k, "foot" + k, step(0.180, 0.110, p[1])) for p in points]
        if g.lod:
            rows = [SHIN[0], SHIN[1], SOCK[1], SOCK[3]] if g.lod == 1 else [SHIN[0], SOCK[3]]
            cut = 2 if g.lod == 1 else 0
            rings = [leg_ring(r, t, side) for r in rows]
            if cut:
                g.grid("shin", [rings[0], leg_ring(SOCK[0], t, side)], knee, out=[0.01, 0.27, 0.088 * side], role=-1)
                g.grid("sock", rings[2:], knee, out=[0.01, 0.18, 0.095 * side])
            else:
                g.grid("shin", rings, knee, out=[0.01, 0.23, 0.09 * side], role=-1)
            return
        rings = np.array([leg_ring(r, t, side) for r in SHIN])
        rings[0, :, 0] += 0.003 * np.clip(np.cos(t), 0, 1) ** 3
        rings[1, :, 0] -= 0.006 * np.clip(-np.cos(t), 0, 1) ** 2
        g.grid("shin", rings, knee, out=np.repeat([[r[1], r[0], r[2] * side] for r in SHIN], n, 0), role=-1)
        g.grid("sock", [leg_ring(r, t, side) for r in SOCK], knee, out=np.repeat([[r[1], 0.17 if i else 0.26, r[2] * side] for i, r in enumerate(SOCK)], n, 0))

    g.both(one)


YAW = 0.12
HEEL, TOE = -0.066, 0.196
SOLE = 0.047


def shoe_point(a, h, w, side=1):
    """Along the shoe, up, across towards the outside."""
    c = J["footR"]
    return np.stack([c[0] + a * np.cos(YAW) - w * np.sin(YAW), np.asarray(h, float) + 0 * a, (c[2] - 0.002 + a * np.sin(YAW) + w * np.cos(YAW)) * side], -1)


def shoe_ring(t, y, heel, toe, half, slope=0.0, side=1, waist=0.06):
    s, co = spow(np.sin(t), 0.78), spow(np.cos(t), 0.78)
    a = (toe + heel) / 2 + co * (toe - heel) / 2
    along = np.clip((a - HEEL) / (TOE - HEEL), 0, 1)
    w = s * half * (0.88 + 0.16 * step(0.30, 0.78, along) - waist * np.exp(-(((along - 0.42) / 0.16) ** 2)))
    return shoe_point(a, y + slope * along, w, side)


FRONT = ((0.094, 0.128), (0.108, 0.100), (0.122, 0.080), (0.136, 0.065), (0.152, 0.054))


def shoes(g):
    n = [14, 5, 4][g.lod]
    t = np.arange(n) * 2 * np.pi / n + (np.pi / 4 if g.lod == 2 else 0)

    def one(side):
        k = side_of(side)
        ring = lambda *r, **m: shoe_ring(t, *r, side=side, **m)
        core = shoe_point(np.array(0.05), 0.05, np.array(0.0), side)
        foot = rigid("foot" + k)
        if g.lod:
            rows = [ring(0.0, HEEL, TOE, 0.062), ring(0.050, HEEL, TOE, 0.063), ring(0.092, HEEL + 0.004, 0.160, 0.055), ring(0.148, -0.054, 0.056, 0.048)]
            g.grid("upper", rows if g.lod == 1 else [ring(0.0, HEEL - 0.01, TOE + 0.02, 0.080), ring(0.150, HEEL, 0.085, 0.064)], foot, caps=(False, True), out=core)
            if g.lod == 1:
                at = lambda a, h, w: shoe_point(np.array(float(a)), float(h), np.array(float(w)), side)
                g.add("lace", np.array([at(0.142, 0.098, 0.030), at(0.142, 0.098, -0.030), at(0.070, 0.160, -0.030), at(0.070, 0.160, 0.030)]), [(0, 1, 2), (0, 2, 3)], foot, np.array([(0, 0), (1, 0), (1, 1), (0, 1)]), out=at(0.03, 0.05, 0))
            return
        g.grid("sole", [ring(0.0, HEEL + 0.004, TOE - 0.004, 0.0605), ring(0.010, HEEL, TOE, 0.0640), ring(SOLE - 0.006, HEEL, TOE, 0.0640), ring(SOLE + 0.001, HEEL + 0.006, TOE - 0.006, 0.0575)], foot, caps=(True, False), out=core)
        upper = [ring(SOLE - 0.004, HEEL + 0.008, TOE - 0.008, 0.0560), ring(0.070, HEEL + 0.005, TOE - 0.008, 0.0570), ring(0.088, HEEL + 0.005, TOE - 0.024, 0.0540), ring(0.101, HEEL + 0.006, 0.144, 0.0510, waist=0.02),
                 ring(0.107, HEEL + 0.006, 0.108, 0.0495, 0.008, waist=0.0), ring(0.126, HEEL + 0.008, 0.076, 0.0480, 0.003, waist=0.0), ring(0.149, HEEL + 0.009, 0.053, 0.0465, waist=0.0), ring(0.128, HEEL + 0.022, 0.040, 0.0340, waist=0.0)]
        inner = [shoe_point(np.full(n, 0.0), h, np.zeros(n), side) for h in [0.07] * 6]
        g.grid("upper", upper, foot, out=np.vstack([*inner, shoe_point(np.full(n, 0.0), 0.12, np.zeros(n), side) * [1, 1, 1], shoe_ring(t, 0.15, HEEL, 0.09, 0.08, side=side)]))
        at = lambda a, h, w: shoe_point(np.array(float(a)), float(h), np.array(float(w)), side)
        # The tongue stands up behind the bow.
        tongue = slab(at(0.054, 0.149, 0), at(0, 0, 1) - at(0, 0, 0), at(-0.010, 0.05, 0) - at(0.008, 0, 0), at(1, 0.35, 0) - at(0, 0, 0), 0.025, 0.024, 0.012, 0.6)
        g.grid("tongue", tongue, foot, normal=pillow(tongue, at(0.054, 0.149, 0), at(1, 0.35, 0) - at(0, 0, 0)), caps=(False, True), out=at(0.03, 0.155, 0), local=np.vstack([CORNERS, CORNERS, [[0, 0]]]))
        front = lambda h: np.interp(h, [f[0] for f in FRONT], [f[1] for f in FRONT])
        # Laces cross over the tongue; a bow sits on top.
        cord = 0.0108
        for i, h in enumerate((0.101, 0.115, 0.129)):
            for q in (-1, 1):
                w = 0.033
                path = [(*at(front(h) + 0.001, h, -q * w), cord * 0.85, cord), (*at(front(h + 0.006) + 0.011 + 0.002 * q, h + 0.008, 0), cord * 0.85, cord), (*at(front(h + 0.014) + 0.001, h + 0.015, q * w), cord * 0.85, cord)]
                g.grid("lace", tube(path, 3, up=(0.4, 1, 0)), foot)
        top = np.array([front(0.142) + 0.016, 0.145, 0.0])
        for q in (-1, 1):
            loop = [(0.0, 0.0, 0.002), (0.004, 0.014, 0.026), (0.003, 0.004, 0.049), (0.006, -0.012, 0.034), (0.003, -0.002, 0.004)]
            g.grid("lace", tube([(*at(top[0] + a, top[1] + h, q * w), 0.0105, 0.0120) for a, h, w in loop], 3, up=(1, 0.2, 0)), foot)
            end = [(0.002, -0.002, 0.004), (0.012, -0.020, 0.020), (0.020, -0.042, 0.030)]
            g.grid("lace", tube([(*at(top[0] + a, top[1] + h, q * w), 0.0085, 0.0095) for a, h, w in end], 3, up=(1, 0.2, 0)), foot, caps=(False, True))
        knot = slab(at(top[0], top[1], 0), at(0, 0, 1) - at(0, 0, 0), (0.0, 1, 0), at(1, 0.2, 0) - at(0, 0, 0), 0.0120, 0.0125, 0.014)
        g.grid("lace", knot, foot, caps=(False, True), out=at(top[0] - 0.02, top[1], 0))

    g.both(one)


def sculpt(lod):
    g = Body(lod)
    head(g)
    hair(g)
    cap(g)
    jacket(g)
    straps(g)
    bag(g)
    sleeve(g)
    hands(g)
    shorts(g)
    legs(g)
    shoes(g)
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
    mix = np.where((g.part == "lock")[:, None], unit(own + 0.35 * n), own)
    n = np.where(np.isfinite(own), mix, n)
    a, b = np.flatnonzero(g.part == "jacket"), np.flatnonzero(g.part == "sleeve")
    old = n.copy()
    for one, two in ((a, b), (b, a)):
        far, i = cKDTree(g.v[two]).query(g.v[one], k=3)
        share = 0.5 * step(0.070, 0.015, far[:, :1])
        other = unit(old[two][i].mean(1))
        # The inside of a hanging sleeve faces the jacket: only the shoulder is one cloth.
        share = share * step(0.1, 0.5, (old[one] * other).sum(1))[:, None]
        n[one] = unit(old[one] * (1 - share) + other * share)
    return n


if __name__ == "__main__":
    for lod in range(3):
        b = sculpt(lod)
        names, count = np.unique(b.part[b.f[:, 0]], return_counts=True)
        print(lod, len(b.f), dict(zip(names.tolist(), count.tolist())), b.v.min(0).round(3), b.v.max(0).round(3))
