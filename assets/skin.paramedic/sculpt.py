"""Paramedic, authored from nothing on the rest joints of her rig: field shirt with rolled sleeves, red
medical pack on a harness, cargo trousers with reflective bands, work gloves and lug boots.

The head is drawn in its own frame (forward, up, side from the neck joint) and tipped up by TILT, as the
rig carries it. Limbs, pockets and boots are built for the right side and repeated on the left, which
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

RIG = json.loads((ROOT / ".cache/assets/figures/paramedic.lod0.json").read_text())["bones"]
NAMES = [b["name"] for b in RIG]
J = {b["name"]: np.array(b["point"], float) for b in RIG}
TILT = 0.40
# The head frame is drawn in its own metres and stands on the neck joint at this scale; faceBands.json and
# infectedLandmarks.json carry the scaled places.
HEAD = 0.92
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
    lift = 0.0225 * np.exp(-((a / 0.0175) ** 2.4) - (np.abs(v - 0.1065) / 0.0150) ** 2.4) + 0.009 * bump(0, 0.123, 0.011, 0.016) + 0.007 * bump(0.0135, 0.102, 0.008, 0.007)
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


def head(g):
    inside = from_head([0.02, 0.12, 0])
    neck = [(0.006, 1.008, 0, 0.088, 0.082), (-0.002, 1.040, 0, 0.056, 0.058), (0.002, 1.065, 0, 0.047, 0.048), (0.010, 1.095, 0, 0.043, 0.044), (0.020, 1.150, 0, 0.046, 0.046)]
    if g.lod:
        turns = np.radians([-112, -66, -26, 0, 26, 66, 112] if g.lod == 1 else [-100, -45, 45, 100])
        vs = [0.026, 0.056, 0.105, 0.235] if g.lod == 1 else [0.026, 0.075, 0.235]
        g.grid("face", from_head([face_at(turns, np.full(len(turns), v)) for v in vs]), rigid("head"), closed=False, out=inside, role=-1)
        g.grid("neck", tube([neck[1], neck[4]], 5 if g.lod == 1 else 3), rigid("head"), role=-1)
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
    g.grid("neck", tube(neck, 8), rigid("head"), role=-1)
    g.both(lambda side: ear(g, side))


def ear(g, side):
    n = 8
    a = np.linspace(0, 2 * np.pi, n, endpoint=False)
    # An egg, wide above, leaning back; the outer rim folds over the cup.
    wide, tall = 0.028 * (1 + 0.20 * np.sin(a)), 0.047
    at = lambda k, z: np.column_stack([-0.004 + np.cos(a) * wide * k - 0.008 * np.sin(a) * k, 0.146 + np.sin(a) * tall * k, side * (z + 0.013 * -np.cos(a) * k)])
    g.grid("ear", from_head([at(0.70, 0.112), at(1.0, 0.136), at(0.86, 0.147), at(0.52, 0.134)]), rigid("head"), caps=(False, True), out=from_head([-0.004, 0.146, side * 0.10]), role=-1)


# ---------------------------------------------------------------- hair
HAIR_U, HAIR_V = -0.018, 0.180


def rim_v(turn):
    """The hairline: over the brow, round the ear and down to the nape."""
    a = np.degrees(np.abs((turn + np.pi) % (2 * np.pi) - np.pi))
    return np.interp(a, [0, 30, 52, 66, 80, 100, 112, 130, 180], [0.236, 0.228, 0.206, 0.186, 0.192, 0.186, 0.120, 0.060, 0.040])


def radius(turn, v):
    """How far the head of hair reaches at a height, by bearing."""
    c = np.cos(turn)
    up = np.asarray(v) > HAIR_V
    r = np.sqrt(np.clip(1 - ((v - HAIR_V) / np.where(up, 0.166, 0.300)) ** 2, 0.0, 1))
    return spow(r, 0.90), np.where(c > 0, 0.194, 0.172), 0.140


def on_hair(turn, v, off=0.0):
    """A place over the scalp by bearing (degrees), height and distance."""
    a = np.radians(np.asarray(turn, float))
    v, off = np.broadcast_to(np.asarray(v, float), a.shape), np.broadcast_to(np.asarray(off, float), a.shape)
    r, u, w = radius(a, v)
    c, s = np.cos(a), np.sin(a)
    out = unit(np.stack([c / u * r, (v - HAIR_V) / np.where(v > HAIR_V, 0.166, 0.6) / 0.166, s / w * r], -1))
    return np.stack([HAIR_U + spow(c, 0.94) * u * r, v, spow(s, 0.94) * w * r], -1) + out * off[..., None]


def lock(g, path, width, seed, steps=9, cols=4, high=0.50, ends=(0.45, 0.03), belly=(0.30, 0.66), hollow=False):
    """A combed lock with a rounded back that thins out to a point. Lit as one smooth roll."""
    p = spline(path, steps)
    t = np.linspace(0, 1, steps)
    away = unit(p - [HAIR_U, HAIR_V, 0])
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
    normal = unit(up[:, None] * 0.8 + side[:, None] * s[:, None] * 1.4 + away[:, None] * 0.1)
    turn = lambda q: (from_head(q) - from_head(np.zeros(3))) / HEAD
    # Seen from the side the crown would lie in grazing light all over.
    normal[..., 1] = np.where(normal[..., 1] > 0, normal[..., 1] * 0.45, normal[..., 1])
    normal = unit(normal)
    u, v = np.meshgrid(np.linspace(0, 0.998, cols), t)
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


def wave(turn0, v0, turn1, v1, off, flip, curl=0.034):
    """A lock that falls in one long S and flicks its tip up and away; `flip` is the side it turns to."""
    at = lambda k, sway, d: (turn0 + (turn1 - turn0) * k + 7 * sway * flip, v0 + (v1 - v0) * k, d)
    return [(turn0, v0, 0.002), at(0.26, -0.7, off), at(0.52, -1.0, off + 0.012), at(0.78, 0.1, off + 0.006), at(1.0, 1.2, off + 0.016), (turn1 + 21 * flip, v1 + 0.018, off + 0.030 + curl * 0.5), (turn1 + 25 * flip, v1 + 0.018 + curl, off + 0.030 + curl)]


# Bearing (0 ahead, positive to her right), height, distance; then half width.
LAID = [
    # The fringe parts high on her left and sweeps over the brow to her right; every tip flips up.
    ([(-30, 0.328, 0.000), (-6, 0.336, 0.012), (22, 0.324, 0.024), (48, 0.290, 0.028), (68, 0.262, 0.030), (84, 0.268, 0.050)], 0.034),
    ([(-28, 0.316, 0.004), (-6, 0.316, 0.022), (18, 0.290, 0.032), (40, 0.248, 0.034), (58, 0.226, 0.034), (74, 0.240, 0.050)], 0.036),
    ([(-26, 0.302, 0.004), (-10, 0.288, 0.022), (8, 0.250, 0.028), (28, 0.214, 0.028), (46, 0.198, 0.026), (62, 0.206, 0.036)], 0.030),
    ([(-24, 0.292, 0.002), (-14, 0.262, 0.020), (0, 0.226, 0.022), (16, 0.198, 0.018), (32, 0.182, 0.016), (46, 0.176, 0.018)], 0.019),
    # Her left: two strands frame the cheek.
    ([(-24, 0.316, 0.004), (-32, 0.284, 0.024), (-43, 0.238, 0.030), (-54, 0.186, 0.028), (-56, 0.130, 0.028), (-46, 0.098, 0.046)], 0.031),
    ([(-32, 0.330, 0.000), (-58, 0.308, 0.022), (-76, 0.254, 0.032), (-82, 0.196, 0.030), (-76, 0.146, 0.030), (-86, 0.108, 0.052)], 0.037),
    ([(-40, 0.334, 0.000), (-78, 0.316, 0.022), (-98, 0.268, 0.036), (-108, 0.222, 0.044), (-122, 0.216, 0.070)], 0.032),
    # In front of the ears.
    ([(62, 0.226, 0.008), (68, 0.186, 0.022), (71, 0.142, 0.020), (68, 0.096, 0.016), (74, 0.062, 0.020), (68, 0.030, 0.026)], 0.0155),
    ([(56, 0.214, 0.010), (61, 0.182, 0.024), (58, 0.152, 0.020), (50, 0.128, 0.016), (42, 0.118, 0.018)], 0.0145),
    ([(-66, 0.222, 0.006), (-72, 0.170, 0.018), (-70, 0.110, 0.016), (-74, 0.056, 0.022)], 0.0150),
    # Under layer behind the ears: broad waves to the collar, tips flicked out.
    (wave(98, 0.225, 100, 0.046, 0.030, -1), 0.050),
    (wave(122, 0.225, 126, 0.012, 0.034, 1), 0.056),
    (wave(152, 0.215, 150, 0.016, 0.034, -1), 0.056),
    (wave(182, 0.215, 180, 0.004, 0.034, 1), 0.056),
    (wave(-150, 0.215, -152, 0.018, 0.034, 1), 0.056),
    (wave(-122, 0.225, -124, 0.010, 0.034, -1), 0.056),
    (wave(-98, 0.225, -100, 0.044, 0.030, 1), 0.050),
    # Over them a shorter layer that ends in open curls.
    (wave(142, 0.326, 138, 0.100, 0.064, -1, 0.030), 0.074),
    (wave(168, 0.322, 162, 0.108, 0.058, -1, 0.046), 0.060),
    (wave(-172, 0.322, -168, 0.118, 0.058, 1, 0.046), 0.060),
    (wave(-142, 0.326, -138, 0.112, 0.064, 1, 0.030), 0.074),
    # The upper layer swings back from the knot and rolls forward over the ears.
    ([(172, 0.340, 0.000), (128, 0.328, 0.024), (106, 0.286, 0.040), (106, 0.238, 0.046), (92, 0.206, 0.044), (76, 0.216, 0.062)], 0.041),
    ([(178, 0.334, 0.002), (146, 0.304, 0.040), (132, 0.250, 0.056), (136, 0.204, 0.064), (124, 0.176, 0.070), (106, 0.192, 0.092)], 0.043),
    ([(-172, 0.336, 0.002), (-140, 0.304, 0.040), (-126, 0.250, 0.054), (-131, 0.204, 0.060), (-118, 0.176, 0.066), (-100, 0.196, 0.088)], 0.043),
    ([(-164, 0.340, 0.000), (-122, 0.326, 0.024), (-104, 0.280, 0.038), (-100, 0.232, 0.042), (-86, 0.204, 0.042), (-72, 0.216, 0.060)], 0.040),
]
# The knot tied up on the crown, in head-frame metres: forward, up, side.
KNOT = [
    # A big roll over the top, then curls that spill over it to the front, back and sides.
    ([(-0.090, 0.334, 0.010), (-0.070, 0.376, 0.024), (-0.022, 0.400, 0.034), (0.028, 0.388, 0.044), (0.044, 0.346, 0.060), (0.016, 0.312, 0.086), (-0.012, 0.312, 0.112)], 0.0480),
    ([(-0.086, 0.340, -0.010), (-0.052, 0.388, -0.022), (0.004, 0.406, -0.034), (0.048, 0.382, -0.050), (0.054, 0.340, -0.070), (0.030, 0.318, -0.098)], 0.0440),
    ([(-0.050, 0.372, 0.000), (-0.004, 0.418, 0.000), (0.046, 0.422, -0.002), (0.086, 0.396, -0.004), (0.112, 0.402, -0.006)], 0.0230),
    ([(-0.074, 0.360, 0.012), (-0.126, 0.376, 0.024), (-0.180, 0.350, 0.038), (-0.212, 0.304, 0.048), (-0.214, 0.258, 0.052), (-0.246, 0.240, 0.060), (-0.268, 0.266, 0.066)], 0.0500),
    ([(-0.074, 0.360, -0.012), (-0.126, 0.372, -0.034), (-0.178, 0.342, -0.056), (-0.206, 0.292, -0.066), (-0.204, 0.244, -0.076), (-0.232, 0.222, -0.092), (-0.254, 0.246, -0.106)], 0.0490),
    ([(-0.074, 0.352, 0.026), (-0.082, 0.372, 0.066), (-0.110, 0.344, 0.098), (-0.134, 0.298, 0.116), (-0.130, 0.250, 0.124), (-0.150, 0.222, 0.142), (-0.158, 0.240, 0.166)], 0.0560),
    ([(-0.074, 0.352, -0.026), (-0.086, 0.368, -0.066), (-0.112, 0.338, -0.098), (-0.136, 0.290, -0.116), (-0.132, 0.244, -0.124), (-0.152, 0.218, -0.144), (-0.160, 0.236, -0.168)], 0.0560),
    # Loose ends that flick up.
    ([(-0.090, 0.374, 0.040), (-0.134, 0.386, 0.062), (-0.164, 0.402, 0.070), (-0.164, 0.436, 0.070)], 0.017),
    ([(-0.150, 0.352, 0.060), (-0.192, 0.348, 0.080), (-0.218, 0.362, 0.088), (-0.220, 0.394, 0.092)], 0.016),
    ([(-0.110, 0.376, -0.034), (-0.156, 0.386, -0.054), (-0.188, 0.408, -0.060), (-0.184, 0.438, -0.060)], 0.016),
]


def far_hair(g, inside):
    """The outline of the locks in one shell: fringe over the brow, uneven tips round the neck, the knot on top."""
    # Every second point of the hem is a tip that flicks out, the ones between are notches close to the head.
    if g.lod == 1:
        turns = [-6, 34, 72, 96, 122, 146, 172, -156, -128, -100, -72, -38]
        rows = [on_hair(turns, [0.262, 0.212, 0.150, 0.216, 0.026, 0.092, 0.034, 0.096, 0.022, 0.214, 0.112, 0.232], [0.012, 0.026, 0.022, 0.016, 0.078, 0.034, 0.076, 0.036, 0.082, 0.018, 0.026, 0.018]),
                on_hair(turns, [0.300, 0.286, 0.266, 0.262, 0.196, 0.206, 0.186, 0.206, 0.196, 0.262, 0.262, 0.290], [0.016, 0.030, 0.034, 0.030, 0.056, 0.052, 0.072, 0.052, 0.056, 0.030, 0.034, 0.024]),
                on_hair(turns, np.full(12, 0.332), 0.014)]
    else:
        turns = [0, 58, 94, 124, 180, -124, -94, -58]
        rows = [on_hair(turns, [0.250, 0.176, 0.206, 0.022, 0.060, 0.022, 0.206, 0.150], [0.012, 0.024, 0.016, 0.078, 0.048, 0.082, 0.018, 0.026]),
                on_hair(turns, [0.296, 0.272, 0.260, 0.196, 0.190, 0.196, 0.260, 0.268], [0.020, 0.036, 0.034, 0.060, 0.072, 0.060, 0.034, 0.036]),
                on_hair(turns, np.full(8, 0.332), 0.014)]
    n = len(turns)
    t = np.radians(turns)
    g.grid("hair", from_head(rows), rigid("head"), caps=(False, True), out=inside, local=np.column_stack([np.tile(t, 3), np.repeat([0.1, 0.5, 0.9], n)]))
    # Dark below, or the lit shell shows beside the neck.
    under = np.vstack([from_head(rows[0]), from_head([[0.03, 0.150, 0]])])
    g.add("under", under, [(i, (i + 1) % n, n) for i in range(n)], rigid("head"), out=from_head([0, 0.34, 0]), normal=np.tile(unit(np.array([0.8, -0.6, 0])), (n + 1, 1)))
    m = 5 if g.lod == 1 else 4
    a = np.arange(m) * 2 * np.pi / m
    knot = [np.column_stack([x + np.cos(a) * u, np.full(m, y), np.sin(a) * w]) for x, y, u, w in ((-0.074, 0.306, 0.116, 0.106), (-0.050, 0.388, 0.078, 0.062))]
    knot[1][:, 1] -= 0.018 * np.cos(a)
    g.grid("hair", from_head(knot), rigid("head"), caps=(False, True), out=from_head([-0.06, 0.30, 0]), local=np.column_stack([np.tile(a, 2), np.repeat([0.4, 0.9], m)]))
    if g.lod == 1:
        for i, w in ((3, 0.052), (4, 0.050)):
            lock(g, KNOT[i][0] if i else swept(LAID[1][0]), w, 0.01 * i, steps=3, cols=3, ends=(0.7, 0.15))


def hair(g):
    inside = from_head([HAIR_U, 0.15, 0])
    if g.lod:
        far_hair(g, inside)
        return
    n = 13
    t = np.arange(n) * 2 * np.pi / n
    rows, ks = [], (-0.02, 0.20, 0.46, 0.74)
    for k in ks:
        low = rim_v(t)
        v = low + (0.346 - low) * np.sin(np.clip(k, 0, 1) * np.pi / 2)
        rows.append(on_hair(np.degrees(t), v, np.full(n, 0.0 if k > 0 else -0.022)))
    g.grid("hair", from_head(rows), rigid("head"), caps=(False, True), out=inside, local=np.column_stack([np.tile(t, len(ks)), np.repeat(np.array(ks, float), n)]))
    # A combed mass fills the locks behind the ears and under the knot; it shows between them.
    b = np.array([98, 122, 150, 180, 210, 238, 262.0])
    vs = (0.330, 0.200, 0.050)
    mass = np.array([on_hair(b, v, np.interp(np.abs(b - 180), [0, 60, 82], off)) for v, off in zip(vs, ((0.010, 0.010, 0.004), (0.050, 0.058, 0.014), (0.036, 0.036, 0.008)))])
    core = np.array([[HAIR_U, v, 0] for v in vs for _ in b])
    points = from_head(mass)
    g.grid("hair", points, rigid("head"), closed=False, out=from_head(core), normal=unit(points.reshape(-1, 3) - from_head(core)), local=np.column_stack([np.tile(np.radians(b), 3), np.repeat([0.9, 0.5, 0.1], 7)]))
    # Its dark inner side, towards the neck.
    b = np.array([98, 135, 180, 225, 262.0])
    inner = from_head([on_hair(b, v, off) for v, off in ((0.190, -0.004), (0.022, 0.030))])
    middle = np.tile(from_head([[HAIR_U, 0.08, 0]]), (10, 1))
    g.grid("under", inner, rigid("head"), closed=False, out=2 * inner.reshape(-1, 3) - middle, normal=unit(middle - inner.reshape(-1, 3)))
    a = np.arange(8) * np.pi / 4
    bun = [np.column_stack([-0.046 + np.cos(a) * 0.082 * k, np.full(8, y), np.sin(a) * 0.074 * k]) for y, k in ((0.318, 1.0), (0.352, 0.94), (0.378, 0.55))]
    g.grid("hair", from_head(bun), rigid("head"), caps=(False, True), out=from_head([-0.046, 0.33, 0]), local=np.column_stack([np.tile(a, 3), np.repeat([0.3, 0.6, 0.9], 8)]))
    for i, (rows, w) in enumerate(LAID):
        lock(g, swept(rows), w, 0.01 * i, steps=8 if len(rows) > 5 else 7, cols=4 if w > 0.02 and not 9 < i < 17 else 3)
    for i, (rows, w) in enumerate(KNOT):
        lock(g, np.array(rows), w, 0.01 * (i + 40), steps=9 if len(rows) > 5 else 7 if len(rows) > 4 else 5, cols=4 if w > 0.03 else 3, high=0.62, hollow=2 < i < 7)


# ---------------------------------------------------------------- trunk
TRUNK = [
    # y, half width, front, back
    (0.732, 0.150, 0.130, -0.112), (0.746, 0.166, 0.148, -0.124), (0.775, 0.172, 0.158, -0.128), (0.830, 0.166, 0.156, -0.126), (0.900, 0.160, 0.149, -0.122),
    (0.960, 0.156, 0.138, -0.118), (1.005, 0.146, 0.120, -0.110), (1.036, 0.122, 0.094, -0.098), (1.058, 0.086, 0.066, -0.076), (1.070, 0.062, 0.050, -0.060),
]


def trunk_at(turn, y, off=0.0, power=0.82):
    w, f, b = curve(TRUNK, y)
    s, c = np.sin(turn), np.cos(turn)
    mid, half = (f + b) / 2, (f - b) / 2
    # The open collar dips to a V in front.
    y = y - 0.030 * step(1.02, 1.068, y) * np.clip(c, 0, 1) ** 6
    return np.stack([mid + spow(c, power) * (half + off), y * np.ones_like(turn), spow(s, power) * (w + off)], -1)


def trunk_weights(points):
    return [between("hip", "torso", step(0.71, 0.90, p[1])) for p in points]


def shirt_fold(t, y):
    """Cloth bagging over the belt, in metres; the paint shades the same folds."""
    return 0.006 * np.sin(t * 6 + y * 30) * step(0.90, 0.78, y) * step(0.738, 0.755, y) + 0.004 * np.sin(t * 9 - y * 40) * step(0.98, 0.88, y)


def shirt(g):
    n = [18, 7, 6][g.lod]
    t = np.arange(n) * 2 * np.pi / n + (0 if g.lod == 0 else np.pi / n)
    ys = [[0.732, 0.746, 0.775, 0.830, 0.900, 0.960, 1.005, 1.036, 1.058, 1.070], [0.740, 0.80, 0.95, 1.045], [0.74, 0.90, 1.03]][g.lod]
    rows = []
    for y in ys:
        r = trunk_at(t, np.full(n, float(y)), 0.0 if g.lod == 0 else 0.006)
        if g.lod == 0:
            soft = shirt_fold(t, y)
            r[:, 0] += soft * np.cos(t)
            r[:, 2] += soft * np.sin(t)
        rows.append(r)
    g.grid("shirt", rows, trunk_weights, caps=(False, g.lod > 0), out=np.array([0.02, 0.88, 0]))
    if g.lod == 2:
        return
    # The collar: a stand round the neck and two leaves folded over it, open at the throat.
    m = 13 if g.lod == 0 else 7
    k = np.linspace(-1, 1, m)
    turn = np.pi + k * (np.pi - 0.34)
    a = np.abs(k)
    fall = step(0.35, 0.95, a)
    rows = []
    for w, d, cx, back, front in ((0.050, 0.050, -0.004, 1.068, 1.030), (0.063, 0.064, -0.004, 1.112, 1.058), (0.071, 0.073, -0.003, 1.108, 1.054), (0.092, 0.094, 0.000, 1.062, 1.012)):
        outer = w > 0.08
        spread_ = 1 + (0.34 * step(0.62, 0.96, a) if outer else 0)
        rows.append(np.column_stack([cx + np.cos(turn) * d * (1 + (0.24 * step(0.7, 1, a) if outer else 0)), back + (front - back) * fall, np.sin(turn) * w * spread_ + (np.sign(k) * 0.014 * step(0.8, 1, a) * -1 if outer else 0)]))
    rows = rows if g.lod == 0 else [rows[1], rows[3]]
    g.grid("collar", rows, rigid("torso"), closed=False, out=np.repeat([[0.0, 1.02, 0]], m * len(rows), 0), local=np.column_stack([np.tile(np.linspace(0, 1, m), len(rows)), np.repeat(np.linspace(0, 1, len(rows)), m)]))
    if g.lod:
        return
    # What is left when the head comes off.
    a = np.arange(8) * 2 * np.pi / 8
    g.grid("plug", [np.column_stack([np.cos(a) * d, y - 0.018 * np.cos(a), np.sin(a) * w]) for w, d, y in ((0.064, 0.056, 1.030), (0.040, 0.038, 1.036), (0.028, 0.028, 1.050))], rigid("torso"), caps=(False, True), out=[0, 0.9, 0])


STRAP = [(0.140, 0.800, 0.116), (0.157, 0.850, 0.117), (0.158, 0.905, 0.117), (0.148, 0.960, 0.116), (0.126, 1.008, 0.113), (0.084, 1.048, 0.109), (0.034, 1.069, 0.106), (-0.020, 1.070, 0.104), (-0.072, 1.044, 0.102), (-0.106, 1.002, 0.100), (-0.120, 0.955, 0.098)]


def slab(centre, across, down, out_, half, high, deep, round_=0.75):
    """Rings of a soft-edged block: across and down lie on the cloth, out_ stands off it."""
    a, d, o = (unit(np.array(v, float)) for v in (across, down, out_))
    c = np.array(centre, float)
    corner = [(-1, -round_), (-round_, -1), (round_, -1), (1, -round_), (1, round_), (round_, 1), (-round_, 1), (-1, round_)]
    ring = lambda k, z: np.array([c + a * half * k * x + d * high * k * y + o * z for x, y in corner])
    return [ring(1.0, 0.0), ring(0.94, deep)]


def pillow(rings, middle, out_, soft=0.45):
    """Normals of a block: its face looks out, its edge rounds off."""
    o = unit(np.array(out_, float))
    r = np.array(rings, float)
    rim = r - np.array(middle, float)
    rim = unit(rim - (rim @ o)[..., None] * o)
    n = [unit(rim + o * k) for rim, k in zip(rim, [0.1, 1 / soft] if len(r) == 2 else [0.1, 0.5, 1 / soft])]
    return np.vstack([np.concatenate(n), o])


def harness(g):
    core = np.array([0.0, 0.92, 0.0])
    if g.lod:
        if g.lod == 1:
            def one(side):
                p = np.array([STRAP[i] for i in (0, 3, 6, 9)]) * [1, 1, side]
                g.grid("strap", [p + [0, 0, 0.026 * side], p + (p - core) * [0.10, 0.06, 0.0], p - [0, 0, 0.026 * side]], trunk_weights, closed=False, out=core)
            g.both(one)
            z = np.array([-0.100, 0.0, 0.100])
            g.grid("web", [np.column_stack([[0.166, 0.178, 0.166], 0 * z + 0.974 + h, z]) for h in (-0.016, 0.016)], trunk_weights, closed=False, out=np.tile([[0, 0.95, 0]], (6, 1)))
        return

    def one(side):
        flip = np.array([1, 1, side])
        p = np.array(STRAP) * flip
        way = unit(np.gradient(p, axis=0))
        over = unit(p - [0, 0.90, 0] - np.outer(p[:, 2], [0, 0, 0.9]))
        across = np.array([0, 0, 1.0]) * side
        up = unit(over - way * (over * way).sum(1)[:, None])
        rings = [p + across * 0.027 * a + up * h for a, h in ((-1, -0.006), (-0.93, 0.008), (0.93, 0.008), (1, -0.006))]
        m = len(p)
        g.grid("strap", np.array(rings), trunk_weights, closed=False, out=np.tile(p - up * 0.03, (4, 1)), local=np.column_stack([np.repeat([0, 0.1, 0.9, 1], m), np.tile(np.linspace(0, 1, m), 4)]))
        # Its underside shows where it leaves the shoulder for the pack.
        g.grid("strap", np.array([rings[0], rings[3]])[:, 5:9] + up[None, 5:9] * 0.002, trunk_weights, closed=False, out=np.tile(p[5:9] + up[5:9] * 0.05, (2, 1)), local=np.full((8, 2), 0.02))
        # Ladder locks: one on the chest strap's height, one at the strap's foot.
        for i, (y, half, high) in enumerate(((0.974, 0.023, 0.026), (0.812, 0.023, 0.026))):
            k = np.interp(y, [q[1] for q in STRAP[:5]], range(5))
            at = np.array([np.interp(k, range(5), [q[j] for q in STRAP[:5]]) for j in range(3)])
            tangent = np.array(STRAP[int(k) + 1]) - np.array(STRAP[int(k)])
            o = unit(np.cross([0, 0, 1.0], tangent))
            o = o * np.sign(o[0])
            rings = np.array(slab(at + o * 0.007, (0, 0, 1), tangent, o, half, high, 0.011)) * flip
            g.grid("clip", rings, normal=pillow(rings, at * flip, o * flip), weights=trunk_weights, caps=(False, True), out=(at - o * 0.02) * flip, local=(np.array([(-1, -0.75), (-0.75, -1), (0.75, -1), (1, -0.75), (1, 0.75), (0.75, 1), (-0.75, 1), (-1, 0.75), (0, 0)]))[[*range(8), *range(8), 8]])
        # The thin web from the lower lock back under the arm to the pack.
        path = np.array([(0.150, 0.800, 0.118), (0.118, 0.786, 0.158), (0.040, 0.782, 0.177), (-0.050, 0.790, 0.173), (-0.120, 0.802, 0.125)]) * flip
        n_ = unit((path - [0.0, 0.79, 0]) * [1, 0, 1])
        g.grid("web", [path + n_ * 0.004 - [0, 0.011, 0], path + n_ * 0.004 + [0, 0.011, 0]], trunk_weights, closed=False, out=np.tile(path * [0.3, 1, 0.3], (2, 1)), local=np.column_stack([np.repeat([0.0, 1.0], 5), np.tile(np.linspace(0, 1, 5), 2)]))

    g.both(one)
    # The chest strap and its clip.
    z = np.linspace(-0.100, 0.100, 7)
    x = 0.150 + 0.012 * np.cos(z / 0.1 * np.pi / 2)
    g.grid("web", [np.column_stack([x, 0 * z + 0.974 + h, z]) for h in (-0.0115, 0.0115)], trunk_weights, closed=False, out=np.tile([[0, 0.95, 0]], (14, 1)), local=np.column_stack([np.repeat([0.0, 1.0], 7), np.tile(z / 0.1, 2)]))
    corners = np.array([(-1, -0.75), (-0.75, -1), (0.75, -1), (1, -0.75), (1, 0.75), (0.75, 1), (-0.75, 1), (-1, 0.75), (0, 0)])[[*range(8), *range(8), 8]]
    rings = slab((0.158, 0.974, 0.0), (0, 0, 1), (0, 1, 0), (1, 0, 0), 0.031, 0.0175, 0.013)
    g.grid("clasp", rings, trunk_weights, normal=pillow(rings, (0.158, 0.974, 0.0), (1, 0, 0)), caps=(False, True), out=[0.13, 0.974, 0], local=corners)


def pack(g):
    n = [14, 5, 5][g.lod]
    t = np.arange(n) * 2 * np.pi / n + (np.pi / n if g.lod else 0)
    c = np.array([-0.196, 0.945, 0.0])
    rows = []
    # Outline facing back, swelling away from her spine.
    shape = ((0.072, 0.90), (0.060, 1.0), (-0.020, 1.03), (-0.066, 0.97), (-0.088, 0.80), (-0.092, 0.45)) if g.lod == 0 else ((0.075, 0.95), (-0.030, 1.02), (-0.085, 0.72)) if g.lod == 1 else ((0.075, 1.0), (-0.075, 0.85))
    for x, k in shape:
        y = spow(np.sin(t), 0.62) * 0.196 * k
        rows.append(np.column_stack([c[0] + x + 0.018 * (y / 0.196), c[1] + y, spow(np.cos(t), 0.62) * 0.138 * k * (1 - 0.10 * y / 0.196)]))
    g.grid("pack", rows, rigid("torso"), caps=(True, True), out=c)
    if g.lod:
        return
    # The front pocket with the white cross.
    n = 12
    t = np.arange(n) * 2 * np.pi / n
    rows = [np.column_stack([np.full(n, x) + 0.012 * np.sin(t), c[1] - 0.052 + spow(np.sin(t), 0.6) * 0.098 * k, spow(np.cos(t), 0.6) * 0.092 * k]) for x, k in ((-0.272, 1.0), (-0.304, 0.98), (-0.312, 0.84))]
    g.grid("pocket", rows, rigid("torso"), caps=(False, True), out=[-0.25, 0.89, 0])


def belt(g):
    n = [18, 8, 6][g.lod]
    t = np.arange(n) * 2 * np.pi / n + (np.pi / n if g.lod else 0)
    ring = lambda y, off: np.column_stack([0.013 + spow(np.cos(t), 0.86) * (0.137 + off), np.full(n, y), spow(np.sin(t), 0.86) * (0.166 + off)])
    if g.lod:
        if g.lod == 1:
            g.grid("belt", [ring(0.708, 0.012), ring(0.748, 0.012)], rigid("hip"), out=[0, 0.73, 0])
        return
    g.grid("belt", [ring(0.704, 0.002), ring(0.706, 0.012), ring(0.744, 0.012), ring(0.747, 0.002)], rigid("hip"), out=[0.013, 0.725, 0])
    corners = np.array([(-1, -0.75), (-0.75, -1), (0.75, -1), (1, -0.75), (1, 0.75), (0.75, 1), (-0.75, 1), (-1, 0.75), (0, 0)])[[*range(8), *range(8), 8]]
    rings = slab((0.158, 0.725, 0.0), (0, 0, 1), (0, 1, 0), (1, 0, 0), 0.032, 0.026, 0.012, 0.8)
    g.grid("buckle", rings, rigid("hip"), normal=pillow(rings, (0.158, 0.725, 0.0), (1, 0, 0)), caps=(False, True), out=[0.12, 0.725, 0], local=corners)


# ---------------------------------------------------------------- arms
def sleeve(g):
    n = [12, 4, 4][g.lod]

    def one(side):
        k = side_of(side)
        path = [(-0.004, 1.006, 0.092, 0.046, 0.066), (-0.002, 0.996, 0.130, 0.055, 0.075), (0.002, 0.970, 0.164, 0.061, 0.079), (0.006, 0.938, 0.194, 0.064, 0.081), (0.010, 0.904, 0.216, 0.066, 0.082), (0.011, 0.890, 0.223, 0.065, 0.081),
                (0.012, 0.888, 0.225, 0.073, 0.089), (0.014, 0.858, 0.241, 0.074, 0.090), (0.010, 0.880, 0.231, 0.050, 0.062)]
        path = path if g.lod == 0 else [path[i] for i in ((1, 3, 7) if g.lod == 1 else (0, 7))]
        # Rings lean with the roll of the cuff, square to the arm.
        rings = tube(path, n)
        if g.lod == 0:
            fixed = tube([path[i] for i in (0, 1, 2, 3, 4, 7)], n)
            for a, b in zip((4, 5, 6, 7, 8), (4, 4, 4, 5, 4)):
                base, own = np.array(path[(0, 1, 2, 3, 4, 7)[b]]), np.array(path[a])
                q = fixed[b] - base[:3]
                x = np.array([1.0, 0, 0])
                up = q @ x
                rings[a] = own[:3] + np.outer(up, x) * own[4] / base[4] + (q - np.outer(up, x)) * own[3] / base[3]
            a = np.arange(n) * 2 * np.pi / n
            for i in (2, 3, 4):
                rings[i] += (0.0035 * np.sin(a * 3 + i * 1.9))[:, None] * unit(rings[i] - np.array(path[i][:3]))
        hold = lambda points: [between("torso", "arm" + k, max(step(0.095, 0.195, abs(p[2]) + 0.25 * (1.03 - p[1])), step(0.95, 0.89, p[1]))) for p in points]
        g.grid("sleeve", rings * [1, 1, side], hold, caps=(False, True))

    g.both(one)


def hand_frame(side):
    k = side_of(side)
    flip = np.array([1, 1, side])
    d = unit(np.array([0.13, -0.96, 0.20])) * flip
    thumb = np.array([1.0, 0.1, -0.30]) * flip
    thumb = unit(thumb - d * (d @ thumb))
    return J["foreArm" + k], J["hand" + k], d, thumb, np.cross(d, thumb) * side


def arms(g):
    def one(side):
        k = side_of(side)
        elbow, wrist, d, thumb, back = hand_frame(side)
        shoulder = J["arm" + k]
        fore = unit(wrist - elbow)
        above = lambda t: elbow + (shoulder - elbow) * t

        def weights(points):
            out = []
            for p in points:
                if (p - elbow) @ fore < 0.075:
                    out.append(between("arm" + k, "foreArm" + k, step(-0.040, 0.040, (p - elbow) @ unit(fore + unit(elbow - shoulder)))))
                else:
                    out.append(between("foreArm" + k, "hand" + k, step(-0.022, 0.010, (p - wrist) @ fore)))
            return out

        hand = lambda t, a=0.0, o=0.0: wrist + (d * t + thumb * a + back * o) * 1.08
        mid = lambda t: elbow + fore * np.linalg.norm(wrist - elbow) * t
        if g.lod:
            m = 4 if g.lod == 1 else 3
            g.grid("arm", tube([(*above(0.15), 0.037, 0.037), (*mid(0.55), 0.037, 0.037)], m, up=thumb, side=side), weights, role=-1)
            path = [(*mid(0.55), 0.039, 0.041), (*hand(0.010), 0.034, 0.042), (*hand(0.075), 0.028, 0.050), (*hand(0.150), 0.014, 0.034)]
            path = [path[0], path[2], path[3]]
            g.grid("glove", tube(path, m, up=thumb, side=side), weights, caps=(False, True))
            r = 0.020
            g.grid("glove", tube([(*hand(0.020, 0.018), r, r), (*hand(0.082, 0.066, -0.010), r * 0.8, r * 0.7)], 3, up=back, side=side), rigid("hand" + k), caps=(False, g.lod == 1))
            return
        path = [(*above(0.20), 0.034, 0.036), (*above(0.06), 0.038, 0.041), (*mid(0.10), 0.0385, 0.041), (*mid(0.38), 0.037, 0.039), (*mid(0.60), 0.033, 0.035)]
        g.grid("arm", tube(path, 10, up=thumb, side=side), weights, role=-1)
        # Glove: a broad stitched cuff, the wrist drawn in, a full palm.
        path = [(*mid(0.57), 0.031, 0.033), (*mid(0.555), 0.040, 0.044), (*mid(0.60), 0.042, 0.046), (*mid(0.80), 0.0405, 0.044), (*mid(0.84), 0.036, 0.040), (*hand(0.004), 0.034, 0.041), (*hand(0.034, 0.002), 0.033, 0.049), (*hand(0.066, 0.000), 0.031, 0.051), (*hand(0.088, -0.002), 0.022, 0.048)]
        g.grid("glove", tube(path, 10, up=thumb, side=side), weights, caps=(False, True), local=np.vstack([np.column_stack([np.tile(np.arange(10) / 10, 9), np.repeat(np.arange(9) / 8, 10)]), [[0, 1]]]))
        # A padded plate on the back of the hand.
        rings = slab(hand(0.036, -0.001, 0.026), thumb, d, back, 0.030, 0.030, 0.0095, 0.70)
        g.grid("pad", rings, rigid("hand" + k), normal=pillow(rings, hand(0.036, -0.001, 0.026), back), caps=(False, True), out=hand(0.036, 0, 0), local=np.vstack([np.tile(np.array([(-1, -0.7), (-0.7, -1), (0.7, -1), (1, -0.7), (1, 0.7), (0.7, 1), (-0.7, 1), (-1, 0.7)]), (2, 1)), [[0, 0]]]))
        for i, (a, long, fan) in enumerate(((0.0345, 1.05, 0.10), (0.0115, 1.18, 0.03), (-0.0120, 1.12, -0.05), (-0.0345, 0.90, -0.13))):
            way = unit(d + thumb * fan)
            at, ang, p = hand(0.070, a, 0.001), 0.04, []
            r = 0.0142 - 0.0012 * (i == 3)
            for length, turn, w in ((0.0, 0.0, 1.0), (0.032, 0.18, 1.05), (0.040, 0.36, 0.94), (0.008, 0.05, 0.50)):
                ang += turn * (1 + 0.15 * i)
                at = at + (way * np.cos(ang) - back * np.sin(ang)) * length * long
                p.append((*at, r * w, r * w))
            g.grid("finger", tube(p, 5, up=thumb, side=side), rigid("hand" + k), caps=(False, True))
        p = [(*hand(0.012, 0.018, -0.004), 0.0200, 0.0210), (*hand(0.040, 0.046, -0.008), 0.0180, 0.0185), (*hand(0.062, 0.068, -0.012), 0.0158, 0.0160), (*hand(0.082, 0.080, -0.016), 0.0145, 0.0145), (*hand(0.093, 0.083, -0.018), 0.0075, 0.0075)]
        g.grid("finger", tube(p, 6, up=back, side=side), rigid("hand" + k), caps=(False, True), local=np.vstack([np.column_stack([np.tile(np.arange(6) / 6 + 2, 5), np.repeat(np.arange(5) / 4, 6)]), [[2, 1]]]))

    g.both(one)


# ---------------------------------------------------------------- legs
LEG = [
    # y, x, z, half width, half depth
    (0.728, 0.012, 0.082, 0.078, 0.122), (0.690, 0.012, 0.090, 0.088, 0.126), (0.630, 0.012, 0.098, 0.090, 0.116), (0.560, 0.012, 0.101, 0.088, 0.105), (0.500, 0.013, 0.103, 0.086, 0.098), (0.455, 0.015, 0.105, 0.089, 0.100),
    (0.425, 0.013, 0.107, 0.084, 0.093), (0.392, 0.010, 0.109, 0.088, 0.096), (0.360, 0.007, 0.112, 0.083, 0.089), (0.350, 0.006, 0.112, 0.088, 0.094), (0.254, 0.002, 0.118, 0.088, 0.094), (0.244, 0.002, 0.119, 0.082, 0.088),
    (0.220, 0.001, 0.121, 0.089, 0.096), (0.196, 0.000, 0.123, 0.085, 0.093), (0.182, 0.000, 0.124, 0.070, 0.078), (0.200, 0.000, 0.124, 0.050, 0.058),
]


def leg_weights(k):
    def weights(points):
        out = []
        for p in points:
            if p[1] > 0.50:
                out.append(between("leg" + k, "hip", step(0.600, 0.735, p[1])))
            else:
                out.append(between("leg" + k, "shin" + k, step(0.480, 0.385, p[1])))
        return out

    return weights


def leg_ring(row, t, side):
    y, x, z, w, d = row
    # Squared a little across, so the two legs hang straight side by side.
    return np.column_stack([x + spow(np.cos(t), 0.9) * d, np.full(len(t), y), (z + spow(np.sin(t), 0.9) * w) * side])


def legs(g):
    n = [10, 5, 4][g.lod]
    t = np.arange(n) * 2 * np.pi / n + (np.pi / n if g.lod else 0)
    rows = [LEG[i] for i in ((0, *range(2, 16)), (0, 4, 9, 13), (0, 6, 13))[g.lod]]

    def one(side):
        k = side_of(side)
        rings = np.array([leg_ring(r, t, side) for r in rows])
        if g.lod == 0:
            for i in (4, 5, 6, 11, 12):
                rings[i][:, 1] += 0.007 * np.sin(t * 2 + i * 1.7 + 0.6)
            for i in (2, 3, 4, 5, 6, 11):
                rings[i] += (0.0045 * np.sin(t * 3 + i * 2.1))[:, None] * unit(rings[i] - rings[i].mean(0))
            for i in (8, 9):
                rings[i][:, 1] += 0.006 * np.cos(t)
        g.grid("leg", rings, leg_weights(k), caps=(True, g.lod > 0), out=np.repeat([[r[1], r[0], r[2] * side] for r in rows], n, 0).tolist() + [[0.01, 0.6, 0.09 * side]] * (1 + (g.lod > 0)))
        pockets(g, side, k)

    g.both(one)
    m = [14, 6, 4][g.lod]
    t = np.arange(m) * 2 * np.pi / m
    ring = lambda y, w, f, b: np.column_stack([(f + b) / 2 + spow(np.cos(t), 0.85) * (f - b) / 2, np.full(m, y), spow(np.sin(t), 0.85) * w])
    rows = [ring(0.705, 0.166, 0.150, -0.124), ring(0.660, 0.150, 0.138, -0.124), ring(0.628, 0.070, 0.098, -0.096)]
    g.grid("pelvis", rows if g.lod == 0 else [rows[0], rows[2]] if g.lod == 1 else [rows[0]], rigid("hip"), caps=(False, True), out=[0.01, 0.72, 0])


def pockets(g, side, k):
    """A bulging cargo pocket on the outer thigh with its flap, and a small one on its front."""
    hold = lambda points: leg_weights(k)([np.array([p[0], min(p[1], 0.660), p[2]]) for p in points])
    turn = np.radians(66.0)
    o = np.array([np.cos(turn), 0.0, np.sin(turn) * side])
    a = np.array([np.sin(turn), 0.0, -np.cos(turn) * side])
    c = np.array([0.020, 0.0, 0.098 * side])
    corners = np.array([(-1, -0.8), (-0.8, -1), (0.8, -1), (1, -0.8), (1, 0.8), (0.8, 1), (-0.8, 1), (-1, 0.8)])

    def box(part, y, across, half, high, base, deep, top=1.0):
        rows = []
        for r, z in ((1.0, base), (0.99, base + deep * 0.66), (0.84, base + deep)):
            rows.append([c + [0, y, 0] + a * (across + half * x * r * (top if h > 0 else 1)) + np.array([0, high * h * r, 0]) + o * (z - 0.018 * x * x) for x, h in corners])
        g.grid(part, rows, hold, normal=pillow(rows, c + [0, y, 0] + a * across, o, 0.6), caps=(False, True), out=c + [0, y, 0] + o * (base - 0.05), local=np.vstack([np.tile(corners, (3, 1)), [[0, 0]]]))

    if g.lod:
        rows = [[c + [0, y, 0] + a * x * 0.070 + o * z for x, y in ((-1, 0.545), (1, 0.545), (1, 0.735), (-1, 0.735))] for z in ((0.070, 0.135) if g.lod == 1 else (0.135,))]
        g.grid("cargo", rows, hold, caps=(False, True), out=c + [0, 0.64, 0])
        return
    box("cargo", 0.612, 0.0, 0.076, 0.098, 0.060, 0.070)
    box("flap", 0.698, 0.0, 0.080, 0.034, 0.066, 0.076, 0.94)
    box("small", 0.602, -0.012, 0.046, 0.064, 0.112, 0.034)


YAW = 0.10
HEEL, TOE = -0.090, 0.176


def boot_point(a, h, w, side=1):
    """Along the boot, up, across towards the outside."""
    c = J["footR"]
    return np.stack([c[0] + a * np.cos(YAW) - w * np.sin(YAW), np.asarray(h, float) + 0 * a, (c[2] - 0.004 + a * np.sin(YAW) + w * np.cos(YAW)) * side], -1)


def boot_ring(t, y, heel, toe, half, slope=0.0, side=1, waist=0.10):
    s, co = spow(np.sin(t), 0.80), spow(np.cos(t), 0.80)
    a = (toe + heel) / 2 + co * (toe - heel) / 2
    along = np.clip((a - HEEL) / (TOE - HEEL), 0, 1)
    w = s * half * (0.90 + 0.14 * step(0.35, 0.80, along) - waist * np.exp(-(((along - 0.42) / 0.16) ** 2)))
    return boot_point(a, y + slope * along, w, side)


def boots(g):
    n = [14, 5, 4][g.lod]
    t = np.arange(n) * 2 * np.pi / n + (np.pi / 4 if g.lod == 2 else 0)

    def one(side):
        k = side_of(side)
        ring = lambda *r, **m: boot_ring(t, *r, side=side, **m)
        core = boot_point(np.array(0.03), 0.05, np.array(0.0), side)
        foot = rigid("foot" + k)
        if g.lod:
            rows = [ring(0.0, HEEL, TOE, 0.066), ring(0.085, HEEL + 0.004, TOE - 0.006, 0.066), ring(0.212, -0.068, 0.062, 0.056)]
            g.grid("upper", rows if g.lod == 1 else [ring(0.0, HEEL - 0.01, TOE + 0.01, 0.076), ring(0.205, HEEL + 0.01, 0.075, 0.062)], foot, caps=(True, True), out=core)
            return
        g.grid("sole", [ring(0.0, HEEL + 0.002, TOE - 0.002, 0.068), ring(0.042, HEEL, TOE, 0.069), ring(0.047, HEEL + 0.008, TOE - 0.008, 0.061)], foot, caps=(True, False), out=core)
        # The toe cap swells up round before the laces rise to the shaft.
        upper = [ring(0.044, HEEL + 0.008, TOE - 0.008, 0.062), ring(0.072, HEEL + 0.006, TOE - 0.002, 0.066), ring(0.098, HEEL + 0.008, TOE - 0.014, 0.062, waist=0.06), ring(0.117, HEEL + 0.010, 0.134, 0.054, waist=0.0),
                 ring(0.124, HEEL + 0.012, 0.098, 0.052, 0.006, waist=0.0), ring(0.148, HEEL + 0.014, 0.074, 0.052, waist=0.0), ring(0.215, HEEL + 0.018, 0.060, 0.053, waist=0.0)]
        g.grid("upper", upper, foot, caps=(False, True), out=boot_point(np.array(0.0), 0.08, np.array(0.0), side))
        at = lambda a, h, w: boot_point(np.array(float(a)), float(h), np.array(float(w)), side)
        # Laces zigzag over the tongue.
        front = lambda h: np.interp(h, [0.117, 0.127, 0.148, 0.215], [0.132, 0.104, 0.076, 0.062])
        for i, h in enumerate((0.126, 0.145, 0.164, 0.183)):
            for q in (-1, 1) if i < 3 else (1,):
                w = 0.029 - 0.001 * i
                path = [(*at(front(h) - 0.007, h + 0.002, -q * w), 0.0036, 0.0036), (*at(front(h + 0.014) - 0.005, h + 0.016, q * w), 0.0036, 0.0036)]
                g.grid("lace", tube(path, 3, up=(0.5, 1, 0)), foot)

    g.both(one)


def sculpt(lod):
    g = Body(lod)
    head(g)
    hair(g)
    shirt(g)
    harness(g)
    pack(g)
    belt(g)
    sleeve(g)
    arms(g)
    legs(g)
    boots(g)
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
    mix = np.where((g.part == "lock")[:, None], unit(own + 0.9 * n), own)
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
