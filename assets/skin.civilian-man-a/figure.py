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
from sculpt import J, between, from_head, on_hair, rigid, seen, side_of, step, to_head, tube, unit  # noqa: E402

AFTERMATH = "aftermath" in sys.argv[1:]
NAME = "civilian-man-a" + (".aftermath" if AFTERMATH else "")

# ---------------------------------------------------------------- shape: tables
body.TRUNK = [
    # y, half width, front, back
    (0.632, 0.167, 0.151, -0.138), (0.642, 0.172, 0.154, -0.143), (0.668, 0.170, 0.148, -0.141), (0.680, 0.163, 0.142, -0.135), (0.710, 0.164, 0.142, -0.135), (0.760, 0.150, 0.124, -0.126),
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


def flick(row, reach=1.20, off=0.024, wide=1.0):
    """The point of a curl stands clear of the mass, bent the way it was going."""
    path, width = row
    (x0, y0, _), (x, y, o) = path[-2:]
    return [*path[:-1], (x0 + (x - x0) * reach, y0 + (y - y0) * reach, o + off)], width * wide


# The horns on the crown are the big ones.
body.LOCKS = [flick(row, 1.60, 0.092, 1.14 if row[1] > 0.036 else 1.05) if i in (2, 3, 4, 5, 6) else flick(row) if i in (1, 12, 13, 14) else row for i, row in enumerate(body.LOCKS)]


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
        (-64, -250, 5, (0.324, 0.284, 0.236, 0.268), (-0.016, 0.024, 0.046, 0.098), 19, 0.056, 0),
    ):
        for i, turn in enumerate(np.linspace(first, last, count)):
            lean = 1 if (i % 3) else -0.75
            turn, lift = turn + dice.uniform(-5, 5), dice.uniform(-0.012, 0.012)
            path = [(turn - sweep * lean * k, v + lift, o) for k, v, o in zip((0, 0.45, 1.05, 1.90), heights, offs)]
            out.append((path, width * dice.uniform(0.90, 1.12), shade))
    # in front of his left ear
    out += [([(-60, 0.225, -0.012), (-68, 0.180, 0.024), (-69, 0.132, 0.031), (-60, 0.088, 0.020)], 0.038, 0), ([(-76, 0.200, -0.012), (-84, 0.160, 0.020), (-86, 0.126, 0.022), (-96, 0.116, 0.044)], 0.036, 0)]
    # the whorl round the crown closes over the scalp
    for a, size in ((10, 0.052), (-64, 0.054), (-138, 0.054), (150, 0.054), (82, 0.050)):
        out.append(([(a, 0.331, -0.020), (a - 34, 0.328, 0.008), (a - 60, 0.314, 0.034), (a - 84, 0.326, 0.074)], size, 0))
    return out


body.rim_v, body.BEHIND = rim_v, rows_behind()


# ---------------------------------------------------------------- shape: sheets
def lock(g, path, width, shade, n=5, steps=8, flat=0.80):
    """A round curl: full to its last third, then rounded off into a bent point."""
    p = np.asarray(path, float)
    # The big rolls over the brow show their bend, the horns their point; the under layer hardly shows.
    roll = len(path) == 6
    n, steps = (4, 6) if n == 3 or shade else (n, 9 if roll else 6 if width < 0.037 else steps)
    steps -= 2 * shade
    far = np.concatenate([[0], np.cumsum(np.linalg.norm(np.diff(p, axis=0), axis=1) ** 0.5)])
    t = 1 - (1 - np.linspace(0, 1, steps)) ** (1.15 if roll else 1.45)
    p = body.CubicSpline(far / far[-1], p)(t)
    size = width * np.interp(t, [0, 0.16, 0.36, 0.60, 0.80, 0.92, 1], [0.50, 0.90, 1.0, 0.94, 0.70, 0.44, 0.03])
    out = unit(p - [body.HAIR_U, body.HAIR_V - 0.03, 0])
    rings = tube(np.column_stack([from_head(p), size, size * flat]), n, up=from_head(out) - from_head(np.zeros(3)))
    local = np.column_stack([np.tile(np.arange(n) / n, steps) + 2 * shade, np.repeat(t, n)])
    g.grid("lock", rings, rigid("head"), local=local, like=("lock", n, steps, shade))


def spike(g, row, place):
    """A curl at a distance: a closed horn whose root sits inside the mass, so nothing floats from any side."""
    if row is body.LOCKS[13]:
        return  # Flicked back too far to hold on to the mass.
    p = np.array([seen(*q[:2], q[2] * 0.38 - 0.026 * (i == 0)) for i, q in enumerate(row[0])])[[0, len(row[0]) // 2, -1]]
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
        # The nape is full, not cut away under the cap.
        for i in range(n):
            q = to_head(np.array(g.v[first + i]))
            behind = step(0.02, -0.08, q[0] - body.HAIR_U)
            # Its edge closes in on the neck, or it stands off like a loose fin.
            # A broad edge: running down to the middle of the back it would end in a pointed flap.
            q[1] = max(q[1], 0.024 * behind)
            g.v[first + i] = from_head(q * [1, 1, 1 - 0.08 * behind] + np.array([0.045, -0.012, 0]) * behind).tolist()
        # Bunches instead of a smooth cap.
        mid = from_head([body.HAIR_U, body.HAIR_V, 0])
        for j in (1, 2):
            for i in range(n):
                p = np.array(g.v[first + j * n + i])
                g.v[first + j * n + i] = (mid + (p - mid) * (1.07 + 0.055 * (-1) ** (i + j))).tolist()
        return
    # The scalp fills the eye of the big front curl.
    eye = from_head(seen(536, 206, 0.0))
    for i in range(first, len(g.v)):
        if g.part[i] == "hair":
            p = np.array(g.v[i])
            g.v[i] = (p + from_head([0.040, 0.064, 0]) * np.exp(-((np.linalg.norm(p - eye) / 0.060) ** 2)) - from_head(np.zeros(3)) * np.exp(-((np.linalg.norm(p - eye) / 0.060) ** 2))).tolist()


def ear(g, side):
    """A shell with a rolled rim, a deep bowl and a lobe."""
    n, at = 10, body.EAR + [0.004, 0.002, -0.004]
    out = unit(np.array([0.42, 0.0, 0.91]))
    ahead, up = np.array([out[2], 0, -out[0]]), np.array([0.0, 1.0, 0.0])
    a = np.arange(n) * 2 * np.pi / n + 0.3
    egg = lambda k, dx=0.0, dy=0.0: (np.cos(a) * (0.0365 + 0.008 * np.sin(a)) * k + dx)[:, None] * ahead + (np.sin(a) * 0.052 * k + dy)[:, None] * up + np.sin(a)[:, None] * -0.010 * ahead
    back = -0.5 * step(-0.3, 1.0, np.cos(a))
    # Its root ends deep in the head, so no edge of its paint shows beside the cheek.
    rows = [at + egg(0.88) - out * 0.038, at + egg(1.0) + out * (0.022 + 0.018 * back)[:, None], at + egg(0.84) + out * (0.032 + 0.020 * back)[:, None], at + egg(0.52, 0.004, 0.003) + out * (0.008 + 0.004 * back)[:, None]]
    u, v = np.meshgrid(a, np.linspace(0, 0.9, 4))
    g.grid("ear", from_head(np.array(rows) * [1, 1, side]), rigid("head"), caps=(False, True), local=np.column_stack([u.ravel(), v.ravel()]), role=-1, out=from_head(np.repeat(((at - out * 0.05) * [1, 1, side])[None], 4 * n + 1, 0)))


def head(g, base=body.head):
    """The root of the neck stays with the collar; it bends at the skull, where the joint is."""
    base(g)
    for i, part in enumerate(g.part):
        if part == "neck":
            g.w[i] = between("torso", "head", step(1.095, 1.150, g.v[i][1]))
        elif part == "face" and g.lod == 0:
            # The temples bow out a little: a flat side seen edge-on from the front sparkled beside the ear.
            q = to_head(np.array(g.v[i]))
            if abs(q[0] - 0.018) < 0.012 and abs(q[2]) > 0.09:
                g.v[i] = from_head(q * [1, 1, 1.03]).tolist()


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
    """Nothing of the raw neck: it is a cap of its own (stumps)."""
    grid = g.grid
    g.grid = lambda part, *rest, **more: None if part == "plug" else grid(part, *rest, **more)
    base(g)
    g.grid = grid


def leg_weights(p, k, base=body.leg_weights):
    """The thigh bends from below the hem, so a long stride never pushes it through the undershirt."""
    return between("hip", "leg" + k, step(0.600, 0.498, p[1])) if p[1] > 0.47 else base(p, k)


# And its front lies back under the cloth.
body.LEG = [(y, x - back, z, w, d - 0.9 * back) for (y, x, z, w, d), back in zip(body.LEG, [0.022, 0.024, 0.015, 0.009, 0.004] + [0] * 5)]


def sleeve_weights(p):
    """From the seam to the hem the cloth gives way evenly, and below the elbow it bends with it."""
    k = side_of(p[2])
    if p[1] < 0.895 and abs(p[2]) > 0.16:
        return between("arm" + k, "foreArm" + k, 0.28 * step(0.900, 0.795, p[1]))
    return between("torso", "arm" + k, step(0.105, 0.262, abs(p[2]) + 0.30 * (1.05 - p[1])))


def sleeve(g):
    n = [12, 5, 5][g.lod]

    def one(side):
        # The seam sits out on a level shoulder; from there the cloth falls straight to the stitched hem.
        path = [(-0.012, 1.014, 0.100, 0.052, 0.076), (-0.020, 1.014, 0.146, 0.064, 0.091), (-0.030, 0.996, 0.178, 0.070, 0.098), (-0.039, 0.958, 0.203, 0.076, 0.098),
                (-0.044, 0.924, 0.223, 0.082, 0.094), (-0.045, 0.915, 0.226, 0.085, 0.096), (-0.044, 0.887, 0.236, 0.085, 0.095), (-0.043, 0.890, 0.234, 0.066, 0.074)]
        # Snug on the arm, and it bends with it.
        tee = [(-0.043, 0.900, 0.232, 0.064, 0.072), (-0.030, 0.852, 0.2575, 0.0690, 0.0740)]
        if g.lod:
            path = [path[i] for i in ((0, 3, 6) if g.lod == 1 else (0, 6))]
        rings = tube(path, n)
        if g.lod == 0:
            a = np.arange(n) * 2 * np.pi / n
            for i in (2, 3):
                rings[i] += (0.004 * np.sin(a * 3 + i * 1.8))[:, None] * unit(rings[i] - np.array(path[i][:3]))
        mirror = [1, 1, side]
        hold = lambda points: [sleeve_weights(p) for p in points]
        u, v = np.meshgrid(np.arange(n) / n, np.linspace(0, 1, len(path)))
        g.grid("sleeve", rings * mirror, hold, caps=(False, g.lod > 0), local=np.column_stack([u.ravel(), v.ravel()]))
        if g.lod == 0:
            # Its hem turns in to the skin; rings of the same turn, so nothing closes the sleeve below the arm.
            top, hem = tube(tee, n)
            mid, up = np.array(tee[1][:3]), np.array(tee[0][:3]) - np.array(tee[1][:3])
            # Behind the elbow the arm turns away from it.
            hem = hem - (unit(hem - mid).T * 0.012 * step(0.0, 1.0, -np.cos(a))).T
            rings = [top, hem, mid + (hem - mid) * 0.93 + up * 0.02, mid + (hem - mid) * 0.60 + up * 0.22]
            bend = lambda points: [between("arm" + side_of(side), "foreArm" + side_of(side), step(0.900, 0.795, p[1])) for p in points]
            g.grid("tee", np.array(rings) * mirror, bend, caps=(False, False), out=np.vstack([np.repeat(np.array([q[:3] for q in (tee[0], tee[1], tee[1])]) * mirror, n, 0), np.repeat([(mid - up * 3) * mirror], n, 0)]))
    g.both(one)


ENDS = [6, 5, 3]  # corners of a raw end in each tier


def shirt_and_flesh(g, base=shirt):
    """One raw end is painted with the body; stumps() lays it over every cut and main() takes this one off again."""
    base(g)
    n = ENDS[g.lod]
    a = np.arange(n) * 2 * np.pi / n
    points = np.column_stack([np.cos(a) * 0.05, np.full(n, 0.90), np.sin(a) * 0.05])
    g.add("wound", np.vstack([points, [[0, 0.90, 0]]]), [(i, (i + 1) % n, n) for i in range(n)], rigid("torso"), np.vstack([np.column_stack([np.cos(a), np.sin(a)]), [[0, 0]]]), out=[0, 0, 0])


def stumps(lod, flesh):
    """The raw end behind every cut, in the game's cap codes (assets/crowdParts.ts). The game hides them until the cut. `flesh`: map places of the painted one."""
    codes = {name: 11 + i for i, name in enumerate(("armL", "armR", "foreArmL", "foreArmR", "legL", "legR", "shinL", "shinR", "handL", "handR"))}
    n = ENDS[lod]
    down = np.array([0.0, -1.0, 0.0])
    # Place of the severed face, the way it looks, its radii, how far its rim reaches back, and the joint that keeps it.
    table = [("head", (0.003, 1.104, 0.0), (0.12, 1.0, 0.0), 0.060, 0.058, 0.034, "torso")]
    for k, side in (("L", -1), ("R", 1)):
        table += [
            ("arm" + k, (-0.014, 0.984, 0.203 * side), (0.0, 0.10, side), 0.082, 0.078, 0.050, "torso"),
            ("foreArm" + k, (-0.036, 0.852, 0.258 * side), (0.12, -0.86, 0.42 * side), 0.064, 0.068, 0.045, "arm" + k),
            ("hand" + k, (0.0150, 0.662, 0.2980 * side), (0.10, -0.99, 0.03 * side), 0.0470, 0.0480, 0.034, "foreArm" + k),
            ("leg" + k, (0.009, 0.566, 0.0850 * side), down, 0.094, 0.077, 0.050, "hip"),
            ("shin" + k, (0.003, 0.402, 0.0890 * side), down, 0.086, 0.075, 0.048, "leg" + k),
        ]
    v_, f_, rgb, role, n_, w_, uv = [], [], [], [], [], [], []
    a = np.arange(n) * 2 * np.pi / n
    for name, at, way, fore, wide, back, joint in table:
        at, way = np.array(at), unit(np.array(way, float))
        u = unit(np.array([1.0, 0, 0]) - way * way[0]) if abs(way[0]) < 0.9 else unit(np.cross(way, [0, 0, 1.0]))
        v = np.cross(way, u)
        ring = lambda k, d: at + way * d + (np.cos(a) * fore * k)[:, None] * u + (np.sin(a) * wide * k)[:, None] * v
        ragged = 0.006 * np.sin(a * 3 + 1)[:, None] * way
        red = [[0.20, 0.008, 0.010], [0.11, 0.004, 0.006], [0.26, 0.012, 0.014]]
        rings, colors = [ring(1.0, 0) + (0 if lod else ragged)], [red]
        if lod == 0:
            rings, colors = [*rings, [at + way * 0.012]], [*colors, [[0.42, 0.20, 0.13]]]
            if joint not in ("torso", "hip") or name.startswith("arm"):
                rings, colors = [ring(1.0, -back), *rings], [[[0.075, 0.006, 0.008]], *colors]
        first = len(v_)
        for j, (points, tints) in enumerate(zip(rings, colors)):
            at_row = lambda r, i: first + r * n + i % n
            if j and len(points) > 1:
                f_ += [t for i in range(n) for t in ((at_row(j - 1, i), at_row(j - 1, i + 1), at_row(j, i + 1)), (at_row(j - 1, i), at_row(j, i + 1), at_row(j, i)))]
            elif j:
                f_ += [(at_row(j - 1, i), at_row(j - 1, i + 1), at_row(j, 0)) for i in range(n)]
            v_ += [np.asarray(p).tolist() for p in points]
            uv += [flesh[i if len(points) > 1 else n] for i in range(len(points))]
            rgb += [tints[i % len(tints)] for i in range(len(points))]
        if lod:
            f_ += [(first, first + i, first + i + 1) for i in range(1, n - 1)]
        count = len(v_) - first
        # The rim is lit as the round limb it closes, the face as a flat cut.
        points = np.array(v_[first:])
        away = points - at - np.outer((points - at) @ way, way)
        back = ((points - at) @ way < -0.02)[:, None]
        n_ += unit(np.where(back, away * 40, way + away * 6)).tolist()
        role += [-100 - codes.get(name, 0)] * count
        w_ += [body.NAMES.index(joint)] * count
    return np.array(v_), np.array(f_), np.array(rgb), np.array(role), np.array(n_), np.array(w_), np.array(uv)[np.array(f_)]


def crease(t, y):
    """Cloth sagging in slanting folds that die out round the leg, not in rings."""
    fade = 0.55 + 0.45 * np.sin(t * 2 + y * 26)
    low = np.sin(y * 118 + 2.6 * np.sin(t + 0.6) + 0.9 * np.sin(2 * t + 1.0))
    return 0.0080 * low * fade * step(0.39, 0.32, y) + 0.0028 * np.sin(y * 80 + 2.4 * np.sin(t * 2)) * fade * step(0.50, 0.44, y) * step(0.33, 0.37, y)


body.crease = crease
# Denim bunches at the knee and over the cuff: in under each fold, out over it.
body.LEG[4:7] = [(0.435, 0.002, 0.088, 0.0725, 0.084), (0.385, 0.001, 0.091, 0.0775, 0.089), (0.330, -0.016, 0.095, 0.0705, 0.081)]


def legs(g, base=body.legs):
    """The trouser leg runs down inside its cuff, so no turned ankle opens a gap between them."""
    rows = body.LEG
    if g.lod == 0:
        body.LEG = [*rows[:7], (0.274, -0.022, 0.099, 0.0835, 0.0960), (0.220, -0.025, 0.101, 0.0700, 0.081)]
    grid = g.grid

    def ankle(part, rings, *rest, **more):
        """Below the cuff a sock as wide as the shoe's opening, round the bend of the ankle, instead of a thin peg."""
        if part != "sock":
            return grid(part, rings, *rest, **more)
        n, side = 10, np.sign(np.asarray(rings)[0, 0, 2])
        t = np.arange(n) * 2 * np.pi / n
        k = side_of(side)
        # From inside the cuff to the rim of the shoe, which it fills: any deeper and a lifted heel shows a hollow tub.
        top = np.column_stack([-0.022 + np.cos(t) * 0.068, np.full(n, 0.216), (0.104 + np.sin(t) * 0.062) * side])
        deep = body.shoe_ring(t, 0.186, body.HEEL + 0.013, 0.054, 0.052, side=side)
        core = np.repeat([r.mean(0) for r in (top, deep)], n, 0)
        u, v = np.meshgrid(np.arange(n) / n, [0.0, 1.0])
        grid("sock", [top, deep], lambda points: [between("shin" + k, "foot" + k, step(0.216, 0.190, p[1]) * 0.65 + 0.35) for p in points], out=core, local=np.column_stack([u.ravel(), v.ravel()]))

    g.grid = ankle
    base(g)
    g.grid = grid
    body.LEG = rows


def shoes(g, base=body.shoes):
    """The shoe is open at the ankle: the sock fills it. The welt of the sole runs in under the upper, so no dark slit is left between them."""
    grid = g.grid
    t = np.arange(14) * 2 * np.pi / 14

    def one(part, rings, *rest, **more):
        if g.lod == 0 and part == "upper":
            more["caps"] = (False, False)
        if part == "sole":
            rings = [*rings[:3], body.shoe_ring(t, 0.056, body.HEEL + 0.012, body.TOE - 0.016, 0.071, 0.012, side=np.sign(np.asarray(rings[0])[0, 2]))]
        if part == "lace":
            # Thick round laces.
            rings = np.asarray(rings)
            rings = rings + (rings - rings.mean(1, keepdims=True)) * 0.28
        return grid(part, rings, *rest, **more)

    g.grid = one
    base(g)
    g.grid = grid


def arms(g, base=body.arms):
    first = len(g.v)
    base(g)
    if g.lod:
        return
    # The arm begins just inside the hem: higher up it could only come through the cloth.
    for i in range(first, len(g.v)):
        if g.part[i] == "arm" and g.v[i][1] > 0.915:
            k = np.sign(g.v[i][2])
            g.v[i] = (np.array([-0.040, 0.903, 0.235 * k]) + (np.array(g.v[i]) - [-0.044, 0.950, 0.212 * k]) * 0.75).tolist()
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


body.leg_weights = leg_weights
body.lock, body.spike, body.hair, body.ear, body.head, body.watch, body.shirt, body.sleeve, body.arms = lock, spike, hair, ear, head, watch, shirt, sleeve, arms
body.shirt, body.legs, body.shoes, body.wound = shirt_and_flesh, legs, shoes, lambda *_: None
if AFTERMATH:
    body.watch = lambda g: None  # The linen takes its triangles.


# ---------------------------------------------------------------- paint
paint.GAIN["linen"] = 1.1
# Four clear holes in the map the game draws.
paint.GAIN["button"] = 3.0
# Seams and panels are small: they get the pixels.
paint.GAIN.update(collar=1.9, placket=2.2, pocket=2.2, upper=2.2, tongue=1.5, lace=1.0)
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
            strand = 0.05 * np.sin(bend * 13 + 5 * noise(lane, 2, 14)) + 0.07 * np.sin(bend * 29 + 6 * noise(lane, 4, 15)) + 0.40 * noise(lane, 5, 12) + 0.30 * noise(lane, 11, 16)
            ridge = 0.5 + 0.5 * np.cos(around * 2 * np.pi)
            light = ridge**1.2 * (0.98 * np.exp(-(((t - 0.40) / 0.20) ** 2)) + 0.60 * step(0.66, 0.94, t)) - 0.30 * under
            dark = 0.60 * step(0.55, 0.05, ridge) * step(0.95, 0.55, t) + 0.80 * step(0.24, 0.02, t) + 0.22 * under
        else:
            p = h[rows]
            turn, k = np.arctan2(p[:, 2], p[:, 0] - body.HAIR_U), local[rows, 1]
            lane = np.column_stack([np.cos(turn), np.sin(turn), k * 0.3])
            strand, light, dark = 0.4 * np.sin(turn * 44 + 3 * noise(lane, 4, 21)) + 0.6 * noise(lane, 8, 22), 0.55 + 0 * k, 0 * k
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
    """Even jersey: fine slanting ribs with hardly any grain between them."""
    # Measured round the body, so the ribs keep their slant on his sides; no finer than the drawn map can hold.
    slant = np.arctan2(p[:, 2], p[:, 0]) * 0.150 if p[:, 0].any() else p[:, 2]
    weave = np.sin((0.75 * p[:, 1] + 0.8 * slant) * 2 * np.pi / 0.0095 + 0.5 * noise(p, 40, 42)) + 0.45 * np.sin((0.75 * p[:, 1] - 0.8 * slant) * 2 * np.pi / 0.0095)
    dust = 0.94 if AFTERMATH else 1.0
    c = np.array([0.665, 0.618, 0.520]) * dust * (1 + 0.03 * noise(p, 9, 43 + seed) + 0.07 * noise(p, 170, 45 + seed) + 0.095 * weave)[:, None]
    if AFTERMATH:
        mix(c, [0.400, 0.330, 0.255], 0.45 * step(0.08, 0.34, noise(p, 11, 61) + 0.4 * noise(p, 45, 62)))
    return c


def shoe_paint(p, local, kind, normal, base=paint.shoe_paint):
    """The dark windows are woven charcoal mesh, not black holes."""
    paint.mix = lambda c, tint, amount: mix(c, tint, amount * (0.35 if tint in ([0.44, 0.35, 0.26], [0.42, 0.34, 0.26]) else 1))
    c = base(p, local, kind, normal)  # with little dirt: its blotches look like a blurred map
    paint.mix = mix
    # From the front a dark rear window on the inside of the shoe looks like a black wedge under the cuff: grey suede there.
    x, z = p[:, 0] - J["footR"][0], p[:, 2] - J["footR"][2] + 0.014
    along, across = x * np.cos(body.YAW) + z * np.sin(body.YAW), -x * np.sin(body.YAW) + z * np.cos(body.YAW)
    slant = along + 0.75 * (p[:, 1] - 0.120)
    inside = (kind == "upper") * step(-0.020, -0.030, across) * step(-0.004, -0.010, slant) * step(0.100, 0.106, p[:, 1]) * step(0.1745, 0.1725, p[:, 1])
    window = np.maximum(np.abs(slant + 0.042) / 0.026, np.abs(p[:, 1] - 0.142) / 0.030)
    suede = np.where(window < 1, 0.62, 1) * (1 - 0.40 * line(window, 1.10, 0.09) + 0.05 * line(window, 1.34, 0.12))
    mix(c, np.array([0.760, 0.710, 0.655]) * (suede * (1 + 0.09 * noise(p, 26, 31) + 0.07 * noise(p, 80, 32)))[:, None], inside)
    dark = np.isin(kind, ("upper", "tongue")) * step(0.36, 0.17, c.mean(1))
    a = p[:, 0] * 0.96 + p[:, 2] * 0.27
    mesh = np.array([0.245, 0.238, 0.236]) * (1 + 0.24 * np.sin((a + p[:, 1]) * 2 * np.pi / 0.0085) * np.sin((a - p[:, 1]) * 2 * np.pi / 0.0085) + 0.20 * noise(p, 45, 71))[:, None]
    return c + (mesh - c) * (0.80 * dark)[:, None]


def shade(*place, base=paint.shade):
    """The picture's folds, without the blotches its lamp left between them."""
    return 0.42 * base(*place)


def stitches(c, away, along, tint, half=0.0016, pitch=0.010, base=paint.stitches):
    """Long enough to stay single stitches in the map the game draws."""
    base(c, away, along, tint, half, 0.016 if half > 0.002 else 0.013)


# Folds of the polo: from the armpit to the belly, over the hip and in the small of the side. Turn in degrees, height; depth.
FOLDS = [([(88, 0.90), (62, 0.86), (38, 0.835)], 0.20), ([(94, 0.85), (70, 0.80), (44, 0.775), (20, 0.770)], 0.24), ([(98, 0.79), (74, 0.745), (50, 0.728), (28, 0.735)], 0.26), ([(84, 0.715), (60, 0.703), (36, 0.708)], 0.18), ([(16, 0.80), (30, 0.755), (32, 0.715)], 0.14), ([(150, 0.86), (124, 0.80), (104, 0.775)], 0.20), ([(172, 0.80), (146, 0.745), (118, 0.725)], 0.22)]


# Of the jeans: bunches round the knee and over the cuff, from either seam to the shin. Turn to the outside.
DENIM = [([(-80, 0.472), (-30, 0.444), (18, 0.436)], 0.34), ([(100, 0.460), (60, 0.432), (8, 0.408)], 0.40), ([(-95, 0.404), (-45, 0.378), (-4, 0.374)], 0.34), ([(108, 0.384), (60, 0.350), (4, 0.338)], 0.44), ([(-108, 0.348), (-60, 0.320), (-10, 0.310), (30, 0.318)], 0.42),
         ([(96, 0.326), (52, 0.296), (6, 0.284)], 0.40), ([(100, 0.432), (140, 0.414), (178, 0.422)], 0.36), ([(112, 0.362), (150, 0.336), (178, 0.340)], 0.38), ([(-178, 0.392), (-140, 0.374), (-106, 0.390)], 0.34), ([(-178, 0.306), (-140, 0.296), (-104, 0.312)], 0.36)]


def drape(turn, y, folds=FOLDS):
    """How light the folds make the cloth: a dark valley with a lit, softer ridge above it."""
    turn = np.degrees((turn + np.pi) % (2 * np.pi) - np.pi)
    if folds is FOLDS:
        turn, y = np.abs(turn), y + 0.010 * np.sin(np.sign(turn) * 1.3 + turn * 0.02)
    out = np.zeros(len(y))
    for path, deep in folds:
        q = np.array(sorted(path), float)
        at = body.PchipInterpolator(q[:, 0], q[:, 1])(np.clip(turn, q[0, 0], q[-1, 0]))
        ends = step(q[0, 0] - 6, q[0, 0] + 9, turn) * step(q[-1, 0] + 6, q[-1, 0] - 9, turn)
        d = y - at
        out += ends * deep * (0.60 * np.exp(-(((d - 0.022) / 0.017) ** 2)) - 0.9 * np.exp(-((d / 0.0125) ** 2)))
    return np.exp(out)


def dress_paint(where, normal, kind, local, base=paint.dress_paint):
    # One back pocket on each half of the seat: the outer band of the leg only.
    turn = (local[:, 0] + np.pi) % (2 * np.pi) - np.pi
    inner = (kind == "leg") & (turn < -np.radians(108)) & (local[:, 1] > 0.492) & (local[:, 1] < 0.600)
    local = local.copy()
    local[inner, 0] = -np.radians(108)
    cloth = np.flatnonzero(kind == "shirt")
    out = base(where, normal, kind, local)
    cloth = cloth[kind[cloth] == "shirt"]
    out[cloth] *= drape(local[cloth, 0], local[cloth, 1])[:, None]
    rows = np.flatnonzero(kind == "leg")
    out[rows] *= drape(local[rows, 0], local[rows, 1], DENIM)[:, None]
    rows = np.flatnonzero(kind == "sock")
    # Ribbed charcoal wool: dark as in the picture, but cloth and not a hole.
    out[rows] = np.array([0.215, 0.190, 0.175]) * (1 + 0.22 * np.sin(local[rows, 0] * 2 * np.pi * 30) + 0.10 * noise(where[rows], 60, 72))[:, None]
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
    # The rolled rim catches the light, the bowl behind it lies in shade.
    rows = np.flatnonzero(done[3] == "ear")
    far = np.linalg.norm((to_head(done[1][rows]) - body.EAR - [0.006, 0.004, 0.0]) * [1.25, 0.86, 0], axis=1)
    fold = 1 - 0.26 * step(0.021, 0.008, far) - 0.26 * np.exp(-(((far - 0.029) / 0.004) ** 2)) + 0.12 * np.exp(-(((far - 0.038) / 0.005) ** 2))
    # The shade of the armpit would show as a brown smear once an arm is raised.
    sleeve_ = np.flatnonzero((done[3] == "sleeve") & (done[1][:, 1] > 0.925))
    for c in (done[4], done[5]):
        light = c[sleeve_].mean(1)
        c[sleeve_] *= np.clip(0.86 * np.median(light) / np.maximum(light, 0.02), 1, 2.5)[:, None]
        c[rows] *= fold[:, None] ** np.array([0.75, 1.1, 1.2])
    return done


def curls(where):
    """What the curls of the near tier show at each place of the far tiers' plain hair: the outermost one that way."""
    b = body.sculpt(0)
    f = b.f[b.part[b.f[:, 0]] == "lock"]
    dice = np.random.default_rng(3)
    f = f[dice.integers(0, len(f), 90000)]
    w = dice.dirichlet([1, 1, 1], len(f))[:, :, None]
    p, local = to_head((b.v[f] * w).sum(1)), b.local[f]
    turn = np.where(np.ptp(local[:, :, :1], axis=1) > 0.5, 1.0, 0.0)[:, None]
    local = ((local + np.dstack([turn * (local[:, :, :1] % 1 < 0.5), 0 * local[:, :, 1:]])) * w).sum(1)
    tone = hair_paint(p, local, np.full(len(p), "lock"), p)
    mid = np.array([body.HAIR_U, body.HAIR_V - 0.03, 0])
    far = np.linalg.norm(p - mid, axis=1)
    _, i = body.cKDTree(unit(p - mid)).query(unit(to_head(where) - mid), k=14)
    best = np.take_along_axis(i, np.argsort(-far[i], axis=1)[:, :4], 1)
    c = tone[best].mean(1)
    c = np.clip(c.mean(0) + (c - c.mean(0)) * 1.4, 0.05, 1)
    return np.clip(c * (0.62 + 0.38 * step(0.17, 0.215, far[best].mean(1)))[:, None] * 1.12, 0, 1)


def far_tier(b, uv, near, base=paint.far_tier):
    done = base(b, uv, near)
    where, kind = done[1], done[3]
    # The white undershirt below the sleeves, where it is no longer modelled.
    white = (kind == "arm") & (where[:, 1] > 0.846)
    hairy = np.isin(kind, paint.HAIR)
    tone = paint.grade(curls(where[hairy]))
    raw = kind == "wound"
    # The right forearm shares its paint with the left, so his bandage is only drawn up close.
    for c in (done[4], done[5]):
        c[white] = paint.grade(np.array([0.70, 0.68, 0.64]))
        c[hairy] = tone
        c[raw] = paint.grade(np.array([0.42, 0.045, 0.050]))
    return done


paint.stitches = stitches
paint.hair_paint, paint.face_paint, paint.knit, paint.shade, paint.shoe_paint, paint.dress_paint, paint.near_tier, paint.far_tier = hair_paint, face_paint, knit, shade, shoe_paint, dress_paint, near_tier, far_tier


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
        mine = b.part[b.f[:, 0]] == "wound"
        corner = dict(zip(b.f[mine].ravel().tolist(), up[mine].reshape(-1, 2).tolist()))
        v, f, rgb, role, n, joint, flesh = stumps(lod, [corner[i] for i in sorted(corner)])
        b.f, up = b.f[~mine], up[~mine]
        held = np.column_stack([np.arange(len(v)) + len(b.v), joint, np.ones(len(v))])
        np.savez(paint.CACHE / f"{NAME}.lod{lod}.npz", v=np.vstack([b.v, v]) * size, f=np.vstack([b.f, f + len(b.v)]), uv=np.vstack([up.reshape(-1, 2), flesh.reshape(-1, 2)]),
                 rgb=np.vstack([np.ones((len(b.v), 3)), rgb]), w=np.vstack([flat, held]), role=np.concatenate([b.role, role]), n=np.vstack([b.n, n]))
        print("  ", len(b.f) + len(f), "triangles with the raw ends")
        print("  ", [Path(f"{path.with_suffix('')}{s}").stat().st_size // 1024 for s in (".webp", ".mid.webp", ".low.webp")], "KB")


if __name__ == "__main__":
    main()
