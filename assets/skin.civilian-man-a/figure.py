"""The resident in the olive polo, on the young man's body (skin.civilian-adult-m): only what differs is modelled and painted here.

    nice -n 10 ~/.venvs/3dpipeline/bin/python assets/skin.civilian-man-a/figure.py [aftermath]

Both share one rig and one target picture, and every second passer-by of this look is drawn as the other, so this one
has his own hair, broader chest and shoulders, stronger arms and freckles. With `aftermath` it writes his survivor's
look: the same man with a bandaged right forearm and dusty clothes. tools/blender/figures/reuse/stage-man.sh runs every step.
"""

from pathlib import Path
import json
import sys

import numpy as np

ROOT = Path(__file__).resolve().parents[2]
sys.path[:0] = [str(ROOT / "assets/skin.civilian-adult-m"), str(ROOT / "tools/blender/figures")]
import paint  # noqa: E402
import sculpt as body  # noqa: E402
from paint import line, mix, noise  # noqa: E402
from sculpt import J, between, from_head, on_hair, rigid, seen, side_of, step, tube, unit  # noqa: E402

AFTERMATH = "aftermath" in sys.argv[1:]
NAME = "civilian-man-a" + (".aftermath" if AFTERMATH else "")

# ---------------------------------------------------------------- shape: tables
body.TRUNK = [
    # y, half width, front, back
    (0.632, 0.166, 0.144, -0.137), (0.642, 0.171, 0.149, -0.142), (0.668, 0.170, 0.148, -0.141), (0.680, 0.163, 0.142, -0.135), (0.710, 0.164, 0.142, -0.135), (0.760, 0.150, 0.124, -0.126),
    (0.820, 0.147, 0.117, -0.124), (0.890, 0.164, 0.121, -0.132), (0.950, 0.184, 0.123, -0.138), (1.000, 0.193, 0.114, -0.134), (1.045, 0.184, 0.097, -0.121), (1.078, 0.146, 0.080, -0.102), (1.098, 0.094, 0.068, -0.083),
]

# Curls the picture shows: pixels along the curl and how far they stand off the head; half width.
body.LOCKS = [
    # the big roll over the crown and the horn that hooks round it
    ([(470, 204, 0.000), (520, 172, 0.034), (580, 170, 0.050), (606, 208, 0.054), (574, 240, 0.050), (520, 230, 0.030)], 0.056),
    ([(612, 214, 0.016), (584, 250, 0.050), (528, 256, 0.060), (478, 232, 0.056), (450, 198, 0.048), (446, 156, 0.062)], 0.043),
    # horns along the top
    ([(600, 200, -0.004), (594, 160, 0.026), (572, 124, 0.044), (532, 102, 0.062)], 0.040),
    ([(544, 192, -0.004), (530, 152, 0.022), (516, 128, 0.036), (494, 112, 0.046)], 0.034),
    ([(604, 220, 0.000), (628, 194, 0.028), (640, 168, 0.038), (632, 134, 0.050)], 0.034),
    ([(466, 218, 0.000), (440, 188, 0.030), (422, 164, 0.040), (428, 130, 0.052)], 0.035),
    ([(450, 236, 0.000), (392, 208, 0.032), (350, 190, 0.044), (344, 146, 0.058)], 0.041),
    # fringe swept over the brow
    ([(622, 226, 0.012), (594, 270, 0.036), (538, 298, 0.038), (482, 294, 0.036), (456, 258, 0.044)], 0.036),
    ([(524, 250, 0.008), (474, 262, 0.032), (446, 296, 0.034), (450, 340, 0.026)], 0.035),
    ([(474, 214, 0.010), (416, 238, 0.038), (394, 290, 0.042), (420, 350, 0.040)], 0.040),
    ([(424, 214, 0.010), (366, 226, 0.038), (342, 270, 0.044), (360, 318, 0.044), (392, 310, 0.056)], 0.038),
    # in front of the ear
    ([(424, 286, 0.004), (402, 334, 0.024), (406, 376, 0.016), (424, 414, 0.004)], 0.029),
    # behind it, tips flicked back
    ([(372, 204, 0.002), (324, 206, 0.028), (296, 228, 0.038), (284, 206, 0.054)], 0.036),
    ([(370, 256, 0.000), (318, 262, 0.030), (278, 298, 0.046), (246, 266, 0.064)], 0.040),
    ([(366, 304, 0.000), (322, 316, 0.028), (288, 344, 0.042), (264, 316, 0.058)], 0.035),
    # over his left temple
    ([(600, 206, 0.008), (646, 216, 0.036), (676, 256, 0.042), (668, 302, 0.038), (638, 330, 0.040)], 0.050),
    ([(608, 252, 0.006), (638, 276, 0.030), (636, 320, 0.026), (612, 356, 0.018)], 0.032),
]


def rim_v(turn):
    """As his twin's, but the edge clears the top of the ears."""
    a = np.degrees(np.abs((turn + np.pi) % (2 * np.pi) - np.pi))
    return np.interp(a, [0, 25, 45, 60, 74, 100, 116, 135, 180], [0.190, 0.184, 0.170, 0.140, 0.146, 0.150, 0.072, 0.010, 0.004])


def rows_behind():
    """Curls from the crown down to the nape. They fall in loose bunches: neighbours lean together or apart, no two rows line up."""
    out = []
    dice = np.random.default_rng(23)
    for first, last, count, heights, offs, sweep, width, shade in (
        (-112, -214, 5, (0.112, 0.062, 0.020, 0.006), (-0.014, 0.012, 0.018, 0.040), 9, 0.043, 1),
        (-94, -226, 5, (0.186, 0.130, 0.080, 0.078), (-0.014, 0.022, 0.032, 0.062), 15, 0.050, 0),
        (-80, -234, 6, (0.268, 0.208, 0.150, 0.158), (-0.014, 0.026, 0.040, 0.074), 17, 0.048, 0),
        (-64, -250, 5, (0.324, 0.284, 0.232, 0.250), (-0.016, 0.024, 0.044, 0.092), 19, 0.056, 0),
    ):
        for i, turn in enumerate(np.linspace(first, last, count)):
            lean = 1 if (i % 3) else -0.75
            turn, lift = turn + dice.uniform(-5, 5), dice.uniform(-0.012, 0.012)
            path = [(turn - sweep * lean * k, v + lift, o) for k, v, o in zip((0, 0.45, 1.05, 1.90), heights, offs)]
            out.append((path, width * dice.uniform(0.90, 1.12), shade))
    # in front of his left ear
    out += [([(-60, 0.225, -0.012), (-68, 0.180, 0.024), (-69, 0.132, 0.022), (-60, 0.088, 0.008)], 0.038, 0), ([(-76, 0.200, -0.012), (-84, 0.160, 0.020), (-86, 0.126, 0.022), (-96, 0.116, 0.044)], 0.036, 0)]
    # the whorl round the crown closes over the scalp
    for a, size in ((10, 0.052), (-64, 0.054), (-138, 0.054), (150, 0.054), (82, 0.050)):
        out.append(([(a, 0.331, -0.020), (a - 34, 0.328, 0.008), (a - 60, 0.312, 0.030), (a - 78, 0.324, 0.088)], size, 0))
    return out


body.rim_v, body.BEHIND = rim_v, rows_behind()


# ---------------------------------------------------------------- shape: sheets
def lock(g, path, width, shade, n=5, steps=8, flat=0.74):
    """A round curl: full in its belly, then drawn out evenly into a curved point."""
    p = np.asarray(path, float)
    n, steps = (4, 6) if n == 3 else (n, 6 if width < 0.037 else steps)
    far = np.concatenate([[0], np.cumsum(np.linalg.norm(np.diff(p, axis=0), axis=1) ** 0.5)])
    t = np.linspace(0, 1, steps)
    p = body.CubicSpline(far / far[-1], p)(t)
    size = width * np.interp(t, [0, 0.16, 0.36, 0.56, 0.78, 1], [0.50, 0.90, 1.0, 0.86, 0.50, 0.03])
    out = unit(p - [body.HAIR_U, body.HAIR_V - 0.03, 0])
    rings = tube(np.column_stack([from_head(p), size, size * flat]), n, up=from_head(out) - from_head(np.zeros(3)))
    local = np.column_stack([np.tile(np.arange(n) / n, steps) + 2 * shade, np.repeat(t, n)])
    g.grid("lock", rings, rigid("head"), local=local, like=("lock", n, steps, shade))


def spike(g, row, place):
    """A curl at a distance: a closed horn whose root sits inside the mass, so nothing floats from any side."""
    if row is body.LOCKS[13]:
        return  # Flicked back too far to hold on to the mass.
    p = np.array([seen(*q[:2], q[2] * 0.55 - 0.026 * (i == 0)) for i, q in enumerate(row[0])])[[0, len(row[0]) // 2, -1]]
    out = unit(p - [body.HAIR_U, body.HAIR_V, 0])
    side, w = unit(np.cross(p[2] - p[0], out[1])), row[1] * 1.45
    points = np.array([p[0] - side * w, p[0] + side * w, p[1] + out[1] * w * 0.6, p[2]])
    g.add("hair", from_head(points), [(0, 2, 3), (2, 1, 3), (0, 1, 2), (0, 3, 1)], rigid("head"), out=from_head(points.mean(0)))


def hair(g, base=body.hair):
    first = len(g.v)
    base(g)
    if g.lod:
        # The crown is round, not cut off flat.
        n = [0, 14, 8][g.lod]
        g.v[first + 3 * n] = (np.array(g.v[first + 3 * n]) + from_head([0, 0.034, 0]) - from_head(np.zeros(3))).tolist()


def watch(g, base=body.watch):
    first = len(g.v)
    base(g)
    if g.lod == 0:
        # The strap clears the wrist all round.
        mid, way = np.array([0.014, 0.660, -0.297]), unit(np.array([0.03, -1.0, -0.02]))
        for i in range(first, len(g.v)):
            if g.part[i] == "strap":
                q = np.array(g.v[i]) - mid
                g.v[i] = (mid + q + (q - way * (q @ way)) * 0.07).tolist()


def shirt(g, base=body.shirt):
    base(g)
    if g.lod:
        return
    # The raw neck stays inside the skin of a whole one; its rim is white like the undershirt it stands in (near_tier).
    for k, i in enumerate(i for i, part in enumerate(g.part) if part == "plug"):
        x, y, z = g.v[i]
        size = (0.62, 0.76, 0.66, 0.66)[k // 8]
        g.v[i] = [x * size, y - 0.016, z * size]


def sleeve(g):
    n = [12, 5, 5][g.lod]
    hold_at = lambda p: between("torso", "arm" + side_of(p[2]), step(0.110, 0.215, abs(p[2]) + 0.30 * (1.05 - p[1])))

    def one(side):
        # The seam sits out on a level shoulder; from there the cloth falls straight to the stitched hem.
        path = [(-0.012, 1.014, 0.100, 0.052, 0.076), (-0.020, 1.014, 0.146, 0.064, 0.091), (-0.030, 0.996, 0.178, 0.070, 0.098), (-0.039, 0.958, 0.203, 0.076, 0.098),
                (-0.044, 0.924, 0.223, 0.082, 0.094), (-0.045, 0.915, 0.226, 0.087, 0.099), (-0.045, 0.887, 0.235, 0.088, 0.100), (-0.045, 0.881, 0.237, 0.080, 0.092)]
        tee = [(-0.045, 0.900, 0.228, 0.066, 0.076), (-0.035, 0.850, 0.257, 0.0870, 0.0960)]
        if g.lod:
            path = [path[i] for i in ((0, 3, 6) if g.lod == 1 else (0, 6))]
        rings = tube(path, n)
        if g.lod == 0:
            a = np.arange(n) * 2 * np.pi / n
            for i in (2, 3):
                rings[i] += (0.004 * np.sin(a * 3 + i * 1.8))[:, None] * unit(rings[i] - np.array(path[i][:3]))
        mirror = [1, 1, side]
        hold = lambda points: [hold_at(p) for p in points]
        u, v = np.meshgrid(np.arange(n) / n, np.linspace(0, 1, len(path)))
        g.grid("sleeve", rings * mirror, hold, caps=(False, g.lod > 0), local=np.column_stack([u.ravel(), v.ravel()]))
        # The raw end of a lost arm rides half with the trunk, half with the sleeve: raised, swung or cut, it stays just inside the cloth or just outside the trunk.
        out, k = np.array([0, 0, side]), side_of(side)
        at = np.array([-0.010, 0.980, [0.195, 0.186, 0.176][g.lod] * side])
        if g.lod == 0:
            raw(g, at, out, 0.035, between("torso", "arm" + k, 0.50), 0.32)
            # Its hem turns in to the skin; rings of the same turn, so nothing closes the sleeve below the arm.
            top, hem = tube(tee, n)
            mid, up = np.array(tee[1][:3]), np.array(tee[0][:3]) - np.array(tee[1][:3])
            rings = [top, hem, mid + (hem - mid) * 0.90 + up * 0.02, mid + (hem - mid) * 0.52 + up * 0.22]
            g.grid("tee", np.array(rings) * mirror, hold, caps=(False, False), out=np.vstack([np.repeat(np.array([q[:3] for q in (tee[0], tee[1], tee[1])]) * mirror, n, 0), np.repeat([(mid - up * 3) * mirror], n, 0)]))
        else:
            a = np.arange(3) * 2 * np.pi / 3 + np.pi / 2
            g.add("wound", at + np.column_stack([np.cos(a), np.sin(a), 0 * a]) * 0.042, [(0, 1, 2)], between("torso", "arm" + k, 0.45), out=at - out)

    g.both(one)


def wound(g, at, way, r, hold):
    """Raw ends move with the cloth or skin round them, so no bend brings them out."""
    joint, k, side = hold[0][0][:-1], hold[0][0][-1], np.sign(at[2])
    deep = 0.18
    if joint == "arm":
        at, r, deep, hold = np.array([-0.033, 0.870, 0.252 * side]), 0.032, 0.40, between("arm" + k, "foreArm" + k, 0.22)
    elif joint == "foreArm":
        at, r, deep = at - way * 0.014, 0.034, 0.40
    else:
        at, r, deep, hold = np.array([0.001, 0.418, 0.0890 * side]), 0.064, 0.30, between("leg" + k, "shin" + k, 0.15)
    raw(g, at, way, r, hold, deep)


def raw(g, at, way, r, hold, deep):
    """Red flesh with a spot of bone: `local` runs from the rim inwards."""
    a = np.arange(6) * 2 * np.pi / 6
    one = unit(np.cross(way, [1.0, 0.1, 0.0]))
    disc = at + (np.cos(a) * r)[:, None] * one + (np.sin(a) * r)[:, None] * np.cross(way, one)
    g.add("wound", np.vstack([disc, at + way * r * deep]), [(i, (i + 1) % 6, 6) for i in range(6)], hold, np.array([[0.70, 0.0]] * 6 + [[0.30, 0.0]]), out=at - way, like="raw")


def legs(g, base=body.legs):
    base(g)

    def one(side):
        # The raw end at the hip lies in the trouser leg below the seat.
        k, mirror = side_of(side), np.array([1, 1, side])
        at = np.array([0.008, 0.516, 0.088]) * mirror
        if g.lod == 0:
            raw(g, at, np.array([0.0, -1.0, 0.0]), 0.062, between("hip", "leg" + k, 0.60), 0.30)

    g.both(one)
    if g.lod == 1:
        a = np.arange(3) * 2 * np.pi / 3
        for side in (1, -1):
            for y, r in ((0.410, 0.040),):
                at = np.array([0.004, y, 0.087 * side])
                g.add("wound", at + np.column_stack([np.cos(a), 0 * a, np.sin(a)]) * r, [(0, 1, 2)], body.leg_weights(at, side_of(side)), out=at + [0, 0.1, 0])


def arms(g, base=body.arms):
    first = len(g.v)
    base(g)
    if g.lod:
        return
    # Stronger forearms and rounder, thicker fingers.
    for i in range(first, len(g.v)):
        if g.part[i] == "arm" and 0.690 < g.v[i][1] < 0.90:
            side = np.sign(g.v[i][2])
            y = g.v[i][1]
            path = np.array([(0.655, 0.0145, 0.2970), (0.695, 0.010, 0.296), (0.745, 0.004, 0.293), (0.795, -0.010, 0.281), (0.838, -0.025, 0.265), (0.884, -0.038, 0.243)])
            c = np.array([np.interp(y, path[:, 0], path[:, 1]), y, side * np.interp(y, path[:, 0], path[:, 2])])
            g.v[i] = (c + (np.array(g.v[i]) - c) * (1 + 0.07 * step(0.690, 0.735, y) * step(0.90, 0.84, y))).tolist()
    if AFTERMATH:
        bandage(g)


def bandage(g):
    """Linen wound round his right forearm, its end tucked in."""
    path = [(-0.0060, 0.805, 0.2830, 0.0600, 0.0630), (-0.0055, 0.803, 0.2835, 0.0695, 0.0725), (0.004, 0.750, 0.2925, 0.0645, 0.0670), (0.0100, 0.698, 0.2960, 0.0555, 0.0565), (0.0102, 0.696, 0.2960, 0.0460, 0.0470)]
    rings = tube(path, 9, up=(0.45, 0, 0.9))
    u, v = np.meshgrid(np.arange(9) / 9, [0.0, 0.03, 0.5, 0.97, 1.0])
    core = np.array([q[:3] for q in path])
    hold = lambda points: [between("armR", "foreArmR", step(0.900, 0.795, p[1])) for p in points]
    g.grid("linen", rings, hold, out=np.repeat(core, 9, 0), local=np.column_stack([u.ravel(), v.ravel()]))


body.lock, body.spike, body.hair, body.watch, body.shirt, body.sleeve, body.wound, body.legs, body.arms = lock, spike, hair, watch, shirt, sleeve, wound, legs, arms
if AFTERMATH:
    body.watch = lambda g: None  # The linen takes its triangles.


# ---------------------------------------------------------------- paint
paint.GAIN["linen"] = 1.1
paint.FAMILY["linen"] = "linen"


def hair_paint(h, local, kind, normal):
    """Chestnut curls: a soft sheen across the belly, fine strands that gather in the point, dark only where a curl dives under."""
    c = np.zeros((len(h), 3))
    base, deep, mid_, gold = np.array([0.315, 0.206, 0.140]), np.array([0.170, 0.102, 0.070]), np.array([0.455, 0.312, 0.212]), np.array([0.710, 0.515, 0.350])
    for part in paint.HAIR:
        rows = np.flatnonzero(kind == part)
        if part == "lock":
            around, t, under = local[rows, 0] % 1, local[rows, 1], local[rows, 0] >= 2
            bend = (around + 0.045 * np.sin(t * 3.0 + 0.6)) * 2 * np.pi
            lane = np.column_stack([np.cos(bend), np.sin(bend), t * 0.16])
            strand = 0.13 * np.sin(bend * 13 + 5 * noise(lane, 2, 14)) + 0.12 * np.sin(bend * 29 + 6 * noise(lane, 4, 15)) + 0.75 * noise(lane, 5, 12) + 0.35 * noise(lane, 11, 16)
            ridge = 0.5 + 0.5 * np.cos(around * 2 * np.pi)
            light = ridge**1.2 * (0.80 * np.exp(-(((t - 0.40) / 0.20) ** 2)) + 0.42 * step(0.62, 0.90, t)) - 0.30 * under
            dark = 0.60 * step(0.55, 0.05, ridge) * step(0.95, 0.55, t) + 0.80 * step(0.24, 0.02, t) + 0.22 * under
        else:
            p = h[rows]
            turn, k = np.arctan2(p[:, 2], p[:, 0] - body.HAIR_U), local[rows, 1]
            lane = np.column_stack([np.cos(turn), np.sin(turn), k * 0.3])
            strand, light, dark = 0.4 * np.sin(turn * 44 + 3 * noise(lane, 4, 21)) + 0.6 * noise(lane, 8, 22), 0 * k, 0.40 + 0 * k
        q = np.tile(base, (len(rows), 1))
        mix(q, mid_, step(-0.20, 0.75, strand + light))
        mix(q, deep, step(0.0, -0.60, strand) * 0.62)
        mix(q, gold, step(0.62, 1.35, strand + light) * 0.85)
        mix(q, deep, np.clip(dark, 0, 0.90))
        c[rows] = q
    return np.clip(c, 0, 1)


def face_paint(h, fear, lod, base=paint.face_paint):
    c = base(h, fear, lod)
    if lod == 2:
        return c
    v, w = h[:, 1], h[:, 2]
    front = step(0.03, 0.08, h[:, 0])
    # Freckles over the nose and both cheeks.
    dice = np.random.default_rng(5)
    for side in (-1, 1):
        for x, y in ((0.052, 0.079), (0.061, 0.083), (0.070, 0.078), (0.057, 0.071), (0.066, 0.070), (0.078, 0.084), (0.075, 0.069), (0.022, 0.093)):
            x, y = x + dice.uniform(-0.002, 0.002), y + dice.uniform(-0.002, 0.002)
            r = dice.uniform(0.0013, 0.0020) * (1 if lod == 0 else 1.4)
            mix(c, [0.60, 0.315, 0.205], front * 0.62 * step(1.35, 0.60, np.hypot(w - side * x, v - y) / r))
    return c


def knit(p, seed=0):
    """Even heathered jersey: grain instead of a drawn weave, which shimmers at a distance."""
    slant = p[:, 2] + 0.6 * p[:, 0]
    weave = np.sin((p[:, 1] + 0.8 * slant) * 2 * np.pi / 0.0098 + 2.6 * noise(p, 60, 42))
    dust = 0.94 if AFTERMATH else 1.0
    c = np.array([0.665, 0.618, 0.520]) * dust * (1 + 0.05 * noise(p, 9, 43 + seed) + 0.17 * noise(p, 110, 44 + seed) + 0.15 * noise(p, 190, 45 + seed) + 0.07 * weave)[:, None]
    if AFTERMATH:
        mix(c, [0.400, 0.330, 0.255], 0.45 * step(0.08, 0.34, noise(p, 11, 61) + 0.4 * noise(p, 45, 62)))
    return c


def shade(*place, base=paint.shade):
    """The picture's folds, without the blotches its lamp left between them."""
    return 0.62 * base(*place)


def dress_paint(where, normal, kind, local, base=paint.dress_paint):
    # One back pocket on each half of the seat: the outer band of the leg only.
    turn = (local[:, 0] + np.pi) % (2 * np.pi) - np.pi
    inner = (kind == "leg") & (turn < -np.radians(108)) & (local[:, 1] > 0.492) & (local[:, 1] < 0.600)
    local = local.copy()
    local[inner, 0] = -np.radians(108)
    out = base(where, normal, kind, local)
    rows = np.flatnonzero(kind == "linen")
    if len(rows):
        p, around, v = where[rows], local[rows, 0], local[rows, 1]
        turns = (v * 6.0 + around) % 1
        c = np.array([0.800, 0.745, 0.640]) * (1 + 0.10 * noise(p, 26, 63) + 0.10 * noise(p, 120, 64) + 0.05 * np.sin(p[:, 1] * 2 * np.pi / 0.0045))[:, None]
        c *= (1 - 0.40 * line(turns, 0.06, 0.055) + 0.10 * line(turns, 0.22, 0.09))[:, None]
        mix(c, [0.520, 0.150, 0.110], 0.75 * step(1.15, 0.35, np.hypot((around - 0.16) / 0.11, (v - 0.46) / 0.17) + 0.7 * noise(p, 42, 65)))
        out[rows] = c
    return out


def near_tier(b, uv, base=paint.near_tier):
    done = base(b, uv)
    where, kind = done[1], done[3]
    rim = (kind == "plug") & (np.hypot(where[:, 0], where[:, 2]) > 0.037)
    for c in (done[4], done[5]):
        c[rim] = paint.grade(np.array([0.70, 0.68, 0.64]))
    return done


def far_tier(b, uv, near, base=paint.far_tier):
    done = base(b, uv, near)
    where, kind = done[1], done[3]
    # The white undershirt below the sleeves, where it is no longer modelled; raw flesh at the cuts.
    white = (kind == "arm") & (where[:, 1] > 0.846)
    raw = kind == "wound"
    # The right forearm shares its paint with the left, so his bandage is only drawn up close.
    for c in (done[4], done[5]):
        c[white] = paint.grade(np.array([0.70, 0.68, 0.64]))
        c[raw] = paint.grade(np.array([0.46, 0.05, 0.055]))
    return done


paint.hair_paint, paint.face_paint, paint.knit, paint.shade, paint.dress_paint, paint.near_tier, paint.far_tier = hair_paint, face_paint, knit, shade, dress_paint, near_tier, far_tier


def main():
    own = {b["name"]: b["point"] for b in json.loads((paint.CACHE / f"{NAME}.lod0.json").read_text())["bones"]}
    size = own["legR"][1] / J["legR"][1]
    near = None
    for lod in range(3):
        b = body.sculpt(lod)
        names, count = np.unique(b.part[b.f[:, 0]], return_counts=True)
        print(lod, len(b.f), dict(zip(names.tolist(), count.tolist())))
        if "--shape" in sys.argv:
            continue
        uv = paint.unwrap(b, paint.SIZE[lod])
        done = paint.near_tier(b, uv) if lod == 0 else paint.far_tier(b, uv, near)
        near = near or done
        used, where, _, kind, calm, fear, _ = done
        path = paint.WEB / f"skin.{NAME}.lod{lod}.webp"
        paint.tiers(path, lod, used, where, kind, calm, fear)
        flat = [(i, body.NAMES.index(name), w) for i, row in enumerate(b.w) for name, w in row]
        up = uv * [0.5, -1] + [0, 1]
        np.savez(paint.CACHE / f"{NAME}.lod{lod}.npz", v=b.v * size, f=b.f, uv=up.reshape(-1, 2), w=np.array(flat), role=b.role, n=b.n)
        print("  ", [Path(f"{path.with_suffix('')}{s}").stat().st_size // 1024 for s in (".webp", ".mid.webp", ".low.webp")], "KB")


if __name__ == "__main__":
    main()
