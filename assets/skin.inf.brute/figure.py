"""The infected brute on the infected butcher's body: only what differs from him is modelled and painted here.

    nice -n 10 ~/.venvs/3dpipeline/bin/python assets/skin.inf.brute/figure.py

He has the butcher's joints at 1.06 times his size (tools/assets/fit-butcher-rig.ts). Hands, boots, wounds, weights and
the paint tools are the butcher's, the hair shell, the seat of the trousers and the shoulder wounds the barbecue dad's.
Head, hair, the open torn vest, chest and tank top, bare arms, trousers and all colours are new. Skin, vest and
trousers come out of the target picture where it sees them and are painted to match all round. stage.sh runs every step.
"""

import importlib.util
import json
from pathlib import Path

import numpy as np
from PIL import Image
from scipy.ndimage import distance_transform_edt, gaussian_filter, maximum_filter
from scipy.spatial import cKDTree

HERE = Path(__file__).resolve().parent
_spec = importlib.util.spec_from_file_location("bbq_figure", HERE.parent / "skin.inf.bbq-dad/figure.py")
dad = importlib.util.module_from_spec(_spec)
# The butcher's own pieces, before the dad's figure puts his in their place.
_butcher = importlib.util.spec_from_file_location("butcher_plain", HERE.parent / "skin.inf.butcher/sculpt.py")
plain_body = importlib.util.module_from_spec(_butcher)
_butcher.loader.exec_module(plain_body)
_spec.loader.exec_module(dad)
_paint = importlib.util.spec_from_file_location("butcher_paint_plain", HERE.parent / "skin.inf.butcher/paint.py")
paint = importlib.util.module_from_spec(_paint)
_paint.loader.exec_module(paint)
body, kit, lofts = dad.body, paint.kit, dad.lofts
smooth, tube, ends, spline, SIDE = body.smooth, body.tube, body.ends, body.spline, body.SIDE
mix, line, noise, rough, crease, thread = paint.mix, paint.line, paint.noise, paint.rough, paint.crease, paint.thread

ID, SCALE = "inf.brute", 1.06
dad.WIDE = np.ones(3)
# His forearms are longer than the butcher's (tools/assets/fit-butcher-rig.ts `reach`).
REACH = 1.42
for part in (body, plain_body):
    part.WRIST = part.ELBOW + (part.WRIST - part.ELBOW) * REACH

# ---------------------------------------------------------------- shape: tables
body.LARGE, body.JUT = 1.22, np.array([0.132, -0.112, 0])
body.MOUTH = MOUTH = (0.103, 0.062, 0.050)
EYE = body.EYE
SKULL = np.array([  # height over the chin, back, front, half width: a square jaw as wide as the cheeks
    (0.000, -0.04, 0.074, 0.060), (0.014, -0.080, 0.100, 0.092), (0.032, -0.100, 0.107, 0.112), (0.050, -0.11, 0.107, 0.121), (0.068, -0.118, 0.105, 0.126),
    (0.086, -0.124, 0.103, 0.129), (0.103, -0.128, 0.101, 0.130), (0.120, -0.130, 0.100, 0.131), (0.138, -0.132, 0.099, 0.131), (0.155, -0.134, 0.098, 0.131),
    (0.170, -0.134, 0.096, 0.130), (0.187, -0.134, 0.093, 0.128), (0.205, -0.134, 0.088, 0.126), (0.225, -0.134, 0.085, 0.123), (0.248, -0.130, 0.091, 0.119), (0.280, -0.115, 0.086, 0.108), (0.325, -0.080, 0.062, 0.080),
])
# Broad across chest and back, drawn in at the waist.
body.TRUNK = np.array([  # y, back, front, half width
    (0.700, -0.300, 0.245, 0.370), (0.780, -0.310, 0.250, 0.385), (0.850, -0.318, 0.254, 0.388), (0.930, -0.330, 0.258, 0.388), (1.010, -0.345, 0.264, 0.392), (1.110, -0.368, 0.274, 0.412),
    (1.210, -0.394, 0.282, 0.440), (1.310, -0.415, 0.280, 0.464), (1.410, -0.428, 0.258, 0.480), (1.500, -0.424, 0.222, 0.470), (1.580, -0.402, 0.178, 0.425), (1.650, -0.355, 0.125, 0.345), (1.720, -0.275, 0.055, 0.235),
])
HEM = 0.820
# Bare arm from inside the shoulder to the wrist: x, y, z, half depth, half thickness.
ARM = np.array([
    (-0.085, 1.500, 0.230, 0.170, 0.150), (-0.060, 1.520, 0.330, 0.214, 0.196), (-0.028, 1.505, 0.425, 0.232, 0.216), (0.020, 1.455, 0.515, 0.226, 0.212), (0.064, 1.400, 0.588, 0.198, 0.186), (0.108, 1.348, 0.648, 0.176, 0.168),
    (0.146, 1.304, 0.700, 0.166, 0.160), (0.196, 1.277, 0.738, 0.178, 0.170), (0.250, 1.262, 0.757, 0.186, 0.172), (0.305, 1.248, 0.772, 0.162, 0.148), (0.360, 1.234, 0.786, 0.126, 0.112), (0.396, 1.223, 0.796, 0.104, 0.090), (0.424, 1.215, 0.803, 0.084, 0.066),
])
ELBOW_ROW = 7
# Everything past the elbow moves out along the longer bone.
_along = (ARM[:, :3] - body.ELBOW) @ body.FORWARD
ARM[:, :3] += np.multiply.outer(np.clip(_along, 0, None) * (REACH - 1), body.FORWARD) * (np.arange(len(ARM)) >= ELBOW_ROW)[:, None]
body.SLEEVE = ARM[:ELBOW_ROW].copy()
body.FORE = np.array([ARM[5], ARM[7], ARM[8], ARM[9], ARM[10], ARM[11]])
TROUSER = np.array([  # x, y, z, half depth, half width
    (-0.020, 0.880, 0.185, 0.215, 0.185), (-0.004, 0.770, 0.220, 0.224, 0.200), (0.030, 0.640, 0.278, 0.220, 0.204), (0.062, 0.545, 0.330, 0.212, 0.198), (0.064, 0.478, 0.356, 0.214, 0.202),
    (0.046, 0.420, 0.374, 0.196, 0.188), (0.028, 0.372, 0.386, 0.232, 0.222), (0.018, 0.326, 0.394, 0.194, 0.188), (0.004, 0.272, 0.402, 0.238, 0.226), (0.000, 0.216, 0.405, 0.206, 0.196), (0.000, 0.230, 0.405, 0.145, 0.138),
])
TROUSER[:6, 3:] *= 0.94
body.LEG = TROUSER
dad.SHORTS = TROUSER
body.BOOT = 1.17
body.FOOT = plain_body.FOOT.copy()
lofts.DENSITY.update({"vest": 1.75, "yoke": 1.5, "chest": 1.35, "limb": 1.5, "leg": 1.15, "pocket": 1.1, "seat": 0.5, "fray": 0.4, "head": 2.7, "lock": 0.8, "scalp": 0.6, "lining": 0.35, "hand": 1.5, "finger": 1.35, "boot": 1.1, "lip": 0.8})


# ---------------------------------------------------------------- head
def mouth(u, v):
    """1 on the edge of the opening, square-cornered."""
    return (abs(np.asarray(u)) ** 2.8 + abs(np.asarray(v)) ** 2.8) ** (1 / 2.8)


def head(g, lod):
    rows, turn = SKULL, np.radians([0, 7, 14, 21, 29, 38, 51, 74, 118])
    if lod:
        rows = rows[[0, 3, 8, 13, 16]] if lod == 1 else rows[[1, 9, 16]]
        turn = np.radians([0, 28, 60, 110] if lod == 1 else [32, 105])
    turn = np.r_[turn, 2 * np.pi - turn[::-1]] if lod == 2 else np.r_[turn, np.pi, 2 * np.pi - turn[:0:-1]]
    c, s = np.cos(turn), np.sin(turn)
    grid = []
    for y, back, front, wide in rows:
        mid = back + (front - back) * 0.42
        x = mid + np.where(c > 0, abs(c) ** 0.76 * (front - mid), c * (mid - back))
        z = wide * np.sign(s) * abs(s) ** 0.90
        if not lod:
            face = c > 0.2
            bump = lambda cz, cy, sz, sy: np.exp(-(((abs(z) - cz) / sz) ** 2) - ((y - cy) / sy) ** 2) * face
            # A flat broken nose, brows like a shelf over the eyes, hard cheekbones, a chin that juts under the roar.
            x = x + 0.030 * bump(0, 0.190, 0.024, 0.016) + 0.020 * bump(0, 0.214, 0.014, 0.020) + 0.017 * bump(0.024, 0.183, 0.014, 0.012)
            x += 0.029 * bump(0.045, 0.250, 0.038, 0.013) + 0.018 * bump(0.0, 0.246, 0.014, 0.014) + 0.017 * bump(0.084, 0.184, 0.026, 0.022)
            x -= 0.018 * bump(EYE[1], EYE[0], 0.026, 0.013)
            x += 0.020 * bump(0, 0.026, 0.050, 0.018) + 0.010 * bump(0.075, 0.030, 0.030, 0.024) - 0.006 * bump(0.088, 0.120, 0.016, 0.030)
            ring = mouth(z / MOUTH[1], (y - MOUTH[0]) / MOUTH[2])
            # Teeth and gums stand just behind the lips, the throat lies deep.
            x += face * (0.015 * np.exp(-(((ring - 1.20) / 0.18) ** 2)) - 0.012 * smooth(1.05, 0.88, ring) - 0.038 * smooth(0.66, 0.26, ring))
        grid.append(np.column_stack([x, np.full(len(turn), y), z]))
    grid = np.array(grid)
    g.crown("head", ends(grid, True, False))
    if lod:
        return
    for side in (-1, 1):
        a = np.arange(7) * 2 * np.pi / 7
        lobe = 1 - 0.30 * smooth(-0.2, -1.0, np.sin(a))
        ring = lambda k, out: np.column_stack([-0.014 - np.cos(a) * 0.032 * k * lobe - 0.7 * out, 0.200 + np.sin(a) * 0.046 * k + 0.2 * out, np.full(7, side * (0.128 + out)) + side * 0.006 * np.cos(a)])
        g.crown("ear", ends(np.array([ring(0.70, -0.016), ring(1.0, 0.020), ring(0.86, 0.030), ring(0.52, 0.010)]), False), away=(-0.015, 0.200, 0))


# Short sides, a long top swept over from his right to his left. From: bearing, rise; to: bearing, rise, distance off the head; half width, bow sideways.
dad.LOCKS = [
    ((62, 62), (6, 30, 0.040), 0.042, 0.10), ((48, 72), (-26, 28, 0.050), 0.044, 0.14), ((74, 70), (24, 34, 0.050), 0.040, 0.10), ((40, 58), (34, 26, 0.034), 0.034, 0.12), ((30, 78), (-48, 26, 0.048), 0.042, 0.12), ((66, 52), (54, 23, 0.028), 0.034, 0.06),
    ((88, 66), (12, 58, 0.062), 0.046, 0.30), ((110, 66), (-20, 60, 0.064), 0.048, 0.30), ((130, 72), (-60, 52, 0.056), 0.048, 0.25), ((96, 54), (60, 46, 0.056), 0.042, 0.20), ((160, 60), (-100, 52, 0.052), 0.050, 0.20), ((-20, 80), (-76, 28, 0.040), 0.042, 0.10),
    ((92, 60), (100, 28, 0.030), 0.044, 0.05), ((118, 56), (130, 22, 0.034), 0.046, 0.05), ((146, 54), (156, 14, 0.036), 0.050, 0.0), ((178, 56), (180, 10, 0.036), 0.052, 0.0), ((-148, 54), (-156, 14, 0.036), 0.050, 0.0), ((-120, 56), (-130, 22, 0.034), 0.046, -0.05), ((-92, 58), (-100, 27, 0.030), 0.044, -0.05),
    ((68, 34), (76, 4, 0.008), 0.026, 0.0), ((-68, 34), (-76, 4, 0.008), 0.026, 0.0),
    ((116, 20), (126, -24, 0.018), 0.042, 0.0), ((144, 16), (152, -36, 0.020), 0.048, 0.0), ((180, 14), (180, -40, 0.020), 0.048, 0.0), ((-144, 16), (-152, -36, 0.020), 0.048, 0.0), ((-116, 20), (-126, -24, 0.018), 0.042, 0.0),
    ((80, 76), (-10, 74, 0.078), 0.044, 0.45), ((56, 66), (2, 48, 0.068), 0.036, 0.35),
]
_spare = (4, 11, 14, 20, 27)
dad.LOCKS = [(a, b, width * 0.90, bow * 1.5) for i, (a, b, width, bow) in enumerate(dad.LOCKS) if i not in _spare]
dad.FAR = (1, 6)
dad.SPIKES = ((), (), ())


# ---------------------------------------------------------------- vest, chest
def opening(y):
    """Half width of the open front."""
    return np.interp(y, [HEM, 0.86, 0.95, 1.05, 1.18, 1.32, 1.45, 1.60, 1.72], [0.150, 0.135, 0.105, 0.095, 0.115, 0.155, 0.178, 0.180, 0.165])


def edge_turn(y):
    wide = np.interp(y, body.TRUNK[:, 0], body.TRUNK[:, 3])
    return np.arcsin(np.clip(opening(y) / wide, 0, 1) ** (1 / 0.86))


TATTERS = np.array([0.045, 0.0, -0.030, 0.012, -0.042, 0.020, -0.014, 0.030, -0.036, 0.010, -0.020, 0.032, -0.030, 0.006, 0.026, -0.034, 0.014, -0.012, 0.030, -0.040, 0.010, -0.026, 0.035])


def vest_weights(grid):
    """Chest above the belt, hip below; the hem gives way to the thighs in front."""
    y, z = grid[..., 1], grid[..., 2]
    chest = smooth(0.90, 1.24, y)
    leg = 0.55 * smooth(0.98, 0.78, y) * smooth(-0.10, 0.12, grid[..., 0]) * smooth(0.04, 0.16, abs(z))
    right = smooth(-0.10, 0.10, z)
    return {"torso": chest, "hip": (1 - chest) * (1 - leg), "legR": (1 - chest) * leg * right, "legL": (1 - chest) * leg * (1 - right)}


def vest(g, lod):
    if lod:
        n = (8, 6)[lod - 1]
        turn = np.arange(n) * 2 * np.pi / n + np.pi / n
        grid = np.array([body.trunk(turn, y, 0.02) for y in ([HEM, 1.02, 1.36, 1.56, 1.72] if lod == 1 else [HEM, 1.42, 1.70])])
        grid[-1] = np.column_stack([-0.09 + 0.18 * np.cos(turn), np.full(n, 1.72) - 0.05 * np.cos(turn), 0.20 * np.sin(turn)])
        g.add("vest", ends(grid, False), {k: np.vstack([v, v[-1:]]) for k, v in vest_weights(grid).items()})
        return
    k = np.linspace(0, 1, 23)
    ys = np.array([HEM, 0.865, 0.950, 1.050, 1.150, 1.250, 1.350, 1.450, 1.540, 1.620, 1.670, 1.705])
    rows = []
    for i, y in enumerate(ys):
        a = edge_turn(y)
        # More columns in front than on the back.
        turn = a + (2 * np.pi - 2 * a) * (k - 0.055 * np.sin(4 * np.pi * k) / 1.2)
        out = np.column_stack([np.cos(turn), np.zeros(23), np.sin(turn)])
        p = body.trunk(turn, y, 0.026)
        flare = smooth(1.02, HEM, y)
        fold = 0.007 * np.sin(5 * turn + 6 * y) + 0.006 * np.sin(9 * turn - 11 * y) + flare * (0.016 * np.sin(8 * turn + 1) + 0.010 * np.sin(13 * turn) + 0.018)
        p += out * (fold * smooth(1.72, 1.55, y))[..., None]
        # The front edges curl off the chest.
        p += out * (0.012 * (smooth(0.09, 0.0, k) + smooth(0.91, 1.0, k)))[:, None]
        if i == 0:
            p[:, 1] += TATTERS * 1.25
        rows.append(p)
    # The collar closes in on the neck and stands up behind it.
    turn = np.radians(62) + (2 * np.pi - 2 * np.radians(62)) * k
    top = np.column_stack([-0.030 + 0.185 * np.cos(turn), 1.722 + 0.022 * smooth(0.12, 0.40, k) * smooth(0.88, 0.60, k), 0.195 * np.sin(turn)])
    rows.append(top)
    grid = np.array(rows)
    middle = np.array([-0.06, 0, 0])
    sunk = lambda q, by: q + (middle - q) * [by, 0, by]
    # Turned under all round: thick cloth.
    grid = np.array([sunk(grid[0], 0.10) + [0, 0.012, 0], *grid, sunk(top, 0.16) - [0, 0.020, 0]])
    inward = np.array([[0.0, 0, 1.0]])
    grid = np.concatenate([grid[:, :1] + inward * 0.004 + [-0.030, 0, 0], grid, grid[:, -1:] - inward * 0.004 + [-0.030, 0, 0]], 1)
    g.add("vest", grid, vest_weights(grid), closed=False, away=(-0.06, 1.2, 0))
    inner = np.array([sunk(q, 0.045) for q in (grid[1], grid[2], grid[4], grid[7])])
    g.add("lining", inner, vest_weights(inner), closed=False, away=(-0.06, 1.2, 0), inside=True)
    fringe(g, grid[1, 1:-1], np.tile([0, -1.0, 0], (23, 1)), vest_weights, (-0.06, 0.9, 0), 0.034, False)
    for s in (-1, 1):
        yoke(g, s)


def fringe(g, rim, way, weights, middle, long, both=True):
    """Threads and rags hanging from a raw edge: a saw of uneven teeth in one strip."""
    at = np.linspace(0, len(rim) - 1, 2 * len(rim) - 1)
    line_ = lambda v: np.column_stack([np.interp(at, np.arange(len(rim)), v[:, k]) for k in range(3)])
    edge, down = line_(rim), line_(way)
    i = np.arange(len(at))
    size = np.where(i % 2, long * (0.35 + 0.65 * abs(np.sin(i * 2.3 + rim[0, 2] * 9))), 0.002)
    tip = edge + down * size[:, None]
    tip[1:-1] += (edge[2:] - edge[:-2]) * (0.22 * np.sin(i[1:-1] * 1.7))[:, None]
    grid = np.array([edge - down * 0.012, tip])
    for inside in (False, True)[: 1 + both]:
        g.add("fray", grid, weights(grid), closed=False, away=middle, inside=inside)


def yoke(g, s):
    """The vest over the root of the arm, ending in a frayed armhole."""
    n = 15
    rows = np.vstack([ARM[0] + [0, 0.01, -0.05, 0.056, 0.066], ARM[1] * 0.55 + ARM[0] * 0.45 + [0, 0.012, 0, 0.044, 0.046], ARM[1] * 0.55 + ARM[2] * 0.45 + [0.002, 0.004, 0, 0.020, 0.024]])
    grid = tube(rows * [1, 1, s, 1, 1], n, (1, 0, 0))
    t = np.arange(n)
    way = np.array([0.10, -0.12, s])
    way /= np.linalg.norm(way)
    grid[2] += np.multiply.outer(0.012 * np.sin(t * 2.4 + s) + 0.010 * np.sin(t * 4.1), way)
    c = grid[2].mean(0)
    lip = [c + (grid[2] - c) * 0.965 + way * 0.010, c + (grid[2] - c) * 0.86 - way * 0.020]
    grid = np.array([*grid, *lip])
    # The armhole goes with the skin right under it, also when the arm lies across a dead body.
    skin = [arm_weights(tube(ARM[i : i + 1].repeat(2, 0) * [1, 1, s, 1, 1] + [[0, 0, 0, 0, 0], [0, 0, 0.001 * s, 0, 0]], n, (1, 0, 0))[0], s) for i in (1, 2)]
    held = 1 - (0.45 * skin[0]["torso"] + 0.55 * skin[1]["torso"])
    pull = np.multiply.outer([0, 0.25, 1, 1, 1], held)
    g.add("yoke", grid, {"torso": 1 - pull, "arm" + SIDE[s]: pull})
    rag = np.r_[held, held[0]]
    edge = lambda q: np.tile(np.interp(np.linspace(0, n, q.shape[1]), np.arange(n + 1), rag), (2, 1))
    rim = np.vstack([grid[2], grid[2, :1]])
    fringe(g, rim, np.tile(way, (len(rim), 1)), lambda q: {"torso": 1 - edge(q), "arm" + SIDE[s]: edge(q)}, c - way * 0.05, 0.036, False)


def chest(g, lod):
    """Bare chest and the tank top under the open vest."""
    if lod:
        return
    ys = np.array([0.845, 0.930, 1.030, 1.130, 1.220, 1.310, 1.400, 1.490, 1.580, 1.650, 1.710])
    turn = np.radians(np.array([-74, -44, -30, -20, -11, -4, 4, 11, 20, 30, 44, 74]))
    rows = []
    for i, y in enumerate(ys):
        p = body.trunk(turn, y, -0.006)
        z = p[:, 2]
        # Two slabs of breast with a groove between them.
        p[:, 0] += smooth(1.16, 1.24, y) * smooth(1.50, 1.38, y) * (0.030 * np.exp(-(((abs(z) - 0.115) / 0.075) ** 2)) - 0.012 * np.exp(-((z / 0.022) ** 2)))
        p[:, 0] += smooth(1.15, 1.05, y) * (0.010 * np.sin(6 * turn + 9 * y) + 0.007 * np.sin(11 * turn - 7 * y))
        if i == 0:
            p[:, 1] += 0.020 * np.sin(np.arange(12) * 2.2) + 0.012 * np.cos(np.arange(12) * 4.0)
            p[:, 0] += 0.014
        # Above the collar bones it closes in to the throat.
        if y > 1.6:
            p[:, [0, 2]] *= 1 - 0.36 * smooth(1.60, 1.71, y)
        rows.append(p)
    rows = np.array([rows[0] + [-0.03, 0.01, 0], *rows])
    g.add("chest", rows, vest_weights(rows), closed=False, away=(-0.08, 1.2, 0))
    # The nape swells up inside the collar to the neck, also when the head is gone.
    a = np.arange(12) * 2 * np.pi / 12
    ring = lambda r, y, o: np.column_stack([o + r * np.cos(a), np.full(12, y), (r + 0.01) * np.sin(a)])
    g.add("neck", np.array([body.trunk(a, 1.600, -0.010), body.trunk(a, 1.670, -0.012), ring(0.170, 1.700, -0.032), ring(0.110, 1.690, 0.030)]), {"torso": np.array([1, 1, 0.92, 0.7]), "head": np.array([0, 0, 0.08, 0.3])}, away=(-0.05, 1.2, 0))


# ---------------------------------------------------------------- arms
def arm_weights(p, s):
    flat = p * [1, 1, s]
    # The top of the shoulder stays with the chest: it keeps round when the arm drops to his side.
    pull = smooth(0.12, 0.70, flat[..., 2] + 0.90 * (1.50 - flat[..., 1]))
    down = (body.ELBOW - body.SHOULDER) / np.linalg.norm(body.ELBOW - body.SHOULDER)
    bend = down + body.FORWARD
    bend /= np.linalg.norm(bend)
    fore = smooth(-0.11, 0.11, (flat - body.ELBOW) @ bend)
    grip = smooth(0.15 * REACH, 0.25 * REACH, (flat - body.ELBOW) @ body.FORWARD)
    return {"torso": 1 - pull, "arm" + SIDE[s]: pull * (1 - fore), "foreArm" + SIDE[s]: pull * fore * (1 - grip), "hand" + SIDE[s]: pull * fore * grip}


body.limb = arm_weights

def arm(g, s, lod):
    n = (13, 6, 4)[lod]
    rows = ARM if not lod else ARM[[0, 2, 5, 8, 11]] if lod == 1 else ARM[[0, 3, 8, 11]]
    if lod:
        # The root stays inside the vest.
        rows[0, 3:] *= 0.6
    grid = tube(rows * [1, 1, s, 1, 1], n, (1, 0, 0), np.pi / n if lod else 0)
    if lod:
        g.add("limb", ends(grid, False), {k: np.vstack([v, v[-1:]]) for k, v in arm_weights(grid, s).items()})
        return
    t = np.arange(n) * 2 * np.pi / n * s
    swell = {2: (0.05, 0.4), 3: (0.07, 0.9), 4: (0.08, 1.6), 5: (0.06, 2.2), 7: (0.07, 0.5), 8: (0.10, 0.8), 9: (0.10, 1.0), 10: (0.07, 1.3)}
    for i, (k, turn) in swell.items():
        # Knots of muscle: a head outside, one inside, furrows between them.
        grid[i] += (grid[i] - grid[i].mean(0)) * (k * (np.cos(2 * (t - turn)) * 0.7 + 0.6 * np.sin(3 * t + 1.3 * i)))[:, None]
    g.add("limb", grid, arm_weights(grid, s))


def hand(g, s, lod):
    if lod:
        rows = lambda q: (np.asarray(q)[1:] if len(q) > 2 else q)
        side, across = SIDE[s], body.THUMB * [1, 1, s]
        at = lambda along, beside, out: (body.WRIST + body.SIZE * (body.FORWARD * along + body.THUMB * beside + body.PALM * out)) * [1, 1, s]
        if lod == 1:
            grid = ends(tube([(*at(-0.035, 0, 0), 0.115, 0.10), (*at(0.040, 0.002, 0), 0.140, 0.078), (*at(0.100, 0, 0.034), 0.095, 0.055)], 4, across, np.pi / 4), False)
            g.add("hand", grid, {"foreArm" + side: np.array([0.7, 0, 0, 0]), "hand" + side: np.array([0.3, 1, 1, 1])})
            cone = tube([(*at(0.0, 0.020, 0.004), 0.055, 0.055), (*at(0.046, 0.078, 0.036), 0.05, 0.05)], 3, body.PALM * [1, 1, s])
            g.add("finger", np.array([cone[0], np.repeat([cone[1].mean(0)], 3, 0)]), {"hand" + side: 1})
        else:
            grid = ends(tube([(*at(-0.045, 0, 0), 0.130, 0.105), (*at(0.080, 0, 0.022), 0.125, 0.080)], 3, across, np.pi / 4), False)
            g.add("hand", grid, {"foreArm" + side: np.array([0.5, 0, 0]), "hand" + side: np.array([0.5, 1, 1])})
        return
    thick = {6: 1.10, 9: 1.12}
    plain_body.tube = lambda rows, n, *a, **k: tube(np.asarray(rows) * [1, 1, 1, thick.get(n, 1), thick.get(n, 1)], {6: 7, 9: 10}.get(n, n), *a, **k)
    before = len(g.pieces)
    plain_body.hand(g, s, lod)
    # The arm runs on to the wrist in one piece.
    g.pieces[before:] = [p for p in g.pieces[before:] if p["name"] != "fore"]


# ---------------------------------------------------------------- trousers
def leg_weights(side):
    def weights(p):
        y = p[:, :, 1]
        hip = 0.75 * smooth(0.64, 0.86, y)
        low = smooth(body.KNEE[1] + 0.13, body.KNEE[1] - 0.13, y)
        foot = 0.35 * smooth(0.32, 0.22, y)
        return {"hip": hip, "leg" + side: (1 - hip) * (1 - low), "shin" + side: (1 - hip) * low * (1 - foot), "foot" + side: (1 - hip) * low * foot}
    return weights


def leg(g, s, lod):
    side, n = SIDE[s], (13, 6, 4)[lod]
    weights = leg_weights(side)
    rows = TROUSER if not lod else TROUSER[[0, 2, 4, 9]] if lod == 1 else TROUSER[[0, 4, 9]]
    grid = tube(rows * [1, 1, s, 1, 1], n, (1, 0, 0), np.pi / n if lod else 0)
    if not lod:
        t = np.arange(n) * 2 * np.pi / n
        for i in range(1, len(grid)):
            k = 0.030 * np.sin(2 * t + 1.7 * i + 2 * s) + 0.028 * np.sin(3 * t - 2.1 * i)
            grid[i] += (grid[i] - grid[i].mean(0)) * k[:, None]
            # The heaped folds run aslant.
            grid[i, :, 1] += (0.022 * np.sin(t + 2.4 * i + s) + 0.007 * np.sin(3 * t + i)) * smooth(3, 6, i)
        grid = ends(grid, False)
        g.add("leg", grid, weights(grid))
        # A cargo pocket on the outer thigh, its flap standing off.
        turn = 1.12 + np.array([-0.46, -0.40, 0.0, 0.40, 0.46]) + 0.02 * s
        proud = np.array([0, 1, 1, 1, 0])
        bag = []
        for y, off in ((0.722, -0.012), (0.712, 0.030), (0.652, 0.040), (0.640, 0.020), (0.560, 0.030), (0.548, -0.012)):
            x, z, deep, wide = (np.interp(-y, -TROUSER[:9, 1], TROUSER[:9, k]) for k in (0, 2, 3, 4))
            lift = np.where(proud, off, -0.012)
            sag = -0.010 * np.sin(np.arange(5) * 2.1 + s) * (y in (0.652, 0.560))
            bag.append(np.column_stack([x + np.cos(turn) * (deep * 1.02 + lift), y + sag, s * (z + np.sin(turn) * (wide * 1.02 + lift))]))
        bag = np.array(bag)
        g.add("pocket", bag, weights(bag), closed=False, away=np.array([0.03, 0.64, 0.278 * s]))
    else:
        grid = np.array([*grid, grid[-1] * 0.5 + grid[-1].mean(0) * 0.5])
        g.add("leg", grid, weights(grid))
    plain_body.boot(g, s, side, lod)


def cap(g, lod):
    """No cap: the trousers' seat, which the butcher's long shirt hid."""
    if lod == 2:
        return
    n = (10, 6)[lod]
    turn = np.arange(n) * 2 * np.pi / n + (np.pi / n if lod else 0)
    c, s = np.cos(turn), np.sin(turn)
    rows = [(0.610, 0.09, 0.09), (0.670, 0.150, 0.17), (0.750, 0.215, 0.300), (0.850, 0.255, 0.352), (0.950, 0.275, 0.355)]
    if lod:
        rows = [rows[1], rows[3]]
    grid = ends(np.array([np.column_stack([-0.035 + c * a, np.full(n, y), s * b]) for y, a, b in rows]), True, False)
    y, z = grid[..., 1], grid[..., 2]
    leg, right = 0.80 * smooth(0.90, 0.62, y) * smooth(0.0, 0.16, abs(z)), z > 0
    g.add("seat", grid, {"hip": 1 - leg, "legR": leg * right, "legL": leg * ~right})


def neck(g, lod):
    """Thick and short, thrust forward under the jaw."""
    if lod == 2:
        return
    n = (12, 4)[lod]
    c, s = body.oval(n)
    rows, up = np.array([(1.46, 0.060, 0.150, 0.160), (1.54, 0.085, 0.142, 0.150), (1.61, 0.105, 0.138, 0.150), (1.685, 0.118, 0.128, 0.142), (1.74, 0.125, 0.105, 0.120)]), np.array([0, 0.25, 0.80, 1, 1])
    if lod:
        rows, up = rows[[0, -1]], up[[0, -1]]
    g.add("neck", np.array([np.column_stack([x + c * a, np.full(n, y), s * b]) for y, x, a, b in rows]), {"torso": 1 - up, "head": up})


def stub(*_):
    """Raw ends are caps of their own (raw_ends): the whole body carries none."""


# Linear colours of a raw end: dark rim, wet muscle, fat, bone, marrow.
RIM, MUSCLE, FAT, BONE, MARROW = (0.10, 0.004, 0.006), (0.22, 0.007, 0.010), (0.36, 0.05, 0.035), (0.50, 0.33, 0.17), (0.11, 0.005, 0.005)
CAPS = ["armL", "armR", "foreArmL", "foreArmR", "legL", "legR", "shinL", "shinR", "handL", "handR", "head"]


def raw_ends(lod):
    """Ragged flesh with a bone in it for every cut, shown only when that limb is gone (crowdParts.ts `folded`)."""
    down = (body.ELBOW - body.SHOULDER) / np.linalg.norm(body.ELBOW - body.SHOULDER)
    cuts = [("head", (0.050, 1.692, 0), (0.40, 1, 0), (0.140, 0.150), "torso", 0)]
    for s, side in ((-1, "L"), (1, "R")):
        cuts += [
            ("arm" + side, (-0.014, 1.465, 0.500), (0.12, -0.20, 1), (0.190, 0.180), "torso", s),
            ("foreArm" + side, body.ELBOW - down * 0.028, down, (0.158, 0.150), "arm" + side, s),
            ("hand" + side, body.ELBOW + body.FORWARD * 0.258, body.FORWARD, (0.128, 0.114), "foreArm" + side, s),
            ("leg" + side, (-0.015, 0.690, 0.215), (0.08, -1, 0.12), (0.170, 0.160), "hip", s),
            ("shin" + side, (0.060, 0.530, 0.335), (0.12, -1, 0.20), (0.176, 0.165), "leg" + side, s),
        ]
    # The export keeps one mesh for each of these; hands and shins ride with the joint above them.
    parts = {"head": [], **{part + side: [] for part in ("arm", "foreArm", "leg") for side in "LR"}}
    for i, (name, at, way, r, joint, s) in enumerate(cuts):
        ends = parts[name.replace("hand", "foreArm").replace("shin", "leg")]
        flip = np.array([1, 1, s or 1])
        at, way = np.asarray(at) * flip, np.asarray(way, float) * flip
        way /= np.linalg.norm(way)
        n = (8, 4, 3)[lod]
        a = np.arange(n) * 2 * np.pi / n
        ring = tube([(*at, *r), (*(at + way), *r)], n, np.cross(way, [0.3, 0.2, 1.0]))[0]
        if np.cross(ring[1] - ring[0], ring[2] - ring[1]) @ way < 0:
            ring = ring[::-1]
        ragged = 1 + 0.06 * np.sin(a * 3 + i) + 0.05 * np.sin(a * 4 + 2 * i)
        layer = lambda k, up, wild=0.0: ((at + (ring - at) * (k * (1 + (ragged - 1) * wild))[:, None]) + np.multiply.outer(up + 0.016 * wild * np.sin(a * 4 + i), way)) * SCALE
        shared = dict(code=11 + CAPS.index(name), joints={joint: 1})
        if lod:
            ends.append(dict(shared, rings=[layer(1.0, 0.0).tolist()], colors=[[MUSCLE]]))
            continue
        # Torn skin round wet flesh, the bone stands out of it.
        ends.append(dict(shared, rings=[layer(0.97, -0.080).tolist(), layer(1.03, 0.004, 1.0).tolist(), layer(0.0, 0.026)[:1].tolist()], colors=[[RIM], [RIM, FAT], [MUSCLE]]))
        bone = lambda k, up: ((at + (ring[::2] - at) * k + way * up) * SCALE).tolist()
        ends.append(dict(shared, rings=[bone(0.27, 0.004), bone(0.24, 0.050)], colors=[[FAT], [BONE, BONE, BONE, MARROW]]))
    return parts


def strap(g, s):
    pass


plain_body.BOOT, plain_body.FOOT, plain_body.SIZE = body.BOOT, body.FOOT, 2.75
body.head, body.shirt, body.apron, body.sleeve, body.hand, body.leg, body.cap = head, vest, chest, arm, hand, leg, cap
body.strap, body.collar, body.neck, body.stub, body.far_stubs = strap, lambda g: None, neck, stub, stub

# ---------------------------------------------------------------- paint
ORANGE, CREAM, PURPLE, OLIVE = (0.600, 0.250, 0.080), (0.600, 0.550, 0.440), (0.330, 0.255, 0.330), (0.270, 0.228, 0.155)
kit.STAMPS = {"splash": (350, 1000, 440, 1100), "run": (440, 890, 480, 1010), "low": (640, 1190, 710, 1250), "drip": (240, 330, 300, 440), "fore": (200, 520, 270, 580), "arm": (400, 880, 478, 940)}
_NEAR = [
    ((0, 0.300), (625, 178)), ((0, 0.260), (632, 205)), ((0, 0.235), (638, 226)), ((0, 0.215), (641, 240)), ((0, 0.195), (646, 256)), ((0, 0.178), (645, 270)), ((0, 0.165), (645, 281)), ((0, 0.154), (645, 289)),
    ((0, 0.103), (644, 325)), ((0, 0.053), (643, 357)), ((0, 0.040), (643, 369)), ((0, 0.003), (640, 396)),
    ((0.050, 0.222), (587, 237)), ((0.076, 0.226), (563, 233)), ((0.026, 0.217), (612, 241)), ((0.050, 0.236), (587, 226)), ((0.050, 0.208), (587, 248)), ((0.050, 0.258), (580, 210)), ((0.090, 0.262), (545, 206)), ((0.050, 0.288), (572, 188)),
    ((0.027, 0.182), (620, 265)), ((0.062, 0.103), (603, 326)), ((0.042, 0.146), (614, 299)), ((0.042, 0.060), (613, 351)), ((0.085, 0.172), (562, 276)), ((0.090, 0.103), (561, 330)), ((0.085, 0.050), (572, 370)), ((0.050, 0.012), (608, 389)),
    ((0.116, 0.220), (529, 241)), ((0.122, 0.165), (529, 290)), ((0.118, 0.100), (532, 335)), ((0.105, 0.050), (547, 364)),
]
# Vest and tank top: place across (his right positive) and height.
VEST = [
    ((0.47, 1.44), (398, 440)), ((0.30, 1.44), (470, 436)), ((0.178, 1.45), (528, 436)), ((0.40, 1.60), (330, 220)), ((0.30, 1.62), (402, 215)), ((0.180, 1.60), (486, 300)), ((0.165, 1.71), (462, 200)),
    ((0.44, 1.31), (404, 524)), ((0.30, 1.31), (480, 522)), ((0.155, 1.32), (553, 518)), ((0.41, 1.12), (412, 628)), ((0.25, 1.12), (485, 630)), ((0.095, 1.10), (562, 622)),
    ((0.385, 0.98), (404, 702)), ((0.25, 0.98), (470, 706)), ((0.105, 0.96), (540, 700)), ((0.36, 0.80), (400, 738)), ((0.150, 0.79), (488, 772)),
    ((0, 1.60), (606, 408)), ((0, 1.45), (616, 452)), ((0, 1.31), (616, 530)), ((0, 1.12), (598, 632)), ((0, 0.96), (580, 708)), ((0, 0.82), (560, 770)),
    ((-0.180, 1.60), (690, 250)), ((-0.165, 1.71), (650, 135)), ((-0.178, 1.45), (704, 430)), ((-0.30, 1.44), (755, 425)), ((-0.47, 1.44), (815, 410)), ((-0.30, 1.62), (735, 180)),
    ((-0.155, 1.32), (706, 520)), ((-0.30, 1.31), (752, 505)), ((-0.44, 1.31), (800, 480)), ((-0.095, 1.10), (658, 636)), ((-0.25, 1.12), (710, 615)), ((-0.41, 1.12), (757, 588)),
    ((-0.105, 0.96), (640, 720)), ((-0.25, 0.98), (684, 690)), ((-0.385, 0.98), (718, 670)), ((-0.150, 0.79), (633, 782)), ((-0.36, 0.80), (702, 722)),
]
RIGHT, OUT = np.array([1, 1, -1.0]), np.array([0.846, 0.12, 0.520])


def picture(target, pairs, at, gain):
    return paint.picture(target[:, :, :3], pairs, at, gain)


def cutout(target, wide=7):
    """Where the picture shows the figure itself: neither the blue room, nor its orange rim of light or the vest."""
    r, g, b = target[:, :, :3].transpose(2, 0, 1)
    off = (b > r + 0.004) | ((r > 0.42) & (r > 2.6 * b))
    return 1 - np.clip(1.4 * gaussian_filter(maximum_filter(gaussian_filter(off.astype(float), 1.5) > 0.4, wide).astype(float), wide / 2.4), 0, 1)


def project(c, target, q, n, a3, b3, a2, b2, view, wide=1.0, gain=1.0, reach=(-0.1, 1.1), least=0.30):
    """Lay the picture on a limb: its axis a3-b3 is seen from `view` as the line a2-b2. Only faces turned to the view take it."""
    a3, b3, a2, b2 = (np.asarray(v, float) for v in (a3, b3, a2, b2))
    u, long = b3 - a3, np.linalg.norm(b3 - a3)
    u /= long
    v = np.asarray(view, float) - u * np.dot(view, u)
    v /= np.linalg.norm(v)
    w = np.cross(v, u)
    t, o = (q - a3) @ u / long, (q - a3) @ w
    way = b2 - a2
    beside = np.array([way[1], -way[0]]) / long * wide
    xy = a2 + np.multiply.outer(t, way) + np.multiply.outer(o, beside)
    share = smooth(least, least + 0.30, n @ v) * smooth(reach[0], reach[0] + 0.12, t) * smooth(reach[1], reach[1] - 0.12, t)
    pick = share > 0
    seen = kit.sample(target, xy[pick, 0] - 0.5, xy[pick, 1] - 0.5)
    share[pick] *= seen[:, 3]
    seen = paint.tone(seen[:, :3], gain)
    c[pick] += (seen - c[pick]) * share[pick][:, None]
    return share


def skin(q, seed):
    """Bruised hide: purple over sallow green, veined, torn red."""
    c = np.tile([0.440, 0.300, 0.285], (len(q), 1)) * (1 + 0.30 * rough(q, 11, seed) + 0.08 * noise(q, 90, seed + 1))[:, None]
    mix(c, [0.460, 0.445, 0.345], smooth(0.02, 0.34, rough(q, 6, seed + 2)) * 0.70)
    mix(c, [0.265, 0.155, 0.180], smooth(-0.06, 0.32, rough(q, 8, seed + 3)) * 0.70)
    mix(c, [0.620, 0.400, 0.375], smooth(0.10, 0.40, rough(q, 13, seed + 4)) * 0.60)
    mix(c, [0.200, 0.080, 0.090], line(rough(q * [1, 0.6, 1], 12, seed + 5), 0.030) * smooth(-0.05, 0.25, noise(q, 6, seed + 6)) * 0.40)
    mix(c, [0.400, 0.090, 0.085], smooth(0.24, 0.40, rough(q * [1, 0.5, 1], 11, seed + 7)) * 0.60)
    return c


def hi_vis(q, x, y, seed):
    c = paint.cloth(q, x, y, ORANGE, seed)
    mix(c, [0.740, 0.310, 0.110], smooth(0.05, 0.40, rough(q, 9, seed + 2)) * 0.6)
    mix(c, [0.340, 0.130, 0.065], smooth(0.02, 0.36, rough(q, 7, seed + 3)) * 0.75)
    mix(c, [0.330, 0.120, 0.070], smooth(0.30, 0.36, noise(q, 55, seed + 4)) * 0.7)
    mix(c, [0.420, 0.090, 0.065], smooth(0.24, 0.38, rough(q * [1, 0.5, 1], 9, seed + 5)) * 0.65)
    return c


def reflect(c, q, d, half, seed):
    """A worn reflective band, `d` off its middle."""
    band = smooth(half + 0.004, half - 0.002, abs(d) + 0.006 * noise(q, 30, seed))
    tape = np.tile(CREAM, (len(q), 1)) * (1 + 0.30 * rough(q, 14, seed + 1))[:, None]
    mix(tape, [0.480, 0.390, 0.290], smooth(0.04, 0.36, rough(q, 11, seed + 2)) * 0.75)
    mix(tape, [0.340, 0.230, 0.170], smooth(0.27, 0.33, noise(q, 60, seed + 3)) * 0.7)
    c += (tape - c) * (band * (1 - 0.8 * smooth(0.24, 0.32, rough(q, 10, seed + 4))))[:, None]
    mix(c, [0.250, 0.100, 0.060], line(abs(d) - half - 0.003, 0.004) * 0.6)


def even(target, soft=26, keep=0.30, level=0.235):
    """The picture without its lamps: cloth keeps its folds and dirt but not the wet shine."""
    rgb = target[:, :, :3]
    light = rgb @ [0.3, 0.59, 0.11]
    broad = gaussian_filter(light, soft) + 0.02
    flat = np.minimum(light / broad, 1.22) / np.maximum(light / broad, 1e-3)
    out = target.copy()
    out[:, :, :3] = rgb * (flat * (level / broad) ** (1 - keep))[:, :, None]
    return np.clip(out, 0, 1)


def paint_vest(s, target):
    # His thumb lies on the vest in the picture: the cloth above it covers it.
    target = target.copy()
    target[578:668, 372:456] = target[488:578, 372:456]
    p, k, (x, y) = s.p, s.kind, s.metres.T
    m = np.isin(k, ("vest", "yoke"))
    q, n = p[m], s.n[m]
    yoked = k[m] == "yoke"
    h, z = q[:, 1], abs(q[:, 2])
    a = np.arctan2(q[:, 2], q[:, 0] + 0.06)
    ahead = q[:, 0] > -0.06
    c = hi_vis(q, a * 0.4, h, 1)
    crease(c, np.sin(a * 11 + 7 * h * np.sign(q[:, 2]) + 4 * noise(q, 4, 3)) * smooth(1.60, 1.40, h), 0.24, 0.10)
    crease(c, np.sin(h * 40 + 3 * np.sin(a * 2) + 5 * noise(q, 5, 4)) * smooth(1.25, 1.05, h), 0.20, 0.08)
    # Two bands over each shoulder down to the hem, one round the waist.
    reflect(c, q, np.where(yoked, 9, z - np.interp(h, [0.8, 1.2, 1.45, 1.72], [0.245, 0.265, 0.250, 0.195])), 0.027, 11)
    reflect(c, q, np.where(yoked | (h < 1.10), 9, z - np.interp(h, [1.1, 1.45, 1.72], [0.180, 0.225, 0.165])), 0.013, 15)
    reflect(c, q, np.where(yoked, 9, h - 1.02), 0.026, 19)
    thread(c, np.where(yoked, 1, h - 1.31), a * 0.4, dark=(0.28, 0.10, 0.05), light=(0.80, 0.50, 0.28))
    thread(c, np.where(yoked | ahead, 1, q[:, 2]), h, dark=(0.28, 0.10, 0.05), light=(0.80, 0.50, 0.28))
    # Holes with charred, frayed rims.
    for at, size, way in (((0.27, 0.93), 0.050, 1), ((-0.20, 1.18), 0.055, 0), ((0.16, 0.95), 0.045, 0), ((-0.33, 1.42), 0.040, 0), ((0.26, 1.45), 0.034, 0)):
        r = np.hypot(q[:, 2] - at[0], (h - at[1]) * 0.8) / size + 1.3 * noise(q, 24, 23) + 0.7 * noise(q, 62, 24)
        r = np.where((ahead == bool(way)) & ~yoked, r, 9)
        mix(c, [0.780, 0.480, 0.260], line(r - 1.12, 0.12) * smooth(-0.2, 0.2, noise(q, 110, 25)) * 0.6)
        mix(c, [0.200, 0.070, 0.065], smooth(1.02, 0.86, r) * 0.95)
        mix(c, [0.400, 0.110, 0.095], smooth(0.75, 0.30, r) * 0.6)
    # What the picture shows of the front.
    seen = smooth(0.20, 0.46, n[:, 0]) * ahead * smooth(0.45, 0.36, z) * ~yoked * smooth(1.70, 1.62, h)
    # Where a raised arm lifts the armhole through the cloth, both are plain orange.
    seen *= 1 - smooth(1.44, 1.54, h) * smooth(0.275, 0.305, z)
    front = picture(target, VEST, np.column_stack([q[:, 2], np.clip(h, 0.795, 1.71)]), 1.14)
    # The dark ground beside the hem and the skin beside the edge are no cloth.
    cloth = smooth(-0.02, 0.05, front[:, 0] - front[:, 2]) * smooth(-0.014, 0.012, z - opening(h))
    # Low on his left the picture is all shadow and rim light: painted cloth there.
    seen = seen * (1 - smooth(-0.02, -0.06, q[:, 2]) * smooth(1.16, 1.08, h))
    c += (front - c) * (seen * cloth)[:, None]
    # A brass zip slants across each front.
    zip_ = np.where(ahead & ~yoked & (z < 0.36), h - 1.085 + 0.22 * (z - 0.10), 1)
    mix(c, [0.130, 0.060, 0.040], smooth(0.0115, 0.0085, abs(zip_)) * 0.95)
    mix(c, [0.640, 0.500, 0.300], smooth(0.0062, 0.0042, abs(zip_)) * smooth(-0.1, 0.4, np.sin(z * 620)) * 0.9)
    across, along = s.grid[m].T
    rim = np.where(yoked, (0.80 - along) * 0.16, np.minimum(np.minimum(across, 1 - across) * x[m].max(), 9))
    thread(c, np.where(rim > 0, rim - 0.030, 1), np.where(yoked, a, h), dark=(0.28, 0.10, 0.05), light=(0.80, 0.50, 0.28))
    # Edges worn grey, dirty where they fray.
    mix(c, [0.340, 0.270, 0.220], smooth(0.014, 0.0, rim + 0.012 * noise(q, 70, 31)) * 0.85)
    low = h - HEM + 0.012 * noise(q, 50, 32)
    mix(c, [0.300, 0.150, 0.090], np.where(yoked, 0, smooth(0.030, -0.030, low)) * 0.6)
    c *= (1 - 0.55 * np.where(yoked, smooth(0.84, 0.95, along), 0))[:, None]
    s.colour[m] = c

    m = k == "fray"
    across, along = s.grid[m].T
    s.colour[m] = np.array([0.46, 0.27, 0.15]) * (0.75 + 0.35 * np.sin(across * 90) ** 2 - 0.25 * along)[:, None]

    m = k == "lining"
    s.colour[m] = np.array([0.26, 0.12, 0.07]) * (1 + 0.5 * rough(p[m], 14, 41))[:, None]

    m = k == "chest"
    q = p[m]
    h, z = q[:, 1], q[:, 2]
    c = skin(q, 51) * [1.02, 1.06, 1.0]
    mix(c, [0.540, 0.560, 0.420], smooth(1.36, 1.50, h) * 0.6)
    c *= (1 - 0.40 * line(z, 0.020) * smooth(1.20, 1.26, h) * smooth(1.46, 1.40, h))[:, None]
    # The tank top hangs from under the breast.
    neckline = 1.275 + 0.55 * np.maximum(abs(z) - 0.05, 0) + 0.020 * noise(q, 22, 55)
    top = paint.cloth(q, z, h, PURPLE, 52)
    mix(top, [0.450, 0.350, 0.420], smooth(0.05, 0.38, rough(q, 9, 53)) * 0.6)
    mix(top, [0.200, 0.120, 0.150], smooth(0.08, 0.38, rough(q, 7, 54)) * 0.6)
    crease(top, np.sin(z * 50 + h * 26 + 5 * noise(q, 5, 56)), 0.26, 0.12)
    c += (top - c) * smooth(0.004, -0.004, h - neckline)[:, None]
    c *= (1 - 0.35 * line(h - neckline, 0.008))[:, None]
    front = picture(target, VEST, np.column_stack([z, np.clip(h, 0.84, 1.56)]), 1.12)
    c += (front - c) * (smooth(0.0, 0.020, opening(h) - 0.004 - abs(z)) * smooth(1.58, 1.52, h) * smooth(0.835, 0.86, h))[:, None]
    # In the shade of the vest and the chin.
    c *= (1 - 0.45 * smooth(-0.030, 0.020, abs(z) - opening(h)) - 0.35 * smooth(1.50, 1.62, h))[:, None]
    s.colour[m] = c


def paint_arms(s, target):
    p, k = s.p, s.kind
    side = np.where(p[:, 2] > 0, 1.0, -1.0)
    flip = np.column_stack([np.ones((len(p), 2)), side])
    m = np.isin(k, ("limb", "hand", "finger"))
    q, n, along, kind = p[m] * flip[m], s.n[m] * flip[m], s.grid[m, 1], k[m]
    left = side[m] < 0
    world = q + np.where(left, 0.37, 0)[:, None]
    c = skin(world, 101)
    limb, finger, palm = kind == "limb", kind == "finger", kind == "hand"
    ahead = (q - body.ELBOW) @ body.FORWARD
    # Sallow green towards the hands.
    green = paint.green_skin(world, 105) * [1.0, 0.95, 0.95]
    c += (green - c) * (np.where(limb, 0.60 * smooth(0.02, 0.22, ahead), 0.62))[:, None]
    seen = np.zeros(len(q))
    pick = limb
    upper = pick & (ahead < 0.05)
    low = pick & (ahead > -0.12)
    grab = c[upper]
    seen[upper] = project(grab, target, q[upper], n[upper], body.SHOULDER, body.ELBOW, (325, 300), (222, 520), (0.70, 0.40, 0.60), 0.78, 1.10, (-0.45, 1.05), 0.22)
    c[upper] = grab
    grab = c[low]
    seen[low] = np.maximum(seen[low], project(grab, target, q[low], n[low], body.ELBOW, body.WRIST, (218, 535), (256, 692), (0.25, 0.60, 0.75), 0.80, 0.94, (0.0, 1.1), 0.50))
    c[low] = grab
    # Veins stand out along the forearm and over the shoulder, a light ridge beside each.
    around = np.arctan2(*(np.cross(q - body.ELBOW, body.FORWARD)[:, [1, 2]].T))
    course = np.column_stack([around * 0.16, ahead * 0.42, np.where(left, 3.0, 0.0)])
    vein = rough(course, 11, 151) + 0.10 * noise(world, 24, 152)
    show = limb * smooth(-0.10, 0.10, ahead) * smooth(-0.25, 0.20, noise(world, 6, 153))
    mix(c, [0.250, 0.170, 0.210], line(vein, 0.022) * show * 0.55)
    mix(c, [0.620, 0.500, 0.420], line(vein - 0.045, 0.024) * show * 0.35)
    # Skin split at the elbow, over the shoulder and down the forearm.
    for at, size, tilt in (((0.060, 1.330, 0.850), 0.066, 0.5), ((-0.060, 1.630, 0.580), 0.062, 0.3)):
        d = q - at
        d[:, 1] += tilt * d[:, 0]
        gash = np.linalg.norm(d * [0.8, 1.9, 0.8], axis=1) / size + 0.95 * noise(q, 24, 154) + 0.60 * noise(q, 60, 155)
        gash = np.where(limb, gash, 9)
        mix(c, [0.620, 0.400, 0.350], line(gash - 1.14, 0.12) * 0.55)
        mix(c, [0.300, 0.035, 0.035], smooth(1.04, 0.90, gash) * 0.95)
        mix(c, [0.500, 0.110, 0.090], smooth(0.62, 0.20, gash) * smooth(-0.2, 0.3, noise(q, 70, 156)) * 0.8)
        mix(c, [0.120, 0.015, 0.020], line(gash - 0.92, 0.09) * 0.7)
    # Furrows between the muscles, where the picture does not reach.
    crease(c, np.sin(along * 26 + 3 * np.sin(s.grid[m, 0] * 12) + 4 * noise(world, 5, 108)) * limb * (1 - seen), 0.18, 0.10)
    c *= (1 - 0.40 * limb * smooth(0.20, 0.06, along))[:, None]
    # Hands: tendons, red knuckles, dirty nails.
    way = (q - body.WRIST) @ body.THUMB
    up = -(n @ body.PALM)
    cords = np.sin(way * 118 + 3 * noise(q, 7, 132)) * palm * smooth(0.0, 0.5, up)
    mix(c, [0.640, 0.610, 0.460], smooth(0.4, 1.0, cords) * 0.35)
    mix(c, [0.330, 0.270, 0.210], smooth(-0.1, -0.9, cords) * 0.60)
    red = np.maximum(palm * smooth(0.45, 0.80, along), finger * (0.35 + 0.65 * smooth(-0.1, 0.3, noise(world, 15, 133))))
    mix(c, [0.560, 0.215, 0.190], red * smooth(-0.35, 0.15, noise(world, 26, 136)) * 0.75)
    # Bruises and split skin over the back of the hand.
    worn = palm | finger
    mix(c, [0.330, 0.170, 0.195], worn * smooth(0.02, 0.30, noise(world, 13, 140)) * 0.60)
    mix(c, [0.230, 0.090, 0.090], worn * line(rough(world, 17, 141), 0.022) * smooth(-0.1, 0.3, up) * 0.70)
    mix(c, [0.440, 0.090, 0.080], palm * smooth(0.12, 0.30, noise(world, 19, 142)) * smooth(0.0, 0.5, up) * 0.65)
    for at in (0.36, 0.60):
        mix(c, [0.260, 0.080, 0.070], finger * line(along - at + 0.09 * noise(q, 30, 135), 0.020) * smooth(0.0, 0.5, up) * smooth(-0.35, 0.1, noise(q, 45, 138)) * 0.80)
        # Wrinkled hide on both sides of the joint.
        for off in (-0.045, 0.040, 0.075):
            mix(c, [0.300, 0.130, 0.110], finger * line(along - at - off + 0.05 * noise(q, 40, 139), 0.010) * smooth(0.1, 0.6, up) * 0.55)
        mix(c, [0.700, 0.390, 0.320], finger * smooth(0.10, 0.0, abs(along - at - 0.06)) * smooth(0.0, 0.8, up) * 0.35)
    c *= (1 - 0.40 * finger * smooth(0.16, 0.0, along) - 0.30 * smooth(0.1, -0.7, up) * (palm | finger))[:, None]
    across, crown = s.grid[m, 0], np.full(len(q), 9.0)
    nail = n @ (body.FORWARD - 0.25 * body.PALM)
    for number in np.unique(s.number[m][finger]):
        t = s.number[m] == number
        tip = t & (along > 0.6) & (along < 0.9)
        best = across[tip][np.argsort(-nail[tip])[: max(20, tip.sum() // 12)]]
        middle = np.angle(np.exp(2j * np.pi * best).mean()) / (2 * np.pi)
        crown[t] = np.hypot(abs((across[t] - middle + 0.5) % 1 - 0.5) / 0.120, (along[t] - 0.79) / 0.085)
    mix(c, [0.220, 0.070, 0.060], smooth(1.22, 1.02, crown) * 0.6)
    mix(c, [0.660, 0.560, 0.440], smooth(1.0, 0.85, crown) * 0.9)
    s.colour[m] = c


def paint_legs(s, target):
    boots, target = even(target, 40, 0.35), even(target)
    paint.paint_legs(s, target[:, :, :3])
    p, k = s.p, s.kind
    for s_ in (1, -1):
        m = np.isin(k, ("leg", "pocket")) & (np.sign(p[:, 2]) == s_)
        q, n, bag = p[m], s.n[m], k[m] == "pocket"
        h, (across, along) = q[:, 1], s.grid[m].T
        a = np.arctan2(q[:, 2] * s_ - np.interp(-h, -TROUSER[:10, 1], TROUSER[:10, 2]), q[:, 0] - 0.03)
        c = paint.cloth(q, a * 0.2, h, OLIVE, 141 + s_)
        mix(c, [0.420, 0.375, 0.270], smooth(0.05, 0.42, rough(q, 9, 147)) * 0.55)
        mix(c, [0.215, 0.155, 0.110], np.clip(smooth(0.05, 0.40, rough(q, 6, 148)) * 0.6 + smooth(0.55, 0.30, h) * 0.30, 0, 0.7))
        crease(c, np.sin(h * 80 + 2.6 * np.sin(a * 2 + 1) + 7 * noise(q, 6, 142)) * smooth(0.56, 0.42, h), 0.30, 0.14)
        crease(c, np.sin(a * 8 + h * 16 + 5 * noise(q, 4, 143)) * smooth(0.40, 0.55, h), 0.20, 0.10)
        thread(c, np.where(~bag & (abs(a - 1.5) < 0.4), (a - 1.5) * 0.19, 1), h, dark=(0.17, 0.14, 0.09), light=(0.62, 0.52, 0.34))
        mix(c, [0.270, 0.085, 0.070], smooth(0.10, 0.34, rough(q, 10, 144)) * 0.60)
        for at, high, size in ((2.6, 0.62, 0.050), (-2.4, 0.42, 0.040), (1.2, 0.36, 0.034)):
            r = np.hypot(np.angle(np.exp(1j * (a - at))) * 0.20, (h - high) * 0.75) / size + 1.5 * noise(q, 24, 152) + 0.7 * noise(q, 62, 153)
            r = np.where(bag, 9, r)
            mix(c, [0.460, 0.400, 0.300], line(r - 1.12, 0.13) * smooth(-0.2, 0.2, noise(q, 110, 154)) * 0.6)
            mix(c, [0.340, 0.075, 0.070], smooth(1.02, 0.88, r) * 0.95)
            mix(c, [0.120, 0.035, 0.035], smooth(0.50, 1.0, r) * smooth(1.06, 0.98, r) * 0.7)
        # The picture's own front of each leg.
        hip, knee, ankle = (np.array(v) * [1, 1, s_] for v in ((0.0, 0.860, 0.200), (0.075, 0.500, 0.350), (0.005, 0.200, 0.404)))
        bent = smooth(0.46, 0.54, h)
        up, down = c.copy(), c.copy()
        spots = ((400, 772), (398, 1010), (277, 1195)) if s_ > 0 else ((615, 800), (603, 985), (542, 1150))
        free = ~bag
        for sheet, at in ((up, (0, 1)), (down, (1, 2))):
            joints = (hip, knee, ankle)
            grab = sheet[free]
            project(grab, target, q[free], n[free], joints[at[0]], joints[at[1]], spots[at[0]], spots[at[1]], (0.85, 0.05, 0.50), 0.92, (1.06 if s_ > 0 else 1.10), (-0.2, 1.2) if at[0] == 0 else (-0.4, 1.02), 0.16)
            sheet[free] = grab
        c = down + (up - down) * bent[:, None]
        c *= (1 - 0.30 * smooth(0.80, 0.88, h) - 0.75 * smooth(-0.7, -0.95, n[:, 1]) * (h < 0.27))[:, None]
        edge = np.where(bag, np.minimum(np.minimum(across, 1 - across) * 0.25, np.minimum(along, 1 - along) * 0.20), 1)
        thread(c, edge - 0.034, h + a * 0.2, dark=(0.17, 0.14, 0.09), light=(0.62, 0.52, 0.34))
        c *= (1 - 0.45 * smooth(0.022, 0.008, edge))[:, None]
        s.colour[m] = c
    m = k == "seat"
    q = p[m]
    a = np.arctan2(q[:, 2], q[:, 0])
    c = paint.cloth(q, a * 0.4, q[:, 1], OLIVE, 146)
    mix(c, [0.215, 0.155, 0.110], smooth(0.05, 0.42, rough(q, 6, 149)) * 0.6)
    crease(c, np.sin(a * 13 + 5 * noise(q, 4, 143)), 0.22, 0.08)
    thread(c, np.where(q[:, 0] < 0, q[:, 2], 1), q[:, 1], dark=(0.17, 0.14, 0.09), light=(0.62, 0.52, 0.34))
    s.colour[m] = c
    m = np.isin(k, ("boot", "sole"))
    q, n = p[m], s.n[m]
    c = s.colour[m]
    grey = (c @ [0.3, 0.59, 0.11])[:, None]
    c = (grey + (c - grey) * 0.42) * [1.02, 0.92, 0.86]
    for s_ in (1, -1):
        # The right boot faces the picture; the left mirrors it.
        mine, flip = q[:, 2] * s_ > 0, np.array([1, 1, s_])
        foot = np.array([0.070, 0, 0.424])
        grab = c[mine]
        project(grab, boots, q[mine] * flip, n[mine] * flip, foot, foot + [0, 0.30, 0], (277, 1338), (277, 1155), (0.98, 0, 0.18), 1.0, 1.10, (-0.2, 1.0), 0.0)
        c[mine] = c[mine] * 0.45 + np.minimum(grab, [0.40, 0.31, 0.26]) * 0.55
    # A stitched toe cap, laces over the instep, scuffs and old blood on the toes.
    side = np.where(q[:, 2] > 0, 1.0, -1.0)
    d = q * np.column_stack([np.ones((len(q), 2)), side]) - body.FOOT
    along, beside, y = d[:, 0] * np.cos(0.12) + d[:, 2] * np.sin(0.12), d[:, 2] * np.cos(0.12) - d[:, 0] * np.sin(0.12), q[:, 1]
    leather = k[m] == "boot"
    seam = np.where(leather, along - 0.205 + 1.6 * beside**2, 1)
    mix(c, [0.110, 0.065, 0.050], line(seam, 0.007) * 0.8)
    thread(c, seam - 0.014, beside, dark=(0.15, 0.09, 0.07), light=(0.50, 0.40, 0.30))
    tongue = leather * smooth(0.062, 0.050, abs(beside)) * smooth(0.185, 0.170, along) * smooth(0.2, 0.4, n[:, 1])
    mix(c, [0.150, 0.095, 0.075], tongue * 0.6)
    mix(c, [0.400, 0.310, 0.230], tongue * smooth(0.55, 0.80, np.sin((along + 0.35 * abs(beside)) * 190)) * 0.85)
    mix(c, [0.430, 0.330, 0.270], leather * smooth(0.12, 0.30, rough(q, 16, 161)) * smooth(0.10, 0.26, along) * 0.55)
    mix(c, [0.270, 0.075, 0.060], leather * smooth(0.10, 0.30, rough(q, 9, 162)) * smooth(0.12, 0.24, along) * 0.55)
    s.colour[m] = c


def paint_face(u, target, fine):
    """The picture's near half on both sides, bruised skin where it cannot see."""
    z, h = abs(u[:, 2]), u[:, 1]
    c = picture(target, _NEAR, np.column_stack([np.minimum(z, 0.117), np.clip(h, 0.006, 0.286)]), 1.26)
    plain = skin(u * 1.6, 191) * 0.98
    mix(plain, [0.500, 0.500, 0.370], smooth(0.18, 0.08, h) * 0.55)
    away = np.maximum(smooth(0.100, 0.120, z + 0.010 * noise(u, 40, 194)), smooth(0.030, 0.0, u[:, 0]))
    away = np.maximum(away, np.maximum(smooth(0.040, 0.020, h), smooth(0.276, 0.290, h)))
    c += (plain - c) * away[:, None]
    front = u[:, 0] > 0.0
    ring = mouth(z / MOUTH[1], (h - MOUTH[0]) / MOUTH[2])
    # The picture's few long teeth give way to a tongue in a dark throat and two full rows.
    side, up = u[:, 2] / MOUTH[1], (h - MOUTH[0]) / MOUTH[2]
    within = smooth(0.96, 0.86, ring) * front
    mix(c, [0.105, 0.022, 0.026], within)
    tongue = np.hypot(side / 0.60, (up + 0.50) / 0.40)
    mix(c, [0.430, 0.120, 0.120], smooth(1.0, 0.75, tongue) * within * (1 - 0.35 * line(side, 0.10)))
    rim = (1 - np.minimum(abs(side), 0.999) ** 2.8) ** (1 / 2.8)
    for way, count, long in ((1, 8, 0.36), (-1, 9, 0.30)):
        deep = rim * 0.93 - way * up  # below the edge of the gum
        place = (side * 0.5 + 0.5) * count + 0.12 * np.sin(side * 7 + way)
        cell, off = np.floor(place), place % 1 - 0.5
        size = long * (1 + 0.16 * np.sin(cell * 2.7 + way)) * (0.72 + 0.28 * rim)
        row = within * (way * up > -0.05) * (abs(side) < 0.93)
        mix(c, [0.420, 0.130, 0.130], smooth(0.13, 0.08, deep) * row * 0.9)
        shape = (abs(off) / 0.45) ** 4 + (np.maximum(deep - 0.10, 0) / size) ** 4
        tooth = smooth(1.12, 0.88, shape) * smooth(0.06, 0.10, deep) * row
        ivory = np.multiply.outer(1.0 - 0.28 * smooth(0.25, 0.05, deep) - 0.12 * (cell % 3 == 1), [0.760, 0.680, 0.500])
        c += (ivory - c) * (tooth * 0.97)[:, None]
    # Deepen the throat: the game's light reaches further in than the picture's.
    dark = smooth(0.30, 0.12, c.max(1)) * smooth(1.0, 0.9, ring) * front
    mix(c, [0.055, 0.012, 0.014], dark * 0.6)
    slant = h - EYE[0] - 0.14 * (z - EYE[1])
    mix(c, [0.110, 0.030, 0.035], smooth(1.35, 1.0, np.hypot((z - EYE[1]) / 0.028, slant / 0.0140)) * front * 0.75)
    mix(c, [0.98, 0.08, 0.04], smooth(1.0, 0.8, np.hypot((z - EYE[1]) / 0.0235, slant / 0.0096)) * front)
    # Dark roots under the fringe.
    mix(c, [0.190, 0.120, 0.085], smooth(0.268, 0.280, h + 0.006 * noise(u, 60, 197)))
    # The brows are drawn down to the nose.
    brow = (h - 0.250 - 0.26 * (z - 0.045)) / 0.0080
    mix(c, [0.150, 0.085, 0.070], np.exp(-(brow**2)) * smooth(0.012, 0.024, z) * smooth(0.092, 0.074, z) * (0.55 + noise(u * [1, 0.3, 1], 150, 198)) * front * 0.8)
    return c


def paint_head(s, target):
    p, k = s.p, s.kind
    u = body.upright(p)
    m = k == "head"
    s.colour[m] = paint_face(u[m], target, True)
    m = k == "ear"
    q = u[m]
    c = skin(q * 1.6, 201)
    r = np.hypot((q[:, 0] + 0.020) / 0.019, (q[:, 1] - 0.203) / 0.029)
    mix(c, [0.560, 0.300, 0.250], smooth(1.0, 1.5, r) * 0.45)
    mix(c, [0.230, 0.075, 0.070], smooth(1.10, 0.75, r) * 0.9)
    s.colour[m] = c
    m = np.isin(k, ("lock", "scalp"))
    across = s.metres[m, 0]
    lock, t = k[m] == "lock", s.grid[m, 1]
    around = np.where(lock, s.grid[m, 0] * 12, across * 30)
    strand = np.clip(2.6 * rough(np.column_stack([around + 0.8 * np.sin(t * 4), t * 0.9, s.number[m] * 3.7]), 1.0, 221), -1, 1)
    c = np.tile([0.430, 0.325, 0.235], (m.sum(), 1))
    mix(c, [0.680, 0.540, 0.400], smooth(0.05, 0.9, strand) * 0.75)
    mix(c, [0.200, 0.135, 0.095], smooth(0.0, -0.8, strand) * 0.7)
    fine = np.sin(around * 8 + 3 * np.sin(t * 3 + s.number[m]) + 5 * strand)
    mix(c, [0.155, 0.100, 0.070], smooth(0.45, 0.95, fine) * 0.55)
    mix(c, [0.720, 0.570, 0.400], smooth(-0.6, -1.0, fine) * 0.40)
    c *= np.where(lock, 0.62 + 0.46 * smooth(-0.6, 0.8, s.n[m, 1]), 0.48)[:, None]
    c *= np.where(lock, 0.62 + 0.38 * smooth(0.02, 0.28, t), 1)[:, None]
    c *= np.where(lock, 0.88 + 0.24 * ((s.number[m] * 0.618) % 1), 1)[:, None]
    s.colour[m] = c
    # The neck.
    m = k == "neck"
    s.colour[m] = skin(p[m], 171) * 0.86


GROUPS = [("limb",), ("vest", "yoke"), ("leg", "pocket"), ("seat",), ("hand", "finger"), ("boot", "sole"), ("scalp", "lock"), ("neck",)]


def take_over(s, source, target, lod):
    """Coarse surfaces take LOD0's finished colour; the face is painted again on its flat planes."""
    k = 6 if lod == 1 else 12
    for names in GROUPS:
        rows, pool = np.isin(s.kind, names), np.isin(source["k"], names)
        if rows.any():
            _, pick = cKDTree(np.c_[source["p"][pool], source["n"][pool] * 0.04]).query(np.c_[s.p[rows], s.n[rows] * 0.04], k=k)
            s.colour[rows] = source["c"][pool][pick].mean(1)
    s.colour[s.kind == "stub"] = [0.45, 0.05, 0.05]
    # The far vest is closed: chest and tank top are paint.
    m = (s.kind == "vest") & (s.p[:, 0] > -0.02)
    q, pool = s.p[m], source["k"] == "chest"
    _, pick = cKDTree(source["p"][pool]).query(q, k=k)
    c = s.colour[m]
    c += (source["c"][pool][pick].mean(1) - c) * (smooth(0.012, -0.012, abs(q[:, 2]) - opening(q[:, 1])))[:, None]
    s.colour[m] = c
    m = s.kind == "scalp"
    pool = source["k"] == "lock"
    _, pick = cKDTree(source["p"][pool]).query(s.p[m], k=40)
    s.colour[m] = source["c"][pool][pick].mean(1) * 1.08
    m = s.kind == "head"
    u = body.upright(s.p[m])
    c = finish(paint_face(u, target, False), s.kind[m])
    hair = np.isin(s.kind, ("scalp", "lock"))
    mix(c, s.colour[hair].mean(0), smooth(0.282, 0.294, u[:, 1]))
    s.colour[m] = c


def finish(c, kind):
    """The game's flat midday light eats contrast."""
    c = np.clip(c, 0, 1)
    grey = (c @ [0.3, 0.59, 0.11])[:, None]
    deep = np.select([np.isin(kind, ("vest", "yoke")), np.isin(kind, ("limb", "hand", "finger", "chest")), kind == "stub"], [1.0, 1.04, 1.0], 1.0)[:, None]
    return np.clip(((grey + (c - grey) * 1.04) * deep - 0.36) * 1.12 + 0.36, 0, 1)


def surface(lod, near):
    # Straight up from the butcher's order of work, with these pieces.
    lofts.DENSITY.update({"head": (2.7, 2.9, 3.4)[lod]})
    sculpted = body.sculpt(lod)
    points, faces, uv, *_ = sculpted
    uv = np.column_stack([uv[:, 0], 1 - uv[:, 1]])[faces]
    size = paint.SIZE[lod]
    s = kit.Spot(sculpted, uv, size)
    target = np.asarray(Image.open(HERE / "paint/target.webp").convert("RGB")).astype(float) / 255
    target = np.dstack([target, cutout(target)])
    if lod == 0:
        paint.paint_inside(s)
        for job in (paint_vest, paint_arms, paint_legs, paint_head):
            job(s, np.dstack([even(target, 45, 0.45, 0.33)[:, :, :3], cutout(target, 23)]) if job is paint_arms else target)
        s.colour = finish(s.colour, s.kind)
        kind = np.where((s.kind == "yoke") & (s.grid[:, 1] > 0.85), "lining", s.kind)
        near.update(p=s.p[::2], n=s.n[::2], c=s.colour[::2], k=kind[::2])
    else:
        take_over(s, near, target, lod)
    texture = np.zeros((size, size, 3))
    texture[s.used] = s.colour
    texture = texture[tuple(distance_transform_edt(~s.used, return_distances=False, return_indices=True))]
    if lod == 0:
        texture = np.clip(texture + 0.4 * (texture - gaussian_filter(texture, (1.6, 1.6, 0))), 0, 1)
    return sculpted, uv, texture


STUMPS = {
    "head": ((0.080, 1.625, 0), (0.1, 1, 0), 0.130),
    **{"arm" + s: ((0.030, 1.490, k * 0.455), (0.0, -0.44, k * 0.90), 0.150) for s, k in (("L", -1), ("R", 1))},
    **{"foreArm" + s: ((0.180, 1.257, k * 0.748), (0.36, -0.59, k * 0.73), 0.135) for s, k in (("L", -1), ("R", 1))},
    **{"leg" + s: ((-0.010, 0.700, k * 0.245), (0.05, -0.95, k * 0.10), 0.170) for s, k in (("L", -1), ("R", 1))},
}

if __name__ == "__main__":
    (paint.CACHE / f"{ID}.ends.json").write_text(json.dumps([raw_ends(lod) for lod in range(3)]))
    dad.write(ID, SCALE, STUMPS, surface)
    # Within the size of the other figures' maps.
    mid = dad.WEB / f"skin.{ID}.lod0.mid.webp"
    Image.open(mid).copy().save(mid, "WEBP", quality=82, method=6)
