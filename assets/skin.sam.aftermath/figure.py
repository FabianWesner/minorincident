"""Sam the hunter: olive cap with a pine badge, brown curls and full beard, linen shirt under a canvas pocket vest,
brown cargo trousers with a bound shin, lugged boots.

    sh tools/blender/figures/reuse/stage.sh sam.aftermath dale.aftermath

He stands on Dale's body (skin.dale.aftermath): trunk, armholes, sleeves, hands, trousers, boots, raw ends, unwrapping and
tiers are Dale's own functions. Modelled or painted anew: cap and peak, badge, curls, fringe, beard, a younger face with
wide eyes, the vest's skirt, pockets and leather tabs, and every cloth. `main` moves the body onto Sam's 0.6 % taller rig.
"""

import json
from pathlib import Path
import sys

import numpy as np

HERE = Path(__file__).resolve().parent
ROOT = HERE.parents[1]
sys.path[:0] = [str(ROOT / "assets/skin.dale.aftermath"), str(ROOT / "tools/blender/figures")]
import paint  # noqa: E402
import sculpt as body  # noqa: E402
from authored import curve, line, mix, noise, rigid, side_of, step, stroke, unit  # noqa: E402
from paint import flesh, folds, groove, sewn, twill, worn  # noqa: E402
from sculpt import EYE_V, EYE_W, J, from_head, front_at, on_hair, to_head, trunk_at, trunk_weights  # noqa: E402

NAME = "sam.aftermath"

# ---------------------------------------------------------------- shape: tables
body.EYE_RW = paint.EYE_RW = EYE_RW = 0.0278
body.EYE_RV = paint.EYE_RV = EYE_RV = 0.0238
MOUTH_W = body.MOUTH_W
# A cap with a full crown and a long peak, bent down at its sides.
body.CAP_TOP, body.DOME, body.REACH = 0.354, 2.45, 0.128
body.POCKETS = ()
body.SLEEVE = [*body.SLEEVE[:3], (-0.011, 0.890, 0.203, 0.085, 0.099), (0.000, 0.822, 0.228, 0.081, 0.093), *body.SLEEVE[5:]]


def smile(w):
    """Lips pressed together, the corners a little down."""
    w = np.asarray(w, float)
    return body.MOUTH_V - 0.0035 * np.minimum(np.abs(w / MOUTH_W), 1.5) ** 2 + 0.05 * w


def open_at(y):
    """The vest is shut at the waist and opens in a V towards the collar."""
    return np.interp(y, [0.68, 0.76, 0.80, 0.86, 0.90, 0.94, 0.98, 1.02], [0.003, 0.004, 0.012, 0.030, 0.045, 0.064, 0.084, 0.070])


def peak(across, along, span=54, sink=0.0):
    a = np.asarray(across, float)
    root = body.cap_at(a * np.radians(span), np.full_like(a, 0.02))
    out = np.stack([np.ones_like(a), 0 * a, 0.30 * a], -1)
    drop = 0.021 * np.sin(np.clip(along, 0, 1) * np.pi * 0.80) - 0.002 * along**2 - 0.066 * along * np.abs(a) ** 1.9 * (1 - 0.55 * np.abs(a) ** 5) - 0.002
    q = root + out * (body.reach_at(a) * along)[..., None]
    q[..., 1] += drop - 0.012 * np.abs(a) ** 6 - sink * (1 - along) ** 0.7
    return q


body.smile = paint.smile = smile
body.open_at, body.peak = open_at, peak

# Curls: bearing, height and distance from the scalp along each; then half width.
SIDE = [
    # before the ear, down into the beard
    ([(44, 0.216, 0.012), (51, 0.196, 0.034), (60, 0.170, 0.040), (66, 0.142, 0.036), (62, 0.112, 0.034)], 0.023),
    # over the ear, tips flicked out and up
    ([(56, 0.218, 0.004), (70, 0.204, 0.030), (88, 0.186, 0.044), (107, 0.166, 0.056), (124, 0.172, 0.074)], 0.036),
    ([(80, 0.216, 0.006), (96, 0.192, 0.040), (113, 0.158, 0.056), (129, 0.138, 0.066), (144, 0.148, 0.084)], 0.037),
]
FRINGE = [
    ([(2, 0.226, 0.012), (11, 0.208, 0.030), (21, 0.190, 0.034), (33, 0.180, 0.032)], 0.0175),
    ([(22, 0.222, 0.012), (31, 0.203, 0.032), (41, 0.183, 0.036), (51, 0.160, 0.032)], 0.0190),
]
# Root bearing and height, swing, length, lift of the tip, half width: an upper and a lower row behind the ears.
FALL = [
    (104, 0.208, 17, 0.100, 0.034, 0.037), (124, 0.208, 14, 0.114, 0.030, 0.039), (144, 0.208, 12, 0.122, 0.034, 0.040), (163, 0.208, 11, 0.114, 0.030, 0.040), (180, 0.206, 8, 0.100, 0.028, 0.037),
    (112, 0.142, 14, 0.086, 0.026, 0.035), (131, 0.136, 12, 0.098, 0.024, 0.036), (150, 0.134, 11, 0.100, 0.026, 0.037), (170, 0.130, 10, 0.098, 0.024, 0.037),
]
UPPER = 5


def fallen(i, side):
    """One curl: out from under the cap, down, and hooked up again at its tip. No two alike, and the sides differ."""
    turn, v, swing, long, lift, w = FALL[i]
    a = np.sin(np.array([1.7, 3.1, 4.3, 5.9]) * (i + 1) + 2.3 * side)
    turn, swing, long = turn + 4 * a[0], swing * (1.15 + 0.5 * a[1]), long * (1 + 0.15 * a[2])
    bow, fall = np.array([0.0, 0.05, 0.30, 0.80, 1.40]), np.array([0.0, 0.34, 0.74, 1.0, 0.93 - 0.08 * a[3]])
    off = np.array([0.006, 0.040, 0.048, 0.046, 0.046 + lift]) - 0.010 * (i >= UPPER)
    return np.column_stack([turn + swing * bow, v - long * fall, off]), w * (1 + 0.10 * a[3])


def hair(g, base=body.hair):
    if g.lod:
        # No slit under the cap: the far tiers' hair runs on up inside it.
        grid = g.grid

        def tall(part, rings, *rest, **more):
            if part == "hair":
                rings = np.array(rings)
                rings[-1] = from_head(to_head(rings[-1]) * [0.93, 1, 0.93] + [0, 0.034, 0])
            grid(part, rings, *rest, **more)

        g.grid = tall
        base(g)
        g.grid = grid
        return
    lock, body.lock = body.lock, lambda *a, **k: None  # Dale's own locks stay out; his scalp is used.
    base(g)
    body.lock = lock

    def one(side):
        for i, (rows, w) in enumerate(SIDE):
            q = np.array(rows, float) + np.outer(np.linspace(0, 1, len(rows)) ** 2, [4, 0.006, 0.010]) * np.sin(2.1 * i + 1.4 * side)
            lock(g, on_hair(*q.T) * [1, 1, side], w, 0.01 * i, steps=6, cols=4 if i else 3, high=0.62, ends=(0.60, 0.26))
        for i, (rows, w) in enumerate(FRINGE):
            q = np.array(rows, float) + [3 * side, 0.002 * side, 0]
            lock(g, on_hair(*q.T) * [1, 1, side], w, 0.01 * (12 + i), steps=5, cols=3, high=0.50, ends=(0.80, 0.08), lined=False)
        for i in range(len(FALL)):
            rows, w = fallen(i, side)
            lock(g, on_hair(*rows.T) * [1, 1, side], w, 0.01 * (len(SIDE) + i), steps=6, cols=4 if i < UPPER else 3, high=0.62, ends=(0.74, 0.26), belly=(0.28, 0.66), lined=i < UPPER)

    g.both(one)


def beard_low(turn):
    return np.interp(np.abs(turn), [0, 20, 45, 70, 90], [-0.0190, -0.0175, -0.0070, 0.0200, 0.0620])


def beard_top(turn):
    return np.interp(np.abs(turn), [0, 12, 24, 34, 48, 62, 76, 90], [0.0405, 0.0425, 0.0590, 0.0690, 0.0740, 0.1050, 0.1480, 0.1560])


BADGE_AT, BADGE_K, BADGE_W, BADGE_H = 0.10, (0.17, 0.60), 0.034, 0.030


def cap(g, base=body.cap):
    grid = g.grid

    def tapered(part, rings, *rest, **more):
        if part == "band":
            return
        if part in ("peak", "lining") and not g.lod:
            # Its thickness runs out where it meets the cap at the sides.
            q, a = to_head(np.array(rings)), np.abs(more["local"][: len(rings[0]), 0])
            q[..., 1] += (0.0205 if part == "lining" else 0.0) * a**5
            q[-1, :, 1] += (0.013 - (0.0205 if part == "lining" else 0.0)) * a**5
            rings = from_head(q)
        grid(part, rings, *rest, **more)

    g.grid = tapered
    base(g)
    g.grid = grid
    if g.lod:
        return
    # The badge: a sewn patch that follows the crown.
    x, y = np.array([-1.0, -0.94, 0, 0.94, 1.0]), np.array([0.0, 0.04, 0.5, 0.96, 1.0])
    rows, local = [], []
    for j, v in enumerate(y):
        k = BADGE_K[0] + (BADGE_K[1] - BADGE_K[0]) * v
        r = 0.158 * np.sqrt(1 - k**body.DOME) ** 0.92
        up = 0.0050 * ((np.abs(x) < 0.99) & (0 < j < 4)) - 0.0012
        rows.append(np.stack([body.cap_at(np.array(BADGE_AT + a * BADGE_W / r), np.array(k), o) for a, o in zip(x, up)]))
        local += [(a, v * 2 - 1) for a in x]
    g.grid("badge", from_head(rows), rigid("head"), closed=False, out=from_head([-0.045, 0.22, 0]), local=np.array(local))


def skirted(y):
    """How far the vest's skirt stands off the trunk."""
    return np.interp(y, [0.596, 0.610, 0.645, 0.692], [0.021, 0.023, 0.0150, 0.0065])


def on_cloth(y, z, off):
    y, z = np.broadcast_arrays(np.asarray(y, float), np.asarray(z, float))
    base = np.where(y > 0.692, 0.011, skirted(y))
    return front_at(y, z, base + off)


def patch(g, part, side, zs, ys, high, lean=0.0):
    """A pocket or tab: a soft-edged piece of cloth that follows the vest. zs and ys are its edges."""
    x = np.array([-1.0, -0.93, -0.33, 0.33, 0.93, 1.0])
    y = np.array([-1.0, -0.92, 0.88, 1.0])
    mid, half = (zs[0] + zs[1]) / 2, (zs[1] - zs[0]) / 2
    rows = [on_cloth((ys[0] + ys[1]) / 2 + (ys[1] - ys[0]) / 2 * v - 0.006 * x**2 * lean, mid + half * x, np.where((np.abs(x) < 0.99) & (abs(v) < 0.99), high * (1.0 - 0.10 * x**2), -0.002)) * [1, 1, side] for v in y]
    u, v = np.meshgrid(x, y)
    g.grid(part, rows, trunk_weights, closed=False, out=np.tile([[-0.02, np.mean(ys), 0.05 * side]], (24, 1)), local=np.column_stack([u.ravel(), v.ravel()]))


def press(g, at, out, r=0.0095, hold=trunk_weights):
    """A brass press stud."""
    a = np.arange(5) * np.pi / 2.5
    u = unit(np.cross([0, 1, 0], out))
    v = np.cross(out, u)
    ring = lambda k, h: at + (np.cos(a) * r * k)[:, None] * u + (np.sin(a) * r * k)[:, None] * v + out * h
    spot = np.column_stack([np.cos(a), np.sin(a)])
    g.grid("press", [ring(1.0, -0.002), ring(0.80, 0.0050)], hold, caps=(False, True), out=at - out * 0.03, local=np.vstack([spot, spot * 0.8, [[0, 0]]]))


CHEST, HIP, TAB = ((0.038, 0.128), (0.716, 0.838)), ((0.034, 0.142), (0.618, 0.690)), ((0.074, 0.126), (0.856, 0.962))


def collar_row(k, s, base=body.collar_row):
    """Dale's fold steps out onto the vest between two columns and tears there; this one leans out over four."""
    from scipy.interpolate import PchipInterpolator

    if k < 2:
        return base(k, s)
    p = PchipInterpolator([0, 0.35, 0.62, 0.84, 1.0], np.array(body.COLLAR[k]), axis=0)(np.abs(s))
    least = front_at(p[:, 1], np.minimum(p[:, 2], 0.120), 0.040)[:, 0]
    p[:, 0] += step(0.42, 0.80, np.abs(s)) * np.maximum(least - p[:, 0], 0)
    return p * np.column_stack([np.ones(len(s)), np.ones(len(s)), np.where(s < 0, -1.0, 1.0)])


body.collar_row = collar_row


def trunk(g, base=body.trunk):
    if g.lod:
        return base(g)
    grid, count = g.grid, [0]

    def vest(part, rings, *rest, **more):
        if part in ("zip", "pull", "strap", "buckle"):
            return
        if part == "shirt":
            count[0] += 1
            if len(rings) == 6 and len(rings[0]) == 9:
                # What is the shirt's hem on Dale is the gathered skirt of this vest.
                t, side = np.linspace(0, np.pi, 9), np.sign(np.asarray(rings[2])[:, 2].sum())
                ys = [0.624, 0.596, 0.610, 0.646, 0.692]
                rows = []
                for i, y in enumerate(ys):
                    r = trunk_at(t, np.full(9, y), -0.010 if i == 0 else skirted(y))
                    r += np.column_stack([np.cos(t), 0 * t, np.sin(t)]) * (0.0042 * np.sin(t * 9 + 0.6) * step(0.690, 0.62, y) * (i > 0) * (np.sin(t) > 0.1))[:, None]
                    r[[0, -1], 2] = 0
                    rows.append(r * [1, 1, side])
                more["local"] = np.column_stack([np.tile(t, 5), np.repeat(ys, 9)])
                more["out"] = np.vstack([rows[0] * [3, 1, 3], np.tile([[-0.01, 0.70, 0]], (36, 1))])
                return grid("skirt", rows, *rest, **more)
            # Its edges reach well under the vest, whose rows lie at other heights.
            r = np.array(rings)
            r[:, 2] = [front_at(p[1], np.sign(p[2]) * (open_at(p[1]) + 0.032), 0.0) for p in r[:, 2]]
            rings = r
        if part == "vest":
            # Its top ends below the fold of the collar, not in front of the neck.
            r = np.array(rings)
            r[8:, :, 1] -= np.array([[0.010], [0.024]]) * step(-0.09, -0.05, r[8:, :, 0])
            rings = r
        grid(part, rings, *rest, **more)

    # The back of the shoulder keeps its cloth: behind the binding no slit of shirt shows beside the yoke.
    drop = g.drop

    def yoke(first, gone):
        v = np.array(g.v)[np.array(g.f[first:])]
        drop(first, gone & ~((v[:, :, 1].max(1) > 0.940) & (v[:, :, 0].mean(1) < -0.07)))

    g.grid, g.drop = vest, yoke
    base(g)
    g.grid, g.drop = grid, drop

    def one(side):
        (z0, z1), (y0, y1) = CHEST
        patch(g, "pouch", side, (z0, z1), (y0, y1), 0.0125)
        patch(g, "flap", side, (z0 - 0.003, z1 + 0.003), (y1 - 0.044, y1 + 0.006), 0.0210, 1.0)
        patch(g, "flap", side, *HIP, 0.0165, 1.0)
        patch(g, "tab", side, *TAB, 0.0065)
        for y, z, h in ((y1 - 0.024, (z0 + z1) / 2, 0.019), (0.642, 0.088, 0.0145)):
            p, a, b = (on_cloth(y + q, z + r, h) for q, r in ((0, 0), (0, 0.004), (0.004, 0)))
            out = unit(np.cross(a - p, b - p))
            out = out if out[0] > 0 else -out
            press(g, p * [1, 1, side], out * [1, 1, side], 0.0100)
        # On the lid of the cargo pocket.
        t = np.array(0.60)
        p = body.leg_at(t, np.array(0.556), 0.0295) * [1, 1, side]
        k = side_of(side)
        press(g, p, unit(np.array([np.cos(t), 0.0, np.sin(t) * side])), 0.0100, lambda points: [body.leg_weights(q, k) for q in points])

    g.both(one)


def legs(g, base=body.legs):
    """Wider, fuller cargo pockets, and no tear."""
    grid = g.grid

    def fuller(part, rings, hold, *rest, **more):
        if part == "tear":
            return
        if part in ("cargo", "lid"):
            side, lid = np.sign(np.asarray(rings)[1, 2, 2]), part == "lid"
            lo, hi = (0.10, 1.56) if lid else (0.14, 1.52)
            ys, high = ((0.533, 0.539, 0.584, 0.592), 0.0275) if lid else ((0.402, 0.409, 0.475, 0.550), 0.0200)
            a = np.array([lo, lo + 0.05, (lo * 2 + hi) / 3, (lo + hi * 2) / 3, hi - 0.05, hi])
            rim_a = np.array([0, 1, 1.12, 1.12, 1, 0])
            rings = [body.leg_at(a, np.full(6, y), np.where(rim_a * e > 0, high * rim_a * e, -0.003)) * [1, 1, side] for y, e in zip(ys, (0, 1, 1, 0.3 if lid else 1))]
        grid(part, rings, hold, *rest, **more)

    g.grid = fuller
    base(g)
    g.grid = grid


def normals(g, base=body.normals):
    """The skirt meets itself in the middle like the vest."""
    part = g.part
    g.part = np.where(part == "skirt", "vest", part)
    n = base(g)
    g.part = part
    return n


body.hair, body.beard_low, body.beard_top, body.cap, body.trunk, body.legs, body.normals = hair, beard_low, beard_top, cap, trunk, legs, normals

# ---------------------------------------------------------------- paint: tables
CANVAS, SHIRT, BROWN, TABS, BRASS = np.array([0.318, 0.274, 0.172]), np.array([0.650, 0.555, 0.435]), np.array([0.345, 0.246, 0.178]), np.array([0.385, 0.262, 0.175]), np.array([0.700, 0.520, 0.250])
CAP = np.array([0.340, 0.298, 0.192])
SEAM = np.array([0.455, 0.400, 0.260])
paint.LEATHER, paint.OLIVE, paint.LINEN, paint.PALE = CANVAS, CANVAS * 1.05, SHIRT * [1.09, 1.10, 1.12], np.array([0.690, 0.640, 0.585])
paint.TAN = SEAM
paint.BRASS = np.array([0.480, 0.360, 0.220])
paint.FLESH = np.array([0.860, 0.565, 0.415])
paint.HIDE = np.array([0.300, 0.202, 0.142])
paint.GAIN.update(badge=2.2, skirt=1.05, pouch=1.35, flap=1.5, tab=1.4, press=1.6, lock=0.78)
paint.FAMILY.update(badge="none", skirt="shirt", pouch="shirt", flap="shirt", tab="shirt", press="none")
paint.SHARED = (*paint.SHARED, "skirt", "pouch", "flap", "tab")
paint.SOFT.update(badge=0.5, skirt=0.65, pouch=0.5, flap=0.4, tab=0.5, press=0.3)
paint.HEADGEAR = (*paint.HEADGEAR, "badge")


def twill(c, a, b, much=0.15, pitch=0.0088, base=twill):
    """Dale's denim ribs become the fine nap of moleskin."""
    base(c, a, b, *((0.07, 0.0070) if pitch == 0.0125 else (much, pitch)))


def folds(c, p, a, b, much=0.20, seed=60, base=folds):
    base(c, p, a, b, 0.17 if seed == 47 else much, seed)


def worn(c, p, tint, much=0.3, seed=70, on=True, base=worn):
    if seed == 90:  # The dust on Dale's flannel is too dark for linen.
        tint, much = SHIRT * [0.80, 0.76, 0.70], 0.30
    base(c, p, tint, much, seed, on)


paint.twill, paint.folds, paint.worn = twill, folds, worn


def plaid(a, b, p, seed=0):
    """Here: washed linen, one tone, its threads just visible, soiled in soft patches."""
    c = SHIRT * (1 + 0.10 * noise(p, 90, 33 + seed) + 0.13 * noise(p, 11, 34 + seed) + 0.12 * noise(p, 210, 35 + seed))[:, None]
    twill(c, a, b, 0.10, 0.0062)
    mix(c, [0.780, 0.690, 0.560], 0.35 * step(0.05, 0.40, noise(p, 17, 36 + seed) + 0.4 * noise(p, 60, 37)))
    return c


# Dale's greys to brown: his light and dark strands stay, on another ramp.
RAMP = np.array([0.0, 0.22, 0.45, 0.66, 0.84, 1.0])
CURL = np.array([(0.030, 0.014, 0.008), (0.085, 0.048, 0.030), (0.185, 0.112, 0.070), (0.310, 0.194, 0.122), (0.455, 0.296, 0.188), (0.640, 0.440, 0.290)])


def dyed(c, tint=1.0):
    y = c @ paint.LUMA
    return np.column_stack([np.interp(y, RAMP, CURL[:, i]) for i in range(3)]) * tint


def hair_paint(h, local, kind, normal, base=paint.hair_paint):
    c = dyed(base(h, local, kind, normal))
    low = (kind == "beard") | ((kind == "lock") & (local[:, 0] >= 39))
    c[low] *= [0.94, 0.92, 0.92]
    shell = kind == "beard"  # Fine and even, without Dale's silver tufts.
    c[shell] = c[shell] * 0.55 + 0.45 * np.array([0.275, 0.165, 0.102]) * (1 + 0.5 * noise(h[shell] * [1, 0.25, 1], 230, 24))[:, None]
    c[(kind == "lock") & (local[:, 0] >= 39)] *= 1.55
    c[kind == "under"] = [0.135, 0.072, 0.043]
    c[np.isin(kind, ("hair", "nape"))] *= [0.95, 0.90, 0.88]  # It lies in deep shade: darker, it is a black hole behind the ear.
    return c


def tree(x, y):
    """A pine: three tiers of boughs on a short trunk. 1 inside. x and y run -1 to 1."""
    out = step(0.10, 0.06, np.abs(x)) * step(-0.80, -0.76, y) * step(-0.40, -0.44, y)
    for top, foot, wide in ((0.80, 0.22, 0.30), (0.46, -0.12, 0.42), (0.12, -0.50, 0.54)):
        t = (top - y) / (top - foot)
        ragged = wide * np.clip(t, 0, 1) * (1 + 0.16 * np.sin(y * 36))
        out = np.maximum(out, step(0.03, -0.03, np.abs(x) - ragged) * step(-0.04, 0.04, t) * step(1.05, 0.97, t + 0.10 * np.abs(x)))
    return out


def badge_paint(x, y, p):
    c = np.array([0.720, 0.640, 0.530]) * (1 + 0.16 * noise(p, 60, 9) + 0.14 * noise(p, 220, 10))[:, None]
    twill(c, p[:, 2], p[:, 1], 0.09, 0.0050)
    worn(c, p, [0.480, 0.370, 0.270], 0.55, 71)
    mix(c, [0.105, 0.110, 0.070], 0.94 * tree(x * 1.05, y * 1.02))
    rim = np.minimum((1 - np.abs(x)) * BADGE_W, (1 - np.abs(y)) * BADGE_H)
    sewn(c, rim - 0.0042, (x * BADGE_W + y * BADGE_H), [0.400, 0.290, 0.190], half=0.0011, pitch=0.0070, deep=0.30)
    c *= (1 - 0.55 * step(0.0020, 0.0, rim))[:, None]
    return c


def cap_paint(target, out, where, normal, kind, local):
    rows = np.flatnonzero(kind == "cap")
    h = to_head(where[rows])
    p = where[rows]
    turn = np.arctan2(h[:, 2], h[:, 0] - body.CAP_U)
    low = body.rim_v(turn)
    k = np.clip((h[:, 1] - low) / (body.CAP_TOP - low), 0, 1)
    c = paint.cloth(target, (285, 215, 345, 300), CAP, turn * 0.15, h[:, 1], p, 0.6, 1)
    twill(c, turn * 0.16, h[:, 1], 0.13, 0.0068)
    worn(c, p, CAP * 1.55, 0.42, 74)
    worn(c, p + 0.3, CAP * 0.55, 0.35, 77)
    r = 0.152 * np.sqrt(np.clip(1 - k**body.DOME, 0.0, 1))
    for d in (0, 52, 118, 180):
        s = np.abs(np.abs(turn) - np.radians(d)) * r
        on = k < 0.97
        groove(c, s, 0.0026, 0.62, on)
        mix(c, CAP * 1.7, 0.40 * on * np.exp(-(((s - 0.0045) / 0.0020) ** 2)))
        sewn(c, s - 0.0082, h[:, 1], SEAM, deep=0.18, on=on)
    sewn(c, h[:, 1] - low - 0.015, turn * 0.15, SEAM, deep=0.25)
    groove(c, h[:, 1] - low - 0.024, 0.0018, 0.35)
    for d in (28, 85, 149):
        q = np.hypot((np.abs(turn) - np.radians(d)) * r, (k - 0.76) * 0.16)
        mix(c, CAP * 0.30, step(0.0040, 0.0028, q))
        mix(c, SEAM, 0.6 * np.exp(-(((q - 0.0056) / 0.0014) ** 2)))
    c *= (1 - 0.35 * step(0.014, 0.0, h[:, 1] - low))[:, None]
    out[rows] = c
    for part in ("peak", "lining"):
        rows = np.flatnonzero(kind == part)
        a, d = local[rows].T
        p, top = where[rows], part == "peak"
        c = paint.cloth(target, (420, 325, 480, 340), CAP * (1.04 if top else 0.72), p[:, 2], p[:, 0], p, 0.5, 4)
        twill(c, p[:, 2], p[:, 0] + p[:, 1], 0.12, 0.0068)
        worn(c, p, CAP * 1.6, 0.45 if top else 0.15, 80)
        rim = (1 - d) * body.reach_at(a) + 0.0005
        for e in (0.012, 0.026, 0.040, 0.054):
            sewn(c, rim - e, a * 0.15, SEAM, half=0.0013, deep=0.22, on=np.abs(a) < 0.96)
        # The edge has worn through to pale threads.
        fray = rim + 0.0035 * noise(p, 120, 81) + 0.0030 * noise(p, 300, 82)
        mix(c, [0.560, 0.500, 0.350], 0.70 * step(0.0050, 0.0024, fray) * step(0.93, 0.84, np.abs(a)))
        c *= (1 - (0.40 if top else 0.50) * step(0.16, 0.0, d))[:, None]
        out[rows] = c
    rows = np.flatnonzero(kind == "button")
    out[rows] = CAP * (1.25 + 0.3 * noise(where[rows], 60, 10))[:, None]
    rows = np.flatnonzero(kind == "badge")
    out[rows] = badge_paint(*local[rows].T, where[rows])


# Strips of torn plaster on his right cheek: corners across and up.
PLASTER = [[(0.0500, 0.1075), (0.0700, 0.1140), (0.0620, 0.1010)], [(0.0480, 0.0960), (0.0590, 0.0990), (0.0560, 0.0850)], [(0.0620, 0.0960), (0.0760, 0.1020), (0.0690, 0.0870)]]


def face_paint(h, fear, lod):
    """A man of thirty in head-frame metres: freckles, wide brown eyes under a dark frown, plaster on one cheek."""
    v, w = h[:, 1], h[:, 2]
    a = np.abs(w)
    front = step(-0.02, 0.03, h[:, 0])
    big = [1.0, 1.10, 1.22][lod]
    glow = lambda cw, cv, rw, rv: np.exp(-(((a - cw) / rw) ** 2) - ((v - cv) / rv) ** 2)
    c = flesh(h)
    mix(c, [0.840, 0.375, 0.250], front * 0.46 * glow(0.066, 0.097, 0.026, 0.018))
    mix(c, [0.830, 0.360, 0.245], front * 0.56 * np.exp(-((a / 0.024) ** 4) - ((v - 0.096) / 0.019) ** 4))
    mix(c, [0.98, 0.77, 0.63], front * 0.60 * np.exp(-(((w - 0.004) / 0.0070) ** 2) - ((v - 0.106) / 0.0055) ** 2))
    mix(c, [0.95, 0.68, 0.52], front * 0.40 * np.exp(-((w / 0.0060) ** 2) - ((v - 0.128) / 0.014) ** 2))
    mix(c, [0.40, 0.15, 0.09], front * 0.75 * glow(0.0105, 0.0805, 0.0050, 0.0026))
    mix(c, [0.50, 0.22, 0.14], front * 0.50 * stroke(a, v, [(0.0215, 0.1040, 0.0006), (0.0270, 0.0960, 0.0014), (0.0255, 0.0860, 0.0012)]))
    mix(c, [0.45, 0.22, 0.14], 0.60 * step(0.186, 0.216, v) + 0.30 * step(0.092, 0.112, a) * front)
    mix(c, [0.52, 0.25, 0.17], front * 0.45 * stroke(a, v, [(0.0065, 0.146, 0.0006), (0.0085, 0.156, 0.0015), (0.0070, 0.167, 0.0006)]))
    if lod == 0:
        rng = np.random.default_rng(5)
        spot = np.zeros(len(h))
        for _ in range(80):
            fw, fv = rng.normal(0, 0.046), rng.normal(0.104, 0.010)
            if 0.010 < abs(fw) < 0.090:
                r = rng.uniform(0.0006, 0.0012)
                spot = np.maximum(spot, step(r * 1.7, r * 0.6, np.hypot(w - fw, v - fv)) * rng.uniform(0.25, 0.55))
        mix(c, [0.52, 0.22, 0.13], spot * front)
    for tri in PLASTER:
        q = np.array(tri)
        mid = q.mean(0)
        q = mid + (q - mid) * big
        inside = np.full(len(h), 1.0)
        for i in range(3):
            e = q[(i + 1) % 3] - q[i]
            n = np.array([-e[1], e[0]]) / np.hypot(*e)
            n = n if n @ (mid - q[i]) > 0 else -n
            inside = np.minimum(inside, (w - q[i, 0]) * n[0] + (v - q[i, 1]) * n[1])
        mix(c, [0.55, 0.26, 0.17], front * 0.60 * step(-0.0022, 0.0, inside))
        mix(c, [0.955, 0.800, 0.660], front * step(-0.0003, 0.0006, inside))
    for side in (-1, 1):
        x, y = w * side - EYE_W, v - EYE_V
        rw, rv = EYE_RW * big, EYE_RV * big * (1.10 if fear else 1.0)
        e = np.hypot(x / rw, (y + 0.05 * x) / (rv * np.where(y > 0, 0.98, 0.92)))
        mix(c, [0.56, 0.27, 0.18], front * 0.42 * step(1.36, 1.05, e))
        mix(c, [0.150, 0.066, 0.046], front * step(1.08, 1.03, e) * (0.40 + 0.60 * step(-0.4, 0.3, y / rv)))
        white = front * step(1.03, 0.97, e)
        mix(c, [0.935, 0.915, 0.890], white)
        mix(c, [0.50, 0.42, 0.40], white * 0.70 * step(0.25, 0.95, y / rv))
        mix(c, [0.66, 0.50, 0.45], white * 0.40 * step(0.72, 1.0, e))
        # He looks a little to his left, as in the picture; both sides alike so no squint.
        ix, iy = w + 0.0060 - side * (EYE_W - 0.002), y - 0.0005
        size = (0.0138 if fear else 0.0174) * big
        r = np.hypot(ix, iy) / size
        iris, ray = white * step(1.04, 0.97, r), np.arctan2(iy, ix)
        mix(c, [0.055, 0.024, 0.015], iris)
        k = iris * step(0.95, 0.80, r)
        inner = np.tile([0.250, 0.108, 0.040], (len(h), 1)) * (1 + 0.24 * np.sin(ray * 23) + 0.14 * np.sin(ray * 41 + 1))[:, None]
        c += (np.clip(inner, 0, 1) - c) * k[:, None]
        mix(c, [0.600, 0.300, 0.100], k * step(0.05, 0.70, -iy / size) * step(0.40, 0.65, r) * (0.72 + 0.28 * np.sin(ray * 23)))
        mix(c, [0.060, 0.028, 0.020], k * 0.75 * step(0.0, 0.8, iy / size))
        mix(c, [0.014, 0.008, 0.008], iris * step(0.56, 0.48, r))
        mix(c, [1, 1, 1], front * white * step(1.15, 0.85, np.hypot((ix + 0.0060) / 0.0040, (iy - 0.0075) / 0.0044) / big))
        mix(c, [0.86, 0.78, 0.70], front * white * 0.6 * step(1.3, 0.7, np.hypot(ix - 0.0070, iy + 0.0060) / (0.0020 * big)))
        top = rv * (1.10 if fear else 0.80) - 0.26 * x * x / rw - 0.06 * x
        if not fear:
            near = front * step(1.12, 1.05, e)
            mix(c, [0.730, 0.420, 0.290], near * step(-0.0006, 0.0006, y - top))
            mix(c, [0.045, 0.022, 0.017], near * line(y, top, (0.0026 + 0.0008 * np.clip(x / rw, -1, 1)) * big))
        else:
            mix(c, [0.045, 0.022, 0.017], front * line(e, 1.03, 0.055) * step(-0.1, 0.4, y / rv))
        # Thick dark brows, drawn down to the nose; they rise in the frightened face.
        up, tilt = (0.007, 0.012) if fear else (0.0, 0.0)
        brow = stroke(x, y, [(-0.034, 0.0265 + up + tilt, 0.0045), (-0.015, 0.0345 + up + tilt * 0.5, 0.0072), (0.008, 0.0385 + up, 0.0066), (0.030, 0.0300 + up, 0.0022)])
        mix(c, [0.120, 0.058, 0.034], front * brow * 0.94)
        comb = np.column_stack([x * 0.35 - y * 0.55, 0.12 * (x * 0.55 + y * 0.35), 0 * x + side * 0.3])
        hairs = noise(comb, 520, 91) + 0.6 * noise(comb, 1100, 92)
        mix(c, [0.270, 0.145, 0.085], front * brow * 0.75 * step(0.05, 0.45, hairs))
        mix(c, [0.050, 0.024, 0.016], front * brow * 0.70 * step(-0.05, -0.45, hairs))
    if fear:
        m = np.hypot(w / 0.0205, (v - 0.0560) / 0.0125)
        mix(c, [0.66, 0.30, 0.22], front * step(1.30, 1.10, m) * 0.8)
        mix(c, [0.17, 0.035, 0.04], front * step(1.05, 0.95, m))
        mix(c, [0.58, 0.20, 0.18], front * step(1.0, 0.9, m) * step(0.051, 0.047, v))
        mix(c, [0.90, 0.85, 0.76], front * step(1.0, 0.9, m) * step(0.0620, 0.0635, v) * (a < 0.016))
    else:
        y = v - smile(w)
        inside = step(MOUTH_W * 0.95, MOUTH_W * 0.45, a)
        mix(c, [0.780, 0.390, 0.290], front * inside * line(y, -0.0060, 0.0050) * 0.75)
        mix(c, [0.96, 0.69, 0.55], front * 0.35 * np.exp(-((w / 0.013) ** 2) - ((y + 0.0065) / 0.002) ** 2))
        mix(c, [0.230, 0.080, 0.055], front * step(MOUTH_W * 1.05, MOUTH_W * 0.90, a) * line(y, 0.0, [0.0017, 0.0032, 0.0048][lod]))
    if lod:
        # The moustache is paint here.
        y = v - 0.0725 + 0.35 * np.maximum(a - 0.012, 0)
        mix(c, [0.200, 0.108, 0.064], front * step(0.0095 * big, 0.0070 * big, np.abs(y)) * step(0.050, 0.042, a))
    # Stubble where the beard begins.
    bearing = np.degrees(np.arctan2(w, h[:, 0] - body.FACE_MID))
    edge = v - beard_top(bearing)
    hairs = noise(np.column_stack([w * 2.2, v * 0.6, 0 * v]), 95, 88) + 0.5 * noise(h, 160, 89)
    mix(c, [0.205, 0.108, 0.066], 0.85 * step(0.0060, -0.0015, edge + 0.012 * hairs) * step(116, 108, np.abs(bearing)))
    # Under the curls and the cap.
    mix(c, [0.180, 0.095, 0.058], 0.9 * step(0.196, 0.206, v + 0.004 * hairs) * (lod == 0))
    return c


def canvas(target, p, across, along, seed=0):
    """Waxed olive canvas with dry pale wear."""
    c = paint.cloth(target, (330, 760, 375, 825), CANVAS, across, along, p, 0.45, 6 + seed)
    twill(c, across, along, 0.13, 0.0068)
    worn(c, p, CANVAS * 1.6, 0.45, 93 + seed)
    worn(c, p + 0.5, CANVAS * 0.55, 0.40, 96 + seed)
    return c


def dress_paint(target, where, normal, kind, local, padding, base=paint.dress_paint):
    part = kind.copy()
    # The shade under the edges of the vest starts further back than on Dale.
    body.open_at = lambda y: open_at(y) + 0.011
    out = base(target, where, normal, kind, local, padding)
    body.open_at = open_at
    # A white undershirt closes the throat.
    rows = np.flatnonzero((part == "shirt") & (kind == "neck"))
    p = where[rows]
    z = np.abs(p[:, 2])
    round_ = 0.952 + 3.2 * z**2
    tee = p[:, 1] < round_
    c = np.array([0.740, 0.720, 0.700]) * (1 + 0.10 * np.sin(p[:, 2] * 2 * np.pi / 0.0050) * (p[:, 1] > round_ - 0.011) + 0.10 * noise(p, 60, 12))[:, None]
    groove(c, p[:, 1] - round_ + 0.011, 0.0014, 0.35)
    groove(c, z - 0.95 * (p[:, 1] - 0.914), 0.0060, 0.45)
    out[rows[tee]] = c[tee]
    kind[rows[tee]] = "shirt"
    # ---- the skirt of the vest
    rows = np.flatnonzero(kind == "skirt")
    p, turn, y = where[rows], local[rows, 0], local[rows, 1]
    c = canvas(target, p, turn * 0.155, y)
    c *= (1 + 0.16 * np.sin(turn * 9 + 0.6) * step(0.688, 0.640, y) * (np.sin(turn) > 0.1))[:, None]
    c *= (1 - 0.55 * step(0.664, 0.684, y))[:, None]
    sewn(c, y - 0.6085, turn * 0.155, SEAM, deep=0.30)
    sewn(c, y - 0.6150, turn * 0.155, SEAM, half=0.0011, deep=0.12)
    out[rows] = c
    # ---- both: the edges meet over a brass zip in front
    rows = np.flatnonzero(np.isin(kind, ("skirt", "vest")) & (where[:, 0] > 0))
    p, c = where[rows], out[rows]
    z, y = np.abs(p[:, 2]), p[:, 1]
    away = z - np.where(y < 0.70, 0.0, open_at(y))
    c *= (1 - 0.80 * step(0.0045, 0.0018, away) * (y < 0.80))[:, None]
    mix(c, BRASS * 0.8, 0.8 * (y < 0.80) * step(0.0024, 0.0010, away) * (np.sin(y * 2 * np.pi / 0.0075) > 0))
    mix(c, CANVAS * 1.8, 0.45 * np.exp(-(((away - 0.0075) / 0.0024) ** 2)))
    sewn(c, away - 0.0130, y, SEAM * 1.1, deep=0.28)
    # Shade round what is sewn on.
    for (z0, z1), (y0, y1) in (CHEST, HIP, TAB):
        box = np.maximum(np.abs(z - (z0 + z1) / 2) - (z1 - z0) / 2, np.abs(y - (y0 + y1) / 2) - (y1 - y0) / 2)
        c *= (1 - 0.45 * step(0.011, 0.0, box))[:, None]
    out[rows] = c
    for name, half, high in (("pouch", 0.045, 0.061), ("flap", 0.050, 0.028), ("tab", 0.026, 0.053)):
        rows = np.flatnonzero(kind == name)
        x, y = local[rows].T
        p = where[rows]
        rim = np.minimum((1 - np.abs(x)) * half, (1 - np.abs(y)) * high)
        if name == "tab":
            c = TABS * (1 + 0.55 * noise(p, 34, 31) + 0.40 * noise(p, 100, 32))[:, None]
            worn(c, p, [0.560, 0.400, 0.270], 0.55, 35)
        else:
            c = canvas(target, p, x * half, y * high, 3) * 1.10
        mix(c, (SEAM if name != "tab" else np.array([0.600, 0.440, 0.300])), 0.35 * np.exp(-(((rim - 0.0052) / 0.0022) ** 2)))
        sewn(c, rim - 0.0078, x * half + y * high, SEAM * 1.15 if name != "tab" else [0.640, 0.480, 0.320], deep=0.34)
        c *= (1 - 0.50 * step(0.0034, 0.0, rim))[:, None]
        if name == "pouch":
            # A box pleat, in the shade of its flap.
            c *= (1 - 0.55 * step(0.16, 0.34, y))[:, None]
            for q in (-0.30, 0.30):
                groove(c, (x - q) * half, 0.0026, 0.55)
                mix(c, CANVAS * 1.7, 0.30 * np.exp(-((((x - q) * half - 0.0045) / 0.002) ** 2)))
        elif name == "tab":
            # Its button, drawn: a dark rim and a dull brass middle.
            r = np.hypot(x * half, (y + 0.42) * high)
            groove(c, (y + 0.42) * high, 0.0022, 0.45, (np.abs(x) < 0.52) & (r > 0.006))
            mix(c, [0.090, 0.050, 0.030], 0.8 * step(0.0090, 0.0068, r))
            mix(c, BRASS * 0.85, step(0.0066, 0.0054, r))
            mix(c, [0.950, 0.800, 0.540], step(0.0028, 0.0010, np.hypot(x * half + 0.0016, (y + 0.42) * high - 0.0018)))
        out[rows] = c
    rows = np.flatnonzero(kind == "press")
    x, y = local[rows].T
    r = np.hypot(x, y)
    c = BRASS * (1 + 0.35 * noise(where[rows], 90, 98) - 0.45 * line(r, 0.62, 0.12) - 0.60 * step(0.84, 1.0, r))[:, None]
    mix(c, [0.980, 0.840, 0.560], 0.85 * np.exp(-(((x + 0.22) / 0.26) ** 2) - ((y - 0.30) / 0.24) ** 2))
    out[rows] = c
    # ---- trousers: the light and wear of Dale's jeans on brown moleskin
    rows = np.flatnonzero(np.isin(kind, ("leg", "seat", "cargo", "lid")))
    p, c = where[rows], out[rows]
    tone = np.clip((c @ paint.LUMA) / (paint.DENIM @ paint.LUMA), 0.10, 1.9)
    red = np.clip((c[:, 0] - 0.95 * c[:, 2]) / 0.12, 0, 1)  # his tan thread and dust
    back = step(0.02, -0.03, p[:, 0])  # Behind, his bleached patches look like blots.
    tone = tone * (1 - back) + np.minimum(tone, 1.02) ** 0.8 * back
    q = BROWN * (tone ** 1.15)[:, None] * (1 + 0.14 * noise(p, 13, 52) + 0.12 * noise(p, 120, 53))[:, None]
    mix(q, [0.500, 0.365, 0.250], 0.55 * red * step(0.6, 1.3, tone) * (1 - 0.8 * back))
    worn(q, p, [0.440, 0.310, 0.215], 0.40, 55, 1 - 0.75 * back)
    out[rows] = q
    return out


def near_tier(b, uv, base=paint.near_tier):
    done = list(base(b, uv))
    where, kind, local = done[1], done[3], paint.texels(b, uv, paint.SIZE[0])
    face, bary = local[1:]
    local = np.abs((b.local[b.f[face]] * bary[:, :, None]).sum(1)).max(1)
    # The far tiers have no pockets: what lies under them and in their shade would come out as a black front.
    hidden = (kind == "press") | np.isin(kind, ("pouch", "flap", "tab")) & (local > 0.93)
    y, z = where[:, 1], np.abs(where[:, 2])
    for (z0, z1), (y0, y1) in (CHEST, HIP, TAB):
        hidden |= np.isin(kind, ("vest", "skirt")) & (where[:, 0] > 0) & (z > z0 - 0.012) & (z < z1 + 0.012) & (y > y0 - 0.012) & (y < y1 + 0.014)
    done[6] = np.where(hidden, "none", done[6])
    return tuple(done)


def far_tier(b, uv, near, base=paint.far_tier):
    done = base(b, uv, near)
    where, kind = done[1], done[3]
    rows = np.flatnonzero(kind == "cap")
    h = to_head(where[rows])
    turn, low = np.arctan2(h[:, 2], h[:, 0] - body.CAP_U), body.rim_v(BADGE_AT)
    k = (h[:, 1] - low) / (body.CAP_TOP - low)
    x, y = (turn - BADGE_AT) * 0.150 / (BADGE_W * 1.15), ((k - BADGE_K[0]) / (BADGE_K[1] - BADGE_K[0]) * 2 - 1) / 1.1
    on = np.maximum(np.abs(x), np.abs(y)) < 1
    c = np.tile([0.700, 0.620, 0.510], (len(rows), 1))
    # A plain fir: its boughs would blur.
    mix(c, [0.105, 0.110, 0.070], step(0.10, -0.10, np.abs(x) - 0.27 * (0.80 - y)) * step(-0.78, -0.62, y))
    for m in (4, 5):
        done[m][rows[on]] = paint.grade(c[on])
        done[m][kind == "under"] = paint.grade(np.array([[0.110, 0.058, 0.036]]))
    return done


def turned(colour, where, kind, near, base=paint.turned):
    """Greener skin, a brown beard clotted round the mouth, and blood down the open vest."""
    sick, eyes, red = base(colour, where, kind, near)
    bare = np.isin(kind, paint.SKIN) & ~red & ~eyes
    sick[bare] = np.clip(sick[bare] * [0.58, 0.76, 0.58], 0, 1)
    head = to_head(where)
    beard = (kind == "beard") | ((kind == "lock") & (head[:, 0] > 0.02) & (head[:, 1] < 0.09))
    p = where[beard]
    c = colour[beard] * [0.70, 0.80, 0.78]
    near_ = np.exp(-((p[:, 2] / 0.036) ** 2)) * step(-0.03, 0.03, head[beard, 1])
    mix(c, [0.260, 0.024, 0.026], 0.90 * step(0.28, 0.66, near_ + 0.8 * noise(p, 24, 143) + 0.4 * noise(p, 90, 144)))
    sick[beard] = c
    gear = ~np.isin(kind, (*paint.SKIN, *paint.HAIR, "wound"))
    sick[gear] = sick[gear] * [0.90, 0.99, 1.02]
    chest = np.isin(kind, ("shirt", "vest", "skirt", "placket", "stud", "pouch", "flap", "tab", "seat", "leg", "collar")) & (where[:, 0] > -0.02)
    p = where[chest]
    run = np.exp(-(((p[:, 2] + 0.10 * (p[:, 1] - 0.80)) / 0.052) ** 2)) * step(1.00, 0.94, p[:, 1]) * step(0.46, 0.66, p[:, 1])
    rag = noise(p, 15, 151) + 0.6 * noise(p * [1, 0.4, 1], 44, 152) + 0.35 * noise(p, 110, 153)
    wet = step(0.50, 0.66, run + 0.55 * rag)
    c = sick[chest]
    mix(c, [0.360, 0.034, 0.036], 0.90 * wet)
    mix(c, [0.150, 0.010, 0.016], 0.75 * wet * step(0.0, 0.35, rag))
    sick[chest] = c
    return sick, eyes, red


paint.turned = turned
paint.plaid, paint.hair_paint, paint.cap_paint, paint.face_paint, paint.dress_paint, paint.near_tier, paint.far_tier = plaid, hair_paint, cap_paint, face_paint, dress_paint, near_tier, far_tier


def main():
    own = {b["name"]: b["point"] for b in json.loads((paint.CACHE / f"{NAME}.lod0.json").read_text())["bones"]}
    size = own["head"][1] / J["head"][1]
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
        flat = [(i, body.NAMES.index(n), w) for i, row in enumerate(b.w) for n, w in row]
        up = uv * [0.5, -1] + [0, 1]
        v = b.v * size
        np.savez(paint.CACHE / f"{NAME}.lod{lod}.npz", v=v, f=b.f, uv=up.reshape(-1, 2), w=np.array(flat), role=b.role, n=b.n)
        print("  ", v.min(0).round(3), v.max(0).round(3), f"{used.mean():.2f} used", [Path(f"{path.with_suffix('')}{s}").stat().st_size // 1024 for s in (".webp", ".mid.webp", ".low.webp")], "KB")


if __name__ == "__main__":
    main()
