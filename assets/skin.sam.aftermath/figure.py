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
from authored import between, curve, line, mix, noise, rigid, side_of, step, stroke, unit  # noqa: E402
from paint import flesh, folds, groove, sewn, twill, worn  # noqa: E402
from sculpt import EYE_V, EYE_W, J, from_head, front_at, on_hair, to_head, trunk_at, trunk_weights  # noqa: E402

NAME = "sam.aftermath"

# ---------------------------------------------------------------- shape: tables
body.EYE_RW = paint.EYE_RW = EYE_RW = 0.0278
body.EYE_RV = paint.EYE_RV = EYE_RV = 0.0238
MOUTH_W = body.MOUTH_W
# A cap with a full crown and a long peak, bent down at its sides.
body.CAP_TOP, body.DOME, body.REACH = 0.354, 2.45, 0.113
body.POCKETS = ()
body.SLEEVE = [*body.SLEEVE[:3], (-0.011, 0.890, 0.201, 0.082, 0.096), (0.000, 0.822, 0.225, 0.077, 0.089), (0.016, 0.752, 0.246, 0.074, 0.084), *body.SLEEVE[6:]]


def smile(w):
    """Lips pressed together, the corners a little down."""
    w = np.asarray(w, float)
    return body.MOUTH_V - 0.0035 * np.minimum(np.abs(w / MOUTH_W), 1.5) ** 2 + 0.05 * w


def open_at(y):
    """The vest is shut at the waist and opens in a V towards the collar."""
    return np.interp(y, [0.68, 0.76, 0.80, 0.86, 0.90, 0.94, 0.98, 1.02], [0.003, 0.004, 0.012, 0.030, 0.045, 0.064, 0.084, 0.070])


def peak(across, along, span=54, sink=0.0):
    """Arched: its middle stands clear of the brows, its sides hang."""
    a = np.asarray(across, float)
    root = body.cap_at(a * np.radians(span), np.full_like(a, 0.02))
    out = np.stack([np.ones_like(a), 0 * a, 0.30 * a], -1)
    drop = 0.021 * np.sin(np.clip(along, 0, 1) * np.pi * 0.80) + 0.014 * along**2 - 0.084 * along * np.abs(a) ** 2.4 * (1 - 0.55 * np.abs(a) ** 5) - 0.002
    q = root + out * (body.reach_at(a) * along)[..., None]
    q[..., 1] += drop - 0.012 * np.abs(a) ** 6 - sink * (1 - along) ** 0.7
    return q


body.smile = paint.smile = smile
body.open_at, body.peak = open_at, peak

def face_at(turn, v, base=body.face_at):
    """A blunt round nose in place of Dale's long one."""
    p = base(turn, v)
    a, high = np.abs(p[..., 2]), np.abs(np.asarray(v, float) - 0.0965)
    ahead = step(0.0, 0.45, np.cos(turn))
    his = 0.0400 * np.exp(-((a / 0.0190) ** 2.6) - (high / 0.0190) ** 2.6)
    mine = 0.0315 * np.exp(-((a / 0.0195) ** 2.8) - (high / 0.0205) ** 4)
    p[..., 0] += (mine - his) * ahead
    return p


body.face_at = face_at


UPPER_Y = [0.052, 0.112, 0.133, 0.138, 0.160, 0.236]  # Between the rows of the shaft leather, laces and cloth bend in a line alike.


def bend_at(y):
    return np.interp(y, UPPER_Y, [step(0.095, 0.195, v) for v in UPPER_Y])


def ankle(k):
    """The boot bends from the ankle to under the bandage, and the trousers over it bend alike: height for height they
    keep their distance, so no shaft stands free of its cuff when the foot tips."""
    return lambda points: [between("foot" + k, "shin" + k, float(bend_at(p[1]))) for p in points]


def shoes(g, base=body.shoes):
    # The farthest body's upper is one block out to the toes: only its back goes with the shin, or the toes dip into the road.
    heel = lambda k: lambda points: [between("foot" + k, "shin" + k, 0.9 * (p[1] > 0.1) * step(0.06, 0.0, p[0])) for p in points]
    hold, body.rigid = body.rigid, lambda name: (heel if g.lod == 2 else ankle)(name[4:]) if name.startswith("foot") else hold(name)
    grid = g.grid

    def lean(part, rings, *rest, **more):
        if part == "upper" and not g.lod:  # One ring less round the toe.
            keep = [0, 2, 3, 4, 5, 6]
            n = len(rings[0])
            more["local"] = np.asarray(more["local"]).reshape(7, n, 2)[keep].reshape(-1, 2)
            more["out"] = np.asarray(more["out"])[: 6 * n]
            rings = np.array(rings)[keep]
            rings[1, :, 1], rings[2, :, 1] = UPPER_Y[1], UPPER_Y[2]
        if part == "lace":  # They lie close: from the side of a bent foot they would hang off it as crumbs.
            rings = np.array(rings)
            rings[1] -= [0.0035, 0.0015, 0]
        if part in ("upper", "sole") and not g.lod:  # A round toe.
            rings = np.array(rings)
            side = np.sign(rings[..., 2].mean())
            ahead, wide = np.array([np.cos(body.YAW), np.sin(body.YAW)]), np.array([-np.sin(body.YAW), np.cos(body.YAW)])
            q = rings[..., [0, 2]] * [1, side] - [J["footR"][0], J["footR"][2] - 0.004]
            a, w = q @ ahead, q @ wide
            tip = np.clip((a - 0.060) / (body.TOE - 0.060), 0, 1)
            rings[..., [0, 2]] -= ((w * 0.20 * tip**2)[..., None] * wide) * [1, side]
        grid(part, rings, *rest, **more)

    g.grid = lean
    base(g)
    g.grid, body.rigid = grid, hold


def leg_weights(p, k, base=body.leg_weights):
    return base(p, k) if p[1] > 0.27 else ankle(k)([p])[0]


dale_weights = body.leg_weights
body.shoes, body.leg_weights = shoes, leg_weights
# The hem draws in and closes round the boot: no hollow cuff when the knee bends.
body.LEG = [r for r in body.LEG[:-3] if r[0] != 0.490] + [(0.189, -0.014, 0.110, 0.088, 0.100), (0.181, -0.018, 0.116, 0.074, 0.088), (0.214, -0.027, 0.129, 0.047, 0.058)]


# The gathers of the shirt sleeve: `at` runs down it in rows of SLEEVE, `s` once round.
SLEEVE_ROWS = np.array([0, 1, 2, 3, 4, 5, 5.6, 6.3, 7, 8, 9, 10.0])  # none on the elbow itself: a cut would pull it to a point


def gathers(s, at, fine=True):
    """Height of the cloth, 0 in the creases to 1 on their backs."""
    big = np.abs(np.sin(np.pi * (0.62 * at + s + 0.10 * np.sin(2 * np.pi * s + at))))
    if not fine:
        return big
    small = np.abs(np.sin(np.pi * (1.35 * at - 2 * s + 0.25 * np.sin(4 * np.pi * s + 1.7 * at))))
    pull = np.abs(np.sin(np.pi * (7 * s + 0.35 * np.sin(2 * at))))
    near = step(5.6, 6.6, at)
    return (0.70 * big + 0.30 * small) * (1 - near) + pull * near


def sleeve(g, base=body.sleeve):
    if g.lod:
        return base(g)
    from scipy.interpolate import CubicSpline, PchipInterpolator

    grid = g.grid

    def gathered(part, rings, hold, *rest, **more):
        if part != "sleeve":
            return grid(part, rings, hold, *rest, **more)
        r = np.array(rings)
        n = 12
        r = CubicSpline(np.linspace(0, 1, r.shape[1] + 1), np.concatenate([r, r[:, :1]], 1), axis=1, bc_type="periodic")(np.arange(n) / n)
        r = PchipInterpolator(np.arange(len(r)), r, axis=0)(SLEEVE_ROWS)
        s, at = np.meshgrid(np.arange(n) / n, SLEEVE_ROWS)
        out = r - r.mean(1, keepdims=True)
        r += unit(out) * (0.0170 * (gathers(s, at, False) - 0.62) * step(1.2, 2.6, at) * step(7.0, 6.2, at))[..., None]
        more["local"] = np.vstack([np.column_stack([s.ravel(), at.ravel() / 11]), [[0, 0]]])
        grid(part, r, hold, *rest, **more)

    g.grid = gathered
    base(g)
    g.grid = grid


body.sleeve = sleeve

# Curls: bearing, height and distance from the scalp along each; then half width.
SIDE = [
    # before the ear, down into the beard, close to the temple
    ([(42, 0.216, 0.006), (51, 0.197, 0.016), (60, 0.172, 0.020), (67, 0.146, 0.019), (66, 0.116, 0.014)], 0.024),
    # over the ear and behind it, each hooked out and up at its tip
    ([(58, 0.206, -0.012), (72, 0.198, 0.018), (87, 0.186, 0.040), (102, 0.174, 0.056), (113, 0.184, 0.078)], 0.029),
    ([(70, 0.208, -0.006), (85, 0.186, 0.034), (100, 0.168, 0.052), (114, 0.150, 0.066), (124, 0.164, 0.094)], 0.031),
    ([(90, 0.214, 0.006), (104, 0.180, 0.040), (117, 0.142, 0.054), (129, 0.116, 0.068), (139, 0.128, 0.098)], 0.032),
]
FRINGE = [
    ([(2, 0.226, 0.012), (11, 0.208, 0.026), (21, 0.190, 0.028), (33, 0.180, 0.026)], 0.0175),
    ([(22, 0.222, 0.010), (31, 0.203, 0.024), (41, 0.183, 0.026), (51, 0.160, 0.022)], 0.0200),
]
# Root bearing and height, swing, length, lift of the tip, half width: an upper and a lower row behind the ears.
FALL = [
    (108, 0.206, 15, 0.092, 0.050, 0.034), (127, 0.206, 13, 0.106, 0.050, 0.035), (145, 0.206, -10, 0.098, 0.056, 0.036), (163, 0.206, 11, 0.110, 0.048, 0.036), (180, 0.204, 8, 0.096, 0.050, 0.034),
    (119, 0.126, 12, 0.070, 0.032, 0.029), (135, 0.122, 11, 0.080, 0.046, 0.033), (153, 0.126, -9, 0.076, 0.050, 0.033), (171, 0.120, 8, 0.078, 0.046, 0.033),
]
UPPER = 5


def fallen(i, side):
    """One curl: out from under the cap, down, and hooked up again at its tip. No two alike, and the sides differ."""
    turn, v, swing, long, lift, w = FALL[i]
    a = np.sin(np.array([1.7, 3.1, 4.3, 5.9]) * (i + 1) + 2.3 * side)
    turn, swing, long = turn + 4 * a[0], swing * (1.15 + 0.5 * a[1]), long * (1 + 0.15 * a[2])
    bow, fall = np.array([0.0, 0.05, 0.30, 0.80, 1.40]), np.array([0.0, 0.40, 0.80, 1.0, np.interp(turn, [115, 160], [0.78, 1.04]) - 0.06 * a[3]])
    off = np.array([0.006, 0.040, 0.048, 0.046, 0.046 + lift * np.interp(turn, [115, 160], [1.0, 0.25])]) - 0.022 * (i >= UPPER)
    return np.column_stack([turn + swing * bow, v - long * fall, off]), w * (1 + 0.10 * a[3])


def curl(g, path, width, seed, steps=7, high=0.74, ends=(0.62, 0.24), lined=True):
    """A soft lock, thick to near its end, where it rounds off. Lit as one roll."""
    fine = body.spline(path, 49)
    t = np.append(np.linspace(0, 0.93, steps - 1), 1.0)
    p = np.column_stack([np.interp(t, np.linspace(0, 1, 49), fine[:, i]) for i in range(3)])
    away = unit((p - [body.HAIR_U, body.HAIR_V, 0]) * [1, 0.5, 1])
    way = unit(np.gradient(p, axis=0))
    side = np.cross(way, away)
    for i in range(1, steps):
        side[i] += 0.72 * unit(side[i - 1] - way[i] * (way[i] @ side[i - 1]))
        side[i] = unit(side[i])
    side = unit(side)
    up = np.cross(side, way)
    w = width * np.interp(t, [0, 0.28, 0.60, 0.80, 0.93, 1], [ends[0], 1, 1, 0.88, 0.64, ends[1]])
    s = np.array([-1.0, 0.0, 1.0])
    rings = p[:, None] + side[:, None] * (s[:, None] * w[:, None, None]) + up[:, None] * ((1 - s[:, None] ** 2) * high - 0.10) * w[:, None, None]
    normal = unit(up[:, None] * 0.9 + side[:, None] * s[:, None] * 1.1 + away[:, None] * 0.35)
    turn = lambda q: from_head(q) - from_head(np.zeros(3))
    u, v = np.meshgrid(np.linspace(0, 0.998, 3), t)
    core = np.repeat(rings.mean(1, keepdims=True), 3, 1)
    g.grid("lock", from_head(rings), rigid("head"), closed=False, out=from_head(core - up[:, None] * 0.02).reshape(-1, 3), local=np.column_stack([u.ravel() + np.rint(seed * 100), v.ravel()]), normal=turn(normal).reshape(-1, 3))
    if lined:
        pick = np.arange(steps - 5, steps)
        g.grid("under", from_head(p[pick][:, None] + (rings[pick][:, [0, -1]] - p[pick][:, None]) * 0.97), rigid("head"), closed=False, out=from_head(p[pick].repeat(2, 0) + up[pick].repeat(2, 0) * 0.05), normal=turn(unit(away[pick] + [0, 0.5, 0]).repeat(2, 0)), local=np.column_stack([np.tile([0, 1.0], len(pick)), np.repeat(t[pick], 2)]))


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
    grid = g.grid

    def short(part, rings, *rest, **more):
        if part == "hair":  # The scalp ends above the nape.
            h = to_head(np.array(rings))
            h[..., 1] += 0.018 * step(0.10, 0.02, h[..., 1])
            rings = from_head(h)
        grid(part, rings, *rest, **more)

    g.grid = short
    base(g)
    g.grid = grid
    body.lock = lock

    def one(side):
        # A number of its own for every lock on both sides: two that share one would share a chart as wide as the head.
        own = 0 if side > 0 else 15
        for i, (rows, w) in enumerate(SIDE):
            q = np.array(rows, float) + np.outer(np.linspace(0, 1, len(rows)) ** 2, [4, 0.006, 0.010]) * np.sin(2.1 * i + 1.4 * side)
            curl(g, on_hair(*q.T) * [1, 1, side], w, 0.01 * (own + i), steps=8 if i else 6, lined=i > 0)
        for i, (rows, w) in enumerate(FRINGE):
            q = np.array(rows, float) + [3 * side, 0.002 * side, 0]
            lock(g, on_hair(*q.T) * [1, 1, side], w, 0.01 * (own + 13 + i), steps=5, cols=3, high=0.50, ends=(0.80, 0.08), lined=False)
        for i in range(len(FALL)):
            rows, w = fallen(i, side)
            curl(g, on_hair(*rows.T) * [1, 1, side], w, 0.01 * (own + len(SIDE) + i), steps=8 if i < UPPER else 7, lined=i < UPPER - 1)

    g.both(one)


def beard_low(turn):
    return np.interp(np.abs(turn), [0, 20, 45, 70, 90], [-0.0040, -0.0045, 0.0030, 0.0270, 0.0650])


def beard(g, base=body.beard):
    """Short, its lower edge broken into tufts of unlike length."""
    grid = g.grid

    def tufted(part, rings, *rest, **more):
        if part == "beard" and not g.lod:
            h = to_head(np.array(rings))
            n = h.shape[1]
            t = np.linspace(-80, 80, n)
            h[1, 1:-1] = 0.5 * h[1, 1:-1] + 0.25 * (h[1, :-2] + h[1, 2:])  # Dale's edge is a saw.
            h[1, :, 1] += (0.007 * np.sin(t * 0.33 + 1.0) - 0.004 * np.sin(t * 0.71)) * step(80, 50, np.abs(t))
            h[1:3, :, 0] += 0.0020 * (-1.0) ** np.arange(n) * step(70, 45, np.abs(t))
            rings = from_head(h)
        grid(part, rings, *rest, **more)

    g.grid = tufted
    base(g)
    g.grid = grid


body.beard = beard


def beard_top(turn):
    return np.interp(np.abs(turn), [0, 12, 24, 34, 48, 62, 76, 90], [0.0405, 0.0425, 0.0590, 0.0690, 0.0740, 0.1050, 0.1480, 0.1560])


BADGE_AT, BADGE_K, BADGE_W, BADGE_H = 0.10, (0.17, 0.60), 0.034, 0.030


def cap(g, base=body.cap):
    grid = g.grid

    def bare(part, rings, *rest, **more):
        if part == "band":
            return
        grid(part, rings, *rest, **more)

    g.grid = bare
    base(g)
    g.grid = grid
    if g.lod:
        return
    # The badge: a sewn patch that follows the crown.
    x, y = np.array([-1.0, -0.94, 0, 0.94, 1.0]), np.array([0.0, 0.04, 0.96, 1.0])
    rows, local = [], []
    for j, v in enumerate(y):
        k = BADGE_K[0] + (BADGE_K[1] - BADGE_K[0]) * v
        r = 0.158 * np.sqrt(1 - k**body.DOME) ** 0.92
        up = 0.0095 * ((np.abs(x) < 0.99) & (0 < j < 3)) - 0.0012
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


def patch(g, part, side, zs, ys, high, lean=0.0, tilt=0.0):
    """A pocket or tab: a soft-edged piece of cloth that follows the vest. zs and ys are its edges."""
    x = np.array([-1.0, -0.92, 0.0, 0.92, 1.0])
    y = np.array([-1.0, -0.92, 0.88, 1.0])
    mid, half = (zs[0] + zs[1]) / 2, (zs[1] - zs[0]) / 2
    rows = [on_cloth((ys[0] + ys[1]) / 2 + (ys[1] - ys[0]) / 2 * v - 0.006 * x**2 * lean, mid + half * x, np.where((np.abs(x) < 0.99) & (abs(v) < 0.99), high * (1.0 - 0.10 * x**2) + tilt * np.clip(x, 0, 1), -0.002)) * [1, 1, side] for v in y]
    u, v = np.meshgrid(x, y)
    g.grid(part, rows, trunk_weights, closed=False, out=np.tile([[-0.02, np.mean(ys), 0.05 * side]], (20, 1)), local=np.column_stack([u.ravel(), v.ravel()]))


def press(g, at, out, r=0.0095, hold=trunk_weights):
    """A brass press stud."""
    a = np.arange(5) * np.pi / 2.5
    u = unit(np.cross([0, 1, 0], out))
    v = np.cross(out, u)
    ring = lambda k, h: at + (np.cos(a) * r * k)[:, None] * u + (np.sin(a) * r * k)[:, None] * v + out * h
    spot = np.column_stack([np.cos(a), np.sin(a)])
    g.grid("press", [ring(1.0, -0.002), ring(0.80, 0.0050)], hold, caps=(False, True), out=at - out * 0.03, local=np.vstack([spot, spot * 0.8, [[0, 0]]]))


CHEST, HIP, TAB = ((0.038, 0.128), (0.710, 0.826)), ((0.034, 0.142), (0.618, 0.690)), ((0.068, 0.122), (0.838, 0.944))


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
        if part == "binding":
            # Broad and padded over the shoulder, narrow under the arm.
            side = np.sign(np.asarray(rings)[:, :, 2].sum())
            a = np.arange(11) * 2 * np.pi / 11
            way = unit(np.array([-0.02, 0.26, 0.97]))
            fore = unit(np.cross([0, 1, 0], way))
            up, mid = np.cross(way, fore), np.array([-0.017, 0.928, 0.146])
            ahead = np.clip(np.cos(a), 0, 1) * np.clip(np.sin(a) + 0.8, 0, 1)
            wide = np.maximum(0.037 * np.clip(np.sin(a) + 0.25, 0, 1), 0.036 * ahead)
            ring = lambda k, d: (mid + way * np.reshape(d + 0 * a, (-1, 1)) + (np.cos(a) * 0.091 * k)[:, None] * fore + (np.sin(a) * 0.081 * k)[:, None] * up) * [1, 1, side]
            rings = [ring(1.15 + 0.03 * ahead + 0.07 * np.clip(np.sin(a), 0, 1), -0.022 - wide), ring(1.15 + 0.05 * ahead, 0.006), ring(0.86, -0.004)]
            # In front it runs down behind the leather tab, whose straight top edge ends it.
            for q, x in zip(rings, (0.083, 0.081, 0.061)):
                q[0, 0] = min(q[0, 0], x)
        if part == "shirt":
            count[0] += 1
            if len(rings) == 6 and len(rings[0]) == 9:
                # What is the shirt's hem on Dale is the gathered skirt of this vest.
                t, side = np.linspace(0, np.pi, 9), np.sign(np.asarray(rings[2])[:, 2].sum())
                ys = [0.624, 0.596, 0.610, 0.646, 0.692]
                rows = []
                for i, y in enumerate(ys):
                    r = trunk_at(t, np.full(9, y), -0.010 if i == 0 else skirted(y))
                    r += np.column_stack([np.cos(t), 0 * t, np.sin(t)]) * (0.0125 * np.sin(t * 9 + 0.6) * step(0.690, 0.62, y) * (i > 0) * (np.sin(t) > 0.1))[:, None]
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
        patch(g, "tab", side, *TAB, 0.0250, tilt=0.0330)  # over the shoulder panel at its outer edge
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
    hold, body.leg_weights = body.leg_weights, dale_weights if g.lod == 2 else body.leg_weights
    wound = body.wound

    def knee(g, at, way, *rest):
        """The raw end of the knee sits against the closed cloth, not a finger below it, and bulges out of it."""
        if at[1] > 0.45:
            return wound(g, at, way, *rest)
        at = at - way * 0.004
        wound(g, at, way, 0.050, *rest[1:], tip=at + way * 0.022)

    body.wound = knee
    base(g)
    g.grid, body.leg_weights, body.wound = grid, hold, wound
    if g.lod == 2:  # His left shin has paint of its own, for the bandage.
        for i, f in enumerate(g.f):
            p = np.array([g.v[j] for j in f])
            if g.part[f[0]] == "leg" and p[:, 2].max() < 0 and p[:, 1].max() < 0.37:
                g.twin[i] = -1


def normals(g, base=body.normals):
    """The skirt meets itself in the middle like the vest."""
    part = g.part
    g.part = np.where(part == "skirt", "vest", part)
    n = base(g)
    g.part = part
    return n


body.hair, body.beard_low, body.beard_top, body.cap, body.trunk, body.legs, body.normals = hair, beard_low, beard_top, cap, trunk, legs, normals

# ---------------------------------------------------------------- paint: tables
CANVAS, SHIRT, BROWN, TABS, BRASS = np.array([0.318, 0.274, 0.172]), np.array([0.650, 0.555, 0.435]), np.array([0.345, 0.246, 0.178]), np.array([0.500, 0.325, 0.205]), np.array([0.700, 0.520, 0.250])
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
    base(c, p, a, b, 0.06 if seed == 47 else much, seed)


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
FAR_CURL = np.array([0.300, 0.172, 0.102])


def dyed(c, tint=1.0):
    y = c @ paint.LUMA
    return np.column_stack([np.interp(y, RAMP, CURL[:, i]) for i in range(3)]) * tint


def hair_paint(h, local, kind, normal, base=paint.hair_paint):
    c = dyed(base(h, local, kind, normal))
    low = (kind == "beard") | ((kind == "lock") & (local[:, 0] >= 39))
    c[low] *= [0.94, 0.92, 0.92]
    shell = kind == "beard"  # Fine and even, without Dale's silver tufts.
    c[shell] = c[shell] * 0.55 + 0.45 * np.array([0.275, 0.165, 0.102]) * (1 + 0.5 * noise(h[shell] * [1, 0.25, 1], 230, 24))[:, None]
    c[(kind == "lock") & (local[:, 0] >= 39)] *= 2.0
    rim = np.abs(local[:, 0] % 1 - 0.5) * 2
    curl = (kind == "lock") & (local[:, 0] < 39)
    c *= (1 + curl * (0.22 * np.exp(-((rim / 0.45) ** 2)) - 0.17 * step(0.66, 1.0, rim)))[:, None]
    # Strands along every curl, narrower towards its tip.
    around, t, one = local[:, 0] % 1, local[:, 1], np.floor(local[:, 0])
    way = around + 0.05 * np.sin(5 * t + one)
    comb = np.sin(way * 2 * np.pi * 7 + 1.7 * one + 2.5 * noise(np.column_stack([way, 0.3 * t, 0.1 * one]), 6, 27))
    c *= (1 + curl * (0.20 * comb + 0.16 * np.sin(way * 2 * np.pi * 15 + one)))[:, None]
    # The beard in tufts: dark between them, warm along their backs.
    p, turn = h[shell], local[shell, 0]
    comb = np.sin(turn * 0.42 + 5 * noise(p, 16, 25) + 60 * (p[:, 1] - 0.03) * np.sign(turn))
    c[shell] *= (1 + 0.13 * comb)[:, None]
    mix(c, [0.430, 0.275, 0.175], shell * 0.45 * step(0.25, 0.60, noise(h * [1, 0.22, 1], 200, 26) + 0.4 * noise(h, 40, 27)))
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


def hand_paint(out, where, normal, kind, local, base=paint.hand_paint):
    """The hook the donor calls after the clothes: the gathers of the sleeves are laid over their linen here."""
    base(out, where, normal, kind, local)
    rows = np.flatnonzero(kind == "sleeve")
    s, at = local[rows, 0], local[rows, 1] * 11
    at = at + 0.10 * noise(where[rows], 22, 61)
    on = step(1.3, 2.4, at) * step(7.0, 6.85, at)
    h, e = gathers(s, at), 0.06
    rise = (gathers(s, at + e) - gathers(s, at - e)) / (2 * e)
    out[rows] *= (1 + on * (0.10 + 0.11 * np.clip(rise, -1.6, 1.6) - 0.38 * np.exp(-((h / 0.20) ** 2))))[:, None]


    # Scuffed toes.
    rows = np.flatnonzero(kind == "upper")
    p = where[rows]
    c = out[rows]
    mix(c, [0.520, 0.370, 0.250], 0.55 * step(0.075, 0.125, p[:, 0]) * step(-0.15, 0.40, noise(p, 38, 191) + 0.6 * noise(p, 130, 192)))
    out[rows] = c


paint.hand_paint = hand_paint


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
    mix(c, [0.205, 0.108, 0.066], 0.85 * step(0.0060, -0.0015, edge + 0.012 * hairs) * step(106, 74, np.abs(bearing)))
    # Behind the beard the jaw turns away under ear and curls: it darkens softly, no bare patch.
    mix(c, [0.470, 0.262, 0.178], 0.85 * step(70, 100, np.abs(bearing)) * step(0.150, 0.110, v))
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
    # The yoke behind is even cloth: both halves share one painting, and a blotch beside the middle doubles to a dark square.
    rows = np.flatnonzero((part == "vest") & (where[:, 0] < -0.02))
    p, c = where[rows], out[rows]
    seam = p[:, 1] - 0.880 - 0.08 * np.abs(p[:, 2])
    plain = np.tile(np.median(c, 0), (len(rows), 1)) * (1 + 0.09 * noise(p, 45, 99) + 0.07 * noise(p, 130, 98))[:, None]
    twill(plain, np.arctan2(p[:, 2], p[:, 0] + 0.01) * 0.15, p[:, 1], 0.12, 0.0088)
    c += (plain - c) * (step(0.0030, 0.0050, seam) * step(-0.02, -0.06, p[:, 0]))[:, None]
    out[rows] = c
    # A white undershirt closes the throat.
    rows = np.flatnonzero((part == "shirt") & (kind == "neck"))
    p = where[rows]
    z = np.abs(p[:, 2])
    round_ = 0.968 + 3.2 * z**2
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
    c *= (1 + 0.34 * np.sin(turn * 9 + 0.6) * step(0.688, 0.640, y) * (np.sin(turn) > 0.1))[:, None]
    c *= (1 - 0.55 * step(0.664, 0.684, y))[:, None]
    sewn(c, y - 0.6085, turn * 0.155, SEAM, deep=0.30)
    sewn(c, y - 0.6150, turn * 0.155, SEAM, half=0.0011, deep=0.12)
    out[rows] = c
    # ---- the shoulder panels: canvas with a stitched outer edge
    rows = np.flatnonzero(kind == "binding")
    a, v = local[rows].T
    c = canvas(target, where[rows], a * 0.09, v * 0.07, 2) * 1.22
    sewn(c, (v - 0.07) * 0.10, a * 0.09, SEAM * 1.1, deep=0.34)
    sewn(c, (v - 0.36) * 0.10, a * 0.09, SEAM * 1.1, deep=0.34)
    c *= (1 - 0.45 * step(0.62, 1.0, v) - 0.40 * step(0.05, 0.0, v))[:, None]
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
    tone = tone * (1 - back) + (0.48 + 0.52 * np.minimum(tone, 1.02)) * back
    q = BROWN * (tone ** 1.15)[:, None] * (1 + 0.14 * noise(p, 13, 52) + 0.12 * noise(p, 120, 53))[:, None]
    mix(q, [0.500, 0.365, 0.250], 0.55 * red * step(0.6, 1.3, tone) * (1 - 0.8 * back))
    worn(q, p, [0.440, 0.310, 0.215], 0.40, 55, 1 - 0.75 * back)
    # Creases drawn aslant over thigh and knee.
    t, y = np.arctan2(np.abs(p[:, 2]) - 0.098, p[:, 0]) / (2 * np.pi), p[:, 1]
    crease = lambda y: np.abs(np.sin(np.pi * (13 * y + t + 0.8 * noise(p, 7, 56))))
    plain = (kind[rows] == "leg") * step(0.31, 0.36, y) * step(0.60, 0.54, y)
    rise = np.clip((crease(y - 0.004) - crease(y + 0.004)) / 0.10, -1, 1)
    q *= (1 + plain * (0.03 - 0.12 * rise - 0.32 * np.exp(-((crease(y) / 0.16) ** 2))) * step(-0.25, 0.30, noise(p, 9, 58) + 0.3))[:, None]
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
    # The ear: its rim folds over from the front round the back and runs out in the lobe; the hollow lies before it.
    rows = np.flatnonzero(kind == "ear")
    h = to_head(where[rows])
    x, y = (h[:, 0] - body.EAR_U) / 0.034, (h[:, 1] - body.EAR_V) / 0.046
    outer = done[2][rows, 2] * np.sign(where[rows, 2]) > 0.1
    c = flesh(h, 0.10)
    mix(c, [0.700, 0.400, 0.285], 0.55 * outer * step(0.86, 0.50, np.hypot(x, y)))
    mix(c, [0.560, 0.290, 0.200], 0.55 * outer * np.exp(-(((np.hypot(x, y) - 0.68) / 0.10) ** 2)) * step(-0.62, 0.05, y - 0.35 * x) * step(0.75, 0.25, x))
    mix(c, [0.860, 0.560, 0.415], 0.55 * outer * np.exp(-(((np.hypot(x - 0.22, y + 0.10) - 0.56) / 0.10) ** 2)) * step(0.05, -0.30, x) * step(-0.65, -0.30, y))
    mix(c, [0.430, 0.200, 0.140], 0.78 * outer * step(1.0, 0.25, np.hypot((x - 0.24) / 0.40, (y + 0.10 - 0.25 * x) / 0.46)))
    done[4][rows] = done[5][rows] = paint.grade(np.clip(c * 0.92, 0, 1))
    return tuple(done)


def far_tier(b, uv, near, base=paint.far_tier):
    done = base(b, uv, near)
    where, kind = done[1], done[3]
    his = np.isin(kind, ("hair", "nape"))  # Dale's plain facets are silver; gaps between locks would read as black panels.
    for m in (4, 5):
        done[m][his] = np.clip(np.maximum(done[m][his] @ paint.LUMA, 0.135)[:, None] * 0.80 * FAR_CURL / (FAR_CURL @ paint.LUMA), 0, 1)
    rows = np.flatnonzero(kind == "cap")
    h = to_head(where[rows])
    turn, low = np.arctan2(h[:, 2], h[:, 0] - body.CAP_U), body.rim_v(BADGE_AT)
    k = (h[:, 1] - low) / (body.CAP_TOP - low)
    x, y = (turn - BADGE_AT) * 0.150 / (BADGE_W * 1.15), ((k - BADGE_K[0]) / (BADGE_K[1] - BADGE_K[0]) * 2 - 1) / 1.1
    on = np.maximum(np.abs(x), np.abs(y)) < 1
    c = np.tile([0.700, 0.620, 0.510], (len(rows), 1))
    # A plain fir: its boughs would blur.
    mix(c, [0.105, 0.110, 0.070], step(0.10, -0.10, np.abs(x) - 0.27 * (0.80 - y)) * step(-0.78, -0.62, y))
    front = np.flatnonzero((kind == "shirt") & (where[:, 0] > 0) & (where[:, 1] > 0.62) & (where[:, 1] < 0.985))
    bound = np.flatnonzero((kind == "leg") & (where[:, 2] < 0) & (np.abs(where[:, 1] - 0.258) < 0.040)) if b.lod == 2 else []
    throat = np.flatnonzero(kind == "neck")
    for m in (4, 5):
        done[m][bound] = paint.grade(paint.PALE[None] * 1.05)
        done[m][throat] = paint.grade(paint.FLESH[None] * [0.86, 0.94, 0.94])
        # The shade between vest, tabs and shirt would run together into one black patch.
        dark = done[m][front]
        mix(dark, paint.grade(CANVAS[None] * 0.95)[0], step(0.20, 0.10, dark @ paint.LUMA))
        done[m][front] = dark
        done[m][rows[on]] = paint.grade(c[on])
        done[m][kind == "under"] = paint.grade(np.array([[0.110, 0.058, 0.036]]))
    return done


HOLES = ((0.078, 0.866, 0.236, 0.0230), (0.104, 0.748, 0.250, 0.0290), (0.020, 0.790, 0.315, 0.0220))


def turned(colour, where, kind, near, base=paint.turned):
    """After the turned picture: green skin, bruised sockets, a smeared mouth, holes in the sleeves, a soaked shirt."""
    sick, eyes, red = base(colour, where, kind, near)
    head, p = to_head(where), where
    bare = np.isin(kind, paint.SKIN)
    green = np.array([0.315, 0.365, 0.255]) * (1 + 0.24 * noise(p, 14, 161) + 0.18 * noise(p, 45, 162) + 0.10 * noise(p, 130, 163))[:, None]
    mix(green, [0.215, 0.265, 0.205], 0.60 * step(0.10, 0.50, noise(p, 9, 164) + 0.3 * noise(p, 40, 165)))
    mix(green, [0.200, 0.200, 0.200], 0.55 * step(0.030, 0.006, np.abs(noise(p, 17, 166) + 0.3 * noise(p, 50, 167))))
    mix(green, [0.330, 0.090, 0.075], 0.70 * step(0.40, 0.52, noise(p, 24, 168) + 0.5 * noise(p, 66, 169)))
    if near:
        # Nails, knuckles and the cup of the ear stay drawn.
        for part in ("hand", "finger", "ear"):
            rows = np.flatnonzero(kind == part)
            tone = colour[rows] @ paint.LUMA
            green[rows] *= np.clip(1 + 1.7 * (tone / np.median(tone) - 1), 0.42, 1.30)[:, None]
    skin = bare & ~eyes & (kind != "face")
    sick[skin] = green[skin]
    # ---- face
    face = np.flatnonzero((kind == "face") & ~eyes)
    v, w = head[face, 1], head[face, 2]
    a, front, old = np.abs(w), step(0.0, 0.05, head[face, 0]), sick[face]
    c = green[face]
    r = np.hypot((a - EYE_W) / 1.12, v - EYE_V)
    mix(c, [0.165, 0.070, 0.088], 0.92 * front * step(0.050, 0.029, r + 0.006 * noise(head[face], 40, 170)))
    mix(c, [0.055, 0.020, 0.030], front * step(0.030, 0.022, r))
    for lane in ([(0.007, 0.142, 0.0010), (0.011, 0.158, 0.0026), (0.008, 0.176, 0.0008)], [(0.066, 0.098, 0.0008), (0.052, 0.090, 0.0020), (0.046, 0.074, 0.0008)]):
        mix(c, [0.120, 0.130, 0.110], 0.75 * front * stroke(a, v, lane))
    brow = stroke(a, v, [(0.014, 0.156, 0.0040), (0.034, 0.170, 0.0066), (0.058, 0.174, 0.0058), (0.082, 0.164, 0.0020)])
    mix(c, [0.075, 0.042, 0.030], 0.92 * front * brow)
    rag = 0.8 * noise(head[face], 34, 171) + 0.55 * noise(head[face], 95, 172)
    m = np.hypot(w / 0.050, (v - 0.056) / np.where(v > 0.056, 0.032, 0.056)) + 1.25 * rag
    gore = front * step(1.15, 0.55, m)
    mix(c, [0.290, 0.042, 0.040], 0.88 * gore)
    mix(c, [0.170, 0.014, 0.020], 0.65 * gore * step(0.0, 0.40, noise(head[face], 60, 173)))
    hole = (old.max(1) < 0.20) & (v < 0.092) & (a < 0.055)  # The mouth the game puts its teeth into.
    c[hole] = old[hole]
    bearing = np.degrees(np.arctan2(w, head[face, 0] - body.FACE_MID))
    fuzz = 0.012 * noise(np.column_stack([w * 2.2, v * 0.6, 0 * v]), 95, 88)
    mix(c, [0.120, 0.070, 0.045], 0.85 * step(0.006, -0.0015, v - beard_top(bearing) + fuzz) * step(106, 74, np.abs(bearing)) * ~hole)
    mix(c, [0.200, 0.190, 0.135], 0.85 * step(70, 100, np.abs(bearing)) * step(0.150, 0.110, v) * ~hole)
    mix(c, [0.100, 0.058, 0.040], 0.9 * step(0.196, 0.206, v))
    sick[face] = c
    beard = (kind == "beard") | ((kind == "lock") & (head[:, 0] > 0.02) & (head[:, 1] < 0.09))
    q = p[beard]
    c = colour[beard] * [0.62, 0.70, 0.66]
    clot = np.exp(-((q[:, 2] / 0.030) ** 2)) * step(-0.01, 0.045, head[beard, 1])
    mix(c, [0.250, 0.026, 0.026], 0.80 * step(0.55, 1.05, clot + 1.1 * noise(q, 40, 143) + 0.8 * noise(q * [1, 0.3, 1], 140, 144)))
    sick[beard] = c
    # ---- clothes
    gear = ~np.isin(kind, (*paint.SKIN, *paint.HAIR, "wound"))
    sick[gear] = sick[gear] * [0.90, 0.99, 1.02]
    # The sleeves are soiled in soft clouds; what is torn shows raw skin between pale threads.
    arm = np.flatnonzero(kind == "sleeve")
    q = p[arm].copy()
    q[:, 2] = np.abs(q[:, 2])
    c = colour[arm] * [0.66, 0.67, 0.65]
    mix(c, [0.250, 0.205, 0.135], 0.55 * step(0.05, 0.60, noise(q, 11, 181) + 0.4 * noise(q, 36, 182)))
    mix(c, [0.230, 0.050, 0.040], 0.70 * step(0.42, 0.62, noise(q, 26, 183) + 0.5 * noise(q, 80, 184) + 0.35 * step(0.70, 0.64, q[:, 1])))
    for x, y, z, size in HOLES:
        far = np.hypot(np.hypot(q[:, 0] - x, q[:, 2] - z), (q[:, 1] - y) * 1.25) / size + 1.05 * noise(q, 40, 185) + 0.55 * noise(q, 130, 186)
        mix(c, [0.200, 0.120, 0.080], 0.75 * step(1.75, 1.25, far))
        mix(c, [0.700, 0.610, 0.470], 0.50 * line(far, 1.16, 0.13))
        mix(c, [0.045, 0.016, 0.014], step(1.05, 0.98, far))
        mix(c, [0.330, 0.085, 0.070], step(0.84, 0.62, far))
    sick[arm] = c
    # His hems are worn, not in holes: they lie close round the boot.
    hem = (kind == "leg") & (p[:, 1] < 0.26)
    sick[hem] = np.maximum(sick[hem], colour[hem] * [0.62, 0.64, 0.58])
    chest = np.isin(kind, ("shirt", "vest", "skirt", "placket", "stud", "pouch", "flap", "tab", "seat", "leg", "collar")) & (p[:, 0] > -0.02)
    q = p[chest]
    c = colour[chest] * [0.78, 0.76, 0.68]
    old = sick[chest]
    top = q[:, 1] > 0.60
    c = np.where(top[:, None], c, old)
    run = np.exp(-(((q[:, 2] + 0.16 * (q[:, 1] - 0.80)) / 0.092) ** 2)) * step(1.00, 0.93, q[:, 1]) * step(0.44, 0.70, q[:, 1])
    streak = noise(q * [1, 0.18, 1], 60, 152)
    rag = noise(q, 17, 151) + 0.8 * streak + 0.4 * noise(q, 110, 153)
    wet = step(0.32, 0.72, 0.78 * run + 0.75 * rag)
    mix(c, [0.430, 0.052, 0.045], 0.80 * wet)
    mix(c, [0.135, 0.012, 0.016], 0.75 * wet * step(0.10, 0.55, noise(q, 34, 154) + 0.6 * streak))
    sick[chest] = c
    return sick, eyes, red | (bare & ~eyes)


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
