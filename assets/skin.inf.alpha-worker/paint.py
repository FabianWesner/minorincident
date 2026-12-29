"""Unwrap and paint the foreman Alpha of sculpt.py, then hand the three tiers to build.py.

    nice -n 10 ~/.venvs/3dpipeline/bin/python assets/skin.inf.alpha-worker/paint.py

The target picture (paint/target.webp) is laid onto each piece in the workbench's idle pose
(paint/pose.npz) through its own marks. What the picture cannot show is drawn from the same cloth:
the seen range folds on round a limb, the vest's sides and back get their own seams and bands. Far
tiers take over the near tier's finished surface.
"""

from pathlib import Path
import sys

import cv2
import numpy as np
import xatlas
from numba import njit
from PIL import Image
from scipy.interpolate import RBFInterpolator
from scipy.ndimage import distance_transform_edt, map_coordinates, maximum_filter
from scipy.spatial import cKDTree

HERE = Path(__file__).resolve().parent
sys.path.insert(0, str(HERE))
import sculpt as body
from sculpt import EYE_RV, EYE_RW, EYE_V, EYE_W, J, MOUTH_H, MOUTH_V, MOUTH_W, eye_r, from_head, mouth_r, step, to_head, trunk_at, vest_edge

ROOT = HERE.parents[1]
CACHE = ROOT / ".cache/assets/figures"
WEB = ROOT / "public/assets/models/skinned"
SIZE = [2048, 512, 256]
W, H = 1096, 1435
# The bench frame on the picture: zoom and shift.
ZOOM, LEFT, TOP = 1.405, -312, -301
LUMA = np.array([0.3, 0.59, 0.11])
ORANGE = np.array([0.78, 0.33, 0.085])


@njit
def raster(tri, w, h):
    """Nearest face and its weights per pixel. tri: x, y, depth (larger is closer)."""
    face, depth, bary = np.full((h, w), -1, np.int32), np.full((h, w), -1e9), np.zeros((h, w, 3))
    for i in range(len(tri)):
        a, b, c = tri[i]
        det = (b[0] - a[0]) * (c[1] - a[1]) - (b[1] - a[1]) * (c[0] - a[0])
        if abs(det) < 1e-9:
            continue
        for y in range(max(0, int(min(a[1], b[1], c[1]) - 1)), min(h, int(max(a[1], b[1], c[1])) + 2)):
            for x in range(max(0, int(min(a[0], b[0], c[0]) - 1)), min(w, int(max(a[0], b[0], c[0])) + 2)):
                px, py = x + 0.5, y + 0.5
                s = ((px - a[0]) * (c[1] - a[1]) - (py - a[1]) * (c[0] - a[0])) / det
                t = ((b[0] - a[0]) * (py - a[1]) - (b[1] - a[1]) * (px - a[0])) / det
                if min(s, t, 1 - s - t) < -1e-6:
                    continue
                z = (1 - s - t) * a[2] + s * b[2] + t * c[2]
                if z > depth[y, x]:
                    depth[y, x], face[y, x] = z, i
                    bary[y, x, 0], bary[y, x, 1], bary[y, x, 2] = 1 - s - t, s, t
    return face, depth, bary


def unit(v):
    return v / np.maximum(np.linalg.norm(v, axis=-1, keepdims=True), 1e-9)


def normals(v, f):
    n = np.zeros_like(v)
    c = np.cross(v[f[:, 1]] - v[f[:, 0]], v[f[:, 2]] - v[f[:, 0]])
    for k in range(3):
        np.add.at(n, f[:, k], c)
    return unit(n)


def sample(image, x, y):
    return np.stack([map_coordinates(image[:, :, i], [y, x], order=1, mode="nearest") for i in range(3)], 1)


def noise(p, freq, seed):
    grid = np.random.default_rng(seed).random((32, 32, 32))
    return map_coordinates(grid, ((p * freq) % 32).T, order=1, mode="grid-wrap") - 0.5


def ragged(p, freq, seed, edge, sharp=12):
    return np.clip((noise(p, freq, seed) + noise(p, freq * 3, seed + 1) * 0.45 - edge) * sharp, 0, 1)


def mix(c, tint, amount):
    c += (np.asarray(tint, float) - c) * np.clip(amount, 0, 1)[:, None]


def tile(image, box, u, v):
    """A patch of the picture repeated by mirroring; u and v in its pixels."""
    x0, y0, x1, y1 = box
    fold = lambda t, n: np.abs((t + n) % (2 * n) - n)
    return sample(image, x0 + fold(u, x1 - x0), y0 + fold(v, y1 - y0))


def picture_pose(b):
    """The body as the bench poses it, on the picture's own pixels."""
    d = np.load(HERE / "paint/pose.npz")
    bones = dict(zip(d["names"], d["bones"]))
    v = np.c_[b.v, np.ones(len(b.v))]
    posed = np.array([sum(k * (bones[n] @ v[i]) for n, k in w) for i, w in enumerate(b.w)])
    c = np.c_[posed, np.ones(len(posed))] @ (d["proj"] @ d["view"]).T
    c = c[:, :3] / c[:, 3:]
    x, y = (c[:, 0] + 1) / 2 * W, (1 - c[:, 1]) / 2 * H
    return posed, np.column_stack([ZOOM * x + LEFT, ZOOM * y + TOP, -c[:, 2]]), d["eye"]


# ---------------------------------------------------------------- marks: spots on the body and in the picture
def dome(deg, k):
    return from_head(body.dome(np.radians(float(deg)), k))


def rim(deg, k=1.2, v=0.0):
    a = np.radians(float(deg))
    return from_head(body.ring_at(a, 0.232 * k + 0.02 * max(0, np.cos(a)), body.HELMET_W * k, body.BRIM_V + v))


def skin(w, v):
    return from_head(body.face_at(body.turn_of(np.array(float(w)), np.array(float(v))), np.array(float(v))))


def panel(side, e, y):
    """On the vest, e metres behind its front edge."""
    first = float(vest_edge(y))
    return trunk_at(np.array((first + e / 0.36) * side), np.array(float(y)), 0.035)


FACE = [
    ((EYE_W, EYE_V), (566, 405)), ((EYE_W + EYE_RW, EYE_V), (546, 403)), ((EYE_W - EYE_RW, EYE_V), (585, 411)), ((EYE_W, EYE_V + EYE_RV), (566, 393)), ((EYE_W, EYE_V - EYE_RV), (567, 418)),
    ((-EYE_W, EYE_V), (636, 418)), ((-EYE_W + EYE_RW, EYE_V), (620, 421)), ((-EYE_W - EYE_RW, EYE_V), (650, 412)), ((-EYE_W, EYE_V + EYE_RV), (640, 409)), ((-EYE_W, EYE_V - EYE_RV), (634, 429)),
    ((0, 0.184), (605, 440)), ((0, 0.166), (602, 450)), ((0, 0.232), (606, 407)), ((0.026, 0.176), (589, 434)), ((-0.026, 0.176), (616, 440)),
    ((0, MOUTH_V + MOUTH_H), (577, 453)), ((MOUTH_W, MOUTH_V), (525, 487)), ((-MOUTH_W, MOUTH_V), (607, 480)), ((0, MOUTH_V - MOUTH_H), (560, 514)), ((0.055, MOUTH_V + 0.043), (543, 458)), ((0.05, MOUTH_V - 0.047), (534, 505)), ((-0.055, MOUTH_V + 0.043), (607, 464)), ((-0.05, MOUTH_V - 0.047), (589, 509)),
    ((0, -0.028), (555, 538)), ((0.065, -0.012), (530, 527)), ((0.115, 0.03), (508, 497)), ((0.145, 0.09), (494, 460)), ((0.155, 0.17), (490, 420)), ((0.09, 0.252), (550, 377)), ((0.03, 0.240), (588, 395)), ((-0.04, 0.242), (628, 400)), ((-0.10, 0.256), (660, 388)),
    ((-0.115, 0.17), (643, 452)), ((-0.115, 0.09), (622, 486)), ((0, 0.30), (612, 365)), ((0.115, 0.31), (525, 348)), ((0.160, 0.25), (486, 372)),
]
HELMET = [
    (dome(0, 0.03), (637, 312)), (dome(0, 0.35), (652, 215)), (dome(0, 0.62), (636, 152)), (dome(0, 0.9), (592, 113)), (dome(12.5, 0.03), (602, 312)), (dome(-12.5, 0.03), (671, 316)), (dome(12.5, 0.45), (620, 190)), (dome(-12.5, 0.45), (668, 190)),
    (dome(57, 0.03), (520, 290)), (dome(95, 0.03), (456, 228)), (dome(110, 0.4), (482, 165)), (dome(-55, 0.4), (699, 215)), (dome(-55, 0.03), (706, 300)), (dome(60, 0.4), (535, 200)), (dome(-35, 0.4), (688, 200)), (dome(40, 0.7), (566, 142)),
    (rim(0), (662, 361)), (rim(30), (590, 350)), (rim(60), (500, 311)), (rim(90), (440, 257)), (rim(118), (418, 222)), (rim(-30), (712, 346)), (rim(-62), (729, 318)), (rim(-85), (722, 290)),
]
VEST_R = [
    (panel(1, 0, 0.90), (377, 815)), (panel(1, 0, 1.00), (389, 770)), (panel(1, 0, 1.20), (420, 690)), (panel(1, 0, 1.40), (441, 612)), (panel(1, 0, 1.55), (446, 555)),
    (panel(1, 0.16, 0.90), (285, 812)), (panel(1, 0.16, 1.055), (305, 735)), (panel(1, 0.16, 1.18), (333, 672)), (panel(1, 0.16, 1.32), (356, 605)), (panel(1, 0.16, 1.50), (386, 515)), (panel(1, 0.16, 1.65), (396, 440)), (panel(1, 0.16, 1.78), (384, 350)),
    (panel(1, 0.02, 1.055), (392, 748)), (panel(1, 0.30, 0.90), (215, 798)), (panel(1, 0.30, 1.55), (352, 470)), (panel(1, 0.27, 1.70), (345, 380)),
]
VEST_L = [
    (panel(-1, 0, 0.90), (546, 808)), (panel(-1, 0, 1.00), (527, 770)), (panel(-1, 0, 1.15), (513, 722)), (panel(-1, 0, 1.30), (521, 682)), (panel(-1, 0, 1.45), (546, 622)), (panel(-1, 0, 1.55), (582, 570)),
    (panel(-1, 0.02, 1.055), (524, 740)), (panel(-1, 0.16, 0.90), (607, 778)), (panel(-1, 0.16, 1.055), (586, 708)), (panel(-1, 0.16, 1.30), (603, 612)), (panel(-1, 0.16, 1.50), (630, 548)),
]
chest = lambda z, y: trunk_at(np.arcsin(np.sign(z) * (abs(z) / 0.37) ** 1.25), np.array(float(y)), 0.006)
SHIRT = [
    (chest(0, 0.95), (455, 766)), (chest(0, 1.05), (464, 728)), (chest(0, 1.20), (478, 682)), (chest(0, 1.35), (490, 640)), (chest(0, 1.50), (494, 588)), (chest(0.09, 1.0), (408, 746)), (chest(-0.09, 1.0), (512, 756)),
    (chest(0.09, 1.3), (447, 640)), (chest(-0.09, 1.3), (528, 640)), (chest(0.09, 1.5), (455, 556)),
]
LEAF = [((0.492, 1.650, 0.072), (478, 490)), ((0.538, 1.610, 0.110), (450, 492)), ((0.532, 1.540, 0.172), (415, 506)), ((0.294, 1.930, 0.178), (455, 362)), ((0.300, 1.930, 0.196), (432, 336)), ((0.313, 1.830, 0.236), (412, 342)), ((0.424, 1.725, 0.258), (414, 420))]
# Extremes of the seen piece against the picture: W NW N NE E SE S SW.
EDGES = {
    "sleeveR": [(157, 520), (195, 420), (290, 358), (340, 385), (354, 440), (318, 560), (300, 592), (160, 540)],
    "sleeveL": [(655, 600), (668, 420), (690, 400), (778, 503), (772, 560), (790, 642), (768, 650), (658, 615)],
    "cuffR": [(105, 700), (125, 640), (296, 640), (304, 655), (303, 690), (270, 775), (210, 793), (130, 765)],
    "cuffL": [(770, 570), (772, 510), (782, 502), (868, 600), (873, 612), (860, 636), (805, 657), (785, 642)],
    "handR": [(120, 575), (137, 545), (190, 528), (348, 580), (364, 600), (300, 690), (205, 768), (125, 690)],
    "handL": [(792, 410), (806, 374), (912, 340), (985, 375), (998, 425), (965, 478), (830, 622), (775, 580)],
    "legR": [(192, 1060), (205, 820), (300, 815), (410, 850), (388, 960), (350, 1140), (330, 1145), (205, 1105)],
    "legL": [(387, 1110), (412, 870), (560, 810), (602, 830), (608, 920), (555, 1120), (450, 1153), (390, 1135)],
    "bootR": [(196, 1290), (205, 1142), (240, 1130), (322, 1142), (346, 1290), (344, 1318), (290, 1323), (200, 1308)],
    "bootL": [(389, 1230), (392, 1145), (500, 1130), (605, 1178), (650, 1285), (648, 1305), (560, 1320), (392, 1262)],
}
WAYS = [(-1, 0), (-1, -1), (0, -1), (1, -1), (1, 0), (1, 1), (0, 1), (-1, 1)]
# Kinds, side, axis of the limb it is wrapped about.
PIECES = {
    "sleeveR": (("sleeve",), 1), "cuffR": (("cuff",), 1), "handR": (("hand", "finger"), 1), "legR": (("leg", "hem"), 1), "bootR": (("boot", "sole", "lace"), 1),
    "sleeveL": (("sleeve",), -1), "cuffL": (("cuff",), -1), "handL": (("hand", "finger"), -1), "legL": (("leg", "hem"), -1), "bootL": (("boot", "sole", "lace"), -1),
}
# The picture's own hand hides the cloth behind it.
HANDS = [[(118, 545), (190, 525), (285, 545), (366, 585), (362, 620), (330, 648), (290, 700), (262, 770), (150, 775), (118, 690)]]


def axis_of(name):
    s = "R" if name.endswith("R") else "L"
    ends = {"sleeve": ("arm", "foreArm"), "cuff": ("arm", "foreArm"), "hand": ("foreArm", "hand"), "leg": ("leg", "foot"), "boot": ("foot", None)}[name[:-1]]
    a = J[ends[0] + s]
    c = J[ends[1] + s] if ends[1] else a + [0, 0.2, 0]
    if name[:-1] == "boot":
        a = np.array([0.05, 0.0, a[2]])
    return a, unit(c - a)


def wrap(p, name):
    a, d = axis_of(name)
    u = unit(np.array([1.0, 0, 0]) - d * d[0])
    q = p - a
    return np.arctan2(q @ np.cross(d, u), q @ u), q @ d


def fold_on(p, colour, amount, name, bins=24):
    """Unseen cloth repeats the seen range of its height, mirrored at the range's ends."""
    angle, along = wrap(p, name)
    seen = amount > 0.8
    if seen.sum() < 200:
        seen = amount > 0.3
    middle = np.arctan2(np.sin(angle[seen]).mean(), np.cos(angle[seen]).mean())
    angle = (angle - middle + np.pi) % (2 * np.pi) - np.pi
    lo, hi = along[seen].min(), along[seen].max()
    slot = np.clip(((along - lo) / (hi - lo) * bins).astype(int), 0, bins - 1)
    a, b = np.full(bins, np.nan), np.full(bins, np.nan)
    for i in range(bins):
        mine = angle[seen & (slot == i)]
        if len(mine) > 60:
            a[i], b[i] = np.percentile(mine, [4, 96])
    ok, at = ~np.isnan(a), np.arange(bins)
    soft = lambda v: np.convolve(np.pad(np.interp(at, at[ok], v[ok]), 3, mode="edge"), np.ones(7) / 7, "valid")
    along = along + 0.010 * noise(p, 16, 9)
    spot = np.clip((along - lo) / (hi - lo) * bins - 0.5, 0, bins - 1)
    a, b = np.interp(spot, at, soft(a)), np.interp(spot, at, soft(b))
    span = np.maximum(b - a, 0.6)
    tree = cKDTree(np.c_[angle[seen] * 0.12, along[seen]])

    def reach(t):
        f = a + np.abs((t - a + span) % (2 * span) - span)
        _, k = tree.query(np.c_[f * 0.12, np.clip(along, lo, hi)], k=9)
        return colour[seen][k].mean(1)

    other = reach(angle - 2 * np.pi * np.sign(angle))
    share = 0.5 * step(np.pi - 0.45, np.pi, np.abs(angle) + 0.5 * noise(p, 18, 5))[:, None]
    return reach(angle) * (1 - share) + other * share


# Cloth of each limb: its patch of the picture and the mean it is held to.
WEAVE = {"sleeve": ((205, 425, 262, 505), [0.262, 0.112, 0.124]), "cuff": ((205, 425, 262, 505), [0.275, 0.116, 0.128]), "leg": ((352, 872, 392, 950), [0.240, 0.208, 0.222])}


def ridges(phase):
    """Folds with a sharp valley and a broad back, -1 to 1."""
    return 2 * np.abs(np.sin(phase / 2)) ** 0.7 - 1


def twill(run, around):
    """The diagonal rib of heavy cotton, in metres."""
    return np.sin((run + around) * 2 * np.pi / 0.0085) * 0.6 + np.sin((run - around) * 2 * np.pi / 0.0052) * 0.4


def woven(cloth, p, name):
    """Hidden cloth on one even tone: twill, folds where the limb bends, rubbed ridges and a little old blood."""
    _, tone = WEAVE[name[:-1]]
    angle, along = wrap(p, name)
    trousers = name[:-1] == "leg"
    side = 1 if name[-1] == "R" else -1
    if trousers:
        # Seat and thigh pull diagonally; behind the knee and on the boot the cloth stacks up.
        stack = step(0.70, 0.52, p[:, 1])
        fold = ridges(p[:, 1] * 82 + 3.4 * np.sin(angle * 1.5 + side) + 9 * noise(p, 5, 23)) * stack + 0.7 * ridges(p[:, 1] * 34 + 3.4 * np.cos(angle + 0.6 * side) + 5 * noise(p, 3, 24)) * (1 - stack)
    else:
        fold = ridges(along * 58 + 2.4 * np.sin(angle * 2 + side) + 10 * noise(p, 5, 23)) * np.interp(along, [0.0, 0.2], [0.6, 0.85])
    rib = twill(along, angle * 0.16)
    c = np.array(tone) * (1 + 0.15 * fold + 0.10 * rib + 0.34 * noise(p, 5, 24) + 0.22 * noise(p, 60, 25))[:, None]
    if trousers:
        # Worn olive down the outside and over the seat.
        olive = np.array([0.285, 0.265, 0.200]) * (1 + 0.15 * fold + 0.11 * rib + 0.2 * noise(p, 40, 26))[:, None]
        out = step(0.0, 0.05, np.abs(p[:, 2]) - 0.25 + 0.06 * noise(p, 14, 27)) * step(0.50, 0.60, p[:, 1])
        c += (olive - c) * np.maximum(out, ragged(p, 4, 26, 0.16, 8) * 0.7)[:, None]
        mix(c, [0.21, 0.145, 0.105], step(0.46, 0.33, p[:, 1] + 0.05 * noise(p, 8, 27)) * 0.55)
        # Seams down both sides and a back pocket.
        stitched(c, np.sin(angle - np.pi / 2) * 0.17 * (np.cos(angle - np.pi / 2) > 0) + 1.0 * (np.cos(angle - np.pi / 2) <= 0), p[:, 1], (0.52, 0.36, 0.20))
        u, v = np.abs(p[:, 2]) - 0.20, p[:, 1] - 0.80
        pocket = np.maximum(np.abs(u) - 0.075, np.abs(v) - 0.075 + 0.25 * np.abs(u) * (v < 0))
        stitched(c, np.where(p[:, 0] < -0.1, pocket, 1), u + v, (0.56, 0.40, 0.22))
    else:
        # Old stains, and a rip sewn up again.
        mix(c, np.array(tone) * 0.48, ragged(p, 7, 29, 0.14, 7) * 0.75)
    mix(c, [0.40, 0.07, 0.07], ragged(p, 6, 28, 0.30, 9) * 0.45)
    return c


def torn_knees(c, p):
    """A hole over each knee: raw red skin, pale threads round it."""
    side = np.where(p[:, 2] > 0, 1.0, -1.0)
    y, z = p[:, 1] - 0.520, np.abs(p[:, 2]) - np.where(side > 0, 0.290, 0.300)
    front = step(0.08, 0.14, p[:, 0])
    a = np.arctan2(y, z)
    d = np.hypot(y / 0.078, z / 0.056) * (1 + 0.10 * np.sin(a * 5 + side) + 0.07 * np.sin(a * 11))
    frayed = d + 0.16 * np.abs(((a * 9 / np.pi) % 1) - 0.5)
    mix(c, [0.42, 0.37, 0.27], step(1.42, 1.18, frayed) * front * 0.8)
    meat = np.array([0.40, 0.135, 0.135]) * (1.05 + 0.5 * noise(p, 26, 121) + 0.35 * noise(p, 70, 122))[:, None]
    hole = step(1.04, 0.96, frayed) * front
    c += (meat - c) * hole[:, None]
    mix(c, [0.10, 0.02, 0.025], np.exp(-(((frayed - 0.98) / 0.10) ** 2)) * front * 0.85)
    mix(c, [0.26, 0.05, 0.05], hole * ragged(p, 34, 123, 0.05, 6) * 0.6)


def undead(c, p, much, seed):
    """Grey green skin; the blood keeps its red but only in patches."""
    lum = np.clip(c @ LUMA, 0.02, 1)
    red = step(0.06, 0.20, c[:, 0] - c[:, 1])
    clean = 0.375 + 0.66 * (lum - 0.30) + 0.06 * red
    pale = clean[:, None] * [1.09, 1.085, 0.83]
    keep = red * (1 - much * ragged(p, 13, seed, -0.10, 6))
    c += (pale - c) * (1 - keep)[:, None]


# ---------------------------------------------------------------- unwrap
GAIN = {"face": 1.9, "tooth": 1.4, "ear": 0.95, "eye": 0.9, "shell": 1.1, "ridge": 1.1, "brim": 0.95, "vest": 0.95, "shirt": 1.05, "leaf": 1.2, "collar": 1.0, "buckle": 1.4, "hand": 1.1, "finger": 1.2, "hair": 0.75, "sole": 0.8, "neck": 0.6, "tongue": 0.8, "lace": 0.8, "wound": 0.8, "liner": 0.4, "chain": 1.4, "belt": 0.9}

def unwrap(b, size):
    gain = np.array([GAIN.get(p, 1.0) for p in b.part])
    names = np.unique(b.part)
    move = {k: i * 9.0 for i, k in enumerate(names)}
    flat = b.v * gain[:, None]
    flat[:, 0] += [move[k] for k in b.part]
    # The face unrolls from the nape into one chart.
    if b.lod == 0:
        rows = np.flatnonzero(b.part == "face")
        q = b.local[rows]
        flat[rows] = np.column_stack([move["face"] + np.where(np.abs(q[:, 0]) < 1.5, q[:, 0], np.sign(q[:, 0]) * (1.5 + (np.abs(q[:, 0]) - 1.5) * 0.35)) * 0.21 * 2, q[:, 1] * 2.3, 0 * q[:, 0]])
    atlas = xatlas.Atlas()
    atlas.add_mesh(flat.astype(np.float32), b.f.astype(np.uint32))
    charts, pack = xatlas.ChartOptions(), xatlas.PackOptions()
    charts.max_iterations, charts.max_cost = 3, 8 if size > 1000 else 14
    pack.resolution, pack.padding, pack.bruteForce = size, 7 if size > 1000 else 3, size < 1000
    atlas.generate(charts, pack)
    _, faces, uv = atlas[0]
    return uv[faces]


def texels(b, uv, size):
    flat = np.concatenate([uv * size, np.zeros((*uv.shape[:2], 1))], 2)
    face, _, bary = raster(flat, size, size)
    used = face >= 0
    return used, face[used], bary[used]


def sky(v, f, where, facing, views=64, size=560):
    """Share of the sky each texel sees."""
    k = np.arange(views) + 0.5
    up, turn = 1 - 1.5 * k / views, np.pi * (1 + 5**0.5) * k
    seen, total = np.zeros(len(where)), np.zeros(len(where))
    mid, scale = v.mean(0), size * 0.9 / np.ptp(v, axis=0).max()
    for h, a in zip(up, turn):
        d = np.array([np.cos(a) * np.sqrt(1 - h * h), h, np.sin(a) * np.sqrt(1 - h * h)])
        r = unit(np.cross([0, 1, 0], d))
        frame = np.stack([r, np.cross(d, r), d])
        place = lambda p: (p - mid) @ frame.T * scale + [size / 2, size / 2, 0]
        _, depth, _ = raster(place(v)[f], size, size)
        at = place(where + facing * 0.004)
        weight = np.clip(facing @ d, 0, 1)
        seen += weight * (map_coordinates(depth, [at[:, 1] - 0.5, at[:, 0] - 0.5], order=0) - at[:, 2] < 2.0)
        total += weight
    return seen / np.maximum(total, 1e-6)


def spread(colour, used, size):
    out = np.zeros((size, size, 3))
    out[used] = colour
    near = distance_transform_edt(~used, return_distances=False, return_indices=True)
    return np.clip(np.rint(out[tuple(near)] * 255), 0, 255).astype(np.uint8)


# ---------------------------------------------------------------- the near tier
def without_glow(target):
    """The low sun on the picture's edges is light, not cloth."""
    r, g, b = target.transpose(2, 0, 1)
    rim_ = (r > 0.62) & (g > 0.50 * r) & (b < 0.62 * r) & (r - b > 0.26)
    rim_[:330] = False
    vest = np.zeros((H, W), np.uint8)
    cv2.fillPoly(vest, [np.array([(330, 310), (415, 330), (450, 560), (375, 825), (200, 800), (290, 690), (360, 600), (350, 420)]), np.array([(600, 540), (670, 380), (655, 635), (600, 640), (615, 780), (545, 812), (508, 740), (540, 640)]), np.array([(530, 350), (670, 360), (660, 440), (590, 535), (500, 500)])], 1)
    rim_ &= (vest == 0) | ((r > 0.9) & (g > 0.6))
    rim_ = cv2.dilate(rim_.astype(np.uint8), np.ones((5, 5), np.uint8))
    return cv2.inpaint(np.rint(target * 255).astype(np.uint8), rim_, 5, cv2.INPAINT_TELEA).astype(np.float32) / 255


def lay(target, spots, marks, smoothing=4.0):
    """Picture colour at projected spots, bent so the marks meet."""
    marks = np.array(marks, float)
    shift = RBFInterpolator(marks[:, 0], marks[:, 1] - marks[:, 0], kernel="thin_plate_spline", smoothing=smoothing)
    q = spots[:, :2] + shift(spots[:, :2])
    return sample(target, q[:, 0] - 0.5, q[:, 1] - 0.5), q


def stretch(target, spots, marks):
    """One straight fit of a limb onto the picture: nothing smears."""
    marks = np.array(marks, float)
    a, c = marks[:, 0], marks[:, 1]
    m = np.linalg.lstsq(np.c_[a, np.ones(len(a))], c, rcond=None)[0]
    q = np.c_[spots[:, :2], np.ones(len(spots))] @ m
    return sample(target, q[:, 0] - 0.5, q[:, 1] - 0.5), q


def stitched(c, away, along, tint=(0.80, 0.52, 0.24)):
    """A seam at distance 0: its groove and the thread on it, in metres."""
    c *= (1 - 0.35 * np.exp(-((away / 0.0065) ** 2)))[:, None]
    mix(c, tint, step(0.0036, 0.0020, np.abs(away)) * ((along % 0.018) < 0.012) * 0.75)


def vest_paint(cloth, p, n):
    """The whole vest from its cut: grey bands down the front and back, one round the ribs, stitched edges."""
    core = np.stack([np.interp(p[:, 1], *body._SPINE), p[:, 1], 0 * p[:, 0]], 1)
    turn = np.arctan2(p[:, 2], p[:, 0] - core[:, 0])
    r = np.hypot(p[:, 2], p[:, 0] - core[:, 0])
    # Orange cloth: rubbed pale on the folds, dirt in the weave.
    orange = ORANGE * (1 + 0.5 * noise(p, 14, 7) + 0.4 * noise(p, 34, 8))[:, None]
    mix(orange, [0.86, 0.50, 0.24], ragged(p, 13, 47, 0.27) * 0.45)
    mix(orange, [0.50, 0.13, 0.05], ragged(p, 6, 48, 0.06, 5) * 0.6)
    mix(orange, [0.24, 0.12, 0.08], ragged(p, 22, 49, 0.30, 10) * 0.6)
    # Weave and soft creases.
    crease = np.sin(turn * 9 + p[:, 1] * 11 + 7 * noise(p, 4, 41)) * step(1.5, 1.0, p[:, 1])
    out = orange * (0.95 + 0.34 * noise(p, 5, 31) + 0.10 * crease + 0.12 * noise(p, 60, 32))[:, None]
    grey = np.array([0.60, 0.575, 0.52]) * (0.92 + 0.42 * noise(p, 7, 33) + 0.28 * noise(p, 40, 34) + 0.16 * noise(p * [1, 6, 1], 22, 36))[:, None]
    mix(grey, [0.42, 0.24, 0.13], ragged(p, 16, 42, 0.26) * 0.6)
    ys = np.linspace(0.84, 1.88, 60)
    first = np.interp(p[:, 1], ys, [float(vest_edge(y)) for y in ys])
    e = (np.abs(turn) - first) * 0.36
    front = p[:, 0] > core[:, 0]
    # Behind, the bands run straight down from the shoulders.
    away = np.where(front, e - 0.16, np.abs(p[:, 2]) - 0.20)
    ring = p[:, 1] - 1.055
    band = np.maximum(step(0.043, 0.040, np.abs(away)), step(0.040, 0.037, np.abs(ring)))
    out += (grey - out) * band[:, None]
    for w in (-0.043, 0.043):
        stitched(out, away - w, p[:, 1])
        stitched(out, ring - w, turn * r)
    stitched(out, np.where(front, e - 0.022, 1), p[:, 1])
    stitched(out, p[:, 1] - 0.915, turn * r)
    stitched(out, np.where(np.abs(p[:, 2]) > 0.2, np.abs(p[:, 0] - core[:, 0]), 1), p[:, 1])
    # A yoke seam across the shoulders behind.
    stitched(out, np.where(front, 1, p[:, 1] - 1.52), p[:, 2])
    # Grime rises from the hem, old blood runs down the back.
    mix(out, [0.22, 0.10, 0.06], ragged(p, 5, 35, 0.16) * 0.40 + step(1.08, 0.88, p[:, 1]) * ragged(p, 9, 37, -0.05) * 0.40)
    mix(out, [0.36, 0.08, 0.06], ragged(p * [1, 0.45, 1], 5, 39, 0.24, 9) * 0.55 * ~front)
    mix(out, [0.13, 0.06, 0.045], step(0.006, 0.0, p[:, 1] - 0.848 - 0.03 * ragged(p, 26, 38, 0)) * 0.6)
    return out


def paint_near(b, uv):
    target = np.asarray(Image.open(HERE / "paint/target.webp").convert("RGB")).astype(np.float32) / 255
    cloth = without_glow(target)
    posed, screen, eye = picture_pose(b)
    used, face, bary = texels(b, uv, SIZE[0])
    at = lambda values: (values[b.f[face]] * bary[:, :, None]).sum(1)
    where, normal, spot, local = at(b.v), unit(at(normals(b.v, b.f))), at(screen), at(b.local)
    facing = (unit(at(normals(posed, b.f))) * unit(eye - at(posed))).sum(1)
    kind = b.part[b.f[face][:, 0]]
    seen_face, depth, _ = raster(screen[b.f], W, H)
    near = np.where(depth > -1e8, depth, depth[depth > -1e8].min())
    pix = [spot[:, 1] - 0.5, spot[:, 0] - 0.5]
    shown = map_coordinates(maximum_filter(depth, 3), pix, order=0) - spot[:, 2] < 0.0007
    r, g, bl = cloth.transpose(2, 0, 1)
    slate = cv2.morphologyEx(((bl > r * 1.08) & (g > r)).astype(np.uint8), cv2.MORPH_OPEN, np.ones((5, 5), np.uint8))
    slate = cv2.dilate(slate, np.ones((13, 13), np.uint8)).astype(float)
    # Edges the low sun gilds count as unseen on dull cloth.
    gilt = ((r - bl > 0.20) & (g > 0.36 * r) & (g - bl > 0.07) & (g < 0.80 * r) & (bl < 0.55 * r) & (r > 0.40)).astype(np.uint8)
    gilt = cv2.dilate(cv2.morphologyEx(gilt, cv2.MORPH_OPEN, np.ones((3, 3), np.uint8)), np.ones((5, 5), np.uint8)).astype(float)
    hands = np.zeros((H, W), np.uint8)
    cv2.fillPoly(hands, [np.array(s) for s in HANDS], 1)
    hands = cv2.blur(cv2.dilate(hands, np.ones((25, 25), np.uint8)).astype(float), (15, 15))
    free = lambda q: 1 - map_coordinates(hands, [q[:, 1], q[:, 0]], order=1)
    amount = step(0.22, 0.48, facing) * shown
    out = np.tile([0.3, 0.2, 0.2], (len(where), 1)).astype(float)
    clear = lambda q: map_coordinates(slate, [q[:, 1] - 0.5, q[:, 0] - 0.5], order=1) < 0.2

    # Limbs, each through the extremes of its seen part.
    owner = b.part[b.f[:, 0]]
    right = b.v[b.f].mean(1)[:, 2] > 0
    for name, (kinds, side) in PIECES.items():
        rows = np.flatnonzero(np.isin(kind, kinds) & ((where[:, 2] > 0) == (side > 0)))
        mine = np.isin(owner, kinds) & (right == (side > 0))
        ys, xs = np.nonzero(np.isin(seen_face, np.flatnonzero(mine)))
        marks = []
        for (dx, dy), goal in zip(WAYS, EDGES[name]):
            k = np.argmax(xs * dx + ys * dy)
            marks.append(((xs[k], ys[k]), goal))
        colour, q = stretch(cloth, spot[rows], marks)
        lit = np.maximum(colour @ LUMA, 1e-3)
        colour *= (np.where(lit > 0.34, 0.34 + (lit - 0.34) * 0.5, lit) / lit)[:, None]
        a = amount[rows] * clear(q)
        if name[:-1] in WEAVE:
            colour = colour * 0.88 + np.array(WEAVE[name[:-1]][1]) * 0.36
        if name == "sleeveR":
            a = a * step(0.44, 0.36, lit) * free(q)
        if name[:-1] in ("sleeve", "cuff", "leg"):
            a = a * (map_coordinates(gilt, [q[:, 1], q[:, 0]], order=0) == 0)
        if name[:-1] == "leg":
            a = a * free(q)
        out[rows] = fold_on(where[rows], colour, a, name) * (0.94 + 0.22 * noise(where[rows], 7, 11))[:, None]
        # The guess on the hidden side stays quieter than the picture.
        calm = colour[a > 0.6].mean(0) if (a > 0.6).any() else out[rows].mean(0)
        if name[:-1] == "sleeve":
            pass
        out[rows] = calm + (out[rows] - calm) * (0.95 if name[:-1] in ("hand", "leg") else 0.75)
        if name[:-1] in WEAVE:
            out[rows] = woven(cloth, where[rows], name)
            if name[:-1] == "leg":
                # The picture's own knee holes are drawn anew.
                front = step(0.02, 0.10, where[rows][:, 0]) * step(0.36, 0.41, where[rows][:, 1]) * step(0.66, 0.61, where[rows][:, 1])
                a = a * step(0.16, 0.09, colour[:, 0] - colour[:, 1]) * (1 - front)
            a = a * (0 if name[:-1] == "cuff" else 0.62 if name[:-1] == "sleeve" else 0.72)
        out[rows] += (colour - out[rows]) * a[:, None]
        if name[:-1] == "hand":
            pass
        if name[:-1] == "leg":
            pass
        if name[:-1] in ("sleeve", "leg"):
            # Low sun that slipped through is not on the cloth.
            c = out[rows]
            warm = step(0.02, 0.09, c[:, 1] - c[:, 2]) * step(0.14, 0.26, c[:, 0] - c[:, 2])
            dull = (c @ LUMA)[:, None] ** 0.5 * 0.52 * ([1.0, 0.50, 0.54] if name[:-1] == "sleeve" else [0.95, 0.84, 0.72])
            out[rows] += (dull - c) * warm[:, None]
        if name[:-1] == "leg":
            # The turned-in hem lies in shadow.
            out[rows] *= np.where((kind[rows] == "hem") & (local[rows][:, 1] > 1.2), 0.3, 1)[:, None]
        if name[:-1] == "boot":
            # Leather keeps one brown, whatever the sun did to it.
            brown = (out[rows] @ LUMA)[:, None] * [1.30, 0.91, 0.76] * 0.76
            out[rows] += (brown - out[rows]) * 0.75

    # His left trouser leg hardly shows: its hidden side is the right one's, turned over.
    a, b_ = (np.flatnonzero((kind == "leg") & (where[:, 2] * side > 0)) for side in (1, -1))
    _, k = cKDTree(where[a] * [1, 1, -1]).query(where[b_], k=4)
    left = step(0.35, 0.75, amount[b_])
    out[b_] += (out[a][k].mean(1) - out[b_]) * (0.45 * (1 - left))[:, None]
    rows = np.flatnonzero(kind == "leg")
    c = out[rows]
    torn_knees(c, where[rows])
    out[rows] = c
    # Raw ends: wet meat, a dark ring of marrow round the bone.
    rows = np.flatnonzero(kind == "wound")
    p, (_, v) = where[rows], local[rows].T
    flesh = np.tile([0.46, 0.035, 0.04], (len(rows), 1)) * (0.95 + 1.3 * noise(p, 26, 111) + 0.7 * noise(p, 70, 112))[:, None]
    mix(flesh, [0.62, 0.30, 0.20], np.exp(-(((v - 0.42) / 0.05) ** 2)) * 0.45)
    mix(flesh, [0.10, 0.010, 0.014], np.exp(-(((v - 0.80) / 0.07) ** 2)) * 0.9 + step(0.12, 0.0, v) * 0.6)
    mix(flesh, [0.74, 0.62, 0.46], step(0.86, 0.90, v))
    mix(flesh, [0.20, 0.03, 0.03], step(0.965, 0.985, v))
    out[rows] = flesh
    # Links: bright faces, dark gaps between them.
    rows = np.flatnonzero(kind == "chain")
    v = local[rows][:, 1] * 16
    c = np.tile([0.36, 0.33, 0.28], (len(rows), 1)) * (0.8 + 0.5 * np.sin(np.pi * (v % 1)) + 0.8 * noise(where[rows], 60, 113))[:, None]
    mix(c, [0.17, 0.12, 0.10], step(0.17, 0.08, np.abs(v % 1 - 0.5) * -1 + 0.5))
    mix(c, [0.34, 0.15, 0.07], ragged(where[rows], 30, 114, 0.12) * 0.6)
    out[rows] = c
    rows = np.flatnonzero(kind == "liner")
    out[rows] = [0.13, 0.08, 0.06]

    # Helmet.
    lift = lambda marks, mode="head": [(picture_spots([a], mode)[0, :2], c) for a, c in marks]
    rows = np.flatnonzero(np.isin(kind, ("shell", "brim", "ridge", "lug")))
    colour, q = lay(target, spot[rows], lift(HELMET), 6.0)
    a = amount[rows] * clear(q) * step(0.42, 0.66, facing[rows])
    h = to_head(where[rows])
    turn = np.arctan2(h[:, 2], h[:, 0] - body.HELMET_U)
    plain = tile(target, (500, 150, 580, 210), turn * 130 + 25 * noise(h, 6, 51), h[:, 1] * 560 + 25 * noise(h, 6, 52))
    lum = np.clip((plain @ LUMA)[:, None] / 0.46, 0.5, 1.3)
    plain = 0.4 * plain + 0.6 * np.array([0.62, 0.33, 0.14]) * (0.3 + 0.7 * lum)
    plain *= (0.92 + 0.35 * noise(h, 8, 53))[:, None]
    worn = ragged(h, 6, 55, 0.24, 10) * 0.85
    plain += (tile(target, (555, 275, 598, 310), h[:, 2] * 500, h[:, 1] * 560) - plain) * worn[:, None]
    mix(plain, [0.72, 0.21, 0.06], ragged(h, 7, 56, 0.33, 14) * 0.8)
    under = (kind[rows] == "brim") & (normal[rows] @ np.array([-body.S, body.C, 0]) < -0.35)
    plain[under] = plain[under] * 0.42
    # The ridge's sides fall dark, so it reads from behind too.
    rib = np.abs(h[:, 2]) / 0.045
    plain *= (1 - 0.35 * np.exp(-(((rib - 1.0) / 0.10) ** 2)) * np.isin(kind[rows], ("ridge", "shell")))[:, None]
    out[rows] = plain + (colour - plain) * a[:, None]

    # Vest: his right front from the picture, his left as far as it shows, the rest from its cut.
    rows = np.flatnonzero(kind == "vest")
    p, n = where[rows], normal[rows]
    base = vest_paint(cloth, p, n)
    for side, marks in ((1, VEST_R), (-1, VEST_L)):
        mine = p[:, 2] * side > 0
        colour, q = lay(cloth, spot[rows][mine], lift(marks, "vest"), 3.0)
        a = amount[rows][mine] * clear(q) * free(q) * step(-0.05, 0.04, p[mine, 0] - np.interp(p[mine, 1], *body._SPINE))
        if side < 0:
            a *= step(0.42, 0.62, facing[rows][mine]) * step(1.56, 1.46, p[mine, 1])
        first = np.interp(p[mine, 1], np.linspace(0.84, 1.88, 60), [float(vest_edge(y)) for y in np.linspace(0.84, 1.88, 60)])
        run = (np.arctan2(p[mine, 2] * side, p[mine, 0] - np.interp(p[mine, 1], *body._SPINE)) - first) * 0.36
        a *= step(0.23 if side > 0 else 0.215, 0.19 if side > 0 else 0.18, run)
        base[mine] += (colour - base[mine]) * a[:, None]
    inside = (local[rows][:, 0] < -0.01) | (local[rows][:, 0] > 1.01) | (local[rows][:, 1] < -0.01)
    base[inside] *= 0.55
    base *= (1 - 0.17 * step(0.05, -0.05, p[:, 0] - np.interp(p[:, 1], *body._SPINE)))[:, None]
    # The far light turned the picture's orange red.
    hot = step(0.18, 0.34, base[:, 0] - base[:, 2]) * step(0.2, 0.32, base[:, 1] / np.maximum(base[:, 0], 1e-3))
    base[:, 1] *= 1 + 0.12 * hot
    out[rows] = base

    # Shirt, collar, armhole edges, belt.
    rows = np.flatnonzero(kind == "shirt")
    colour, q = lay(cloth, spot[rows], lift(SHIRT, "shirt"), 6.0)
    p = where[rows]
    plum = tile(cloth, (440, 660, 465, 740), p[:, 2] * 450, p[:, 1] * 500)
    out[rows] = plum + (colour - plum) * (step(0.15, 0.4, facing[rows]) * step(0.16, 0.12, np.abs(p[:, 2])) * step(1.60, 1.50, p[:, 1]))[:, None]
    # Bare throat in the open neck.
    throat = step(0.022, 0.006, np.abs(p[:, 2]) - 0.36 * np.clip(p[:, 1] - 1.42, 0, 1)) * step(1.44, 1.50, p[:, 1])
    out[rows] += (bare(p) * 0.9 - out[rows]) * throat[:, None]
    for z, y in ((0.004, 1.02), (0.004, 1.14), (0.004, 1.26), (0.004, 1.37)):
        d = np.hypot(p[:, 2] - z, p[:, 1] - y)
        c = out[rows]
        mix(c, [0.10, 0.03, 0.04], step(0.019, 0.013, d) * 0.8)
        mix(c, [0.46, 0.30, 0.27], step(0.0125, 0.0105, d))
        out[rows] = c
    rows = np.flatnonzero(kind == "leaf")
    p = where[rows] * [1, 1, 0] + np.abs(where[rows]) * [0, 0, 1]
    colour, q = lay(cloth, picture_spots(p, "vest"), [(picture_spots([a], "vest")[0, :2], c) for a, c in LEAF], 1.0)
    s, v = local[rows].T
    weave = tile(cloth, (425, 385, 458, 470), s * 160, v * 110)
    a = step(-0.02, 0.05, v) * step(1.03, 0.98, v) * clear(q)
    c = weave + (colour - weave) * a[:, None]
    c *= np.where((v < 0) | (v > 1.02), 0.45, 1)[:, None]
    stitched(c, (v - 0.90) * 0.14, s * 0.35, (0.55, 0.20, 0.17))
    out[rows] = c
    rows = np.flatnonzero(kind == "collar")
    p, (s, v) = where[rows], local[rows].T
    c = tile(cloth, (425, 385, 458, 470), s * 420, v * 260)
    stitched(c, (v - 0.46) * 0.4, s * 0.8, (0.55, 0.20, 0.17))
    out[rows] = c * np.where(v < 0.18, 0.5, 1)[:, None]
    rows = np.flatnonzero(kind == "welt")
    p, (t, v) = where[rows], local[rows].T
    c = np.array([0.52, 0.225, 0.075]) * (0.95 + 0.6 * noise(p, 9, 43) + 0.3 * noise(p, 50, 44))[:, None]
    stitched(c, (v - 0.34) * 0.10, t * 0.22)
    stitched(c, (v - 0.66) * 0.10, t * 0.22)
    mix(c, [0.24, 0.10, 0.05], ragged(p, 8, 45, 0.12) * 0.5 + (v > 0.86) * 0.4)
    out[rows] = c
    rows = np.flatnonzero(kind == "belt")
    p = where[rows]
    leather = np.tile([0.20, 0.115, 0.075], (len(rows), 1)) * (0.95 + 0.7 * noise(p, 30, 63) + 0.5 * noise(p, 90, 64))[:, None]
    stitched(leather, p[:, 1] - 0.938, np.arctan2(p[:, 2], p[:, 0]) * 0.2, (0.5, 0.36, 0.24))
    stitched(leather, p[:, 1] - 0.880, np.arctan2(p[:, 2], p[:, 0]) * 0.2, (0.5, 0.36, 0.24))
    for z in (0.12, 0.16, -0.12):
        mix(leather, [0.05, 0.02, 0.02], step(0.010, 0.007, np.hypot(p[:, 1] - 0.908, p[:, 2] - z)) * (p[:, 0] > 0))
    out[rows] = leather
    rows = np.flatnonzero(kind == "buckle")
    p = where[rows]
    out[rows] = np.array([0.47, 0.34, 0.20]) * (0.85 + 0.9 * noise(p, 45, 65))[:, None]
    mix_rows = ragged(p, 40, 66, 0.1)
    c = out[rows]
    mix(c, [0.36, 0.17, 0.10], mix_rows * 0.7)
    out[rows] = c

    head_paint(out, target, where, normal, spot, local, kind, amount, facing, lift)
    boots_and_hands(out, where, normal, local, kind)
    light = 0.42 + 0.68 * sky(apart(b.v, b.part), b.f, apart(where, kind), normal) ** 0.8
    light[kind == "vest"] = np.maximum(light[kind == "vest"], 0.72)
    cloth_ = np.isin(kind, ("sleeve", "cuff", "leg", "shirt", "leaf", "collar", "boot", "sole", "lace"))
    light[cloth_] = 0.62 + 0.42 * (light[cloth_] - 0.42) / 0.68
    # Seen paint already carries the picture's shade.
    light = 1 - (1 - np.minimum(light, 1.06)) * (1 - 0.55 * amount)
    light[np.isin(kind, ("face", "tooth", "ear"))] = 1 - (1 - light[np.isin(kind, ("face", "tooth", "ear"))]) * 0.45
    glowing = np.zeros(len(kind), bool)
    out *= np.where(glowing, 1, light)[:, None] ** np.array([0.90, 1.02, 1.05])
    out = grade(np.clip(out, 0, 1), kind, glowing)
    lining = (kind == "vest") & ((local[:, 0] < 0) | (local[:, 0] > 1) | (local[:, 1] < 0))
    kind = np.where(lining, "lining", kind)
    return used, where, normal, kind, out


def apart(p, kind):
    """Arms held off the trunk for the shading."""
    limb = np.isin(kind, ("sleeve", "cuff", "hand", "finger", "welt"))
    return p + np.column_stack([0 * limb, 0 * limb, np.sign(p[:, 2]) * limb * 0.04])


# What the bench's midday light shows for each paint value, measured on this figure.
SHOWN = [0.10, 0.13, 0.18, 0.24, 0.34, 0.42, 0.52, 0.62, 0.78, 1.0]
PAINT = [0.01, 0.06, 0.17, 0.29, 0.43, 0.55, 0.68, 0.79, 0.92, 1.0]


def grade(c, kind, glowing):
    """Paint that comes out as the picture once the game's flat light is on it."""
    hat = np.isin(kind, ("shell", "brim", "ridge", "lug"))
    # The repaired patch is orange, the bench would turn it red.
    c[:, 1] *= 1 + 0.45 * hat * step(0.34, 0.5, c[:, 0] - c[:, 1])
    c[:, 2] *= 1 - 0.14 * hat * step(0.12, 0.28, c[:, 0] - c[:, 2])
    grey = (c @ LUMA)[:, None]
    vivid = np.isin(kind, ("shell", "brim", "ridge", "lug", "vest", "welt"))
    c = np.clip((grey + (c - grey) * np.where(hat, 0.97, np.where(vivid, 1.10, 0.90))[:, None]) * np.where(vivid, 1.0, 1.06)[:, None], 0.105, 1)
    skin_ = np.isin(kind, ("face", "ear", "hand", "finger", "neck"))
    c = np.where(skin_[:, None], c ** 0.97, c)
    c = np.interp(c, SHOWN, PAINT)
    c[glowing] = np.clip(c[glowing] * [1.15, 0.8, 0.8], 0, 1)
    return c


def bare(p):
    """Skin the picture never shows."""
    c = np.tile([0.40, 0.405, 0.305], (len(p), 1)) * (1 + 0.35 * noise(p, 20, 131) + 0.22 * noise(p, 62, 132))[:, None]
    mix(c, [0.43, 0.10, 0.09], ragged(p * [1, 0.5, 1], 10, 133, 0.10, 8) * 0.8)
    return c


def head_paint(out, target, where, normal, spot, local, kind, amount, facing, lift):
    rows = np.flatnonzero(kind == "face")
    h = to_head(where[rows])
    marks = [(skin(*a), c) for a, c in FACE]
    # The picture's near half serves both sides; the far half only where it is well seen.
    own, q = lay(target, spot[rows], lift(marks), 0.5)
    twin = where[rows] * [1, 1, -1]
    other, q2 = lay(target, picture_spots(twin), lift(marks), 0.5)
    flesh = tile(target, (482, 395, 512, 455), np.arctan2(h[:, 2], h[:, 0]) * 150, h[:, 1] * 700)
    # Where the picture shows no cheek: grey green skin, blood in patches.
    pale = np.tile([0.47, 0.465, 0.36], (len(rows), 1)) * (0.92 + 0.35 * noise(h, 24, 57) + 0.25 * noise(h, 70, 58))[:, None]
    mix(pale, [0.42, 0.10, 0.085], ragged(h * [1, 0.45, 1], 19, 59, 0.02, 9) * 0.85)
    mix(pale, [0.25, 0.24, 0.17], ragged(h * [1, 2.2, 1], 16, 60, 0.12, 6) * 0.45)
    flesh = 0.15 * flesh + 0.85 * pale
    near_half = step(-0.012, 0.012, h[:, 2])
    good = np.maximum(near_half, step(0.42, 0.7, facing[rows]) * step(668, 655, q[:, 0]))
    c = other + (own - other) * good[:, None]
    wide = np.abs(np.arctan2(h[:, 2], h[:, 0]))
    c += (flesh - c) * np.maximum(step(0.74, 1.02, wide), step(-0.012, -0.035, h[:, 1]))[:, None]
    # Heavy bones: shade under the cheekbone and along the jaw, light on both.
    front, a = step(0.0, 0.06, h[:, 0]), np.abs(h[:, 2])
    under = lambda v, rv, w, rw: np.exp(-(((h[:, 1] - v) / rv) ** 2) - ((a - w) / rw) ** 2) * front
    mix(c, [0.20, 0.13, 0.10], under(0.108 + (a - 0.14) * 0.5, 0.026, 0.150, 0.034) * 0.55)
    mix(c, [0.58, 0.56, 0.43], under(0.160, 0.013, 0.145, 0.030) * 0.35 + under(0.014, 0.015, 0.145, 0.035) * 0.30)
    slate = (c[:, 2] > c[:, 0] * 1.05) & (c[:, 1] > c[:, 0])
    c[slate] = flesh[slate]
    c *= (1 - 0.5 * step(-0.012, -0.045, h[:, 1]))[:, None]
    # Skull under the hat and hair.
    mix(c, [0.13, 0.085, 0.06], np.maximum(step(0.29, 0.315, h[:, 1]), step(1.95, 2.2, wide) * step(0.06, 0.12, h[:, 1])))
    undead(c, h, 0.25, 141)
    m, e = mouth_r(h[:, 2], h[:, 1]), eye_r(h[:, 2], h[:, 1])
    m[h[:, 0] < 0] = e[h[:, 0] < 0] = 9
    # Inside the mouth: gums at the edge, then black red.
    gum = step(1.03, 0.97, m)
    mix(c, [0.30, 0.085, 0.085], gum)
    mix(c, [0.085, 0.015, 0.022], step(0.93, 0.80, m))
    mix(c, [0.16, 0.05, 0.05], np.exp(-(((m - 1.05) / 0.05) ** 2)) * 0.6)
    # The glowing ball sits in a dark socket.
    mix(c, [0.24, 0.045, 0.045], step(2.3, 1.3, e) * 0.55)
    mix(c, [0.10, 0.02, 0.025], step(1.45, 1.0, e) * 0.9)
    out[rows] = c
    # Ears.
    rows = np.flatnonzero(kind == "ear")
    h = to_head(where[rows])
    c = bare(h * 1.2)
    ring = local[rows][:, 1]
    mix(c, [0.46, 0.13, 0.11], ragged(h, 22, 72, 0.0, 6) * 0.65)
    mix(c, [0.13, 0.04, 0.04], np.exp(-(((ring - 0.62) / 0.13) ** 2)) * 0.75 + step(0.42, 0.30, ring) * 0.7)
    mix(c, [0.56, 0.47, 0.36], np.exp(-(((ring - 0.93) / 0.07) ** 2)) * 0.55)
    out[rows] = c * (1 + 0.3 * noise(h, 40, 71))[:, None]
    # Lids for a blink and for death: a dark lash line over a bruised fold.
    rows = np.flatnonzero(kind == "eye")
    a, b = local[rows].T
    c = np.tile([0.40, 0.20, 0.17], (len(rows), 1)) * (0.95 + 0.5 * noise(where[rows], 70, 74) + 0.15 * b)[:, None]
    mix(c, [0.035, 0.012, 0.015], np.exp(-(((b + 0.30 - 0.25 * a * a) / 0.13) ** 2)))
    mix(c, [0.20, 0.08, 0.075], np.exp(-(((b - 0.45 + 0.3 * a * a) / 0.12) ** 2)) * 0.6 + step(0.8, 1.0, np.hypot(a, b)) * 0.7)
    out[rows] = c
    rows = np.flatnonzero(kind == "tooth")
    p = to_head(where[rows])
    c = np.tile([0.70, 0.60, 0.44], (len(rows), 1))
    mix(c, [0.45, 0.22, 0.14], step(0.35, 0.0, local[rows][:, 1]) * 0.8 + 0.2 * (np.abs(local[rows][:, 0] - 0.5) > 0.36))
    out[rows] = c * (1 + 0.35 * noise(p, 60, 75))[:, None]
    rows = np.flatnonzero(kind == "tongue")
    p = to_head(where[rows])
    c = np.tile([0.40, 0.095, 0.105], (len(rows), 1))
    mix(c, [0.16, 0.03, 0.04], np.exp(-((p[:, 2] / 0.006) ** 2)) * 0.7 + step(0.13, 0.09, p[:, 0]) * 0.7)
    out[rows] = c * (1 + 0.5 * noise(p, 70, 77))[:, None]
    rows = np.flatnonzero(kind == "neck")
    p = where[rows]
    c = bare(p)
    # Torn and bloody where the head comes off, dark down in the collar.
    torn = step(1.865, 1.90, p[:, 1] + 0.05 * noise(p, 18, 134))
    mix(c, [0.40, 0.035, 0.04], torn)
    mix(c, [0.34, 0.05, 0.05], step(1.80, 1.88, p[:, 1]) * ragged(p * [1, 0.3, 1], 14, 135, 0.0, 8))
    out[rows] = c * (0.72 + 0.28 * step(1.62, 1.80, p[:, 1]))[:, None]
    rows = np.flatnonzero(kind == "hair")
    h = to_head(where[rows])
    along, seed = local[rows].T
    # Strands run down each lock.
    lane = np.column_stack([np.arctan2(h[:, 2], h[:, 0] - 0.02) * 0.17, h[:, 1] * 0.10, seed * 0.05])
    streak = noise(lane, 210, 81) + 0.8 * noise(lane, 480, 82) + 0.3 * (seed - 0.5)
    c = np.tile([0.275, 0.175, 0.115], (len(rows), 1))
    mix(c, [0.50, 0.34, 0.21], step(0.02, 0.6, streak) * 0.95)
    mix(c, [0.125, 0.078, 0.055], step(-0.02, -0.5, streak) * 0.95)
    out[rows] = c * (0.72 + 0.5 * step(0.33, 0.20, h[:, 1]))[:, None]


def boots_and_hands(out, where, normal, local, kind):
    """Details the folded picture cannot carry round: soles, bare finger ends."""
    rows = np.flatnonzero(np.isin(kind, ("hand", "finger")))
    c, p = out[rows], where[rows]
    undead(c, p, 0.95, 142)
    out[rows] = c
    rows = np.flatnonzero(kind == "sole")
    p = where[rows]
    s = np.where(p[:, 2] > 0, 1, -1)
    foot = np.where((p[:, 2] > 0)[:, None], J["footR"], J["footL"])
    turn = np.arctan2((p[:, 2] - 0.342 * s) * s, (p[:, 0] - 0.05) * 0.5)
    c = np.tile([0.27, 0.205, 0.165], (len(rows), 1)) * (0.95 + 0.8 * noise(p, 28, 91))[:, None]
    lug = (np.sin(turn * 22) > 0.35) & (p[:, 1] < 0.034)
    c[lug] *= 0.12
    mix(c, [0.36, 0.25, 0.18], np.exp(-(((p[:, 1] - 0.080) / 0.012) ** 2)) * 0.8)
    mix(c, [0.10, 0.06, 0.05], np.exp(-(((p[:, 1] - 0.042) / 0.005) ** 2)) * 0.7)
    under = p[:, 1] < 0.004
    c[under] = np.array([0.20, 0.15, 0.12]) * (1 - 0.6 * (np.sin(p[under, 0] * 95) > 0.2))[:, None] * (1 + 0.4 * noise(p[under], 30, 92))[:, None]
    out[rows] = c
    # The toe cap: rubbed leather in front of a stitched seam, a welt above the sole.
    rows = np.flatnonzero(kind == "boot")
    p, c = where[rows], out[rows]
    x = p[:, 0] + 1.4 * np.maximum(p[:, 1] - 0.20, 0) - 0.4 * (np.abs(p[:, 2]) - 0.35) ** 2 / 0.12
    cap = step(0.150, 0.165, x)
    leather = np.array([0.36, 0.235, 0.17]) * (1 + 0.45 * noise(p, 22, 151) + 0.3 * noise(p, 75, 152) + 0.8 * (p[:, 1] - 0.17))[:, None]
    c += (leather - c) * (0.45 + 0.25 * cap)[:, None]
    mix(c, [0.52, 0.37, 0.27], cap * ragged(p, 24, 153, 0.12, 6) * 0.55)
    stitched(c, x - 0.146, p[:, 2] + p[:, 1], (0.62, 0.44, 0.26))
    stitched(c, x - 0.128, p[:, 2] + p[:, 1], (0.62, 0.44, 0.26))
    c *= (1 - 0.5 * step(0.108, 0.092, p[:, 1]))[:, None]
    out[rows] = c
    rows = np.flatnonzero(kind == "lace")
    out[rows] = np.array([0.40, 0.27, 0.18]) * (0.95 + 0.6 * noise(where[rows], 120, 93))[:, None]
    # Nails: a pale plate on the back of each fingertip, dark at its edge.
    rows = np.flatnonzero(kind == "finger")
    t, w = local[rows].T
    which, round_ = np.floor(w), w % 1
    # The first vertex of each ring looks up, away from the palm.
    off = np.abs((round_ + 0.5) % 1 - 0.5)
    c = out[rows]
    mix(c, [0.42, 0.075, 0.07], step(0.45, 0.80, t + 0.7 * noise(where[rows], 16, 95)) * 0.55)
    for k in (0.42, 0.66):
        mix(c, [0.16, 0.035, 0.04], np.exp(-(((t - k) / 0.018) ** 2)) * step(0.30, 0.15, off) * 0.55)
    d = np.hypot((t - 0.885) / 0.085, off / 0.135)
    mix(c, [0.16, 0.05, 0.045], step(1.30, 1.05, d) * 0.85)
    mix(c, [0.52, 0.36, 0.26], step(1.02, 0.88, d) * 0.9)
    out[rows] = c


_view = {}


def picture_spots(points, mode="head"):
    """Rest spots of trunk and head on the picture."""
    if not _view:
        d = np.load(HERE / "paint/pose.npz")
        _view.update(bones=dict(zip(d["names"], d["bones"])), m=d["proj"] @ d["view"])
    p = np.asarray(points, float)
    v = np.c_[p, np.ones(len(p))]
    if mode == "head":
        q = v @ _view["bones"]["head"].T
    else:
        t = step(0.94, 1.26, p[:, 1])[:, None]
        q = v @ _view["bones"]["hip"].T * (1 - t) + v @ _view["bones"]["torso"].T * t
    c = np.c_[q, np.ones(len(q))] @ _view["m"].T
    c = c[:, :3] / c[:, 3:]
    return np.column_stack([ZOOM * (c[:, 0] + 1) / 2 * W + LEFT, ZOOM * (1 - c[:, 1]) / 2 * H + TOP, -c[:, 2]])


FAMILY = {"cuff": "sleeve", "hem": "leg", "finger": "hand", "sole": "boot", "lace": "boot", "collar": "leaf", "welt": "vest", "buckle": "belt", "ridge": "shell", "lug": "shell", "liner": "shell", "tooth": "face", "tongue": "face", "ear": "face", "neck": "face"}

def paint_far(b, uv, near):
    used, face, bary = texels(b, uv, SIZE[b.lod])
    at = lambda v: (v[b.f[face]] * bary[:, :, None]).sum(1)
    where, normal = at(b.v), unit(at(normals(b.v, b.f)))
    kind = b.part[b.f[face][:, 0]]
    _, p, n, k, colour = near
    family = lambda a: np.array([FAMILY.get(x, x) for x in a])
    fk, fn = family(kind), family(k)
    out = np.zeros((len(where), 3))
    for part in np.unique(fk):
        mine, his = fk == part, np.flatnonzero(fn == part)
        his = his[colour[his].max(1) > 0.16] if part in ("sleeve", "leg", "hand") else his
        his = his[:: max(1, len(his) // 150000)]
        _, i = cKDTree(np.c_[p[his], n[his] * 0.10]).query(np.c_[where[mine], normal[mine] * 0.10], k=5 if b.lod == 1 else 12)
        out[mine] = colour[his][i].mean(1)
    if True:
        h = to_head(where)
        rows = (kind == "face") & (h[:, 0] > 0.05)
        e, m = eye_r(h[:, 2], h[:, 1]), mouth_r(h[:, 2], h[:, 1])
        c = out[rows]
        mix(c, [0.10, 0.02, 0.03], step(1.0, 0.8, m[rows]))
        mix(c, [0.86, 0.76, 0.58], step(1.0, 0.9, m[rows]) * step(0.55, 0.65, m[rows]) * (np.abs(h[rows, 1] - MOUTH_V) > 0.022) * 0.5)
        mix(c, [0.12, 0.03, 0.04], step(1.9, 1.4, e[rows]))
        out[rows] = c
    return used, where, normal, kind, out


def main():
    CACHE.mkdir(parents=True, exist_ok=True)
    near = None
    for lod in range(3):
        b = body.sculpt(lod)
        uv = unwrap(b, SIZE[lod])
        done = paint_near(b, uv) if lod == 0 else paint_far(b, uv, near)
        near = near or done
        used = done[0]
        image = spread(done[4], used, SIZE[lod])
        path = WEB / f"skin.inf.alpha-worker.lod{lod}.webp"
        Image.fromarray(image).save(path, quality=88, method=5)
        flat = [(i, body.NAMES.index(n), w) for i, row in enumerate(b.w) for n, w in row]
        # glTF exporters flip v; Blender's origin is bottom left.
        up = uv * [1, -1] + [0, 1]
        np.savez(CACHE / f"alpha-worker.lod{lod}.npz", v=b.v, f=b.f, uv=up.reshape(-1, 2), w=np.array(flat), role=b.role)
        print(lod, len(b.f), "triangles", f"{used.mean():.2f} of the map used", path.stat().st_size // 1024, "KB")


if __name__ == "__main__":
    main()
