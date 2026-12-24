"""The woman with the round glasses, and the same woman after the outbreak: one body, painted clean or worn.

    nice -n 10 ~/.venvs/3dpipeline/bin/python assets/skin.civilian-woman-b/figure.py

groundwork.py puts her on the depot clerk's body and fits it to her own rig. New here: a round knot with a curling tail and a
layered fringe, larger eyes and freckles, a bloused shirt, and raw ends the game shows only after a cut. FIGURE names the worn
variant (skin.civilian-woman-b.aftermath/figure.py), whose dirt, rips and scraped knee are in its look.py.
tools/blender/figures/reuse/stage.sh runs every step.
"""

import json
import os
from pathlib import Path
import sys
from types import SimpleNamespace

import numpy as np

HERE = Path(__file__).resolve().parent
ROOT = HERE.parents[1]
sys.path[:0] = [str(HERE), str(ROOT / "assets/skin.depot-clerk"), str(ROOT / "tools/blender/figures"), str(ROOT / "assets/skin.civilian-woman-b.aftermath")]
import paint  # noqa: E402
import sculpt as body  # noqa: E402
import look  # noqa: E402
import stumps  # noqa: E402
from authored import between, line, mix, noise, rigid, spline, step, stroke, tube, unit  # noqa: E402

# Tall round eyes behind the lenses; infectedLandmarks.json carries the same size for the lids.
body.EYE_RW, body.EYE_RV = 0.0320, 0.0285
# What of the clerk is used past the woman's own version of it.
CLERK = {k: getattr(body, k) for k in ("lock", "far_hair", "shirt", "legs")} | {k: getattr(paint, k) for k in ("hair_paint", "face_paint", "far_tier", "near_tier", "sky", "turned")}
import groundwork as woman  # noqa: E402

J, from_head, to_head = body.J, body.from_head, body.to_head
ID = os.environ.get("FIGURE", "civilian-woman-b")
WORN = ID.endswith(".aftermath")
KHAKI, sewn_edge = np.array([0.515, 0.462, 0.378]), woman.sewn_edge
woman.KHAKI = paint.CREAM = paint.RED = KHAKI
RIBBON, POLO = np.array([0.625, 0.262, 0.200]), np.array([0.400, 0.380, 0.372])

# ---------------------------------------------------------------- shape: tables
# Wide sleeves gathered into a cuff that sits on the elbow, close to the arm.
ELBOW, UPPER, FORE = J["foreArmR"], J["armR"] - J["foreArmR"], J["handR"] - J["foreArmR"]
CUFF = {5: (ELBOW + UPPER * 0.26 + [0, 0, -0.016], 0.98), 6: (ELBOW + UPPER * 0.12 + [0, 0, 0.002], 0.88), 7: (ELBOW + UPPER * 0.04 + [0, 0, 0.007], 0.92), 8: (ELBOW + FORE * 0.24 + [0, 0, 0.007], 0.92), 9: (ELBOW + FORE * 0.29 + [0, 0, 0.006], 0.95)}
body.SLEEVE = [(*CUFF[i][0], *(np.array(q[3:5]) * CUFF[i][1]), q[5]) if i in CUFF else q for i, q in enumerate(body.SLEEVE)]
# Loose cloth hangs below the upper arm: metres by ring.
DRAPE = [0, 0.006, 0.022, 0.036, 0.038, 0.020]
# The shirt blouses over a hem that lies on the trousers.
body.TRUNK = [
    (0.628, 0.156, 0.115, -0.121), (0.634, 0.161, 0.119, -0.125), (0.652, 0.174, 0.132, -0.137), (0.686, 0.189, 0.151, -0.151), (0.725, 0.180, 0.145, -0.140), (0.790, 0.160, 0.125, -0.119), (0.860, 0.154, 0.117, -0.114),
    *body.TRUNK[7:],
]
# Fuller thighs that meet down to the middle, narrower to the turn-up.
body.LEG = [(y, x, z - 0.004 * step(0.60, 0.50, y), (w + 0.013 * np.exp(-(((y - 0.455) / 0.075) ** 2))) * (1 - 0.15 * step(0.41, 0.27, y)), d * (1 - 0.13 * step(0.41, 0.27, y))) for y, x, z, w, d in body.LEG]
# The fringe leaves a parting high on her left in separate locks that overlap and lift off at their ends: bearing, height, distance; half width.
FRINGE = [
    ([(-20, 0.334, -0.004), (8, 0.338, 0.022), (38, 0.312, 0.034), (66, 0.262, 0.036), (88, 0.214, 0.032), (102, 0.176, 0.030)], 0.040),
    ([(-23, 0.324, -0.002), (-2, 0.318, 0.026), (26, 0.284, 0.038), (52, 0.238, 0.038), (72, 0.198, 0.032), (84, 0.166, 0.032)], 0.036),
    ([(-25, 0.314, 0.000), (-9, 0.298, 0.022), (12, 0.267, 0.036), (33, 0.238, 0.037), (52, 0.212, 0.033), (66, 0.182, 0.034)], 0.030),
    ([(-26, 0.304, 0.002), (-17, 0.280, 0.020), (-3, 0.256, 0.030), (12, 0.237, 0.033), (26, 0.226, 0.030), (37, 0.222, 0.022)], 0.021),
    ([(-24, 0.318, 0.004), (-19, 0.284, 0.028), (-11, 0.246, 0.040), (-4, 0.214, 0.038), (-1, 0.188, 0.032)], 0.014),
    ([(-24, 0.332, -0.004), (-44, 0.312, 0.026), (-62, 0.270, 0.036), (-77, 0.222, 0.034), (-88, 0.180, 0.032)], 0.040),
    ([(-25, 0.318, 0.000), (-37, 0.290, 0.022), (-48, 0.248, 0.034), (-57, 0.210, 0.034), (-62, 0.176, 0.032)], 0.037),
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
TAIL = (23, 40)  # seeds of the tail in the paint
# Her curls, in the head frame: how far they swing out behind, how far they fall, to the side; phase and turns of the wave; half width.
CURLS = [
    (0.150, 0.325, 0.000, 0.4, 1.30, 0.042), (0.128, 0.300, 0.058, 2.6, 1.20, 0.038), (0.128, 0.315, -0.058, 5.2, 1.30, 0.038), (0.182, 0.275, 0.030, 4.0, 1.15, 0.040),
    (0.178, 0.298, -0.034, 1.4, 1.20, 0.040), (0.084, 0.272, 0.086, 0.6, 1.10, 0.033), (0.084, 0.288, -0.086, 3.4, 1.10, 0.033),
]
body.LOOSE += [([(180, 0.3, 0.0), (180, 0.2, 0.0)], 0.03)] * len(CURLS)
# Fine strands that leave the fringe over the brow and the outline of the hair; half width.
WISPS = [
    ([(-26, 0.300, 0.014), (-27, 0.262, 0.032), (-24, 0.222, 0.034), (-20, 0.196, 0.026)], 0.0140),
    ([(-34, 0.300, 0.016), (-43, 0.262, 0.034), (-50, 0.222, 0.034), (-54, 0.190, 0.024)], 0.0120),
]
body.STRAY = [rows for rows, _ in WISPS]
body.WOUND = body.WOUND[:6]
RIM_R = woman.RIM_R = 0.0490


# ---------------------------------------------------------------- shape: pieces
def shell(g, n, rows, relief, base=body.shell):
    # Mostly covered by the locks.
    base(g, 22, rows, relief)


def curl(out, drop, aside, phase, turns, _):
    """One curl of the tail: it leaves from under the bun in one arc down the back, falls in soft waves and turns up at its end."""
    t = np.linspace(0, 1, 29)
    wave, amp = phase + turns * 2 * np.pi * t, 0.036 * step(0.05, 0.55, t)
    hook = step(0.76, 1.0, t)
    way = np.column_stack([-0.150 - out * np.sin(np.minimum(t * 1.35, 1) * np.pi / 2), 0.302 - drop * t**1.35, aside * step(-0.10, 0.45, t)])
    return way + np.column_stack([np.cos(wave) * amp - 0.020 * hook, 0.026 * hook**2, np.sin(wave) * amp * 1.25 + 0.012 * np.sign(aside + 0.001) * hook])


def tail_weights(points):
    """The ends of the tail trail behind a nodding head and rest on the back instead of standing up stiffly."""
    q = to_head(np.asarray(points, float))
    return [between("head", "torso", 0.18 * step(0.27, 0.02, v) * step(-0.17, -0.23, u)) for u, v, _ in q]


def fine_tip(steps):
    """Locks run out in a fine point instead of a cut end."""
    return 1 - 0.42 * step(0.70, 0.95, np.linspace(0, 1, steps))


def curl_end(steps):
    return 1 - 0.20 * step(0.55, 0.95, np.linspace(0, 1, steps))


def lock(g, path, width, seed, steps=9, base=CLERK["lock"], **how):
    n = round(seed * 100)
    if n >= 70:
        return
    if n < len(FRINGE):
        steps, width = 9, FRINGE[n][1] * fine_tip(9)
        how |= {"cols": 3 if n == 4 else 4, "high": 0.46, "ends": (0.40, 0.05), "belly": (0.32, 0.62)}
    elif n < 15:
        # Combed flat round the back, mostly under the tail.
        steps = 7
        how |= {"cols": 3} if n in (11, 12) else {}
    if n >= 60:
        # A thin strand: two edges, rounded by its light alone.
        steps, how, width = 6, how | {"ends": (0.7, 0.08), "belly": (0.3, 0.7)}, WISPS[n - 60][1]
    elif n >= TAIL[0] and n < TAIL[1]:
        # The curls round off backwards and to their own side, so none turns over on its way down.
        path = curl(*CURLS[n - TAIL[0]])
        steps = 13
        width = CURLS[n - TAIL[0]][5] * curl_end(steps)
        p = spline(path, steps)
        how |= {"mid": np.column_stack([p[:, 0] + 0.12, p[:, 1] - 0.09 * np.linspace(1, 0, steps), 0 * p[:, 2]]), "high": 0.72, "ends": (0.55, 0.10), "belly": (0.24, 0.70), "cols": 3}
    elif n >= 40:
        # Over the knot instead of round it.
        rows, width = TWISTS[n - 40]
        r = np.array(rows, float)
        path = body.on_bun(r[:, 0], r[:, 1], np.array([-0.004, 0.010, 0.012, 0.012, 0.010, -0.004]))
        how |= {"high": 0.50, "ends": (0.55, 0.45)}
    first = len(g.v)
    base(g, path, width, seed, steps, **how)
    if TAIL[0] <= n < TAIL[1]:
        g.w[first:] = tail_weights(g.v[first:])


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


def sleeve(g, base=body.sleeve):
    """The clerk's sleeve; its cuff bends with the elbow and its lining closes round the arm, so a raised arm never stands in an empty tube."""
    keep = g.grid

    def grid(part, rows, hold, **how):
        if part != "sleeve":
            return keep(part, rows, hold, **how)
        rows = np.array(rows, float)
        n, side = rows.shape[1], np.sign(rows[0, 0, 2])
        k = body.side_of(side)
        elbow, wrist, shoulder = J["foreArm" + k], J["hand" + k], J["arm" + k]
        bend = unit(unit(wrist - elbow) + unit(elbow - shoulder))
        down = unit(np.array([0, -0.85, -0.53 * side]))
        for i, much in enumerate(DRAPE):
            way = unit(rows[i] - rows[i].mean(0))
            rows[i] += down * (much * np.clip(way @ down, 0, 1) ** 1.5)[:, None]
        # The lining's inner ring lies just under the skin.
        along = unit(wrist - elbow)
        ring = rows[8] - rows[8].mean(0)
        ring = ring - np.outer(ring @ along, along)
        rows[10] = elbow + (wrist - elbow) * 0.10 + unit(ring) * 0.0350
        how["out"] = np.array(how["out"])
        how["out"][-n:] = 2 * rows[10] - elbow - (wrist - elbow) * 0.10

        def with_arm(points):
            own = hold(points)
            return [between("arm" + k, "foreArm" + k, step(-0.045, 0.045, (p - elbow) @ bend)) if i >= 5 * n else own[i] for i, p in enumerate(points)]

        keep(part, rows, with_arm, **how)

    if g.lod == 0:
        g.grid = grid
    base(g)
    g.grid = keep


def blouse_fold(t, y):
    """A few broad gathers in the blouse, none at the hem."""
    return (0.0060 * np.sin(t * 3 + y * 21 + 0.9) + 0.0040 * np.sin(t * 5 - y * 17)) * step(0.84, 0.72, y) * step(0.560, 0.640, y) * (0.65 + 0.35 * np.cos(t))


def shirt(g, base=CLERK["shirt"]):
    base(g)
    stumps.patch(g, rigid("torso"))
    # Longer collar points.
    for i, (part, (s, v)) in enumerate(zip(g.part, g.local)):
        if part == "collar" and v == 1:
            tip = np.exp(-((min(s, 1 - s) / 0.080) ** 2))
            wide = np.exp(-((min(s, 1 - s) / 0.200) ** 2))
            g.v[i] = [g.v[i][0] + 0.016 * wide, g.v[i][1] - 0.034 * tip, g.v[i][2]]
        elif part == "shirt" and g.lod == 0 and g.v[i][1] > 0.990 and g.v[i][0] > 0:
            # The neckline stays under the open leaves.
            g.v[i] = [g.v[i][0] * 0.88, g.v[i][1] - 0.014, g.v[i][2] * 0.88]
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
    """Pouch, spectacles and watch; after the outbreak a dressing in place of the watch."""
    if not WORN:
        return base(g)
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
    # The hem turns half way with the foot, and the ankle in it alike, so neither a level shoe nor a stretched ankle cuts into it.
    return lambda points: [between("shin" + k, "foot" + k, 0.5 * step(0.285, 0.202, p[1])) if p[1] < 0.285 else row for p, row in zip(points, base(k)(points))]


def legs(g, base=CLERK["legs"]):
    table = body.LEG
    if g.lod == 2:
        # The farthest thighs start inside the shirt, so they stay on the hip when she sits.
        body.LEG = [table[0], table[0], *table[2:]]
    keep = g.grid

    def grid(part, rows, hold, **how):
        if part != "leg":
            return keep(part, rows, hold, **how)
        # The cuff's lining closes round the ankle and goes with it, so a bent foot never stands in an empty ring.
        rows, how["out"] = np.array(rows, float), np.array(how["out"])
        n, side = rows.shape[1], np.sign(rows[0, 0, 2])
        ankle = J["foot" + body.side_of(side)] * [1, 0, 1] + [-0.013, 0.212, -0.004 * side]
        ring = unit((rows[-2] - rows[-2].mean(0)) * [1, 0, 1])
        rows[-1] = ankle + ring * 0.0330
        how["out"][-n:] = rows[-1] + ring * 0.05 + [0, 0.05, 0]
        foot = [between("shin" + body.side_of(side), "foot" + body.side_of(side), 0.5)] * n
        keep(part, rows, lambda points: hold(points[:-n]) + foot, **how)

    if g.lod == 0:
        g.grid = grid
    base(g)
    g.grid = keep
    body.LEG = table
    # Bare ankles reach down into the slip-ons.
    for i, part in enumerate(g.part):
        if part == "sock" and g.v[i][1] < 0.16:
            c = J["footL" if g.v[i][2] < 0 else "footR"] * [1, 0, 1]
            g.v[i] = (c + (np.array(g.v[i]) - c) * [0.80, 0, 0.72] + [-0.004, 0.086, 0]).tolist()
        elif part == "sock":
            k = body.side_of(g.v[i][2])
            c = J["foot" + k] * [1, 0, 1]
            g.v[i] = (c + (np.array(g.v[i]) - c) * [0.80, 0, 0.76] + [-0.003, 0.214, 0]).tolist()
            g.w[i] = between("shin" + k, "foot" + k, 0.5)
        elif part == "pelvis" and g.v[i][1] > 0.605:
            # The farthest trunk has six sides: the corners of the seat stay inside it.
            k = 0.80 if g.lod == 2 else 1
            g.v[i] = [g.v[i][0] * k * 0.92, g.v[i][1] + 0.062, g.v[i][2] * k * 0.92]
        elif part == "pelvis" and g.v[i][1] > 0.530:
            # The seat stays under the cloth of the thighs and only fills what is between them.
            g.v[i] = [g.v[i][0] * 0.84, g.v[i][1] + 0.022, g.v[i][2] * 0.84]
        elif part == "pelvis" and g.v[i][1] < 0.510:
            # A narrow seat leaves the raw ends of the legs in sight.
            g.v[i] = [g.v[i][0] * 0.55, g.v[i][1] + 0.012, g.v[i][2] * 0.40]


def boot_ring(t, y, heel, toe, half, slope=0.0, side=1, waist=0.10):
    s, co = np.sin(t), np.cos(t)
    # Rounder than the clerk's trainers, with a narrow heel.
    s, co = np.sign(s) * np.abs(s) ** 0.96, np.sign(co) * np.abs(co) ** 0.98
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
        # A sole with an edge of its own under a full round toe that rises in one curve to the instep.
        g.grid("sole", [ring(0.0, H + 0.002, T - 0.001, 0.0670), ring(0.020, H - 0.001, T + 0.003, 0.0695), ring(0.024, H + 0.006, T - 0.005, 0.0620)], foot, caps=(True, False), out=at(0.03, 0.05))
        rows = [ring(0.022, H + 0.006, T - 0.005, 0.0620), ring(0.042, H + 0.002, T - 0.001, 0.0665), ring(0.064, H + 0.002, T - 0.008, 0.0650, waist=0.08), ring(0.083, H + 0.003, T - 0.029, 0.0585, waist=0.05),
                ring(0.095, H + 0.005, 0.109, 0.0525, 0.008, waist=0.0), ring(0.102, H + 0.008, 0.077, 0.0490, 0.028, waist=0.0), ring(0.106, H + 0.014, 0.060, 0.0440, 0.036, waist=0.0), ring(0.082, H + 0.024, 0.050, 0.0390, waist=0.0)]
        # The insole closes the shoe round the ankle.
        g.grid("upper", rows, foot, caps=(False, True), out=np.vstack([np.tile(at(0.02, 0.06), (6 * n, 1)), np.tile(at(-0.01, 0.09), (n, 1)), rows[7] + (rows[7] - at(-0.012, 0.100)), [at(-0.012, 0.060)]]))

    g.both(one)


def pencil(g):
    """In place of the clerk's pencil: the body of the tail, which the curls lie on."""
    if g.lod:
        return
    path = [(-0.140, 0.312, 0, 0.034, 0.028), (-0.196, 0.292, 0, 0.056, 0.036), (-0.246, 0.236, 0.004, 0.066, 0.038), (-0.272, 0.158, -0.004, 0.062, 0.035), (-0.272, 0.076, 0.004, 0.046, 0.028), (-0.268, 0.018, 0, 0.014, 0.010)]
    p = tube(path, 6, up=(-1, 0, 0))
    g.grid("knot", from_head(p), tail_weights, out=from_head(np.array(path)[:, :3]).repeat(6, 0), local=np.column_stack([np.tile(np.arange(6) * np.pi / 3, 6), np.repeat(np.linspace(0.0, 1.0, 6), 6)]))


def far_hair(g, base=CLERK["far_hair"]):
    base(g)
    # The straight edge of the fringe clears the round forehead behind it.
    ahead = (from_head([1.0, 0, 0]) - from_head([0.0, 0, 0])) * (0.012 if g.lod == 1 else 0.034)
    for i, (part, (turn, k)) in enumerate(zip(g.part, g.local)):
        if part == "hair" and k < 0.11 and abs((turn + np.pi) % (2 * np.pi) - np.pi) < 1.05:
            g.v[i] = (np.array(g.v[i]) + ahead).tolist()
    p = from_head([(-0.185, 0.318, 0), (-0.262, 0.220, 0), (-0.296, 0.030, 0)])
    r = [0.055, 0.098, 0.046]
    g.grid("hair", tube(np.column_stack([p, r, np.array(r) * 0.8]), 3, up=(-1, 0, 0)), rigid("head"), caps=(False, g.lod == 1), out=np.vstack([p.repeat(3, 0), p[1:2]][: 3 - g.lod]))


body.sleeve, body.blouse_fold = sleeve, blouse_fold
body.shell, body.lock, body.wound, body.shirt, body.apron, body.face_at, body.leg_weights = shell, lock, wound, shirt, belongings, face_at, leg_weights
body.pencil, body.far_hair, body.shoes, body.legs, woman.spectacles, woman.block = pencil, far_hair, shoes, legs, spectacles, block


# ---------------------------------------------------------------- her own rig
OWN = json.loads((paint.CACHE / f"{ID}.lod0.json").read_text())["bones"]
NAMES = [b["name"] for b in OWN]
K = woman.K = {b["name"]: np.array(b["point"], float) for b in OWN}
# The worn one stands a little taller: the trunk's heights follow the shoulders and, at the top, the neck.
woman.RISE[:-2, 1:] *= K["armR"][1] / 1.0345
woman.RISE[-2:, 1] += K["head"][1] - 1.0828
refit = woman.refit


# ---------------------------------------------------------------- paint
paint.GAIN |= {"gauze": 1.3, "knee": 2.2, "shirt": 1.45, "leg": 1.05, "sole": 0.7, "under": 0.1}
paint.QUALITY = {**paint.QUALITY, "mid": 50 if WORN else 54}
paint.FAMILY["knee"] = "leg"
paint.DENIM = np.array([0.174, 0.153, 0.147] if WORN else [0.212, 0.184, 0.180])
paint.MOUTH_W = body.MOUTH_W = 0.0250


def hair_paint(target, h, local, kind, normal, base=CLERK["hair_paint"]):
    c = base(target, h, local, kind, normal)
    grey = (c @ paint.LUMA)[:, None]
    # Combed hair, not grain: the broad streaks calm down and single hairs run along each lock.
    grey = 0.285 * (grey / 0.205) ** 0.66
    lock_ = kind == "lock"
    across, along = np.where(lock_, (local[:, 0] % 1) * 0.09 + np.floor(local[:, 0]) * 0.31, local[:, 0] * 0.15), local[:, 1] * 0.2
    hairs = noise(np.column_stack([across * 330, along * 7, 0 * along]), 1, 161)
    thick = noise(np.column_stack([across * 170, along * 4, 0 * along]), 1, 163)
    grey = grey * (1 + 0.75 * hairs + 0.55 * thick - 0.34 * step(0.30, 0.55, -hairs))[:, None]
    # A soft sheen runs across every lock, broken up by its hairs.
    grey = grey * (1 + 0.32 * step(-0.10, 0.45, thick + 0.4 * hairs) * lock_ * np.exp(-(((local[:, 1] - 0.36) / 0.13) ** 2)))[:, None]
    # Under the fringe the combed scalp hair is in full shade of the locks already: no flat dark band there.
    bearing = np.abs((local[:, 0] + np.pi) % (2 * np.pi) - np.pi)
    grey = grey * (1 + (0.45 + 0.9 * hairs + 0.8 * thick) * (kind == "hair") * step(1.35, 1.0, bearing) * step(0.32, 0.27, h[:, 1]))[:, None]
    seed, t = np.floor(local[:, 0]), local[:, 1]
    # The locks of the fringe part: each its own tone, dark where it dips under the next.
    laid = lock_ & (seed < len(FRINGE))
    rim = np.abs((local[:, 0] % 1) * np.where(seed == 4, 3 / 2, 4 / 3) - 0.5) * 2
    grey = grey * np.where(laid, (1 + 0.13 * np.sin(seed * 2.4 + 0.6)) * (1.12 - 0.50 * step(0.45, 1.0, rim)), 1)[:, None]
    # The body of the tail is combed along its fall, in rolls.
    inner = (kind == "knot") & (h[:, 0] < -0.17) & (h[:, 1] < 0.322)
    roll = np.sin(local[:, 0] * 6 + 2.2 * np.sin(t * 7))
    grey = np.where(inner[:, None], 0.235 * (1 + 0.55 * hairs + 0.26 * roll)[:, None], grey)
    c = grey * [1.24, 0.92, 0.76] * 0.74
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
            q, r = np.array([rng.uniform(-0.084, 0.084), rng.normal(0.101, 0.0085)]), rng.uniform(0.0013, 0.0019)
            if abs(q[0]) < 0.006 or q[1] < (0.099 if abs(q[0]) < 0.036 else 0.084) or any(np.hypot(*(q - o)) < 0.0088 for o in placed):
                continue
            placed.append(q)
            spot = np.maximum(spot, step(r * 1.5, r * 0.6, np.hypot(w - q[0], v - q[1])) * rng.uniform(0.60, 0.95))
        mix(c, [0.40, 0.270, 0.190], 0.85 * spot * front)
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
    # The brow lies in the shade of the fringe, with short hairs along the hairline instead of a hard edge.
    edge = v + 0.010 * noise(np.column_stack([w * 230, v * 12, 0 * v]), 1, 327)
    mix(c, paint.FLESH * [0.70, 0.60, 0.54], 0.65 * front * step(0.200, 0.232, edge))
    mix(c, [0.200, 0.140, 0.120], 0.95 * front * step(0.216, 0.232, edge))
    if WORN:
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
    folds = np.sin(u * 6 * np.pi + v * 1.6 + 2 * noise(where[rows], 9, 47)) * step(1.2, 3.2, v)
    c[plain] = (linen(target, where[rows], u * 0.55, v * 0.036) * (1 - 0.12 * step(0.2, 1, -folds) + 0.07 * step(0.2, 1, folds))[:, None])[plain]
    # Shoulder seam, and the shade under the gathers above the cuff.
    sewn_edge(c, np.where(v < 3, (v - 1.6) * 0.040, 1), u * 0.55)
    out[rows] = woven(c, u * 0.50, v * 0.040, 301)
    placket(target, out, where, kind)
    # The back has folds of its own: one drag from each shoulder blade, soft gathers over the hem.
    rows = np.flatnonzero((kind == "shirt") & ((where[:, 0] < 0) | (np.abs(where[:, 2]) >= 0.078) | (where[:, 1] <= 0.752)))
    p = where[rows]
    y, z = p[:, 1], p[:, 2]
    soft = np.sin(z * 118 + 1.6 * np.sin(y * 24 + 1) + 5 * noise(p, 7, 321) + 0.9) * step(0.80, 0.68, y)
    c = linen(target, p, z, y) * (1 - 0.12 * step(0.2, 1, -soft) + 0.05 * step(0.2, 1, soft))[:, None]
    back = p[:, 0] < 0
    # In front the cloth drags from the armpit to the pouch.
    for path in ([(0.128, 0.850, 0.001), (0.108, 0.790, 0.006), (0.070, 0.730, 0.001)], [(0.140, 0.790, 0.001), (0.122, 0.740, 0.005), (0.095, 0.700, 0.001)]):
        c *= (1 - (0.15 * stroke(np.abs(z), y, path) - 0.09 * stroke(np.abs(z), y - 0.010, path)) * ~back)[:, None]
    for path in ([(0.110, 0.900, 0.001), (0.050, 0.835, 0.006), (-0.020, 0.790, 0.001)], [(-0.120, 0.850, 0.001), (-0.070, 0.800, 0.005), (-0.030, 0.770, 0.001)]):
        c *= (1 - (0.18 * stroke(z, y, path) - 0.10 * stroke(z, y - 0.011, path)) * back)[:, None]
    # Turned hem.
    sewn_edge(c, y - 0.648, np.arctan2(z, p[:, 0]) * 0.16)
    c *= paint.dark(y - 0.632, 0.0060, 0.30)
    sewn_edge(c, np.where(back & (np.abs(z) < 0.12), y - 0.940 - 0.12 * z * z, 1), z)
    out[rows] = c
    cool = np.isin(kind, ("shirt", "sleeve", "collar", "pouch", "flap")) & (out[:, 0] > out[:, 2])
    # The warm light behind her turns the same linen yellow: the back is painted a little cooler.
    out[cool] *= 1 + step(0.15, -0.35, normal[cool, 0])[:, None] * np.array([-0.15, -0.125, -0.06])
    for part, seed in (("shirt", 303), ("collar", 305), ("pouch", 307), ("flap", 309)):
        rows = np.flatnonzero(kind == part)
        p = where[rows]
        a = np.arctan2(p[:, 2], p[:, 0]) * 0.15 if part == "shirt" else p[:, 2]
        out[rows] = woven(out[rows], a, p[:, 1], seed)
    # Seams of the pouch and its pocket, thick enough to be seen from a step away.
    for part in ("pouch", "flap"):
        rows = np.flatnonzero(kind == part)
        (x, y), c = local[rows].T, out[rows]
        if part == "flap":
            hem, along = np.minimum((1 - np.abs(x)) * 0.045, (1 - np.abs(y)) * 0.036) - 0.0060, where[rows, 2] + where[rows, 1]
            paint.sewn(c, y * 0.036 - 0.012, where[rows, 2], (0.66, 0.54, 0.40), half=0.0014, pitch=0.0095, groove=0.50)
        else:
            hem, along = (np.hypot(x / 0.66, (y + 0.25) / 0.98) - 1.10) * 0.050, np.arctan2(y, x) * 0.06
        paint.sewn(c, hem, along, (0.66, 0.54, 0.40), half=0.0014, pitch=0.0095, groove=0.50)
        out[rows] = c
    # The shirt's inner side, seen when she bends, is linen in the shade and not a black hole.
    out[kind == "hem"] = KHAKI * 0.62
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
    crumple = np.sin(p[:, 1] * 95 + 2.6 * np.sin(turn + 0.6) + 5 * noise(p, 7, 58)) * (0.75 * np.exp(-(((p[:, 1] - 0.345) / 0.045) ** 2)) + 0.5 * step(0.50, 0.58, p[:, 1]))
    c[on] = (paint.DENIM * (1.06 + 0.06 * noise(p, 6, 323) + (1 if WORN else 0.25) * (0.20 * step(0.2, 1, crumple) - 0.24 * step(0.2, 1, -crumple)))[:, None])[on]
    c *= paint.dark(np.where(on, (turn - 1.60) * 0.085, 1), 0.0040, 0.45)
    c *= (1 + 0.24 * on * np.exp(-(((turn - 0.05) / 0.10) ** 2)) - 0.14 * on * np.exp(-(((turn - 0.32) / 0.16) ** 2)))[:, None]
    pocket = np.where(on & (p[:, 1] > 0.49), (p[:, 1] - 0.560) * 0.62 + (turn - 0.85) * 0.09 * 0.78, 1)
    c *= paint.dark(pocket - 0.0040, 0.0034, 0.65)
    mix(c, [0.470, 0.395, 0.350], 0.80 * line(pocket, 0.0, 0.0038))
    mix(c, [0.430, 0.360, 0.325], 0.70 * line(pocket, -0.0080, 0.0030) * step(-0.25, 0.05, np.sin(p[:, 1] * 2 * np.pi / 0.012)))
    mix(c, [0.340, 0.285, 0.265], 0.7 * on * line(turn - 1.55, 0.0, 0.045) * step(-0.25, 0.05, np.sin(p[:, 1] * 2 * np.pi / 0.016)))
    # Herringbone: the twill turns every two centimetres round the leg.
    a = turn * 0.085
    zig = np.abs((a / 0.036) % 1 - 0.5) * 0.036
    twill = noise(np.column_stack([(zig + p[:, 1]) * 210, a * 26, 0 * a]), 1, 311)
    c *= (1 + (0.85 if WORN else 0.40) * twill * on)[:, None]
    out[rows] = c
    # The seat between the thighs is the same cloth.
    out[kind == "pelvis"] = paint.DENIM * 1.12
    if WORN:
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
    mix(c, [0.270, 0.205, 0.175], 0.35 * step(0.0, 0.5, noise(p, 20, 95) + 0.6 * noise(p, 70, 96)) * step(0.05, 0.12, a) + 0.22 * step(0.4, 0.9, normal[rows, 1]))
    crease = np.sin((a * 1.0 + 0.6 * w * w / 0.05) * 2 * np.pi / 0.020 + 2 * noise(p, 20, 97)) * step(0.05, 0.075, a) * step(0.120, 0.095, a) * step(0.070, 0.085, y)
    c *= (1 - 0.30 * step(0.2, 1, -crease) + 0.16 * step(0.2, 1, crease))[:, None]
    # Polished toe: a soft window of light on top, a fainter one along the outside.
    mix(c, [0.470, 0.400, 0.370], (k == "upper") * (0.30 * np.exp(-(((a - 0.112) / 0.024) ** 2) - ((w + 0.012) / 0.020) ** 2) + 0.28 * np.exp(-(((y - 0.056) / 0.008) ** 2)) * step(0.02, 0.06, np.abs(w)) * step(-0.05, 0.02, a)) * step(-0.1, 0.5, normal[rows, 1] + 0.4))
    # The apron: a raised seam round the top of the toe, whipped with short stitches.
    top = (k == "upper") & (y > 0.045)
    gone = np.where(a > 0.062, np.hypot(w / 0.037, (a - 0.062) / 0.076) - 1, np.abs(w) / 0.037 - 1) * 0.037
    gone = np.where(top & (a > 0.030), gone, 1)
    c *= (1 + 0.16 * step(0.0, -0.006, gone))[:, None]
    c *= paint.dark(gone - 0.0030, 0.0030, 0.62)
    mix(c, [0.400, 0.300, 0.240], 0.70 * line(gone, -0.0014, 0.0034))
    whip = np.sin(np.arctan2(w, a - 0.050) * 0.052 * 2 * np.pi / 0.0070)
    mix(c, [0.480, 0.365, 0.275], 0.60 * line(gone, 0.0016, 0.0030) * step(-0.2, 0.3, whip))
    # The bound opening of the slip-on, stitched all round.
    lip = np.interp(a, [body.HEEL, 0.0, 0.060], [0.106, 0.118, 0.128]) - y
    lip = np.where((k == "upper") & (a < 0.075), lip, 1)
    mix(c, [0.300, 0.215, 0.170], 0.75 * step(0.010, 0.007, lip))
    c *= paint.dark(lip - 0.0105, 0.0026, 0.55)
    mix(c, [0.560, 0.430, 0.320], 0.55 * line(lip, 0.0060, 0.0026) * step(-0.2, 0.2, np.sin((a + w) * 2 * np.pi / 0.0090)))
    c *= paint.dark(y - 0.026, 0.0040, 0.60, k == "upper")
    sole = k == "sole"
    q = np.tile([0.240, 0.168, 0.128], (len(rows), 1)) * (1 + 0.18 * noise(p, 26, 98))[:, None] * paint.dark(y - 0.0125, 0.0014, 0.45)
    mix(q, [0.520, 0.385, 0.275], 0.6 * line(y, 0.0185, 0.0030) * step(-0.2, 0.2, np.sin((a + np.abs(w)) * 2 * np.pi / 0.0080)))
    q *= (1 - 0.45 * step(0.004, 0.001, y))[:, None]
    c[sole] = q[sole]
    out[rows] = c


def near_tier(b, uv):
    done = CLERK["near_tier"](b, uv)
    for c in done[4:6] if WORN else ():
        look.dirty_hands(c, done[1], done[3])
    return done


def woven(c, a, b, seed):
    """Fine threads both ways, close enough together to read as cloth and never as stains."""
    run = lambda x, y, k: noise(np.column_stack([x, y, 0 * x]), 1, seed + k)
    return c * (1 + 0.17 * run(a * 430, b * 70, 0) + 0.17 * run(a * 70, b * 430, 1))[:, None]


def placket(target, out, where, kind):
    """The open front: ribbed polo neck between two zigzag ribbons with a dark edge and a stitched middle."""
    rows = np.flatnonzero((kind == "shirt") & (where[:, 0] > 0.02) & (where[:, 1] > 0.752) & (np.abs(where[:, 2]) < 0.078))
    p = where[rows]
    y, z = p[:, 1], np.abs(p[:, 2])
    c = linen(target, p, p[:, 2], y)
    half = np.interp(y, [0.765, 0.810, 0.900, 0.978, 1.000], [0.0, 0.007, 0.023, 0.036, 0.085])
    tooth = np.abs((y / 0.036) % 1 - 0.5) * 2 * 0.0190
    away = z - half - 0.0100 - tooth
    c *= (1 - 0.42 * step(0.0075, 0.0, away))[:, None]
    mix(c, RIBBON * [0.45, 0.35, 0.35], step(0.0014, -0.0002, away))
    mix(c, RIBBON, step(-0.0016, -0.0032, away))
    c *= (1 + 0.16 * noise(p, 60, 151) * (away < 0))[:, None]
    mix(c, [0.900, 0.520, 0.400], 0.55 * step(0.0018, 0.0006, np.abs(z - half - 0.0065)) * step(-0.2, 0.2, np.sin(y * 2 * np.pi / 0.011)))
    mix(c, [0.120, 0.095, 0.090], step(0.0026, 0.0008, z - half))
    inner = z < half
    c[inner] = (POLO * (0.84 + 0.14 * np.sin(p[:, 2:] * 2 * np.pi / 0.0090)))[inner]
    out[rows] = c


def linen(target, p, a, b, seed=0):
    """One even khaki linen; the thread is drawn by `threads`, so nothing of it repeats in bands."""
    return np.tile(KHAKI, (len(p), 1)) * (1 + 0.030 * noise(p, 5, 41 + seed))[:, None]


def far_tier(b, uv, near, base=CLERK["far_tier"]):
    done = base(b, uv, near)
    kind, out, fear = done[3], done[4], done[5]
    where = done[1]
    # The far tail is drawn as one combed mass: what its curls show between them is too fine for this map.
    h = to_head(where)
    tail = np.flatnonzero((kind == "hair") & (h[:, 0] < -0.200))
    comb = noise(np.column_stack([h[tail, 2] * 60 + 1.5 * np.sin(h[tail, 1] * 22), h[tail, 1] * 5, 0 * tail]), 1, 171)
    ends = step(0.30, 0.08, h[tail, 1])[:, None]
    mass = (np.array([0.215, 0.150, 0.130]) * (1 - ends) + np.array([0.310, 0.195, 0.130]) * ends) * (1 + 0.55 * comb)[:, None]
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
    cloth = step(0.70, 0.80, where[:, 1]) * step(1.045, 1.030, where[:, 1]) * step(0.44, 0.38, np.abs(where[:, 2]))
    seen = seen + (np.maximum(seen, 0.84) - seen) * cloth
    # The seat is seen from behind when she crawls or bends: no black plate there.
    seat = step(0.44, 0.50, where[:, 1]) * step(0.69, 0.66, where[:, 1])
    return seen + (np.maximum(seen, 0.82) - seen) * seat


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
        if lod == 0 and WORN:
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
