"""The woman in the cat shirt, finished: the body of sculpt.py and paint.py with the repairs its reuse brought to light.

    sh tools/blender/figures/reuse/stage.sh civilian-woman-a civilian-woman-a

The Grove woman (civilian-adult-f) and Mia started from sculpt.py and mended its neck, wounds, seat, sleeves and skirt. She takes
those from them and keeps what sets her apart from her twin: her face, her knit, the high bun and the big rolls over the brow.
New are the locks: round-backed, with rings that close smoothly.
"""

import importlib.util
import json
from pathlib import Path
import sys

import numpy as np

ROOT = Path(__file__).resolve().parents[2]
sys.path[:0] = [str(ROOT / "assets/skin.civilian-woman-a"), str(ROOT / "tools/blender/figures")]
import paint  # noqa: E402
import sculpt as body  # noqa: E402
from sculpt import HAIR_U, HAIR_V, between, from_head, on_hair, rigid, shell_at, step, tube, unit  # noqa: E402

own = {name: getattr(body, name) for name in ("FACE", "hair", "head")}
own_paint = {name: getattr(paint, name) for name in ("MID", "QUALITY", "knit")}
# Loaded by path: under its own name `figure` it would be this very file.
spec = importlib.util.spec_from_file_location("grove_woman", ROOT / "assets/skin.civilian-adult-f/figure.py")
twin = importlib.util.module_from_spec(spec)
spec.loader.exec_module(twin)
body.FACE = own["FACE"]
for name, value in own_paint.items():
    setattr(paint, name, value)

# The lid the game draws is this wide: an eye any wider keeps a pale rim when it closes.
body.EYE_W, body.EYE_RW = paint.EYE_W, paint.EYE_RW = 0.0530, 0.0292
paint.INK = (0.548, 0.518)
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
# Rings: bearing, top, foot, half width, distance at the top and the foot, ring, way it rolls, share that rolls outward, bow
RINGS = [
    (66, 0.150, 0.070, 0.020, (0.000, 0.010), 0.024, -1, 0.00, 0.012),
    (84, 0.140, 0.052, 0.023, (0.004, 0.020), 0.031, 1, 0.15, 0.016),
    (104, 0.130, 0.036, 0.024, (0.004, 0.024), 0.033, -1, 0.70, 0.018),
    (125, 0.120, 0.030, 0.027, (0.004, 0.018), 0.034, 1, 0.12, 0.018),
    (147, 0.120, 0.040, 0.027, (0.004, 0.020), 0.034, -1, 0.15, 0.018),
    (169, 0.120, 0.034, 0.027, (0.004, 0.018), 0.034, 1, 0.10, 0.018),
    (92, 0.226, 0.136, 0.025, (0.004, 0.034), 0.036, -1, 0.65, 0.018),
    (113, 0.216, 0.118, 0.028, (0.004, 0.030), 0.037, 1, 0.12, 0.020),
    (136, 0.222, 0.128, 0.028, (0.004, 0.032), 0.037, -1, 0.15, 0.020),
    (159, 0.216, 0.118, 0.028, (0.004, 0.030), 0.036, 1, 0.12, 0.020),
    (106, 0.296, 0.212, 0.027, (0.002, 0.036), 0.036, 1, 0.55, 0.016),
    (130, 0.300, 0.214, 0.029, (0.002, 0.030), 0.036, -1, 0.15, 0.018),
    (156, 0.300, 0.214, 0.029, (0.002, 0.030), 0.036, 1, 0.12, 0.018),
]

# Down the middle of the back.
MIDDLE = [
    (183, 0.232, 0.140, 0.029, (0.004, 0.034), 0.036, 1, 0.12, 0.018),
    (177, 0.316, 0.232, 0.028, (0.002, 0.030), 0.034, -1, 0.12, 0.016),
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
    stands = flick > 0.3
    arc, wind = (8, 275) if stands else (6, 205)
    q = np.radians(np.linspace(0, wind, arc + 1))[1:, None]
    size = hook * np.linspace(1, 0.58, arc)[:, None]
    p = np.vstack([p, p[-1] + r * hook - r * np.cos(q) * size + d * np.sin(q) * size + out[-1] * 0.006 * q * (1 - flick)])
    out = np.vstack([out, r * np.cos(q) - d * np.sin(q) if stands else np.repeat(out[-1:], arc, 0)])
    lock(g, p, width, out, 0.95, ends=(0.4, 0.06), closed=stands, paint=i % 3, flat=True)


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
    return smooth(p, steps)


def hair(g, base=own["hair"]):
    if g.lod:
        base(g)
        return
    n = 14
    t = np.arange(n) * 2 * np.pi / n
    ks = (0, 0.22, 0.52, 0.82)
    rows = [shell_at(t, np.zeros(n), -0.040) + [0, 0.012, 0]] + [shell_at(t, np.full(n, k), 0.008 * (k > 0)) for k in ks]
    # The lower edge hangs in tips behind her cheeks.
    tips = (np.cos(t) < 0.25)[:, None] * np.array([[0.004, 0.012, 0], [0, -0.012, 0]])[np.arange(n) % 2]
    rows[0], rows[1] = rows[0] + tips, rows[1] + tips
    g.grid("hair", from_head(rows), rigid("head"), caps=(False, True), out=from_head(MASS), local=np.column_stack([np.tile(t, len(rows)), np.repeat([-0.1, *ks], n)]))
    behind = t[np.cos(t) < 0.25]
    g.grid("under", from_head([shell_at(behind, np.zeros(len(behind)), -0.012) + tips[np.cos(t) < 0.25] + [0, 0.004, 0]]), rigid("head"), caps=(True, False), out=from_head([0.0, 0.40, 0]))
    # Wisps break the edge of the hair over the nape.
    for i, (turn, long) in enumerate(((118, 0.050), (149, 0.036), (178, 0.054), (208, 0.040), (238, 0.050))):
        p, out = on_hair(np.array([turn, turn + 3, turn + 9 * (-1) ** i]), np.array([0.040, 0.004, -0.010 - long]), np.array([-0.012, 0.004, -0.004]))
        lock(g, p, 0.024, out, 0.5, ends=(0.9, 0.05), paint=2, flat=True)
    a = np.arange(7) * 2 * np.pi / 7
    g.grid("bun", from_head([body.bun_at(a, e, 1.08) for e in (-1.0, -0.2, 0.6, 1.2)]), rigid("head"), caps=(False, True), out=from_head(BUN))
    # Waves combed up into the bun, which they reach into.
    for i, (a0, a1, bow) in enumerate(((70, 98, 9), (102, 126, -9), (136, 154, 9), (172, 184, -8), (-70, -98, -9), (-104, -126, 9), (-138, -156, -9))):
        k = np.linspace(0, 1, 5)
        p, out = on_hair(a0 + (a1 - a0) * k + bow * np.sin(k * 2 * np.pi), 0.180 + 0.152 * np.sin(k * np.pi / 2), 0.004 + 0.016 * np.sin(np.pi * k))
        lock(g, p, 0.036, out, 0.6, ends=(0.6, 0.6), paint=i % 2, flat=True)
    # Strands swirling loosely up over it, their tips tucked in at the top.
    for i, (a0, long, w) in enumerate(((0, 170, 0.031), (60, 130, 0.027), (118, 175, 0.031), (180, 135, 0.028), (238, 165, 0.031), (300, 130, 0.027))):
        k = np.linspace(0, 1, 8)
        lift = 1.03 + 0.09 * np.sin(np.pi * k) * (i % 2) - 0.09 * step(0.72, 1.0, k)
        turn = np.radians(a0 + long * k)
        p = np.array([body.bun_at(x, e, z) for x, e, z in zip(turn, -0.85 + 2.15 * k ** 0.85, lift)])
        lock(g, p, w, core=BUN - [0, 0.06, 0], high=0.78, ends=(0.7, 0.35), paint=i % 3)
    for path, w, steps, shade in ROLLS:
        lock(g, tucked(path, steps), w, high=0.60, ends=(0.30, 0.16), paint=shade)
    # The long one at her left cheek ends in a ring.
    lock(g, tucked([(0.140, 0.250, -0.085), (0.150, 0.215, -0.135), (0.122, 0.160, -0.172), (0.092, 0.105, -0.184), (0.100, 0.055, -0.176), (0.122, 0.034, -0.158), (0.138, 0.054, -0.144), (0.126, 0.074, -0.150)], 12), 0.026, high=0.62, ends=(0.25, 0.12), closed=True, flat=True)
    g.both(lambda side: [ring(g, side, i, *row) for i, row in enumerate(RINGS)])
    for i, row in enumerate(MIDDLE):
        ring(g, 1, 20 + i, *row)
    # One long tail curls up behind her right shoulder.
    lock(g, smooth([(-0.120, 0.010, 0.120), (-0.128, -0.045, 0.140), (-0.120, -0.066, 0.176), (-0.108, -0.045, 0.206), (-0.106, -0.008, 0.212)], 10), 0.0145, high=0.9, ends=(0.8, 0.12), closed=True, flat=True)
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


KNEE = 0.40


def skirt_weights(points):
    """The mix of joints solved for the skirt of the same body on Mia (skin.mia.aftermath/drape.py), by bearing and height.
    In front each thigh carries more of its own cloth: half risen from the road, her knees came through it."""
    d = json.loads((ROOT / "assets/skin.mia.aftermath/drape.json").read_text())
    table, n = np.array(d["w"]), d["n"]
    p = np.asarray(points, float)
    c = (np.arctan2(p[:, 2] / 0.236, (p[:, 0] - 0.023) / 0.219) / (2 * np.pi) * n - 0.5) % n
    c0 = np.floor(c).astype(int) % n
    t = (c - np.floor(c))[:, None]
    r = np.interp(p[:, 1] + 0.010, d["y"], range(len(d["y"])))
    r0 = np.minimum(r.astype(int), len(table) - 2)
    k = (r - r0)[:, None]
    at = lambda row: table[row, c0] * (1 - t) + table[row, (c0 + 1) % n] * t
    w = at(r0) * (1 - k) + at(r0 + 1) * k
    # The socket has a hold on every point: it names the cloth (viewTraits: hangingSkirt 'loose').
    k = d["bones"].index("backpackSocket")
    w[:, k] += 1
    w = np.where(w < np.sort(w, axis=1)[:, -4:-3], 0, w)
    w[:, k] = np.maximum(w[:, k] - 1, 0.012)
    w /= w.sum(1, keepdims=True)
    hold = KNEE * step(0.05, 0.13, p[:, 0]) * step(0.70, 0.56, p[:, 1]) * step(0.015, 0.060, np.abs(p[:, 2])) * (1 - 0.65 * step(0.46, 0.36, p[:, 1]))
    w *= 1 - hold[:, None]
    for side in "RL":
        w[:, d["bones"].index("leg" + side)] += hold * (p[:, 2] * (1 if side == "R" else -1) > 0)
    return [[(name, round(float(x), 4)) for name, x in zip(d["bones"], row) if x > 1e-3] for row in w]


def skirt(g, base=body.skirt):
    """The waistband reaches well up under the shirt, or a gap opens between the two when she lies folded."""
    global KNEE
    # The far tiers have hardly a thigh above the knee: there the cloth stays lower.
    KNEE = (0.40, 0.25, 0.0)[g.lod]
    first = len(g.v)
    base(g)
    for i in range(first, len(g.v)):
        if g.part[i] == "skirt" and g.v[i][1] > 0.69:
            g.v[i][1] = 0.770
            g.w[i] = skirt_weights([g.v[i]])[0]
        if g.lod == 0 and g.v[i][1] < 0.316:
            # A worn hem, no saw teeth.
            turn = np.arctan2(g.v[i][2], g.v[i][0] - 0.024)
            g.v[i][1] = 0.306 + 0.004 * np.sin(turn * 5) + 0.003 * np.sin(turn * 13 + 1)


def legs(g, base=body.legs):
    """Slimmer thighs stay under the skirt, most of all far off, where it has two rows."""
    first = len(g.v)
    base(g)
    for i in range(first, len(g.v)):
        if g.lod == 2 and g.v[i][1] > 0.40:
            axis = np.array([0.010, g.v[i][1], 0.100 * np.sign(g.v[i][2])])
            g.v[i] = (axis + (np.array(g.v[i]) - axis) * 0.55).tolist()
        if g.lod == 0 and g.part[i] == "leg" and 0.40 < g.v[i][1] < 0.56:
            axis = np.array([0.020, g.v[i][1], 0.100 * np.sign(g.v[i][2])])
            g.v[i] = (axis + (np.array(g.v[i]) - axis) * 0.88).tolist()




def flesh(p, warm=0.0, base=paint.flesh):
    """Her throat takes the shade under the jaw it runs into."""
    c = base(p, warm)
    mix(c, [0.70, 0.43, 0.29], 0.40 * step(1.090, 1.125, p[:, 1]) * step(1.170, 1.160, p[:, 1]) * (np.hypot(p[:, 0] - 0.015, p[:, 2]) < 0.062))
    return c


paint.flesh = flesh
body.head, body.hair, body.skirt_weights, body.sleeve, body.skirt, body.legs = head, hair, skirt_weights, sleeve, skirt, legs


# ---------------------------------------------------------------- paint
def hair_paint(target, h, local, kind, normal):
    """Honey locks: fine hairs run down each one and part it softly; light lies across its back and on its tip."""
    c = np.zeros((len(h), 3))
    deep, base, warm, shine = np.array([[0.370, 0.190, 0.085], [0.640, 0.405, 0.195], [0.800, 0.545, 0.285], [0.960, 0.740, 0.430]])

    def lay(rows, lane, light, dark):
        fine = 0.9 * noise(lane * [26, 0.9, 1], 1, 181) + 1.0 * noise(lane * [58, 1.3, 1], 1, 182) + 0.7 * noise(lane * [120, 1.8, 1], 1, 183)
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
    for k in range(5):
        way = 0.14 + 0.18 * k + 0.040 * np.sin(t * 5 + seed * 1.7 + 2.1 * k)
        part = np.maximum(part, np.exp(-(((u - way) / 0.026) ** 2)) * step(0.04, 0.2, t) * (0.55 + 0.45 * np.sin(t * 7 + seed + 1.3 * k)))
    glow = 0.62 * np.exp(-(((t - 0.36) / 0.17) ** 2)) + 0.42 * step(0.66, 0.92, t) + 0.30 * np.exp(-((rim / 0.55) ** 2)) - 0.13
    lay(rows, np.column_stack([u * 0.42 + 0.02 * np.sin(t * 6 + seed) + seed * 0.37, t * 3.0, seed]), glow + 0.12 * behind, 0.62 * part + 0.50 * step(0.74, 1.0, rim) * ~behind + 0.55 * step(0.16, 0.0, t))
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
    # Loose ends: thin, uneven, most of them short.
    ends = np.random.default_rng(8).random((256, 3))
    n = (turn / (2 * np.pi) % 1) * 256
    i, f = np.floor(n).astype(int) % 256, n % 1
    long = 0.0025 + 0.0085 * ends[i, 0] ** 3
    mix(c, [0.70, 0.60, 0.46], step(long, long * 0.7, hem) * step(0.34, 0.20, np.abs(f - 0.3 - 0.4 * ends[i, 1])) * 0.85)
    mix(c, [0.12, 0.10, 0.09], step(0.0035, 0.0010, hem) * 0.5)
    out[rows] = c
    rows = np.flatnonzero(kind == "shirt")
    p, c = where[rows], out[rows]
    turn = np.arctan2(p[:, 2], p[:, 0] - 0.02)
    y = p[:, 1] - body.droop(turn) * step(0.80, 0.69, p[:, 1])
    e = 0.004
    # Lit from above: a fold is bright on its back and dark below it.
    tilt = (creases(turn, y - e) - creases(turn, y + e)) / (2 * e)
    side = (creases(turn - e / 0.2, y) - creases(turn + e / 0.2, y)) / (2 * e)
    c *= np.clip(1 + 0.34 * np.tanh(1.2 * tilt) + 0.20 * np.tanh(1.2 * side), 0.55, 1.35)[:, None]
    for i, (q, u, v) in enumerate(((c, turn * 0.20, p[:, 1]), (out[kind == "sleeve"], local[kind == "sleeve", 0] * 0.55, local[kind == "sleeve", 1] * 0.26))):
        q *= (1 + 0.07 * np.sin(u * 2 * np.pi / 0.0085) * np.sin(v * 2 * np.pi / 0.0085 + np.pi * np.floor(u / 0.0085)))[:, None]
        if i:
            out[kind == "sleeve"] = q
    out[rows] = c
    return out


paint.dress_paint = dress_paint


def owner_of(row, part):
    """All cloth of the skirt is named by the joint it hangs on, so it stays whole when a leg goes."""
    return "backpackSocket" if part in ("skirt", "lining") else twin.owner_of(row, part)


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
        owner = [body.NAMES.index(owner_of(row, part)) for row, part in zip(b.w, b.part)]
        np.savez(paint.CACHE / f"civilian-woman-a.lod{lod}.npz", owner=owner, v=b.v, f=b.f, uv=(uv * [0.5, -1] + [0, 1]).reshape(-1, 2), w=np.array(flat), role=b.role, n=b.n)
        print("  ", f"{used.mean():.2f} of the map used", [path.with_suffix(s).stat().st_size // 1024 for s in (".webp", ".mid.webp", ".low.webp")], "KB")


if __name__ == "__main__":
    main()
