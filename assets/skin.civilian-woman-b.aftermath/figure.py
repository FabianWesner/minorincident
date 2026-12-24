"""The woman with the round glasses after the outbreak: dusty and torn, her left forearm dressed, on her own rig.

    nice -n 10 ~/.venvs/3dpipeline/bin/python assets/skin.civilian-woman-b.aftermath/figure.py

Body, shirt, shoes and most of the paint are those of skin.civilian-woman-b/figure.py. New here: a rounder knot with a curling
tail and a layered fringe, larger eyes and freckles, the dressing, raw ends the game shows only after a cut, and `look`.
Her own rig is read too: node --import tsx tools/assets/figure-blueprint.mjs civilian-woman-b, then tools/blender/figures/reuse/stage.sh.
"""

import json
from pathlib import Path
import sys
from types import SimpleNamespace

import numpy as np

HERE = Path(__file__).resolve().parent
ROOT = HERE.parents[1]
sys.path[:0] = [str(ROOT / "assets/skin.civilian-woman-b"), str(ROOT / "assets/skin.depot-clerk"), str(ROOT / "tools/blender/figures")]
sys.path.append(str(HERE))
import paint  # noqa: E402
import sculpt as body  # noqa: E402
import look  # noqa: E402
import stumps  # noqa: E402
from authored import between, line, mix, noise, rigid, spline, step, stroke, tube, unit  # noqa: E402

# Tall round eyes behind the lenses; infectedLandmarks.json carries the same size for the lids.
body.EYE_RW, body.EYE_RV = 0.0320, 0.0285
# What of the clerk is used past the woman's own version of it.
CLERK = {k: getattr(body, k) for k in ("lock", "far_hair", "shirt", "legs")} | {k: getattr(paint, k) for k in ("hair_paint", "face_paint", "far_tier", "near_tier", "sky", "turned")}
import figure as woman  # noqa: E402

J, from_head, to_head = body.J, body.from_head, body.to_head
ID = "civilian-woman-b.aftermath"
KHAKI, sewn_edge = woman.KHAKI, woman.sewn_edge
woman.BADGE = np.array([0.700, 0.320, 0.235])

# ---------------------------------------------------------------- shape: tables
# Wide sleeves below the shoulder.
body.SLEEVE = [(*q[:3], *(np.array(q[3:5]) * (1.09 if 3 <= i <= 9 else 1)), q[5]) for i, q in enumerate(body.SLEEVE)]
# The fringe leaves a parting high on her left in separate locks that overlap and lift off at their ends: bearing, height, distance; half width.
FRINGE = [
    ([(-20, 0.334, -0.004), (8, 0.338, 0.022), (38, 0.312, 0.034), (66, 0.262, 0.036), (88, 0.214, 0.032), (102, 0.176, 0.030)], 0.040),
    ([(-23, 0.324, -0.002), (-2, 0.318, 0.026), (26, 0.284, 0.038), (52, 0.238, 0.038), (72, 0.198, 0.032), (84, 0.166, 0.032)], 0.036),
    ([(-25, 0.314, 0.000), (-9, 0.298, 0.022), (12, 0.267, 0.036), (33, 0.238, 0.037), (52, 0.212, 0.033), (66, 0.182, 0.034)], 0.030),
    ([(-26, 0.304, 0.002), (-17, 0.280, 0.020), (-3, 0.256, 0.030), (12, 0.237, 0.033), (26, 0.226, 0.030), (37, 0.222, 0.022)], 0.021),
    ([(-24, 0.318, 0.004), (-19, 0.284, 0.028), (-11, 0.246, 0.040), (-4, 0.214, 0.038), (-1, 0.188, 0.032)], 0.014),
    ([(-24, 0.332, -0.004), (-44, 0.312, 0.026), (-62, 0.270, 0.036), (-77, 0.222, 0.034), (-88, 0.180, 0.032)], 0.040),
    ([(-25, 0.318, 0.000), (-37, 0.290, 0.022), (-48, 0.248, 0.034), (-57, 0.210, 0.034), (-62, 0.176, 0.032)], 0.026),
]
body.LAID = FRINGE + body.LAID[4:]
# Tendrils before the ears.
body.LOOSE = [
    ([(50, 0.214, 0.008), (54, 0.176, 0.020), (59, 0.136, 0.022), (60, 0.104, 0.018), (57, 0.074, 0.020), (61, 0.050, 0.033)], 0.0180),
    ([(62, 0.200, 0.006), (67, 0.164, 0.014), (70, 0.126, 0.014), (66, 0.092, 0.022)], 0.0130),
    ([(-58, 0.278, 0.016), (-60, 0.226, 0.014), (-63, 0.176, 0.010), (-65, 0.120, 0.008), (-61, 0.074, 0.014), (-64, 0.050, 0.024)], 0.0190),
]
# The knot: thick strands leave its foot, arch over it and tuck in on the other side. Bearing, lift, distance; half width.
TWISTS = [
    ([(100, -40), (76, -6), (44, 14), (4, 16), (-32, -4), (-54, -38)], 0.040), ([(66, -44), (58, 8), (40, 46), (-10, 68), (-80, 56), (-124, 14)], 0.044), ([(18, -44), (8, 4), (-12, 38), (-52, 54), (-100, 34), (-132, -10)], 0.040),
    ([(-34, -44), (-48, -4), (-72, 26), (-106, 26), (-136, -4), (-150, -38)], 0.040), ([(124, -44), (116, 6), (122, 46), (172, 66), (214, 44), (222, 4)], 0.044), ([(172, -38), (176, 4), (160, 36), (128, 42), (94, 22), (74, -16)], 0.040),
]
TAIL = (23, 40)  # seeds of the tail in the paint  # seeds of the tail in the paint
# Her curls, in the head frame: how far out behind, how far down, to the side; phase and turns of the wave; half width.
CURLS = [
    (0.200, 0.330, 0.004, 0.4, 2.05, 0.043), (0.165, 0.302, 0.060, 2.6, 1.85, 0.040), (0.165, 0.318, -0.062, 5.2, 1.95, 0.040), (0.245, 0.262, 0.030, 4.0, 1.80, 0.038),
    (0.240, 0.296, -0.034, 1.4, 1.90, 0.038), (0.110, 0.290, 0.100, 0.6, 1.65, 0.033), (0.110, 0.312, -0.102, 3.4, 1.75, 0.033),
]
body.LOOSE += [([(180, 0.3, 0.0), (180, 0.2, 0.0)], 0.03)] * len(CURLS)
# Fine strands that leave the fringe over the brow and the outline of the hair; half width.
WISPS = [
    ([(-26, 0.300, 0.014), (-27, 0.262, 0.032), (-24, 0.222, 0.034), (-18, 0.190, 0.026)], 0.0055),
    ([(-34, 0.300, 0.016), (-43, 0.262, 0.034), (-50, 0.222, 0.034), (-54, 0.190, 0.024)], 0.0120),
]
body.STRAY = [rows for rows, _ in WISPS]
body.WOUND = body.WOUND[:6]
RIM_R = woman.RIM_R = 0.0445


# ---------------------------------------------------------------- shape: pieces
def shell(g, n, rows, relief, base=body.shell):
    # Mostly covered by the locks.
    base(g, 22, rows, relief)


def curl(out, drop, aside, phase, turns, _):
    """One curl of the tail: it springs back from under the bun, falls, and winds ever wider towards its end."""
    t = np.linspace(0, 1, 17)
    wave = phase + turns * 2 * np.pi * t
    amp = 0.006 + 0.044 * step(0.10, 0.75, t)
    way = np.column_stack([-0.168 - 0.46 * out * np.sin(np.minimum(t * 1.9, 1.25) * np.pi / 2), 0.318 + 0.022 * np.sin(np.minimum(t * 5, 1) * np.pi) - 1.06 * drop * t**1.25, 1.15 * aside * step(-0.15, 0.6, t)])
    # The rig tips her head up: what hangs straight leans back in the head's own frame.
    way[:, 0] -= 0.36 * drop * t
    return way + np.column_stack([np.cos(wave), 0.35 * np.sin(wave * 1.0 + 0.6), np.sin(wave)]) * amp[:, None]


def fine_tip(steps):
    """Locks run out in a fine point instead of a cut end."""
    return 1 - 0.42 * step(0.70, 0.95, np.linspace(0, 1, steps))


def lock(g, path, width, seed, steps=9, base=CLERK["lock"], **how):
    n = round(seed * 100)
    if n >= 70:
        return
    if n < len(FRINGE):
        steps, width = 9, FRINGE[n][1] * fine_tip(9)
        how |= {"cols": 3 if n == 4 else 4, "high": 0.46, "ends": (0.40, 0.05), "belly": (0.32, 0.62)}
    if n >= 60:
        # A thin strand: two edges, rounded by its light alone.
        steps, how, width = 6, how | {"ends": (0.7, 0.08), "belly": (0.3, 0.7)}, WISPS[n - 60][1]
    elif n >= TAIL[0] and n < TAIL[1]:
        # The curls round off away from the middle of the tail, not from the head.
        path = curl(*CURLS[n - TAIL[0]])
        width, steps = CURLS[n - TAIL[0]][5] * fine_tip(12), 12
        p = spline(path, steps)
        how |= {"mid": np.column_stack([np.linspace(-0.220, -0.330, steps), p[:, 1] - 0.02, 0 * p[:, 2]]), "high": 0.66, "ends": (0.62, 0.04), "belly": (0.24, 0.72)}
    elif n >= 40:
        # Over the knot instead of round it.
        rows, width = TWISTS[n - 40]
        r = np.array(rows, float)
        path = body.on_bun(r[:, 0], r[:, 1], np.array([-0.004, 0.010, 0.012, 0.012, 0.010, -0.004]))
        how |= {"high": 0.50, "ends": (0.55, 0.45)}
    base(g, path, width, seed, steps, **how)


def wound(*_, **__):
    """None on the whole body: the raw ends are caps of their own, which the game hides until the cut (stumps, `raw_ends`)."""


def raw_ends():
    """Limb, place, way it looks, half sizes, how far its rim reaches back and the joint that keeps it, on her own rig."""
    rows = np.array(body.SLEEVE)
    y, x, z, wide, deep = body.LEG[4]
    out = [("head", [0.001, 1.066, 0], [0.10, 1, 0], 0.057, 0.057, 0, "torso", rigid("torso"))]
    for k, side in (("L", -1), ("R", 1)):
        m = np.array([1, 1, side])
        elbow, wrist, *_ = body.hand_frame(side)
        fore, bend = unit(wrist - elbow), unit(unit(wrist - elbow) + unit(elbow - J["arm" + k]))
        out += [
            ("arm" + k, rows[2, :3] * m, unit(rows[3, :3] - rows[1, :3]) * m, 0.084, 0.071, 0.050, "torso", rigid("torso")),
            ("foreArm" + k, elbow - bend * 0.006, bend, 0.074, 0.067, 0.030, "arm" + k, rigid("arm" + k)),
            ("hand" + k, elbow + (wrist - elbow) * 0.90, fore, 0.0350, 0.0350, 0, "foreArm" + k, rigid("foreArm" + k)),
            ("leg" + k, np.array([0.0, 0.545, 0.088]) * m, [0, -1, 0], 0.106, 0.078, 0, "hip", rigid("hip")),
            ("shin" + k, np.array([x, y, z]) * m, [0, -1, 0], deep, wide, 0.045, "leg" + k, rigid("leg" + k)),
        ]
    own = SimpleNamespace(v=np.array([q[1] for q in out], float), n=np.array([q[2] for q in out], float), w=[q[7] for q in out])
    at, way = refit(own)
    return [(q[0], at[i], way[i], q[3] * 0.92, q[4] * 0.92, *q[5:7]) for i, q in enumerate(out)]


stumps.CORNERS = [7, 3, 3]


def shirt(g, base=CLERK["shirt"]):
    base(g)
    stumps.patch(g, rigid("torso"))
    # Longer collar points.
    for i, (part, (s, v)) in enumerate(zip(g.part, g.local)):
        if part == "collar" and v == 1:
            tip = np.exp(-((min(s, 1 - s) / 0.080) ** 2))
            wide = np.exp(-((min(s, 1 - s) / 0.200) ** 2))
            g.v[i] = [g.v[i][0] + 0.016 * wide, g.v[i][1] - 0.034 * tip, g.v[i][2]]
    if g.lod == 2:
        return
    neck = [(-0.002, 0.985, 0, 0.068, 0.066), (0.000, 1.030, 0, 0.0605, 0.0605), (0.003, 1.070, 0, 0.0600, 0.0590), (0.003, 1.0735, 0, 0.0560, 0.0550)]
    g.grid("knit", tube(neck if g.lod == 0 else neck[:3:2], [12, 3][g.lod]), body.throat)
    if g.lod == 0:
        # The shirt's dark inner side round the waist.
        t = np.arange(16) * np.pi / 8
        rows = [body.trunk_at(t, np.full(16, 0.555), -0.004), np.column_stack([0.10 * np.cos(t), np.full(16, 0.670), 0.12 * np.sin(t)])]
        g.grid("hem", rows, body.trunk_weights, out=np.vstack(rows) * [2, 1, 2] + [0, 0.1, 0])


def dressing(g):
    """A bandage round her left forearm, where the watch was. Far arms share one paint, so it stays a tube of its own."""
    elbow, wrist, _, thumb, _ = body.hand_frame(-1)
    at = lambda t: elbow + (wrist - elbow) * t
    rows = ((0.34, 0.036), (0.345, 0.0475), (0.55, 0.0460), (0.78, 0.0420), (0.785, 0.032))
    rows = rows if g.lod == 0 else rows[1:4:2]
    n = 10 if g.lod == 0 else 3
    g.grid("gauze", tube([(*at(t), r, r + 0.003) for t, r in rows], n, up=thumb, side=-1), rigid("foreArmL"), local=np.column_stack([np.tile(np.arange(n) / n, len(rows)), np.repeat([t for t, _ in rows], n)]))


def block(g, part, centre, half, outline, layers, base=woman.block):
    base(g, part, centre, half, [(-1, -1), (1, -1), (0.8, 0.8), (-0.8, 0.8)] if g.lod else outline, layers)


def belongings(g, base=body.apron):
    """Pouch and spectacles stay; in place of the watch a dressing."""
    keep = g.grid
    g.grid = lambda part, *a, **k: None if part in ("watch", "dial") else keep(part, *a, **k)
    base(g)
    g.grid = keep
    if g.lod < 2:
        dressing(g)


def face_at(turn, v, base=body.face_at):
    p = base(turn, v)
    # A small round nose that stands out further.
    p[..., 0] += 0.0075 * np.exp(-((p[..., 2] / 0.0165) ** 2) - ((np.asarray(v) - 0.107) / 0.0135) ** 2) * (np.cos(turn) > 0)
    return p


def spectacles(g, n):
    n = 16 if g.lod == 0 else 5
    a = np.arange(n) * 2 * np.pi / n
    w, v = woman.RIM_W + np.cos(a) * RIM_R, woman.RIM_V + np.sin(a) * RIM_R
    fine = np.arange(32) * np.pi / 16
    fw, fv = woman.RIM_W + np.cos(fine) * RIM_R, woman.RIM_V + np.sin(fine) * RIM_R
    skin = body.face_at(body.turn_of(fw, fv), fv)[:, 0]
    # The lens plane follows the face outwards and clears it all round.
    slope = np.polyfit(fw, skin, 1)[0]
    lift = (skin - slope * fw).max() + 0.007
    front = lambda x: slope * x + lift

    def one(side):
        ring = lambda r, d: from_head(np.column_stack([front(w) + d, woman.RIM_V + np.sin(a) * r, side * (woman.RIM_W + np.cos(a) * r)]))
        core = from_head(np.column_stack([front(w), v, side * w]))
        if g.lod:
            g.grid("glasses", [ring(RIM_R - 0.006, 0), ring(RIM_R + 0.005, 0)], rigid("head"), out=np.tile(from_head([0, woman.RIM_V, 0]), (2 * n, 1)))
            return
        t = 0.0042
        g.grid("glasses", [ring(RIM_R - t, t * 0.5), ring(RIM_R + t, t * 0.5), ring(RIM_R, -t), ring(RIM_R - t, t * 0.5)], rigid("head"), out=np.tile(core, (4, 1)))
        # The arm runs back over the ear.
        x = woman.RIM_W + RIM_R
        path = from_head([(front(x), woman.RIM_V + 0.012, side * x), (front(x) - 0.030, woman.RIM_V + 0.014, side * 0.1260), (0.030, woman.RIM_V + 0.016, side * 0.1350), (-0.010, woman.RIM_V + 0.022, side * 0.1380)])
        g.grid("glasses", tube(np.column_stack([path, np.full(4, 0.0040), [0.0085, 0.0060, 0.0050, 0.0050]]), 4, start=np.pi / 4, up=(0, 1, 0)), rigid("head"), caps=(True, True), out=np.vstack([path.repeat(4, 0), path[1:2], path[-2:-1]]))

    g.both(one)
    if g.lod == 0:
        x = woman.RIM_W - RIM_R
        path = from_head([(front(x), woman.RIM_V + 0.006, -x), (front(0) + 0.004, woman.RIM_V + 0.014, 0), (front(x), woman.RIM_V + 0.006, x)])
        g.grid("glasses", tube(np.column_stack([path, np.full(3, 0.0042), np.full(3, 0.0042)]), 4, up=(1, 0, 0)), rigid("head"))


def leg_weights(k, base=body.leg_weights):
    # The hem gives way to the foot, so a level shoe under a leaning shin does not cut into it.
    return lambda points: [between("shin" + k, "foot" + k, 0.34 * step(0.262, 0.200, p[1])) if p[1] < 0.262 else row for p, row in zip(points, base(k)(points))]


def legs(g, base=CLERK["legs"]):
    base(g)
    # Bare ankles reach down into the slip-ons.
    for i, part in enumerate(g.part):
        if part == "sock" and g.v[i][1] < 0.16:
            c = J["footL" if g.v[i][2] < 0 else "footR"] * [1, 0, 1]
            g.v[i] = (c + (np.array(g.v[i]) - c) * [0.80, 0, 0.72] + [-0.004, 0.086, 0]).tolist()
        elif part == "pelvis" and g.v[i][1] > 0.605:
            # The farthest trunk has six sides: the corners of the seat stay inside it.
            k = 0.80 if g.lod == 2 else 1
            g.v[i] = [g.v[i][0] * k, g.v[i][1] + 0.062, g.v[i][2] * k]
        elif part == "pelvis" and g.v[i][1] < 0.510:
            # A narrow seat leaves the raw ends of the legs in sight.
            g.v[i] = [g.v[i][0] * 0.8, g.v[i][1] + 0.022, g.v[i][2] * 0.40]


def boot_ring(t, y, heel, toe, half, slope=0.0, side=1, waist=0.10):
    s, co = np.sin(t), np.cos(t)
    # Rounder than the clerk's trainers, with a narrow heel.
    s, co = np.sign(s) * np.abs(s) ** 0.88, np.sign(co) * np.abs(co) ** 0.92
    a = (toe + heel) / 2 + co * (toe - heel) / 2
    along = np.clip((a - body.HEEL) / (body.TOE - body.HEEL), 0, 1)
    w = s * half * (0.92 + 0.14 * step(0.30, 0.78, along) - waist * np.exp(-(((along - 0.42) / 0.16) ** 2)))
    return body.boot_point(a, y + slope * along, w, side)


def shoes(g):
    n = [14, 6, 4][g.lod]
    t = np.arange(n) * 2 * np.pi / n + (np.pi / 4 if g.lod == 2 else 0)
    H, T = body.HEEL, body.TOE

    def one(side):
        ring = lambda *r, **m: boot_ring(t, *r, side=side, **m)
        at = lambda a, h: body.boot_point(np.array(float(a)), float(h), np.array(0.0), side)
        foot = rigid("foot" + body.side_of(side))
        if g.lod:
            rows = [ring(0.0, H, T, 0.071), ring(0.078, H + 0.004, T - 0.010, 0.068), ring(0.250, H + 0.042, 0.022, 0.040)]
            g.grid("upper", rows if g.lod == 1 else [rows[0], rows[2]], foot, caps=(True, g.lod == 2), out=at(0.03, 0.05))
            return
        # A thin welt under a round, low toe that rises to the instep.
        g.grid("sole", [ring(0.0, H + 0.003, T - 0.004, 0.0690), ring(0.013, H, T + 0.002, 0.0725), ring(0.019, H + 0.005, T - 0.005, 0.066)], foot, caps=(True, False), out=at(0.03, 0.05))
        rows = [ring(0.016, H + 0.005, T - 0.005, 0.066), ring(0.038, H + 0.001, T + 0.001, 0.0715), ring(0.064, H + 0.001, T - 0.007, 0.0690, waist=0.06), ring(0.086, H + 0.003, T - 0.032, 0.0600, waist=0.04),
                ring(0.099, H + 0.005, 0.098, 0.0535, 0.006, waist=0.0), ring(0.110, H + 0.009, 0.066, 0.0510, 0.026, waist=0.0), ring(0.115, H + 0.015, 0.058, 0.0455, 0.030, waist=0.0), ring(0.086, H + 0.024, 0.050, 0.0400, waist=0.0)]
        g.grid("upper", rows, foot, out=np.vstack([np.tile(at(0.02, 0.06), (6 * n, 1)), np.tile(at(-0.01, 0.09), (n, 1)), rows[7] + (rows[7] - at(-0.012, 0.100))]))

    g.both(one)


def pencil(g):
    """In place of the clerk's pencil: the body of the tail, which the curls lie on."""
    if g.lod:
        return
    path = [(-0.165, 0.325, 0, 0.038, 0.032), (-0.215, 0.304, 0, 0.052, 0.036), (-0.262, 0.250, 0.004, 0.060, 0.036), (-0.290, 0.170, -0.004, 0.052, 0.032), (-0.318, 0.095, 0.004, 0.036, 0.024), (-0.340, 0.040, 0, 0.012, 0.010)]
    p = tube(path, 8, up=(-1, 0, 0))
    g.grid("knot", from_head(p), rigid("head"), out=from_head(np.array(path)[:, :3]).repeat(8, 0), local=np.column_stack([np.tile(np.arange(8) * np.pi / 4, 6), np.repeat(np.linspace(0.0, 1.0, 6), 8)]))


def far_hair(g, base=CLERK["far_hair"]):
    base(g)
    # The straight edge of the fringe clears the round forehead behind it.
    ahead = (from_head([1.0, 0, 0]) - from_head([0.0, 0, 0])) * (0.012 if g.lod == 1 else 0.034)
    for i, (part, (turn, k)) in enumerate(zip(g.part, g.local)):
        if part == "hair" and k < 0.11 and abs((turn + np.pi) % (2 * np.pi) - np.pi) < 1.05:
            g.v[i] = (np.array(g.v[i]) + ahead).tolist()
    p = from_head([(-0.195, 0.330, 0), (-0.280, 0.235, 0), (-0.335, 0.020, 0)])
    r = [0.055, 0.098, 0.046]
    g.grid("hair", tube(np.column_stack([p, r, np.array(r) * 0.8]), 3, up=(-1, 0, 0)), rigid("head"), caps=(False, g.lod == 1), out=np.vstack([p.repeat(3, 0), p[1:2]][: 3 - g.lod]))


body.shell, body.lock, body.wound, body.shirt, body.apron, body.face_at, body.leg_weights = shell, lock, wound, shirt, belongings, face_at, leg_weights
body.pencil, body.far_hair, body.shoes, body.legs, woman.spectacles, woman.block = pencil, far_hair, shoes, legs, spectacles, block


# ---------------------------------------------------------------- her own rig
OWN = json.loads((paint.CACHE / f"{ID}.lod0.json").read_text())["bones"]
NAMES = [b["name"] for b in OWN]
K = woman.K = {b["name"]: np.array(b["point"], float) for b in OWN}
# It stands a little taller: the trunk's heights follow the shoulders and, at the top, the neck.
woman.RISE[:-2, 1:] *= K["armR"][1] / 1.0345
woman.RISE[-2:, 1] += K["head"][1] - 1.0828
refit = woman.refit


# ---------------------------------------------------------------- paint
paint.GAIN |= {"gauze": 1.3, "knee": 1.7}
paint.FAMILY["knee"] = "leg"
paint.DENIM = np.array([0.175, 0.152, 0.158])
paint.MOUTH_W = body.MOUTH_W = 0.0250


def hair_paint(target, h, local, kind, normal, base=CLERK["hair_paint"]):
    c = base(target, h, local, kind, normal)
    grey = (c @ paint.LUMA)[:, None]
    # Combed hair, not grain: the broad streaks calm down and single hairs run along each lock.
    grey = 0.285 * (grey / 0.205) ** 0.66
    lock_ = kind == "lock"
    across, along = np.where(lock_, (local[:, 0] % 1) * 0.09 + np.floor(local[:, 0]) * 0.31, local[:, 0] * 0.15), local[:, 1] * 0.2
    hairs = noise(np.column_stack([across * 330, along * 7, 0 * along]), 1, 161)
    grey = grey * (1 + 0.60 * hairs - 0.34 * step(0.30, 0.55, -hairs))[:, None]
    seed, t = np.floor(local[:, 0]), local[:, 1]
    # The locks of the fringe part: each its own tone, dark where it dips under the next.
    laid = lock_ & (seed < len(FRINGE))
    rim = np.abs((local[:, 0] % 1) * np.where(seed == 4, 3 / 2, 4 / 3) - 0.5) * 2
    grey = grey * np.where(laid, (1 + 0.13 * np.sin(seed * 2.4 + 0.6)) * (1.12 - 0.50 * step(0.45, 1.0, rim)), 1)[:, None]
    # The body of the tail is combed along its fall, in rolls.
    inner = (kind == "knot") & (h[:, 0] < -0.17) & (h[:, 1] < 0.322)
    roll = np.sin(local[:, 0] * 6 + 2.2 * np.sin(t * 7))
    grey = np.where(inner[:, None], 0.235 * (1 + 0.55 * hairs + 0.26 * roll)[:, None], grey)
    c = grey * [1.24, 0.90, 0.80] * 0.79
    # The ends of the fringe catch the copper of the tail.
    c += (grey * [1.42, 0.92, 0.66] * 0.86 - c) * (laid * 0.55 * step(0.55, 1.0, t))[:, None]
    tail = (kind == "lock") * (seed >= TAIL[0]) * (seed < TAIL[1]) + 0.55 * (kind == "lock") * (seed >= 20) * (seed < TAIL[0])
    # The body of the tail is hair like the curls on it, never a dark gap between them.
    tail, t = np.where(inner, 1, tail), np.where(inner, step(0.32, 0.02, h[:, 1]), t)
    c += (grey * [1.47, 0.92, 0.63] * 0.98 - c) * (tail * step(0.12, 1.00, t))[:, None]
    return c


def face_paint(h, fear, lod, base=CLERK["face_paint"]):
    # The farthest eyes keep to the size the lids are drawn for.
    paint.EYE_RW, paint.EYE_RV = np.array([body.EYE_RW, body.EYE_RV]) * (0.88 if lod == 2 else 1)
    c = base(h, fear, lod)
    v, w = h[:, 1], h[:, 2]
    front = step(0.03, 0.08, h[:, 0])
    iris = front * step(0.0205, 0.0185, np.hypot(np.abs(w + 0.0065) - body.EYE_W + 0.0, v - body.EYE_V)) * (c.max(1) < 0.80)
    mix(c, [0.170, 0.105, 0.085], 0.72 * iris)
    # Freckles that slid round to the temple would read as scratches.
    mix(c, paint.FLESH * [1.0, 0.94, 0.90], 0.9 * front * step(0.076, 0.086, np.abs(w)) * step(0.074, 0.084, v) * step(0.160, 0.140, v))
    # Of the clerk's blush and its red spots little stays: a wide warm glow and brown freckles take their place.
    a = np.abs(w)
    clear = step(1.22, 1.34, np.hypot((a - body.EYE_W) / body.EYE_RW, (v - body.EYE_V) / body.EYE_RV))
    mix(c, paint.FLESH * [1.0, 0.95, 0.90], 0.78 * front * clear * step(0.028, 0.036, a) * step(0.074, 0.082, v) * step(0.128, 0.120, v))
    # The clerk's red nose calms down, the cheeks stay warm; her freckles run over both.
    mix(c, paint.FLESH, 0.18 * front * step(0.030, 0.018, np.abs(v - 0.106)) * step(0.034, 0.022, np.abs(w)))
    if lod == 0:
        mix(c, [0.880, 0.440, 0.315], 0.70 * front * np.exp(-(((np.abs(w) - 0.068) / 0.028) ** 2) - ((v - 0.093) / 0.017) ** 2))
        rng, spot, placed = np.random.default_rng(11), np.zeros(len(h)), []
        while len(placed) < 26:
            q, r = np.array([rng.uniform(-0.084, 0.084), rng.normal(0.101, 0.0085)]), rng.uniform(0.0015, 0.0022)
            if abs(q[0]) < 0.006 or q[1] < (0.099 if abs(q[0]) < 0.036 else 0.084) or any(np.hypot(*(q - o)) < 0.0088 for o in placed):
                continue
            placed.append(q)
            spot = np.maximum(spot, step(r * 1.5, r * 0.6, np.hypot(w - q[0], v - q[1])) * rng.uniform(0.60, 0.95))
        mix(c, [0.43, 0.260, 0.165], spot * front)
    for side in (-1, 1):
        x, y, up = w * side - body.EYE_W, v - body.EYE_V, (0.009 if fear else 0.0) + 0.003 * (side < 0)
        # Clear lids up to the brow: the clerk's short lashes and dark lid read as dashes behind the lenses.
        rw, rv = body.EYE_RW, body.EYE_RV
        top = rv * 1.12 * (1.04 - 0.40 * (x / rw) ** 2) if fear else paint.edge_at(x, rw, rv)
        lid = front * step(1.30, 1.10, np.abs(x) / rw)
        mix(c, paint.FLESH * [0.93, 0.86, 0.80], 0.92 * lid * step(top + 0.0050, top + 0.0068, y) * step(0.0500, 0.0420, y))
        mix(c, [0.52, 0.27, 0.18], 0.55 * lid * np.exp(-(((y - top - 0.0105) / 0.0016) ** 2)))
        mix(c, [0.095, 0.050, 0.045], front * stroke(x, y, [(-0.029, 0.0470 + up + 0.008 * fear, 0.0042), (-0.012, 0.0500 + up, 0.0064), (0.010, 0.0485 + up, 0.0056), (0.031, 0.0400 + up, 0.0020)]))
        # Large clear eyes: no dark ring below them, only the lashes on top; a thin line closes the lower lid.
        e = np.hypot(x / body.EYE_RW, (y - x * 0.07) / (body.EYE_RV * 0.92)) / [1.0, 1.10, 1.24][lod]
        under = front * step(0.004, -0.004, y)
        mix(c, paint.FLESH * [0.98, 0.90, 0.84], under * step(1.075, 1.11, e) * step(1.60, 1.30, e) * 0.85)
        mix(c, [0.40, 0.19, 0.13], under * np.exp(-(((e - 1.065) / 0.030) ** 2)) * 0.75)
        if lod == 2:
            mix(c, [0.36, 0.26, 0.20], front * line(np.hypot(x - 0.0025, y), RIM_R, 0.0060))
    look.grimy_face(c, h, front, stroke)
    return c


def dress_paint(target, where, normal, kind, local, base=paint.dress_paint):
    side, as_ = look.as_leg(where, kind)
    out = base(target, side, normal, as_, local)
    rows = np.flatnonzero(kind == "gauze")
    (u, t), p = local[rows].T, where[rows]
    c = np.tile([0.780, 0.715, 0.620], (len(rows), 1)) * (1 + 0.10 * noise(p, 60, 184))[:, None]
    wrap = (t * 13 + u) % 1
    c *= (1 - 0.34 * step(0.16, 0.0, wrap) + 0.06 * step(0.5, 0.9, wrap))[:, None]
    mix(c, [0.430, 0.105, 0.080], 0.8 * step(0.34, 0.16, np.hypot((t - 0.54) * 2.2, np.abs((u % 1) - 0.42) * 1.4) + 0.12 * noise(p, 40, 185)))
    out[rows] = c
    # Sleeves in the same even linen as the body of the shirt, with one soft fold.
    rows = np.flatnonzero(kind == "sleeve")
    u, v = local[rows, 0], local[rows, 1] * (len(body.SLEEVE) - 1)
    c, plain = out[rows], v < 5.7
    c[plain] = (linen(target, where[rows], u * 0.55, v * 0.036) * (1 + 0.05 * np.sin(u * 4 * np.pi + v * 1.6) * step(1.5, 3.5, v))[:, None])[plain]
    out[rows] = c
    # The ribbon ends under the collar.
    rows = np.flatnonzero((kind == "shirt") & (where[:, 1] > 0.990) & (where[:, 0] > 0))
    c = out[rows]
    red = c[:, 0] > c[:, 1] * 1.45
    c[red] = KHAKI * 0.62
    out[rows] = c
    # Trousers: slanted pockets, a stitched seam and a pressed crease in washed-out twill.
    rows = np.flatnonzero(as_ == "leg")
    p = side[rows]
    row = np.array(body.LEG[:11])[::-1]
    turn = np.arctan2(p[:, 2] - np.interp(p[:, 1], row[:, 0], row[:, 2]), p[:, 0] - np.interp(p[:, 1], row[:, 0], row[:, 1]))
    c, on = out[rows], local[rows, 1] * (len(body.LEG) - 1) < body.CUFF - 0.6
    sewn_edge(c, np.where(on, (np.abs(turn) - 1.60) * 0.085, 1), p[:, 1])
    c *= (1 + 0.24 * on * np.exp(-(((turn - 0.05) / 0.10) ** 2)) - 0.14 * on * np.exp(-(((turn - 0.32) / 0.16) ** 2)))[:, None]
    pocket = np.where(on & (p[:, 1] > 0.49), (p[:, 1] - 0.560) * 0.62 + (turn - 0.85) * 0.09 * 0.78, 1)
    c *= paint.dark(pocket - 0.0035, 0.0030, 0.45)
    mix(c, [0.330, 0.285, 0.275], 0.7 * line(pocket, 0.0, 0.0026))
    out[rows] = c
    look.wear(out, where, kind, local)
    return out


def shoe_paint(target, out, where, normal, kind):
    """Dark leather slip-ons: worn toe, stitched apron seam, brown welt."""
    rows = np.flatnonzero(np.isin(kind, ("upper", "sole")))
    p, k = where[rows], kind[rows]
    c0, s0 = np.cos(body.YAW), np.sin(body.YAW)
    x, z, y = p[:, 0] - J["footR"][0], p[:, 2] - J["footR"][2], p[:, 1]
    a, w = x * c0 + z * s0, -x * s0 + z * c0
    c = np.tile(woman.HIDE, (len(rows), 1)) * (1 + 0.24 * noise(p, 14, 91) + 0.14 * noise(p, 60, 92))[:, None]
    mix(c, [0.300, 0.225, 0.190], 0.55 * step(0.0, 0.5, noise(p, 20, 95) + 0.6 * noise(p, 70, 96)) * step(0.05, 0.12, a) + 0.22 * step(0.4, 0.9, normal[rows, 1]))
    crease = np.sin((a * 1.0 + 0.6 * w * w / 0.05) * 2 * np.pi / 0.020 + 2 * noise(p, 20, 97)) * step(0.05, 0.075, a) * step(0.120, 0.095, a) * step(0.070, 0.085, y)
    c *= (1 - 0.30 * step(0.2, 1, -crease) + 0.16 * step(0.2, 1, crease))[:, None]
    # Polished toe: a soft window of light on top, a fainter one along the outside.
    mix(c, [0.470, 0.400, 0.370], (k == "upper") * (0.62 * np.exp(-(((a - 0.118) / 0.017) ** 2) - ((w + 0.012) / 0.020) ** 2) + 0.28 * np.exp(-(((y - 0.056) / 0.008) ** 2)) * step(0.02, 0.06, np.abs(w)) * step(-0.05, 0.02, a)) * step(-0.1, 0.5, normal[rows, 1] + 0.4))
    seam = np.where((a > 0.0) & (y > 0.05), y - np.interp(a, [0.0, 0.060, 0.110, 0.150], [0.104, 0.090, 0.076, 0.058]), 1)
    sewn_edge(c, seam, a)
    sewn_edge(c, np.where(a < 0.055, y - np.interp(a, [body.HEEL, 0.05], [0.104, 0.124]), 1), a + w)
    c *= paint.dark(y - 0.019, 0.0035, 0.55, k == "upper")
    sole = k == "sole"
    q = np.tile([0.180, 0.118, 0.090], (len(rows), 1)) * (1 + 0.25 * noise(p, 26, 98))[:, None] * paint.dark(y - 0.010, 0.0014, 0.45)
    c[sole] = q[sole]
    out[rows] = c


def near_tier(b, uv):
    done = CLERK["near_tier"](b, uv)
    for c in done[4:6]:
        look.dirty_hands(c, done[1], done[3])
    return done


def linen(target, p, a, b, seed=0):
    """One even khaki linen; the thread is drawn by `threads`, so nothing of it repeats in bands."""
    return np.tile(KHAKI, (len(p), 1)) * (1 + 0.035 * noise(p, 6, 41 + seed) + 0.04 * noise(p, 34, 42 + seed))[:, None]


def far_tier(b, uv, near, base=CLERK["far_tier"]):
    done = base(b, uv, near)
    kind, out, fear = done[3], done[4], done[5]
    where = done[1]
    # The far tail is drawn as one combed mass: what its curls show between them is too fine for this map.
    h = to_head(where)
    tail = np.flatnonzero((kind == "hair") & (h[:, 0] < -0.200))
    comb = noise(np.column_stack([h[tail, 2] * 60 + 1.5 * np.sin(h[tail, 1] * 22), h[tail, 1] * 5, 0 * tail]), 1, 171)
    ends = step(0.30, 0.08, h[tail, 1])[:, None]
    mass = (np.array([0.215, 0.150, 0.130]) * (1 - ends) + np.array([0.345, 0.205, 0.130]) * ends) * (1 + 0.55 * comb)[:, None]
    into = step(-0.200, -0.255, h[tail, 0])[:, None]
    out[tail] = fear[tail] = out[tail] * (1 - into) + paint.grade(np.clip(mass, 0, 1)) * into
    # The bare ankles, drawn on the far shoes, turn with her skin.
    kind[(kind == "upper") & (where[:, 1] > 0.112) & (out[:, 0] > 0.42)] = "sock"
    for c in (out, fear):
        c[(kind == "shirt") & (where[:, 1] < 0.74) & (where[:, 0] > 0)] = paint.grade(KHAKI * 0.92)
        c[kind == "pelvis"] = paint.grade(paint.DENIM)
        c[kind == "under"] *= 0.6
        c[kind == "wound"] = paint.grade(np.array([0.42, 0.045, 0.050]))
        # The pouch is drawn anew: its dark opening would swallow the whole block.
        rows = np.flatnonzero(kind == "pouch")
        y, z = where[rows, 1] - 0.690, where[rows, 2]
        q = np.tile(KHAKI * 0.92, (len(rows), 1))
        mix(q, [0.170, 0.145, 0.130], 0.85 * step(1.05, 0.85, np.hypot(z / 0.036, (y - 0.018) / 0.024)) * (y > 0.012))
        q *= (1 - 0.35 * line(y, 0.010, 0.0035) * (np.abs(z) < 0.045))[:, None]
        c[rows] = paint.grade(q)
    return done


def sky(v, f, where, facing, base=CLERK["sky"]):
    """The held-off arms cast a smudge on shoulders and chest that no light of the game explains."""
    seen = base(v, f, where, facing)
    cloth = step(0.76, 0.86, where[:, 1]) * step(1.045, 1.030, where[:, 1]) * step(0.36, 0.30, np.abs(where[:, 2]))
    return seen + (np.maximum(seen, 0.80) - seen) * cloth


def turned(colour, place, part, near, claw, base=CLERK["turned"]):
    """Her turned panel: dead purple hair with burnt orange ends, a torn cheek, frayed cuffs."""
    where, kind = look.as_leg(place, part)
    sick, eyes = base(colour, where, kind, near, claw)
    h = to_head(where)
    rows = np.flatnonzero(np.isin(kind, paint.HAIR))
    q = h[rows]
    grey = (colour[rows] @ paint.LUMA)[:, None]
    tail = (q[:, 0] < -0.21) & (q[:, 1] < 0.33)
    burnt = np.where(tail, step(0.30, 0.17, q[:, 1]), 0.75 * step(0.185, 0.110, q[:, 1]))
    c = grey * [1.02, 0.82, 1.08] * 0.92
    c += (grey * [1.75, 0.92, 0.42] * 1.05 - c) * burnt[:, None]
    sick[rows] = c
    rows = np.flatnonzero(kind == "face")
    v, w = h[rows, 1], h[rows, 2]
    c, rag = sick[rows], 0.0045 * noise(where[rows], 70, 191) + 0.0025 * noise(where[rows], 170, 192)
    for x, y, wide, tall in ((0.080, 0.094, 0.0165, 0.0125), (-0.074, 0.180, 0.0120, 0.0090), (-0.083, 0.088, 0.0095, 0.0120)):
        r = (np.hypot((w - x) / wide, (v - y - 0.3 * (w - x)) / tall) - 1) * min(wide, tall) + rag
        mix(c, [0.560, 0.610, 0.470], step(0.0060, 0.0030, r))
        mix(c, [0.400, 0.030, 0.036], step(0.0018, 0.0002, r))
        mix(c, [0.120, 0.022, 0.034], step(-0.0020, -0.0045, r))
    sick[rows] = c
    # Lining and hem have come apart in pale threads.
    rows = np.flatnonzero(kind == "sleeve")
    p, c = where[rows], sick[rows]
    lining = step(0.0, 0.03, colour[rows, 2] - colour[rows, 0])
    fray = noise(p, 26, 193) + 0.7 * noise(p, 75, 194)
    mix(c, [0.780, 0.750, 0.800], lining * 0.85 * step(0.30, 0.42, fray))
    mix(c, [0.150, 0.045, 0.055], lining * 0.90 * step(0.62, 0.74, fray))
    sick[rows] = c
    rows = np.flatnonzero(kind == "shirt")
    p, c = where[rows], sick[rows]
    a = np.arctan2(p[:, 2], p[:, 0])
    thread = np.abs(noise(np.column_stack([a * 60, 0 * a, 0 * a]), 1, 195))
    mix(c, [0.700, 0.630, 0.500], 0.8 * step(0.655 + 0.03 * thread, 0.645 + 0.03 * thread, p[:, 1]) * step(0.10, 0.28, thread))
    sick[rows] = c
    look.rotten_knee(sick, colour, place, part)
    return sick, eyes


paint.linen = linen
paint.hair_paint, paint.face_paint, paint.dress_paint, paint.shoe_paint, paint.sky, paint.turned = hair_paint, face_paint, dress_paint, shoe_paint, sky, turned


def main():
    near = None
    for lod in range(3):
        b = body.sculpt(lod)
        if lod == 0:
            look.bare_knee(b)
        names, count = np.unique(b.part[b.f[:, 0]], return_counts=True)
        print(lod, len(b.f), dict(zip(names.tolist(), count.tolist())))
        v, n = refit(b)
        if "--shape" in sys.argv:
            continue
        uv = paint.unwrap(b, paint.SIZE[lod])
        done = near_tier(b, uv) if lod == 0 else far_tier(b, uv, near)
        near = near or done
        used, where, _, kind, calm, fear, _, claw = done
        paint.tiers(paint.WEB / f"skin.{ID}.lod{lod}.webp", lod, used, where, kind, calm, fear, claw)
        up = uv * [0.5, -1] + [0, 1]
        b.v, b.n = v, n
        done = stumps.lay(b, up, lod, raw_ends(), NAMES)
        print("  ", len(done["f"]), "triangles with the raw ends")
        np.savez(paint.CACHE / f"{ID}.lod{lod}.npz", **done)


if __name__ == "__main__":
    main()
