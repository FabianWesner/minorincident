"""The Grove woman in the cat shirt, on the body of civilian-woman-a: only what differs from her is modelled and painted here.

    sh tools/blender/figures/reuse/stage.sh civilian-adult-f civilian-woman-a

Both share one target picture and one rig. The game draws them as each other's twin in a crowd, so this one has a loose low
bun with loops round it, rounder curls, fuller cheeks and sleeves that slope from the neck.
"""

from pathlib import Path
import sys

import numpy as np

ROOT = Path(__file__).resolve().parents[2]
sys.path[:0] = [str(ROOT / "assets/skin.civilian-woman-a"), str(ROOT / "tools/blender/figures")]
import paint  # noqa: E402
import sculpt as body  # noqa: E402
from sculpt import to_head, HAIR_U, HAIR_V, J, between, from_head, on_hair, rigid, shell_at, spline, step, tube, unit  # noqa: E402

SHORTS = np.array([0.230, 0.200, 0.190])

# ---------------------------------------------------------------- face: rounder below the eyes
body.FACE = [
    (0.001, 0.048, 0.108, -0.050), (0.007, 0.071, 0.134, -0.080), (0.017, 0.094, 0.154, -0.100), (0.035, 0.115, 0.170, -0.110), (0.061, 0.129, 0.180, -0.120),
    (0.092, 0.133, 0.183, -0.130), (0.127, 0.131, 0.181, -0.135), (0.167, 0.127, 0.177, -0.135), (0.207, 0.120, 0.168, -0.130), (0.257, 0.105, 0.150, -0.115),
]


def head(g, base=body.head):
    first = len(g.v)
    base(g)
    # The foot of the neck belongs to the chest, or it swings out of the collar when she bows.
    for i in range(first, len(g.v)):
        if g.part[i] == "neck":
            g.w[i] = between("torso", "head", 0.05 + 0.95 * step(1.015, 1.090, g.v[i][1]))


# ---------------------------------------------------------------- hair
BUN, BUN_R = np.array([-0.026, 0.328, 0.010]), np.array([0.100, 0.082, 0.110])


def bun_at(turn, a, k=1.0):
    turn, a = np.broadcast_arrays(np.asarray(turn, float), a)
    r = np.cos(a)
    return BUN + np.stack([np.cos(turn) * r, np.sin(a) + 0 * turn, np.sin(turn) * r], -1) * BUN_R * np.asarray(k)[..., None]


def strand(g, path, width, out=None, high=0.75, core=(HAIR_U, HAIR_V, 0), ends=(0.5, 0.25), closed=False, paint=0, base=body.ribbon):
    """The donor's strand, lit more like the round mass it lies on."""
    first = len(g.n)
    base(g, path, width, out, high, core, ends, closed, paint)
    p = np.asarray(path, float)
    away = unit(p - core) @ (from_head(np.eye(3)) - from_head(np.zeros(3)))
    n = np.array(g.n[first:]).reshape(len(p), -1, 3)
    n[:, :3] = unit(n[:, :3] + 0.45 * away[:, None])
    # A ring that rolls outward shows its inside, which the light reaches as well.
    n[:, 3:] = unit(n[:, 3:] + 1.10 * away[:, None])
    g.n[first:] = n.reshape(-1, 3).tolist()


def coil(g, side, turn, v0, v1, width, off, hook, way, flick, bow, seed, closed=True, steps=3, arc=6, wind=270):
    """A strand that falls in one soft bow and rolls up at its tip."""
    t = np.linspace(0, 1, steps + 1)
    # A ring that stands out shows its corners against the sky: it gets one more, the others close less far.
    arc, wind = (arc + 1, wind) if flick >= 0.55 else (arc, wind - 35)
    if side < 0:
        hook *= (0.78, 1.12, 0.92, 1.05, 0.85)[seed % 5]
    # The two sides do not mirror each other.
    a = turn * side if side > 0 or turn < 80 else -(turn - 7 + 4 * (seed % 3))
    v1 = v1 if side > 0 else v1 + 0.012 * (seed % 3 - 1)
    p, out = on_hair(np.full(steps + 1, float(a)), v0 + (v1 - v0) * t, off[0] + (off[1] - off[0]) * step(0, 0.8, t) - 0.020 * (1 - step(0, 0.3, t)))
    across = np.array([-np.sin(np.radians(a)), 0, np.cos(np.radians(a))]) * way * side
    p = p - across * (bow * np.sin(np.pi * t))[:, None]
    d = unit(p[-1] - p[-2])
    lean = across * (1 - flick) + out[-1] * flick
    r = unit(lean - d * (d @ lean))
    q = np.radians(np.linspace(0, wind, arc + 1))[1:, None]
    size = hook * np.linspace(1, 0.66, arc)[:, None]
    p = np.vstack([p, p[-1] + r * hook - r * np.cos(q) * size + d * np.sin(q) * size + out[-1] * 0.005 * q * (1 - flick)])
    out = np.vstack([out, np.repeat(out[-1:], arc, 0) if flick < 0.3 else r * np.cos(q) - d * np.sin(q)])
    strand(g, p, width * 0.80, out, 0.95, ends=(0.25, 0.12), closed=closed, paint=seed % 3)


# bearing, top, foot, half width, distance at the top and the foot, ring, way it rolls, share that rolls outward, bow
COILS = [
    (64, 0.150, 0.082, 0.019, (0.000, 0.010), 0.025, -1, 0.00, 0.010),
    (84, 0.120, 0.044, 0.025, (0.006, 0.018), 0.031, 1, 0.00, 0.014),
    (106, 0.110, 0.034, 0.026, (0.006, 0.022), 0.034, -1, 0.55, 0.014),
    (130, 0.110, 0.026, 0.027, (0.006, 0.018), 0.033, 1, 0.15, 0.014),
    (155, 0.110, 0.034, 0.027, (0.006, 0.022), 0.035, -1, 0.50, 0.014),
    (76, 0.200, 0.122, 0.025, (0.004, 0.024), 0.031, 1, 0.10, 0.014),
    (97, 0.196, 0.110, 0.026, (0.006, 0.030), 0.034, -1, 0.50, 0.016),
    (119, 0.196, 0.106, 0.027, (0.006, 0.026), 0.035, 1, 0.15, 0.016),
    (143, 0.196, 0.112, 0.027, (0.006, 0.030), 0.036, -1, 0.55, 0.016),
    (168, 0.190, 0.100, 0.027, (0.006, 0.026), 0.034, 1, 0.15, 0.016),
    (88, 0.268, 0.196, 0.026, (0.004, 0.030), 0.034, 1, 0.30, 0.014),
    (110, 0.272, 0.190, 0.027, (0.004, 0.034), 0.036, -1, 0.60, 0.016),
    (134, 0.272, 0.196, 0.027, (0.004, 0.030), 0.035, 1, 0.25, 0.016),
    (159, 0.272, 0.186, 0.027, (0.004, 0.034), 0.036, -1, 0.60, 0.016),
    (177, 0.240, 0.164, 0.027, (0.006, 0.028), 0.035, 1, 0.10, 0.016),
    (177, 0.120, 0.050, 0.027, (0.006, 0.024), 0.034, -1, 0.20, 0.012),
]
FRINGE = [(0.108, 0.276, 0.120), (0.178, 0.256, 0.070), (0.212, 0.234, 0.012), (0.212, 0.215, -0.040), (0.190, 0.200, -0.085)]


def far_hair(g):
    """One mass with a scalloped outline, as the curls draw it from afar, and the loose bun."""
    n = 11 if g.lod == 1 else 9
    t = (np.arange(n) + 0.5) * 2 * np.pi / n
    back = step(0.65, 0.25, np.cos(t))
    odd = np.arange(n) % 2
    rows = []
    for i, (k, off) in enumerate(((0, 0.006), (0.30, 0.030), (0.72, 0.014))):
        lump = 0.024 * ((odd + i) % 2) * (0.35 + 0.65 * back)
        rows.append(shell_at(t, np.full(n, k), off + lump))
    rows[0][:, 1] += -back * (0.006 + 0.026 * odd)
    g.grid("hair", from_head(rows), rigid("head"), caps=(False, True), out=from_head([HAIR_U, HAIR_V, 0]))
    m = 5
    a = np.arange(m) * 2 * np.pi / m
    g.grid("bun", from_head([bun_at(a + 0.5 * i, e, 1.12) for i, e in enumerate((-0.6, 0.15, 0.85))]), rigid("head"), caps=(False, True), out=from_head(BUN))
    if g.lod == 1:
        for side in (-1, 1):
            for i, (turn, v0, v1) in enumerate(((70, 0.16, 0.020), (100, 0.25, 0.10), (128, 0.13, -0.010))):
                body.curl(g, turn, v0, v1, 0.034, side, sway=0.026, waves=0.7, phase=i * 2.0, off=(0.018, 0.044), steps=4, arc=0)


def hair(g, base=body.hair):
    if g.lod:
        far_hair(g)
        return
    n = 18
    t = np.arange(n) * 2 * np.pi / n
    ks = (0, 0.20, 0.48, 0.78)
    rows = [shell_at(t, np.zeros(n), -0.040) + [0, 0.012, 0]] + [shell_at(t, np.full(n, k), 0.010 * (k > 0)) for k in ks]
    g.grid("hair", from_head(rows), rigid("head"), caps=(False, True), out=from_head([HAIR_U, HAIR_V, 0]), local=np.column_stack([np.tile(t, len(rows)), np.repeat([-0.1, *ks], n)]))
    behind = t[np.cos(t) < 0.25]
    g.grid("under", from_head([shell_at(behind, np.zeros(len(behind)), -0.012)]), rigid("head"), caps=(True, False), out=from_head([0.0, 0.40, 0]))
    a = np.arange(8) * np.pi / 4
    g.grid("bun", from_head([bun_at(a, e, 1.06) for e in (-0.9, -0.2, 0.5, 1.1)]), rigid("head"), caps=(False, True), out=from_head(BUN))
    # Strands winding loosely up round the bun, their tips tucked in at the top; lit from above like the mass below.
    for i, (a0, long, w) in enumerate(((0, 175, 0.032), (52, 130, 0.028), (104, 185, 0.032), (156, 125, 0.029), (208, 180, 0.032), (260, 130, 0.028), (312, 150, 0.030))):
        k = np.linspace(0, 1, 8)
        lift = 1.04 + 0.05 * np.sin(np.pi * k) * (i % 2) - 0.12 * step(0.75, 1.0, k)
        strand(g, bun_at(np.radians(a0 + long * k), -0.80 + 2.15 * k ** (0.75 if i % 2 else 1.0), lift), w, core=BUN - [0, 0.07, 0], high=0.80, ends=(0.7, 0.4), paint=i % 3)

    def sweep(pts, w, seed=0, steps=10, closed=False, lift=0.0):
        p = np.asarray(pts, float)
        way = unit(p - [HAIR_U, HAIR_V, 0])
        p = p + way * lift
        p[0] -= way[0] * 0.026
        p[-1] -= way[-1] * 0.020
        strand(g, spline(p, steps), w, high=0.62, ends=(0.25, 0.20), closed=closed, paint=seed)

    # The big rolls over the brow, combed from her right temple over to the left and back, each of two strands.
    sweep([(0.078, 0.332, 0.050), (0.150, 0.318, 0.006), (0.186, 0.290, -0.058), (0.166, 0.254, -0.126), (0.116, 0.214, -0.170), (0.080, 0.164, -0.188)], 0.029)
    sweep([(0.066, 0.302, 0.084), (0.150, 0.292, 0.040), (0.202, 0.264, -0.026), (0.192, 0.232, -0.098), (0.146, 0.198, -0.150), (0.112, 0.146, -0.172)], 0.031, 1, lift=0.006)
    sweep(FRINGE, 0.035, 2)
    sweep([(0.140, 0.250, -0.085), (0.150, 0.215, -0.135), (0.122, 0.160, -0.172), (0.092, 0.105, -0.184), (0.100, 0.055, -0.176), (0.122, 0.036, -0.158), (0.136, 0.056, -0.146)], 0.027, 0, 12, True)
    sweep([(0.150, 0.250, 0.110), (0.194, 0.216, 0.090), (0.180, 0.186, 0.122), (0.142, 0.160, 0.156), (0.092, 0.156, 0.190), (0.066, 0.184, 0.200)], 0.027, 1)
    sweep([(0.196, 0.236, 0.030), (0.214, 0.208, 0.054), (0.194, 0.182, 0.094), (0.158, 0.158, 0.130), (0.138, 0.128, 0.152)], 0.021, 2)
    sweep([(0.020, 0.338, 0.070), (0.100, 0.326, 0.066), (0.146, 0.292, 0.092), (0.136, 0.250, 0.138), (0.084, 0.214, 0.182)], 0.027)
    sweep([(-0.010, 0.330, 0.096), (0.064, 0.314, 0.112), (0.100, 0.278, 0.140), (0.084, 0.232, 0.172), (0.034, 0.196, 0.196)], 0.028, 1, lift=0.004)
    # A lock beside her left cheek fills the hollow behind the long roll.
    sweep([(0.168, 0.205, -0.098), (0.150, 0.150, -0.138), (0.132, 0.090, -0.150), (0.122, 0.040, -0.146), (0.134, 0.014, -0.136)], 0.025, 1, 8)
    # Waves combed up from under the curls to the bun.
    for i, (a0, a1, bow) in enumerate(((66, 94, 8), (96, 120, -8), (130, 156, 8), (-54, -88, -8), (-86, -116, 8), (-122, -152, -8))):
        k = np.linspace(0, 1, 6)
        p, out = on_hair(a0 + (a1 - a0) * k + bow * np.sin(k * 2 * np.pi), 0.110 + 0.208 * np.sin(k * np.pi / 2), 0.004 + 0.014 * np.sin(np.pi * k))
        strand(g, p, 0.038, out, ends=(0.6, 0.6), paint=i % 2)

    g.both(lambda side: [coil(g, side, *row, seed=i, closed=row[7] > 0.26) for i, row in enumerate(COILS)])
    # One long tail curls up behind her right shoulder.
    strand(g, spline([(-0.120, 0.010, 0.120), (-0.128, -0.045, 0.140), (-0.120, -0.066, 0.176), (-0.108, -0.045, 0.206), (-0.106, -0.008, 0.212)], 12), 0.016, high=0.9, ends=(0.8, 0.1), closed=True)
    # The zigzag stitched along the lowest roll of the fringe, and the crossed grips.
    m = 12
    p = spline(FRINGE, 41)[np.round(np.linspace(0.2, 0.875, m) * 40).astype(int)]
    p = p + unit(p - [HAIR_U, HAIR_V, 0]) * 0.0225 + np.column_stack([np.zeros(m), 0.0055 * (-1.0) ** np.arange(m) - 0.003, np.zeros(m)])
    g.grid("grip", from_head(np.array([p - [0, 0.0024, 0], p + [0, 0.0024, 0]])), rigid("head"), closed=False, out=np.tile(from_head([HAIR_U, HAIR_V, 0]), (2 * m, 1)))
    for a, b in (((0.128, 0.215, 0.150), (0.098, 0.190, 0.178)), ((0.090, 0.214, 0.172), (0.126, 0.188, 0.166)), ((0.168, 0.196, 0.128), (0.148, 0.172, 0.146))):
        g.grid("grip", from_head(np.array(tube([(*a, 0.0032, 0.0032), (*b, 0.0032, 0.0032)], 3, up=(0.4, 0, 1)))), rigid("head"), caps=(True, True))


# ---------------------------------------------------------------- clothes
SLEEVE = [(-0.004, 0.994, 0.066, 0.038, 0.064), (-0.004, 0.978, 0.112, 0.050, 0.081), (0.002, 0.957, 0.156, 0.056, 0.089), (0.010, 0.927, 0.194, 0.064, 0.094), (0.016, 0.897, 0.216, 0.072, 0.099), (0.020, 0.868, 0.230, 0.078, 0.102), (0.023, 0.846, 0.237, 0.071, 0.093)]


def sleeve(g, base=body.sleeve):
    """The donor's sleeve along a path that slopes from the neck."""
    plain = body.tube
    body.tube = lambda path, *a, **k: plain(SLEEVE if g.lod == 0 else [SLEEVE[i] for i in ((1, 3, 6) if g.lod == 1 else (2, 6))], *a, **k)
    try:
        base(g)
    finally:
        body.tube = plain
    # The inside turns with the arm, or the wall of a raised sleeve cuts through it.
    for i, part in enumerate(g.part):
        if part == "cuff" and dict(g.w[i]).get("torso", 0) > 0.12:
            g.w[i] = between("torso", "arm" + body.side_of(g.v[i][2]), 0.88)


def wound(g, at, way, r, hold, tip=0.35, base=body.wound):
    """The donor's raw ends, larger where cloth or skin leaves the room."""
    (name, _), *more = hold
    if name == "torso":
        r, tip = 0.036, 0.5
    elif name.startswith("arm"):
        r = 0.027
    elif name.startswith("foreArm"):
        # It gives way with the wrist, or it would stand out of the bent hand of a crawler.
        at, r, tip, hold = at - way * 0.001, 0.0212 if name.endswith("R") else 0.0165, 0.6, between(name, "hand" + name[-1], 0.35)
    elif name == "hip":
        # The seat and the skirt fold up to the joint when the leg goes: this raw end stays below them and fills the gap.
        side, a = np.sign(at[2]), np.arange(10) * np.pi / 5
        rim = np.column_stack([np.cos(a), np.sin(a)])
        ring = lambda k, y: np.column_stack([0.024 + 0.099 * k * rim[:, 0], np.full(10, y) + 0.006 * np.sin(a * 3), side * 0.083 + 0.071 * k * rim[:, 1]])
        points = np.vstack([ring(1.0, 0.634), ring(0.62, 0.604), [[0.026, 0.588, side * 0.082]]])
        faces = [f for i in range(10) for j in ((i + 1) % 10,) for f in ((i, j, 10 + j), (i, 10 + j, 10 + i), (10 + i, 10 + j, 20))]
        g.add("wound", points, faces, between("hip", "leg" + body.side_of(side), 0.22), np.vstack([rim, rim * 0.62, [[0, 0]]]), out=[0.026, 0.70, side * 0.082])
        return
    base(g, at, way, r, hold, tip)


def shirt_fold(t, y):
    """Fuller, slower folds than the donor's, sagging into the bloused hem."""
    return 0.021 * np.sin(t * 4 + y * 30 + 0.8) * step(0.90, 0.75, y) * step(0.632, 0.664, y) + 0.005 * np.sin(t * 6 - y * 24) * step(1.0, 0.9, y)


def swag(t, y, base=body.swag):
    """Soft rolls in place of her sharp creases."""
    roll, deep = base(t, y)
    return roll * 0.55, deep * 0.62


def arms(g, base=body.arms):
    """Her wrists bend over a longer stretch: on all fours the palm lies at a right angle to the arm."""
    first = len(g.v)
    base(g)
    if g.lod:
        return
    for i in range(first, len(g.v)):
        side = body.side_of(g.v[i][2])
        elbow, wrist = J["foreArm" + side], J["hand" + side]
        fore = unit(wrist - elbow)
        if g.part[i] == "arm" and (g.v[i] - elbow) @ fore > 0.075:
            g.w[i] = between("foreArm" + side, "hand" + side, step(-0.048, 0.030, (g.v[i] - wrist) @ fore))


def legs(g, base=body.legs):
    base(g)
    if g.lod:
        return
    # The seat of her shorts joins the thighs, for when she lies with her feet to the camera.
    t = np.arange(8) * np.pi / 4
    ring = lambda y, w, d: np.column_stack([0.020 + d * np.cos(t), np.full(8, y), w * np.sin(t)])

    def hold(points):
        rows = []
        for p in points:
            low, right = 0.62 * float(step(0.70, 0.60, p[1])), float(step(-0.07, 0.07, p[2]))
            rows.append([(n, round(w, 4)) for n, w in (("hip", 1 - low), ("legR", low * right), ("legL", low * (1 - right))) if w > 1e-3])
        return rows

    g.grid("seat", [ring(0.690, 0.134, 0.110), ring(0.605, 0.158, 0.114), ring(0.535, 0.100, 0.074)], hold, caps=(False, True), out=[0.02, 0.63, 0])


body.arms = arms
body.head, body.hair, body.bun_at, body.sleeve, body.legs, body.wound, body.shirt_fold, body.swag = head, hair, bun_at, sleeve, legs, wound, shirt_fold, swag


def skirt_weights(points):
    """The donor's cloth, but over each thigh it keeps to that thigh and only between them it sinks (motion/apron.ts)."""
    rows = []
    for row, p in zip(body.thigh_weights(points, 1.0, 0.185), points):
        front = float(step(-0.02, 0.15, p[0]))
        hang = 0.30 * float(step(0.46, 0.31, p[1])) * (1 - front)
        lap = 0.45 * front * float(step(0.58, 0.33, p[1])) * (1 - 0.40 * float(step(0.02, 0.13, abs(p[2]))))
        rows.append([(n, round(w * (1 - lap), 4)) for name, k in row for n, w in (((name, k),) if name == "hip" else ((name, k * (1 - hang)), ("shin" + name[-1], k * hang))) if w > 1e-3] + ([("backpackSocket", round(lap, 4))] if lap > 1e-3 else []))
    return rows


body.skirt_weights = skirt_weights

# ---------------------------------------------------------------- paint
paint.GAIN |= {"seat": 0.3, "hair": 1.25}
paint.FAMILY |= {"seat": "none"}


def knit(p, u, v, seed=0):
    """Worn cream jersey in fine ribs, even in tone: the folds alone shade it."""
    noise = paint.noise
    c = np.array([0.665, 0.602, 0.520]) * (1 + 0.05 * noise(p, 7, 43 + seed) + 0.12 * noise(p, 130, 45 + seed))[:, None]
    rib = np.sin(u * 2 * np.pi / 0.0150)
    return c * (1 + 0.085 * rib + 0.045 * np.sign(rib) * np.sin(v * 2 * np.pi / 0.0130))[:, None]


def dress_paint(target, where, normal, kind, local, base=paint.dress_paint):
    # The donor paints her folds as deep as she models them; on this softer cloth they would read as stains.
    fold, creases = body.shirt_fold, body.swag
    body.shirt_fold, body.swag = lambda t, y: 0.45 * fold(t, y), lambda t, y: (creases(t, y)[0], 0.45 * creases(t, y)[1])
    try:
        out = base(target, where, normal, kind, local)
    finally:
        body.shirt_fold, body.swag = fold, creases
    noise = paint.noise
    out[kind == "seat"] = SHORTS
    # Sleeve: a hem turned over twice, with its shadow above.
    rows = np.flatnonzero(kind == "sleeve")
    along = local[rows, 1]
    c = out[rows]
    c *= (1 - 0.34 * np.exp(-(((along - 0.735) / 0.012) ** 2)) + 0.10 * step(0.75, 0.78, along) * step(0.90, 0.86, along) - 0.25 * np.exp(-(((along - 0.13) / 0.014) ** 2)))[:, None]
    out[rows] = c
    # Shirt: the shoulder seam and the turned-over hem.
    rows = np.flatnonzero(kind == "shirt")
    p, n = where[rows], normal[rows]
    turn = np.arctan2(p[:, 2], p[:, 0] - 0.02)
    drop = p[:, 1] - body.droop(turn)
    c = out[rows]
    c *= (1 - 0.30 * np.exp(-(((drop - 0.684) / 0.0040) ** 2)) + 0.07 * step(0.684, 0.676, drop) * step(0.645, 0.655, drop))[:, None]
    armhole = np.abs(p[:, 2]) - 0.128 - 0.10 * (1.03 - p[:, 1])
    # Her sleeve is set further out: its own first ring carries the seam, not the chest.
    c /= (1 - 0.34 * np.where((p[:, 1] > 0.885) & (np.abs(n[:, 2]) < 0.93), np.exp(-((armhole / 0.0022) ** 2)), 0))[:, None]
    out[rows] = c
    # Skirt: greyer wool, a dusty red gore, and loose threads at the edge instead of a stitched line.
    rows = np.flatnonzero(kind == "skirt")
    p = where[rows]
    turn = np.arctan2(p[:, 2], p[:, 0] - 0.024)
    c = out[rows]
    red = step(0.10, 0.18, c[:, 0] - c[:, 1])
    grey = (c @ paint.LUMA)[:, None]
    c += (grey * [1.05, 1.0, 0.93] - c) * (0.55 * (1 - red))[:, None]
    worn = red * step(0.10, 0.34, noise(p, 16, 71) + 0.5 * noise(p, 44, 72))
    paint.mix(c, [0.56, 0.30, 0.27], worn * 0.55)
    hem = p[:, 1] - 0.306
    thread = np.sin(turn * 95 + 4 * np.sin(turn * 13) + 5 * noise(p, 20, 73))
    long = 0.012 + 0.009 * np.sin(turn * 41 + 2 * np.sin(turn * 9))
    loose = step(long, long * 0.6, hem)
    paint.mix(c, [0.16, 0.13, 0.11], loose * step(0.1, -0.5, thread) * 0.75)
    paint.mix(c, np.array([0.70, 0.60, 0.47]), loose * step(0.0, 0.5, thread) * 0.85)
    out[rows] = c
    # Lighter inside, so an open skirt is cloth and no hole.
    out[kind == "lining"] *= 1.25
    out[kind == "cuff"] *= 1.3
    return out


def hair_paint(target, h, local, kind, normal, base=paint.hair_paint):
    c = base(target, h, local, kind, normal)
    # Each roll parts into fine locks: dark partings, bright backs.
    rows = np.flatnonzero(kind == "lock")
    around, t, seed = local[rows, 0] % 10, local[rows, 1], np.floor(local[rows, 0] / 10)
    around = np.where(around > 1, (around - 1) / 0.4, around)
    lane = around * 4.0 + 0.45 * np.sin(t * 7 + seed * 1.9) + seed * 0.31
    ridge = np.abs(np.sin(np.pi * lane))
    tone = 0.80 + 0.13 * np.sin(np.floor(lane) * 2.4 + seed)
    c[rows] *= (tone + 0.56 * step(0.45, 0.97, ridge) - 0.42 * step(0.36, 0.06, ridge))[:, None]
    # Many of her rings turn their inside out: it is hair in the light, not a dark lining.
    c[(kind == "lock") & (local[:, 0] % 10 > 1)] *= 1.22
    rows = np.flatnonzero(kind == "hair")
    turn, k = local[rows].T
    ridge = np.abs(np.sin(turn * 17 + 9 * k + 0.6 * np.sin(turn * 5)))
    c[rows] *= (0.86 + 0.24 * step(0.35, 0.95, ridge) - 0.26 * step(0.32, 0.05, ridge))[:, None]
    return c


def turned(colour, where, kind, base=paint.turned):
    """In her turned picture the whole skirt is the red of the gore; only the bleached patches stay."""
    sick, eyes = base(colour, where, kind)
    rows = np.flatnonzero(kind == "skirt")
    p, own = where[rows], colour[rows]
    grey = own @ paint.LUMA
    pale = step(0.36, 0.44, grey) * step(0.16, 0.10, own[:, 0] - own[:, 1])
    shade = np.clip(grey / max(np.median(grey), 1e-3), 0.55, 1.7)[:, None] ** 0.7
    c = np.array([0.50, 0.085, 0.085]) * shade * (1 + 0.22 * paint.noise(p, 26, 81) + 0.18 * paint.noise(p, 80, 82))[:, None]
    c += (own * [0.92, 0.86, 0.80] - c) * pale[:, None]
    paint.mix(c, [0.200, 0.110, 0.080], 0.60 * step(0.20, 0.46, paint.noise(p, 11, 126) + 0.55 * paint.noise(p, 31, 127)))
    paint.mix(c, [0.16, 0.06, 0.05], 0.45 * step(0.40, 0.31, p[:, 1]))
    sick[rows] = c
    rows = np.flatnonzero(kind == "lining")
    sick[rows] = colour[rows] * [1.00, 0.46, 0.43]
    return sick, eyes


def near_tier(b, uv, base=paint.near_tier):
    used, where, normal, kind, calm, fear, plain = base(b, uv)
    # The legs of her shorts end under the skirt.
    rows = (kind == "leg") & (where[:, 1] > 0.470)
    for c in (calm, fear):
        c[rows] = paint.grade(SHORTS * (1 + 0.2 * paint.noise(where[rows], 60, 61))[:, None] * np.where(where[rows, 1] < 0.478, 1.5, 1.0)[:, None])
    kind = np.where(rows, "seat", kind)
    # The raw hip: muscle in bundles round a small bone, darker towards the torn edge.
    rows = (kind == "wound") & (where[:, 1] > 0.57) & (where[:, 1] < 0.66) & (np.abs(where[:, 2]) < 0.16)
    p = where[rows]
    x, z = (p[:, 0] - 0.034) / 0.092, (np.abs(p[:, 2]) - 0.076) / 0.066
    far, way = np.hypot(x, z), np.arctan2(z, x)
    flesh = np.array([0.46, 0.055, 0.050]) * (1 + 0.30 * np.sin(way * 9 + 3 * np.sin(far * 7)) * step(0.25, 0.5, far) + 0.8 * paint.noise(p, 45, 91))[:, None]
    paint.mix(flesh, [0.66, 0.30, 0.22], 0.55 * step(0.12, 0.34, paint.noise(p, 70, 92)))
    paint.mix(flesh, [0.20, 0.012, 0.014], step(0.62, 0.98, far) * 0.8)
    paint.mix(flesh, [0.20, 0.015, 0.015], step(0.30, 0.22, far) * 0.8)
    paint.mix(flesh, [0.74, 0.62, 0.47], step(0.21, 0.17, far + 0.10 * paint.noise(p, 60, 93)))
    for c in (calm, fear):
        c[rows] = paint.grade(np.clip(flesh, 0, 1))
    return used, where, normal, kind, calm, fear, np.where(rows, "none", plain)


def far_tier(b, uv, near, base=paint.far_tier):
    """Rolled curls are painted where they are no longer modelled: rings in staggered rows, dark between them."""
    used, where, normal, kind, calm, fear, plain = base(b, uv, near)
    rows = np.flatnonzero(np.isin(kind, ("hair", "lock")))
    q = to_head(where[rows])
    x, y = np.arctan2(q[:, 2], q[:, 0] - HAIR_U) / 0.40, q[:, 1] / 0.072
    x = x + 0.5 * (np.floor(y) % 2)
    a, c = (x % 1 - 0.5) * 2, (y % 1 - 0.5) * 2
    far = np.hypot(a, c)
    ring = np.cos(2 * np.pi * far * 1.15 - np.arctan2(c, a))
    curly = step(0.285, 0.230, q[:, 1]) * step(0.15, 0.08, q[:, 0])
    shade = 1 + curly * (0.24 * ring - 0.34 * step(0.85, 1.25, far) + 0.10)
    for out in (calm, fear):
        out[rows] *= shade[:, None]
    return used, where, normal, kind, calm, fear, plain


# The size of the map she has always had.
paint.MID = [(640, 432), *paint.MID[1:]]
paint.QUALITY = paint.QUALITY | {"mid": 58}
paint.dress_paint, paint.hair_paint, paint.knit, paint.turned = dress_paint, hair_paint, knit, turned


def owner_of(row, part):
    """The joint a point leaves with when a limb is cut: the skirt stays with thigh and hip, the neck goes with the head."""
    if part in ("neck", "seat"):
        return {"neck": "head", "seat": "hip"}[part]
    cloth = part in ("skirt", "lining")
    w = {n: k for n, k in row if not cloth or not n.startswith(("shin", "backpack"))}
    return "hip" if cloth and w.get("hip", 0) > 0.05 else max(w, key=w.get)


def main():
    near = None
    for lod in range(3):
        b = body.sculpt(lod)
        names, count = np.unique(b.part[b.f[:, 0]], return_counts=True)
        print(lod, len(b.f), dict(zip(names.tolist(), count.tolist())))
        if "--shape" in sys.argv:
            continue
        uv = paint.unwrap(b, paint.SIZE[lod])
        done = near_tier(b, uv) if lod == 0 else far_tier(b, uv, near)
        near = near or done
        used, where, _, kind, calm, fear, _ = done
        paint.tiers(paint.WEB / f"skin.civilian-adult-f.lod{lod}.webp", lod, used, where, kind, calm, fear)
        flat = [(i, body.NAMES.index(name), w) for i, row in enumerate(b.w) for name, w in row]
        owner = [body.NAMES.index(owner_of(row, part)) for row, part in zip(b.w, b.part)]
        np.savez(paint.CACHE / f"civilian-adult-f.lod{lod}.npz", owner=owner, v=b.v, f=b.f, uv=(uv * [0.5, -1] + [0, 1]).reshape(-1, 2), w=np.array(flat), role=b.role, n=b.n)


if __name__ == "__main__":
    main()
