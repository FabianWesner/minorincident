"""Seated shelter survivor: a freckled boy in a sand polo with an open collar, a leather watch, cuffed jeans, trainers.

    nice -n 10 ~/.venvs/3dpipeline/bin/python assets/skin.shelter-survivor.sitting/figure.py

He stands on the resting survivor's body (skin.shelter-survivor.lying), which shares his rig and picture frame: arms, hands,
trousers, shoes, raw ends, unwrapping and tiers are that figure's own functions. His own are the hair, traced from his
picture, the slimmer jaw and heavier brows, the open collar with its two stripes, the plain placket, the watch and all colours.
"""

from pathlib import Path
import sys

import numpy as np

HERE = Path(__file__).resolve().parent
ROOT = HERE.parents[1]
sys.path[:0] = [str(ROOT / "assets/skin.shelter-survivor.lying"), str(ROOT / "tools/blender/figures")]
import paint  # noqa: E402
import sculpt as body  # noqa: E402
from paint import FLESH, line, mix, noise, seam, stitches  # noqa: E402
from sculpt import EYE_V, EYE_W, PLAIN, UNDER, WHOLE, on_shirt, raised, rigid, spow, step, to_head, tube, unit  # noqa: E402

paint.NAME, paint.PICTURE = "shelter-survivor.sitting", HERE / "paint/target.webp"
paint.BUMPER = np.array([0.640, 0.570, 0.500])
paint.MOLE = 0.0
paint.STRANDS = (0.14, 0.26, 0.60)
paint.CLOTH = np.array([0.625, 0.560, 0.495])
paint.THREAD = np.array([0.790, 0.700, 0.600])
paint.FRECKLES = ((0.026, -0.038, 0.0026), (0.030, -0.046, 0.0024), (0.022, -0.055, 0.0026), (0.012, -0.048, 0.0033))

# ---------------------------------------------------------------- shape: tables
# A narrower jaw and a rounder chin than his neighbour's.
body.FACE = [
    (0.001, 0.036, 0.096, -0.050), (0.007, 0.054, 0.120, -0.075), (0.017, 0.073, 0.137, -0.090), (0.035, 0.092, 0.151, -0.100), (0.061, 0.109, 0.159, -0.110),
    (0.092, 0.118, 0.161, -0.120), (0.127, 0.120, 0.160, -0.125), (0.167, 0.117, 0.156, -0.125), (0.207, 0.110, 0.148, -0.120), (0.257, 0.095, 0.130, -0.105),
]
# The collar lies open: its points stand further apart and further down.
body.COLLAR = [
    [(-0.062, 1.080, 0.0), (-0.042, 1.080, 0.050), (0.014, 1.066, 0.060), (0.066, 1.040, 0.036), (0.108, 0.988, 0.003)],
    [(-0.090, 1.130, 0.0), (-0.058, 1.130, 0.070), (0.014, 1.114, 0.084), (0.076, 1.074, 0.054), (0.119, 1.000, 0.007)],
    [(-0.108, 1.112, 0.0), (-0.074, 1.112, 0.086), (0.016, 1.093, 0.104), (0.088, 1.050, 0.088), (0.129, 0.982, 0.040)],
    [(-0.128, 1.070, 0.0), (-0.092, 1.070, 0.102), (0.016, 1.056, 0.128), (0.094, 1.018, 0.110), (0.126, 0.944, 0.078)],
]
body.BUTTONS = ()
body.POCKET = (9.0, *body.POCKET[1:])  # none: off his body
OPEN = 0.984  # where the shirt closes below the throat

# Locks as his picture shows them: pixels along the lock, and how far they stand off the mass; half width; steps.
LOCKS = [
    # horns along the top, from the back to his left
    ([(356, 218, 0.000), (332, 216, 0.030), (314, 206, 0.044), (312, 180, 0.060)], 0.031, 6, WHOLE),
    ([(436, 214, 0.000), (388, 222, 0.040), (352, 206, 0.058), (343, 156, 0.082)], 0.042, 7, WHOLE),
    ([(432, 194, 0.000), (400, 186, 0.032), (370, 187, 0.040), (354, 200, 0.036)], 0.026, 6, PLAIN),
    ([(464, 208, 0.000), (426, 202, 0.042), (408, 174, 0.060), (429, 132, 0.080)], 0.042, 7, WHOLE),
    ([(552, 184, -0.010), (532, 156, 0.026), (500, 146, 0.040), (466, 166, 0.044)], 0.040, 7, PLAIN),
    ([(588, 196, -0.022), (588, 150, 0.032), (566, 124, 0.056), (532, 108, 0.076)], 0.038, 7, WHOLE),
    ([(598, 216, -0.022), (616, 188, 0.036), (632, 174, 0.056), (641, 152, 0.072)], 0.031, 6, WHOLE),
    # the roll along the parting, its tip turned up to his right
    ([(562, 188, 0.004), (520, 202, 0.048), (480, 208, 0.060), (456, 194, 0.066), (451, 160, 0.080)], 0.042, 7, PLAIN),
    # the great smooth sweep over his brow, and the hair it lies on
    ([(596, 184, 0.012), (556, 200, 0.056), (518, 230, 0.068), (504, 266, 0.062), (526, 284, 0.054)], 0.050, 8, WHOLE),
    ([(604, 194, 0.012), (586, 232, 0.060), (558, 268, 0.066), (524, 288, 0.054), (500, 280, 0.046)], 0.050, 8, WHOLE),
    ([(608, 204, 0.006), (614, 240, 0.044), (602, 276, 0.046), (566, 298, 0.036)], 0.038, 7, WHOLE),
    ([(580, 196, -0.010), (530, 222, 0.028), (506, 262, 0.034), (512, 292, 0.024)], 0.060, 6, UNDER),
    # beside it, rolled one over the other
    ([(502, 220, 0.008), (462, 220, 0.046), (424, 232, 0.054), (402, 258, 0.050)], 0.036, 7, PLAIN),
    ([(508, 246, 0.008), (474, 278, 0.040), (434, 286, 0.048), (404, 258, 0.064)], 0.037, 7, PLAIN),
    ([(448, 230, 0.000), (412, 266, 0.032), (376, 270, 0.044), (359, 230, 0.070)], 0.034, 7, PLAIN),
    ([(486, 286, 0.004), (442, 318, 0.026), (404, 316, 0.034), (380, 276, 0.054)], 0.034, 7, PLAIN),
    ([(512, 262, 0.016), (490, 288, 0.028), (474, 312, 0.030), (462, 340, 0.040)], 0.025, 6, UNDER),
    # in front of the ear, and over it
    ([(400, 316, 0.014), (400, 352, 0.022), (406, 388, 0.032), (420, 430, 0.044)], 0.021, 6, PLAIN),
    ([(410, 306, 0.004), (366, 326, 0.034), (340, 350, 0.030), (350, 370, 0.014)], 0.034, 6, UNDER),
    # behind it, tips flicked back
    ([(384, 232, 0.000), (328, 254, 0.040), (284, 262, 0.060), (268, 224, 0.074)], 0.046, 7, WHOLE),
    ([(356, 294, 0.000), (304, 316, 0.036), (270, 314, 0.056), (255, 278, 0.070)], 0.040, 7, WHOLE),
    ([(350, 330, 0.000), (310, 352, 0.028), (286, 352, 0.044), (274, 326, 0.056)], 0.031, 6, WHOLE),
    ([(376, 270, 0.000), (344, 290, 0.030), (318, 300, 0.036), (304, 290, 0.036)], 0.032, 6, UNDER),
    ([(336, 356, 0.000), (312, 378, 0.024), (300, 398, 0.034), (296, 420, 0.046)], 0.028, 6, PLAIN),
    ([(332, 366, 0.000), (332, 408, 0.014), (352, 444, 0.016), (400, 472, 0.012)], 0.030, 7, PLAIN),
    # over his left temple, falling to the brow
    ([(604, 210, -0.012), (646, 232, 0.026), (662, 282, 0.030), (636, 330, 0.024)], 0.048, 7, WHOLE),
    ([(612, 252, 0.004), (636, 292, 0.026), (630, 332, 0.020), (604, 356, 0.010)], 0.038, 7, UNDER),
]
body.LOCKS = LOCKS
body.BEHIND = body.rows_behind()
body.ROUND = 7


def rim_v(turn, base=body.rim_v):
    """The mass under the locks starts higher over his brow: the fringe hides it."""
    a = np.degrees(np.abs((turn + np.pi) % (2 * np.pi) - np.pi))
    return base(turn) + 0.022 * step(50, 25, a)


body.rim_v = rim_v


def trunk_weights(points):
    """The hem hangs from the hips alone. A share of the thighs broke it over his lap: the crowd keeps two joints a corner."""
    return [body.between("hip", "torso", step(0.660, 0.800, p[1])) for p in points]


body.trunk_weights = trunk_weights
# Inside the open collar the shirt closes on the throat.
body.TRUNK = [*body.TRUNK[:-1], (1.098, 0.070, 0.058, -0.066)]


def raw_ends(base=body.raw_ends):
    """The open collar shows the neck further down than his neighbour's: its raw end reaches into the shirt."""
    return [(*row[:5], 0.125, row[6]) if row[0] == "head" else row for row in base()]


body.raw_ends = raw_ends


# ---------------------------------------------------------------- shape: sheets
def shirt(g, base=body.shirt):
    """No undershirt, pocket or button strip: bare throat between the points of the collar."""
    grid = g.grid
    g.grid = lambda part, *rest, **more: None if part in ("tee", "pocket", "placket") else grid(part, *rest, **more)
    base(g)
    g.grid = grid


def watch(g):
    """A leather strap on the left wrist, the face to the outside."""
    if g.lod:
        return
    mid, way = np.array([0.0125, 0.678, -0.2970]), unit(np.array([0.03, -1.0, -0.02]))
    n = 9
    ring = lambda t, r: tube([(*(mid + way * t), r, r), (*(mid + way * (t + 0.01)), r, r)], n, up=(0.5, 0, -0.86))[0]
    hold = rigid("foreArmL")
    rows = [ring(-0.018, 0.041), ring(-0.017, 0.0525), ring(0.017, 0.0500), ring(0.018, 0.039)]
    g.grid("strap", rows, hold, out=np.repeat([mid + way * t for t in (-0.010, 0, 0, 0.010)], n, 0))
    out = unit(np.array([0.50, 0.03, -0.86]))
    across = unit(np.cross(way, out))
    m = 10
    a = np.arange(m) * 2 * np.pi / m
    disc = lambda r, o: mid + out * o + (np.cos(a) * r)[:, None] * way + (np.sin(a) * r)[:, None] * across
    g.grid("watch", [disc(0.0270, 0.042), disc(0.0275, 0.0570), disc(0.0225, 0.0600)], hold, caps=(False, True), out=mid)


def arms(g, base=body.arms):
    base(g)
    watch(g)


body.shirt, body.arms = shirt, arms

# ---------------------------------------------------------------- paint
paint.GRIME = [0.70, 0.68, 0.63]
paint.GAIN.update(collar=2.1, strap=1.1, watch=1.6)
paint.FAMILY.update(strap="none", watch="none")


def throat(p):
    """1 where the open shirt shows skin."""
    s = np.linspace(0.45, 1, 40)
    edge = body.collar_row(1, s)
    rise = np.argsort(edge[:, 1])
    half = np.interp(p[:, 1], np.append(OPEN, edge[rise, 1]), np.append(0.0, edge[rise, 2]))
    return (np.abs(p[:, 2]) < half) & (p[:, 0] > 0) & (p[:, 1] > OPEN)


def face_paint(h, fear, lod, base=paint.face_paint):
    c = base(h, fear, lod)
    v, w = h[:, 1], h[:, 2]
    front = step(0.03, 0.08, h[:, 0])
    # Heavy, straight brows over calm eyes.
    if not fear:
        for side in (-1, 1):
            x, y = w * side - EYE_W, v - EYE_V
            brow = paint.stroke(x, y, [(-0.029, 0.0480, 0.0064), (-0.014, 0.0515, 0.0080), (0.006, 0.0518, 0.0074), (0.024, 0.0455, 0.0054), (0.040, 0.0350, 0.0016)])
            mix(c, [0.200, 0.125, 0.090], front * brow * (0.92 + 0.12 * np.sin(x * 2200 + y * 900)))
    return c


def dress_paint(where, normal, kind, local, base=paint.dress_paint):
    out = base(where, normal, kind, local)
    rows = np.flatnonzero(np.isin(kind, ("tee", "shirt")))
    p = where[rows]
    bare = throat(p)
    # The undershirt his neighbour wears there is cloth again, or skin: near_tier paints "neck" itself.
    white = (kind[rows] == "tee") & ~bare
    out[rows[white]] = paint.knit(p[white])
    kind[rows[white]], kind[rows[bare]] = "shirt", "neck"
    # The front closes under a flap: its edge and a short row of stitches.
    rows = np.flatnonzero((kind == "shirt") & (where[:, 0] > 0.05) & (where[:, 1] > 0.86))
    p, c = where[rows], out[rows]
    flap = (p[:, 1] > 0.902) & (p[:, 1] < OPEN + 0.004)
    seam(c, np.where(flap, p[:, 2] - 0.005, 1), 0.0026, 0.75)
    stitches(c, np.where(flap, p[:, 2] + 0.018, 1), p[:, 1], paint.THREAD, 0.0014, 0.008)
    seam(c, np.where(np.abs(p[:, 2] + 0.007) < 0.012, p[:, 1] - 0.902, 1), 0.0020, 0.5)
    out[rows] = c
    # Collar: teal inside and yellow over the fold, round the back of the neck.
    rows = np.flatnonzero(np.isin(kind, ("collar", "lining")) & (local[:, 1] <= 1))
    p, s, v = where[rows], local[rows, 0], local[rows, 1]
    c = paint.knit(np.column_stack([0 * v, v * 0.11, s * 0.36]), 3) * 1.05
    # The weave is finer than the map: at full strength it turned into broad bars.
    c += (c.mean(0) - c) * 0.65
    paint.lit_front(c, normal[rows], paint.WARM, 1.0)
    stitches(c, (v - 0.665) * 0.11, np.abs(s) * 0.36, paint.THREAD, 0.0014, 0.008)
    stitches(c, np.where((v > 0.28) & (v < 0.68), (0.965 - np.abs(s)) * 0.36, 1), v * 0.25, paint.THREAD, 0.0014, 0.008)
    back = step(0.72, 0.69, np.abs(s) + 0.10 * (v - 0.3))
    fibre = (1 + 0.16 * noise(p, 60, 46) + 0.16 * noise(p, 150, 49))[:, None]
    for tint, share in (([0.780, 0.500, 0.090], step(0.520, 0.500, v) * back), ([0.280, 0.500, 0.520], step(0.320, 0.300, v) * back)):
        c += (np.array(tint) * fibre - c) * share[:, None]
    c[v > 0.80] *= 0.55
    out[rows] = c
    # ---- watch
    rows = np.flatnonzero(kind == "strap")
    p, around, v = where[rows], local[rows, 0], local[rows, 1]
    c = np.array([0.370, 0.215, 0.140]) * (1 + 0.35 * noise(p, 60, 57) + 0.3 * noise(p, 130, 58))[:, None]
    for at in (0.42, 0.58):
        stitches(c, (v - at) * 0.09, around * 0.29, [0.56, 0.37, 0.24], 0.0012, 0.009)
    c *= (1 - 0.45 * np.clip(line(v, 0.34, 0.03) + line(v, 0.66, 0.03), 0, 1))[:, None]
    out[rows] = c
    rows = np.flatnonzero(kind == "watch")
    p, v = where[rows], local[rows, 1]
    if len(rows):
        hub = p[v > 0.98].mean(0)
        far = np.linalg.norm(p - hub, axis=1)
        c = np.tile([0.285, 0.170, 0.115], (len(p), 1))
        mix(c, [0.640, 0.590, 0.520], step(0.55, 0.62, v))
        mix(c, [0.830, 0.800, 0.730], step(0.0205, 0.0195, far) * (v > 0.7))
        mix(c, [0.10, 0.08, 0.07], (v > 0.7) * np.maximum(step(0.0018, 0.0010, np.abs(p[:, 1] - hub[1])) * (p[:, 0] > hub[0]) * step(0.014, 0.013, far), step(0.0018, 0.0010, np.abs(p[:, 0] - hub[0])) * (p[:, 1] > hub[1]) * step(0.011, 0.010, far)))
        out[rows] = c
    return out


def sky(v, f, p, n, base=paint.sky):
    """What the hem covers comes to light when he sits down."""
    lap = (np.abs(p[:, 2]) < 0.20) & (p[:, 1] > 0.50) & (p[:, 1] < 0.72)
    return np.maximum(base(v, f, p, n), 0.45 * lap)


# Blood across him, from his left shoulder down to the right thigh: across, height, across, height, half width.
STREAKS = ((-0.105, 1.000, 0.030, 0.800, 0.0170), (-0.045, 0.985, 0.052, 0.845, 0.0085), (-0.030, 0.850, 0.100, 0.640, 0.0140), (0.070, 0.770, 0.118, 0.690, 0.0065), (0.062, 0.590, 0.118, 0.480, 0.0130))
BRUISE = [0.560, 0.345, 0.200]


def wear(sick, colour, where, kind, base=paint.wear):
    """Diagonal streaks on shirt and jeans, a raw band round each arm below the sleeve."""
    cloth = np.flatnonzero(np.isin(kind, ("shirt", "collar", "placket", "sleeve", "lining", "leg", "seat", "cuff")))
    p = where[cloth]
    ragged = 0.0045 * noise(p, 45, 131) + 0.0025 * noise(p, 120, 132)
    hit = np.zeros(len(p))
    for z0, y0, z1, y1, half in STREAKS:
        way = np.array([z1 - z0, y1 - y0])
        long = np.hypot(*way)
        way /= long
        q = np.column_stack([p[:, 2] - z0, p[:, 1] - y0])
        t, off = q @ way / long, np.abs(q @ [-way[1], way[0]])
        # Blunt where it struck, thin where it ran out.
        wide = half * (1 - 0.65 * step(0.45, 1.0, t)) * step(-0.05, 0.03, t) * step(1.04, 0.96, t)
        hit = np.maximum(hit, step(0.0015, -0.0015, off + ragged - wide) * (wide > 0.002))
    hit *= p[:, 0] > 0.0
    dry = colour[cloth] * [0.88, 0.84, 0.79]
    sick[cloth] = dry + (np.array([0.42, 0.05, 0.05]) - dry) * hit[:, None]
    base(sick, colour, where, kind)
    # Fresh enough to stay red on the dusty cloth.
    sick[cloth] += np.array([0.110, 0.012, 0.012]) * hit[:, None]
    rows = np.flatnonzero(raw(where, kind))
    p = where[rows]
    c = np.array(BRUISE) * (1 + 0.30 * noise(p, 40, 135) + 0.25 * noise(p, 110, 136))[:, None]
    mix(c, [0.430, 0.170, 0.110], step(0.10, 0.45, noise(p, 26, 137)) * 0.55)
    sick[rows] = c


def raw(where, kind):
    out = kind == "arm"
    p = where[out]
    out[out] = np.abs(p[:, 1] - 0.796 + 0.060 * noise(p, 14, 133) + 0.030 * noise(p, 60, 134)) < 0.022 * step(-0.075, 0.0, p[:, 0])
    return out


def patches(p):
    return np.zeros(len(p))


def far_tier(b, uv, near, source, base=paint.far_tier):
    done = base(b, uv, near, source)
    where, kind = done[1], done[3]
    band = kind == "collar"
    rim = band & (where[:, 0] < 0.055)
    high = where[:, 1] > np.interp(where[:, 0], [-0.12, 0.02, 0.06], [1.100, 1.092, 1.072])
    bare = (kind == "shirt") & throat(where)
    kind[bare] = "neck"
    wrist = (kind == "arm") & (where[:, 2] < 0) & (np.abs(where[:, 1] - 0.678) < (0.018, 0.024)[b.lod - 1])
    for c in (done[4], done[5]):
        c[rim] = paint.grade(np.array([0.780, 0.500, 0.090]))
        c[rim & high] = paint.grade(np.array([0.280, 0.500, 0.520]))
        if b.lod == 2:
            c[(kind == "shirt") & (where[:, 1] > 1.055) & (where[:, 0] < -0.05)] = paint.grade(np.array([0.780, 0.500, 0.090]))
        c[bare] = paint.grade(FLESH * 0.94)
        c[wrist] = paint.grade(np.array([0.370, 0.215, 0.140]))
    return done


paint.face_paint, paint.dress_paint, paint.patches, paint.far_tier, paint.sky, paint.wear, paint.raw = face_paint, dress_paint, patches, far_tier, sky, wear, raw


if __name__ == "__main__":
    paint.main()
