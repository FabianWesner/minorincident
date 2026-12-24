"""Mia, on the body of the Grove women: only what differs from them is modelled and painted here.

    sh tools/blender/figures/reuse/stage.sh mia.aftermath civilian-woman-a

Face topology, neck, arms, hands, legs, trainers and the skirt's weights are the functions of civilian-woman-a with the repairs
civilian-adult-f made to them. New are the auburn updo, the look of the face, the print dress, the cropped cardigan, socks and
the belt bag. All of it is drawn on the donor's joints; `refit` moves the finished body onto Mia's rig, the same one 1.5 % larger.
"""

import json
from pathlib import Path
import sys

import numpy as np
from scipy.interpolate import CubicSpline

ROOT = Path(__file__).resolve().parents[2]
sys.path[:0] = [str(ROOT / "assets/skin.civilian-adult-f")]
import figure as twin  # noqa: E402

paint, body = twin.paint, twin.body
from sculpt import HAIR_U, HAIR_V, J, between, curve, from_head, on_hair, rigid, shell_at, side_of, spow, step, to_head, tube, unit  # noqa: E402

noise, mix, line, stroke, stitches = paint.noise, paint.mix, paint.line, paint.stroke, paint.stitches
NAME = "mia.aftermath"
# The donor holds one hand up at rest; Mia's arms hang alike.
J["handL"] = J["handR"] * [1, 1, -1]
body.ARMS[-1] = (J["foreArmL"], J["handL"], body.ARMS[1][2] * [1, 1, -1], body.ARMS[1][3] * [1, 1, -1], body.ARMS[1][4])

# ---------------------------------------------------------------- face
body.FACE = [
    # height, half width, front, back: round cheeks set low over a small chin
    (0.001, 0.040, 0.112, -0.050), (0.007, 0.063, 0.138, -0.080), (0.017, 0.089, 0.158, -0.100), (0.035, 0.115, 0.173, -0.110), (0.061, 0.132, 0.182, -0.120),
    (0.092, 0.135, 0.184, -0.130), (0.127, 0.131, 0.181, -0.135), (0.167, 0.126, 0.176, -0.135), (0.207, 0.119, 0.167, -0.130), (0.257, 0.105, 0.150, -0.115),
]


# The lid the game draws is this wide: an eye any wider keeps a pale rim when it closes.
body.EYE_W, body.EYE_RW = 0.0530, 0.0292


def smile(w):
    """A closed smile, pulled up at her right corner."""
    q = np.asarray(w) / body.MOUTH_W
    return body.MOUTH_V - 0.006 + 0.0095 * q**2 + 0.0028 * q


def face_at(turn, v, base=body.face_at):
    """A short round nose in place of the donor's pointed one."""
    p = base(turn, v)
    a = np.abs(p[..., 2])
    ahead = step(0.0, 0.45, np.cos(turn))
    p[..., 0] += ahead * (0.005 * np.exp(-((a / 0.017) ** 4) - ((v - 0.092) / 0.0125) ** 4) - 0.0125 * np.exp(-((a / 0.0095) ** 2) - ((v - 0.091) / 0.0105) ** 2))
    return p


def head(g, base=body.head):
    """The neck runs out into the shoulders inside the collar, and its foot stays there when she bows."""
    first = len(g.v)
    plain = body.tube
    if g.lod == 0:
        body.tube = lambda *a, **k: plain([(-0.008, 0.994, 0, 0.092, 0.084), (0.000, 1.056, 0, 0.061, 0.056), (0.009, 1.083, 0, 0.0475, 0.0470), (0.016, 1.135, 0, 0.0475, 0.0475)], 10)
    try:
        base(g)
    finally:
        body.tube = plain
    for i in range(first, len(g.v)):
        if g.part[i] == "neck":
            g.w[i] = between("torso", "head", 0.01 + 0.99 * step(1.062, 1.118, g.v[i][1]))


body.head = head

# ---------------------------------------------------------------- hair
BUN, BUN_R = np.array([-0.036, 0.386, 0.010]), np.array([0.128, 0.122, 0.138])
MASS = np.array([HAIR_U, HAIR_V, 0.0])


def rim_v(turn):
    """The lower edge: her brow stays free, long to the jaw at the sides and the nape."""
    a = np.degrees(np.abs((turn + np.pi) % (2 * np.pi) - np.pi))
    return np.interp(a, [0, 25, 42, 60, 78, 95, 140, 180], [0.226, 0.224, 0.214, 0.182, 0.060, 0.010, 0.018, 0.022])


def bun_at(turn, a, k=1.0):
    turn, a = np.broadcast_arrays(np.asarray(turn, float), a)
    r = np.cos(a)
    return BUN + np.stack([np.cos(turn) * r, np.sin(a) + 0 * turn, np.sin(turn) * r], -1) * BUN_R * np.asarray(k)[..., None]


def smooth(points, steps):
    p = np.asarray(points, float)
    t = np.r_[0, np.cumsum(np.linalg.norm(np.diff(p, axis=0), axis=1) ** 0.5)]
    return CubicSpline(t, p)(np.linspace(0, t[-1], steps))


def lock(g, p, width, out=None, high=0.72, core=MASS, ends=(0.35, 0.10), closed=False, tint=0, belly=(0.22, 0.62)):
    """A round-backed lock of four columns that runs out into a point, lit as one soft roll on the mass below it.
    `closed` gives it an inside, for curls that show it. Locks of one build and tint share their paint."""
    m = len(p)
    t = np.linspace(0, 1, m)
    away = unit(p - core) if out is None else out
    way = unit(np.gradient(p, axis=0))
    side = unit(np.cross(way, away))
    up = np.cross(side, way)
    w = width * np.interp(t, [0, *belly, 0.86, 1], [ends[0], 1, 1, 0.48 + 0.45 * ends[1], ends[1]])
    s = np.array([-1, -0.46, 0.46, 1, 1, -1] if closed else [-1, -0.46, 0.46, 1])
    rise = np.array([0, 0.86, 0.86, 0, 0, 0][: len(s)]) * high - 0.12
    rings = p[:, None] + (side[:, None] * s[:, None] + up[:, None] * rise[:, None]) * w[:, None, None]
    normal = unit(up[:, None] + side[:, None] * s[:, None] * 0.95 + away[:, None] * 0.55)
    normal[:, 4:] = unit(side[:, None] * s[4:, None] * 0.5 - up[:, None] + 1.1 * away[:, None])
    turn = lambda q: from_head(q) - from_head(np.zeros(3))
    u, v = np.meshgrid([0, 0.28, 0.72, 1, 1, 1.4][: len(s)], t)
    build = f"{m} {closed} {tint}"
    row = [*g.first].index(build) if build in g.first else len(g.first)
    n = len(s)
    faces = [f for j in range(m - 1) for i in range(n - 1) if i != 3 for a in (j * n + i,) for f in ((a, a + 1, a + 1 + n), (a, a + 1 + n, a + n))]
    inner = np.repeat(rings[:, :4].mean(1, keepdims=True), n, 1) if closed else rings - up[:, None] * 0.05
    g.add("lock", from_head(rings).reshape(-1, 3), faces, rigid("head"), np.column_stack([u.ravel() + row * 10, v.ravel()]), from_head(inner).reshape(-1, 3), normal=turn(normal).reshape(-1, 3), like=build)


def coil(g, p, width, out=None, core=MASS, ends=(0.6, 0.22), high=1.0, tint=0, belly=(0.20, 0.74), open_=False):
    """A round strand of three sides, closed all round and lit as a soft roll: ringlets, and locks whose ends curl free of the hair."""
    m = len(p)
    t = np.linspace(0, 1, m)
    away = unit(p - core) if out is None else out
    way = unit(np.gradient(p, axis=0))
    side = unit(np.cross(way, away))
    up = np.cross(side, way)
    w = width * np.interp(t, [0, *belly, 0.92, 1], [ends[0], 1, 1, 0.45 + 0.55 * ends[1], ends[1]])
    # Left, ridge, right, and the two of the inner face again for its own paint and light.
    s, h = np.array([-1, 0, 1, 1, -1.0]), np.array([-0.45, 0.85, -0.45, -0.45, -0.45]) * high
    rings = p[:, None] + (side[:, None] * s[:, None] + up[:, None] * h[:, None]) * w[:, None, None]
    normal = unit(up[:, None] * np.array([0.15, 1, 0.15, -0.55, -0.55])[:, None] + side[:, None] * s[:, None] * np.array([1, 0, 1, 0.8, 0.8])[:, None] + away[:, None] * 0.25)
    turn = lambda q: from_head(q) - from_head(np.zeros(3))
    u, v = np.meshgrid([0, 0.5, 1, 1, 1.4], t)
    build = f"coil {m} {tint} {open_}"
    row = [*g.first].index(build) if build in g.first else len(g.first)
    faces = [f for j in range(m - 1) for i in ((0, 1) if open_ else (0, 1, 3)) for a in (j * 5 + i,) for f in ((a, a + 1, a + 6), (a, a + 6, a + 5))]
    g.add("lock", from_head(rings).reshape(-1, 3), faces, rigid("head"), np.column_stack([u.ravel() + row * 10, v.ravel()]), from_head(np.repeat(rings[:, :3].mean(1, keepdims=True), 5, 1)).reshape(-1, 3), normal=turn(normal).reshape(-1, 3), like=build)


def laid(rows):
    """Bearing (0 ahead, positive to her right), height, distance from the mass."""
    r = np.array(rows, float)
    return on_hair(r[:, 0], r[:, 1], r[:, 2])[0]


# Swept from a parting over her left brow in loose waves, each rolling up into a ringlet at another height beside the face.
# Path (bearing, height, distance), half width, tint, radius of the ring
ROLLS = [
    ([(-6, 0.338, 0.006), (13, 0.318, 0.030), (31, 0.286, 0.040), (48, 0.252, 0.038), (62, 0.226, 0.042)], 0.037, 0, 0.034),
    ([(-14, 0.306, 0.018), (12, 0.284, 0.030), (32, 0.246, 0.032), (50, 0.210, 0.030), (66, 0.180, 0.036)], 0.034, 1, 0.032),
    ([(-20, 0.274, 0.006), (6, 0.258, 0.018), (28, 0.230, 0.022), (48, 0.208, 0.020), (64, 0.180, 0.022), (77, 0.148, 0.028)], 0.029, 2, 0.026),
    ([(-24, 0.330, 0.006), (-42, 0.326, 0.032), (-58, 0.296, 0.042), (-68, 0.254, 0.038), (-74, 0.210, 0.038), (-81, 0.180, 0.044)], 0.037, 1, 0.033),
]
FRINGE = [
    ([(-24, 0.262, -0.004), (-6, 0.246, 0.014), (10, 0.226, 0.018), (22, 0.212, 0.022), (32, 0.212, 0.036)], 0.017, 6, 2),
    ([(-16, 0.300, 0.004), (-37, 0.284, 0.022), (-52, 0.246, 0.026), (-62, 0.204, 0.026), (-69, 0.156, 0.026), (-76, 0.110, 0.030), (-84, 0.096, 0.048)], 0.033, 9, 0),
    # beside the cheeks
    ([(62, 0.196, -0.016), (68, 0.148, -0.010), (71, 0.100, -0.004), (77, 0.056, 0.010), (74, 0.032, 0.012), (81, 0.020, 0.024), (89, 0.036, 0.036)], 0.023, 10, 3),
    ([(-61, 0.200, -0.016), (-66, 0.152, -0.010), (-69, 0.102, -0.004), (-75, 0.056, 0.010), (-72, 0.032, 0.012), (-79, 0.020, 0.024), (-87, 0.038, 0.036)], 0.023, 10, 3),
]
# Where the locks of the front leave the foot of the bun.
CROWN = np.array([0.030, 0.345, 0.0])
# Waves combed up from the temples and the nape into the bun: bearing at the foot and the top, bow.
UPDO = [(70, 102, 9), (-90, -118, -12)]
# Ringlets: bearing, top, foot, half width, distance at top and foot, radius of the ring, way it rolls, share that stands off, bow
# The lowest hang no further than this: on all fours they would come out of her sleeves.
RINGLETS = [
    (97, 0.166, 0.094, 0.020, (0.006, 0.030), 0.032, 1, 0.55, 0.012),
    (117, 0.156, 0.092, 0.022, (0.010, 0.040), 0.036, -1, 0.75, 0.014),
    (139, 0.142, 0.082, 0.024, (0.012, 0.034), 0.038, 1, 0.12, 0.016),
    (162, 0.128, 0.074, 0.023, (0.012, 0.034), 0.036, -1, 0.20, 0.014),
    (103, 0.232, 0.164, 0.021, (0.008, 0.046), 0.037, -1, 0.80, 0.014),
    (121, 0.206, 0.134, 0.024, (0.014, 0.046), 0.041, 1, 0.45, 0.016),
    (148, 0.218, 0.146, 0.026, (0.016, 0.044), 0.043, -1, 0.14, 0.018),
    (112, 0.290, 0.226, 0.022, (0.010, 0.046), 0.037, 1, 0.75, 0.012),
    (137, 0.300, 0.228, 0.025, (0.014, 0.044), 0.041, -1, 0.18, 0.016),
]
# Down the middle of the back, none rolled up below the hairline: a ring there comes out of the cardigan when she looks up on all fours.
MIDDLE = [(182, 0.224, 0.156, 0.027, (0.016, 0.044), 0.044, 1, 0.12, 0.018), (176, 0.308, 0.236, 0.026, (0.014, 0.044), 0.042, -1, 0.16, 0.016)]
# Curls that spring from the bun: bearing, height on it, radius.
BUN_CURLS = [(70, 0.30, 0.036), (150, 0.62, 0.034), (222, 0.25, 0.038)]


def rolled(p, out, across, hook, flick, arc=7):
    """The path and its outward side, run on into a ring: along the hair towards `across`, or by `flick` away from the head."""
    d = unit(p[-1] - p[-2])
    lean = across * (1 - flick) + out[-1] * flick
    r = unit(lean - d * (d @ lean))
    q = np.radians(np.linspace(0, 318, arc + 1))[1:, None]
    size = hook * np.linspace(1, 0.66, arc)[:, None]
    aside = np.cross(r, d)
    aside = aside if aside @ out[-1] > 0 else -aside
    ring = p[-1] + r * hook - r * np.cos(q) * size + d * np.sin(q) * size + aside * 0.0035 * q
    # Its ridge faces out of the ring where the ring stands off, and off the head where it lies.
    return np.vstack([p, ring]), np.vstack([out, unit((d * np.sin(q) - r * np.cos(q)) * flick + out[-1] * (1.05 - flick))])


def ringlet(g, side, i, turn, v0, v1, width, off, hook, way, flick, bow):
    """A strand that falls in a soft bow and rolls up into a round ring at its end."""
    dice = np.random.default_rng(40 * i + (side > 0))
    # The two sides do not mirror each other.
    turn, v1, hook = turn + dice.uniform(-6, 6), v1 + dice.uniform(-0.012, 0.012), hook * dice.uniform(0.88, 1.12)
    t = np.linspace(0, 1, 3)
    a = np.full(3, turn * side)
    p, out = on_hair(a, v0 + (v1 - v0) * t, off[0] + (off[1] - off[0]) * step(0, 0.9, t) - 0.018 * (1 - step(0, 0.35, t)))
    across = np.array([-np.sin(np.radians(a[0])), 0, np.cos(np.radians(a[0]))]) * way * side
    p = p - across * (bow * np.sin(np.pi * t))[:, None]
    p, out = rolled(p, out, across, hook, flick, 8)
    coil(g, p, width, out, tint=i % 3, open_=flick < 0.3)


def hair(g):
    if g.lod:
        far_hair(g)
        return
    n = 12
    t = np.arange(n) * 2 * np.pi / n
    ks = (0, 0.24, 0.54, 0.82)
    behind = step(0.35, -0.5, np.cos(t))
    rows = [shell_at(t, np.zeros(n), -0.040) + [0, 0.012, 0]] + [shell_at(t, np.full(n, k), (0.008 + 0.018 * behind) * (k > 0)) for k in ks]
    g.grid("hair", from_head(rows), rigid("head"), caps=(False, True), out=from_head(MASS), local=np.column_stack([np.tile(t, len(rows)), np.repeat([-0.1, *ks], n)]))
    behind = t[np.cos(t) < 0.25]
    g.grid("under", from_head([shell_at(behind, np.zeros(len(behind)), -0.012)]), rigid("head"), caps=(True, False), out=from_head([0.0, 0.40, 0]))
    a = np.arange(6) * np.pi / 3
    g.grid("bun", from_head([bun_at(a, e, 1.04) for e in (-0.8, 0.1, 0.9)]), rigid("head"), caps=(False, True), out=from_head(BUN))
    for a0, a1, bow in UPDO:
        k = np.linspace(0, 1, 5)
        p, out = on_hair(a0 + (a1 - a0) * k + bow * np.sin(k * 2 * np.pi), 0.130 + 0.200 * np.sin(k * np.pi / 2), 0.006 + 0.018 * np.sin(np.pi * k))
        lock(g, p, 0.043, out, 0.55, ends=(0.6, 0.6), tint=0 if bow > 0 else 1)
    # Thick strands wound up round the bun, their tips tucked in or springing loose.
    for i, (a0, long, w, loose) in enumerate(((-20, 190, 0.045, 0), (45, 150, 0.042, 0.10), (110, 185, 0.045, 0), (170, 150, 0.042, 0.14), (230, 175, 0.045, 0), (290, 150, 0.042, 0.10))):
        k = np.linspace(0, 1, 8 if loose else 7)
        lift = 1.02 + 0.07 * np.sin(np.pi * k) * (i % 2) - (0.10 if not loose else -loose) * step(0.70, 1.0, k)
        lock(g, bun_at(np.radians(a0 + long * k), -0.85 + (2.10 if not loose else 1.45) * k ** 0.85, lift), w, core=BUN - [0, 0.06, 0], high=0.72, ends=(0.6, 0.35 if not loose else 0.08), tint=i % 3)
    # The scroll on top of it, as the hair is twisted in.
    k = np.linspace(0, 1, 9)
    r = 0.076 * (1 - 0.74 * k)
    scroll = BUN + np.column_stack([np.cos(k * 7.5 + 0.6) * r + 0.012, 0.070 + 0.034 * step(0.0, 0.30, k) + 0.016 * k, np.sin(k * 7.5 + 0.6) * r])
    lock(g, scroll, 0.036, core=BUN - [0, 0.10, 0], high=0.70, ends=(0.15, 0.3), tint=2)
    # Curls that spring from it.
    for i, (turn, e, size) in enumerate(BUN_CURLS):
        foot = bun_at(np.radians([turn]), e, 0.94)[0]
        away = unit(foot - BUN + [0, 0.03, 0])
        rise = unit(np.array([0, 1.0, 0]) - away * away[1])
        q = np.linspace(-0.5, 5.0, 9)[:, None]
        k = size * np.linspace(1.05, 0.66, 9)[:, None]
        coil(g, foot + away * size - away * np.cos(q) * k + rise * np.sin(q) * k, 0.018, rise * np.sin(q) - away * np.cos(q), tint=i % 3)
    for path, w, tint, hook in ROLLS:
        p = smooth(np.vstack([CROWN + [0, 0, 0.0012 * path[0][0]], laid(path)]), 9)
        out = unit(p - MASS)
        p, out = rolled(p, out, np.array([0, 1.0, 0]), hook, 0.22)
        coil(g, p, w, out, high=0.80, ends=(0.70, 0.16), tint=tint, belly=(0.20, 0.40))
    for path, w, steps, tint in FRINGE:
        if w > 0.030:
            lock(g, smooth(laid(path), steps), w, tint=tint, high=0.62, ends=(0.55, 0.10), closed=True, belly=(0.20, 0.46))
        else:
            coil(g, smooth(laid(path), steps), w, tint=tint, ends=(0.8, 0.14), belly=(0.10, 0.45))
    g.both(lambda side: ear(g, side))
    g.both(lambda side: [ringlet(g, side, i, *row) for i, row in enumerate(RINGLETS)])
    for i, row in enumerate(MIDDLE):
        ringlet(g, 1, 20 + i, *row)


def ear(g, side):
    """Between the lock at her temple and the curls behind."""
    a = np.arange(10) * np.pi / 5
    rim = on_hair((86 - 7.0 * np.cos(a) * (1 + 0.25 * np.sin(a))) * side, 0.100 + 0.034 * np.sin(a), 0.014 + 0.006 * np.cos(a))[0]
    g.grid("neck", from_head([rim]), rigid("head"), caps=(False, True), out=from_head(MASS))


def far_hair(g):
    """One mass with a scalloped outline, as the curls draw it from afar, and the bun."""
    n = 10 if g.lod == 1 else 9
    t = (np.arange(n) + 0.5) * 2 * np.pi / n
    back = step(0.65, 0.25, np.cos(t))
    odd = np.arange(n) % 2
    rows = []
    for i, (k, off) in enumerate(((0, 0.008), (0.30, 0.036), (0.72, 0.018))):
        rows.append(shell_at(t, np.full(n, k), off + 0.024 * ((odd + i) % 2) * (0.35 + 0.65 * back)))
    rows[0][:, 1] += -back * (0.010 + 0.026 * odd)
    g.grid("hair", from_head(rows), rigid("head"), caps=(False, True), out=from_head(MASS))
    m = 5
    a = np.arange(m) * 2 * np.pi / m
    g.grid("bun", from_head([bun_at(a + 0.5 * i, e, 1.12) for i, e in enumerate((-0.6, 0.15, 0.85))]), rigid("head"), caps=(False, True), out=from_head(BUN))
    if g.lod == 1:
        for side in (-1, 1):
            for i, (turn, v0, v1) in enumerate(((68, 0.17, 0.020), (100, 0.25, 0.10), (130, 0.13, -0.020))):
                body.curl(g, turn, v0, v1, 0.034, side, sway=0.026, waves=0.7, phase=i * 2.0, off=(0.020, 0.048), steps=4, arc=0)


# ---------------------------------------------------------------- dress and cardigan
TRUNK = [
    # y, half width, front, back
    (0.715, 0.122, 0.110, -0.092), (0.760, 0.124, 0.113, -0.096), (0.820, 0.128, 0.121, -0.102), (0.880, 0.135, 0.127, -0.108), (0.940, 0.142, 0.125, -0.113),
    (0.990, 0.140, 0.113, -0.110), (1.030, 0.116, 0.094, -0.099), (1.054, 0.080, 0.072, -0.078), (1.074, 0.047, 0.047, -0.049),
]
HEM = 0.770


def trunk_at(turn, y, off=0.0, power=0.90):
    w, f, b = curve(TRUNK, y)
    s, c = np.sin(turn), np.cos(turn)
    mid, half = (f + b) / 2, (f - b) / 2
    y = np.asarray(y, float) - 0.020 * step(1.0, 1.07, y) * (0.5 + 0.5 * c)
    return np.stack([mid + spow(c, power) * (half + off), y * np.ones_like(turn), spow(s, power) * (w + off)], -1)


def trunk_weights(points):
    return [between("hip", "torso", step(0.72, 0.90, p[1])) for p in points]


def opening(y):
    """Half angle of the cardigan's open front."""
    return np.interp(y, [HEM, 0.90, 0.98, 1.03, 1.06], [0.36, 0.41, 0.50, 0.66, 0.86])


def neckline(z):
    """The scooped edge of the dress: skin shows above it."""
    return 0.978 + 5.0 * np.asarray(z) ** 2


def shirt(g):
    """The cardigan, sheet "shirt" to the donor's functions, over the bodice of the dress."""
    if g.lod:
        n = 7
        t = np.arange(n) * 2 * np.pi / n
        ys, off = ([0.738, 0.80, 0.93, 1.035], (0.034, 0.026, 0.016, 0.012)) if g.lod == 1 else ([0.708, 0.88, 1.03], (0.052, 0.018, 0.010))
        g.grid("shirt", [trunk_at(t, np.full(n, y), o) for y, o in zip(ys, off)], trunk_weights, caps=(False, True), out=np.array([0.01, 0.90, 0]))
        return
    n = 12
    t = np.arange(n) * 2 * np.pi / n
    ys = (0.730, 0.870, 0.975, 1.030)
    # Its last row reaches far in under the neck, which sways when she looks about: skin shows there, never the raw end.
    inside = np.column_stack([np.cos(t) * 0.030 - 0.010, 1.052 - 0.008 * np.cos(t), np.sin(t) * 0.034])
    g.grid("bodice", [*(trunk_at(t, np.full(n, y)) for y in ys), inside], trunk_weights, out=np.array([0.01, 0.90, 0]))
    ys = (HEM, HEM + 0.004, HEM + 0.040, 0.870, 0.930, 0.985, 1.025, 1.056, 1.064)
    offs = (0.006, 0.027, 0.023, 0.021, 0.018, 0.016, 0.014, 0.014, 0.007)
    share = np.array([0, 0, 0.055, *np.linspace(0.13, 0.87, 15), 0.945, 1, 1])
    rows = []
    for y, off in zip(ys, offs):
        a = opening(y)
        turn = a + share * (2 * np.pi - 2 * a)
        o = np.full(len(share), off)
        # Rolled edges down the front; between them the knit sags in soft folds.
        o[[0, -1]] = 0.008 if 0 < y - HEM < 0.27 else 0.001
        o[[2, -3]] += 0.002
        inner = slice(3, -3)
        o[inner] += 0.006 * np.sin(turn[inner] * 5 + y * 40) * step(0.98, 0.86, y) * (y > HEM + 0.01)
        rows.append(np.stack([trunk_at(np.array(q), np.array(y), k) for q, k in zip(turn, o)]))
    m = len(share)
    local = np.column_stack([np.tile(share, len(ys)), np.repeat(ys, m)])
    g.grid("shirt", rows, trunk_weights, closed=False, out=np.array([0.01, 0.90, 0]), local=local)
    # What is left when the head comes off.
    a = np.arange(8) * 2 * np.pi / 8
    g.grid("plug", [np.column_stack([np.cos(a) * d - 0.010, y - 0.008 * np.cos(a), np.sin(a) * w]) for w, d, y in ((0.035, 0.031, 1.050), (0.027, 0.024, 1.051), (0.016, 0.016, 1.058))], rigid("torso"), caps=(False, True), out=[0, 0.9, 0])
    # Coat button on her left edge.
    z, y = -0.0580, 0.915
    turn = -opening(y) - 0.10
    at, d = trunk_at(np.array(turn), np.array(y), 0.021), unit(np.array([np.cos(turn), 0.02, np.sin(turn)]))
    e1 = unit(np.cross([0, 1.0, 0], d))
    e2 = np.cross(d, e1)
    a = np.arange(6) * np.pi / 3
    disc = lambda r, h: at + np.outer(np.cos(a) * r, e1) + np.outer(np.sin(a) * r, e2) + d * h
    g.grid("button", [disc(0.0145, 0.0), disc(0.0130, 0.006)], trunk_weights, caps=(False, True), out=at - d * 0.02, local=np.vstack([np.column_stack([np.cos(a), np.sin(a)]), np.column_stack([np.cos(a), np.sin(a)]) * 0.9, [[0, 0]]]))


body.SKIRT = [
    (0.316, 0.234, 0.240, -0.194), (0.330, 0.236, 0.242, -0.196), (0.410, 0.229, 0.233, -0.191), (0.510, 0.219, 0.220, -0.183), (0.610, 0.208, 0.206, -0.173), (0.680, 0.194, 0.190, -0.161), (0.712, 0.176, 0.170, -0.146), (0.736, 0.142, 0.135, -0.114), (0.752, 0.138, 0.128, -0.110), (0.774, 0.1275, 0.1165, -0.0995),
]
GATHER = 0.735


def fold_at(turn):
    """Seven deep folds of uneven width, -1 to 1."""
    return np.sin(turn * 7 + 0.6 + 0.8 * np.sin(turn * 2 + 1.0))


def skirt_at(turn, y, off=0.0):
    w, f, b = curve(body.SKIRT, y)
    s, c = np.sin(turn), np.cos(turn)
    wave = fold_at(turn)
    fold = np.where(wave > 0, 0.038, 0.030) * wave * step(0.715, 0.42, y) + 0.0080 * np.sin(turn * 16) * step(0.50, 0.66, y) * step(0.742, 0.715, y)
    mid, half = (f + b) / 2, (f - b) / 2
    return np.stack([mid + spow(c, 0.92) * (half + off + fold), y * np.ones_like(turn) + 0.005 * step(0.4, 0.3, y) * np.sin(turn * 5), spow(s, 0.92) * (w + off + fold)], -1)


def first_weights(points):
    """Where drape.py starts from: the donor's cloth, sinking from the lap on down."""
    rows = []
    for row, p in zip(body.thigh_weights(points, 1.0, 0.185), points):
        front = float(step(-0.03, 0.13, p[0]))
        hang = 0.30 * float(step(0.46, 0.31, p[1])) * (1 - front)
        lap = 0.47 * front * float(step(0.640, 0.38, p[1])) * (1 - 0.50 * float(step(0.02, 0.13, abs(p[2]))))
        # The hem falls over her knees.
        lap += 0.24 * front * float(step(0.44, 0.32, p[1]))
        rows.append([(n, round(w * (1 - lap), 4)) for name, k in row for n, w in (((name, k),) if name == "hip" else ((name, k * (1 - hang)), ("shin" + name[-1], k * hang))) if w > 1e-3] + ([("backpackSocket", round(lap, 4))] if lap > 1e-3 else []))
    return rows


DRAPE = ROOT / f"assets/skin.{NAME}/drape.json"


def skirt_weights(points):
    """The mix of joints drape.py solved, by bearing and height; a point takes four."""
    if not DRAPE.exists():
        return first_weights(points)
    d = json.loads(DRAPE.read_text())
    table, n = np.array(d["w"]), d["n"]
    p = np.asarray(points, float)
    turn = np.arctan2(p[:, 2] / 0.236, (p[:, 0] - 0.023) / 0.219)
    c = (turn / (2 * np.pi) * n - 0.5) % n
    c0 = np.floor(c).astype(int) % n
    t = (c - np.floor(c))[:, None]
    r = np.interp(p[:, 1], d["y"], range(len(d["y"])))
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
    return [[(name, round(float(x), 4)) for name, x in zip(d["bones"], row) if x > 1e-3] for row in w]


body.skirt_weights = skirt_weights


def skirt(g):
    n = [32, 9, 8][g.lod]
    t = (np.arange(n) + 0.5) * 2 * np.pi / n
    ys = [[0.316, 0.415, 0.515, 0.615, 0.704, 0.735, 0.774], [0.316, 0.60, 0.750], [0.316, 0.72]][g.lod]
    rows = [skirt_at(t, np.full(n, y)) for y in ys]
    g.grid("skirt", rows, body.skirt_weights, out=np.array([0.02, 0.5, 0]))
    m = [16, 5, 4][g.lod]
    t = t[:: n // m][:m]
    inner = [rows[0][:: n // m][:m], *(skirt_at(t, np.full(m, y), off) for y, off in (((0.45, -0.016), (0.60, -0.032)) if g.lod == 0 else ((0.52, -0.016),))), np.tile([0.02, 0.665, 0], (m, 1))]
    normal = unit(np.array([0.02, 0.45, 0]) - np.concatenate(inner))
    g.grid("lining", inner, body.skirt_weights, out=np.concatenate(inner) + np.concatenate(inner) * [1, 0, 1] + [0, 0.02, 0], normal=normal)


# Wide knitted sleeves gathered into a turned-up cuff over the elbow.
twin.SLEEVE[:] = [(-0.004, 1.000, 0.062, 0.036, 0.060), (-0.004, 0.984, 0.108, 0.048, 0.076), (0.002, 0.960, 0.154, 0.058, 0.088), (0.008, 0.922, 0.200, 0.076, 0.098), (0.014, 0.878, 0.232, 0.079, 0.092), (0.018, 0.850, 0.250, 0.055, 0.061), (0.019, 0.838, 0.2545, 0.069, 0.075), (0.021, 0.798, 0.2675, 0.065, 0.071)]

BAG_AT, BAG_OUT = np.array([0.076, 0.728, -0.170]), unit(np.array([0.40, 0.05, -0.92]))
STRAP = [(-66, 0.760, 0.034), (-48, 0.830, 0.031), (-38, 0.930, 0.022), (-46, 1.000, 0.018), (-70, 1.036, 0.022), (-104, 1.042, 0.024), (-138, 0.985, 0.025), (-122, 0.870, 0.030), (-92, 0.762, 0.036)]


def bag(g):
    """A small half-moon bag at her left hip and the webbing it hangs from."""
    if g.lod == 2:
        return
    e1 = unit(np.cross([0, 1.0, 0], BAG_OUT))
    e2 = np.cross(BAG_OUT, e1)
    n = 10 if g.lod == 0 else 4
    a = np.arange(n) * 2 * np.pi / n + (0 if g.lod == 0 else 0.3)
    x, y = spow(np.cos(a), 0.80) * 0.082, spow(np.sin(a), 0.80)
    y = np.where(y > 0, y * 0.056, y * 0.094)
    ring = lambda k, h, up=0.0: BAG_AT + np.outer(x * k, e1) + np.outer(y * k + up, e2) + BAG_OUT * h
    rows = [ring(0.86, 0.0), ring(1.0, 0.016), ring(0.99, 0.042), ring(0.78, 0.066, -0.003)] if g.lod == 0 else [ring(1.0, 0.0), ring(0.92, 0.050)]
    flat = np.vstack([np.column_stack([x, y]) * k for k in ((0.86, 1.0, 1.0, 0.76) if g.lod == 0 else (1, 0.92))] + [[[0, -0.003]]])
    # It rides on the hip and gives way a little to the lifted thigh, all of it alike.
    ride = [("hip", 0.75), ("legL", 0.25)]
    hold = lambda points: [ride for _ in points]
    g.grid("bag", rows, hold, caps=(False, True), out=BAG_AT - BAG_OUT * 0.03, local=flat)
    if g.lod:
        return
    # The black pull of its zip reaches over the waistband.
    p = [BAG_AT + BAG_OUT * o + e1 * x + np.array([0, h, 0]) for x, h, o in ((-0.030, 0.026, 0.050), (-0.062, 0.030, 0.034), (-0.108, 0.030, 0.020))]
    s = 1 if (p[-1] - BAG_AT)[0] > 0 else -1
    if s < 0:
        p = [BAG_AT + BAG_OUT * o - e1 * x + np.array([0, h, 0]) for x, h, o in ((-0.030, 0.026, 0.050), (-0.062, 0.030, 0.034), (-0.108, 0.030, 0.020))]
    g.grid("pull", tube([(*q, 0.0085, 0.0055) for q in p[::2]], 4, start=np.pi / 4, up=BAG_OUT), hold, caps=(True, True))
    r = np.array(STRAP)
    p = trunk_at(np.radians(r[:, 0]), r[:, 1], r[:, 2])
    p[[0, -1]] = BAG_AT + np.outer([1, -1], e1) * 0.050 * (1 if e1[0] > 0 else -1) + np.array([0, 0.030, 0]) + BAG_OUT * 0.020
    up = unit(np.column_stack([p[:, 0], step(0.99, 1.045, r[:, 1]) * 0.16, p[:, 2]]))
    way = unit(np.gradient(p, axis=0))
    across = unit(np.cross(way, up))
    rings = np.stack([p + across * s * 0.0155 + up * h for s, h in ((-1, -0.006), (-0.92, 0.003), (0.92, 0.003), (1, -0.006))], 1)
    n = len(rings)
    hung = lambda points: [ride if i // 4 in (0, n - 1) else row for i, row in enumerate(trunk_weights(points))]
    g.grid("strap", rings, hung, closed=False, out=np.repeat(p - up * 0.05, 4, 0), local=np.column_stack([np.tile([-1, -0.9, 0.9, 1], len(p)), np.repeat(np.linspace(0, 1, len(p)), 4)]))


def legs(g, base=body.legs):
    first = len(g.v)
    base(g)
    # Under the cloth her thighs are slimmer, so that they stay below it when she sits.
    for i in range(first, len(g.v)):
        y, side = g.v[i][1], np.sign(g.v[i][2])
        if g.part[i] == "leg" and y > 0.35:
            thin = 0.16 * float(step(0.36, 0.45, y))
            g.v[i] = g.v[i] + (np.array([0.020, y, 0.088 * side]) - g.v[i]) * thin
    if g.lod:
        return
    n = 8
    a = np.arange(n) * 2 * np.pi / n
    rows = [(0.118, -0.001, 0.1445, 0.0485, 0.0520), (0.176, -0.003, 0.1365, 0.0520, 0.0560), (0.178, -0.003, 0.1365, 0.0420, 0.0460)]

    def one(side):
        k = side_of(side)
        hold = lambda points: [between("shin" + k, "foot" + k, 0.8 * step(0.165, 0.110, p[1])) for p in points]
        rings = np.array([np.column_stack([x + np.cos(a) * d, np.full(n, y), z + np.sin(a) * w]) for y, x, z, w, d in rows])
        g.grid("sock", rings * [1, 1, side], hold, out=np.repeat([[-0.002, 0.10, 0.140 * side]], n * 3, 0), local=np.column_stack([np.tile(a, 3), np.repeat([0, 0.96, 1.0], n)]))

    g.both(one)


def normals(g, base=body.normals):
    """The donor's blend of shoulder and sleeve reaches the sleeve's hidden first ring on this slimmer trunk: only what looks the same way counts."""
    n = base(g)
    own = np.zeros_like(n)
    f = g.f[g.part[g.f[:, 0]] == "shirt"]
    face = np.cross(g.v[f[:, 1]] - g.v[f[:, 0]], g.v[f[:, 2]] - g.v[f[:, 0]])
    for k in range(3):
        np.add.at(own, f[:, k], face)
    rows = g.part == "shirt"
    own = unit(own[rows])
    share = step(0.55, 0.90, (own * n[rows]).sum(1))[:, None]
    n[rows] = unit(own * (1 - share) + n[rows] * share)
    return n


def wound(g, at, way, r, hold, tip=0.35, base=body.wound):
    """Wide raw ends that fill what the cut leaves open; the game draws each only once its limb is gone (rawEnds.ts)."""
    if hold[0][0] == "torso":
        twin.wound.__defaults__[1](g, at + way * 0.004 + np.array([-0.004, 0.002, 0]), way, 0.050, hold, 0.40)
        return
    if hold[0][0].startswith("arm"):
        # Out at the mouth of the wide cuff, or a lost forearm leaves an empty sleeve.
        twin.wound.__defaults__[1](g, at + way * 0.042, way, 0.050, hold, 0.30)
        return
    base(g, at, way, r, hold, tip)


def dressed(g):
    skirt(g)
    bag(g)


vars(body).update(smile=smile, face_at=face_at, hair=hair, rim_v=rim_v, bun_at=bun_at, shirt=shirt, skirt_at=skirt_at, skirt=dressed, legs=legs, trunk_weights=trunk_weights, normals=normals, wound=wound)
paint.smile, paint.skirt_at = smile, skirt_at

# ---------------------------------------------------------------- her own rig
OWN = json.loads((paint.CACHE / f"{NAME}.lod0.json").read_text())["bones"]
NAMES = [b["name"] for b in OWN]
K = {b["name"]: np.array(b["point"], float) for b in OWN}
SCALE = K["hip"][1] / J["hip"][1]


def refit(b):
    """The donor's body at Mia's size; the head keeps its own, so the living-face landmarks hold."""
    share = np.array([dict(row).get("head", 0.0) for row in b.w])[:, None]
    return b.v * SCALE * (1 - share) + (b.v + K["head"] - J["head"]) * share


# ---------------------------------------------------------------- paint
paint.GAIN |= {"bodice": 1.05, "shirt": 1.35, "skirt": 1.15, "sleeve": 1.85, "button": 2.0, "bag": 1.4, "pull": 0.8, "strap": 0.9, "sock": 0.8, "lock": 1.9, "hair": 1.15, "bun": 0.5, "face": 3.0, "upper": 1.5, "leg": 0.75, "finger": 1.6}
paint.FAMILY |= {"bodice": "shirt", "strap": "shirt", "button": "shirt", "sock": "leg", "pull": "none"}
paint.SHARED = (*paint.SHARED, "sock")
paint.FLESH = np.array([0.880, 0.630, 0.490])
RED, WOOL, CREAM, KHAKI = np.array([0.575, 0.162, 0.184]), np.array([0.715, 0.640, 0.545]), np.array([0.880, 0.760, 0.620]), np.array([0.690, 0.560, 0.390])

# The wrong side of the cloth is dull: as red as the outside it reads as raw flesh when she falls.
LINING = np.array([0.385, 0.225, 0.200])
# Pale cotton bloomers: dark ones look like a hole when the skirt lifts, red ones like a wound.
twin.SHORTS = np.array([0.690, 0.565, 0.480])


def daisy(x, y, wide, tall, lean=0.0):
    """Cover of the petals and of the heart of one printed flower."""
    x, y = (x + lean * y) / wide, y / tall
    r, a = np.hypot(x, y), np.arctan2(y, x) - np.pi / 2
    edge = 0.30 + 0.70 * np.abs(np.cos(2.5 * a)) ** 0.75
    return step(1.05, 0.93, r / edge), step(0.44, 0.34, r), r


# Flowers of the skirt: bearing, height, half width, half height, lean. Those of the bodice: across, height, size.
SKIRT_FLOWERS = [
    (30, 0.510, 0.027, 0.050, 0.10), (8, 0.645, 0.022, 0.036, -0.05), (-14, 0.485, 0.022, 0.044, -0.12), (-36, 0.600, 0.021, 0.034, 0.10), (4, 0.365, 0.031, 0.036, 0.0), (62, 0.400, 0.025, 0.044, -0.10), (74, 0.630, 0.022, 0.038, 0.12), (-44, 0.385, 0.025, 0.040, 0.10), (-62, 0.500, 0.024, 0.044, 0.05), (-86, 0.620, 0.022, 0.036, -0.1),
    (100, 0.490, 0.025, 0.044, 0.05), (112, 0.355, 0.026, 0.038, 0.10), (128, 0.610, 0.022, 0.038, -0.10), (148, 0.450, 0.026, 0.046, 0.08), (172, 0.570, 0.024, 0.042, 0.0), (178, 0.370, 0.027, 0.040, -0.08), (-152, 0.470, 0.026, 0.046, -0.1), (-134, 0.620, 0.022, 0.036, 0.1), (-122, 0.375, 0.026, 0.042, 0.1), (-100, 0.440, 0.024, 0.042, 0.0), (36, 0.690, 0.020, 0.026, 0.1), (-22, 0.700, 0.020, 0.024, 0.0), (90, 0.700, 0.020, 0.024, 0.0),
]
BODICE_FLOWERS = [(-0.020, 0.938, 0.024, 0.029), (0.030, 0.884, 0.025, 0.031), (-0.030, 0.846, 0.024, 0.029), (0.014, 0.802, 0.024, 0.027)]


def flowers(c, spots, p):
    for x, y, wide, tall, lean in spots:
        petal, heart, r = daisy(x, y, wide, tall, lean)
        wear = 0.90 - 0.35 * step(0.05, 0.35, noise(p, 90, 71))
        mix(c, CREAM * 1.02, petal * wear)
        c *= (1 - 0.10 * petal * step(0.55, 0.25, r))[:, None]
        mix(c, [0.830, 0.480, 0.130], heart * 0.92)


def velvet(p, turn):
    """Soft red cotton: a fine weave, faded where it rubs."""
    c = RED * (1 + 0.10 * noise(p, 9, 51) + 0.12 * noise(p, 45, 52) + 0.16 * noise(p, 150, 53))[:, None]
    return c * (1 + 0.07 * np.sin((turn * 0.2 + p[:, 1]) * 2 * np.pi / 0.0075) * np.sin((turn * 0.2 - p[:, 1]) * 2 * np.pi / 0.0075))[:, None]


def stocking(p, u, v, size=0.0120, deep=1.3):
    """Stocking stitch: columns of small V's."""
    column = (u / size) % 1
    v_ = (v - np.abs(column - 0.5) * size * 1.3) / (size * 0.62)
    shade = 0.17 * np.sin(v_ * 2 * np.pi) + 0.11 * np.cos((column - 0.5) * 2 * np.pi) - 0.05
    return WOOL * (1 + deep * shade + 0.07 * noise(p, 8, 41) + 0.10 * noise(p, 50, 42) + 0.12 * noise(p, 150, 43))[:, None]


def ribbed(p, u, size=0.0135):
    wave = np.cos(u / size * 2 * np.pi)
    return WOOL * 1.02 * (1 + 0.24 * np.clip(wave, -1, 0.35) + 0.12 * noise(p, 130, 44) + 0.06 * noise(p, 20, 45))[:, None]


def groove(c, away, half=0.0022, much=0.42):
    c *= (1 - much * np.exp(-((away / half) ** 2)) + 0.10 * np.exp(-(((away - 2.4 * half) / (1.4 * half)) ** 2)))[:, None]


def lifted(c):
    """near_tier brightens "shirt", "sleeve" and "collar" for the donor's jersey; undo that ahead of it."""
    grey = c @ paint.LUMA
    x = np.linspace(0.02, 1.0, 400)
    y = np.interp(x, [0.10, 0.26, 0.42, 0.58, 0.8], [0.17, 0.33, 0.64, 0.87, 0.98]) + (x - 0.02) * 1e-6
    return c * (np.interp(grey, y, x) / np.maximum(grey, 0.02))[:, None]


tips = {}


def nails_and_dirt(c, where, normal, kind):
    """Pale nails with a dark bed, and trainers that have walked through the dust of a street."""
    side = np.where(where[:, 2] > 0, 1, -1)
    up = np.zeros(len(where))
    for k in (-1, 1):
        d, thumb = body.ARMS[k][2], body.ARMS[k][3]
        up[side == k] = normal[side == k] @ np.cross(d, unit(thumb - d * (d @ thumb))) * k
    t = tips["along"]
    back = (kind == "finger") * step(0.20, 0.45, up)
    mix(c, paint.grade(np.array([0.520, 0.240, 0.170])), 0.75 * back * step(0.455, 0.49, t))
    mix(c, paint.grade(np.array([0.980, 0.760, 0.660])), back * step(0.51, 0.54, t))
    p = where
    shoe = np.isin(kind, ("sole", "upper", "lace", "tongue"))
    grime = step(0.02, 0.36, noise(p, 28, 241) + 0.6 * noise(p, 85, 242)) * step(0.140, 0.050, p[:, 1]) * 0.80 + 0.50 * step(0.034, 0.004, p[:, 1])
    mix(c, paint.grade(np.array([0.400, 0.305, 0.215])), shoe * np.clip(grime, 0, 0.8))


def dress_paint(target, where, normal, kind, local):
    out = np.zeros((len(where), 3))
    tips["along"] = np.where(kind == "finger", local[:, 1], 0)
    pick = lambda part: np.flatnonzero(kind == part)
    # ---- skirt
    rows = pick("skirt")
    p = where[rows]
    turn, y = np.arctan2(p[:, 2], p[:, 0] - 0.024), p[:, 1]
    c = velvet(p, turn)
    radius = np.interp(y, [0.316, 0.51, 0.68, 0.76], [0.225, 0.200, 0.165, 0.128])
    around = lambda at: ((turn - np.radians(at) + np.pi) % (2 * np.pi) - np.pi) * radius
    flowers(c, [(around(at), y - high, 1.12 * w, 1.22 * h, lean) for at, high, w, h, lean in SKIRT_FLOWERS], p)
    deep = fold_at(turn)
    c *= (1 + (0.16 * deep - 0.15 * step(-0.45, -1.0, deep)) * step(0.72, 0.52, y))[:, None]
    # Gathers run down from the seam and die away.
    pleat = np.sin(turn * 30 + 2.2 * np.sin(turn * 7) + 6 * (0.735 - y))
    c *= (1 + (0.30 * pleat - 0.16 * step(0.2, -0.9, pleat)) * step(0.54, 0.715, y) * np.where(y < GATHER, 1, 0.75))[:, None]
    groove(c, GATHER - y, 0.0026, 0.55)
    stitches(c, y - GATHER - 0.0065, turn * 0.14, tint=(0.760, 0.330, 0.310), half=0.0012, pitch=0.0095)
    drop = y - 0.316 - 0.005 * step(0.4, 0.3, y) * np.sin(turn * 5)
    groove(c, drop - 0.0225, 0.0018, 0.30)
    stitches(c, drop - 0.0185, turn * 0.23, tint=(0.840, 0.470, 0.400), half=0.0014, pitch=0.0115)
    mix(c, [0.700, 0.290, 0.270], 0.55 * step(0.0045, 0.0015, drop + 0.003 * noise(p, 160, 54)))
    out[rows] = c / [1.10, 1.08, 1.04]
    rows = pick("lining")
    p = where[rows]
    out[rows] = LINING * (1 + 0.16 * noise(p, 40, 55))[:, None]
    out[pick("seat")] = twin.SHORTS
    # ---- bodice
    rows = pick("bodice")
    p = where[rows]
    turn, y, z = np.arctan2(p[:, 2], p[:, 0]), p[:, 1], p[:, 2]
    c = velvet(p, turn)
    front = p[:, 0] > 0
    flowers(c, [(np.where(front, z - at, 9.0), y - high, w, h, 0.0) for at, high, w, h in BODICE_FLOWERS], p)
    edge = y - neckline(z)
    # A bound edge: a paler roll, sewn on.
    mix(c, [0.760, 0.270, 0.270], front * 0.90 * step(-0.0150, -0.0130, edge))
    groove(c, np.where(front, edge + 0.0155, 1), 0.0026, 0.55)
    c *= (1 - 0.15 * step(0.775, 0.745, y))[:, None]
    skin = bare_chest(p)
    tone = paint.flesh(p, 0.10) * (1 - 0.26 * step(1.035, 1.075, y) - 0.62 * np.exp(-(((edge - 0.002) / 0.0046) ** 2)))[:, None]
    # Collarbones and the hollow between them.
    bone = np.abs(z) * 0.24 + 1.012 - y
    tone *= (1 - 0.13 * np.exp(-(((bone - 0.004) / 0.005) ** 2)) * step(0.010, 0.022, np.abs(z)) + 0.07 * np.exp(-(((bone + 0.006) / 0.006) ** 2)) - 0.14 * np.exp(-((z / 0.009) ** 2) - ((y - 1.020) / 0.012) ** 2))[:, None]
    c += (tone - c) * skin[:, None]
    # The cardigan throws its shade on dress and skin.
    lip = np.abs(turn) - opening(y)
    c *= (1 - 0.34 * step(-0.12, 0.02, lip) * (y < 1.045))[:, None]
    out[rows] = c
    # ---- cardigan
    rows = pick("shirt")
    p, (s, y) = where[rows], local[rows].T
    turn = np.arctan2(p[:, 2], p[:, 0] - 0.008)
    c = stocking(p, turn * 0.150, p[:, 1], 0.0145, 1.3)
    c *= (1 + 0.05 * np.sin(turn * 5 + p[:, 1] * 40) * step(0.98, 0.86, y))[:, None]
    # Knitted-on borders: down the front, round the neck, along the hem.
    away = np.minimum(s, 1 - s) * 2 * (np.pi - opening(y)) * 0.150
    hem = y < HEM + 0.036
    c[hem] = ribbed(p, turn * 0.155)[hem]
    groove(c, np.where(away > 0.028, y - HEM - 0.036, 1), 0.0022, 0.40)
    neck = y > 1.034
    c[neck] = ribbed(p, turn * 0.100)[neck]
    groove(c, np.where(away > 0.028, 1.034 - y, 1), 0.0022, 0.35)
    rim = away < 0.028
    c[rim] = ribbed(p, p[:, 1], 0.0105)[rim]
    groove(c, away - 0.028, 0.0022, 0.45)
    c *= (1 - 0.18 * step(0.006, 0.0, away))[:, None]
    # Buttonholes on her right edge.
    for high in (0.812, 0.915, 0.985):
        d = np.hypot((away - 0.013) / 0.0065, (y - high) / 0.0024)
        mix(c, [0.200, 0.150, 0.110], (s < 0.5) * step(1.15, 0.75, d) * 0.85)
    # Under the arm it lies in shade; rubbed darker along the hem.
    c *= (1 - 0.10 * step(0.10, 0.145, np.abs(p[:, 2])) * step(0.93, 0.86, y))[:, None]
    mix(c, [0.430, 0.330, 0.240], 0.22 * step(0.12, 0.42, noise(p, 12, 46) + 0.5 * noise(p, 40, 47)) * step(0.90, 0.78, y))
    out[rows] = lifted(c)
    # ---- sleeve: rows 0 to 7 of its path, then the turned rim
    rows = pick("sleeve")
    p, (u, v) = where[rows], local[rows].T
    ring = v * 8
    long = np.interp(ring, range(9), np.r_[0, np.cumsum(np.linalg.norm(np.diff(np.array(twin.SLEEVE)[:, :3], axis=0), axis=1)), 0.29])
    c = stocking(p, u * 0.48, long, 0.0150, 1.15)
    c *= (1 + 0.11 * np.sin(u * 2 * np.pi * 3 + 2.2 * ring) * step(1.0, 2.2, ring) * step(5.0, 4.2, ring))[:, None]
    cuff = ring > 5.0
    c[cuff] = ribbed(p, u * 0.46)[cuff]
    c *= (1 - 0.40 * np.exp(-(((ring - 5.0) / 0.16) ** 2)) + 0.12 * np.exp(-(((ring - 6.1) / 0.45) ** 2)) - 0.30 * np.exp(-(((ring - 1.30) / 0.055) ** 2)) - 0.30 * step(7.5, 8.0, ring))[:, None]
    # Knit gathers above the cuff.
    c *= (1 + 0.16 * np.sin(u * 2 * np.pi * 14 + np.sin(u * 19)) * step(3.6, 4.8, ring) * (ring < 5.0))[:, None]
    out[rows] = lifted(c)
    out[pick("cuff")] = WOOL * 0.50
    # ---- button, bag, webbing, socks
    rows = pick("button")
    r = np.hypot(*local[rows].T)
    c = np.tile([0.290, 0.225, 0.150], (len(rows), 1)) * (1 + 0.3 * noise(where[rows], 120, 61))[:, None]
    mix(c, [0.520, 0.430, 0.300], line(r, 0.76, 0.10) * 0.9)
    mix(c, [0.090, 0.060, 0.040], np.maximum(line(r, 0.56, 0.06) * 0.6, step(1.1, 0.7, np.hypot(np.abs(local[rows, 0]) - 0.20, local[rows, 1]) / 0.12)))
    out[rows] = c
    rows = pick("bag")
    p, (x, y) = where[rows], local[rows].T
    weave = np.sin(x * 2 * np.pi / 0.0050) * np.sin(y * 2 * np.pi / 0.0050)
    c = KHAKI * (1 + 0.10 * weave + 0.16 * noise(p, 18, 62) + 0.16 * noise(p, 90, 63))[:, None]
    deep = (p - BAG_AT) @ BAG_OUT
    # The zip arches under the top; a dart gathers each side.
    zip_ = y - 0.024 + 4.4 * x**2
    face = deep > 0.030
    groove(c, np.where(face, zip_ - 0.0075, 1), 0.0018, 0.45)
    groove(c, np.where(face, zip_ + 0.0075, 1), 0.0018, 0.45)
    mix(c, [0.130, 0.110, 0.095], face * step(0.0062, 0.0050, np.abs(zip_)))
    mix(c, [0.480, 0.430, 0.350], face * step(0.0034, 0.0022, np.abs(zip_)) * (np.sin(x * 2 * np.pi / 0.0046) > -0.1) * 0.9)
    groove(c, deep - 0.026, 0.0020, 0.45)
    stitches(c, deep - 0.0215, np.arctan2(y, x) * 0.07, tint=(0.760, 0.650, 0.470), half=0.0011)
    c *= (1 + 0.10 * np.sin(np.arctan2(y + 0.02, x) * 9) * face * (y < 0.0))[:, None]
    c *= (1 - 0.30 * step(-0.030, -0.070, y) - 0.35 * step(0.012, 0.0, deep))[:, None]
    out[rows] = c
    out[pick("pull")] = np.array([0.105, 0.095, 0.095]) * (1 + 0.4 * noise(where[pick("pull")], 90, 64))[:, None]
    rows = pick("strap")
    p, (x, v) = where[rows], local[rows].T
    c = KHAKI * 1.10 * (1 + 0.13 * np.sin((v * 0.75 + 0.012 * np.abs(x)) * 2 * np.pi / 0.0060) + 0.14 * noise(p, 60, 65))[:, None]
    stitches(c, (np.abs(x) - 0.66) * 0.0155, v * 0.75, tint=(0.760, 0.650, 0.470), half=0.0010)
    c *= (1 - 0.40 * step(0.88, 1.0, np.abs(x)))[:, None]
    out[rows] = c
    rows = pick("sock")
    p, (a, v) = where[rows], local[rows].T
    c = np.array([0.740, 0.670, 0.590]) * (1 + 0.20 * np.clip(np.cos(a * 22), -1, 0.4) + 0.12 * noise(p, 120, 66))[:, None]
    c *= (1 - 0.35 * step(0.35, 0.0, v) - 0.45 * step(0.955, 1.0, v))[:, None]
    groove(c, (v - 0.80) * 0.05, 0.0014, 0.25)
    out[rows] = c
    return out


def bare_chest(p):
    """Skin in the neck of the dress."""
    return np.maximum(step(-0.0012, 0.0012, p[:, 1] - neckline(p[:, 2])) * (p[:, 0] > 0.0), p[:, 1] > 1.032)


# ---------------------------------------------------------------- hair
AUBURN = [np.array(c) for c in ([0.555, 0.330, 0.220], [0.255, 0.125, 0.078], [0.735, 0.475, 0.310], [0.955, 0.735, 0.520])]


def scalp_curls(h):
    """Ringlets drawn on the mass itself behind her ears, so that no bare head shows between the modelled ones."""
    turn, v = np.degrees(np.arctan2(h[:, 2], h[:, 0] - HAIR_U)), h[:, 1]
    near, second, at = np.full(len(h), 9.0), np.full(len(h), 9.0), np.zeros((len(h), 2))
    dice = np.random.default_rng(31)
    for j, high in enumerate(np.arange(0.010, 0.330, 0.050)):
        for i in range(15):
            x = ((turn - 24 * (i + 0.5 * (j % 2)) - dice.uniform(-4, 4) + 180) % 360 - 180) * 0.0033
            q = np.column_stack([x, v - high - dice.uniform(-0.008, 0.008)])
            r = np.hypot(*q.T)
            closer = r < near
            second = np.where(closer, near, np.minimum(second, r))
            near, at = np.where(closer, r, near), np.where(closer[:, None], q, at)
    phase = near / 0.0165 + np.arctan2(at[:, 1], at[:, 0]) / (2 * np.pi)
    ridge = np.cos(phase * 2 * np.pi)
    edge = step(0.010, 0.0, second - near)
    behind = step(0.25, -0.05, np.cos(np.radians(turn))) * step(0.335, 0.285, v)
    return ridge - 0.6 * edge, 0.75 * step(-0.15, -0.95, ridge) + 0.55 * edge + 0.10, behind


def hair_paint(target, h, local, kind, normal):
    """Auburn locks: fine hairs run down each one and part it; light lies across its back and on its tip."""
    c = np.zeros((len(h), 3))
    base, deep, warm, shine = AUBURN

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
    # A lock parts softly in three; the partings wander along it.
    part = np.zeros(len(rows))
    for k in range(5):
        way = 0.14 + 0.18 * k + 0.040 * np.sin(t * 5 + seed * 1.7 + 2.1 * k)
        part = np.maximum(part, np.exp(-(((u - way) / 0.024) ** 2)) * step(0.04, 0.2, t) * (0.55 + 0.45 * np.sin(t * 7 + seed + 1.3 * k)))
    glow = 0.62 * np.exp(-(((t - 0.36) / 0.17) ** 2)) + 0.42 * step(0.66, 0.92, t) + 0.30 * np.exp(-((rim / 0.55) ** 2)) - 0.13
    lay(rows, np.column_stack([u * 0.42 + 0.02 * np.sin(t * 6 + seed) + seed * 0.37, t * 3.0, seed]), glow + 0.05 * behind, 0.17 * part + 0.20 * step(0.70, 1.0, rim) * ~behind + 0.55 * step(0.16, 0.0, t))
    rows = np.flatnonzero(kind == "hair")
    turn, k = local[rows].T
    swirl, gap, crown = scalp_curls(h[rows])
    lay(rows, np.column_stack([np.cos(turn + 0.6 * k) * 0.8, k * 2 + np.sin(turn + 0.6 * k), 0 * k]), (0.12 * np.sin(turn * 9 + 7 * k) - 0.10) * (1 - crown) + crown * (0.42 * swirl - 0.12), (0.20 + 0.42 * np.sin(turn * 13 + 9 * k + 0.8 * np.sin(6 * k))) * (1 - crown) + crown * gap + 0.4 * step(0.10, -0.04, k) * step(0.1, -0.1, np.cos(turn)))
    rows = np.flatnonzero(kind == "bun")
    q = h[rows] - BUN
    turn = np.arctan2(q[:, 2], q[:, 0])
    lay(rows, np.column_stack([q[:, 1] * 6 - turn * 0.12, turn, 0 * turn]), 0 * turn - 0.1, 0.40 + 0 * turn)
    c[kind == "under"] = deep * 1.25
    return c


# ---------------------------------------------------------------- face
def face_paint(h, fear, lod):
    """The living face in head-frame metres."""
    v, w = h[:, 1], h[:, 2]
    a = np.abs(w)
    front = step(0.03, 0.08, h[:, 0])
    big = [1.0, 1.10, 1.22][lod]
    EYE_V, EYE_W, EYE_RW, EYE_RV, MOUTH_V, MOUTH_W = body.EYE_V, body.EYE_W, body.EYE_RW, body.EYE_RV, body.MOUTH_V, body.MOUTH_W
    c = paint.flesh(h)
    mix(c, [0.890, 0.430, 0.330], front * 0.50 * np.exp(-(((a - 0.078) / 0.032) ** 2) - ((v - 0.072) / 0.024) ** 2))
    mix(c, [0.700, 0.420, 0.290], 0.34 * step(0.022, -0.004, v))
    mix(c, [0.900, 0.450, 0.330], front * 0.55 * np.exp(-((a / 0.017) ** 4) - ((v - 0.091) / 0.013) ** 4))
    mix(c, [1.0, 0.800, 0.660], front * 0.60 * np.exp(-(((w - 0.004) / 0.006) ** 2) - ((v - 0.098) / 0.0045) ** 2))
    mix(c, [0.580, 0.270, 0.190], front * 0.50 * np.exp(-(((a - 0.0070) / 0.0034) ** 2) - ((v - 0.0800) / 0.0019) ** 2))
    # Freckles, thick on the cheekbones and thin over the nose.
    if lod < 2:
        dice = np.random.default_rng(12)
        spot = np.zeros(len(h))
        for _ in range(64 if lod == 0 else 26):
            fw, fv = dice.choice([-1, 1]) * dice.normal(0.068, 0.021), dice.normal(0.0800, 0.0090)
            if 0.022 < abs(fw) < 0.112:
                r = dice.uniform(0.0010, 0.0021) * (1 if lod == 0 else 1.6)
                spot = np.maximum(spot, step(r * 1.6, r * 0.6, np.hypot(w - fw, v - fv)) * dice.uniform(0.26, 0.52))
        mix(c, [0.600, 0.240, 0.150], spot * front)
    for side in (-1, 1):
        x, y = w * side - EYE_W, v - EYE_V
        rw, rv = EYE_RW * big, EYE_RV * big * (1.05 if fear else 1.0)
        e = np.hypot(x / rw, (y - x * 0.05) / rv)
        mix(c, [0.660, 0.340, 0.240], front * 0.45 * step(1.36, 1.04, e))
        mix(c, [0.150, 0.080, 0.060], front * step(1.09, 1.04, e))
        white = front * step(1.03, 0.97, e)
        mix(c, [0.930, 0.905, 0.875], white)
        # The lid shades the ball, which turns away at its rim.
        mix(c, [0.560, 0.520, 0.540], white * 0.75 * step(0.35, 0.98, y / rv + 0.20 * (x / rw) ** 2))
        mix(c, [0.700, 0.650, 0.640], white * 0.45 * step(0.70, 1.0, e))
        ix, iy = w + 0.0060 - side * (EYE_W - 0.004), y + 0.0005
        r = np.hypot(ix, iy * 0.94) / ((0.0152 if fear else 0.0212) * big)
        iris = white * step(1.04, 0.97, r)
        ray = np.arctan2(iy, ix)
        mix(c, [0.080, 0.085, 0.105], iris)
        k = iris * step(0.95, 0.80, r)
        blue = np.tile([0.090, 0.330, 0.560], (len(h), 1)) * (1 + 0.26 * np.sin(ray * 23) + 0.16 * np.sin(ray * 41 + 1))[:, None]
        c += (blue - c) * k[:, None]
        mix(c, [0.800, 0.370, 0.050], k * step(0.90, 0.62, r) * (0.75 + 0.25 * np.sin(ray * 19)))
        mix(c, [0.260, 0.600, 0.840], k * 0.50 * step(0.15, 0.85, -iy / (0.0205 * big)) * step(0.60, 0.80, r))
        mix(c, [0.070, 0.070, 0.090], k * 0.70 * step(0.10, 0.85, iy / (0.0205 * big)))
        mix(c, [0.020, 0.018, 0.022], iris * step(0.52, 0.45, r))
        mix(c, [1, 1, 1], front * step(1.15, 0.85, np.hypot((ix - 0.0060) / 0.0050, (iy - 0.0090) / 0.0060) / big))
        mix(c, [0.780, 0.820, 0.860], front * 0.75 * step(1.3, 0.7, np.hypot(ix + 0.0075, iy + 0.0085) / (0.0022 * big)))
        mix(c, [0.085, 0.045, 0.040], front * stroke(x, y, [(-rw * 1.02, 0.000, 0.0010), (-rw * 0.72, rv * 0.74, 0.0030), (0, rv * 1.04, 0.0044), (rw * 0.74, rv * 0.80, 0.0050), (rw * 1.18, rv * 0.24, 0.0018)]))
        if lod == 0:
            for q, long in ((0.55, 0.0075), (0.82, 0.0095), (1.06, 0.0090), (1.28, 0.0070)):
                sx, sy = np.sin(q), np.cos(q)
                mix(c, [0.085, 0.045, 0.040], front * stroke(x, y, [(rw * sx, rv * 1.02 * sy, 0.0018), (rw * sx + long * (sx + 0.3), rv * 1.02 * sy + long * (sy * 0.9 + 0.15), 0.0004)]))
            # The fold of the lid.
            mix(c, [0.620, 0.310, 0.220], 0.55 * front * stroke(x, y, [(-rw * 0.75, rv * 0.98, 0.0006), (0.002, rv * 1.27, 0.0014), (rw * 0.95, rv * 0.92, 0.0006)]))
        up, tilt = (0.009, 0.012) if fear else (0.0, 0.0)
        brow = stroke(x, y, [(-0.031, 0.0560 + up + tilt, 0.0062), (-0.015, 0.0605 + up + tilt * 0.5, 0.0082), (0.009, 0.0600 + up, 0.0072), (0.032, 0.0490 + up, 0.0024)])
        mix(c, [0.165, 0.085, 0.055], front * brow * (0.90 + 0.10 * np.sin(x * 1900 + y * 900)))
    if fear:
        m = np.hypot(w / 0.0215, (v - 0.049) / 0.0180)
        mix(c, [0.800, 0.420, 0.340], front * step(1.30, 1.10, m) * 0.8)
        mix(c, [0.200, 0.045, 0.050], front * step(1.05, 0.95, m))
        mix(c, [0.680, 0.260, 0.250], front * step(1.0, 0.9, m) * step(0.041, 0.036, v))
        mix(c, [0.930, 0.890, 0.820], front * step(1.0, 0.9, m) * step(0.0585, 0.0600, v) * (a < 0.016))
        return c
    y = v - smile(w)
    fade = step(MOUTH_W * 0.90, MOUTH_W * 0.50, a)
    mix(c, [0.830, 0.390, 0.320], front * fade * line(y, -0.0058, 0.0046) * 0.62)
    mix(c, [0.720, 0.310, 0.250], front * fade * line(y, 0.0034, 0.0030) * 0.60)
    mix(c, [1.0, 0.740, 0.630], front * 0.35 * np.exp(-((w / 0.010) ** 2) - ((y + 0.0066) / 0.0018) ** 2))
    mix(c, [0.330, 0.105, 0.080], front * step(MOUTH_W * 1.08, MOUTH_W * 0.96, a) * line(y, 0.0, [0.0017, 0.0032, 0.0052][lod]))
    mix(c, [0.600, 0.280, 0.200], front * 0.60 * np.exp(-(((a - MOUTH_W * 1.08) / 0.0026) ** 2) - ((v - 0.0612 - 0.0028 * np.sign(w)) / 0.0045) ** 2))
    return c


vars(paint).update(dress_paint=dress_paint, hair_paint=hair_paint, face_paint=face_paint)


def chest_to_skin(where, kind):
    rows = np.isin(kind, ("bodice", "shirt"))
    ahead = np.abs(np.arctan2(where[rows, 2], where[rows, 0])) < opening(where[rows, 1]) + 0.10
    rows[rows] = (bare_chest(where[rows]) > 0.5) & (ahead | ((kind[rows] == "bodice") & (where[rows, 1] > 1.032)))
    return rows


def near_tier(b, uv):
    used, where, normal, kind, calm, fear, plain = twin.near_tier(b, uv)
    for out in (calm, fear):
        nails_and_dirt(out, where, normal, kind)
    kind = np.where((kind == "bodice") & chest_to_skin(where, kind), "neck", kind)
    # The hollow of her ears.
    h = to_head(where)
    shell = np.flatnonzero((kind == "neck") & (h[:, 1] > 0.05) & (np.abs(h[:, 2]) > 0.15))
    mid = np.array([0.5 * (h[shell, 0].min() + h[shell, 0].max()), 0.100])
    r = np.hypot((h[shell, 0] - mid[0]) / 0.026, (h[shell, 1] - mid[1]) / 0.030)
    for out in (calm, fear):
        out[shell] *= (1 - 0.42 * np.exp(-(((r - 0.45) / 0.20) ** 2)))[:, None] * [1.02, 0.94, 0.90]
    plain = np.where((plain == "bodice") & (where[:, 1] < 0.775), "none", plain)
    return used, where, normal, kind, calm, fear, plain


def far_tier(b, uv, near):
    used, where, normal, kind, calm, fear, plain = twin.far_tier(b, uv, near)
    front = (kind == "shirt") & (where[:, 0] > 0)
    turn = np.abs(np.arctan2(where[:, 2], where[:, 0]))
    red = front & (turn < opening(where[:, 1])) & (where[:, 1] < neckline(where[:, 2]))
    chest = (kind == "shirt") & chest_to_skin(where, kind)
    knit = (kind == "shirt") & ~red
    knit |= kind == "sleeve"
    for out in (calm, fear):
        out[kind == "lining"] = paint.grade(LINING)
        out[knit] = 0.18 * out[knit] + 0.82 * paint.grade(WOOL * 1.10)
        # One mean tone: the partings between her locks would only darken it.
        hairy = np.isin(kind, paint.HAIR)
        out[hairy] = 0.80 * out[hairy] + 0.20 * paint.grade(AUBURN[2] * 0.95)
        out[red] = 0.5 * out[red] + 0.5 * paint.grade(RED)
        out[chest] = paint.grade(paint.flesh(where[chest], 0.12) * 0.94)
    return used, where, normal, np.where(chest, "neck", kind), calm, fear, plain


# ---------------------------------------------------------------- turned
rot = twin.turned.__defaults__[0]


def rotten(c, p):
    """Livid blotches, a green cast and dark veins under the skin."""
    mix(c, [0.270, 0.300, 0.190], 0.65 * step(0.05, 0.35, noise(p, 9, 201) + 0.5 * noise(p, 27, 202)))
    mix(c, [0.350, 0.150, 0.160], 0.66 * step(0.10, 0.36, noise(p, 13, 203) + 0.6 * noise(p, 41, 204)))
    vein = np.abs(noise(p * [1, 0.6, 1], 15, 205) + 0.35 * noise(p, 38, 206))
    mix(c, [0.170, 0.120, 0.160], 0.80 * step(0.034, 0.008, vein) * step(-0.15, 0.12, noise(p, 7, 207)))
    return c


def howl(c, h):
    """Raw flesh round the mouth, blood down the chin, bruised from the eyes to the nose."""
    v, w, a = h[:, 1], h[:, 2], np.abs(h[:, 2])
    front = step(0.05, 0.10, h[:, 0])
    c = rotten(c, h)
    rag = 0.30 * noise(h, 30, 211) + 0.22 * noise(h, 80, 212)
    mix(c, [0.235, 0.085, 0.105], front * 0.80 * step(1.45, 0.80, np.hypot(w / 0.070, (v - 0.098) / 0.046) + rag))
    r = np.hypot(w / 0.060, (v - 0.040) / 0.046) + rag
    mix(c, [0.330, 0.040, 0.045], front * 0.92 * step(1.62, 1.12, r))
    mix(c, [0.170, 0.012, 0.018], front * 0.80 * step(1.12, 0.90, r))
    # It has run from the corners.
    run = step(0.30, 0.55, noise(np.column_stack([w, v * 0.08, 0 * w]), 62, 213) + 0.40) * step(0.070, 0.050, a) * step(0.052, 0.040, v)
    mix(c, [0.260, 0.022, 0.028], front * 0.75 * run)
    mix(c, [0.120, 0.030, 0.040], front * 0.70 * np.exp(-(((a - 0.0075) / 0.0045) ** 2) - ((v - 0.0805) / 0.0030) ** 2))
    return c


def frayed(c, high, along, long, thread):
    """Cloth worn to its threads along an edge: gaps of shade between pale ends."""
    comb = np.sin(along * 2 * np.pi / 0.0105 + 1.5 * np.sin(along * 90))
    reach = long * (0.62 + 0.38 * np.sin(along * 63 + 2 * np.sin(along * 31)))
    loose = step(reach, reach * 0.55, high)
    mix(c, thread, 0.80 * loose * step(-0.1, 0.4, comb))
    mix(c, [0.085, 0.030, 0.030], 0.85 * loose * step(0.0, -0.45, comb) * step(reach * 0.8, reach * 0.45, high))


def gash(c, p, bodice):
    """Three rips across the chest from her left shoulder to her right hip, dark inside, with torn pale lips."""
    y, z = p[:, 1], p[:, 2]
    on = bodice & (p[:, 0] > 0.02) & (y < neckline(z))
    mix(c, [0.300, 0.022, 0.028], 0.85 * on * step(0.22, -0.05, noise(p, 13, 221) + 0.4 * noise(p, 46, 222)))
    for k, (at, half, wide) in enumerate(((0.928, 0.070, 0.0125), (0.876, 0.080, 0.0150), (0.822, 0.064, 0.0115))):
        off = y - at + 0.55 * z + 0.010 * noise(p, 60, 223 + k)
        open_ = wide * np.clip(1 - (z / half) ** 2, 0, 1)
        mix(c, [0.640, 0.450, 0.360], 0.90 * on * step(open_ + 0.0050, open_ + 0.0020, np.abs(off)) * (open_ > 0.001))
        mix(c, [0.095, 0.010, 0.014], 0.95 * on * step(open_ + 0.0012, open_ - 0.0016, np.abs(off)) * (open_ > 0.001))
        mix(c, [0.420, 0.045, 0.045], 0.80 * on * step(0.55, 0.25, np.abs(off) / np.maximum(open_, 1e-4)) * (noise(p, 95, 227) > -0.05))


def ripped(c, p):
    """Long rips up from the hem, dark behind, with bleached threads along their lips."""
    turn, y = np.arctan2(p[:, 2], p[:, 0] - 0.024), p[:, 1]
    for k, (bearing, long, wide) in enumerate(((24, 0.25, 0.021), (-8, 0.15, 0.017), (-40, 0.29, 0.020), (68, 0.19, 0.022), (118, 0.24, 0.020), (170, 0.17, 0.022), (-140, 0.27, 0.020), (-92, 0.16, 0.018))):
        high = (y - 0.316) / long
        x = ((turn - np.radians(bearing) + np.pi) % (2 * np.pi) - np.pi) * 0.215 + 0.012 * np.sin(high * 5 + k) + 0.009 * noise(p, 48, 251 + k)
        half = 0.62 * wide * np.clip(1 - high, 0, 1) ** 0.7
        mix(c, [0.690, 0.560, 0.450], 0.90 * step(half + 0.0110, half + 0.0030, np.abs(x) + 0.006 * noise(p, 150, 249)) * (half > 0.001))
        mix(c, [0.120, 0.020, 0.024], 0.94 * step(half + 0.0012, half - 0.0020, np.abs(x)) * (half > 0.001))


def torn(c, p, body_):
    """Holes in the wool that show the bloody dress, ringed by loose yarn, and a ragged hem."""
    turn = np.arctan2(p[:, 2], p[:, 0] - 0.008)
    for bearing, high, wide, tall in ((-34, 0.815, 0.030, 0.026), (-62, 0.900, 0.020, 0.028), (38, 0.838, 0.026, 0.022), (52, 0.935, 0.016, 0.022), (118, 0.850, 0.028, 0.020), (-140, 0.905, 0.026, 0.022), (170, 0.835, 0.024, 0.026)):
        x = ((turn - np.radians(bearing) + np.pi) % (2 * np.pi) - np.pi) * 0.150
        r = np.hypot(x / wide, (p[:, 1] - high + 0.4 * x) / tall) + 0.9 * noise(p, 42, 231) + 0.5 * noise(p, 120, 232)
        mix(c, [0.780, 0.660, 0.520], 0.70 * body_ * step(1.35, 1.12, r))
        mix(c, [0.200, 0.030, 0.034], 0.95 * body_ * step(1.04, 0.92, r))
    frayed_ = np.where(body_, p[:, 1] - HEM, 1)
    frayed(c, frayed_, turn * 0.155, 0.022, [0.720, 0.600, 0.470])


def turned(colour, where, kind):
    """Her hair fouls to a grey green about her face, the dress is bleached and soaked, the cardigan stained."""
    sick, eyes = rot(colour, where, kind)
    hairy = np.isin(kind, paint.HAIR)
    h = to_head(where)
    own = colour * [0.86, 0.80, 0.78]
    grey = (colour @ paint.LUMA)[:, None]
    foul = step(0.200, 0.080, h[:, 1] - 0.45 * np.clip(h[:, 0], -0.1, 0.12) + 0.05 * noise(where, 9, 189))
    # Only the locks about her face; the ringlets behind keep their red.
    foul = foul * step(-0.03, 0.05, h[:, 0])
    sick[hairy] = (own + (grey * [0.90, 1.14, 0.90] - own) * (0.88 * foul)[:, None])[hairy]
    face = kind == "face"
    sick[face] = howl(sick[face], h[face])
    sick[kind == "seat"] = colour[kind == "seat"] * [0.50, 0.44, 0.38]
    limbs = np.isin(kind, ("arm", "finger", "leg", "neck"))
    c, p = rotten(sick[limbs], where[limbs]), where[limbs]
    # Down her throat it runs in streaks.
    run = (kind[limbs] == "neck") * (p[:, 0] > 0.03) * step(0.055, 0.030, np.abs(p[:, 2]) + 0.05 * noise(p * [1, 0.25, 1], 55, 210))
    mix(c, [0.330, 0.014, 0.020], 0.85 * run)
    # What she clawed at dries on her hands.
    mix(c, [0.255, 0.030, 0.034], 0.80 * step(0.72, 0.60, p[:, 1]) * (np.abs(p[:, 2]) > 0.17) * step(0.02, 0.22, noise(p, 19, 208) + 0.5 * noise(p, 57, 209)))
    sick[limbs] = c
    red = np.isin(kind, ("skirt", "bodice"))
    p = where[red]
    c = colour[red] * [0.88, 0.80, 0.80]
    # The print has all but gone under the blood.
    pale = step(0.16, 0.30, c[:, 1])
    mix(c, RED * [0.80, 0.72, 0.72], 0.72 * pale)
    worn = step(0.18, 0.40, noise(p * [1, 0.35, 1], 20, 81) + 0.6 * noise(p, 60, 82))
    mix(c, [0.600, 0.480, 0.380], 0.62 * worn)
    # The hem is frayed white in long runs.
    mix(c, [0.660, 0.540, 0.440], 0.75 * step(0.05, 0.22, noise(p * [1, 0.16, 1], 34, 93) - 1.6 * (p[:, 1] - 0.350)) * (p[:, 1] < 0.47))
    mix(c, [0.160, 0.030, 0.034], 0.70 * step(0.12, 0.36, noise(p, 10, 83) + 0.5 * noise(p, 34, 84)))
    mix(c, [0.170, 0.110, 0.080], 0.40 * step(0.36, 0.316, p[:, 1] + 0.05 * noise(p, 24, 85)))
    frayed(c, p[:, 1] - 0.316, np.arctan2(p[:, 2], p[:, 0] - 0.024) * 0.24, 0.026, [0.640, 0.500, 0.400])
    under = kind[red] == "skirt"
    q = c[under]
    ripped(q, p[under])
    c[under] = q
    gash(c, p, kind[red] == "bodice")
    # What ran from her mouth soaks the breast of the dress, wet and bright in the middle.
    wet = (kind[red] == "bodice") * step(0.115, 0.030, np.hypot(1.1 * p[:, 2], 0.62 * (p[:, 1] - 0.985)) + 0.09 * noise(p, 24, 88)) * (p[:, 0] > 0.03)
    mix(c, [0.360, 0.012, 0.018], 0.55 * wet)
    sick[red] = c
    knit = np.isin(kind, ("shirt", "sleeve"))
    p = where[knit]
    c = colour[knit] * [0.80, 0.77, 0.68]
    mix(c, [0.330, 0.250, 0.160], 0.55 * step(0.10, 0.42, noise(p, 11, 86) + 0.5 * noise(p, 36, 87)))
    # Blood from her chin down the open fronts; the sleeves carry only spots, a big stain would break at the seam.
    splash = step(0.20, 0.08, np.hypot(p[:, 2], 0.7 * (p[:, 1] - 0.95)) + 0.08 * noise(p, 22, 88)) * (p[:, 0] > 0.04)
    mix(c, [0.310, 0.020, 0.026], 0.88 * np.maximum(splash, step(0.40, 0.56, noise(p, 17, 89) + 0.4 * noise(p, 60, 90))))
    torn(c, p, kind[knit] == "shirt")
    sick[knit] = c
    webbing = np.isin(kind, ("strap", "bag"))
    sick[webbing] = colour[webbing] * [0.80, 0.74, 0.64]
    return sick, eyes


def save_tiers(path, lod, used, where, kind, calm, fear):
    """The donor's writer, but hair and wool keep their painted colours instead of the crowd's tints."""
    paint.turned = lambda colour, place, _: turned(colour, place, kind)
    paint.tiers(path, lod, used, where, np.where(np.isin(kind, paint.SKIN), kind, "cloth"), calm, fear)


def owner_of(row, part):
    return {"bag": "hip", "pull": "hip", "skirt": "backpackSocket", "lining": "backpackSocket"}.get(part) or twin.owner_of(row, part)


def main():
    near = None
    for lod in range(3):
        b = body.sculpt(lod)
        names, count = np.unique(b.part[b.f[:, 0]], return_counts=True)
        v = refit(b)
        print(lod, len(b.f), dict(zip(names.tolist(), count.tolist())), v.min(0).round(3), v.max(0).round(3))
        if "--shape" in sys.argv:
            continue
        uv = paint.unwrap(b, paint.SIZE[lod])
        done = near_tier(b, uv) if lod == 0 else far_tier(b, uv, near)
        near = near or done
        used, where, _, kind, calm, fear, _ = done
        path = paint.WEB / f"skin.{NAME}.lod{lod}.webp"
        save_tiers(path, lod, used, where, kind, calm, fear)
        flat = [(i, NAMES.index(name), w) for i, row in enumerate(b.w) for name, w in row]
        owner = [NAMES.index(owner_of(row, part)) for row, part in zip(b.w, b.part)]
        np.savez(paint.CACHE / f"{NAME}.lod{lod}.npz", owner=owner, v=v, f=b.f, uv=(uv * [0.5, -1] + [0, 1]).reshape(-1, 2), w=np.array(flat), role=b.role, n=b.n)
        print("  ", [Path(f"{path.with_suffix('')}{s}").stat().st_size // 1024 for s in (".webp", ".mid.webp", ".low.webp")], "KB")


if __name__ == "__main__":
    main()
