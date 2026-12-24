"""The woman in the cat shirt, finished: the body of sculpt.py and paint.py with the repairs its reuse brought to light.

    sh tools/blender/figures/reuse/stage.sh civilian-woman-a civilian-woman-a

The Grove woman (civilian-adult-f) and Mia started from sculpt.py and mended its neck, wounds, seat, sleeves and skirt. She takes
those from them and keeps what sets her apart from her twin: her face, the high bun and the big rolls over the brow.
New are the locks: round-backed, with rings that close smoothly.
"""

import importlib.util
from pathlib import Path
import sys

import cv2
import numpy as np
from scipy.ndimage import map_coordinates

ROOT = Path(__file__).resolve().parents[2]
sys.path[:0] = [str(ROOT / "assets/skin.civilian-woman-a"), str(ROOT / "tools/blender/figures")]
import paint  # noqa: E402
import sculpt as body  # noqa: E402
from sculpt import HAIR_U, HAIR_V, between, from_head, on_hair, rigid, shell_at, step, tube, unit  # noqa: E402

own = {name: getattr(body, name) for name in ("FACE", "hair", "head", "rim_v")}
own_paint = {name: getattr(paint, name) for name in ("MID", "QUALITY")}
# Loaded by path: under its own name `figure` it would be this very file.
spec = importlib.util.spec_from_file_location("grove_woman", ROOT / "assets/skin.civilian-adult-f/figure.py")
twin = importlib.util.module_from_spec(spec)
spec.loader.exec_module(twin)
body.FACE = own["FACE"]
for name, value in own_paint.items():
    setattr(paint, name, value)

# The lid the game draws is this wide: an eye any wider keeps a pale rim when it closes.
body.EYE_W, body.EYE_RW = paint.EYE_W, paint.EYE_RW = 0.0530, 0.0292
paint.CAT = (0.290, 0.275, 0.268)
# Her shorts have the tone of the skirt: seated, a corner of them shows where the cloth dips below her belly.
twin.SHORTS = np.array([0.350, 0.322, 0.288])
paint.QUALITY = paint.QUALITY | {"mid": 40}
paint.GAIN = paint.GAIN | {"under": 0.6}
noise, mix = paint.noise, paint.mix
MASS = np.array([HAIR_U, HAIR_V, 0.0])
BUN, BUN_R = np.array([-0.014, 0.350, 0.0]), np.array([0.092, 0.084, 0.100])


def bun_at(turn, a, k=1.0):
    """A full round bun that sits clear of the crown."""
    turn, a = np.broadcast_arrays(np.asarray(turn, float), a)
    r = np.cos(a)
    return BUN + np.stack([np.cos(turn) * r, np.sin(a), np.sin(turn) * r], -1) * BUN_R * np.asarray(k)[..., None]


body.bun_at = bun_at


def head(g, base=own["head"]):
    """The neck runs out into the shoulders inside the collar, and its foot stays there when she bows or looks up.
    Its top widens into the jaw, so a head thrown back shows a throat and no plug."""
    first, plain = len(g.v), body.tube
    if g.lod == 0:
        body.tube = lambda *a, **k: plain([(-0.008, 0.994, 0, 0.092, 0.084), (-0.001, 1.048, 0, 0.061, 0.057), (0.005, 1.074, 0, 0.0490, 0.0485), (0.010, 1.100, 0, 0.0455, 0.0450), (0.018, 1.158, 0, 0.0560, 0.0560)], 10)
    try:
        base(g)
    finally:
        body.tube = plain
    for i in range(first, len(g.v)):
        if g.part[i] == "face" and g.lod == 0:
            # Behind the jaw her skull dives under the hair, or its facets come out below it in points.
            h = body.to_head(np.array([g.v[i]]))[0]
            back = float(step(1.34, 1.62, abs(np.arctan2(h[2], h[0]))))
            h[[0, 2]] *= 1 - 0.16 * back
            h[1] += 0.024 * back * float(step(0.045, 0.0, h[1]))
            g.v[i] = from_head(h[None])[0].tolist()
        if g.part[i] == "neck":
            g.w[i] = between("torso", "head", 0.01 + 0.99 * step(1.046, 1.132, g.v[i][1]))
            if g.lod == 0 and g.local[i][1] > 0.9:
                g.w[i] = rigid("head")
                out = np.array(g.v[i]) - [0.016, g.v[i][1], 0]
                g.n[i] = unit(unit(out) + [0.25, -1.1, 0]).tolist()
            elif g.lod == 0 and g.local[i][1] > 0.7:
                g.n[i] = unit(unit(np.array(g.v[i]) - [0.010, g.v[i][1], 0]) + [0.10, -0.55, 0]).tolist()


# ---------------------------------------------------------------- hair
def lock(g, path, width, out=None, high=0.70, core=MASS, ends=(0.35, 0.10), closed=False, paint=0, flat=False):
    """A round-backed lock that runs out into a point, lit as one soft roll on the mass below it.
    `closed` gives it an inside, for rings that show it; a `flat` one has three columns in place of four."""
    p = np.asarray(path, float)
    m = len(p)
    t = np.linspace(0, 1, m)
    away = unit(p - core) if out is None else out
    way = unit(np.gradient(p, axis=0))
    side = unit(np.cross(way, away))
    up = np.cross(side, way)
    w = width * np.interp(t, [0, 0.22, 0.62, 0.86, 1], [ends[0], 1, 1, 0.50 + 0.45 * ends[1], ends[1]])
    s, rise, u = ([-1, 0, 1], [0, 1, 0], [0, 0.5, 1]) if flat else ([-1, -0.46, 0.46, 1], [0, 0.86, 0.86, 0], [0, 0.28, 0.72, 1])
    k = len(s)
    if closed:
        # Its own edge: laid against the outside, the unwrapper drops these faces and they show raw red.
        s, rise, u = s + [1, -1], rise + [0, 0], u + [1.02, 1.4]
    s, rise = np.array(s, float), np.array(rise) * high - 0.12
    rings = p[:, None] + (side[:, None] * s[:, None] + up[:, None] * rise[:, None]) * w[:, None, None]
    normal = unit(up[:, None] + side[:, None] * s[:, None] * 0.90 + away[:, None] * 0.60)
    # The inside of a ring takes the light of the whole head, or it shows as a dark strap.
    normal[:, k:] = unit(0.4 * (side[:, None] * s[k:, None] * 0.5 - up[:, None]) + 1.5 * unit(p - core)[:, None])
    turn = lambda q: from_head(q) - from_head(np.zeros(3))
    uu, v = np.meshgrid(u, t)
    build = f"{m} {closed} {flat} {paint}"
    row = [*g.first].index(build) if build in g.first else len(g.first)
    n = len(s)
    faces = [f for j in range(m - 1) for i in range(n - 1) if i != k - 1 for a in (j * n + i,) for f in ((a, a + 1, a + 1 + n), (a, a + 1 + n, a + n))]
    inner = np.repeat(rings[:, :k].mean(1, keepdims=True), n, 1) if closed else rings - up[:, None] * 0.05
    g.add("lock", from_head(rings).reshape(-1, 3), faces, rigid("head"), np.column_stack([uu.ravel() + row * 10, v.ravel()]), from_head(inner).reshape(-1, 3), normal=turn(normal).reshape(-1, 3), like=build)


# The big rolls over the brow, combed from her right temple over to the left and back: path, half width, steps, paint.
FRINGE = [(0.108, 0.276, 0.120), (0.178, 0.256, 0.070), (0.212, 0.234, 0.012), (0.212, 0.215, -0.040), (0.190, 0.200, -0.085)]
ROLLS = [
    ([(0.066, 0.330, 0.056), (0.146, 0.314, 0.012), (0.186, 0.284, -0.056), (0.168, 0.248, -0.124), (0.118, 0.210, -0.168), (0.084, 0.160, -0.186)], 0.031, 9, 0),
    ([(0.074, 0.304, 0.086), (0.156, 0.288, 0.040), (0.202, 0.260, -0.026), (0.192, 0.228, -0.096), (0.146, 0.194, -0.148), (0.110, 0.144, -0.172)], 0.032, 9, 1),
    (FRINGE, 0.036, 8, 2),
    ([(0.150, 0.250, 0.110), (0.194, 0.216, 0.090), (0.180, 0.186, 0.122), (0.142, 0.160, 0.156), (0.092, 0.156, 0.190), (0.062, 0.182, 0.202), (0.060, 0.206, 0.200)], 0.027, 10, 1),
    ([(0.196, 0.236, 0.030), (0.214, 0.208, 0.054), (0.194, 0.182, 0.094), (0.158, 0.158, 0.130), (0.138, 0.128, 0.152)], 0.021, 7, 2),
    ([(0.010, 0.336, 0.070), (0.090, 0.326, 0.070), (0.136, 0.292, 0.098), (0.126, 0.248, 0.142), (0.074, 0.212, 0.184)], 0.029, 8, 0),
    ([(-0.024, 0.326, 0.100), (0.050, 0.312, 0.118), (0.086, 0.276, 0.148), (0.070, 0.230, 0.178), (0.020, 0.196, 0.198)], 0.030, 7, 2),
    # A lock beside her left cheek fills the hollow behind the long roll; a thin strand slips out of the fringe.
    ([(0.168, 0.205, -0.098), (0.150, 0.150, -0.138), (0.132, 0.090, -0.150), (0.122, 0.040, -0.146), (0.136, 0.012, -0.134)], 0.025, 7, 1),
    ([(0.206, 0.216, -0.050), (0.206, 0.192, -0.078), (0.186, 0.172, -0.104), (0.158, 0.150, -0.128)], 0.016, 6, 0),
]
# The ones over her shoulders are short: longer, their tips came through the sleeves on all fours.
# Rings: bearing, top, foot, half width, distance at the top and the foot, ring, way it rolls, share that rolls outward, bow
RINGS = [
    (66, 0.150, 0.070, 0.024, (0.000, 0.010), 0.024, -1, 0.00, 0.012),
    (82, 0.150, 0.084, 0.028, (0.004, 0.018), 0.031, 1, 0.15, 0.014),
    (104, 0.156, 0.088, 0.027, (0.004, 0.012), 0.027, -1, 0.42, 0.014),
    (125, 0.128, 0.050, 0.027, (0.004, 0.018), 0.034, 1, 0.12, 0.018),
    (147, 0.120, 0.040, 0.027, (0.004, 0.020), 0.034, -1, 0.15, 0.018),
    (169, 0.120, 0.034, 0.027, (0.004, 0.018), 0.034, 1, 0.10, 0.018),
    (92, 0.236, 0.146, 0.030, (0.004, 0.018), 0.030, -1, 0.40, 0.014),
    (113, 0.226, 0.158, 0.028, (0.004, 0.014), 0.033, 1, 0.12, 0.020),
    (136, 0.230, 0.160, 0.028, (0.004, 0.014), 0.033, -1, 0.15, 0.020),
    (159, 0.216, 0.118, 0.028, (0.004, 0.022), 0.036, 1, 0.12, 0.020),
    (106, 0.300, 0.224, 0.031, (0.002, 0.012), 0.026, 1, 0.10, 0.012),
    (130, 0.300, 0.214, 0.030, (0.002, 0.006), 0.028, -1, 0.15, 0.014),
    (156, 0.300, 0.214, 0.029, (0.002, 0.022), 0.036, 1, 0.12, 0.018),
]

# Down the middle of the back.
MIDDLE = [
    (183, 0.232, 0.140, 0.029, (0.004, 0.022), 0.036, 1, 0.12, 0.018),
    (177, 0.316, 0.232, 0.028, (0.002, 0.022), 0.034, -1, 0.12, 0.016),
    (190, 0.130, 0.050, 0.027, (0.004, 0.022), 0.032, -1, 0.10, 0.016),
]


def ring(g, side, i, turn, v0, v1, width, off, hook, way, flick, bow, steps=5):
    """A lock that falls in a soft wave and turns up at its tip. The two sides do not mirror each other."""
    dice = np.random.default_rng(70 * i + (side > 0))
    turn, v1, hook, width = turn + dice.uniform(-6, 6), v1 + dice.uniform(-0.024, 0.010), hook * dice.uniform(0.80, 1.18), width * dice.uniform(0.86, 1.10)
    steps -= i % 2 == 0
    t = np.linspace(0, 1, steps)
    p, out = on_hair(np.full(steps, turn * side), v0 + (v1 - v0) * t, off[0] + (off[1] - off[0]) * step(0, 0.8, t) - 0.022 * (1 - step(0, 0.35, t)))
    a = np.radians(turn * side)
    across = np.array([-np.sin(a), 0, np.cos(a)]) * way * side
    p = p - across * (1.25 * bow * np.sin(1.45 * np.pi * t))[:, None]
    d = unit(p[-1] - p[-2])
    lean = across * (1 - flick) + out[-1] * flick
    r = unit(lean - d * (d @ lean))
    # One that stands out shows its corners against the sky: it gets more of them, but fewer columns.
    stands = flick > 0.2
    arc, wind = (8, 275) if stands else (6, 205)
    q = np.radians(np.linspace(0, wind, arc + 1))[1:, None]
    size = hook * np.linspace(1, 0.58, arc)[:, None]
    p = np.vstack([p, p[-1] + r * hook - r * np.cos(q) * size + d * np.sin(q) * size + out[-1] * 0.006 * q * (1 - flick)])
    out = np.vstack([out, r * np.cos(q) - d * np.sin(q) if stands else np.repeat(out[-1:], arc, 0)])
    lock(g, p, width * (1.12 if stands else 1), out, 1.25 if stands else 0.95, ends=(0.25, 0.10 if stands else 0.05), closed=stands, paint=i % 3, flat=True)


def smooth(points, steps):
    from scipy.interpolate import CubicSpline

    p = np.asarray(points, float)
    t = np.r_[0, np.cumsum(np.linalg.norm(np.diff(p, axis=0), axis=1) ** 0.5)]
    return CubicSpline(t, p)(np.linspace(0, t[-1], steps))


def tucked(points, steps):
    """A roll whose two ends go under the hair."""
    p = np.asarray(points, float)
    way = unit(p - MASS)
    p[0] -= way[0] * 0.024
    p[-1] -= way[-1] * 0.016
    p = smooth(p, steps)
    # It lies on the hair below: one that stands off shows the sky behind it.
    x, z = p[:, 0] - HAIR_U, p[:, 2]
    under, _ = on_hair(np.degrees(np.arctan2(z / 0.192, x / np.where(x > 0, 0.224, 0.182))), p[:, 1])
    far = np.hypot(x, z)
    off = far - np.hypot(under[:, 0] - HAIR_U, under[:, 2])
    k = 1 - 0.75 * np.maximum(off - 0.015, 0) / far
    return np.column_stack([HAIR_U + x * k, p[:, 1], z * k])


def hair(g, base=own["hair"]):
    if g.lod:
        # Far off the mass alone covers her nape.
        short, body.rim_v = body.rim_v, own["rim_v"]
        try:
            base(g)
        finally:
            body.rim_v = short
        return
    n = 14
    t = np.arange(n) * 2 * np.pi / n
    ks = (0, 0.22, 0.46, 0.68, 0.88)
    rows = [shell_at(t, np.zeros(n), -0.040) + [0, 0.012, 0]] + [shell_at(t, np.full(n, k), 0.015 * (k > 0)) for k in ks]
    # The lower edge hangs in tips behind her cheeks.
    tips = (np.cos(t) < 0.25)[:, None] * np.array([[0.004, 0.012, 0], [0, -0.012, 0]])[np.arange(n) % 2]
    rows[0], rows[1] = rows[0] + tips, rows[1] + tips
    g.grid("hair", from_head(rows), rigid("head"), caps=(False, True), out=from_head(MASS), local=np.column_stack([np.tile(t, len(rows)), np.repeat([-0.1, *ks], n)]))
    behind = t[np.cos(t) < 0.25]
    g.grid("under", from_head([shell_at(behind, np.zeros(len(behind)), -0.012) + tips[np.cos(t) < 0.25] + [0, 0.004, 0]]), rigid("head"), caps=(True, False), out=from_head([0.0, 0.40, 0]))
    # Wisps break the edge of the hair over the nape. Further out they came through her sleeves on all fours.
    for i, (turn, long) in enumerate(((134, 0.018), (156, 0.024), (179, 0.038), (203, 0.028), (226, 0.018))):
        p, out = on_hair(np.array([turn, turn + 3, turn + 9 * (-1) ** i]), np.array([0.040, 0.004, -0.010 - long]), np.array([-0.012, 0.004, -0.004]))
        lock(g, p, 0.024, out, 0.5, ends=(0.9, 0.10), paint=2, flat=True)
    a = np.arange(9) * 2 * np.pi / 9
    g.grid("bun", from_head([body.bun_at(a, e, 1.08) for e in (-1.0, -0.2, 0.6, 1.2)]), rigid("head"), caps=(False, True), out=from_head(BUN))
    # Waves combed up into the bun, which they reach into.
    for i, (a0, a1, bow) in enumerate(((70, 98, 9), (102, 126, -9), (136, 154, 9), (172, 184, -8), (-70, -98, -9), (-104, -126, 9), (-138, -156, -9))):
        k = np.linspace(0, 1, 5)
        p, out = on_hair(a0 + (a1 - a0) * k + bow * np.sin(k * 2 * np.pi), 0.180 + 0.152 * np.sin(k * np.pi / 2), 0.004 + 0.016 * np.sin(np.pi * k))
        lock(g, p, 0.036, out, 0.6, ends=(0.12, 0.45), paint=i % 2, flat=True)
    # Strands swirling loosely up over it, their tips tucked in at the top.
    for i, (a0, long, w) in enumerate(((0, 170, 0.031), (60, 130, 0.027), (118, 175, 0.031), (180, 135, 0.028), (238, 165, 0.031), (300, 130, 0.027))):
        k = np.linspace(0, 1, 8)
        lift = 0.99 + 0.05 * np.sin(np.pi * k) * (i % 2) - 0.14 * step(0.66, 1.0, k)
        turn = np.radians(a0 + long * k)
        p = np.array([body.bun_at(x, e, z) for x, e, z in zip(turn, -0.85 + 2.15 * k ** 0.85, lift)])
        lock(g, p, w, core=BUN - [0, 0.06, 0], high=0.78, ends=(0.35, 0.12), paint=i % 3)
    for path, w, steps, shade in ROLLS:
        lock(g, tucked(path, steps), w, high=0.72, ends=(0.08, 0.05), paint=shade)
    # The long one at her left cheek ends in a ring.
    lock(g, tucked([(0.140, 0.250, -0.085), (0.150, 0.215, -0.135), (0.122, 0.160, -0.172), (0.092, 0.105, -0.184), (0.100, 0.055, -0.176), (0.122, 0.034, -0.158), (0.138, 0.054, -0.144), (0.126, 0.074, -0.150)], 12), 0.026, high=0.62, ends=(0.25, 0.12), closed=True, flat=True)
    g.both(lambda side: [ring(g, side, i, *row) for i, row in enumerate(RINGS)])
    for i, row in enumerate(MIDDLE):
        ring(g, 1, 20 + i, *row)
    # One long tail curls up behind her right shoulder.
    lock(g, smooth([(-0.106, 0.066, 0.096), (-0.120, 0.010, 0.118), (-0.128, -0.045, 0.140), (-0.120, -0.066, 0.176), (-0.108, -0.045, 0.206), (-0.106, -0.008, 0.212)], 10), 0.0145, high=0.9, ends=(0.8, 0.12), closed=True, flat=True)
    # The zigzag stitched along the lowest roll of the fringe, and the crossed grips.
    m = 12
    p = tucked(FRINGE, 81)[np.round(np.linspace(0.16, 0.86, m) * 80).astype(int)]
    p = p + unit(p - MASS) * 0.0215 + np.column_stack([np.zeros(m), 0.0055 * (-1.0) ** np.arange(m) - 0.003, np.zeros(m)])
    g.grid("grip", from_head(np.array([p - [0, 0.0024, 0], p + [0, 0.0024, 0]])), rigid("head"), closed=False, out=np.tile(from_head(MASS), (2 * m, 1)))
    for a, b in (((0.128, 0.215, 0.150), (0.098, 0.190, 0.178)), ((0.090, 0.214, 0.172), (0.126, 0.188, 0.166)), ((0.168, 0.196, 0.128), (0.148, 0.172, 0.146))):
        g.grid("grip", from_head(np.array(tube([(*a, 0.0032, 0.0032), (*b, 0.0032, 0.0032)], 3, up=(0.4, 0, 1)))), rigid("head"), caps=(True, True))


# ---------------------------------------------------------------- clothes
def sleeve(g, base=body.sleeve):
    """The hem of the sleeve turns with its inside: held back by the chest, it tore on a raised arm."""
    first = len(g.v)
    base(g)
    for i in range(first, len(g.v)):
        if g.part[i] == "sleeve" and g.lod == 0 and g.local[i][1] > 0.7 and dict(g.w[i]).get("torso", 0) > 0.12:
            g.w[i] = between("torso", "arm" + body.side_of(g.v[i][2]), 0.88)
        if g.part[i] == "cuff" and g.local[i][1] > 0.9:
            # The bottom of the dark inside sits near the hem: deeper in, the cloth of the armpit came through it.
            g.v[i] = (np.array(g.v[i]) + [0.007, -0.034, 0.016 * np.sign(g.v[i][2])]).tolist()


# The bloused hem ends this much higher than the donor's, and bags further out over the waistband.
RAISED, BAG = 0.048, 0.075


def raised(y):
    return RAISED * step(0.90, 0.70, y)


def shirt(g, base=body.shirt):
    first = len(g.v)
    base(g)
    for i in range(first, len(g.v)):
        if g.part[i] == "shirt":
            x, y, z = g.v[i]
            out = 1 + BAG * step(-0.20, 0.10, x) * step(0.640, 0.662, y) * step(0.830, 0.740, y) if g.lod == 0 else 1
            g.v[i] = [0.02 + (x - 0.02) * out, y + raised(y), z * out]


def unraised(where, kind):
    """Where the cloth of the shirt was before it was gathered up: its print, folds and hem are painted there."""
    y = np.linspace(0.55, 1.2, 2000)
    out, rows = where.copy(), kind == "shirt"
    out[rows, 1] = np.interp(where[rows, 1], y + raised(y), y)
    return out


# How far from her middle the solver holds the cloth over either knee (motion/apron.ts, drape.at).
KNEE = 0.090


def skirt_weights(points, base=body.skirt_weights):
    """The twin's, spread evenly from knee to knee and round their outside, so no single fold hangs or stands out in a corner.
    At mid-thigh the hips hold some of the front, or it stands over her lap like a tent. Seated, the solver lets the hem fall over
    the knees (`hangingSkirt: 'kneeFall'`, motion/apron.ts); it counts on what the joints bear at (0.195, 0.400) and (0.232, 0.306)."""
    points = np.asarray(points, float)
    rows = []
    for row, p in zip(base(points), points):
        w, side = dict(row), body.side_of(p[2])
        front = float(step(-0.06, 0.15, p[0]))
        if not front or w.get("hip", 0) > 0.5:
            rows.append(row)
            continue
        far, y = abs(p[2]), p[1]
        shin = w.get("shin" + side, 0) * (1 - front) + front * 0.24 * float(step(0.46, 0.31, y) * step(0.02, 0.09, far))
        lap = max(w.get("backpackSocket", 0), front * 0.27 * float(step(0.62, 0.42, y)) if far > KNEE else 0)
        hip = w.get("hip", 0) + front * 0.09 * float(step(0.46, 0.50, y) * step(0.62, 0.55, y))
        thighs = {n: w[n] for n in ("legL", "legR") if n in w}
        rest = (1 - shin - lap - hip) / sum(thighs.values())
        w = {n: k * rest for n, k in thighs.items()} | {"shin" + side: shin, "backpackSocket": lap, "hip": hip}
        w = {n: k for n, k in w.items() if k > 1e-3}
        assert len(w) <= 4, (p, w)
        rows.append([(n, round(k / sum(w.values()), 4)) for n, k in w.items()])
    return rows


body.skirt_weights = skirt_weights


def skirt_at(turn, y, off=0.0, base=body.skirt_at):
    """Shallower folds at her sides: seated, a deep one stood out of the hem as a ragged corner."""
    p = base(turn, y, off)
    c = np.cos(turn)
    return p + (twin.skirt_plain(turn, y, off) - p) * (0.65 * step(0.75, 0.25, np.abs(c + 0.05)))[..., None]


body.skirt_at = skirt_at


def skirt(g, base=body.skirt):
    """The twin's skirt, which lies over her knees. Its waistband reaches well up under the shirt, or a gap opens between
    the two when she lies folded."""
    first = len(g.v)
    base(g)
    for i in range(first, len(g.v)):
        if g.part[i] == "skirt" and g.v[i][1] > 0.69:
            g.v[i] = (g.v[i][0], 0.770, g.v[i][2])
            g.w[i] = rigid("hip")
    if g.lod == 0:
        # In front the lining bends where the cloth bends, at the knee and at mid-thigh, or it comes through on her lap.
        i = g.part.index("lining", first) + 16
        # Beside her hips it stays: any lower, it closes over the raw end of a lost leg.
        for j, turn in enumerate((np.arange(0, 32, 2) + 0.5) * np.pi / 16):
            k = float(step(0.30, 0.75, np.cos(turn)))
            if k:
                rows = np.concatenate([body.skirt_at(np.array([turn]), np.array([y]), off) for y, off in ((0.450 - 0.050 * k, -0.010 - 0.012 * k), (0.600 - 0.100 * k, -0.010 - 0.040 * k))])
                for at, p, w in zip((i + j, i + j + 16), rows, body.worn(rows)):
                    g.v[at], g.w[at] = p.tolist(), w



def legs(g, base=body.legs):
    """Slimmer thighs stay under the skirt, most of all far off, where it has two rows."""
    first = len(g.v)
    base(g)
    for i in range(first, len(g.v)):
        if g.lod == 2 and g.v[i][1] > 0.40:
            axis = np.array([0.010, g.v[i][1], 0.100 * np.sign(g.v[i][2])])
            g.v[i] = (axis + (np.array(g.v[i]) - axis) * 0.55).tolist()
        if g.lod == 0 and g.part[i] == "leg" and 0.33 < g.v[i][1] < 0.62:
            # Flattest in front, where the cloth lies on them as she falls back.
            y = g.v[i][1]
            axis = np.array([0.012, y, 0.100 * np.sign(g.v[i][2])])
            q = np.array(g.v[i]) - axis
            k = float(step(0.33, 0.40, y) * step(0.62, 0.56, y))
            g.v[i] = (axis + q * [1 - k * (0.34 if q[0] > 0 else 0.12), 1, 1 - 0.16 * k]).tolist()


def shoes(g, base=body.shoes):
    """Thick flat laces tied in a full bow with two loose ends. Bow and tongue lie close to the shoe: on all fours, soles up, she
    knelt on them and her palms hung in the air."""
    if g.lod:
        return base(g)
    first, grid = len(g.v), g.grid
    g.grid = lambda part, *a, **k: None if part == "lace" else grid(part, *a, **k)
    try:
        base(g)
    finally:
        del g.grid
    for i in range(first, len(g.v)):
        if g.part[i] == "tongue" and g.v[i][1] > 0.132:
            g.v[i][1] = 0.132 + 0.45 * (g.v[i][1] - 0.132)

    def laces(side):
        hold = rigid("foot" + body.side_of(side))
        at = lambda a, h, w: body.shoe_point(np.array(float(a)), float(h), np.array(float(w)), side)
        ahead, up = unit(at(1, 0, 0) - at(0, 0, 0)), np.array([0, 1.0, 0])
        # Three bars arched over the tongue, seen from above only.
        for a, h, w in ((0.130, 0.113, 0.036), (0.107, 0.122, 0.036), (0.085, 0.129, 0.034)):
            q = np.array([-1, -0.55, 0, 0.55, 1])
            line = np.array([at(a - 0.012 * k * k, h - 0.019 * k * k, w * k) for k in q])
            lean = unit(ahead * 0.92 - up * 0.38)
            rows = np.stack([line - lean * 0.0088 - up * 0.004, line + up * 0.0058, line + lean * 0.0088 - up * 0.004], 1)
            normal = np.stack([up - lean * 0.9, up + 0 * lean, up + lean * 0.9]) + unit(at(0, 0, 1) - at(0, 0, 0)) * (0.7 * q)[:, None, None]
            grid("lace", rows, hold, closed=False, out=np.repeat(line - up * 0.05, 3, 0), normal=unit(normal).reshape(-1, 3))
        tie = at(0.076, 0.131, 0)
        for q in (-1, 1):
            out = unit(at(0, 0, q) - at(0, 0, 0))
            # A loop: narrow at the knot, round and full at its end.
            path = [(*(tie + out * d + up * h - ahead * b), high, deep) for d, h, b, high, deep in ((0.002, 0.001, 0, 0.0050, 0.0050), (0.019, 0.0070, 0.001, 0.0080, 0.0125), (0.041, 0.0050, 0.003, 0.0090, 0.0155), (0.056, -0.004, 0.005, 0.0055, 0.0090))]
            rings = tube(path, 5, start=np.pi / 2, up=ahead)
            normal = unit(rings - np.array(path)[:, None, :3])
            normal = np.vstack([normal.reshape(-1, 3), [out]])
            grid("lace", rings, hold, caps=(False, True), normal=normal)
            line = [tie + out * d + ahead * a + up * h for d, a, h in ((0.005, 0.008, 0.005), (0.019, 0.020, 0.0045), (0.036, 0.027, -0.010))]
            grid("lace", [[p - out * 0.004 + ahead * 0.004, p + out * 0.004 - ahead * 0.004] for p in line], hold, closed=False, out=np.repeat(line, 2, 0) - up * 0.1, normal=np.repeat([unit(up + 0.4 * out)], 6, 0))
        knot = tube([(*(tie + up * 0.002 - ahead * 0.008), 0.0085, 0.0085), (*(tie + up * 0.003 + ahead * 0.011), 0.0080, 0.0080)], 4, up=up)
        normal = unit(np.vstack([(knot - tie + up * 0.006).reshape(-1, 3), [ahead + up]]))
        grid("lace", knot, hold, caps=(False, True), normal=normal)

    g.both(laces)


def shoe_paint(p, local, kind, normal, base=paint.shoe_paint):
    """Woven laces: the loops of the bow are dark inside, and every lace has its shade at the edge."""
    c = base(p, local, kind, normal)
    co, si = np.cos(body.YAW), np.sin(body.YAW)
    x, z = p[:, 0] - body.J["footR"][0], p[:, 2] - body.J["footR"][2] + 0.004
    along, across = x * co + z * si, np.abs(-x * si + z * co)
    rows = kind == "lace"
    weave = 1 + 0.10 * np.sin((along + across) * 2 * np.pi / 0.0034) * np.sin((along - across) * 2 * np.pi / 0.0034)
    c[rows] *= (weave * (0.80 + 0.24 * step(-0.2, 0.7, normal[:, 1])))[rows, None]
    # The bars turn down at either edge; the bow throws its shade on them.
    bar = rows & (along > 0.084) & (p[:, 1] < 0.137)
    c *= np.where(bar, 1 - 0.42 * np.abs(2 * local[:, 0] - 1) ** 3, 1)[:, None]
    # Metal eyelets at the ends of the bars, and a double seam round the heel.
    upper = kind == "upper"
    for a in (0.076, 0.097, 0.119):
        far = np.hypot(along - a, (across - 0.040) * 0.9)
        mix(c, [0.86, 0.80, 0.70], upper * step(0.0066, 0.0056, far))
        mix(c, [0.10, 0.06, 0.05], upper * step(0.0034, 0.0025, far))
        mix(c, [0.30, 0.09, 0.09], upper * np.exp(-(((far - 0.0078) / 0.0014) ** 2)) * 0.6)
    for a in (-0.018, -0.024):
        mix(c, [0.86, 0.72, 0.58], upper * (p[:, 1] < 0.115) * step(0.0011, 0.0006, np.abs(along - a)) * ((p[:, 1] % 0.0068) < 0.0044) * 0.85)
    mix(c, [0.30, 0.08, 0.08], upper * (p[:, 1] < 0.115) * step(0.0022, 0.0008, np.abs(along + 0.0275)) * 0.6)
    hollow = np.hypot((across - 0.036) / 0.0125, (along - 0.074) / 0.0050)
    mix(c, [0.34, 0.25, 0.19], rows * step(1.05, 0.75, hollow) * (normal[:, 1] > 0.1) * (p[:, 1] > 0.126) * 0.75)
    return c


paint.shoe_paint = shoe_paint


def flesh(p, warm=0.0, base=paint.flesh):
    """Her throat takes the shade under the jaw it runs into."""
    c = base(p, warm)
    mix(c, [0.70, 0.43, 0.29], 0.40 * step(1.090, 1.125, p[:, 1]) * step(1.170, 1.160, p[:, 1]) * (np.hypot(p[:, 0] - 0.015, p[:, 2]) < 0.062))
    return c


paint.flesh = flesh
body.head, body.hair, body.sleeve, body.skirt, body.legs, body.shoes, body.shirt = head, hair, sleeve, skirt, legs, shoes, shirt


# ---------------------------------------------------------------- paint
def hair_paint(target, h, local, kind, normal):
    """Honey locks: fine hairs run down each one and part it softly; light lies across its back and on its tip."""
    c = np.zeros((len(h), 3))
    deep, base, warm, shine = np.array([[0.370, 0.190, 0.085], [0.640, 0.405, 0.195], [0.800, 0.545, 0.285], [0.960, 0.740, 0.430]])

    def lay(rows, lane, light, dark):
        fine = 0.8 * noise(lane * [26, 0.9, 1], 1, 181) + 0.7 * noise(lane * [58, 1.3, 1], 1, 182) + 0.45 * noise(lane * [120, 1.8, 1], 1, 183)
        q = np.tile(base, (len(rows), 1))
        mix(q, warm, step(-0.35, 0.75, 0.75 * fine + light))
        mix(q, shine, 0.80 * step(0.42, 1.30, 0.75 * fine + light))
        mix(q, deep, 0.40 * step(0.10, -0.80, fine) + 0.80 * np.clip(dark, 0, 1))
        c[rows] = q * (0.84 + 0.26 * step(-0.5, 0.8, normal[rows, 1]))[:, None]

    rows = np.flatnonzero(kind == "lock")
    u, t, seed = local[rows, 0] % 10, local[rows, 1], np.floor(local[rows, 0] / 10)
    behind = u > 1
    u = np.where(behind, (u - 1) / 0.4, u)
    rim = np.abs(u - 0.5) * 2
    part = np.zeros(len(rows))
    for k in range(8):
        way = 0.09 + 0.117 * k + 0.030 * np.sin(t * 5 + seed * 1.7 + 2.1 * k)
        part = np.maximum(part, np.exp(-(((u - way) / 0.019) ** 2)) * step(0.04, 0.2, t) * (0.55 + 0.45 * np.sin(t * 7 + seed + 1.3 * k)))
    glow = 0.62 * np.exp(-(((t - 0.36) / 0.17) ** 2)) + 0.42 * step(0.66, 0.92, t) + 0.30 * np.exp(-((rim / 0.55) ** 2)) - 0.13
    lay(rows, np.column_stack([u * 0.42 + 0.02 * np.sin(t * 6 + seed) + seed * 0.37, t * 3.0, seed]), glow + 0.12 * behind, 0.36 * part + 0.50 * step(0.74, 1.0, rim) * ~behind + 0.55 * step(0.16, 0.0, t))
    rows = np.flatnonzero(kind == "hair")
    turn, k = local[rows].T
    lay(rows, np.column_stack([np.cos(turn + 0.6 * k) * 0.8, k * 2 + np.sin(turn + 0.6 * k), 0 * k]), 0.10 * np.sin(turn * 9 + 5 * k), 0.50 + 0.22 * np.sin(turn * 17 + 9 * k) + 0.4 * step(0.10, -0.04, k))
    rows = np.flatnonzero(kind == "bun")
    q = h[rows] - BUN
    turn = np.arctan2(q[:, 2], q[:, 0])
    lay(rows, np.column_stack([q[:, 1] * 6 - turn * 0.12, turn, 0 * turn]), 0 * turn - 0.1, 0.40 + 0 * turn)
    # The game keeps only the lightness and lays her hair tone over it: draw the strands stronger.
    c *= np.clip((c @ paint.LUMA)[:, None] / 0.46, 0.05, 3) ** 0.85
    # Seen from below: the same hairs in their own shade, drawn in towards the nape.
    rows = np.flatnonzero(kind == "under")
    turn, k = np.arctan2(h[rows, 2], h[rows, 0] + 0.02), np.clip(1 - np.hypot(h[rows, 2], h[rows, 0] + 0.02) / 0.17, 0, 1)
    lay(rows, np.column_stack([turn * 0.9, k * 1.5, 0 * k]), 0.35 * np.sin(turn * 21 + 3 * np.sin(turn * 5)) - 0.1, 0.30 + 0.35 * k)
    c[rows] *= 0.50
    return c


paint.hair_paint = hair_paint


def cat():
    """The print traced from the picture, four times as fine: read off its lightness, its edge was lost in the folds."""
    k = 4
    m = np.zeros((paint.H * k, paint.W * k), np.uint8)
    at = lambda x, y: (np.array([380 + np.asarray(x) / 1.5, 600 + np.asarray(y) / 1.5]).T * k).round().astype(np.int32)
    area = lambda value, *pts: cv2.fillPoly(m, [at(*np.array(pts, float).T)], value)

    def spot(value, x, y, rx, ry, turn=0):
        a = np.linspace(0, 2 * np.pi, 40)
        r = 1 + 0.07 * np.sin(3 * a + x) + 0.05 * np.sin(5 * a + y)
        c, s = np.cos(np.radians(turn)), np.sin(np.radians(turn))
        cv2.fillPoly(m, [at(x + r * (rx * np.cos(a) * c - ry * np.sin(a) * s), y + r * (rx * np.cos(a) * s + ry * np.sin(a) * c))], value)

    area(255, (62, 66), (84, 84), (112, 93), (164, 93), (196, 80), (212, 62), (222, 44), (229, 78), (231, 120), (233, 165), (241, 230), (238, 295), (250, 350), (268, 386), (276, 396), (250, 412), (210, 436), (160, 446), (78, 442), (93, 412), (103, 370), (108, 320), (108, 250), (106, 190), (98, 130))
    area(0, (106, 134), (114, 118), (132, 111), (150, 120), (158, 140), (172, 152), (169, 170), (156, 166), (146, 158), (136, 172), (118, 160))
    for x, y, rx, ry in ((219, 200, 13, 17), (238, 214, 16, 13), (214, 232, 13, 13), (227, 252, 14, 17), (247, 236, 12, 14), (120, 314, 11, 9), (112, 306, 7, 7), (214, 402, 19, 10), (232, 394, 13, 8)):
        spot(0, x, y, rx, ry)
    for x, y, rx, ry, turn in ((236, 236, 6, 8, 0), (268, 208, 17, 25, 8), (291, 338, 19, 15, 30), (296, 352, 9, 9, 0), (72, 462, 18, 12, 15), (262, 424, 40, 15, -14), (206, 456, 20, 11, -10), (296, 470, 28, 14, 20)):
        spot(255, x, y, rx, ry, turn)
    return cv2.GaussianBlur(m, (0, 0), 1.6).astype(np.float32) / 255


CAT_MAP = cat()


def printed_ink(q, colour, look):
    return map_coordinates(CAT_MAP, [q[:, 1] * 4 - 0.5, q[:, 0] * 4 - 0.5], order=1, mode="nearest")


paint.printed_ink = printed_ink


def creases(turn, y):
    """Height of the folds in her shirt, metres: gathers over the hem, long rolls where it sags, pulls below the arms."""
    h = 0.0070 * np.sin(turn * 13 + 1.6 * np.sin(turn * 3 + 1) + 14 * (y - 0.69)) * step(0.790, 0.715, y) * step(0.640, 0.668, y) * (0.65 + 0.35 * np.sin(turn * 4 + 2))
    dice = np.random.default_rng(12)
    for i in range(26):
        low = i < 16
        a, b = dice.uniform(-np.pi, np.pi), dice.uniform(0.690, 0.800) if low else dice.uniform(0.80, 0.98)
        slope, long, thin = dice.uniform(-0.34, 0.34) if low else dice.choice([-1, 1]) * dice.uniform(0.7, 1.6), dice.uniform(0.07, 0.13), dice.uniform(0.007, 0.012)
        x = ((turn - a + np.pi) % (2 * np.pi) - np.pi) * 0.20
        along, away = (x + slope * (y - b)) / np.hypot(1, slope), (y - b - slope * x - 2.2 * x * x) / np.hypot(1, slope)
        h = h + (0.0090 if low else 0.0050) * np.exp(-((away / thin) ** 2) - (along / long) ** 4)
    return h


def dress_paint(target, where, normal, kind, local, base=paint.dress_paint):
    """Deep folds and a coarse jersey on the shirt; a fine herringbone and a sewn, fraying hem on the skirt."""
    where = unraised(where, kind)
    twill, paint.twill = paint.twill, lambda along, y: 0 * y
    cloth = kind == "skirt"
    lifted = where.copy()
    hem = where[:, 1] - 0.306
    # The threads painted along the twin's edge stay out: the lowest cloth is taken from just above them.
    lifted[cloth, 1] = 0.306 + np.where(hem < 0.044, 0.030 + 0.32 * hem, hem)[cloth]
    try:
        out = base(target, lifted, normal, kind, local)
    finally:
        paint.twill = twill
    rows = np.flatnonzero(cloth)
    p, hem, c = where[rows], hem[rows], out[rows]
    turn = np.arctan2(p[:, 2], p[:, 0] - 0.024)
    along = turn * 0.22
    column = (along / 0.0170) % 2
    weave = np.sin((p[:, 1] + np.abs(column - 1) * 0.0170) * 2 * np.pi / 0.0105)
    c *= (1 + 0.36 * weave + 0.05 * noise(p, 110, 191))[:, None]
    c *= (1 - 0.30 * np.exp(-(((hem - 0.0215) / 0.0030) ** 2)) + 0.10 * step(0.019, 0.014, hem))[:, None]
    mix(c, [0.80, 0.63, 0.40], step(0.0022, 0.0010, np.abs(hem - 0.0165)) * ((along % 0.0105) < 0.0070) * 0.9)
    # On all fours the gathers under the shirt lie open and stretched: up there they are shallow and out of the shade.
    high = step(0.54, 0.64, p[:, 1])
    c *= ((1 - 0.6 * high * 0.24 * np.sin(turn * 27 + 2 * np.sin(turn * 5))) * (1 + 0.22 * high))[:, None]
    # Loose ends: thin, uneven, most of them short.
    ends = np.random.default_rng(8).random((256, 3))
    n = (turn / (2 * np.pi) % 1) * 256
    i, f = np.floor(n).astype(int) % 256, n % 1
    long = 0.0025 + 0.0085 * ends[i, 0] ** 3
    mix(c, [0.70, 0.60, 0.46], step(long, long * 0.7, hem) * step(0.34, 0.20, np.abs(f - 0.3 - 0.4 * ends[i, 1])) * 0.85)
    mix(c, [0.12, 0.10, 0.09], step(0.0035, 0.0010, hem) * 0.5)
    out[rows] = c
    # The inside is brown cloth all the way up: darker, it read as a black hole when she lies or falls.
    rows = kind == "lining"
    out[rows] *= (0.80 + 0.32 * step(0.312, 0.45, where[rows, 1]))[:, None]
    rows = np.flatnonzero(kind == "shirt")
    p, c = where[rows], out[rows]
    turn = np.arctan2(p[:, 2], p[:, 0] - 0.02)
    y = p[:, 1] - body.droop(turn) * step(0.80, 0.69, p[:, 1])
    e = 0.004
    # Lit from above: a fold is bright on its back and dark below it.
    tilt = (creases(turn, y - e) - creases(turn, y + e)) / (2 * e)
    side = (creases(turn - e / 0.2, y) - creases(turn + e / 0.2, y)) / (2 * e)
    c *= np.clip(1 + 0.26 * np.tanh(1.2 * tilt) + 0.15 * np.tanh(1.2 * side), 0.55, 1.35)[:, None]
    for i, (q, u, v) in enumerate(((c, turn * 0.20, p[:, 1]), (out[kind == "sleeve"], local[kind == "sleeve", 0] * 0.55, local[kind == "sleeve", 1] * 0.26))):
        q *= (1 + 0.07 * np.sin(u * 2 * np.pi / 0.0085) * np.sin(v * 2 * np.pi / 0.0085 + np.pi * np.floor(u / 0.0085)))[:, None]
        if i:
            out[kind == "sleeve"] = q
    out[rows] = c
    return out


paint.dress_paint = dress_paint


def turned(colour, where, kind, base=twin.turned.__defaults__[0]):
    """Her own skirt soaked red with blood nearly all over, front and back: herringbone, pale patches, folds and the sewn hem still show."""
    where = unraised(where, kind)
    sick, eyes = base(colour, where, kind)
    rows = np.flatnonzero(kind == "skirt")
    p, own = where[rows], colour[rows]
    grey = own @ paint.LUMA
    turn = np.arctan2(p[:, 2], p[:, 0] - 0.024)
    c = own * [0.84, 0.79, 0.72]
    # Mud, thickest at the hem.
    low = step(0.47, 0.31, p[:, 1])
    mix(c, np.array([0.170, 0.125, 0.075]) * np.clip(grey / 0.31, 0.6, 1.4)[:, None], 0.72 * step(0.16, 0.42, noise(p, 11, 126) + 0.55 * noise(p, 31, 127) + 0.34 * low))
    # Blood that ran down from her lap, in tongues along the folds, and splashes all round.
    lap = np.exp(-(((turn + 0.10) / 0.85) ** 2)) * step(0.31, 0.56, p[:, 1] + 0.055 * np.sin(turn * 13) + 0.03 * np.sin(turn * 29))
    wet = 0.50 + 0.20 * lap + 0.62 * noise(p, 9, 131) + 0.34 * noise(p, 33, 132)
    soak = step(0.21, 0.29, wet)
    blood = np.array([0.470, 0.050, 0.050]) * np.clip(grey / 0.31, 0.50, 1.35)[:, None]
    # Dried dark along its edge.
    blood *= (1 - 0.50 * np.exp(-(((wet - 0.28) / 0.055) ** 2)))[:, None]
    # The bleached patches took less of it.
    pale = step(0.40, 0.50, grey) * step(0.16, 0.10, own[:, 0] - own[:, 1])
    mix(c, blood, 0.92 * soak * (1 - 0.80 * pale))
    drops = step(0.40, 0.48, noise(p, 62, 133) + 0.35 * noise(p, 24, 134))
    mix(c, [0.270, 0.022, 0.026], 0.85 * drops * (1 - soak))
    # Torn along the hem: dark nicks with pale threads beside them.
    hem = p[:, 1] - 0.306
    teeth = np.random.default_rng(15).random((40, 2))
    n = (turn / (2 * np.pi) % 1) * 40
    i, f = np.floor(n).astype(int) % 40, np.abs(n % 1 - 0.5) * 2
    nick = np.where(teeth[i, 0] > 0.45, 0.010 + 0.030 * teeth[i, 1], 0) * (1 - f / 0.8)
    mix(c, [0.62, 0.50, 0.38], step(-0.004, 0.0, nick - hem) * (nick > 0) * 0.7)
    mix(c, [0.045, 0.030, 0.026], step(0.0, 0.003, nick - hem) * 0.95)
    sick[rows] = c
    return sick, eyes


paint.turned = turned


def main():
    near = None
    for lod in range(3):
        b = body.sculpt(lod)
        names, count = np.unique(b.part[b.f[:, 0]], return_counts=True)
        print(lod, len(b.f), dict(zip(names.tolist(), count.tolist())), b.v.min(0).round(3), b.v.max(0).round(3))
        if "--shape" in sys.argv:
            continue
        uv = paint.unwrap(b, paint.SIZE[lod])
        done = twin.near_tier(b, uv) if lod == 0 else twin.far_tier(b, uv, near)
        near = near or done
        used, where, _, kind, calm, fear, _ = done
        path = paint.WEB / f"skin.civilian-woman-a.lod{lod}.webp"
        paint.tiers(path, lod, used, where, kind, calm, fear)
        flat = [(i, body.NAMES.index(name), w) for i, row in enumerate(b.w) for name, w in row]
        owner = [body.NAMES.index(twin.owner_of(row, part)) for row, part in zip(b.w, b.part)]
        np.savez(paint.CACHE / f"civilian-woman-a.lod{lod}.npz", owner=owner, v=b.v, f=b.f, uv=(uv * [0.5, -1] + [0, 1]).reshape(-1, 2), w=np.array(flat), role=b.role, n=b.n)
        print("  ", f"{used.mean():.2f} of the map used", [path.with_suffix(s).stat().st_size // 1024 for s in (".webp", ".mid.webp", ".low.webp")], "KB")


if __name__ == "__main__":
    main()
