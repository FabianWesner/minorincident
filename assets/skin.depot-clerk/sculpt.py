"""Depot clerk, authored from nothing on the rest joints of her rig: big combed updo with a bun and a pencil,
striped blouse with rolled sleeves, red bib apron, rolled jeans and court trainers.

The head is drawn in its own frame (forward, up, side from the neck joint) and tipped up by TILT, as the
rig carries it. Limbs and shoes are built for the right side and repeated on the left, which shares their
paint. `sculpt(lod)` returns the Body.
"""

import json
from pathlib import Path
import sys

import numpy as np
from scipy.interpolate import RegularGridInterpolator
from scipy.spatial import Delaunay, cKDTree

ROOT = Path(__file__).resolve().parents[2]
sys.path.insert(0, str(ROOT / "tools/blender/figures"))
from authored import Body, between, curve, rigid, side_of, spline, spow, step, tube, unit  # noqa: E402

RIG = json.loads((ROOT / ".cache/assets/figures/depot-clerk.lod0.json").read_text())["bones"]
NAMES = [b["name"] for b in RIG]
J = {b["name"]: np.array(b["point"], float) for b in RIG}
TILT = 0.45
# The head frame is drawn in its own metres and stands on the neck joint at this scale; faceBands.json and
# infectedLandmarks.json carry the scaled places.
HEAD = 0.97
NECK = J["head"]
C, S = np.cos(TILT), np.sin(TILT)
# Eyes and mouth in the head frame: height, half spacing, half sizes. The living-face shader draws its lids here.
EYE_V, EYE_W, EYE_RW, EYE_RV = 0.144, 0.0522, 0.0305, 0.0250
MOUTH_V, MOUTH_W = 0.075, 0.031


def from_head(q):
    q = np.asarray(q, float) * HEAD
    return np.stack([NECK[0] + q[..., 0] * C - q[..., 1] * S, NECK[1] + q[..., 0] * S + q[..., 1] * C, q[..., 2]], -1)


def to_head(p):
    x, y = p[..., 0] - NECK[0], p[..., 1] - NECK[1]
    return np.stack([x * C + y * S, -x * S + y * C, p[..., 2]], -1) / HEAD


# ---------------------------------------------------------------- head
FACE = [
    # height, half width, front, back
    (0.028, 0.030, 0.112, -0.050), (0.034, 0.050, 0.137, -0.080), (0.044, 0.069, 0.154, -0.095), (0.062, 0.089, 0.167, -0.105), (0.088, 0.108, 0.175, -0.115),
    (0.118, 0.120, 0.178, -0.125), (0.150, 0.124, 0.176, -0.130), (0.188, 0.124, 0.173, -0.135), (0.230, 0.117, 0.164, -0.130), (0.280, 0.102, 0.146, -0.115),
]


def eye_r(w, v):
    return np.hypot((np.abs(w) - EYE_W) / EYE_RW, (v - EYE_V) / EYE_RV)


def smile(w):
    """Height of the closed lips; the corner on her right side is pulled up a little more."""
    q = np.asarray(w) / MOUTH_W
    return MOUTH_V - 0.006 + 0.010 * q**2 + 0.0015 * q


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
    lift = 0.0195 * np.exp(-((a / 0.0180) ** 2.4) - (np.abs(v - 0.1065) / 0.0150) ** 2.4) + 0.009 * bump(0, 0.123, 0.011, 0.016) + 0.007 * bump(0.0135, 0.102, 0.008, 0.007)
    lift -= 0.008 * np.exp(-((e / 1.25) ** 4))
    lift += 0.009 * np.sqrt(np.clip(1 - (e / 1.0) ** 2, 0, 1))
    lift += 0.005 * bump(0.050, 0.181, 0.030, 0.010)
    lift += 0.008 * bump(0.076, 0.092, 0.028, 0.022)
    line = v - smile(w)
    lips = np.exp(-((a / (MOUTH_W * 0.72)) ** 4))
    lift += 0.0038 * lips * (np.exp(-(((line - 0.006) / 0.005) ** 2)) + 1.2 * np.exp(-(((line + 0.007) / 0.006) ** 2)))
    lift -= 0.005 * bump(MOUTH_W, MOUTH_V + 0.004, 0.007, 0.008)
    lift += 0.007 * bump(0, 0.045, 0.026, 0.012)
    # The jaw climbs from the chin to the ear.
    jaw = 0.034 * step(0.62, -0.25, c) * step(0.125, 0.028, v)
    return np.stack([u + lift * ahead, v + jaw, w], -1)


def turn_of(w, v):
    w0 = curve(FACE, v)[0]
    return np.arcsin(np.clip(spow(np.clip(w / w0, -1, 1), 1 / 0.90), -1, 1))


def throat(points):
    """The neck stands in the collar: its foot belongs to the chest."""
    return [between("torso", "head", step(0.985, 1.086, p[1])) for p in points]


def head(g):
    inside = from_head([0.02, 0.12, 0])
    neck = [(0.000, 0.950, 0, 0.078, 0.070), (-0.002, 0.990, 0, 0.060, 0.058), (0.001, 1.034, 0, 0.054, 0.054), (0.006, 1.070, 0, 0.051, 0.051), (0.006, 1.150, 0, 0.056, 0.050)]
    if g.lod:
        turns = np.radians([-112, -66, -26, 0, 26, 66, 112] if g.lod == 1 else [-100, -45, 45, 100])
        vs = [0.026, 0.056, 0.105, 0.235] if g.lod == 1 else [0.026, 0.075, 0.235]
        g.grid("face", from_head([face_at(turns, np.full(len(turns), v)) for v in vs]), rigid("head"), closed=False, out=inside, role=-1)
        g.grid("neck", tube([neck[1], neck[4]], 5 if g.lod == 1 else 3), throat, role=-1)
        return
    pts = []
    ring = lambda n: np.linspace(0, 2 * np.pi, n, endpoint=False)
    for side in (-1, 1):
        for n, k in ((1, 0.0), (6, 0.6), (12, 1.02), (12, 1.32)):
            pts += [(turn_of(side * (EYE_W + np.cos(a) * EYE_RW * k), EYE_V + np.sin(a) * EYE_RV * k), EYE_V + np.sin(a) * EYE_RV * k) for a in ring(n)]
    for v, ws in ((0.136, (0, 0.009)), (0.122, (0, 0.011)), (0.113, (0, 0.009, 0.018)), (0.105, (0, 0.009, 0.019)), (0.098, (0, 0.010, 0.021)), (0.092, (0, 0.011))):
        pts += [(turn_of(s * w, v), v) for w in ws for s in ((1,) if w == 0 else (-1, 1))]
    for w in (0, 0.010, 0.021, 0.031):
        for d in (0.012, 0.005, 0.0, -0.007, -0.015) if w < 0.03 else (0.0,):
            pts += [(turn_of(s * w, smile(s * w) + d), float(smile(s * w) + d)) for s in ((1,) if w == 0 else (-1, 1))]
    fixed = np.array(pts, float)
    for v in (0.028, 0.034, 0.044, 0.058, 0.074, 0.094, 0.118, 0.146, 0.178, 0.206, 0.244):
        for t in np.radians([-118, -96, -80, -66, -53, -41, -28, -14, 0, 14, 28, 41, 53, 66, 80, 96, 118]):
            if abs(t) > 1.8 and v not in (0.028, 0.074, 0.146, 0.244):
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
    points = np.vstack([face_at(pts[:, 0], pts[:, 1]), [[0.02, 0.022, 0]]])
    low = np.flatnonzero(pts[:, 1] < 0.029)
    low = low[np.argsort(pts[low, 0])]
    under = [(n, low[i + 1], low[i]) for i in range(len(low) - 1)]
    g.add("face", from_head(points), np.vstack([tri, under]), rigid("head"), np.vstack([pts, [[0, 0.0]]]), out=inside, role=-1)
    g.grid("neck", tube(neck, 8), throat, role=-1)
    g.both(lambda side: ear(g, side))


def ear(g, side):
    n = 8
    a = np.linspace(0, 2 * np.pi, n, endpoint=False)
    # An egg, wide above, leaning back; the outer rim folds over the cup.
    wide, tall = 0.031 * (1 + 0.20 * np.sin(a)), 0.052
    at = lambda k, z: np.column_stack([-0.004 + np.cos(a) * wide * k - 0.008 * np.sin(a) * k, 0.146 + np.sin(a) * tall * k, side * (z + 0.013 * -np.cos(a) * k)])
    g.grid("ear", from_head([at(0.70, 0.112), at(1.0, 0.142), at(0.86, 0.154), at(0.52, 0.139)]), rigid("head"), caps=(False, True), out=from_head([-0.004, 0.146, side * 0.10]), role=-1)


# ---------------------------------------------------------------- hair
HAIR_U, HAIR_V = -0.030, 0.190
UP, DOWN = 0.158, 0.235


def rim_v(turn):
    """The hairline: over the brow, round the ear and down to the nape."""
    a = np.degrees(np.abs((turn + np.pi) % (2 * np.pi) - np.pi))
    return np.interp(a, [0, 30, 52, 66, 80, 92, 102, 118, 136, 180], [0.236, 0.228, 0.206, 0.190, 0.194, 0.150, 0.092, 0.056, 0.042, 0.032])


def radius(turn, v):
    """How far the head of hair reaches at a height, by bearing."""
    c = np.cos(turn)
    r = np.sqrt(np.clip(1 - ((v - HAIR_V) / np.where(np.asarray(v) > HAIR_V, UP, DOWN)) ** 2, 0.0, 1))
    return spow(r, 0.90), np.where(c > 0, 0.208, 0.190), 0.162


def on_hair(turn, v, off=0.0):
    """A place over the scalp by bearing (degrees), height and distance."""
    a = np.radians(np.asarray(turn, float))
    v, off = np.broadcast_to(np.asarray(v, float), a.shape), np.broadcast_to(np.asarray(off, float), a.shape)
    r, u, w = radius(a, v)
    c, s = np.cos(a), np.sin(a)
    out = unit(np.stack([c / u * r, (v - HAIR_V) / np.where(v > HAIR_V, UP, 0.6) / UP, s / w * r], -1))
    return np.stack([HAIR_U + spow(c, 0.94) * u * r, v, spow(s, 0.94) * w * r], -1) + out * off[..., None]


def lock(g, path, width, seed, steps=9, cols=4, high=0.50, ends=(0.45, 0.03), belly=(0.30, 0.66), hollow=False, mid=None):
    """A combed lock with a rounded back that thins out to a point. Lit as one smooth roll."""
    p = spline(path, steps)
    t = np.linspace(0, 1, steps)
    away = unit(p - (np.array([HAIR_U, HAIR_V - 0.03, 0]) if mid is None else mid))
    way = unit(np.gradient(p, axis=0))
    side = np.cross(way, away)
    # The roll follows on from ring to ring, so a lock that turns outwards never flips over.
    for i in range(1, steps):
        side[i] += 1.2 * (side[i - 1] - way[i] * (way[i] @ side[i - 1])) / max(np.linalg.norm(side[i - 1]), 1e-6) * 0.6
        side[i] /= max(np.linalg.norm(side[i]), 1e-6)
    side = unit(side)
    up = np.cross(side, way)
    # Smooth over the twist, so a curl turns without a kink.
    w = width * np.interp(t, [0, belly[0], belly[1], 0.88, 1], [ends[0], 1, 0.92, 0.50, ends[1]])
    s = np.linspace(-1, 1, cols)
    rings = p[:, None] + side[:, None] * (s[:, None] * w[:, None, None]) + up[:, None] * ((1 - s[:, None] ** 2) * high - 0.10) * w[:, None, None]
    normal = unit(up[:, None] * 0.35 + side[:, None] * s[:, None] * 0.45 + away[:, None] * 1.0)
    turn = lambda q: (from_head(q) - from_head(np.zeros(3))) / HEAD
    # Seen from the side the crown would lie in grazing light all over.
    normal[..., 1] = np.where(normal[..., 1] > 0, normal[..., 1] * 0.45, normal[..., 1])
    normal = unit(normal)
    # The flat underside is the last share of the way round.
    u, v = np.meshgrid(np.arange(cols) / cols, t)
    core = np.repeat(rings.mean(1, keepdims=True), cols, 1)
    g.grid("lock", from_head(rings), rigid("head"), out=from_head(core).reshape(-1, 3), local=np.column_stack([u.ravel() + np.floor(seed * 100), v.ravel()]), normal=turn(normal).reshape(-1, 3))
    if hollow:
        # Its own dark underside where the tip lifts off, so it is never a lit shell from the inner side.
        pick = np.arange(steps // 2, steps)
        g.grid("under", from_head(rings[pick][:, [0, -1]] - up[pick, None] * 0.005), rigid("head"), closed=False, out=from_head(p[pick].repeat(2, 0) + up[pick].repeat(2, 0) * 0.05), normal=-turn(up[pick].repeat(2, 0)), local=np.column_stack([np.tile([0, 1.0], len(pick)), np.repeat(t[pick], 2)]))


def swept(rows):
    """Lock points given by bearing, height and distance from the scalp."""
    r = np.array(rows, float)
    return on_hair(r[:, 0], r[:, 1], r[:, 2])


# Bearing (0 ahead, positive to her right), height, distance; then half width.
LAID = [
    # The fringe parts high on her left and sweeps over the brow to her right ear.
    ([(-24, 0.326, -0.004), (0, 0.328, 0.014), (26, 0.306, 0.024), (52, 0.266, 0.026), (76, 0.232, 0.020), (98, 0.208, 0.008)], 0.048),
    ([(-26, 0.312, -0.004), (-6, 0.300, 0.018), (16, 0.270, 0.026), (40, 0.236, 0.026), (62, 0.210, 0.020), (84, 0.194, 0.008)], 0.044),
    ([(-27, 0.296, -0.004), (-14, 0.272, 0.016), (2, 0.243, 0.022), (20, 0.219, 0.020), (38, 0.200, 0.015), (57, 0.184, 0.008)], 0.032),
    # The smaller share falls to her left.
    ([(-27, 0.320, -0.004), (-43, 0.298, 0.020), (-57, 0.258, 0.026), (-68, 0.214, 0.022), (-82, 0.186, 0.012)], 0.042),
    # Over the crown and back to the bun.
    ([(14, 0.340, -0.004), (56, 0.326, 0.018), (92, 0.292, 0.026), (126, 0.288, 0.022), (156, 0.320, 0.008)], 0.048),
    ([(-34, 0.336, -0.004), (-66, 0.320, 0.018), (-96, 0.290, 0.026), (-128, 0.288, 0.022), (-156, 0.320, 0.008)], 0.048),
    # Broad rolls combed from behind the ears round the back and up to the bun.
    ([(100, 0.196, 0.000), (122, 0.170, 0.022), (146, 0.190, 0.028), (164, 0.236, 0.026), (176, 0.290, 0.012)], 0.062),
    ([(-100, 0.196, 0.000), (-122, 0.170, 0.022), (-146, 0.190, 0.028), (-164, 0.236, 0.026), (-176, 0.290, 0.012)], 0.062),
    ([(104, 0.128, -0.004), (128, 0.094, 0.018), (154, 0.104, 0.028), (178, 0.140, 0.030), (-160, 0.186, 0.016)], 0.062),
    ([(-106, 0.128, -0.004), (-126, 0.092, 0.018), (-150, 0.080, 0.024), (-172, 0.084, 0.026), (168, 0.100, 0.012)], 0.056),
    ([(92, 0.262, 0.000), (112, 0.252, 0.024), (132, 0.268, 0.028), (150, 0.300, 0.018), (166, 0.332, 0.004)], 0.056),
    ([(-92, 0.262, 0.000), (-112, 0.252, 0.024), (-132, 0.268, 0.028), (-150, 0.300, 0.018), (-166, 0.332, 0.004)], 0.056),
]
# Loose strands that frame the face and curl at the nape.
LOOSE = [
    ([(54, 0.214, 0.008), (59, 0.170, 0.020), (60, 0.124, 0.017), (55, 0.080, 0.018), (50, 0.046, 0.024), (57, 0.018, 0.028), (68, 0.024, 0.038)], 0.0205),
    ([(62, 0.200, 0.006), (68, 0.156, 0.010), (69, 0.116, 0.010), (65, 0.084, 0.016)], 0.0150),
    ([(-54, 0.224, 0.012), (-62, 0.176, 0.024), (-66, 0.128, 0.022), (-62, 0.082, 0.022), (-54, 0.046, 0.030), (-60, 0.020, 0.034), (-70, 0.028, 0.042)], 0.0205),
    ([(118, 0.092, 0.000), (112, 0.056, 0.018), (106, 0.024, 0.026), (112, 0.000, 0.034), (122, 0.004, 0.046)], 0.0150),
    ([(-118, 0.092, 0.000), (-112, 0.056, 0.018), (-106, 0.022, 0.026), (-113, -0.002, 0.034), (-124, 0.004, 0.046)], 0.0150),
    ([(146, 0.070, 0.006), (150, 0.036, 0.016), (143, 0.006, 0.020), (150, -0.012, 0.032)], 0.0145),
    ([(-150, 0.070, 0.006), (-153, 0.036, 0.016), (-146, 0.004, 0.020), (-154, -0.014, 0.032)], 0.0145),
]
BUN = np.array([-0.146, 0.350, 0.0])
BUN_R = np.array([0.114, 0.094, 0.120])
# The knot leans back over the nape.
LEAN = 0.42


def on_bun(bearing, lift, off=0.0):
    a, b = np.radians(bearing), np.radians(lift)
    d = np.stack([np.cos(a) * np.cos(b), np.sin(b), np.sin(a) * np.cos(b)], -1)
    d = d * (BUN_R + np.asarray(off, float)[..., None] if np.ndim(off) else BUN_R + off)
    return BUN + np.stack([d[..., 0] * np.cos(LEAN) - d[..., 1] * np.sin(LEAN), d[..., 0] * np.sin(LEAN) + d[..., 1] * np.cos(LEAN), d[..., 2]], -1)


# Single hairs that spring off the outline: bearing, height, distance at root, middle and tip.
STRAY = [
    [(-8, 0.330, 0.010), (-2, 0.342, 0.030), (10, 0.338, 0.052)], [(30, 0.310, 0.022), (40, 0.318, 0.046), (54, 0.306, 0.064)], [(-60, 0.262, 0.024), (-70, 0.262, 0.046), (-82, 0.246, 0.060)],
    [(122, 0.250, 0.024), (128, 0.236, 0.050), (124, 0.212, 0.066)], [(134, 0.120, 0.020), (138, 0.086, 0.042), (132, 0.056, 0.050)], [(-136, 0.120, 0.020), (-140, 0.090, 0.042), (-134, 0.060, 0.050)],
]
# The strands wind round the knot; bearing, lift over its middle, distance; half width.
WOUND = [
    ([(150, -34), (100, -14), (50, 2), (0, 10), (-50, 6), (-96, -10)], 0.036),
    ([(-150, -34), (-100, 4), (-50, 26), (0, 38), (60, 34), (112, 10)], 0.035),
    ([(60, -40), (20, -24), (-26, -18), (-70, -24), (-112, -34)], 0.032),
    ([(-60, 52), (-120, 38), (180, 26), (130, 8), (90, -16)], 0.036),
    ([(100, 34), (100, 62), (100, 90), (100, 118), (100, 148)], 0.044),
    ([(120, 44), (60, 66), (-40, 64), (-110, 40), (-150, 8)], 0.032),
]


def shell(g, n, rows, relief):
    """Combed hair from the hairline up to the foot of the bun, in rolls that lean towards it."""
    t = np.arange(n) * 2 * np.pi / n
    out = []
    for k in rows:
        low = rim_v(t)
        v = low + (0.340 - low) * np.sin(np.clip(k, 0, 1) * np.pi / 2) ** 1.1
        off = np.full(n, 0.0 if k > 0 else -0.024) + (relief * np.sin(t * 8 + 2.4 * k) * np.sin(np.clip(k, 0, 1) * np.pi) ** 0.5 if k > 0 else 0)
        out.append(on_hair(np.degrees(t), v, off))
    g.grid("hair", from_head(out), rigid("head"), caps=(False, True), out=from_head([HAIR_U, 0.15, 0]), local=np.column_stack([np.tile(t, len(rows)), np.repeat(np.array(rows, float), n)]))


def ball(g, n, lifts, grow=1.0, sink=0.0):
    t = np.arange(n) * 360 / n
    rings = [BUN + (on_bun(t, np.full(n, float(b)), 0.0) - BUN) * grow - [0, sink, 0] for b in lifts]
    g.grid("knot", from_head(rings), rigid("head"), caps=(False, True), out=from_head(BUN), local=np.column_stack([np.tile(np.radians(t), len(lifts)), np.repeat(np.array(lifts) / 90.0, n)]))


def far_hair(g):
    if g.lod == 1:
        turns = np.array([0, 28, 54, 74, 96, 124, 154, 180, -154, -124, -96, -74, -54, -28.0])
        hem = [0.214, 0.232, 0.200, 0.070, 0.192, 0.040, 0.020, 0.030, 0.020, 0.040, 0.192, 0.060, 0.150, 0.200]
        rows = [on_hair(turns, hem, np.where(np.abs(turns) < 60, -0.014, 0.010)), on_hair(turns, np.maximum(np.array(hem) + 0.05, 0.215), 0.026), on_hair(turns, np.full(14, 0.328), 0.012)]
    else:
        turns = np.array([0, 58, 96, 132, 180, -132, -96, -58.0])
        hem = [0.226, 0.165, 0.180, 0.030, 0.026, 0.030, 0.180, 0.160]
        rows = [on_hair(turns, hem, np.where(np.abs(turns) < 60, -0.010, 0.010)), on_hair(turns, np.full(8, 0.266), 0.020), on_hair(turns, np.full(8, 0.326), 0.006)]
    n = len(turns)
    t = np.radians(turns)
    g.grid("hair", from_head(rows), rigid("head"), caps=(False, True), out=from_head([HAIR_U, 0.15, 0]), local=np.column_stack([np.tile(t, len(rows)), np.repeat(np.linspace(0.1, 0.9, len(rows)), n)]))
    under = np.vstack([from_head(rows[0]), from_head([[0.02, 0.170, 0]])])
    behind = [i for i in range(n) if min(turns[i] % 360, turns[(i + 1) % n] % 360 or 360) >= 90 and max(turns[i] % 360, turns[(i + 1) % n] % 360) <= 270]
    g.add("under", under, [(i, (i + 1) % n, n) for i in behind], rigid("head"), out=from_head([0, 0.34, 0]), normal=np.tile(unit(np.array([0.8, -0.6, 0])), (n + 1, 1)))
    if g.lod == 1:
        ball(g, 8, (-30, 10, 50), 1.10, 0.012)
        pencil(g)
    else:
        ball(g, 5, (-34, 36), 1.14, 0.040)


PENCIL = np.array([-0.044, 0.190, 0.186]), np.array([0.092, 0.254, 0.176])


def pencil(g):
    """Tucked behind her right ear: tip in the hair, eraser out in front."""
    a, b = PENCIL
    n = 6 if g.lod == 0 else 3
    r = 0.0112
    stops = (0.0, 0.70, 0.70, 0.83, 0.83, 0.98, 1.0) if g.lod == 0 else (0.0, 1.0)
    wide = (1.0, 1.0, 1.10, 1.10, 1.02, 1.02, 0.70) if g.lod == 0 else (1.2, 1.2)
    p = tube([(*(a + (b - a) * t), r * w, r * w) for t, w in zip(np.array(stops) + np.arange(len(stops)) * 1e-4, wide)], n, up=(0, 0, 1.0))
    t = np.array(stops) + (0.002 * np.array([0, -1, 1, -1, 1, 0, 0]) if g.lod == 0 else 0)
    g.grid("pencil", from_head(p), rigid("head"), caps=(False, True), out=np.repeat(from_head(a + (b - a) * np.array(stops)[:, None]), n, 0).tolist() + [from_head(a).tolist()], local=np.vstack([np.column_stack([np.tile(np.arange(n) / n, len(stops)), np.repeat(t, n)]), [[0, 1.0]]]))


def hair(g):
    if g.lod:
        far_hair(g)
        return
    shell(g, 28, (-0.02, 0.10, 0.30, 0.52, 0.76), 0.004)
    ball(g, 12, (-50, -2, 56))
    # The dark inner side of the hair, towards the neck.
    b = np.array([98, 116, 146, 180, 214, 244, 262.0])
    inner = from_head([on_hair(b, np.full(7, 0.200), -0.030), on_hair(b, rim_v(np.radians(b)), -0.0235)])
    near = from_head(np.stack([on_hair(b, np.full(7, 0.150), -0.060)] * 2))
    g.grid("under", inner, rigid("head"), closed=False, out=2 * inner.reshape(-1, 3) - near.reshape(-1, 3), normal=unit(near - inner).reshape(-1, 3))
    for i, (rows, w) in enumerate(LAID):
        lock(g, swept(rows), w, 0.01 * i, steps=7, cols=4, high=0.24, ends=(0.55, 0.10 if i in (0, 1, 2, 3) else 0.35), belly=(0.25, 0.75))
    for i, (rows, w) in enumerate(LOOSE):
        lock(g, swept(rows), w, 0.01 * (i + 20), steps=8 if len(rows) > 5 else 6, cols=3)
    for i, (rows, w) in enumerate(WOUND):
        r = np.array(rows, float)
        lock(g, on_bun(np.degrees(np.unwrap(np.radians(r[:, 0]))), r[:, 1], np.array([0.0, *[0.010] * (len(r) - 2), 0.0])), w, 0.01 * (i + 40), steps=7, cols=4, high=0.30, ends=(0.5, 0.4), belly=(0.25, 0.75), mid=BUN)
    for i, rows in enumerate(STRAY):
        lock(g, swept(rows), 0.0030, 0.01 * (i + 60), steps=3, cols=2, high=0.0, ends=(1.0, 0.05), belly=(0.2, 0.5))
    for i, (b, up) in enumerate(((20, 60), (-120, 40))):
        lock(g, on_bun(np.array([b, b + 26, b + 60.0]), np.array([up, up + 4, up - 8.0]), np.array([0.006, 0.026, 0.036])), 0.0030, 0.01 * (i + 70), steps=3, cols=2, high=0.0, ends=(1.0, 0.05), belly=(0.2, 0.5), mid=BUN)
    pencil(g)
    # A small gold hoop.
    a = np.arange(6) * 2 * np.pi / 6
    for side in (-1, 1):
        c = np.array([-0.002, 0.086, side * 0.126])
        ring = lambda r, z: np.column_stack([c[0] + np.cos(a) * r, c[1] + np.sin(a) * r, np.full(6, c[2] + z)])
        g.grid("hoop", from_head([ring(0.0125, -0.002), ring(0.0165, -0.002), ring(0.0145, 0.002), ring(0.0125, -0.002)]), rigid("head"), out=np.tile(from_head(np.column_stack([c[0] + np.cos(a) * 0.0145, c[1] + np.sin(a) * 0.0145, np.full(6, c[2])])), (4, 1)))


# ---------------------------------------------------------------- blouse
TRUNK = [
    # y, half width, front, back
    (0.545, 0.150, 0.118, -0.128), (0.600, 0.150, 0.120, -0.126), (0.660, 0.140, 0.116, -0.112), (0.720, 0.134, 0.114, -0.106), (0.790, 0.138, 0.114, -0.108), (0.860, 0.146, 0.114, -0.112),
    (0.920, 0.152, 0.110, -0.112), (0.965, 0.146, 0.098, -0.106), (1.000, 0.126, 0.080, -0.094), (1.026, 0.094, 0.062, -0.076), (1.044, 0.066, 0.050, -0.058),
]


def trunk_at(turn, y, off=0.0, power=0.86):
    w, f, b = curve(TRUNK, y)
    s, c = np.sin(turn), np.cos(turn)
    mid, half = (f + b) / 2, (f - b) / 2
    # The open collar dips to a V in front.
    y = y - 0.034 * step(0.985, 1.040, y) * np.clip(c, 0, 1) ** 6
    return np.stack([mid + spow(c, power) * (half + off), y * np.ones_like(turn), spow(s, power) * (w + off)], -1)


def trunk_weights(points):
    return [between("hip", "torso", step(0.585, 0.760, p[1])) for p in points]


def blouse_fold(t, y):
    """Soft cloth gathered at the waist, in metres; the paint shades the same folds."""
    return 0.0055 * np.sin(t * 7 + y * 26) * step(0.84, 0.72, y)


def shirt(g):
    n = [16, 7, 6][g.lod]
    t = np.arange(n) * 2 * np.pi / n + (0 if g.lod == 0 else np.pi / n)
    ys = [[0.555, 0.650, 0.740, 0.800, 0.860, 0.920, 0.965, 1.000, 1.026, 1.044], [0.60, 0.80, 0.95, 1.030], [0.575, 0.88, 1.02]][g.lod]
    rows = []
    for y in ys:
        r = trunk_at(t, np.full(n, float(y)), 0.0 if g.lod == 0 else 0.004)
        if g.lod == 0:
            soft = blouse_fold(t, y)
            r += np.column_stack([soft * np.cos(t), 0 * t, soft * np.sin(t)])
        rows.append(r)
    g.grid("shirt", rows, trunk_weights, caps=(False, g.lod > 0), out=np.array([0.0, 0.80, 0]))
    if g.lod == 2:
        return
    # The collar: a stand round the neck and two leaves folded over it, open at the throat.
    m = 15 if g.lod == 0 else 7
    k = np.linspace(-1, 1, m)
    turn = np.pi + k * (np.pi - 0.40)
    a = np.abs(k)
    fall = step(0.35, 0.95, a)
    rows = []
    for w, d, cx, back, front in ((0.055, 0.052, -0.004, 1.026, 0.985), (0.063, 0.061, -0.002, 1.068, 1.018), (0.074, 0.073, -0.002, 1.065, 1.015), (0.119, 0.114, 0.000, 1.036, 0.984)):
        outer = w > 0.08
        spread_ = 1 + (0.06 * step(0.62, 0.96, a) if outer else 0)
        rows.append(np.column_stack([cx + np.cos(turn) * d * (1 + (0.17 * step(0.90, 1, a) - 0.05 * step(0.55, 0.75, a) * step(0.95, 0.85, a) if outer else 0)), back + (front - back) * fall, np.sin(turn) * w * spread_ + (np.sign(k) * -0.016 * step(0.8, 1, a) if outer else 0)]))
    rows = rows if g.lod == 0 else [rows[1], rows[3]]
    g.grid("collar", rows, rigid("torso"), closed=False, out=np.repeat([[0.0, 0.98, 0]], m * len(rows), 0), local=np.column_stack([np.tile(np.linspace(0, 1, m), len(rows)), np.repeat(np.linspace(0, 1, len(rows)), m)]))
    if g.lod == 0:
        # Inside the neck, at the ring that still belongs to the chest.
        wound(g, np.array([0.001, 1.034, 0.0]), np.array([0.10, 1.0, 0.0]), 0.0485, rigid("torso"), tip=np.array([-0.004, 1.088, 0.0]))


# ---------------------------------------------------------------- apron
HEM = 0.424
APRON = [
    # y, half width, front, back: it hugs the waist, swells over the hips and turns in again at the hem
    (0.424, 0.221, 0.150, -0.160), (0.440, 0.230, 0.157, -0.168), (0.490, 0.231, 0.158, -0.170), (0.545, 0.211, 0.152, -0.164), (0.595, 0.178, 0.143, -0.150), (0.640, 0.156, 0.132, -0.131),
    (0.690, 0.146, 0.126, -0.120), (0.740, 0.145, 0.125, -0.117), (0.800, 0.148, 0.125, -0.119), (0.860, 0.156, 0.125, -0.122), (0.915, 0.162, 0.121, -0.122), (0.955, 0.158, 0.112, -0.116),
]


def apron_reach(y):
    """Bearing of its side edge: a bib above, nearly closed behind below the waist."""
    return np.radians(np.interp(y, [0.424, 0.60, 0.66, 0.72, 0.78, 0.84, 0.90, 0.955], [172, 172, 158, 112, 78, 58, 45, 40]))


def apron_fold(t, y):
    """Hangs in soft pleats that deepen to the hem, with a sag across the belly."""
    return 0.0090 * step(0.64, 0.47, y) * np.sin(t * 5 + 0.9 + 6 * (0.6 - y)) + 0.0060 * np.sin(y * 58 + 1.9 * t + 0.8 * np.sin(t * 3)) * step(0.80, 0.70, y) * step(0.52, 0.62, y)


def apron_at(t, y, off=0.0):
    w, f, b = curve(APRON, y)
    s, c = np.sin(t), np.cos(t)
    k = off + apron_fold(t, y)
    # The hem dips and lifts a little.
    y = y + 0.011 * np.sin(t * 2.6 + 0.5) * step(0.50, 0.43, y)
    return np.stack([(f + b) / 2 + spow(c, 0.88) * (f - b) / 2 + k * c, y * np.ones_like(t), spow(s, 0.88) * w + k * s], -1)


def drape():
    """How the cloth hangs, by bearing and height: fitted by drape.py to a cloth laid over the moving legs."""
    return json.loads((Path(__file__).with_name("drape.json")).read_text())


def apron_weights(points):
    """Skin weights of the hanging cloth, read off the fitted table."""
    DRAPE = drape()
    p = np.asarray(points, float)
    table = RegularGridInterpolator((DRAPE["y"], DRAPE["a"]), np.array(DRAPE["w"]), bounds_error=False, fill_value=None)
    a = np.clip(np.arctan2(p[:, 2] / 0.20, p[:, 0] / 0.17), DRAPE["a"][0], DRAPE["a"][-1])
    out = []
    for row in np.clip(table(np.column_stack([np.clip(p[:, 1], DRAPE["y"][0], DRAPE["y"][-1]), a])), 0, 1):
        row = np.where(row >= max(np.sort(row)[-4], 0.02), row, 0)
        out.append([(n, round(float(w), 4)) for n, w in zip(DRAPE["bones"], row / row.sum()) if w > 0])
    return out


def laid(g, points, parts, off):
    """Points moved onto the outside of the sheets already built."""
    f = np.array([t for t in g.f if g.part[t[0]] in parts])
    v = np.array(g.v)[f]
    share = np.array([(i, j, 6 - i - j) for i in range(7) for j in range(7 - i)]) / 6.0
    far = np.einsum("kc,tcx->tkx", share, v).reshape(-1, 3)
    out = []
    for p, off in zip(points, np.broadcast_to(off, len(points))):
        d = unit(p - np.array([0.0, 0.90, p[2] * 0.75]))
        rel = far - p
        near = np.linalg.norm(rel - np.outer(rel @ d, d), axis=1) < 0.014
        out.append(p + d * ((rel[near] @ d).max() + off) if near.any() else p)
    return np.array(out)


def apron(g):
    core = lambda rows: np.tile([[0.0, 0.0, 0.0]], (rows.size // 3, 1)) + np.column_stack([0 * rows.reshape(-1, 3)[:, 0], rows.reshape(-1, 3)[:, 1], 0 * rows.reshape(-1, 3)[:, 0]])
    if g.lod:
        n = 9 if g.lod == 1 else 7
        ys = (HEM, 0.60, 0.70, 0.93) if g.lod == 1 else (HEM, 0.68, 0.93)
        rows = np.array([apron_at(np.linspace(-1, 1, n) * apron_reach(y), np.full(n, y), 0.014 if g.lod == 1 else 0.018) for y in ys])
        g.grid("apron", rows, apron_weights, closed=False, out=core(rows), local=np.array([(a, y) for y in ys for a in np.linspace(-1, 1, n) * apron_reach(y)]))
        t = np.linspace(-1, 1, 6 if g.lod == 1 else 5) * apron_reach(HEM)
        rows = np.array([apron_at(t, np.full(len(t), y), -0.022) for y in (HEM, 0.56)])
        if g.lod == 1:
            g.grid("lining", rows, apron_weights, closed=False, out=core(rows) * [0, 1, 0] + (rows.reshape(-1, 3) - core(rows)) * 2)
        return
    ys = np.array([HEM + 0.004, HEM, 0.434, 0.480, 0.545, 0.605, 0.645, 0.690, 0.735, 0.785, 0.840, 0.895, 0.950, 0.954])
    n = 19
    # Closer columns in front, where the thighs lift it.
    u = np.linspace(-1, 1, n - 4)
    s = np.concatenate([[-1.0, -1.0], 0.97 * np.sign(u) * np.abs(u) ** 1.15, [1.0, 1.0]])
    rows, local = [], []
    for i, y in enumerate(ys):
        off = np.zeros(n)
        off[[0, -1]] = -0.010
        if i in (0, len(ys) - 1):
            off[:] = -0.010
        t = s * apron_reach(y)
        rows.append(apron_at(t, np.full(n, y), off))
        local += [(a, y) for a in t]
    rows = np.array(rows)
    ref = core(rows)
    ref[:n] += [0, 0.03, 0]
    g.grid("apron", rows, apron_weights, closed=False, out=ref, local=np.array(local))
    # Its inner side, seen under the swinging hem.
    t = np.linspace(-1, 1, 12) * apron_reach(HEM)
    rows = np.array([apron_at(t, np.full(12, y), -0.011) for y in (HEM + 0.003, 0.480, 0.535)])
    g.grid("lining", rows, apron_weights, closed=False, out=core(rows) + (rows.reshape(-1, 3) - core(rows)) * 2, normal=unit((core(rows) - rows.reshape(-1, 3)) * [1, 0, 1] + [0, -0.05, 0]))

    def strap(side):
        # From the corner of the bib over the shoulder, under the collar, to the nape.
        p = np.array([(0.1225, 0.928, 0.060), (0.117, 0.955, 0.066), (0.108, 0.987, 0.074), (0.088, 1.014, 0.083), (0.050, 1.034, 0.089), (0.004, 1.041, 0.090), (-0.046, 1.033, 0.085), (-0.094, 0.993, 0.066), (-0.116, 0.930, 0.030)]) * [1, 1, side]
        p[1:-1] = laid(g, p[1:-1], ("shirt", "sleeve"), np.array([0.0040, 0.0030, -0.016, -0.016, -0.016, -0.010, 0.0035]))
        way = unit(np.gradient(p, axis=0))
        up = unit(p - [0, 0.90, 0] - np.outer(p[:, 2], [0, 0, 0.9]))
        up = unit(up - way * (up * way).sum(1)[:, None])
        across = np.array([0, 0, 1.0]) * side
        rows = [p + across * 0.0205 * a + up * h for a, h in ((-1, -0.006), (-0.92, 0.0040), (0.92, 0.0040), (1, -0.006))]
        m = len(p)
        g.grid("strap", np.array(rows), rigid("torso"), closed=False, out=np.tile(p - up * 0.03, (4, 1)), local=np.column_stack([np.repeat([0, 0.06, 0.94, 1], m), np.tile(np.linspace(0, 1, m), 4)]))

    g.both(strap)
    # The pale pen pocket on her left.
    o = unit(np.array([1.0, 0.02, -0.40]))
    a = unit(np.cross([0, 1, 0], o))
    u = np.cross(o, a)
    c = apron_at(np.array(-0.57), np.array(0.862)) + o * 0.001
    corner = np.array([(-1, -0.86), (-0.70, -1), (0.70, -1), (1, -0.86), (1, 0.90), (0.86, 1), (-0.86, 1), (-1, 0.90)])
    rows = [[c + a * x * 0.034 * k + u * y * 0.074 * k + o * (h - 0.010 * x * x) for x, y in corner] for k, h in ((1.0, -0.006), (1.0, 0.0050), (0.88, 0.0085))]
    g.grid("pouch", rows, rigid("torso"), normal=pillow(rows, c, o, 0.5), caps=(False, True), out=c - o * 0.04, local=np.vstack([np.tile(corner, (3, 1)), [[0, 0]]]))
    # The bow behind: two loops, two tails.
    knot = np.array([-0.132, 0.672, 0.0])
    ring = lambda q, r: q + r
    for side in (-1, 1):
        p = np.array([(0, 0, 0), (-0.026, 0.030, 0.040), (-0.034, 0.030, 0.084), (-0.030, -0.006, 0.100), (-0.026, -0.030, 0.076), (-0.010, -0.010, 0.0)]) * [1, 1, side] + knot
        hold = lambda points: [between("hip", "torso", 0.5)] * len(points)
        for sign in (1, -1):
            wide = np.array([0.012, 0.022, 0.026, 0.026, 0.024, 0.012])
            lift = np.cross(unit(np.gradient(p, axis=0)), [0, 1.0, 0])
            rows = [p * [1, 1, 1] + np.array([-1.0, 0.25, 0]) * wide[:, None] * s_ - unit(np.array([0, 0.3, 1.0]) * [1, 1, side]) * (0 if sign > 0 else 0.004) for s_ in (-1, 1)]
            g.grid("bow", rows, hold, closed=False, out=np.tile(knot + [0.0, 0.0, 0.055 * side], (12, 1)) if sign > 0 else 2 * np.array(rows).reshape(-1, 3) - (knot + [0.0, 0.0, 0.055 * side]), local=np.column_stack([np.repeat([0, 1.0], 6), np.tile(np.linspace(0, 1, 6), 2)]))
        q = np.array([(0, 0, 0.004), (-0.020, -0.060, 0.026), (-0.030, -0.120, 0.040), (-0.042, -0.176, 0.046)]) * [1, 1, side] + knot
        for sign in (1, -1):
            rows = [q + np.array([0, 0, 1.0]) * w - [0.002 * sign, 0, 0] for w in (-0.019, 0.019)]
            g.grid("bow", rows, lambda points: [between("hip", "legR" if side > 0 else "legL", 0.35 * step(0.60, 0.50, p[1])) for p in points], closed=False, out=np.array(rows).reshape(-1, 3) + [0.05 * sign, 0, 0], local=np.column_stack([np.repeat([0, 1.0], 4), np.tile(np.linspace(0, 1, 4), 2)]))
    a = np.arange(6) * np.pi / 3
    g.grid("bow", [np.column_stack([np.full(6, knot[0] + x), knot[1] + np.sin(a) * 0.021 * k, np.cos(a) * 0.019 * k]) for x, k in ((0.010, 1.0), (-0.024, 1.0), (-0.032, 0.6))], rigid("hip"), caps=(False, True), out=knot)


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
    (-0.006, 0.958, 0.066, 0.0530, 0.0740, 0), (-0.006, 0.950, 0.114, 0.0670, 0.0840, 0.05), (-0.004, 0.938, 0.156, 0.0730, 0.0870, 0.25), (0, 0.917, 0.193, 0.0780, 0.0910, 0.6), (0.004, 0.888, 0.226, 0.0790, 0.0920, 0.9), (0.008, 0.852, 0.252, 0.0740, 0.0860, 1),
    (0.012, 0.826, 0.265, 0.0740, 0.0860, 1), (0.013, 0.808, 0.273, 0.0850, 0.0970, 1), (0.018, 0.752, 0.298, 0.0830, 0.0950, 1), (0.018, 0.740, 0.303, 0.0690, 0.0810, 1), (0.014, 0.786, 0.283, 0.0460, 0.0550, 1),
]


def sleeve(g):
    n = [12, 5, 4][g.lod]

    def one(side):
        k = side_of(side)
        path = SLEEVE if g.lod == 0 else [SLEEVE[i] for i in ((0, 3, 5, 8) if g.lod == 1 else (0, 4, 8))]
        rings = tube([p[:5] for p in path], n)
        if g.lod == 0:
            # The cuff's rings lean alike, square to the arm.
            d = unit(np.array(SLEEVE[8][:3]) - np.array(SLEEVE[5][:3]))
            base = tube([SLEEVE[i][:5] for i in (4, 5, 8)], n)[1] - np.array(SLEEVE[5][:3])
            base = base - np.outer(base @ d, d)
            for i in range(6, 11):
                rings[i] = np.array(SLEEVE[i][:3]) + base * SLEEVE[i][3] / SLEEVE[5][3]
            a = np.arange(n) * 2 * np.pi / n
            for i in (2, 3, 4, 5):
                rings[i] += (0.0075 * np.sin(a * 3 + i * 1.7))[:, None] * unit(rings[i] - np.array(path[i][:3]))
        elbow, wrist, shoulder = J["foreArm" + k], J["hand" + k], J["arm" + k]
        bend = unit(unit(wrist - elbow) + unit(elbow - shoulder))

        def hold(points):
            out = []
            for i, p in enumerate(points):
                t = path[min(i // n, len(path) - 1)][5]
                e = 0.55 * step(-0.045, 0.050, (p - elbow) @ bend)
                out.append(between("torso", "arm" + k, t) if t < 0.999 else between("arm" + k, "foreArm" + k, e))
            return out

        mirror = np.array([1, 1, side])
        if g.lod == 0:
            way = unit(np.array([0.03, -0.45, 0.89]))
            at = np.array([-0.003, 0.936, 0.146])
            wound(g, at * mirror, way * mirror, 0.056, rigid("torso"), 1.12)
            wound(g, elbow + bend * 0.014, bend, 0.042, rigid("arm" + k))
            hand = hand_frame(side)[2]
            wound(g, wrist - hand * 0.014, hand, 0.0310, rigid("foreArm" + k))
        m = len(rings)
        around = np.column_stack([np.tile(np.arange(n) / n, m), np.repeat(np.arange(m) / (m - 1), n)])
        mid = np.repeat([p[:3] for p in path], n, 0) * mirror
        if g.lod == 0:
            mid[-n:] = (rings[-1] * 2 - np.array(path[-1][:3])) * mirror
        if g.lod:
            g.grid("sleeve", rings * mirror, hold, caps=(False, True), out=np.vstack([mid, mid[:1]]))
            return
        g.grid("sleeve", rings * mirror, hold, local=around, out=mid)

    g.both(one)


def hand_frame(side):
    k = side_of(side)
    flip = np.array([1, 1, side])
    d = unit(np.array([0.16, -0.95, 0.12])) * flip
    thumb = np.array([1.0, 0.12, -0.42]) * flip
    thumb = unit(thumb - d * (d @ thumb))
    return J["foreArm" + k], J["hand" + k], d, thumb, np.cross(d, thumb) * side


HAND = 1.10
# Place across the palm, length, fan.
FINGERS = ((0.0335, 1.00, 0.36), (0.0115, 1.12, 0.11), (-0.0115, 1.06, -0.13), (-0.0325, 0.88, -0.40))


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
            path = [(*above(0.10), 0.042, 0.042), (*mid(0.92), 0.034, 0.037), (*hand(0.062), 0.027, 0.056), (*hand(0.140, 0, -0.030), 0.012, 0.036)]
            g.grid("arm", tube(path, m, up=thumb, side=side), weights, caps=(False, True), role=-1)
            g.grid("arm", tube([(*hand(0.010, 0.018), 0.021, 0.021), (*hand(0.068, 0.066, -0.010), 0.014, 0.014)], 3, up=back, side=side), rigid("hand" + k), caps=(False, g.lod == 1), role=-1)
            return
        path = [(*above(0.22), 0.030, 0.032), (*above(0.02), 0.034, 0.036), (*mid(0.27), 0.0400, 0.043), (*mid(0.84), 0.0320, 0.036), (*hand(0.000), 0.0310, 0.0385), (*hand(0.020, 0.002), 0.0325, 0.0480), (*hand(0.044, 0.001), 0.0315, 0.0545), (*hand(0.066, -0.001), 0.0265, 0.0530), (*hand(0.078, -0.002), 0.0170, 0.0470)]
        g.grid("arm", tube(path, 10, up=thumb, side=side), weights, caps=(False, True), role=-1, local=np.vstack([np.column_stack([np.tile(np.arange(10) / 10, 9), np.repeat(np.arange(9) / 8, 10)]), [[0, 1]]]))
        for i, (a, size, fan) in enumerate(FINGERS):
            way = unit(d + thumb * fan)
            at, ang, p = hand(0.056, a, 0.001), 0.02, []
            r = 0.0157 - 0.0016 * (i == 3)
            for length, turn, w in ((0.0, 0.0, 0.98), (0.034, 0.12, 1.0), (0.021, 0.20, 0.95), (0.014, 0.10, 0.84), (0.0065, 0.05, 0.50)):
                ang += turn * (1 + 0.18 * i)
                at = at + (way * np.cos(ang) - back * np.sin(ang)) * length * size * HAND
                p.append((*at, r * w, r * w))
            g.grid("finger", tube(p, 6, up=back, side=side), rigid("hand" + k), caps=(False, True), role=-1, local=np.vstack([np.column_stack([np.tile(np.arange(6) / 6 + i * 2, 5), np.repeat([0, 0.5, 0.76, 0.92, 1.0], 6)]), [[i * 2, 1]]]))
        p = [(*hand(0.004, 0.012, -0.004), 0.0215, 0.0230), (*hand(0.024, 0.034, -0.008), 0.0205, 0.0215), (*hand(0.042, 0.053, -0.012), 0.0168, 0.0205), (*hand(0.060, 0.068, -0.015), 0.0168, 0.0205), (*hand(0.072, 0.076, -0.017), 0.0140, 0.0140), (*hand(0.078, 0.079, -0.018), 0.0080, 0.0080)]
        g.grid("finger", tube(p, 6, up=back, side=side), rigid("hand" + k), caps=(False, True), role=-1, local=np.vstack([np.column_stack([np.tile(np.arange(6) / 6 + 8, 6), np.repeat([0, 0.3, 0.55, 0.78, 0.94, 1.0], 6)]), [[8, 1]]]))

    g.both(one)


# ---------------------------------------------------------------- legs
LEG = [
    # y, x, z, half width, half depth
    (0.585, -0.002, 0.070, 0.066, 0.108), (0.545, 0.000, 0.086, 0.080, 0.112), (0.490, 0.002, 0.106, 0.084, 0.106), (0.430, 0.004, 0.122, 0.086, 0.103), (0.380, 0.006, 0.135, 0.088, 0.102), (0.340, 0.006, 0.145, 0.086, 0.099), (0.305, 0.003, 0.152, 0.090, 0.102), (0.275, 0.000, 0.158, 0.085, 0.096),
    (0.262, -0.002, 0.160, 0.092, 0.103), (0.244, -0.003, 0.163, 0.101, 0.104), (0.212, -0.005, 0.167, 0.099, 0.102), (0.203, -0.006, 0.168, 0.084, 0.094), (0.228, -0.004, 0.166, 0.060, 0.068),
]
CUFF = 8


def leg_weights(k):
    def weights(points):
        out = []
        for p in points:
            if p[1] > 0.425:
                out.append(between("leg" + k, "hip", step(0.475, 0.590, p[1])))
            else:
                out.append(between("leg" + k, "shin" + k, step(0.410, 0.300, p[1])))
        return out

    return weights


def legs(g):
    n = [12, 6, 4][g.lod]
    t = np.arange(n) * 2 * np.pi / n + (np.pi / n if g.lod == 2 else 0)
    rows = LEG if g.lod == 0 else [LEG[i] for i in ((1, 4, 7, 10) if g.lod == 1 else (1, 5, 10))]

    def one(side):
        k = side_of(side)
        rings = np.array([np.column_stack([x + spow(np.cos(t), 0.93) * d, np.full(n, y), np.maximum(z + spow(np.sin(t), 0.93) * w, 0.004)]) for y, x, z, w, d in rows])
        if g.lod == 0:
            for i in range(3, 7):
                rings[i] += (0.0050 * np.sin(t * 3 + i * 2.1))[:, None] * unit(rings[i] - rings[i].mean(0))
                rings[i][:, 1] += 0.006 * np.sin(t * 2 + i * 1.7 + 0.6)
            rings[8:12, :, 1] += 0.004 * np.sin(t * 2 + 1.0)
        mirror = np.array([1, 1, side])
        axis = np.repeat([[r[1], r[0], r[2]] for r in rows], n, 0)
        if g.lod == 0:
            axis[-n:] = rings[-1] + (rings[-1] - axis[-n:])
        u, v = np.meshgrid(np.arange(n) / n, np.arange(len(rows)) / (len(rows) - 1))
        g.grid("leg", rings * mirror, leg_weights(k), caps=(False, g.lod == 1), out=np.vstack([axis, axis[-1:] + [0, 0.05, 0]]) * mirror if g.lod == 1 else axis * mirror, local=np.column_stack([u.ravel(), v.ravel()]))
        if g.lod == 0:
            wound(g, np.array([0.006, J["shinR"][1] + 0.010, 0.142]) * mirror, np.array([0.0, -1.0, 0.0]), 0.066, rigid("leg" + k))
            wound(g, np.array([0.000, J["legR"][1] - 0.030, 0.092]) * mirror, np.array([0.0, -1.0, 0.0]), 0.074, rigid("hip"), 1.15)
            # The sock between cuff and shoe.
            a = np.arange(9) * 2 * np.pi / 9
            c = J["footR"]
            ring = [np.column_stack([c[0] - 0.012 + np.cos(a) * d, np.full(9, y), (c[2] - 0.006 + np.sin(a) * d) * side]) for y, d in ((0.150, 0.046), (0.236, 0.050))]
            g.grid("sock", ring, lambda points: [between("foot" + k, "shin" + k, step(0.170, 0.232, p[1])) for p in points], local=np.column_stack([np.tile(a, 2), np.repeat([0, 1.0], 9)]))

    g.both(one)
    if g.lod == 2:
        # A plain block closes the seat between the trunk and the lifted legs.
        ring = lambda y, w, d: [(d, y, w), (-d, y, w), (-d, y, -w), (d, y, -w)]
        g.add("pelvis", [*ring(0.625, 0.112, 0.088), *ring(0.488, 0.094, 0.072)], [q for i in range(4) for q in ((i, (i + 1) % 4, 4 + (i + 1) % 4), (i, 4 + (i + 1) % 4, 4 + i))] + [(4, 5, 6), (4, 6, 7)], rigid("hip"), out=[0.0, 0.56, 0])
        return
    m = [10, 6][g.lod]
    t = np.arange(m) * 2 * np.pi / m
    ring = lambda y, w, f, b: np.column_stack([(f + b) / 2 + spow(np.cos(t), 0.9) * (f - b) / 2, np.full(m, y), spow(np.sin(t), 0.9) * w])
    rows = [ring(0.610, 0.144, 0.118, -0.122), ring(0.560, 0.146, 0.116, -0.124), ring(0.500, 0.070, 0.090, -0.098)]
    g.grid("pelvis", rows if g.lod == 0 else [rows[0], rows[2]], rigid("hip"), caps=(False, True), out=[0.0, 0.60, 0])


YAW = 0.16
HEEL, TOE = -0.090, 0.170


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


def shoes(g):
    n = [14, 6, 4][g.lod]
    t = np.arange(n) * 2 * np.pi / n + (np.pi / 4 if g.lod == 2 else 0)

    def one(side):
        k = side_of(side)
        ring = lambda *r, **m: boot_ring(t, *r, side=side, **m)
        foot = rigid("foot" + k)
        at = lambda a, h, w: boot_point(np.array(float(a)), float(h), np.array(float(w)), side)
        core = at(0.03, 0.05, 0.0)
        if g.lod:
            rows = [ring(0.0, HEEL, TOE, 0.071), ring(0.080, HEEL + 0.004, TOE - 0.004, 0.071), ring(0.245, HEEL + 0.030, 0.030, 0.044)]
            g.grid("upper", rows if g.lod == 1 else [rows[0], rows[2]], foot, caps=(True, g.lod == 2), out=core)
            return
        g.grid("sole", [ring(0.0, HEEL + 0.003, TOE - 0.003, 0.070), ring(0.006, HEEL, TOE, 0.073), ring(0.036, HEEL - 0.001, TOE + 0.001, 0.0735), ring(0.041, HEEL + 0.006, TOE - 0.006, 0.066)], foot, caps=(True, False), out=core)
        # A full round toe, then the throat climbs to the padded collar.
        upper = [ring(0.038, HEEL + 0.006, TOE - 0.006, 0.066), ring(0.062, HEEL + 0.002, TOE - 0.001, 0.0695), ring(0.084, HEEL + 0.002, TOE - 0.010, 0.066, waist=0.06), ring(0.100, HEEL + 0.004, TOE - 0.034, 0.058, waist=0.02),
                 ring(0.110, HEEL + 0.006, 0.108, 0.054, 0.004, waist=0.0), ring(0.128, HEEL + 0.010, 0.078, 0.052, 0.010, waist=0.0), ring(0.146, HEEL + 0.013, 0.054, 0.052, 0.012, waist=0.0), ring(0.158, HEEL + 0.012, 0.044, 0.054, 0.012, waist=0.0), ring(0.162, HEEL + 0.020, 0.034, 0.047, 0.010, waist=0.0), ring(0.134, HEEL + 0.030, 0.020, 0.038, waist=0.0)]
        mid = np.concatenate([np.tile(at(0.02, 0.07, 0.0), (7 * n, 1)), np.tile(at(-0.02, 0.150, 0.0), (n, 1)), np.tile(at(-0.024, 0.120, 0.0), (n, 1)), upper[9] + (upper[9] - at(-0.028, 0.150, 0.0))])
        g.grid("upper", upper, foot, out=mid)
        # The tongue stands up in front of the ankle.
        z = np.array([-0.036, -0.022, 0.0, 0.022, 0.036])
        rows = [[at(a - 0.10 * abs(w) - (0.006 if abs(w) > 0.025 else 0), h, w * s_) for w in z] for a, h, s_ in ((0.080, 0.128, 1.0), (0.064, 0.156, 1.05), (0.056, 0.186, 1.0), (0.048, 0.191, 0.9), (0.040, 0.164, 0.9))]
        g.grid("tongue", rows, foot, closed=False, out=np.concatenate([np.tile(at(0.02, 0.16, 0), (15, 1)), np.tile(at(0.04, 0.17, 0), (5, 1)), np.array(rows[4]) + (at(0.05, 0, 0) - at(0, 0, 0))]))
        # Fat white laces across it, and a bow.
        front = lambda h: np.interp(h, [0.092, 0.106, 0.128, 0.156, 0.176], [0.138, 0.113, 0.090, 0.070, 0.062])
        for i, h in enumerate((0.101, 0.119, 0.137, 0.155)):
            w = 0.030 - 0.0012 * i
            x = front(h)
            path = [(*at(x - 0.010, h - 0.001, -w), 0.0072, 0.0030), (*at(x + 0.0075, h + 0.005, 0.0), 0.0082, 0.0044), (*at(x - 0.010, h - 0.001, w), 0.0072, 0.0030)]
            g.grid("lace", tube(path, 3, up=(0.75, 0.66, 0)), foot)
        for q in (-1, 1):
            b = at(front(0.158) + 0.006, 0.160, 0.0)
            path = [(*(b + 0), 0.0060, 0.0060), (*at(front(0.158) + 0.008, 0.164, 0.018 * q), 0.0062, 0.0050), (*at(front(0.146) + 0.004, 0.148, 0.033 * q), 0.0062, 0.0046), (*at(front(0.128) - 0.006, 0.128, 0.040 * q), 0.0046, 0.0036)]
            g.grid("lace", tube(path, 3, up=(0.5, 1, 0)), foot, caps=(False, True))

    g.both(one)


def sculpt(lod):
    g = Body(lod)
    head(g)
    hair(g)
    shirt(g)
    sleeve(g)
    apron(g)
    arms(g)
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
    # Authored rolls keep half of their true facing: turned away from the viewer they would glow in the edge light.
    mix = np.where((g.part == "lock")[:, None], unit(own + 0.15 * n), own)
    n = np.where(np.isfinite(own), mix, n)
    a, b = np.flatnonzero(g.part == "shirt"), np.flatnonzero(g.part == "sleeve")
    old = n.copy()
    for one, two in ((a, b), (b, a)):
        far, i = cKDTree(g.v[two]).query(g.v[one], k=3)
        share = 0.5 * step(0.100, 0.020, far[:, :1])
        n[one] = unit(old[one] * (1 - share) + old[two][i].mean(1) * share)
    return n


if __name__ == "__main__":
    for lod in range(3):
        b = sculpt(lod)
        names, count = np.unique(b.part[b.f[:, 0]], return_counts=True)
        print(lod, len(b.f), dict(zip(names.tolist(), count.tolist())), b.v.min(0).round(3), b.v.max(0).round(3))
