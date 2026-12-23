"""Woman-b on the depot clerk's body: only what differs from her is modelled and painted here.

    nice -n 10 ~/.venvs/3dpipeline/bin/python tools/blender/figures/reuse/woman_b/figure.py

Face, ears, hands, arms, sleeves, legs, the combed hair, the weights and the whole paint and tier pipeline are the
clerk's own functions. It writes into the clerk's slot (see stage.sh), so her rig, face row and cuts apply.
"""

from pathlib import Path
import sys

import numpy as np

ROOT = Path(__file__).resolve().parents[5]
sys.path[:0] = [str(ROOT / "assets/skin.depot-clerk"), str(ROOT / "tools/blender/figures")]
import paint  # noqa: E402
import sculpt as body  # noqa: E402
from authored import between, line, mix, noise, rigid, step, stroke, tube, unit  # noqa: E402

J, from_head = body.J, body.from_head
KHAKI, KNIT, LILAC, PLUM = np.array([0.530, 0.475, 0.375]), np.array([0.365, 0.345, 0.335]), np.array([0.500, 0.425, 0.700]), np.array([0.235, 0.130, 0.290])
BADGE, SKIN_SHADE, HIDE = np.array([0.600, 0.185, 0.145]), np.array([0.80, 0.50, 0.36]), np.array([0.150, 0.110, 0.100])

# ---------------------------------------------------------------- shape: tables
body.TRUNK = [
    (0.628, 0.158, 0.128, -0.134), (0.636, 0.168, 0.138, -0.144), (0.666, 0.174, 0.144, -0.144), (0.705, 0.162, 0.132, -0.126), (0.745, 0.150, 0.122, -0.112), (0.790, 0.146, 0.118, -0.110), (0.860, 0.150, 0.116, -0.113),
    (0.920, 0.153, 0.111, -0.113), (0.965, 0.146, 0.098, -0.106), (1.000, 0.126, 0.080, -0.094), (1.026, 0.094, 0.062, -0.076), (1.044, 0.066, 0.050, -0.058),
]
body.LEG = [
    (0.672, -0.002, 0.064, 0.060, 0.104), (0.622, 0.000, 0.074, 0.069, 0.106), (0.490, 0.002, 0.104, 0.079, 0.100), (0.430, 0.004, 0.121, 0.081, 0.096), (0.385, 0.006, 0.133, 0.083, 0.095), (0.345, 0.006, 0.144, 0.080, 0.092), (0.310, 0.003, 0.152, 0.080, 0.092), (0.277, 0.000, 0.158, 0.077, 0.089),
    (0.268, -0.002, 0.160, 0.086, 0.096), (0.254, -0.003, 0.163, 0.089, 0.098), (0.180, -0.005, 0.169, 0.089, 0.097), (0.169, -0.006, 0.170, 0.077, 0.088), (0.205, -0.004, 0.168, 0.056, 0.064),
]
body.BUN, body.BUN_R = np.array([-0.118, 0.368, 0.0]), np.array([0.116, 0.106, 0.126])
body.WOUND += [([(130, -62), (180, -46), (-130, -62)], 0.040), ([(165, -20), (-165, -34), (-110, -40)], 0.034)]
# A wavy tail falls out behind the bun: bearing, height, distance; half width. The clerk's curls at the nape go.
body.LOOSE = body.LOOSE[:3] + [
    ([(180, 0.322, 0.030), (180, 0.262, 0.098), (183, 0.180, 0.096), (177, 0.100, 0.120), (182, 0.030, 0.104), (178, -0.010, 0.150)], 0.056),
    ([(170, 0.322, 0.026), (165, 0.264, 0.086), (161, 0.186, 0.090), (167, 0.104, 0.104), (162, 0.044, 0.088), (156, 0.014, 0.128)], 0.050),
    ([(-170, 0.322, 0.026), (-164, 0.256, 0.088), (-168, 0.170, 0.100), (-161, 0.090, 0.092), (-167, 0.026, 0.108), (-161, -0.012, 0.142)], 0.050),
    ([(175, 0.302, 0.050), (173, 0.232, 0.116), (176, 0.150, 0.118), (170, 0.082, 0.140), (173, 0.056, 0.184)], 0.036),
    ([(-174, 0.302, 0.050), (-172, 0.222, 0.114), (-177, 0.136, 0.122), (-170, 0.060, 0.122), (-175, 0.026, 0.166)], 0.038),
    ([(158, 0.304, 0.024), (151, 0.240, 0.060), (155, 0.160, 0.062), (148, 0.080, 0.066), (142, 0.056, 0.104)], 0.034),
    ([(-158, 0.304, 0.024), (-151, 0.236, 0.062), (-156, 0.150, 0.060), (-148, 0.066, 0.072), (-141, 0.036, 0.108)], 0.034),
]
TAIL = (23, 40)  # seeds of the tail in the paint


# ---------------------------------------------------------------- shape: pieces
def shirt(g, base=body.shirt):
    base(g)
    # Longer collar points.
    for i, (part, (s, v)) in enumerate(zip(g.part, g.local)):
        if part == "collar" and v == 1:
            tip = np.exp(-((min(s, 1 - s) / 0.055) ** 2))
            g.v[i] = [g.v[i][0] + 0.016 * tip, g.v[i][1] - 0.034 * tip, g.v[i][2]]
    if g.lod == 2:
        return
    neck = [(-0.002, 0.985, 0, 0.068, 0.066), (0.000, 1.030, 0, 0.0605, 0.0605), (0.003, 1.070, 0, 0.0580, 0.0570), (0.003, 1.075, 0, 0.0500, 0.0500)]
    g.grid("knit", tube(neck if g.lod == 0 else neck[:3:2], [14, 5][g.lod]), body.throat)
    if g.lod == 0:
        # The shirt's dark inner side round the waist.
        t = np.arange(16) * np.pi / 8
        rows = [body.trunk_at(t, np.full(16, 0.555), -0.004), np.column_stack([0.10 * np.cos(t), np.full(16, 0.670), 0.12 * np.sin(t)])]
        g.grid("hem", rows, body.trunk_weights, out=np.vstack(rows) * [2, 1, 2] + [0, 0.1, 0])


def trunk_at(turn, y, off=0.0, base=body.trunk_at):
    # The blouse's rings, moved up to a hem over the trousers.
    return base(turn, np.interp(y, [0.555, 0.575, 0.600, 0.650, 0.740, 2], [0.632, 0.633, 0.634, 0.664, 0.738, 2]), off)


def block(g, part, centre, half, outline, layers):
    """A soft block on the belly: layers of (size, height)."""
    o = np.array([1.0, 0.0, 0.0])
    at = lambda x, y, k, h: centre + [h - 0.020 * x * x, y * half[1] * k, x * half[0] * k]
    rows = [[at(x, y, k, h) for x, y in outline] for k, h in layers]
    flat = np.array(outline, float)
    hold = body.trunk_weights([centre])[0]
    g.grid(part, rows, hold, normal=body.pillow(rows, centre, o, 0.6), caps=(False, True), out=centre - o * 0.05, local=np.vstack([np.vstack([flat * k for k, _ in layers]), [[0, 0]]]))


def belongings(g):
    """In place of the apron: pouch, spectacles and watch."""
    if g.lod == 2:
        return
    dome = [(-1, -0.70), (-0.72, -1), (0.72, -1), (1, -0.70), (1.0, 0.10), (0.80, 0.60), (0.36, 0.95), (-0.36, 0.95), (-0.80, 0.60), (-1.0, 0.10)]
    centre = np.array([0.148, 0.686, 0.0])
    if g.lod:
        block(g, "pouch", centre, (0.066, 0.072), [(-1, -1), (1, -1), (0.9, 0.5), (0, 1), (-0.9, 0.5)], [(1.0, -0.010), (0.9, 0.034)])
        spectacles(g, 6)
        return
    block(g, "pouch", centre, (0.070, 0.074), dome, [(1.0, -0.014), (1.02, 0.010), (0.78, 0.027)])
    block(g, "flap", centre - [0, 0.026, 0], (0.045, 0.036), [(-1, -0.8), (-0.85, -1), (0.85, -1), (1, -0.8), (1, 0.85), (0.9, 1), (-0.9, 1), (-1, 0.85)], [(1.0, 0.014), (1.0, 0.036), (0.88, 0.041)])
    spectacles(g, 16)
    # A watch on her left wrist.
    elbow, wrist, _, thumb, back = body.hand_frame(-1)
    fore = unit(wrist - elbow)
    at = lambda t: elbow + (wrist - elbow) * t
    hold = lambda points: [between("foreArmL", "handL", step(-0.050, 0.030, (p - wrist) @ fore)) for p in points]
    g.grid("watch", tube([(*at(t), r, r + 0.004) for t, r in ((0.80, 0.030), (0.805, 0.0385), (0.905, 0.0375), (0.91, 0.029))], 10, up=thumb, side=-1), hold)
    a = np.arange(10) * np.pi / 5
    face = lambda r, h: at(0.855) + back * h + (np.cos(a)[:, None] * fore + np.sin(a)[:, None] * np.cross(fore, back)) * r
    g.grid("dial", [face(0.0195, 0.028), face(0.0215, 0.044), face(0.0165, 0.046)], hold, caps=(False, True), out=at(0.855))


RIM_W, RIM_V, RIM_R = body.EYE_W + 0.0025, body.EYE_V + 0.001, 0.0410


def spectacles(g, n):
    a = np.arange(n) * 2 * np.pi / n
    w, v = RIM_W + np.cos(a) * RIM_R, RIM_V + np.sin(a) * RIM_R
    fine = np.arange(32) * np.pi / 16
    fw, fv = RIM_W + np.cos(fine) * RIM_R, RIM_V + np.sin(fine) * RIM_R
    skin = body.face_at(body.turn_of(fw, fv), fv)[:, 0]
    # The lens plane follows the face outwards and clears it all round.
    slope = np.polyfit(fw, skin, 1)[0]
    lift = (skin - slope * fw).max() + 0.007
    front = lambda x: slope * x + lift

    def one(side):
        ring = lambda r, d: from_head(np.column_stack([front(w) + d, RIM_V + np.sin(a) * r, side * (RIM_W + np.cos(a) * r)]))
        core = from_head(np.column_stack([front(w), v, side * w]))
        if g.lod:
            g.grid("glasses", [ring(RIM_R - 0.006, 0), ring(RIM_R + 0.005, 0)], rigid("head"), out=np.tile(from_head([0, RIM_V, 0]), (2 * n, 1)))
            return
        t = 0.0046
        g.grid("glasses", [ring(RIM_R - t, 0), ring(RIM_R, t), ring(RIM_R + t, 0), ring(RIM_R, -t), ring(RIM_R - t, 0)], rigid("head"), out=np.tile(core, (5, 1)))
        # The arm runs back over the ear.
        x = RIM_W + RIM_R
        path = from_head([(front(x), RIM_V + 0.012, side * x), (front(x) - 0.030, RIM_V + 0.014, side * 0.1260), (0.030, RIM_V + 0.016, side * 0.1350), (-0.010, RIM_V + 0.022, side * 0.1380)])
        g.grid("glasses", tube(np.column_stack([path, np.full(4, 0.0040), [0.0085, 0.0060, 0.0050, 0.0050]]), 4, start=np.pi / 4, up=(0, 1, 0)), rigid("head"), caps=(True, True), out=np.vstack([path.repeat(4, 0), path[1:2], path[-2:-1]]))

    g.both(one)
    if g.lod == 0:
        x = RIM_W - RIM_R
        path = from_head([(front(x), RIM_V + 0.006, -x), (front(0) + 0.004, RIM_V + 0.014, 0), (front(x), RIM_V + 0.006, x)])
        g.grid("glasses", tube(np.column_stack([path, np.full(3, 0.0042), np.full(3, 0.0042)]), 4, up=(1, 0, 0)), rigid("head"))


def legs(g, base=body.legs):
    base(g)
    # Bare ankles reach down into the slip-ons.
    for i, part in enumerate(g.part):
        if part == "sock" and g.v[i][1] < 0.16:
            g.v[i] = [g.v[i][0] - 0.014, 0.092, g.v[i][2]]
        elif part == "wound" and 0.45 < g.v[i][1] < 0.70:
            # The donor's hip cap, fitted to narrower trousers.
            z = 0.090 * np.sign(g.v[i][2])
            g.v[i] = [g.v[i][0] * 0.80, g.v[i][1], z + (g.v[i][2] - z) * 0.80]
        elif part == "pelvis" and g.v[i][1] > 0.605:
            g.v[i] = [g.v[i][0], g.v[i][1] + 0.062, g.v[i][2]]


def shoes(g):
    n = [14, 6, 4][g.lod]
    t = np.arange(n) * 2 * np.pi / n + (np.pi / 4 if g.lod == 2 else 0)
    H, T = body.HEEL, body.TOE

    def one(side):
        ring = lambda *r, **m: body.boot_ring(t, *r, side=side, **m)
        at = lambda a, h: body.boot_point(np.array(float(a)), float(h), np.array(0.0), side)
        foot = rigid("foot" + body.side_of(side))
        if g.lod:
            rows = [ring(0.0, H, T, 0.071), ring(0.078, H + 0.004, T - 0.010, 0.068), ring(0.250, H + 0.042, 0.022, 0.040)]
            g.grid("upper", rows if g.lod == 1 else [rows[0], rows[2]], foot, caps=(True, g.lod == 2), out=at(0.03, 0.05))
            return
        g.grid("sole", [ring(0.0, H + 0.003, T - 0.003, 0.070), ring(0.005, H, T + 0.002, 0.0745), ring(0.024, H - 0.001, T + 0.003, 0.0750), ring(0.029, H + 0.006, T - 0.006, 0.066)], foot, caps=(True, False), out=at(0.03, 0.05))
        rows = [ring(0.026, H + 0.006, T - 0.006, 0.066), ring(0.050, H + 0.001, T - 0.001, 0.0695), ring(0.072, H + 0.001, T - 0.012, 0.0670, waist=0.06), ring(0.090, H + 0.003, T - 0.040, 0.060, waist=0.03),
                ring(0.102, H + 0.005, 0.098, 0.0560, 0.006, waist=0.0), ring(0.112, H + 0.008, 0.070, 0.0520, 0.022, waist=0.0), ring(0.116, H + 0.014, 0.060, 0.0460, 0.026, waist=0.0), ring(0.088, H + 0.024, 0.052, 0.0400, waist=0.0)]
        g.grid("upper", rows, foot, out=np.vstack([np.tile(at(0.02, 0.06), (6 * n, 1)), np.tile(at(-0.01, 0.09), (n, 1)), rows[7] + (rows[7] - at(-0.012, 0.100))]))

    g.both(one)


def pencil(g):
    """In place of the clerk's pencil: the body of the tail, which the curls lie on."""
    if g.lod:
        return
    path = [(-0.170, 0.325, 0, 0.050, 0.036), (-0.232, 0.290, 0, 0.076, 0.046), (-0.262, 0.215, 0, 0.088, 0.048), (-0.250, 0.130, 0, 0.082, 0.042), (-0.256, 0.050, 0, 0.056, 0.030), (-0.244, 0.004, 0, 0.016, 0.012)]
    p = tube(path, 10, up=(-1, 0, 0))
    g.grid("knot", from_head(p), rigid("head"), out=from_head(np.array(path)[:, :3]).repeat(10, 0), local=np.column_stack([np.tile(np.arange(10) * np.pi / 5, 6), np.repeat(np.linspace(0.0, 1.0, 6), 10)]))


def far_hair(g, base=body.far_hair):
    base(g)
    p = from_head([(-0.200, 0.330, 0), (-0.300, 0.215, 0), (-0.280, 0.020, 0)])
    r = [0.045, 0.072, 0.034]
    g.grid("hair", tube(np.column_stack([p, r, np.array(r) * 0.8]), 3, up=(-1, 0, 0)), rigid("head"), caps=(False, True), out=np.vstack([p.repeat(3, 0), p[1:2]]))


body.shirt, body.trunk_at, body.apron, body.legs, body.shoes, body.far_hair, body.pencil = shirt, trunk_at, belongings, legs, shoes, far_hair, pencil

# ---------------------------------------------------------------- paint
paint.GAIN |= {"knit": 1.0, "hem": 0.2, "pouch": 2.0, "flap": 2.0, "glasses": 1.0, "watch": 1.1, "dial": 1.6}
paint.FAMILY |= {"pouch": "pouch", "flap": "pouch", "sock": "upper", "hem": "none", "watch": "arm", "dial": "none"}
paint.SHARED += ("sock",)
paint.CREAM, paint.STRIPE, paint.RED, paint.DENIM = KHAKI, KHAKI * 0.96, KHAKI, np.array([0.142, 0.122, 0.128])
paint.TORN.pop("apron")
paint.stripes = lambda *a, **k: None
body.apron_reach = lambda y: 0 * np.asarray(y)


def hair_paint(target, h, local, kind, normal, base=paint.hair_paint):
    c = base(target, h, local, kind, normal)
    grey = (c @ paint.LUMA)[:, None]
    c = grey * [1.30, 0.90, 0.78] * 0.68
    seed, t = np.floor(local[:, 0]), local[:, 1]
    tail = (kind == "lock") * (seed >= TAIL[0]) * (seed < TAIL[1])
    c += (grey * [1.52, 0.94, 0.62] * 0.92 - c) * (tail * (0.10 + 0.90 * step(0.15, 0.85, t)))[:, None]
    return c


def face_paint(h, fear, lod, base=paint.face_paint):
    c = base(h, fear, lod)
    v, w = h[:, 1], h[:, 2]
    front = step(0.03, 0.08, h[:, 0])
    iris = front * step(0.0205, 0.0185, np.hypot(np.abs(w + 0.0065) - body.EYE_W + 0.0, v - body.EYE_V)) * (c.max(1) < 0.80)
    mix(c, [0.150, 0.115, 0.110], 0.55 * iris)
    for side in (-1, 1):
        x, y, up = w * side - body.EYE_W, v - body.EYE_V, (0.009 if fear else 0.0) + 0.003 * (side < 0)
        mix(c, [0.095, 0.050, 0.045], front * stroke(x, y, [(-0.030, 0.0430 + up + 0.010 * fear, 0.0046), (-0.012, 0.0480 + up, 0.0070), (0.010, 0.0490 + up, 0.0060), (0.031, 0.0415 + up, 0.0022)]))
        if lod == 2:
            mix(c, [0.36, 0.26, 0.20], front * line(np.hypot(x - 0.0025, y), RIM_R, 0.0060))
    return c


def sewn_edge(c, edge, along):
    paint.sewn(c, edge, along, (0.66, 0.50, 0.34), half=0.0010, pitch=0.0085)


def dress_paint(target, where, normal, kind, local, base=paint.dress_paint):
    out = base(target, where, normal, kind, local)
    rows_of = lambda part: np.flatnonzero(kind == part)
    # ---- shirt: a placket open over the knitted polo neck, edged with a zigzag ribbon
    rows = rows_of("shirt")
    p = where[rows]
    turn, y, z = np.arctan2(p[:, 2], p[:, 0]), p[:, 1], np.abs(p[:, 2])
    c = paint.linen(target, p, turn * 0.15, y)
    fold = np.sin(turn * 7 + 18 * y + 3 * noise(p, 5, 46)) * step(0.82, 0.70, y)
    c *= (1 - 0.24 * step(0.1, 1, -fold) + 0.10 * step(0.1, 1, fold))[:, None]
    for path in ([(0.030, 0.815, 0.001), (0.070, 0.765, 0.006), (0.120, 0.735, 0.001)],):
        c *= (1 - 0.22 * stroke(z, y, path) + 0.12 * stroke(z, y - 0.010, path))[:, None]
    front = p[:, 0] > 0.02
    half = np.interp(y, [0.765, 0.810, 0.900, 0.985, 1.040], [0.0, 0.008, 0.024, 0.038, 0.046])
    tooth = np.abs((y / 0.034) % 1 - 0.5) * 2 * 0.0170
    opened = front & (y > 0.760)
    ribbon = opened * step(0.0008, -0.0008, z - half - 0.0110 - tooth)
    c *= paint.dark(z - half - 0.0125 - tooth, 0.0030, 0.45, opened)
    mix(c, BADGE, ribbon)
    c *= (1 + ribbon * (0.20 * noise(p, 60, 151) + 0.14 * noise(p, 150, 152)))[:, None]
    inner = opened & (z < half)
    c[inner] = (KNIT * (0.80 + 0.13 * np.sin(p[:, 2:] * 2 * np.pi / 0.0075)))[inner]
    c *= paint.dark(z - half, 0.0026, 0.60, opened)
    c *= paint.dark(z, 0.0012, 0.45, front & (y < 0.762))
    sewn_edge(c, y - 0.648, turn * 0.16)
    c *= paint.dark(y - 0.632, 0.0060, 0.35)
    out[rows] = c
    rows = rows_of("knit")
    p = where[rows]
    turn = np.arctan2(p[:, 2], p[:, 0])
    out[rows] = KNIT * (0.92 + 0.16 * np.sin(turn * 46) - 0.35 * np.exp(-(((p[:, 1] - 1.040) / 0.004) ** 2)) * 0.6)[:, None]
    out[rows_of("hem")] = KHAKI * 0.25
    # ---- rolled cuffs show the lining
    rows = rows_of("sleeve")
    v = local[rows, 1] * (len(body.SLEEVE) - 1)
    c, on = out[rows], (v > 5.95) & (v < 9.6)
    c[on] = (c @ paint.LUMA)[on, None] / 0.44 * LILAC
    out[rows] = c
    rows = rows_of("leg")
    p, v = where[rows], local[rows, 1] * (len(body.LEG) - 1)
    c, on = out[rows], v > body.CUFF - 0.5
    c[on] = (PLUM * (1 + 0.30 * noise(p, 16, 153) + 0.16 * noise(p, 70, 154))[:, None])[on]
    c *= paint.dark(v - (body.CUFF - 0.5), 0.35, 0.55)
    c *= np.where(v > body.CUFF + 3.4, 0.35, 1)[:, None]
    sewn_edge(c, np.where(on, p[:, 1] - 0.194, 1), np.arctan2(p[:, 2] - 0.16, p[:, 0]) * 0.09)
    out[rows] = c
    out[rows_of("sock")] = paint.flesh(where[rows_of("sock")], 0.10) * (0.72 + 0.28 * step(0.200, 0.165, where[rows_of("sock"), 1]))[:, None]
    # ---- pouch: a dark bag between two gathered cheeks, a stitched pocket in front
    rows = rows_of("pouch")
    p, (x, y) = where[rows], local[rows].T
    c = paint.linen(target, p, p[:, 2], p[:, 1], 7) * 0.94
    r = np.hypot(x / 0.66, (y + 0.25) / 0.98)
    c *= (1 - 0.16 * step(0.0, 1, np.sin(np.arctan2(y, x) * 14 + 2 * noise(p, 20, 155))))[:, None]
    mix(c, [0.135, 0.115, 0.108], step(1.03, 0.97, r))
    sewn_edge(c, (r - 1.10) * 0.050, np.arctan2(y, x) * 0.06)
    out[rows] = c
    rows = rows_of("flap")
    p, (x, y) = where[rows], local[rows].T
    c = paint.linen(target, p, p[:, 2], p[:, 1], 9) * 1.04
    edge = np.minimum((1 - np.abs(x)) * 0.045, (1 - np.abs(y)) * 0.036)
    sewn_edge(c, edge - 0.0055, p[:, 2] + p[:, 1])
    sewn_edge(c, y * 0.036 - 0.012, p[:, 2])
    c *= paint.dark(edge, 0.0020, 0.35) * paint.dark(y * 0.036 - 0.009, 0.0022, 0.40)
    out[rows] = c
    # ---- small things
    rows = rows_of("glasses")
    out[rows] = np.array([0.470, 0.350, 0.275]) * (1 + 0.22 * noise(where[rows], 40, 156) + 0.30 * step(0.2, 0.9, normal[rows, 1]))[:, None]
    out[rows_of("hoop")] *= [0.52, 0.62, 1.10]
    rows = rows_of("watch")
    out[rows] = np.array([0.210, 0.110, 0.085]) * (1 + 0.4 * noise(where[rows], 50, 157))[:, None]
    rows = rows_of("dial")
    elbow, wrist, *_, back = body.hand_frame(-1)
    q = where[rows] - (elbow + (wrist - elbow) * 0.855)
    r = np.linalg.norm(q - np.outer(q @ back, back), axis=1)
    out[rows] = np.where(r[:, None] < 0.0150, [0.780, 0.740, 0.660], [0.300, 0.220, 0.170])
    return out


def shoe_paint(target, out, where, normal, kind):
    """Dark leather slip-ons: worn toe, stitched apron seam, brown welt."""
    rows = np.flatnonzero(np.isin(kind, ("upper", "sole")))
    p, k = where[rows], kind[rows]
    c0, s0 = np.cos(body.YAW), np.sin(body.YAW)
    x, z, y = p[:, 0] - J["footR"][0], p[:, 2] - J["footR"][2], p[:, 1]
    a, w = x * c0 + z * s0, -x * s0 + z * c0
    c = np.tile(HIDE, (len(rows), 1)) * (1 + 0.24 * noise(p, 14, 91) + 0.14 * noise(p, 60, 92))[:, None]
    mix(c, [0.300, 0.225, 0.190], 0.55 * step(0.0, 0.5, noise(p, 20, 95) + 0.6 * noise(p, 70, 96)) * step(0.05, 0.12, a) + 0.22 * step(0.4, 0.9, normal[rows, 1]))
    crease = np.sin((a * 1.0 + 0.6 * w * w / 0.05) * 2 * np.pi / 0.020 + 2 * noise(p, 20, 97)) * step(0.05, 0.075, a) * step(0.120, 0.095, a) * step(0.070, 0.085, y)
    c *= (1 - 0.30 * step(0.2, 1, -crease) + 0.16 * step(0.2, 1, crease))[:, None]
    seam = np.where((a > 0.0) & (y > 0.05), y - np.interp(a, [0.0, 0.060, 0.110, 0.150], [0.108, 0.094, 0.082, 0.070]), 1)
    sewn_edge(c, seam, a)
    sewn_edge(c, np.where(a < 0.055, y - np.interp(a, [body.HEEL, 0.05], [0.104, 0.124]), 1), a + w)
    c *= paint.dark(y - 0.030, 0.0040, 0.55, k == "upper")
    sole = k == "sole"
    q = np.tile([0.250, 0.150, 0.095], (len(rows), 1)) * (1 + 0.25 * noise(p, 26, 98))[:, None] * paint.dark(y - 0.016, 0.0016, 0.45)
    c[sole] = q[sole]
    out[rows] = c


def far_tier(b, uv, near, base=paint.far_tier):
    done = base(b, uv, near)
    kind, out, fear = done[3], done[4], done[5]
    for c in (out, fear):
        c[kind == "pelvis"] = paint.grade(paint.DENIM)
        c[kind == "under"] *= 0.6
    return done


paint.hair_paint, paint.face_paint, paint.dress_paint, paint.shoe_paint, paint.far_tier = hair_paint, face_paint, dress_paint, shoe_paint, far_tier

if __name__ == "__main__":
    for lod in range(3):
        b = body.sculpt(lod)
        names, count = np.unique(b.part[b.f[:, 0]], return_counts=True)
        print(lod, len(b.f), dict(zip(names.tolist(), count.tolist())))
    if "--shape" not in sys.argv:
        paint.main()
