"""The Grove woman in the cat shirt, on the body of civilian-woman-a: only what differs from her is modelled and painted here.

    sh tools/blender/figures/reuse/stage.sh civilian-adult-f civilian-woman-a

Both share one target picture and one rig. The game draws them as each other's twin in a crowd, so this one has a loose low
bun, a wide round mass of big loops that ends at her chin, fuller cheeks and sleeves that slope from the neck.
"""

from pathlib import Path
import sys

import numpy as np

ROOT = Path(__file__).resolve().parents[2]
sys.path[:0] = [str(ROOT / "assets/skin.civilian-woman-a"), str(ROOT / "tools/blender/figures")]
import outfit  # noqa: E402
import paint  # noqa: E402
import sculpt as body  # noqa: E402
from sculpt import to_head, HAIR_U, HAIR_V, J, between, from_head, rigid, spline, step, tube, unit  # noqa: E402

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


# ---------------------------------------------------------------- hair: a wide round mass that ends at the chin
body.rim_v = lambda turn: np.interp(np.degrees(np.abs((turn + np.pi) % (2 * np.pi) - np.pi)), [0, 25, 42, 56, 72, 95, 140, 180], [0.200, 0.192, 0.172, 0.130, 0.046, 0.020, 0.020, 0.022])


def swell(turn, p):
    """Full at the cheeks and the back of the head."""
    c, s = np.cos(turn), np.sin(turn)
    out = 0.034 * step(0.72, 0.10, c) * np.exp(-(((p[..., 1] - 0.115) / 0.095) ** 2))
    return p + np.stack([c * out, 0 * out, s * out], -1)


def shell_at(turn, k, off=0.0, base=body.shell_at):
    return swell(turn, base(turn, k, off))


def on_hair(turn, v, off=0.0, base=body.on_hair):
    p, out = base(turn, v, off)
    return swell(np.radians(np.asarray(turn, float)), p), out


body.shell_at, body.on_hair = shell_at, on_hair

BUN, BUN_R = np.array([-0.022, 0.310, 0.010]), np.array([0.112, 0.074, 0.124])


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
    n[:, 3:] = unit(n[:, 3:] + 2.00 * away[:, None])
    g.n[first:] = n.reshape(-1, 3).tolist()


def coil(g, a, v0, v1, width, off, hook, way, flick, bow, seed, closed=True, steps=3, arc=6):
    """A strand that falls in one soft bow and rolls up at its tip."""
    t = np.linspace(0, 1, steps + 1)
    wind = 275 if flick >= 0.4 else 250
    p, out = on_hair(np.full(steps + 1, float(a)), v0 + (v1 - v0) * t, off[0] + (off[1] - off[0]) * step(0, 0.8, t) - 0.034 * (1 - step(0, 0.3, t)))
    across = np.array([-np.sin(np.radians(a)), 0, np.cos(np.radians(a))]) * way
    p = p - across * (bow * np.sin(np.pi * t))[:, None]
    d = unit(p[-1] - p[-2])
    lean = across * (1 - flick) + out[-1] * flick
    r = unit(lean - d * (d @ lean))
    q = np.radians(np.linspace(0, wind, arc + 1))[1:, None]
    size = hook * np.linspace(1, 0.55, arc)[:, None]
    p = np.vstack([p, p[-1] + r * hook - r * np.cos(q) * size + d * np.sin(q) * size + out[-1] * 0.005 * q * (1 - flick)])
    out = np.vstack([out, np.repeat(out[-1:], arc, 0) if flick < 0.3 else r * np.cos(q) - d * np.sin(q)])
    # It thins evenly into the ring, so its tip is a point and no cut end.
    thin = np.interp(np.linspace(0, 1, len(p)), [0, 0.45, 0.80, 1], [1, 1, 0.78, 0.45])
    strand(g, p, width * thin, out, 0.95, ends=(0.15, 0.06), closed=closed, paint=seed % 3)


def curls():
    """Big loops in four staggered rows from the bun to the nape, each row over the roots of the next. No two sides alike:
    bearing, top, foot, half width, distance at the top and the foot, ring, way it rolls, share that rolls outward, bow."""
    rng = np.random.default_rng(11)
    # In front of her right ear and over it, against the bare cheek.
    out = [(59, 0.150, 0.066, 0.027, (0.004, 0.020), 0.034, 1, 0.12, 0.014), (76, 0.140, 0.052, 0.031, (0.004, 0.030), 0.037, 1, 0.12, 0.016), (95, 0.128, 0.056, 0.030, (0.004, 0.026), 0.036, -1, 0.12, 0.014)]
    #            from, to, how many, top, drop, distance at the foot
    for row, (a0, a1, n, top, drop, lift) in enumerate(((116, 252, 7, 0.128, 0.070, 0.016), (68, 294, 8, 0.196, 0.078, 0.024), (76, 284, 6, 0.250, 0.080, 0.028), (90, 270, 5, 0.300, 0.076, 0.026))):
        for i, a in enumerate(np.linspace(a0, a1, n)):
            side = min(a, 360 - a)
            a, v = a + rng.uniform(-4, 4), top + rng.uniform(-0.010, 0.010)
            fall = drop * rng.uniform(0.82, 1.18)
            # Those that stand against the sky from the front or the side roll outward.
            flick = 0.42 if (i + row) % 3 == 0 and side > 72 else 0.12
            out.append((a, v, v - fall, rng.uniform(0.0235, 0.0300), (0.004, lift + rng.uniform(-0.003, 0.006)), rng.uniform(0.029, 0.038), 1 if (i + row) % 2 else -1, flick, rng.uniform(0.010, 0.019)))
    return out


FRINGE = [(0.108, 0.276, 0.120), (0.178, 0.256, 0.070), (0.212, 0.234, 0.012), (0.212, 0.215, -0.040), (0.190, 0.200, -0.085)]


def far_hair(g):
    """One mass with a scalloped outline, as the curls draw it from afar, and the loose bun."""
    n = 13 if g.lod == 1 else 11
    t = (np.arange(n) + 0.5) * 2 * np.pi / n
    back = step(0.65, 0.25, np.cos(t))
    odd = np.arange(n) % 2
    rows = []
    for i, (k, off) in enumerate(((0, 0.004), (0.22, 0.030), (0.50, 0.026), (0.76, 0.014)) if g.lod == 1 else ((0, 0.006), (0.32, 0.028), (0.74, 0.018))):
        lump = (0.016 if g.lod == 1 else 0.006) * ((odd + i) % 2) * (0.35 + 0.65 * back)
        rows.append(shell_at(t, np.full(n, k), off + lump))
    rows[0][:, 1] += -back * (0.005 if g.lod == 1 else 0.003) * odd
    g.grid("hair", from_head(rows), rigid("head"), caps=(False, True), out=from_head([HAIR_U, HAIR_V, 0]))
    m = 5
    a = np.arange(m) * 2 * np.pi / m
    g.grid("bun", from_head([bun_at(a + 0.5 * i, e, 1.12) for i, e in enumerate((-0.6, 0.30, 1.12))]), rigid("head"), caps=(False, True), out=from_head(BUN))
    if g.lod == 1:
        for side in (-1, 1):
            for i, (turn, v0, v1) in enumerate(((66, 0.16, 0.040), (112, 0.17, 0.040))):
                body.curl(g, turn, v0, v1, 0.034, side, sway=0.026, waves=0.7, phase=i * 2.0, off=(0.018, 0.044), steps=4, arc=0)


# How much of its depth behind and of its width the hair keeps.
NARROW = 0.92, 0.86


def hair(g):
    first = len(g.v)
    all_hair(g)
    for i in range(first, len(g.v)):
        u, v, z = to_head(np.array(g.v[i]))
        # The whole mass is drawn in at the sides and behind.
        u, z = u if u > 0 else u * NARROW[0], z * NARROW[1]
        g.v[i] = from_head([u, v, z]).tolist()
        # What falls on her nape and shoulders gives way with them, or its ends pierce the shirt when she throws her head back.
        if g.part[i] != "grip":
            # At her left, away from the long tail, it stays with the head: on all fours a tip left behind on the shoulder showed as a loose piece.
            g.w[i] = between("head", "torso", 0.76 * step(-0.09, -0.02, z) * step(0.115, -0.035, v) * step(0.09, 0.0, u))


def all_hair(g):
    if g.lod:
        far_hair(g)
        return
    n = 18
    t = np.arange(n) * 2 * np.pi / n
    ks = (0, 0.20, 0.45, 0.70, 0.92)
    rows = [shell_at(t, np.zeros(n), -0.040) + [0, 0.012, 0]] + [shell_at(t, np.full(n, k), 0.010 * (k > 0)) for k in ks]
    g.grid("hair", from_head(rows), rigid("head"), caps=(False, True), out=from_head([HAIR_U, HAIR_V, 0]), local=np.column_stack([np.tile(t, len(rows)), np.repeat([-0.1, *ks], n)]))
    behind = t[np.cos(t) < 0.25]
    g.grid("under", from_head([shell_at(behind, np.zeros(len(behind)), -0.012)]), rigid("head"), caps=(True, False), out=from_head([0.0, 0.40, 0]))
    a = np.arange(10) * np.pi / 5
    g.grid("bun", from_head([bun_at(a, e, 1.15) for e in (-0.5, 0.15, 0.70, 1.20)]), rigid("head"), caps=(False, True), out=from_head(BUN))
    # Strands winding loosely up round the bun, their tips tucked in at the top; lit from above like the mass below.
    for i, (a0, long, w) in enumerate(((0, 175, 0.032), (52, 130, 0.028), (104, 185, 0.032), (156, 125, 0.029), (208, 180, 0.032), (260, 130, 0.028), (312, 150, 0.030))):
        k = np.linspace(0, 1, 7)
        lift = 1.04 + 0.03 * np.sin(np.pi * k) * (i % 2) - 0.16 * step(0.70, 1.0, k) - 0.10 * step(0.2, 0.0, k)
        strand(g, bun_at(np.radians(a0 + long * k), -0.80 + 2.15 * k ** (0.75 if i % 2 else 1.0), lift), w, core=BUN - [0, 0.07, 0], high=0.80, ends=(0.5, 0.12), paint=i % 3)
    # Two more cross over its crown, so it is round on top.
    for i, (a0, tip) in enumerate(((25, 1.14), (118, 1.18))):
        k = np.linspace(0.18, np.pi - 0.18, 7)
        over = bun_at(np.radians(a0 + 24 * np.sin(k)), k, tip - 0.15 * np.abs(np.cos(k)) ** 2)
        strand(g, over, 0.034, core=BUN, high=0.80, ends=(0.12, 0.10), paint=i)

    # Loops that slipped out of the bun stand open against the sky.
    for i, (a, up, ring, lean, w) in enumerate(((150, 0.75, 0.036, 0.5, 0.017), (75, 0.55, 0.032, -0.6, 0.015), (215, 0.45, 0.034, 0.3, 0.016))):
        foot = bun_at(np.radians(a), np.array(up), 1.06)
        out = unit(foot - BUN)
        along = unit(np.cross(out, [np.sin(lean), np.cos(lean), 0.3]))
        q = np.radians(np.linspace(-165, 150, 9))[:, None]
        way = np.cos(q) * out + np.sin(q) * along
        strand(g, foot + out * ring * 0.72 + way * ring * np.linspace(1.0, 0.8, 9)[:, None] + np.cross(out, along) * np.linspace(-0.010, 0.012, 9)[:, None], w, way, 0.6, ends=(0.6, 0.3), closed=True, paint=i % 3)

    def sweep(pts, w, seed=0, steps=8, closed=False, lift=0.0):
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
    for i, row in enumerate(curls()):
        coil(g, *row, seed=i, closed=row[7] > 0.26 or min(row[0], 360 - row[0]) < 106)
    # One long tail curls up behind her right shoulder.
    strand(g, spline([(-0.120, 0.085, 0.130), (-0.146, 0.030, 0.156), (-0.148, 0.000, 0.190), (-0.136, 0.012, 0.226), (-0.128, 0.046, 0.236)], 8), 0.016, high=0.9, ends=(0.8, 0.1), closed=True)
    # The zigzag stitched along the lowest roll of the fringe, and the crossed grips.
    m = 12
    p = spline(FRINGE, 41)[np.round(np.linspace(0.2, 0.875, m) * 40).astype(int)]
    p = p + unit(p - [HAIR_U, HAIR_V, 0]) * 0.0225 + np.column_stack([np.zeros(m), 0.0055 * (-1.0) ** np.arange(m) - 0.003, np.zeros(m)])
    g.grid("grip", from_head(np.array([p - [0, 0.0024, 0], p + [0, 0.0024, 0]])), rigid("head"), closed=False, out=np.tile(from_head([HAIR_U, HAIR_V, 0]), (2 * m, 1)))
    for a, b in (((0.128, 0.215, 0.150), (0.098, 0.190, 0.178)), ((0.090, 0.214, 0.172), (0.126, 0.188, 0.166)), ((0.168, 0.196, 0.128), (0.148, 0.172, 0.146))):
        a, b = (p + unit(np.array(p) - [HAIR_U, HAIR_V, 0]) * 0.016 for p in (a, b))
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


# Bagged further out over a tighter waist.
body.TRUNK = [
    (0.632, 0.150, 0.152, -0.122), (0.636, 0.200, 0.211, -0.162), (0.660, 0.224, 0.240, -0.183), (0.706, 0.226, 0.238, -0.181), (0.780, 0.199, 0.202, -0.157), (0.860, 0.175, 0.167, -0.134),
    *body.TRUNK[6:],
]


def shirt_fold(t, y):
    """Fuller, slower folds than the donor's, sagging into the bloused hem."""
    return (0.016 * np.sin(t * 4 + y * 30 + 0.8) + 0.010 * np.sin(t * 7 - y * 22)) * step(0.90, 0.75, y) * step(0.632, 0.664, y) + 0.005 * np.sin(t * 6 - y * 24) * step(1.0, 0.9, y)


def swag(t, y, base=body.swag):
    """Soft rolls in place of her sharp creases."""
    roll, deep = base(t, y)
    return roll * 0.80, deep * 0.80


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

    g.grid("seat", [ring(0.690, 0.134, 0.096), ring(0.605, 0.158, 0.078), ring(0.535, 0.100, 0.074)], hold, caps=(False, True), out=[0.02, 0.63, 0])


body.arms = arms
body.head, body.hair, body.bun_at, body.sleeve, body.legs, body.wound, body.shirt_fold, body.swag = head, hair, bun_at, sleeve, legs, wound, shirt_fold, swag


# What her shins bear of the hem at the sides and behind, and how much less than in front at its outer corners: with more of it the
# side of the skirt is drawn into a point when she kneels, with less it leaves her knee when she sits.
BEHIND, CORNER = 0.24, 0.42


def skirt_weights(points):
    """The donor's cloth, but nearly half of its front hem hangs on the joint between her thighs, which lays it over her knees
    (motion/apron.ts, drapeSolver). At the sides and behind, the hem bends with her shins, so it falls over a raised knee."""
    rows = []
    for row, p in zip(body.thigh_weights(points, 1.0, 0.160), points):
        front, wide = float(step(-0.02, 0.15, p[0])), float(step(0.02, 0.11, abs(p[2])))
        w = dict(row)
        lap = front * float(step(0.66, 0.40, p[1])) * (0.50 - 0.16 * wide - 0.20 * float(step(0.10, 0.20, abs(p[2]))))
        w = {n: k if n == "hip" else k * (1 - lap) for n, k in w.items()}
        lap *= 1 - w.get("hip", 0)
        side = body.side_of(p[2])
        if "leg" + side in w and "hip" not in w:
            hang = w["leg" + side] * float(step(0.46, 0.31, p[1])) * (BEHIND * (1 - front) + 0.52 * front * float(step(0.0, 0.10, abs(p[2])) - CORNER * step(0.11, 0.20, abs(p[2]))))
            w["leg" + side] -= hang
            w["shin" + side] = hang
        w["backpackSocket"] = lap
        w = {n: k for n, k in w.items() if k > 1e-3}
        assert len(w) <= 4, w
        rows.append([(n, round(k, 4)) for n, k in w.items()])
    return rows


def skirt_at(turn, y, off=0.0, base=body.skirt_at):
    """Her folds are shallower in front, where they lie on her lap and stride."""
    p = base(turn, y, off)
    return p + (outfit.skirt_plain(turn, y, off) - p) * (0.55 * step(0.2, 0.8, np.cos(turn)))[:, None]


def skirt(g, base=body.skirt):
    """An even edge, as the threads are painted. The lining hangs from it."""
    first = len(g.v)
    base(g)
    if g.lod:
        return
    lining = g.part.index("lining", first)
    for i in (*range(first, first + 32), *range(lining, lining + 16)):
        x, y, z = g.v[i]
        g.v[i] = (x, 0.306 + 0.35 * (y - 0.306), z)


body.skirt_weights, body.skirt_at, body.skirt = skirt_weights, skirt_at, skirt

# ---------------------------------------------------------------- shorter clothes
# Shirt and skirt are modelled and painted at the donor's length and drawn up from below: how far, from which height, to which.
SHORTER = {"shirt": (0.046, 0.900, 0.690), "skirt": (0.036, 0.500, 0.312), "lining": (0.036, 0.500, 0.312)}


def drawn_up(part, y):
    by, top, low = SHORTER[part]
    return y + by * step(top, low, y)


def let_down(kind, where):
    """Where the paint of a place is found, on the clothes as they are modelled."""
    where, y = where.copy(), np.linspace(0.25, 1.1, 1701)
    for part in SHORTER:
        rows = kind == part
        where[rows, 1] = np.interp(where[rows, 1], drawn_up(part, y), y)
    return where


def shorten(g, part, base, hold=None):
    first = len(g.v)
    base(g)
    for i in range(first, len(g.v)):
        if g.part[i] in part:
            g.v[i] = (g.v[i][0], float(drawn_up(g.part[i], g.v[i][1])), g.v[i][2])
            if hold and g.v[i][1] < 0.52:
                g.w[i] = hold([g.v[i]])[0]


# ---------------------------------------------------------------- paint
# How dark the gathers over the shirt's hem are.
GATHER = 0.20
paint.GAIN |= {"seat": 0.3, "hair": 1.2, "lock": 2.3}
paint.FAMILY |= {"seat": "none"}


def knit(p, u, v, seed=0):
    """Worn cream jersey in fine ribs, even in tone: the folds alone shade it."""
    noise = paint.noise
    c = np.array([0.665, 0.602, 0.520]) * (1 + 0.05 * noise(p, 7, 43 + seed) + 0.12 * noise(p, 130, 45 + seed))[:, None]
    rib = np.sin(u * 2 * np.pi / 0.0150)
    return c * (1 + 0.062 * rib + 0.045 * np.sign(rib) * np.sin(v * 2 * np.pi / 0.0130))[:, None]


# Broad soft folds of the shirt, from bearing and height over the drooping hem to bearing and height: drawn in at the hips, sagging
# in front, pulled from the armpits.
FOLDS = [
    (1.15, 0.700, 0.15, 0.742), (0.25, 0.700, -0.55, 0.722), (-1.05, 0.702, -0.35, 0.765), (1.75, 0.705, 1.15, 0.775), (-1.70, 0.705, -1.25, 0.780),
    (1.20, 0.905, 0.62, 0.800), (-1.20, 0.905, -0.70, 0.810), (2.25, 0.700, 2.95, 0.752), (-2.30, 0.700, -2.95, 0.760), (1.95, 0.900, 2.50, 0.800), (-1.95, 0.900, -2.45, 0.795),
]


def folded(turn, drop):
    """How light the cloth is: each fold is a shaded groove under a lit roll, and runs out at its far end."""
    light = np.zeros(len(turn))
    for t0, y0, t1, y1 in FOLDS:
        a, d = np.array([t0 * 0.2, y0]), np.array([(t1 - t0) * 0.2, y1 - y0])
        long = np.hypot(*d)
        x = ((turn - t0 + np.pi) % (2 * np.pi) - np.pi) * 0.2
        k = (x * d[0] + (drop - y0) * d[1]) / long**2
        off = (d[0] * (drop - y0) - d[1] * x) / long * np.sign(d[0]) - 0.010 * np.sin(np.pi * np.clip(k, 0, 1))
        there = step(-0.12, 0.12, k) * step(1.10, 0.45, k)
        light += there * (0.12 * np.exp(-(((off - 0.013) / 0.010) ** 2)) - 0.22 * np.exp(-((off / np.where(off > 0, 0.0045, 0.012)) ** 2)))
    return light


def dress_paint(target, where, normal, kind, local, base=paint.dress_paint):
    # The donor paints her folds as deep as she models them; on this softer cloth they would read as stains.
    where = let_down(kind, where)
    fold, creases = body.shirt_fold, body.swag
    body.shirt_fold, body.swag = lambda t, y: 0.60 * fold(t, y), lambda t, y: (creases(t, y)[0], 0.40 * creases(t, y)[1])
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
    # Short gathers where the cloth is drawn in under the bag.
    gather = np.sin(turn * 21 + 2.2 * np.sin(turn * 4 + 1)) * step(0.750, 0.700, drop) * step(0.682, 0.692, drop)
    c *= (1 - GATHER * step(0.35, 1.0, gather) + 0.45 * GATHER * step(-0.2, -0.9, gather))[:, None]
    c *= (1 + folded(turn, drop))[:, None]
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
    # The inside is the same wool in the shade: neither a pale sheet nor a hole.
    out[kind == "lining"] = np.array([0.205, 0.186, 0.168]) * (1 + 0.25 * paint.noise(where[kind == "lining"], 60, 74))[:, None]
    out[kind == "cuff"] *= 1.3
    return out


def hair_paint(target, h, local, kind, normal, base=paint.hair_paint):
    c = base(target, h, local, kind, normal)
    hairs, deep, gold = paint.hairs, np.array([0.290, 0.118, 0.030]), np.array([1.00, 0.84, 0.46])
    honey = np.array([0.840, 0.550, 0.230])
    # A lock is one glossy roll of fine hairs: light runs across its back in bands, its edges turn into the shade.
    rows = np.flatnonzero(kind == "lock")
    around, t, seed = local[rows, 0] % 10, local[rows, 1], np.floor(local[rows, 0] / 10)
    behind = around > 1
    around = np.where(behind, (around - 1) / 0.4, around)
    rim = np.abs(around - 0.5) * 2
    fine = hairs(t * 0.10, around * 0.055 + 0.003 * np.sin(t * 6 + seed), seed)
    split = np.abs(np.sin(np.pi * (around * 2.0 + 0.5 + 0.16 * np.sin(t * 6 + seed * 1.9))))
    q = np.tile(honey * 1.06, (len(rows), 1)) * (1 + 0.62 * fine)[:, None]
    bands = sum(k * np.exp(-(((t - at - 0.025 * fine - 0.05 * (1 - rim)) / w) ** 2)) for at, w, k in ((0.24, 0.090, 0.9), (0.55, 0.075, 1.0), (0.80, 0.055, 0.8)))
    paint.mix(q, deep, 0.64 * step(0.50, 1.0, rim) + 0.45 * step(0.34, 0.04, split) * step(0.95, 0.75, t) + 0.25 * step(0.16, 0.0, t))
    # Strands wide enough to be seen on the drawn map.
    parted = np.sin(2 * np.pi * (around * 4.5 + 0.35 * np.sin(t * 5 + seed * 2.3)) + seed)
    paint.mix(q, deep, 0.36 * step(0.30, 0.95, parted) * step(1.0, 0.8, rim))
    paint.mix(q, gold, np.clip(1.0 * bands * step(0.95, 0.30, rim) * (0.75 + 0.55 * fine), 0, 1))
    paint.mix(q, deep, 0.22 * behind)
    # What frames her face looks down at the road: it is painted lighter, so it reads as the same gold as the crown.
    q *= 1 + (np.array([0.22, 0.12, 0.02]) * (step(0.02, 0.12, h[rows, 0]) * step(0.36, 0.28, h[rows, 1]))[:, None])
    q /= np.maximum(1, q.max(1, keepdims=True))
    c[rows] = q
    # Between the strands of the bun its core shows: hair in half shade, no hollow.
    core = kind == "bun"
    c[core] = np.minimum(1, c[core] * [1.30, 1.36, 1.40])
    # Below the modelled curls lie painted ones: waves in the shade, parted by dark gaps.
    rows = np.flatnonzero(kind == "hair")
    turn, k = local[rows].T
    lane = turn * 26 / (2 * np.pi) + 0.42 * np.sin(k * 17 + 1.3 * np.sin(turn * 3))
    ridge = np.abs(np.sin(np.pi * lane))
    fine = hairs(k * 0.2, lane * 0.035, 3)
    gleam = 0.5 + 0.5 * np.cos(k * 17 + 1.3 * np.sin(turn * 3) + np.floor(lane) * 2.1)
    q = np.tile(honey * 0.66, (len(rows), 1)) * (1 + 0.16 * fine)[:, None]
    paint.mix(q, deep, 0.80 * step(0.50, 0.06, ridge) + 0.25 * step(0.10, -0.04, k))
    paint.mix(q, gold, 0.42 * gleam**2 * step(0.55, 1.0, ridge))
    c[rows] = q
    return c


def turned(colour, where, kind, base=paint.turned):
    """In her turned picture the whole skirt is the red of the gore; only the bleached patches stay."""
    sick, eyes = base(colour, where, kind)
    where = let_down(kind, where)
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
    sick[rows] = colour[rows] * [0.80, 0.27, 0.25]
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
paint.QUALITY = paint.QUALITY | {"mid": 50}
paint.CRISP = 0.55
paint.dress_paint, paint.hair_paint, paint.knit, paint.turned = dress_paint, hair_paint, knit, turned


def owner_of(row, part):
    """The joint a point leaves with when a limb is cut: the skirt stays with thigh and hip, the neck goes with the head."""
    if part in ("neck", "seat", "hair", "lock", "bun", "under"):
        return "hip" if part == "seat" else "head"
    cloth = part in ("skirt", "lining")
    w = {n: k for n, k in row if not cloth or not n.startswith(("shin", "backpack", "weapon"))}
    return "hip" if cloth and w.get("hip", 0) > 0.05 else max(w, key=w.get)


def own_clothes():
    """Hers alone, not the donor's: a hem that rolls in round all the way without corners. The skirt that falls over her
    knees and the full bows are those of the woman in the cat shirt."""
    trunk_at, fold = body.trunk_at, body.shirt_fold
    body.TRUNK[:6] = [(0.632, 0.146, 0.148, -0.120), (0.640, 0.186, 0.196, -0.152), (0.672, 0.216, 0.230, -0.174), (0.718, 0.227, 0.238, -0.181), (0.780, 0.212, 0.216, -0.167), (0.860, 0.180, 0.171, -0.137)]
    body.trunk_at = lambda turn, y, off=0.0, power=0.88: trunk_at(turn, y, off, power + 0.12 * step(0.86, 0.74, np.asarray(y, float)))
    body.shirt_fold = lambda t, y: fold(t, y) * (1 - 0.65 * step(0.84, 0.76, y))
    outfit.BOW, outfit.SLIM = 1.35, (0.44, 0.32)
    outfit.wear("skirt_weights", "skirt_at", "skirt", "legs", "shoes")
    shirt, skirt = body.shirt, body.skirt
    body.shirt = lambda g: shorten(g, ("shirt",), shirt)
    body.skirt = lambda g: shorten(g, ("skirt", "lining"), skirt, body.worn)


def main():
    own_clothes()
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
