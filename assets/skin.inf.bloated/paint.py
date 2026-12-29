"""Atlas of the bloated infected, taken from its target picture.

The picture (paint/target.webp) shows the figure bench's idle view (paint/pose.npz holds that
camera and pose). Every body part is laid into the picture with its own marks. What the camera
cannot see continues the seen paint: mirrored about the edge of the seen range, so cloth, blood
and seams run on around the figure without a border. The face is painted from its good half on
both sides. LOD1 and LOD2 take over LOD0's finished surface.
"""

from pathlib import Path
import json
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
import sculpt
from sculpt import ARM, EYE, FOOT, GUM, HAIR, HEAD, HEM, LEG, LOCK, SHIRT, SLEEVE, TONGUE, TOOTH, TROUSERS, NECK, SPREAD, vertex_normals

CACHE = HERE.parents[1] / ".cache/assets/figures"
W, H = 1085, 1450
SIZE = [2048, 512, 256]

# Spots of the posed body in the bench view and the same spots in the picture, per part.
MARKS = {
    "trunk": [((555, 540), (600, 505)), ((665, 415), (645, 240)), ((425, 440), (335, 300)), ((350, 530), (250, 420)), ((385, 600), (340, 565)),
              ((395, 700), (352, 690)), ((420, 790), (345, 800)), ((450, 900), (380, 895)), ((745, 480), (775, 345)), ((780, 550), (815, 450)),
              ((810, 640), (850, 580)), ((835, 740), (888, 690)), ((835, 800), (898, 790)), ((590, 985), (640, 968)), ((500, 985), (500, 938)),
              ((830, 850), (858, 868)), ((740, 935), (790, 925)), ((620, 780), (640, 760)), ((600, 620), (640, 590))],
    "sleeveR": [((350, 530), (240, 412)), ((270, 550), (170, 428)), ((212, 655), (125, 560)), ((208, 760), (118, 650)), ((225, 860), (120, 735)),
                ((300, 835), (215, 688)), ((415, 805), (332, 728)), ((390, 620), (332, 590)), ((310, 680), (220, 560))],
    "armR": [((240, 900), (122, 830)), ((265, 935), (172, 900)), ((320, 830), (220, 712)), ((420, 830), (322, 785)), ((400, 900), (272, 825)),
             ((525, 960), (392, 845)), ((495, 1030), (350, 945)), ((420, 1000), (255, 938)), ((380, 920), (240, 850))],
    "sleeveL": [((710, 395), (725, 238)), ((820, 440), (790, 305)), ((955, 585), (908, 492)), ((820, 640), (868, 565)), ((780, 500), (830, 420)), ((850, 530), (840, 400))],
    "armL": [((860, 650), (888, 590)), ((930, 615), (912, 515)), ((980, 700), (936, 600)), ((970, 780), (975, 690)), ((905, 880), (920, 732)),
             ((940, 885), (945, 768)), ((840, 690), (882, 615)), ((868, 850), (908, 720))],
    "legR": [((335, 950), (262, 962)), ((312, 1090), (250, 1150)), ((400, 1130), (370, 1205)), ((520, 1108), (505, 1188)), ((540, 1000), (550, 1010)), ((430, 1060), (400, 1080))],
    "legL": [((805, 920), (815, 900)), ((808, 1000), (805, 1010)), ((793, 1078), (745, 1145)), ((665, 1112), (635, 1168)), ((532, 1048), (565, 1145)), ((580, 1000), (590, 1070)), ((690, 1010), (700, 1040))],
    "footR": [((345, 1120), (278, 1195)), ((375, 1188), (270, 1300)), ((390, 1195), (285, 1322)), ((418, 1197), (318, 1325)), ((452, 1198), (357, 1326)), ((492, 1197), (405, 1324)),
              ((545, 1185), (462, 1320)), ((552, 1165), (490, 1285)), ((520, 1120), (478, 1215)), ((450, 1118), (380, 1208))],
    "footL": [((600, 1072), (522, 1195)), ((620, 1118), (532, 1262)), ((780, 1076), (722, 1155)), ((735, 1160), (742, 1328)), ((725, 1120), (720, 1262)), ((785, 1158), (790, 1312)),
              ((808, 1143), (815, 1303)), ((826, 1115), (833, 1283)), ((800, 1090), (780, 1200)), ((700, 1090), (650, 1190))],
}
# The good half of the face: rest spots before the head's enlargement (x, y, distance from the middle).
FACE = [
    ((0.130, 1.426, 0.062), (508, 317)), ((0.135, 1.418, 0.030), (538, 322)), ((0.115, 1.432, 0.098), (476, 318)), ((0.140, 1.462, 0.062), (508, 284)), ((0.150, 1.455, 0.020), (550, 285)),
    ((0.110, 1.478, 0.105), (468, 290)), ((0.192, 1.400, 0.0), (580, 308)), ((0.165, 1.392, 0.034), (552, 332)), ((0.148, 1.440, 0.0), (568, 286)), ((0.166, 1.378, 0.0), (583, 343)),
    ((0.158, 1.372, 0.040), (556, 356)), ((0.128, 1.325, 0.080), (533, 398)), ((0.122, 1.325, 0.068), (541, 398)), ((0.150, 1.368, 0.0), (585, 353)), ((0.135, 1.273, 0.040), (556, 424)), ((0.140, 1.270, 0.0), (590, 420)), ((0.152, 1.252, 0.0), (590, 438)), ((0.145, 1.232, 0.0), (590, 460)),
    ((0.120, 1.205, 0.0), (590, 490)), ((0.0, 1.397, 0.185), (376, 335)), ((0.0, 1.440, 0.178), (372, 304)), ((0.0, 1.350, 0.175), (390, 384)), ((0.105, 1.345, 0.130), (470, 375)),
    ((0.125, 1.385, 0.085), (500, 350)), ((0.070, 1.300, 0.160), (430, 420)), ((0.110, 1.240, 0.090), (500, 465)), ((0.125, 1.520, 0.0), (552, 222)), ((0.110, 1.510, 0.060), (505, 235)),
    ((0.060, 1.490, 0.115), (450, 262)), ((0.060, 1.400, 0.150), (420, 335)),
]
# The picture's own hands cover belly and thigh.
LIMBS = [
    [(100, 690), (265, 660), (350, 740), (345, 800), (415, 830), (395, 975), (262, 985), (150, 930), (100, 795)],
    [(880, 545), (1000, 560), (1000, 785), (912, 795), (892, 690)],
]
NAMES = ("trunk", "legL", "legR", "sleeveL", "sleeveR", "armL", "armR", "footL", "footR", "face")


@njit
def raster(tri, w, h):
    """Nearest face and barycentric weights per pixel. tri: x, y, depth (larger is closer)."""
    face = np.full((h, w), -1, np.int32)
    depth = np.full((h, w), -1e9, np.float64)
    bary = np.zeros((h, w, 3), np.float64)
    for i in range(len(tri)):
        a, b, c = tri[i]
        det = (b[0] - a[0]) * (c[1] - a[1]) - (b[1] - a[1]) * (c[0] - a[0])
        if abs(det) < 1e-9:
            continue
        x0, x1 = max(0, int(min(a[0], b[0], c[0]) - 1)), min(w - 1, int(max(a[0], b[0], c[0]) + 1))
        y0, y1 = max(0, int(min(a[1], b[1], c[1]) - 1)), min(h - 1, int(max(a[1], b[1], c[1]) + 1))
        for y in range(y0, y1 + 1):
            for x in range(x0, x1 + 1):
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


def texels(faces, uv, size):
    """Used texels of an atlas with their face and weights. UV origin is bottom left."""
    flat = np.zeros((len(faces), 3, 3))
    flat[:, :, 0] = uv[:, :, 0] * size
    flat[:, :, 1] = (1 - uv[:, :, 1]) * size
    face, _, bary = raster(flat, size, size)
    used = face >= 0
    return used, face[used], bary[used]


def sample(image, x, y):
    return np.stack([map_coordinates(image[:, :, i], [y, x], order=1, mode="nearest") for i in range(3)], 1)


def noise(p, freq, seed):
    """Smooth value noise in rest space."""
    rng = np.random.default_rng(seed)
    grid = rng.random((32, 32, 32))
    q = (p * freq) % 32
    return map_coordinates(grid, q.T, order=1, mode="grid-wrap") - 0.5


LUMA = np.array([0.3, 0.6, 0.1])



def smoothstep(a, b, x):
    t = np.clip((x - a) / (b - a), 0, 1)
    return t * t * (3 - 2 * t)


def mix(c, tint, amount):
    c += (np.asarray(tint, float) - c) * np.clip(amount, 0, 1)[:, None]


def blob(p, freq, seed, edge, sharp=12):
    """Ragged patches: 0 outside, 1 inside."""
    return np.clip((noise(p, freq, seed) + noise(p, freq * 3, seed + 1) * 0.4 - edge) * sharp, 0, 1)


def tile(target, box, u, v):
    """A patch of the picture, repeated by mirroring. u and v in picture pixels."""
    x0, y0, x1, y1 = box
    fold = lambda t, n: np.abs((t + n) % (2 * n) - n)
    return sample(target, x0 + fold(u, x1 - x0), y0 + fold(v, y1 - y0))


def bleed(target, out, p, amount):
    """Soaked blood out of the picture, never one flat red."""
    wet = tile(target, (625, 520, 680, 620), (p[:, 2] + p[:, 0]) * 420 + 30 * noise(p, 9, 150), p[:, 1] * 420 + 30 * noise(p, 9, 151))
    wet = wet * (0.62 + 0.9 * noise(p, 22, 152))[:, None]
    out += (wet - out) * np.clip(amount, 0, 1)[:, None]


def groups(part, z):
    """Which marks and which picture range a texel belongs to."""
    out = np.full(len(part), -1)
    right = z > 0
    for kinds, left, r in (((SHIRT, HEM), 0, 0), ((TROUSERS, LEG), 1, 2), ((SLEEVE,), 3, 4), ((ARM,), 5, 6), ((FOOT,), 7, 8), ((HEAD,), 9, 9)):
        rows = np.isin(part, kinds)
        out[rows] = np.where(right[rows], r, left)
    return out


def skinned(b):
    """Every corner's matrix in the picture's pose, and that pose."""
    pose = np.load(HERE / "paint/pose.npz")
    bones = {n: m.copy() for n, m in zip(pose["names"], pose["bones"])}
    for side, s in (("L", -1), ("R", 1)):
        for name in ("arm", "foreArm", "hand"):
            bones[name + side][:, 3] += bones["torso"][:, 2] * SPREAD * s
    stack = np.array([bones[n] for n in b.names])
    return (stack[np.array(b.ids)] * np.array(b.w)[:, :, None, None]).sum(1), pose


def idle(b, corners=None):
    """The body in the picture's pose, and that camera's screen coordinates."""
    skin, pose = skinned(b)
    posed = np.einsum("vij,vj->vi", skin, np.c_[np.array(b.v) if corners is None else corners, np.ones(len(b.v))])
    clip = np.c_[posed, np.ones(len(posed))] @ (pose["proj"] @ pose["view"]).T
    screen = clip[:, :3] / clip[:, 3:]
    return posed, np.column_stack([(screen[:, 0] + 1) / 2 * W, (1 - screen[:, 1]) / 2 * H, -screen[:, 2]]), pose["eye"]


# The upright axis each part is wrapped around: x, z at the bottom and top height.
AXES = {0: ((0.0, 0.5, 0.0), (0.0, 1.3, 0.0)), 2: ((-0.028, 0.13, 0.238), (-0.02, 0.6, 0.195)), 4: ((0.03, 0.83, 0.495 - SPREAD), (0.0, 1.05, 0.35 - SPREAD)),
        6: ((0.10, 0.45, 0.49 - SPREAD), (0.03, 0.8, 0.51 - SPREAD)), 8: ((-0.03, 0.0, 0.245), (-0.03, 0.3, 0.235))}


def wrap(p, group):
    s = -1 if group in (1, 3, 5, 7) else 1
    a, c = (np.array(v) for v in AXES[group + (1 if s < 0 else 0)])
    t = (p[:, 1] - a[1]) / (c[1] - a[1])
    axis = a + (c - a) * t[:, None]
    angle = np.arctan2(p[:, 2] * s - axis[:, 2], p[:, 0] - axis[:, 0])
    if group == 8 or group == 7:
        angle = np.arctan2(p[:, 2] * s - axis[:, 2], (p[:, 0] - axis[:, 0]) * 0.6)
    return angle, p[:, 1]


def carry_on(where, colour, amount, group, bins=26):
    """Unseen texels mirror the seen paint about the edges of the seen range at their height."""
    radius = {0: 0.40, 2: 0.18, 4: 0.18, 6: 0.12, 8: 0.16}[group]
    angle, height = wrap(where, group)
    seen = amount > 0.85
    # A round part has no first angle: start opposite the middle of what is seen.
    middle = np.arctan2(np.sin(angle[seen]).mean(), np.cos(angle[seen]).mean())
    angle = (angle - middle + np.pi) % (2 * np.pi) - np.pi
    low, high = height[seen].min(), height[seen].max()
    slot = np.clip(((height - low) / (high - low) * bins).astype(int), 0, bins - 1)
    first, last = np.full(bins, np.nan), np.full(bins, np.nan)
    for i in range(bins):
        mine = angle[seen & (slot == i)]
        if len(mine) > 80:
            first[i], last[i] = np.percentile(mine, [3, 97])
    good = ~np.isnan(first)
    at = np.arange(bins)
    soft = lambda v: np.convolve(np.pad(np.interp(at, at[good], v[good]), 3, mode="edge"), np.ones(7) / 7, "valid")
    spot = np.clip((height - low) / (high - low) * bins - 0.5, 0, bins - 1)
    first, last = (np.interp(spot, at, soft(v)) for v in (first, last))
    span = np.maximum(last - first, 0.5)
    tree = cKDTree(np.c_[angle[seen] * radius, height[seen]])

    def reach(angle):
        folded = first + np.abs((angle - first + span) % (2 * span) - span)
        _, pick = tree.query(np.c_[folded * radius, np.clip(height, low, high)], k=3)
        return colour[seen][pick].mean(1)

    # Both ways around meet at the far side: let them run into each other raggedly.
    other = reach(angle - 2 * np.pi * np.sign(angle))
    near = (np.abs(angle) - np.pi) * radius / 0.09 + (noise(where, 14, 77) + noise(where, 40, 78) * 0.5) * 1.6
    share = np.where(angle > 0, 0.5 + 0.5 * np.tanh((near + 0.0) * 3), 0.5 + 0.5 * np.tanh((near - 0.0) * 3)) * (np.abs(angle) > np.pi - 0.25 / radius * 0.5)
    share = np.where(angle > 0, share, 0) + 0.0
    return reach(angle) * (1 - share[:, None]) + other * share[:, None]


def face_paint(target, p, normal):
    """Skin of the head from the picture's good half, on both sides alike but not the same."""
    q = sculpt.reduced(p)
    spots = np.array([a for a, _ in FACE])
    pixels = np.array([b for _, b in FACE], float)
    mapping = RBFInterpolator(spots, pixels, kernel="thin_plate_spline", smoothing=2e-6)
    local = np.column_stack([q[:, 0], q[:, 1], np.abs(q[:, 2])])
    at = mapping(local)
    at[:, 0] = np.minimum(at[:, 0], 592)
    colour = sample(target, at[:, 0] - 0.5, at[:, 1] - 0.5)
    left = q[:, 2] < -0.01
    # Break the likeness: other blood, greener cheek.
    red = left & (colour[:, 0] > colour[:, 1] * 1.7)
    cheek = left * smoothstep(0.06, 0.10, -q[:, 2]) * (q[:, 1] < 1.40)
    green = tile(target, (485, 355, 525, 440), q[:, 0] * 900, q[:, 1] * 900)
    amount = cheek * np.clip(red + 0.0, 0, 1) * blob(p, 14, 90, -0.12, 9)
    colour += (green - colour) * amount[:, None]
    mix(colour, [0.42, 0.07, 0.08], left * blob(p, 16, 92, 0.20, 9) * 0.65 * (q[:, 1] < 1.48))
    # Beyond the ears and under the chin: neck skin of the picture.
    neck = tile(target, (440, 440, 520, 490), np.arctan2(q[:, 2], q[:, 0]) * 95 + 55 * noise(p, 9, 94), q[:, 1] * 560 + 55 * noise(p, 11, 95) + q[:, 2] * 160)
    away = np.maximum(smoothstep(0.02, -0.03, q[:, 0]) * (np.abs(q[:, 2]) < 0.160), smoothstep(1.235, 1.205, q[:, 1]))
    colour += (neck * 0.9 - colour) * away[:, None]
    # Nobody sees the throat in the picture: the dead green of the cheeks runs on.
    throat = np.maximum(smoothstep(-0.35, -0.75, normal[:, 1]), smoothstep(1.225, 1.19, q[:, 1])) * (q[:, 1] < 1.26)
    skin = np.array([0.33, 0.35, 0.27]) * (1 + 0.6 * noise(p, 18, 160) + 0.35 * noise(p, 60, 161))[:, None]
    colour += (skin - colour) * (throat * 0.85)[:, None]
    mix(colour, [0.27, 0.05, 0.045], smoothstep(1.205, 1.185, q[:, 1]) * 0.85)
    # The slate backdrop is never skin.
    slate = (colour[:, 2] > colour[:, 0] * 1.05) & (colour[:, 1] > colour[:, 0])
    colour[slate] = neck[slate] * 0.8
    # Ears: flesh like the cheeks, a red rim and a dark fold inside.
    shell = (q[:, :2] - [-0.004, 1.394]) / [0.040, 0.056]
    ear = smoothstep(1.12, 0.95, np.linalg.norm(shell, axis=1)) * smoothstep(0.146, 0.158, np.abs(q[:, 2]))
    flesh = np.array([0.42, 0.235, 0.205]) * (1 + 0.5 * noise(p, 30, 96) + 0.3 * noise(p, 90, 97))[:, None]
    colour += (flesh - colour) * (ear * 0.92)[:, None]
    ring = np.linalg.norm((q[:, :2] - [0.008, 1.397]) / [0.020, 0.032], axis=1)
    ear_x, ear_y = q[:, 0] + 0.004, q[:, 1] - 1.394
    round_ = np.arctan2(ear_y / 0.056, -ear_x / 0.040)
    rim = np.linalg.norm(shell, axis=1)
    upper = smoothstep(-1.5, -0.7, round_) * smoothstep(2.9, 2.3, round_)
    mix(colour, [0.56, 0.33, 0.28], ear * np.exp(-(((rim - 0.90) / 0.10) ** 2)) * upper * 0.85)
    mix(colour, [0.17, 0.060, 0.058], ear * np.exp(-(((rim - 0.70) / 0.085) ** 2)) * upper * 0.9)
    # The inner fold forks upwards; the shell below it opens to the front.
    fork = np.abs(ear_x + 0.006 + 0.16 * np.maximum(ear_y, 0)) + np.maximum(np.abs(ear_y - 0.004) - 0.026, 0)
    mix(colour, [0.58, 0.34, 0.29], ear * smoothstep(0.0075, 0.003, fork) * 0.8)
    shell_low = np.hypot((ear_x - 0.012) / 0.0115, (ear_y + 0.010) / 0.016)
    mix(colour, [0.17, 0.055, 0.052], ear * smoothstep(1.25, 0.5, shell_low) * 0.75)
    mix(colour, [0.50, 0.20, 0.17], ear * smoothstep(-0.028, -0.040, ear_y) * 0.6)
    # The cavity is dark red-black.
    deep = sculpt.ball((0.125, 1.320, 0), (0.095, 0.050, 0.066))[0](q)
    hole = smoothstep(0.007, 0.002, np.abs(deep)) * (q[:, 0] < 0.146) * (q[:, 0] > 0.0)
    pale = smoothstep(0.022, 0.012, np.abs(deep)) * (colour[:, 1] > 0.30) * (np.abs(q[:, 1] - 1.32) < 0.053)
    mix(colour, [0.36, 0.10, 0.11], pale * (np.abs(q[:, 2]) < 0.078))
    mix(colour, [0.115, 0.018, 0.026], hole)
    # Sockets sink into shadow around the glowing eyes.
    socket = np.linalg.norm((np.abs(q[:, 2])[:, None] * [0, 0, 1] + q * [1, 1, 0] - [0.14, 1.426, 0.062]) / [0.06, 0.025, 0.046], axis=1)
    mix(colour, [0.13, 0.03, 0.035], smoothstep(1.02, 0.70, socket) * 0.70)
    return colour



def strands(streak):
    c = np.tile([0.285, 0.098, 0.080], (len(streak), 1))
    mix(c, [0.60, 0.265, 0.190], smoothstep(0.02, 0.60, streak))
    mix(c, [0.105, 0.032, 0.032], smoothstep(-0.02, -0.45, streak))
    return c


def hair_paint(p):
    """Red-brown strands running from the brow over the crown to the nape."""
    q = sculpt.reduced(p)
    along = np.arctan2(q[:, 1] - 1.40, q[:, 0] + 0.02) * 0.15
    across = np.arctan2(q[:, 2], np.maximum(q[:, 1] - 1.30, 0.02)) * 0.17
    lane = np.column_stack([across + 0.012 * noise(p, 14, 70), along * 0.10, along * 0.05])
    return strands(noise(lane, 170, 71) + noise(lane, 420, 72) * 0.8 + noise(p, 16, 73) * 0.5 - 0.12)


def without_rim(target):
    """The picture's orange rim light is no paint: fill it from the cloth and skin beside it."""
    r, g, b = target.transpose(2, 0, 1)
    rim = (r > 0.45) & (g > 0.45 * r) & (b < 0.56 * r) & (r - b > 0.20)
    # Skin is warm by itself: there only the glare counts.
    rim[1130:] &= r[1130:] > 0.80
    # The burst belly glows orange itself.
    rim[690:830, 795:900] = False
    rim = cv2.dilate(rim.astype(np.uint8), np.ones((7, 7), np.uint8))
    plain = cv2.inpaint(np.rint(target * 255).astype(np.uint8), rim, 5, cv2.INPAINT_TELEA)
    return plain.astype(np.float32) / 255


def paint_lod0(b, uv):
    points, faces, part = np.array(b.v), np.array(b.f), np.array(b.part)
    target = np.asarray(Image.open(HERE / "paint/target.webp").convert("RGB")).astype(np.float32) / 255
    # The picture is laid out larger than it was drawn: give its edges their bite back.
    target = np.clip(target + 0.75 * (target - cv2.GaussianBlur(target, (0, 0), 2.2)) + 0.25 * (target - cv2.GaussianBlur(target, (0, 0), 7)), 0, 1)
    cloth = without_rim(target)
    posed, screen, eye = idle(b)
    used, face, bary = texels(faces, uv, SIZE[0])
    at = lambda values: (values[faces[face]] * bary[:, :, None]).sum(1)
    unit = lambda v: v / np.maximum(np.linalg.norm(v, axis=1, keepdims=True), 1e-9)
    where, normal, spot = at(points), unit(at(vertex_normals(points, faces))), at(screen)
    facing = (unit(at(vertex_normals(posed, faces))) * unit(eye - at(posed))).sum(1)
    kind = part[face]
    group = groups(kind, points[faces[:, 0]][face][:, 2])
    # Trousers share one seat: the middle divides them.
    seat = kind == TROUSERS
    group[seat] = np.where(where[seat, 2] > 0, 2, 1)
    owner = groups(part, points[faces].mean(1)[:, 2])
    hands = np.zeros((H, W), np.uint8)
    cv2.fillPoly(hands, [np.array(shape) for shape in LIMBS], 1)
    hands = cv2.dilate(hands, np.ones((9, 9), np.uint8))
    out, unseen, picture = np.zeros((len(face), 3)), np.zeros(len(face)), np.full((len(face), 2), -999.0)
    done = {}
    # The right side first: the left borrows what it cannot show.
    for g in (0, 2, 1, 4, 3, 6, 5, 8, 7):
        rows = np.flatnonzero(group == g)
        marks = np.array(MARKS[NAMES[g]], float)
        shift = RBFInterpolator(marks[:, 0], marks[:, 1] - marks[:, 0], kernel="thin_plate_spline", smoothing=20.0)
        pixel = spot[rows, :2] + shift(spot[rows, :2])
        _, depth, _ = raster(screen[faces[owner == g]], W, H)
        here = [spot[rows, 1] - 0.5, spot[rows, 0] - 0.5]
        front = map_coordinates(maximum_filter(depth, 3), here, order=0) - spot[rows, 2] < 0.0008
        near = np.where(depth > -1e8, depth, depth[depth > -1e8].min())
        behind = map_coordinates((maximum_filter(near, 9) - near > 0.004).astype(np.uint8), here, order=0) > 0
        colour = sample(cloth, pixel[:, 0] - 0.5, pixel[:, 1] - 0.5)
        amount = smoothstep(0.30, 0.55, facing[rows]) * front * ~behind
        # The slate backdrop is no paint.
        r, gr, bl = colour.T
        amount *= ~((bl > r * 1.05) & (gr > r))
        if g == 5:
            # The camera grazes the left forearm: the right one lends its skin.
            amount *= smoothstep(0.66, 0.62, where[rows, 1])
        if g in (0, 1, 2):
            amount *= map_coordinates(hands, [pixel[:, 1] - 0.5, pixel[:, 0] - 0.5], order=0) == 0
        amount *= (pixel[:, 0] > 1) & (pixel[:, 0] < W - 2) & (pixel[:, 1] < H - 2)
        mirrored = where[rows] * [1, 1, -1]
        if g in (0, 2, 4, 6, 8):
            rest = carry_on(where[rows], np.c_[colour, pixel], amount, g)
            mirrored_pixel, rest = rest[:, 3:], rest[:, :3]
            if g == 6:
                # The camera sees little of the forearm: wrap it in the picture's own skin.
                angle, _ = wrap(where[rows], g)
                fold = noise(where[rows], 8, 87) * 14
                skin = tile(cloth, (165, 718, 300, 790), angle * 100 + fold, where[rows][:, 1] * 760 + fold)
                rest = rest * 0.12 + skin * 0.88
            done[g] = where[rows], normal[rows], None
        else:
            sp, sn, sc = done[g + 1]
            _, pick = cKDTree(np.c_[sp, sn * 0.04]).query(np.c_[mirrored, normal[rows] * [1, 1, -1] * 0.04])
            rest = sc[pick]
        rest = rest * (0.90 + 0.22 * noise(where[rows], 6, 40 + g) + 0.10 * noise(where[rows], 90, 41))[:, None]
        a = amount[:, None]
        if g == 0:
            unseen[rows] = cKDTree(where[rows][amount > 0.6]).query(where[rows], distance_upper_bound=0.3)[0].clip(0, 0.3)
            # The seam runs on with the paint it lies in.
            picture[rows] = np.where((amount > 0.5)[:, None], pixel, mirrored_pixel)
        out[rows] = rest * (1 - a) + colour * a
        if g in (2, 4, 6, 8):
            done[g] = where[rows], normal[rows], out[rows]
    p = where
    shirt = np.isin(kind, (SHIRT, HEM))
    angle = np.arctan2(p[:, 2], p[:, 0]) * 310
    # Turned and bent away from the axes, or the patches' edges would run in steps.
    bent = p @ np.array([[0.80, 0.36, -0.48], [-0.60, 0.48, -0.64], [0.0, 0.80, 0.60]]).T
    bent = bent + 0.035 * np.column_stack([noise(bent, 13, 350 + k) for k in range(3)]) + 0.014 * np.column_stack([noise(bent, 41, 353 + k) for k in range(3)])
    # The back is cloth of its own: the picture's fabrics in new patches, with folds and blood.
    # It also takes over where the picture's own hand covers the belly: mirrored paint would show its axis there.
    rear = np.maximum(smoothstep(-0.02, -0.13, p[:, 0] + 0.10 * noise(p, 7, 58)), smoothstep(0.012, 0.070, unseen + 0.05 * noise(bent, 22, 59)) * (p[:, 1] < 1.12) * smoothstep(-0.10, 0.02, p[:, 2])) * shirt
    ragged = lambda freq, seed, edge: np.clip((noise(bent, freq, seed) + 0.45 * noise(bent, freq * 3.1, seed + 1) + 0.22 * noise(bent, freq * 9.7, seed + 2) - edge) * 22, 0, 1)
    large = lambda freq, seed, edge: np.clip((noise(bent, freq, seed) + 0.50 * noise(bent, freq * 3.1, seed + 1) + 0.24 * noise(bent, freq * 8.3, seed + 2) + 0.12 * noise(bent, freq * 21, seed + 3) - edge) * 15, 0, 1)
    back = np.tile([0.41, 0.325, 0.40], (len(p), 1)) * (1 + 0.35 * noise(p, 5, 360))[:, None]
    mix(back, [0.47, 0.385, 0.40], large(2.6, 361, 0.06) * 0.8)
    mix(back, [0.29, 0.285, 0.25], large(2.4, 364, 0.21) * 0.6)
    # One torn dark patch comes down from the collar and over a shoulder, a second one lies above the hem.
    dark = np.maximum(large(3.3, 367, 0.15), np.clip((p[:, 1] - 1.165 + 0.42 * p[:, 2] + 0.30 * noise(bent, 7, 370) + 0.14 * noise(bent, 21, 371) + 0.06 * noise(bent, 60, 375)) * 30, 0, 1))
    brown = np.array([0.195, 0.128, 0.126]) * (1 + 0.55 * noise(bent, 15, 376) + 0.45 * noise(bent, 52, 377))[:, None]
    # Coarse threads and creases of the picture's dark cloth, or it blurs up close.
    coarse = tile(target, (285, 515, 335, 610), bent[:, 0] * 775, bent[:, 1] * 775) @ LUMA
    brown *= ((coarse / coarse.mean()).clip(0.4, 2.2) ** 0.45 * (1 + 0.5 * relief(p) + 0.35 * noise(p, 95, 378)))[:, None]
    back += (brown - back) * (dark * 0.94)[:, None]
    # Worn through to the pale cloth in flecks, with small torn holes, as on the picture's shoulders.
    worn = np.clip((noise(bent, 19, 378) + 0.5 * noise(bent, 57, 379) - 0.20) * 22, 0, 1)
    mix(back, [0.47, 0.37, 0.40], dark * worn * 0.85)
    hole = noise(bent * [1, 0.7, 1], 11, 384) + 0.3 * noise(bent, 45, 385)
    mix(back, [0.52, 0.42, 0.42], smoothstep(0.36, 0.40, hole) * 0.6)
    mix(back, [0.12, 0.035, 0.035], smoothstep(0.39, 0.42, hole))
    # Blood that ran down and dried, soaked in at its edges.
    soaked = noise(bent * [1, 0.6, 1], 3.4, 372) + 0.35 * noise(bent, 13, 373) + 0.18 * noise(bent, 42, 374)
    mix(back, [0.24, 0.10, 0.11], smoothstep(0.08, 0.26, soaked) * 0.6)
    bleed(cloth, back, p, smoothstep(0.17, 0.30, soaked) * 0.75)
    side = smoothstep(-0.16, -0.04, p[:, 0]) * (p[:, 2] > 0) * smoothstep(0.98, 0.90, p[:, 1] + 0.10 * noise(p, 9, 262))
    # Below the right arm: the picture's own olive cloth, blood soaked into its folds.
    olive = tile(target, (455, 838, 535, 885), (p[:, 0] - 0.4 * p[:, 2]) * 775 + 22 * noise(p, 6, 270), p[:, 1] * 775 + 22 * noise(p, 6, 271)) @ LUMA
    olive = np.array([0.262, 0.262, 0.212]) * (((olive / olive.mean()) ** 0.28) * (1 + 0.40 * noise(p, 7, 263) + 0.18 * noise(p, 31, 272)))[:, None]
    out_of = lambda amount: (olive - back) * amount[:, None]
    back += out_of(side * 0.96)
    fallen = np.column_stack([p[:, 0] * 0.45 + p[:, 1] * 0.35, p[:, 1] * 1.1 + p[:, 0] * 0.75, p[:, 2] * 0.4])
    wet = noise(fallen, 9.5, 420) + 0.40 * noise(p, 26, 421) + 0.22 * noise(p, 70, 422)
    mix(back, [0.17, 0.065, 0.06], side * smoothstep(-0.08, 0.05, wet) * 0.75)
    bleed(cloth, back, p, side * smoothstep(-0.01, 0.09, wet) * 0.95)
    side = smoothstep(-0.16, -0.04, p[:, 0]) * (p[:, 2] < 0) * smoothstep(0.98, 0.90, p[:, 1] + 0.10 * noise(p, 9, 267))
    mix(back, np.array([0.54, 0.35, 0.41]) * (1 + 0.35 * noise(p, 12, 268))[:, None], side * 0.35)
    bleed(cloth, back, p, side * blob(p * [1, 0.5, 1], 8, 269, 0.16, 7) * 0.5)
    back *= (1 + 0.15 * noise(p * [1, 0.5, 1], 210, 63) + 0.17 * noise(p * [0.6, 1.6, 0.6], 130, 64))[:, None]
    flank = smoothstep(-0.22, -0.10, p[:, 0]) * (p[:, 2] > 0)
    back *= (1 + 1.35 * drapes(p) * (1 - flank) + 2.0 * drapes(p, FLANK, 0) * flank + 0.55 * relief(p))[:, None]
    # The weave and wrinkles of the shirt in the picture, on cloth of any colour.
    grain = tile(target, (560, 775, 700, 832), angle + 90 * noise(p, 4, 321), p[:, 1] * 775 + 90 * noise(p, 4, 322)) @ LUMA
    back *= ((grain / grain.mean()) ** 0.15)[:, None]
    out += (back - out) * rear[:, None]
    out *= (1 + np.isin(kind, (SHIRT, HEM)) * relief(p) * 0.35 * (1 - rear))[:, None]
    stitches(out, picture, p, shirt * np.where(p[:, 2] < 0, 1 - rear, smoothstep(0.030, 0.016, unseen)))
    # On the left shoulder the picture's rim-lit fold is no paint: the same pale cloth, worn, runs over it.
    rag = 0.05 * noise(p, 15, 480) + 0.03 * noise(p, 44, 485) + 0.012 * noise(p, 130, 486)
    fold = (kind == SHIRT) * smoothstep(-0.06, 0.0, p[:, 0] + rag) * smoothstep(0.226, 0.236, -p[:, 2] + rag) * smoothstep(0.955, 0.975, p[:, 1] + rag)
    pale = np.clip((p[:, 1] - 1.10 + 0.34 * noise(bent, 8, 487) + 0.16 * noise(bent, 25, 488) + 0.07 * noise(bent, 70, 489)) * 26, 0, 1)
    worn = np.array([0.440, 0.365, 0.490]) + (np.array([0.565, 0.475, 0.500]) - [0.440, 0.365, 0.490]) * pale[:, None]
    threads = tile(cloth, (240, 600, 316, 652), bent[:, 0] * 760, bent[:, 1] * 760) @ LUMA
    worn *= ((threads / threads.mean()) ** 0.28 * (1 + 0.35 * noise(p, 9, 483) + 0.25 * noise(p, 60, 484)) * (1 + 0.8 * relief(p) + 0.5 * drapes(p * [1, 1, -1], FLANK, 0)))[:, None]
    mix(worn, [0.20, 0.125, 0.125], np.clip((noise(bent, 9, 490) + 0.45 * noise(bent, 29, 491) + 0.2 * noise(bent, 80, 492) - 0.23) * 22, 0, 1) * 0.9)
    out += (worn - out) * (fold * 0.96)[:, None]
    # The collar's edge is torn and dark with sweat.
    edge = 1.28 - 0.104 * np.clip(p[:, 0] / 0.12, 0, 1)
    mix(out, [0.17, 0.105, 0.10], (kind == SHIRT) * smoothstep(-0.008, 0.004, p[:, 1] - edge + 0.022 * noise(p, 22, 264) + 0.012 * noise(p, 70, 265)) * np.where(out[:, 0] > out[:, 1] * 2.2, 0.25, 0.8))
    limb = kind == ARM
    # The lid of the collar is hidden by the neck until the head is lost: raw flesh round a pale spine.
    middle = np.hypot(p[:, 0] - 0.045, p[:, 2] * 0.8) + 0.02 * noise(p, 30, 172)
    raw = (kind == SHIRT) * smoothstep(0.55, 0.75, normal[:, 1]) * (p[:, 1] > 1.17) * smoothstep(0.100, 0.088, middle)
    meat = np.array([0.25, 0.035, 0.035]) * (1 + 1.5 * noise(p, 26, 170) + 0.7 * noise(p, 80, 171))[:, None]
    mix(meat, [0.50, 0.38, 0.29], smoothstep(0.028, 0.020, np.hypot(p[:, 0] - 0.012, p[:, 2])))
    mix(meat, [0.08, 0.01, 0.012], smoothstep(0.012, 0.007, np.hypot(p[:, 0] - 0.012, p[:, 2])) + smoothstep(0.024, 0.016, np.hypot(p[:, 0] - 0.082, p[:, 2])))
    out += (meat - out) * raw[:, None]
    # The outside of the sleeves was one mirrored hole: plain torn cloth with ragged dark patches.
    s = np.where(p[:, 2] > 0, 1, -1)
    turned = np.arctan2(p[:, 2] * s - 0.31, p[:, 0])
    outer = (kind == SLEEVE) * np.maximum(smoothstep(0.75, 1.15, turned), smoothstep(-0.9, -1.3, turned))
    across, down = (p[:, 0] + 0.18) * 260 + 14 * noise(p, 7, 100), (1.18 - p[:, 1]) * 250 + 14 * noise(p, 7, 101)
    pale = tile(cloth, (240, 600, 316, 652), across, down)
    dark = tile(cloth, (285, 515, 335, 610), across * 0.5, down)
    pale = 0.35 * pale + 0.65 * np.array([0.50, 0.415, 0.425]) * (1 + 0.30 * noise(p, 19, 330) + 0.26 * noise(p * [1, 0.5, 1], 210, 331) + 0.24 * noise(p * [0.6, 1.6, 0.6], 130, 332))[:, None]
    out += (pale - out) * outer[:, None]
    out += (0.4 * dark + 0.6 * np.array([0.175, 0.112, 0.112]) * (1 + 0.5 * noise(p, 90, 333))[:, None] - out) * (outer * ragged(5.2, 334, 0.05))[:, None]
    bleed(cloth, out, p, outer * blob(p, 9, 104, 0.18, 6) * 0.9)
    # In front the left sleeve is cut from the shoulder's cloth.
    out += (worn - out) * ((kind == SLEEVE) * (p[:, 2] < 0) * (1 - outer) * 0.94)[:, None]
    # Cloth bunched round the arm: dark creases, and the torn dark patch of the target runs over the shoulder seam.
    sleeve = kind == SLEEVE
    crease = np.abs(noise(p * [1.0, 2.8, 1.0], 9, 280) + 0.35 * noise(p, 30, 281))
    out *= (1 + sleeve * relief(p) * 0.45)[:, None]
    out *= np.where(sleeve, 0.80 + 0.24 * smoothstep(0.0, 0.12, crease) + 0.22 * noise(p, 170, 282), 1)[:, None]
    wide = np.abs(p[:, 2]) + 0.10 * noise(p, 9, 283) + 0.05 * noise(p, 31, 284)
    joint = np.where(sleeve, smoothstep(0.315, 0.285, wide), smoothstep(0.335, 0.365, wide) * smoothstep(0.88, 0.95, p[:, 1]) * (kind == SHIRT)) * smoothstep(0.10, -0.02, p[:, 0])
    out += (np.array([0.165, 0.105, 0.105]) * (1 + 0.5 * noise(p, 60, 285))[:, None] - out) * (joint * 0.92)[:, None]
    out = over_shoulder(b, out, p, kind, faces[face], bary)
    # The sleeves' torn ends are as grimy as the hem.
    mix(out, [0.150, 0.090, 0.088], sleeve * smoothstep(0.905, 0.865, p[:, 1] + 0.04 * noise(p, 17, 427) + 0.02 * noise(p, 60, 428)) * 0.85)
    rows = np.isin(kind, (HEM, SHIRT))
    under = (smoothstep(0.68, 0.575, p[:, 1] + 0.05 * noise(p, 9, 105) + 0.03 * noise(p, 30, 106)) * np.where(kind == HEM, 0.60, 0.8) * (1 - 0.8 * smoothstep(0.02, -0.10, p[:, 0])))[rows]
    # Below the belly the cloth runs inwards: follow the ground plane there.
    stain = tile(cloth, (560, 880, 700, 925), angle[rows] + 60 * noise(p[rows], 6, 107), 40 * noise(p[rows], 8, 108) + (p[rows, 1] + np.hypot(p[rows, 0], p[rows, 2])) * 300)
    # Its weave only: the picture's bright spots would come round again and again in a row.
    grey = stain @ LUMA
    q = p[rows]
    stain = np.array([0.41, 0.150, 0.165]) * ((grey / grey.mean()) ** 0.22 * (1 + 0.55 * noise(q, 7, 472) + 0.40 * noise(q, 19, 473) + 0.25 * noise(q, 60, 474)))[:, None]
    mix(stain, [0.19, 0.045, 0.05], np.clip((noise(q * [1, 1.6, 1], 6, 475) + 0.5 * noise(q, 21, 476) - 0.10) * 6, 0, 1) * 0.7)
    stain *= (1 + 0.8 * relief(q))[:, None]
    out[rows] += (stain - out[rows]) * under[:, None]
    # Behind the torn hem the belly lies in its shadow.
    out *= (1 - 0.22 * (kind == SHIRT) * smoothstep(0.60, 0.565, p[:, 1]))[:, None]
    # Worn cloth at the edge: grimy and dark where it frays, with pale threads hanging out of it.
    round_ = np.arctan2(p[:, 2], p[:, 0]) * 1.6
    loose = noise(np.column_stack([round_, p[:, 1] * 0.8, p[:, 1] * 0]), 26, 430) + 0.7 * noise(np.column_stack([round_, p[:, 1] * 0.6, p[:, 1] * 0 + 1]), 62, 431)
    behind = smoothstep(0.05, -0.08, p[:, 0])
    mix(out, [0.215, 0.135, 0.135], shirt * behind * smoothstep(0.64, 0.53, p[:, 1] + 0.10 * noise(p, 8, 432) + 0.05 * noise(p, 27, 433)) * 0.62)
    bleed(cloth, out, p, shirt * behind * smoothstep(0.66, 0.60, p[:, 1]) * blob(p * [1, 0.45, 1], 9, 434, 0.12, 8) * 0.8)
    mix(out, [0.10, 0.045, 0.045], (kind == HEM) * smoothstep(0.535, 0.470, p[:, 1] + 0.05 * loose) * 0.72)
    mix(out, [0.47, 0.37, 0.36], (kind == HEM) * smoothstep(0.545, 0.510, p[:, 1]) * smoothstep(0.30, 0.46, loose) * 0.40)
    # Seat and backs of the legs: the same olive cloth, with blood soaked in where it likes.
    rows = np.isin(kind, (TROUSERS, LEG))
    q = p[rows]
    weave = tile(cloth, (390, 990, 450, 1048), angle[rows] + 70 * noise(q, 5, 110), q[:, 1] * 775 + 60 * noise(q, 6, 111))
    weave *= (0.76 + 0.5 * noise(q, 7, 112) + 0.09 * noise(q, 120, 113))[:, None]
    slow = q * [1, 0.42, 1] + 0.02 * np.column_stack([noise(q, 24, 390 + k) for k in range(3)])
    torn = lambda freq, seed, edge: np.clip((noise(slow, freq, seed) + 0.4 * noise(slow, freq * 3.1, seed + 1) + 0.2 * noise(slow, freq * 9, seed + 2) - edge) * 16, 0, 1)
    leg = np.where(kind[rows] == LEG, 1, 0.35)
    mix(weave, [0.20, 0.145, 0.22], torn(5.0, 393, 0.17) * 0.75 * leg)
    mix(weave, [0.30, 0.31, 0.25], torn(6.0, 396, 0.14) * 0.6)
    stain = torn(8.5, 399, np.where(q[:, 0] < 0, 0.20, 0.12))
    mix(weave, [0.13, 0.04, 0.045], smoothstep(0.0, 0.5, stain) * 0.7)
    bleed(cloth, weave, q, smoothstep(0.3, 0.9, stain) * np.where(q[:, 0] < 0, 0.55, 0.9) * leg)
    # The belly's shadow lies on the front below it.
    shade = (1 - 0.35 * smoothstep(0.42, 0.55, q[:, 1]) * smoothstep(0.0, 0.10, q[:, 0]))[:, None]
    # The picture's own trouser legs, wrapped round these: blood, green and plum patches stay as large as they are there.
    front, shown = trouser_legs(cloth, hands, q)
    # The seat hangs out over them behind: it is cut from the same cloth.
    shown *= np.where(kind[rows] == LEG, 1, smoothstep(0.02, -0.08, q[:, 0]))
    out[rows] = (weave * (1 - shown[:, None]) + front * shown[:, None]) * shade
    # Dark plum cloth runs down between the legs.
    inner = smoothstep(0.15, 0.06, np.abs(q[:, 2]) + 0.09 * noise(q, 9, 293) + 0.05 * noise(q, 30, 294)) * smoothstep(0.02, 0.07, q[:, 0]) * smoothstep(0.24, 0.32, q[:, 1])
    plum = np.array([0.165, 0.115, 0.165]) * (1 + 0.7 * noise(q, 14, 295) + 0.45 * noise(q * [1, 0.4, 1], 60, 296))[:, None]
    plum *= np.where(kind[rows] == TROUSERS, 0.62, 1)[:, None]
    out[rows] += (plum - out[rows]) * (inner * 0.9 * (1 - shown))[:, None]
    # Folds: long ones hanging from hip to hem, short ones across the knee and where the hem bunches.
    out[rows] *= (1 + relief(q, 1.9, across=smoothstep(0.50, 0.42, q[:, 1])) * (1 - 0.55 * shown))[:, None]
    # No plum on the seat: from behind it would look like a garment of its own.
    seat_ = (kind[rows] == TROUSERS) * smoothstep(-0.02, -0.10, q[:, 0]) * smoothstep(1.02, 0.88, out[rows][:, 1] / np.maximum(out[rows][:, 2], 0.02)) * (out[rows][:, 0] < out[rows][:, 1] * 1.8)
    out[rows] += (np.array([0.235, 0.235, 0.175]) * (1 + 0.6 * noise(q, 13, 483) + 0.5 * noise(q * [1, 0.4, 1], 50, 484))[:, None] - out[rows]) * (seat_ * 0.9)[:, None]
    # Behind, the legs are sewn together, and the seat folds in where it meets them.
    behind = (kind[rows] == TROUSERS) * smoothstep(-0.04, -0.12, q[:, 0])
    middle = np.abs(q[:, 2] + 0.010 * noise(q, 9, 470))
    out[rows] *= (1 - behind * (0.50 * smoothstep(0.012, 0.003, middle) + 0.22 * smoothstep(0.07, 0.01, middle) + 0.34 * smoothstep(0.43, 0.34, q[:, 1] + 0.05 * noise(q, 11, 471))))[:, None]
    outer = np.abs(np.where(kind[rows] == LEG, q[:, 0] + 0.03, 1)) + (np.abs(q[:, 2]) < 0.3) * 1.0
    out[rows] *= (1 - 0.42 * smoothstep(0.009, 0.004, outer) + 0.35 * smoothstep(0.004, 0.002, np.abs(outer - 0.013)) * (np.sin(q[:, 1] * 520) > -0.2))[:, None]
    around = np.arctan2(p[:, 2] - np.sign(p[:, 2]) * 0.238, p[:, 0] + 0.028)
    thread = noise(np.column_stack([around * 1.0, p[:, 1] * 0.7, np.sign(p[:, 2])]), 34, 298) + 0.7 * noise(np.column_stack([around, p[:, 1] * 0.5, np.sign(p[:, 2])]), 80, 299)
    end = (kind == LEG) * smoothstep(0.205, 0.165, p[:, 1] + 0.05 * thread)
    mix(out, [0.085, 0.060, 0.050], end * 0.70)
    mix(out, [0.40, 0.37, 0.30], (kind == LEG) * smoothstep(0.215, 0.185, p[:, 1]) * smoothstep(0.30, 0.46, thread) * 0.40)
    mix(out, [0.10, 0.075, 0.06], (kind == TROUSERS) * smoothstep(0.010, 0.003, np.abs(p[:, 1] - 0.603)) * 0.8)
    # The picture lights him from behind; in the game the front of the trousers is olive too.
    out *= np.where(np.isin(kind, (TROUSERS, LEG)), 1 + 0.16 * smoothstep(-0.05, 0.08, p[:, 0]) * smoothstep(2.2, 1.5, out[:, 0] / np.maximum(out[:, 1], 0.02)), 1)[:, None]
    # A bent back bares the belly above the waistband: bruised skin with blood run down on it.
    rows = kind == TROUSERS
    q = p[rows]
    skin = tile(cloth, (165, 718, 300, 790), angle[rows] + 40 * noise(q, 8, 120), q[:, 1] * 775)
    mix(skin, [0.40, 0.055, 0.06], blob(q * [1, 0.35, 1], 11, 121, 0.02, 7) * 0.8)
    out[rows] += (skin - out[rows]) * smoothstep(0.606, 0.614, q[:, 1])[:, None]
    # The picture's own torn cuff is not skin: under the sleeve the arm lies in its shadow.
    out += (np.array([0.435, 0.262, 0.272]) * ((1 + 0.7 * noise(p, 24, 429) + 0.6 * noise(p, 70, 430)) * (1 - 0.35 * smoothstep(0.79, 0.83, p[:, 1])))[:, None] - out) * (limb * smoothstep(0.750, 0.800, p[:, 1] + 0.04 * noise(p, 14, 432)) * 0.9)[:, None]
    # Goose skin and fine creases.
    crease = np.abs(noise(p * [1, 2.2, 1], 16, 88)) + np.abs(noise(p * [1, 2.2, 1], 38, 89)) * 0.7
    out[limb] *= (0.80 + 0.45 * smoothstep(0.02, 0.26, crease[limb]) + 0.2 * noise(p[limb], 150, 86))[:, None]
    detail(target, out, p, normal, kind, limb)
    rows = kind == HEAD
    out[rows] = face_paint(target, p[rows], normal[rows])
    rows = kind == HAIR
    out[rows] = hair_paint(p[rows])
    strand = np.zeros((len(points), 4))
    for i, v in b.strand.items():
        strand[i] = v
    rows = kind == LOCK
    along, side, seed, other = (strand[faces[face[rows]]] * bary[rows][:, :, None]).sum(1).T
    lane = np.column_stack([side * 0.5 + seed * 7, along * 0.35 + other * 5, seed * 3])
    c = strands(noise(lane, 5, 74) + noise(lane, 13, 75) * 0.8 + noise(lane, 31, 76) * 0.7 + (other - 0.5) * 0.35 - 0.25 * side * side)
    out[rows] = c * (0.58 + 0.60 * along)[:, None]
    small(b, out, p, normal, kind)
    rows = kind == NECK
    q = p[rows]
    # Folds of fat run round the neck.
    roll = np.abs(noise(q * [0.7, 2.6, 0.7], 9, 186) + 0.4 * noise(q, 26, 188)) * 3.2
    out[rows] = np.array([0.325, 0.33, 0.26]) * (0.42 + 0.72 * smoothstep(0.02, 0.45, roll) + 0.7 * noise(q, 14, 180) + 0.5 * noise(q, 60, 182))[:, None]
    bleed(target, out, p, rows * np.clip((noise(p * [1, 0.5, 1], 10, 183) + 0.4 * noise(p, 33, 187) + 0.02) * 9, 0, 1) * 0.40)
    # Bare feet in the dirt.
    mix(out, [0.20, 0.12, 0.10], (kind == FOOT) * (0.05 + 0.28 * blob(p, 13, 184, 0.10, 4)))
    # The picture's black gaps between the toes are shadow, not skin.
    grey = out @ LUMA
    mix(out, [0.42, 0.22, 0.19], (kind == FOOT) * smoothstep(0.26, 0.12, grey) * 0.65)
    # Nor are its glints on the nails.
    out *= np.where(kind == FOOT, np.minimum(1, 0.42 / np.maximum(grey, 0.05)), 1)[:, None]
    # The picture's low sun gilds hems and heels. That is light, not cloth.
    red, green_, blue = out.T
    gilt = smoothstep(0.04, np.where(kind == FOOT, 0.12, 0.16), np.minimum(red, green_ * 1.45) - blue * 1.45) * np.isin(kind, (LEG, TROUSERS, FOOT))
    dull = np.where((kind == FOOT)[:, None], [0.36, 0.20, 0.17], [0.20, 0.155, 0.13])
    out += (dull - out) * gilt[:, None]
    # Shaded nape under the hair.
    mix(out, [0.20, 0.105, 0.085], (kind == HEAD) * (np.abs(p[:, 2]) < 0.168) * smoothstep(0.02, -0.05, p[:, 0]) * 0.8)
    # The eyes throw their red on lids and nose.
    q = sculpt.reduced(p)
    away = np.linalg.norm((np.column_stack([q[:, 1], np.abs(q[:, 2])]) - [1.426, 0.062]) / [0.030, 0.052], axis=1)
    mix(out, [0.62, 0.05, 0.03], (kind == HEAD) * (q[:, 0] > 0.06) * smoothstep(1.2, 0.6, away) * 0.16)
    # Bare calves show under the frayed hem from behind.
    calf = tile(cloth, (165, 718, 300, 790), (p[:, 2] + 0.5) * 380 + 45 * noise(p, 7, 131), p[:, 1] * 330 + 45 * noise(p, 8, 132)) * [0.80, 0.66, 0.64] * (1 + 0.9 * noise(p, 16, 133) + 0.5 * noise(p, 50, 134))[:, None]
    mix(calf, [0.30, 0.10, 0.10], blob(p, 14, 135, 0.06, 5) * 0.6)
    out += (calf - out) * ((kind == FOOT) * smoothstep(0.11, 0.16, p[:, 1] - 0.4 * np.minimum(p[:, 0], 0)))[:, None]
    # Raw pink skin with darker veins.
    foot = kind == FOOT
    # Specks of the backdrop between the picture's feet are no skin.
    mix(out, [0.47, 0.24, 0.22], foot * smoothstep(1.45, 1.2, out[:, 0] / np.maximum(out[:, 1], 0.02)))
    vein = np.abs(noise(p * [0.7, 1, 1.6], 12, 290) + 0.4 * noise(p, 31, 291))
    mix(out, [0.46, 0.225, 0.215], foot * 0.22 * (0.8 + noise(p, 20, 292)))
    # Raw patches, pale stretched skin between them, dirt in the wrinkles of the instep.
    mix(out, [0.44, 0.09, 0.09], foot * blob(p, 9, 320, 0.13, 5) * 0.45)
    mix(out, [0.60, 0.38, 0.34], foot * blob(p, 8, 322, 0.10, 3) * 0.45)
    mix(out, [0.30, 0.12, 0.17], foot * blob(p, 6, 410, 0.04, 4) * 0.55)
    # The picture's streaked skin runs from the ankle to the toes; ankle and heel are darker than the toes.
    out *= (1 + foot * (0.45 * noise(p * [0.22, 0.6, 1], 75, 418) + 0.15 * noise(p * [0.22, 0.6, 1], 150, 419)))[:, None]
    mix(out, [0.27, 0.10, 0.105], foot * smoothstep(0.13, -0.10, p[:, 0] + 0.09 * noise(p, 10, 423)) * 0.42)
    # A sore on the left instep.
    sore = np.linalg.norm((p - [0.045, 0.115, -0.235]) / [0.030, 0.05, 0.036], axis=1) + 0.5 * noise(p, 40, 424)
    mix(out, [0.38, 0.07, 0.07], foot * smoothstep(1.5, 0.9, sore) * 0.8)
    mix(out, [0.10, 0.03, 0.03], foot * smoothstep(0.75, 0.35, sore) * 0.85)
    # A few swollen veins fan out from the ankle to the toes: a lit back beside a dark bluish line.
    sideways = np.where(p[:, 2] > 0, 1, -1) * p[:, 2] - 0.245
    fan = sideways / (0.062 + 0.40 * np.clip(p[:, 0] + 0.05, 0, 0.3)) + 0.55 * noise(p, 15, 411) + 0.16 * noise(p, 46, 412)
    lane = (fan * 1.9 + 0.35) % 1 - 0.5
    keep = foot * smoothstep(-0.03, 0.03, p[:, 0]) * smoothstep(0.205, 0.15, p[:, 0]) * smoothstep(0.1, 0.45, normal[:, 1]) * smoothstep(-0.22, 0.02, noise(p, 11, 413))
    mix(out, [0.27, 0.11, 0.17], keep * np.exp(-((lane / 0.075) ** 2)) * 0.62)
    mix(out, [0.64, 0.39, 0.34], keep * np.exp(-(((lane - 0.15) / 0.07) ** 2)) * 0.40)
    # Skin gathers in rolls round the ankle and over the bend of the foot.
    roll = np.sin((p[:, 1] * 1.0 - 0.45 * np.maximum(p[:, 0], 0)) * 330 + 9 * noise(p, 13, 414))
    gather = foot * smoothstep(0.085, 0.12, p[:, 1]) * smoothstep(0.10, 0.03, np.abs(p[:, 0]) - 0.05)
    mix(out, [0.25, 0.10, 0.10], gather * smoothstep(0.72, 0.97, roll) * 0.55)
    # Grime along the edge of the sole, on the heel and in the toe roots.
    grime = np.maximum(smoothstep(np.where(p[:, 0] > 0.15, 0.022, 0.060), 0.006, p[:, 1] + np.where(p[:, 0] > 0.15, 0.015, 0.05) * noise(p, 16, 415) + 0.02 * noise(p, 55, 416)), smoothstep(-0.12, -0.20, p[:, 0]) * smoothstep(0.02, 0.22, noise(p, 14, 417) + 0.1))
    mix(out, [0.155, 0.095, 0.078], foot * grime * 0.62)
    wrinkle = np.abs(noise(p * [2.4, 1.6, 0.6], 17, 324) + 0.3 * noise(p, 60, 325))
    out *= (1 - foot * 0.24 * smoothstep(0.05, 0.0, wrinkle) + foot * 0.12 * noise(p, 95, 326))[:, None]
    # Dirty soles.
    below = (kind == FOOT) * smoothstep(np.where(p[:, 0] > 0.17, -0.72, -0.45), np.where(p[:, 0] > 0.17, -0.95, -0.8), normal[:, 1])
    sole = np.array([0.33, 0.20, 0.17]) * (1 + 0.7 * noise(p, 13, 190) + 0.5 * noise(p, 45, 191))[:, None]
    s = np.where(p[:, 2] > 0, 1, -1)
    # The arch stays pale; heel, ball and toes carry the dirt and the calluses.
    pads = np.maximum(smoothstep(0.10, 0.05, np.hypot(p[:, 0] + 0.135, p[:, 2] * s - 0.24)), smoothstep(0.075, 0.035, np.abs(p[:, 0] - 0.105)))
    mix(sole, [0.13, 0.085, 0.07], pads * (0.55 + 0.9 * noise(p, 24, 192)))
    mix(sole, [0.15, 0.06, 0.055], smoothstep(0.045, 0.01, np.abs(noise(p * [0.6, 1, 1.8], 17, 193))) * 0.25)
    out += (sole - out) * below[:, None]
    mix(out, [0.17, 0.075, 0.065], (kind == FOOT) * (p[:, 0] < 0.19) * smoothstep(0.022, 0.008, np.abs(p[:, 0] - 0.165)) * below * 0.7)
    for (x, y, z), r in sculpt.toes(1):
        flat = np.linalg.norm((np.column_stack([p[:, 0], p[:, 2] * s]) - [x + r * (0.44 if r > 0.05 else 0.30), z]) / ([r * 0.42, r * 0.56] if r > 0.05 else [r * 0.46, r * 0.52]), axis=1)
        top = (kind == FOOT) * (p[:, 1] > y - r * 0.12) * (normal[:, 1] > -0.4)
        # A thick nail in its dark fold, dull yellowish, paler towards the edge.
        mix(out, [0.24, 0.09, 0.08], top * (smoothstep(1.42, 1.08, flat) * 0.85 if r > 0.05 else smoothstep(1.30, 1.10, flat) * 0.60))
        mix(out, [0.44, 0.25, 0.205] if r > 0.05 else [0.48, 0.265, 0.235], top * smoothstep(1.06, 0.92, flat))
        mix(out, [0.58, 0.39, 0.32], top * smoothstep(0.7, 0.1, np.linalg.norm((np.column_stack([p[:, 0], p[:, 2] * s]) - [x + r * 0.36, z + r * 0.12]) / [r * 0.30, r * 0.36], axis=1)) * 0.55)
        # The web between the toes lies in shade.
        web = np.hypot((p[:, 0] - (x - r * 1.35)) / (r * 0.75), (np.abs(p[:, 2] * s - z) - r) / (r * 0.42))
        mix(out, [0.21, 0.085, 0.080], (kind == FOOT) * smoothstep(1.1, 0.3, web) * 0.45)
        knuckle = np.abs(p[:, 0] - (x - r * 0.55)) + (np.abs(p[:, 2] * s - z) > r) * 1.0
        mix(out, [0.20, 0.09, 0.08], top * smoothstep(0.009, 0.001, knuckle) * 0.45)
    # The game's soft midday light flattens the picture's shading. Put some punch back.
    out = np.clip(out, 0, 1) ** 0.80
    grey = (out @ [0.3, 0.59, 0.11])[:, None]
    rich = np.select([np.isin(kind, (HEAD, NECK)), np.isin(kind, (HAIR, LOCK, FOOT))], [0.84, 1.0], 1.22)[:, None]
    out = np.clip((grey + (out - grey) * rich - 0.4) * 1.12 + 0.415, 0, 1)
    # Dead green skin and the lilac shirt survive the warm light.
    r, g, b_ = out.T
    out[(g > b_ * 1.02) & (r < g * 1.22) & np.isin(kind, (ARM, HEAD, NECK))] *= [0.94, 1.08, 0.98]
    # The face is as pale and green as the picture's under the game's warm light.
    out[np.isin(kind, (HEAD, NECK))] *= [1.05, 1.08, 0.98]
    # Coarse cloth: warp and weft.
    woven = np.isin(kind, (SHIRT, HEM, SLEEVE)) * 1.0 + np.isin(kind, (LEG, TROUSERS)) * 0.7
    out *= (1 + woven * (0.10 * noise(p * [1, 0.22, 1], 170, 425) + 0.10 * noise(p * [0.3, 1, 0.3], 170, 426)))[:, None]
    # Fresh blood stays a deep red.
    wet = smoothstep(2.4, 4.0, out[:, 0] / np.maximum(np.maximum(out[:, 1], out[:, 2]), 0.02)) * ~np.isin(kind, (EYE, TOOTH))
    out *= (1 - 0.32 * wet * smoothstep(0.35, 0.7, out[:, 0]))[:, None]
    return used, p, normal, out, kind


def over_shoulder(b, out, p, kind, corners, bary):
    """Where the sleeve comes out of the shirt both are one cloth: the shirt's paint runs on over the shoulder, raggedly."""
    drawn = idle(b, sculpt.built(b))[0]
    at = (drawn[corners] * bary[:, :, None]).sum(1)
    out = out.copy()
    for s in (-1, 1):
        near = (at[:, 2] * s > 0.15) & (at[:, 1] > 0.75)
        arm, shirt = np.flatnonzero(near & (kind == SLEEVE)), np.flatnonzero(near & (kind == SHIRT))
        bare = sculpt.outside(b, drawn, at[shirt], SLEEVE, s) > 0.004
        far = sculpt.outside(b, drawn, at[arm], SHIRT, s)
        tree = cKDTree(at[shirt][bare])
        # As far beyond the edge as the texel lies before it: the cloth is mirrored there, not smeared.
        edge = at[shirt][bare][tree.query(at[arm])[1]]
        way = edge - at[arm]
        way = edge + way / np.maximum(np.linalg.norm(way, axis=1, keepdims=True), 1e-6) * np.maximum(far, 0)[:, None]
        cloth = out[shirt][bare][tree.query(way, k=2)[1]].mean(1)
        cloth *= (1 + 0.35 * noise(at[arm], 60, 501) + 0.25 * noise(at[arm], 150, 502))[:, None]
        rag = far + 0.075 * noise(at[arm], 11, 503) + 0.045 * noise(at[arm], 31, 504) + 0.02 * noise(at[arm], 90, 505)
        # Not in front: the chest's blood and seam end at the armhole, the sleeve keeps its own torn cloth.
        front = smoothstep(-0.05, 0.01, p[arm, 0] + 0.05 * noise(p[arm], 13, 506) + 0.03 * noise(p[arm], 40, 507))
        out[arm] += (cloth - out[arm]) * (smoothstep(0.088, 0.066, rag) * (1 - front))[:, None]
    return out


def trouser_legs(cloth, hands, q):
    """The picture's cloth for each leg as a camera 40 degrees to his right saw it, and how far it is known. Past the seen
    half the cloth folds back on itself; the side of a leg that the picture hides wears the other leg's."""
    s = np.where(q[:, 2] > 0, 1, -1)
    turn = lambda a: (a + np.pi) % (2 * np.pi) - np.pi
    around = np.arctan2(q[:, 2] * s - 0.228, q[:, 0] + 0.022)
    covered = cv2.GaussianBlur(hands.astype(np.float32), (0, 0), 5)

    def look(way, left):
        # Every leg folds its cloth back somewhere else, along a wandering line.
        fold = 1.02 + 0.30 * noise(q, 6, 446)
        way = np.where(np.abs(way) > fold, np.sign(way) * (2 * fold - np.abs(way)), way)
        x = np.where(left, 688 - 104 * np.sin(way), 410 - 122 * np.sin(way)) + 5 * noise(q, 20, 440)
        x = np.clip(x, np.where(left, 590, 296), np.where(left, 782, 528))
        y = np.where(left, 1144 - (q[:, 1] - 0.165) * 590, 1188 - (q[:, 1] - 0.165) * np.where(s > 0, 560, 505)) + 5 * noise(q, 20, 441)
        # Not up onto the belly that hangs over the left leg.
        y = np.where(left, np.maximum(y, np.interp(x, [560, 640, 700, 760, 806], [1000, 996, 985, 952, 916])), y)
        # One hole is enough: elsewhere the cloth beside it covers it.
        hole = np.hypot((x - 446) / 26, (y - 1080) / 44) + 0.3 * noise(q, 24, 447) < 1
        x = np.where(hole & ~left & ((s < 0) | (np.abs(turn(around - np.radians(40))) > fold)), x + 56, x)
        colour = sample(cloth, x - 0.5, y - 0.5)
        slate = (colour[:, 2] > colour[:, 0] * 1.05) & (colour[:, 1] > colour[:, 0])
        # Its olive is greener than the game's light leaves it.
        dull = smoothstep(1.7, 1.25, colour[:, 0] / np.maximum(colour[:, 1], 0.02)) * (colour[:, 2] < colour[:, 1])
        return colour * (1 + dull[:, None] * [-0.10, 0.02, -0.10]), smoothstep(0.35, 0.05, map_coordinates(covered, [y - 0.5, x - 0.5], order=1)) * ~slate

    way = turn(around - np.radians(40))
    colour, seen = look(way, np.zeros(len(q), bool))
    # Out of the camera's sight it was greener than the seat it hangs from.
    colour *= 1 + smoothstep(0.9, 1.5, np.abs(way))[:, None] * [0.08, -0.05, 0.04]
    ahead = turn(-around - np.radians(40))
    own, clear = look(ahead, np.ones(len(q), bool))
    ragged = 0.42 * noise(q, 9, 442) + 0.28 * noise(q, 31, 443)
    clear *= smoothstep(0.90, 0.72, np.abs(ahead) + ragged)
    # The inside of the right leg wears the left one's plum in turn.
    clear *= np.where(s < 0, 1, smoothstep(0.72, 0.88, -way + ragged))
    return colour + (own - colour) * clear[:, None], np.maximum(seen, clear)


def relief(p, strength=1.0, across=0.6):
    """Light and shadow of cloth folds, lit from above in front. About -0.45 to 0.35."""
    def height(q):
        ridge = lambda scale, freq, seed: 1 - np.abs(noise(q * scale, freq, seed) + 0.25 * noise(q * scale, freq * 2.7, seed + 1)) * 3.2
        return 0.8 * ridge([1, 0.32, 1], 7.5, 300) + across * ridge([0.55, 2.0, 0.55], 7.0, 304) + 0.25 * ridge([1, 1, 1], 24, 308)

    here = height(p)
    turned = p + np.array([0.004, 0.009, 0]) + p * [0.012, 0, 0.012]
    slope = np.tanh((here - height(turned)) * 2.6)
    shade = 0.30 * slope - 0.16 * smoothstep(0.35, -0.5, here) + 0.10 * noise(p * [1, 0.6, 1], 230, 310) + 0.08 * noise(p * [0.6, 1.4, 0.6], 190, 311)
    return np.clip(shade * strength, -0.6, 0.5)


# Folds of the shirt's back: where each starts and ends (sideways, height), how far it sags between, and its weight.
DRAPES = [((-0.36, 1.10), (0.10, 0.97), 0.05, 1.0), ((0.37, 1.12), (-0.04, 0.93), 0.05, 0.9), ((-0.42, 0.98), (0.20, 0.84), 0.05, 0.9), ((0.43, 0.97), (0.02, 0.80), 0.04, 1.0),
          ((-0.46, 0.80), (0.30, 0.72), 0.06, 1.0), ((0.47, 0.82), (-0.10, 0.665), 0.035, 0.8), ((-0.47, 0.68), (0.02, 0.62), 0.03, 0.9), ((0.45, 0.68), (0.12, 0.61), 0.02, 0.8),
          ((-0.17, 1.19), (0.15, 1.18), 0.055, 0.8), ((-0.24, 0.90), (-0.05, 0.70), 0.0, 0.5), ((0.27, 0.90), (0.17, 0.70), 0.0, 0.5)]


# The same under the right arm, forward instead of sideways: they fan out from the armpit and sag over the hip.
FLANK = [((-0.20, 0.99), (0.24, 0.90), 0.030, 1.0), ((-0.21, 0.93), (0.25, 0.80), 0.040, 1.0), ((-0.20, 0.86), (0.24, 0.70), 0.045, 1.0), ((-0.18, 0.78), (0.22, 0.62), 0.035, 0.9),
         ((0.27, 0.86), (-0.02, 0.72), 0.020, 0.7), ((-0.20, 0.69), (0.10, 0.60), 0.025, 0.8), ((-0.05, 1.05), (0.20, 0.99), 0.02, 0.7)]


def drapes(p, folds=DRAPES, axis=2):
    """Long folds pulled from the armholes across the back: a dark valley under a lit ridge."""
    out = np.zeros(len(p))
    z = p[:, axis] + 0.05 * noise(p, 6, 380)
    y = p[:, 1] + 0.055 * noise(p, 6, 381) + 0.018 * noise(p, 21, 382)
    for (z0, y0), (z1, y1), sag, weight in folds:
        run, rise = z1 - z0, y1 - y0
        long = np.hypot(run, rise)
        t = ((z - z0) * run + (y - y0) * rise) / long**2
        inside = np.clip(t, 0, 1)
        away = ((y - y0) * run - (z - z0) * rise) / long * np.sign(run) + sag * 4 * inside * (1 - inside)
        # It starts tight at the seam and runs out wide and shallow.
        wide = 0.010 + 0.016 * inside
        fade = smoothstep(-0.02, 0.10, t) * smoothstep(0.98, 0.35, t) * weight * (0.75 + 1.1 * noise(p, 9, 383))
        out += fade * (0.30 * np.exp(-(((away - 1.3 * wide) / wide) ** 2)) - 0.50 * np.exp(-(((away + 0.5 * wide) / (0.8 * wide)) ** 2)) - 0.12 * np.exp(-(((away + 2.6 * wide) / (2 * wide)) ** 2)))
    return np.clip(out, -0.6, 0.4)


# The zigzag seam of the shirt, in picture pixels.
SEAM = np.array([(345, 662), (400, 684), (460, 690), (497, 730), (535, 768), (558, 703), (570, 746), (610, 735), (640, 752), (680, 737), (690, 690), (708, 632), (742, 660), (775, 683), (820, 665), (842, 612), (836, 590)], float)


def stitches(out, picture, p, where):
    """The same seam drawn sharp: a dark cord between two rows of pale stitches."""
    best, along, start = np.full(len(p), 1e9), np.zeros(len(p)), 0.0
    for a, b in zip(SEAM, SEAM[1:]):
        long = np.linalg.norm(b - a)
        t = np.clip((picture - a) @ (b - a) / long**2, 0, 1)
        far = np.linalg.norm(picture - a - t[:, None] * (b - a), axis=1)
        near = far < best
        best[near], along[near] = far[near], start + t[near] * long
        start += long
    mix(out, [0.055, 0.030, 0.025], where * smoothstep(8.5, 6.0, best) * 0.92)
    thread = where * smoothstep(6.5, 5.0, best) * smoothstep(-0.1, 0.4, np.sin(along * 2 * np.pi / 6.5)) * smoothstep(0.8, 1.8, best)
    mix(out, [0.42, 0.29, 0.17], thread * 0.85)


def detail(target, out, p, normal, kind, limb):
    """Hands go green towards the fingers, with nails and creased joints; heels keep their skin."""
    s = np.where(p[:, 2] > 0, 1, -1)
    z = p[:, 2] * s + SPREAD
    hand = limb * smoothstep(0.66, 0.60, p[:, 1])
    grain = tile(target, (195, 835, 250, 915), p[:, 0] * 700 + z * 300, p[:, 1] * 700)
    out += (grain - out) * (hand * 0.55)[:, None]
    mix(out, [0.47, 0.20, 0.20], limb * smoothstep(0.455, 0.41, p[:, 1]) * 0.55)
    # Knuckles: raw and swollen, with a dark dent between two of them.
    back = limb * smoothstep(0.0, 0.5, normal[:, 2] * s)
    for x in (0.040, 0.091, 0.143, 0.191):
        mix(out, [0.47, 0.17, 0.16], back * smoothstep(1.3, 0.4, np.hypot((p[:, 0] - x) / 0.022, (p[:, 1] - 0.530) / 0.024) + 0.8 * noise(p, 45, 460)) * 0.36)
        mix(out, [0.13, 0.07, 0.06], back * smoothstep(1.2, 0.3, np.hypot((p[:, 0] - x - 0.0255) / 0.008, (p[:, 1] - 0.520) / 0.030)) * 0.6)
    for x, long in ((0.040, 0.86), (0.087, 1.0), (0.135, 1.02), (0.180, 0.92)):
        x = x + 0.004
        mine = limb * (np.abs(p[:, 0] - x) < 0.027)
        for level in (0.485, 0.515 - 0.055 * long):
            mix(out, [0.20, 0.10, 0.09], mine * smoothstep(0.0055, 0.001, np.abs(p[:, 1] - level + 0.004 * np.cos((p[:, 0] - x) * 90))) * (normal[:, 2] * s > -0.2) * 0.35)
        d = np.linalg.norm((np.column_stack([p[:, 0], p[:, 1], z]) - [x, 0.515 - 0.096 * long, 0.496]) / [0.0170, 0.024, 0.026], axis=1)
        outward = normal[:, 2] * s > 0.05
        mix(out, [0.20, 0.085, 0.075], limb * smoothstep(1.40, 1.05, d) * 0.8 * outward)
        mix(out, [0.44, 0.34, 0.27], limb * smoothstep(1.02, 0.90, d) * outward)
    thumb = np.linalg.norm((np.column_stack([p[:, 0], p[:, 1], z]) - [0.262, 0.486, 0.424]) / [0.03, 0.024, 0.024], axis=1)
    front = limb * (normal[:, 0] > 0.3)
    mix(out, [0.26, 0.13, 0.11], front * smoothstep(1.35, 1.0, thumb) * 0.7)
    mix(out, [0.39, 0.25, 0.205], front * smoothstep(1.02, 0.9, thumb))
    gap = limb * (p[:, 1] < 0.50) * np.min([np.abs(p[:, 0] - x) for x in (0.0655, 0.113, 0.160)], axis=0)
    mix(out, [0.14, 0.07, 0.06], limb * (p[:, 1] < 0.50) * smoothstep(0.007, 0.001, gap) * 0.5)


def small(b, out, p, normal, kind):
    q = sculpt.reduced(p)
    tooth = kind == TOOTH
    out[tooth] = [0.72, 0.62, 0.47]
    root = np.where(q[:, 1] > 1.32, smoothstep(1.358, 1.370, q[:, 1]), smoothstep(1.280, 1.270, q[:, 1]))
    mix(out, [0.38, 0.20, 0.13], tooth * root * 0.75)
    out[tooth] *= (1 + noise(p[tooth], 70, 52)[:, None] * 0.35)
    out[kind == GUM] = np.array([0.42, 0.115, 0.125]) * (1 + 0.7 * noise(p[kind == GUM], 55, 54))[:, None]
    out[(kind == GUM) & (q[:, 0] < 0.0995)] = [0.055, 0.008, 0.012]
    out[kind == TONGUE] = [0.46, 0.13, 0.15]
    out[kind == TONGUE] *= (0.9 + 0.5 * noise(p[kind == TONGUE], 60, 53))[:, None]
    # The glow is light of its own. Below it the ball is painted as a shut lid, seen in a blink, in pain and in death.
    height = q[:, 1] - 1.425 - 0.2 * (np.abs(q[:, 2]) - 0.062)
    lid = np.array([0.36, 0.15, 0.13]) * (1 + 0.6 * noise(p, 60, 56) + 0.4 * noise(p, 160, 57))[:, None]
    mix(lid, [0.07, 0.015, 0.015], smoothstep(0.0045, 0.0015, np.abs(height + 0.006)))
    mix(lid, [0.17, 0.05, 0.05], smoothstep(0.003, 0.001, np.abs(height - 0.006)) * 0.7)
    out[kind == EYE] = lid[kind == EYE]


GROUP = {SHIRT: 0, HEM: 0, SLEEVE: 1, TROUSERS: 2, LEG: 2, FOOT: 3, ARM: 4, HEAD: 5, HAIR: 6, LOCK: 7, NECK: 5, TOOTH: 8, GUM: 8, TONGUE: 8, EYE: 9}


def take_over(b, uv, lod, source):
    """Coarse surfaces sit off LOD0's: hand them its finished colour."""
    points, faces, part = np.array(b.v), np.array(b.f), np.array(b.part)
    used, face, bary = texels(faces, uv, SIZE[lod])
    at = lambda values: (values[faces[face]] * bary[:, :, None]).sum(1)
    where, normal = at(points), at(vertex_normals(points, faces))
    kind = part[face]
    colour = np.zeros((len(face), 3))
    group = np.vectorize(GROUP.get)
    mine, theirs = group(kind), group(source[3])
    for g in np.unique(mine):
        rows, pool = mine == g, theirs == g
        tree = cKDTree(np.c_[source[0][pool], source[1][pool] * 0.04])
        count = (2 if g == 5 else 6) if lod == 1 else (4 if g == 5 else 16)
        _, pick = tree.query(np.c_[where[rows], normal[rows] * 0.04], k=count)
        colour[rows] = source[2][pool][pick].mean(1)
    # Without modelled teeth the open mouth is painted: dark, with two pale rows.
    q = sculpt.reduced(where)
    jaws = (kind == HEAD) & (q[:, 0] > 0.03) & (normal[:, 0] > -0.6)
    hole = np.linalg.norm((q[:, 1:] - [1.318, 0]) / [0.048, 0.064], axis=1)
    mix(colour, [0.10, 0.015, 0.02], jaws * smoothstep(1.05, 0.9, hole))
    rows = np.minimum(np.abs(q[:, 1] - 1.350 + 6 * q[:, 2] ** 2), np.abs(q[:, 1] - 1.284 - 6 * q[:, 2] ** 2))
    mix(colour, [0.62, 0.50, 0.36], jaws * (hole < 0.95) * smoothstep(0.008, 0.004, rows) * (np.abs(q[:, 2]) < 0.045) * (q[:, 0] > 0.105))
    return used, colour


def fill(used, colour, size):
    texture = np.zeros((size, size, 3))
    texture[used] = colour
    nearest = distance_transform_edt(~used, return_distances=False, return_indices=True)
    return texture[tuple(nearest)].clip(0, 1)


def unwrap(b, size):
    """Charts per part; the face and hands get more texels than the wide cloth."""
    points, faces, part = np.array(b.v), np.array(b.f), np.array(b.part)
    gain = np.ones(20)
    gain[HEAD], gain[ARM], gain[FOOT], gain[LOCK], gain[TROUSERS] = 1.9, 1.15, 1.25, 0.8, 0.7
    gain[[TOOTH, GUM, TONGUE, EYE]] = 1.0
    corners = points[faces] * gain[part][:, None, None] + part[:, None, None] * np.array([20.0, 0, 0]) + np.array(b.zone)[:, None, None] * np.array([0, 20.0, 0])
    keys, index = np.unique(np.c_[faces.reshape(-1), np.repeat(part, 3)], axis=0, return_inverse=True)
    spread = np.zeros((len(keys), 3))
    spread[index.ravel()] = corners.reshape(-1, 3)
    atlas = xatlas.Atlas()
    atlas.add_mesh(spread.astype(np.float32), index.reshape(-1, 3).astype(np.uint32))
    charts, pack = xatlas.ChartOptions(), xatlas.PackOptions()
    charts.max_iterations, charts.max_cost = 2, 6 if size > 1000 else 16
    pack.padding, pack.resolution, pack.bruteForce = 4 if size > 1000 else 2, size, size < 1000
    atlas.generate(charts, pack)
    _, tris, uv = atlas[0]
    uv = uv[tris].astype(float)
    uv[:, :, 1] = 1 - uv[:, :, 1]
    # Slivers without texels of their own show the middle of their part's largest triangle.
    area = np.abs(np.linalg.det(uv[:, 1:] - uv[:, :1])) * size * size
    for kind in np.unique(part):
        rows = np.flatnonzero(part == kind)
        thin = rows[area[rows] < 1.5]
        uv[thin] = uv[rows[area[rows].argmax()]].mean(0)
    return uv


def figure(rest, lod, source=None):
    b = sculpt.assemble(rest, lod)
    uv = unwrap(b, SIZE[lod])
    if lod == 0:
        b.swell = sculpt.shoulders(b, idle(b, sculpt.built(b))[0], skinned(b)[0][:, :, :3])
    if lod == 0:
        used, p, normal, colour, kind = paint_lod0(b, uv)
        source = p[::2], normal[::2], colour[::2], kind[::2]
    else:
        used, colour = take_over(b, uv, lod, source)
    return b, uv, fill(used, colour, SIZE[lod]), source


def paint(s):
    """Called by tools/blender/figures/surface_transfer.py per LOD, LOD0 first."""
    lod = int(s["atlas"].split(".lod")[-1][0])
    saved = CACHE / "inf.bloated.paint.npz"
    source = [np.load(saved)[k] for k in ("p", "n", "c", "k")] if lod else None
    b, uv, texture, source = figure(s["rest"], lod, source)
    if lod == 0:
        np.savez(saved, p=source[0], n=source[1], c=source[2], k=source[3])
    points, faces, part = np.array(b.v), np.array(b.f), np.array(b.part)
    normal = sculpt.shading_normals(b, idle(b, sculpt.built(b))[0] if lod == 0 else None)
    points = sculpt.built(b)
    ends = {name: sculpt.stature(rim, LEG if name.startswith("shin") else ARM).tolist() for name, rim in b.ends.items() if len(rim)}
    # The raw ends of arm, leg and head lie on the body they were torn from.
    for name, (kinds, middle, axis, radius) in sculpt.wounds(lod).items():
        ends[name] = sculpt.laid_on(points, faces[np.isin(part, kinds)], middle, axis, radius, level=name == "head").tolist()
    roles = np.full(len(points), -7)
    roles[np.unique(faces[part == EYE])] = 2
    (CACHE / f"inf.bloated.finish.lod{lod}.json").write_text(json.dumps(dict(normals=normal.tolist(), roles=roles.tolist(), ends=ends)))
    # Vertex colour is the fallback where no map is bound.
    corner = sample(texture, uv[:, :, 0].ravel() * SIZE[lod] - 0.5, (1 - uv[:, :, 1].ravel()) * SIZE[lod] - 0.5)
    rgb = np.zeros((len(points), 3))
    rgb[faces.ravel()] = corner
    s.update(points=points, faces=faces, uv=uv, texture=texture, rgb=rgb, indices=np.array(b.ids), weights=np.array(b.w))
    return s
