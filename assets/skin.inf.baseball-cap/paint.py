"""Unwrap and paint the little-league kid of sculpt.py, then hand the three tiers to build.py.

    nice -n 10 ~/.venvs/3dpipeline/bin/python assets/skin.inf.baseball-cap/paint.py

The target picture (paint/target.webp) is laid onto the body in the pose of paint/pose.npz, inside the outline of each
piece. What it cannot show is borrowed from the seen half, then drawn in the same cloth. Far tiers take over the near
tier's finished surface.
"""

import json
from pathlib import Path
import sys

import cv2
import numpy as np
import xatlas
from PIL import Image
from scipy.interpolate import RBFInterpolator
from scipy.ndimage import map_coordinates, maximum_filter
from scipy.spatial import cKDTree

HERE = Path(__file__).resolve().parent
sys.path.insert(0, str(HERE))
import sculpt as body
from sculpt import CAP_TOP, CAP_U, EYE_RV, EYE_RW, EYE_V, EYE_W, J, MOUTH_H, MOUTH_V, MOUTH_W, POSE, eye_r, from_head, mouth_r, step, to_head
from authored import mix, noise, normals, raster, sample, sky, spread, tile, unit

ROOT = HERE.parents[1]
CACHE = ROOT / ".cache/assets/figures"
WEB = ROOT / "public/assets/models/skinned"
SIZE = [2048, 512, 256]
W, H = 1031, 1525
LUMA = np.array([0.3, 0.59, 0.11])
BLOOD, DARK_BLOOD, MOSS = np.array([0.43, 0.066, 0.062]), np.array([0.23, 0.032, 0.036]), np.array([0.315, 0.300, 0.225])


def rough(p, freq, seed):
    """Noise with ever finer grain, for frayed and soaked edges."""
    return noise(p, freq, seed) + 0.45 * noise(p, freq * 2.7, seed + 1) + 0.30 * noise(p, freq * 7.1, seed + 2) + 0.20 * noise(p, freq * 17, seed + 3)


def ragged(p, freq, seed, edge, sharp=12):
    return np.clip((rough(p, freq, seed) - edge) * sharp * 1.8, 0, 1)


def crease(c, phase, depth=1.0):
    """Cloth folds: a lit ridge falling into a narrow dark line."""
    t = phase / (2 * np.pi) % 1
    c *= (1 + depth * (0.13 * np.sin(np.pi * t) - 0.06 - 0.34 * np.exp(-((np.minimum(t, 1 - t) / 0.055) ** 2))))[:, None]


def shoe_frame(p):
    """Along the shoe and across it, from the foot joint."""
    side = np.where(p[:, 2] > 0, 1, -1)
    x0 = np.where(side > 0, J["footR"][0], J["footL"][0])
    z0 = np.where(side > 0, abs(J["footR"][2]) + 0.012, abs(J["footL"][2]))
    dx, dz = p[:, 0] - x0, p[:, 2] * side - z0
    return dx * np.cos(0.25) + dz * np.sin(0.25), dz * np.cos(0.25) - dx * np.sin(0.25)


def pose_of(b):
    v = np.c_[b.v, np.ones(len(b.v))]
    return np.array([sum(k * (POSE[n] @ v[i])[:3] for n, k in w) for i, w in enumerate(b.w)])


# ---------------------------------------------------------------- outlines of the pieces in the picture
AREAS = {
    "none": [],
    "cap": [[(200, 335), (196, 250), (205, 190), (250, 145), (330, 124), (335, 112), (374, 112), (380, 124), (460, 142), (510, 178), (530, 225), (536, 288), (470, 302), (380, 325), (285, 352), (240, 350)]],
    "bill": [[(284, 354), (380, 327), (470, 304), (534, 290), (556, 308), (574, 336), (560, 350), (500, 356), (430, 376), (380, 396), (345, 402), (318, 388)]],
    "face": [[(306, 425), (318, 398), (352, 408), (420, 386), (512, 360), (512, 420), (500, 470), (482, 530), (462, 566), (430, 578), (400, 568), (350, 520), (315, 478)]],
    "hair": [[(140, 300), (190, 282), (202, 338), (250, 356), (285, 358), (318, 396), (306, 425), (298, 470), (262, 462), (225, 455), (180, 440), (135, 400)], [(540, 262), (578, 270), (574, 310), (556, 304), (540, 288)], [(520, 362), (566, 350), (536, 392), (520, 384)]],
    "neck": [[(300, 480), (345, 520), (400, 572), (440, 580), (478, 545), (470, 610), (450, 670), (420, 640), (350, 560)]],
    "shirt": [[(255, 492), (298, 480), (360, 560), (440, 660), (480, 560), (490, 510), (510, 455), (545, 470), (556, 560), (552, 690), (558, 780), (562, 850), (540, 866), (420, 888), (300, 880), (300, 760), (296, 640), (262, 560)]],
    "sleeveR": [[(145, 640), (160, 570), (210, 520), (262, 500), (290, 570), (298, 660), (296, 760), (290, 850), (240, 812), (200, 798), (135, 822), (124, 830), (140, 740)]],
    "sleeveL": [[(510, 455), (550, 470), (610, 530), (700, 610), (748, 648), (720, 660), (690, 700), (668, 770), (620, 740), (556, 700), (550, 600), (545, 500)]],
    "armR": [[(150, 830), (200, 812), (246, 826), (250, 880), (236, 940), (205, 962), (166, 966), (138, 900)]],
    "armL": [[(712, 680), (735, 672), (800, 722), (822, 742), (800, 780), (700, 748), (684, 740)]],
    "handR": [[(166, 960), (205, 946), (290, 950), (314, 968), (305, 986), (262, 990), (248, 1010), (236, 1010), (200, 1030), (192, 1060), (160, 1062), (132, 1040), (130, 985)]],
    "handL": [[(800, 746), (830, 742), (885, 738), (925, 780), (932, 805), (915, 838), (895, 830), (880, 805), (838, 798), (846, 835), (826, 842), (800, 810), (786, 780)]],
    "belt": [[(297, 890), (420, 890), (556, 856), (562, 882), (520, 910), (450, 930), (330, 918), (300, 908)]],
    "leg": [[(268, 930), (300, 912), (450, 932), (562, 886), (596, 920), (612, 1000), (608, 1060), (594, 1140), (545, 1158), (440, 1130), (420, 1096), (440, 1030), (410, 1080), (366, 1190), (300, 1196), (220, 1170), (212, 1120), (232, 1100), (204, 1090), (240, 1030)]],
    "sockR": [[(234, 1194), (330, 1206), (318, 1246), (300, 1252), (236, 1238)]],
    "sockL": [[(442, 1144), (544, 1160), (524, 1226), (480, 1258), (444, 1256)]],
    "shoeR": [[(196, 1236), (225, 1230), (308, 1258), (320, 1290), (306, 1396), (156, 1392), (156, 1350), (182, 1280)]],
    "shoeL": [[(418, 1240), (440, 1234), (480, 1262), (520, 1236), (552, 1224), (600, 1280), (660, 1300), (692, 1340), (690, 1374), (560, 1384), (404, 1342), (412, 1290)]],
}
AREA_OF = {"lining": "none", "button": "cap", "sole": "shoe", "lace": "shoe", "finger": "hand", "tooth": "face", "tongue": "face", "ear": "hair", "collar": "shirt", "buckle": "belt", "pelvis": "leg", "rag": "leg", "forearm": "arm", "fray": "shirt"}
SIDED = ("sleeve", "arm", "hand", "sock", "shoe")
# Where the picture strays from the sculpt: pixels of the drawn body and of the same spot in the picture.
STRAY = {
    "shoeR": [((172, 1390), (155, 1378)), ((326, 1392), (307, 1376)), ((250, 1417), (232, 1400)), ((206, 1200), (205, 1230)), ((338, 1262), (314, 1262)), ((262, 1244), (252, 1254))],
    "shoeL": [((424, 1332), (404, 1330)), ((688, 1362), (694, 1362)), ((560, 1404), (550, 1386)), ((440, 1230), (420, 1238)), ((560, 1222), (552, 1226)), ((680, 1340), (690, 1330))],
    "sockR": [((212, 1200), (234, 1194)), ((334, 1206), (330, 1204)), ((222, 1250), (232, 1240)), ((330, 1256), (318, 1250))],
    "belt": [((420, 896), (445, 896)), ((522, 878), (516, 876)), ((424, 934), (447, 926)), ((524, 918), (518, 906)), ((272, 900), (298, 894)), ((562, 866), (558, 862))],
}


def area(name):
    # Cloth meets cloth: beside its own outline a piece may take its neighbour's paint.
    group = ("shirt", "sleeveR", "sleeveL") if name == "shirt" else (name, "shirt") if name.startswith("sleeve") else (name,)
    m = np.zeros((H, W), np.uint8)
    for n in group:
        for s in AREAS[n]:
            cv2.fillPoly(m, [np.array(s)], 1)
    if name == "leg":
        # The thumb in front of the hip is no cloth.
        hand = cv2.fillPoly(np.zeros((H, W), np.uint8), [np.array(AREAS["handR"][0])], 1)
        m[cv2.dilate(hand, np.ones((19, 19), np.uint8)) > 0] = 0
    return cv2.erode(m, np.ones((9, 9), np.uint8)) if name in ("cap", "leg") or name.startswith(("sleeve", "shoe", "arm")) else m


# ---------------------------------------------------------------- unwrap
GAIN = {"raw": 0.5, "lining": 0.25, "face": 1.9, "tooth": 1.5, "tongue": 0.8, "ear": 1.2, "hand": 1.25, "finger": 1.3, "forearm": 1.15, "hair": 0.72, "shoe": 1.1, "sole": 0.8, "neck": 0.6, "belt": 1.2, "buckle": 1.8, "lace": 1.0, "pelvis": 0.85, "button": 1.3}


def unwrap(b, size):
    names = np.unique(b.part)
    move = {k: i * 9.0 for i, k in enumerate(names)}
    flat = b.v * np.array([GAIN.get(p, 1.0) for p in b.part])[:, None]
    flat[:, 0] += [move[k] for k in b.part]
    if b.lod == 0:
        # The face unrolls from the nape into one chart.
        rows = np.flatnonzero(b.part == "face")
        q = b.local[rows]
        turn = np.where(np.abs(q[:, 0]) < 1.5, q[:, 0], np.sign(q[:, 0]) * (1.5 + (np.abs(q[:, 0]) - 1.5) * 0.35))
        flat[rows] = np.column_stack([move["face"] + turn * 0.150 * 1.9, q[:, 1] * 1.9, 0 * turn])
    atlas = xatlas.Atlas()
    atlas.add_mesh(flat.astype(np.float32), b.f.astype(np.uint32))
    charts, pack = xatlas.ChartOptions(), xatlas.PackOptions()
    charts.max_iterations, charts.max_cost = 3, 8 if size > 1000 else 14
    pack.resolution, pack.padding, pack.bruteForce = size, 7 if size > 1000 else 3, size < 1000
    atlas.generate(charts, pack)
    _, faces, uv = atlas[0]
    return uv[faces]


def texels(b, uv, size):
    face, _, bary = raster(np.concatenate([uv * size, np.zeros((*uv.shape[:2], 1))], 2), size, size)
    used = face >= 0
    return used, face[used], bary[used]


# ---------------------------------------------------------------- the near tier
def seam(c, away, depth=1.0, thread=(0.40, 0.33, 0.31)):
    c *= (1 - 0.45 * depth * np.exp(-((away / 0.0030) ** 2)))[:, None]
    mix(c, thread, 0.30 * depth * np.exp(-(((np.abs(away) - 0.0060) / 0.0012) ** 2)))


def cloth(target, p, tint, seed, blood=0.30, moss=0.26):
    """Homespun like the picture's: its weave, wear, old blood and moss."""
    turn = np.arctan2(p[:, 2], p[:, 0] + 0.08)
    weave = tile(target, (395, 742, 425, 830), turn * 170 + 60 * noise(p, 9, seed + 11), p[:, 1] * 900 + np.hypot(p[:, 0], p[:, 2]) * 260 + 90 * noise(p, 7, seed + 12)) @ LUMA
    c = np.asarray(tint) * (0.80 + 0.20 * np.clip(weave / weave.mean(), 0.5, 1.6))[:, None]
    c = c * (1 + 0.14 * noise(p, 7, seed) + 0.10 * noise(p, 26, seed + 1) + 0.12 * noise(p, 90, seed + 2) + 0.13 * noise(p * [1, 0.5, 1], 330, seed + 10))[:, None]
    mix(c, [0.31, 0.215, 0.175], ragged(p, 13, seed + 3, 0.20, 5) * 0.22)
    mix(c, MOSS * (1 + 0.5 * noise(p, 40, seed + 4))[:, None], ragged(p * [1, 0.7, 1], 5, seed + 5, moss + 0.07, 9) * 0.7)
    mix(c, BLOOD * (0.90 + 0.5 * noise(p, 34, seed + 6) + 0.6 * noise(p, 150, seed + 9))[:, None], ragged(p * [1, 0.6, 1], 8, seed + 7, blood, 14) * 0.92)
    mix(c, BLOOD * 0.8, ragged(p, 48, seed + 8, 0.40, 9) * 0.7)
    return c


LINEN, TROUSER, SKIN = np.array([0.455, 0.392, 0.390]), np.array([0.415, 0.325, 0.285]), np.array([0.415, 0.385, 0.285])


def flesh(p, seed=101):
    c = SKIN * [0.88, 0.93, 0.95] * (0.98 + 0.45 * noise(p, 18, seed) + 0.40 * noise(p, 70, seed + 1))[:, None]
    mix(c, [0.46, 0.085, 0.070], ragged(p, 20, seed + 2, 0.24, 7) * 0.8)
    mix(c, [0.24, 0.17, 0.11], ragged(p, 60, seed + 3, 0.34, 8) * 0.6)
    return c


def in_neck(p):
    turn = np.arctan2(p[:, 2] - body.LEAN, p[:, 0] + 0.08)
    return (p[:, 1] > body.neck_y(turn)) & (np.hypot(p[:, 0] + 0.08, p[:, 2]) < 0.19) & (np.cos(turn) > -0.3)


def drawn(target, kind, p, local, normal):
    """What the picture does not show, piece by piece."""
    c = cloth(target, p, LINEN, 3)
    turn = np.arctan2(p[:, 2] - body.LEAN, p[:, 0] + 0.08)
    if kind == "shirt":
        crease(c, turn * 7 + 9 * noise(p * [1, 0.5, 1], 6, 26), 0.8 * step(0.95, 0.72, p[:, 1]))
        crease(c, p[:, 1] * 38 + 14 * noise(p, 4, 27) + 4 * np.cos(turn * 2), 0.5 * step(0.80, 0.68, p[:, 1]) * step(-0.1, -0.6, np.cos(turn)))
        mix(c, [0.27, 0.185, 0.15], step(0.72, 0.62, p[:, 1] + 0.05 * noise(p, 18, 28)) * 0.5)
        back = np.cos(turn) < -0.1
        seam(c, np.where(back, p[:, 1] - 1.000 - 0.02 * np.cos(turn), 1))
        seam(c, (np.abs(turn) - np.pi / 2) * 0.2, 0.7)
        number(c, p, back)
        c[in_neck(p)] = DARK_BLOOD * 0.9
    elif kind == "collar":
        c = BLOOD * 0.86 * (1 + 0.8 * noise(p, 50, 61))[:, None]
        c *= (0.86 + 0.2 * (np.sin(np.arctan2(p[:, 2], p[:, 0] + 0.08) * 90 + p[:, 1] * 300) > -0.3))[:, None]
    elif kind == "neck":
        c = flesh(p, 141)
        mix(c, DARK_BLOOD, step(1.10, 1.05, p[:, 1]))
    elif kind == "sleeve":
        c = cloth(target, p, LINEN * 0.97, 33, 0.30, 0.24)
        crease(c, p[:, 1] * 46 + 16 * noise(p, 5, 36) + np.abs(p[:, 2]) * 30, 0.6)
        mix(c, [0.27, 0.185, 0.15], step(0.86, 0.76, p[:, 1] + 0.06 * noise(p, 20, 37)) * 0.45)
    elif kind in ("leg", "pelvis", "rag"):
        c = cloth(target, p, TROUSER, 53, 0.26, 0.26)
        around = np.arctan2(p[:, 2] - 0.19 * np.sign(p[:, 2]), p[:, 0] + 0.03)
        crease(c, p[:, 1] * 78 + 3.0 * np.sin(around * 1.5 + 1) + 12 * noise(p, 6, 106), 0.9 * step(0.45, 0.36, p[:, 1]))
        crease(c, p[:, 1] * 42 + np.abs(p[:, 2]) * 44 + 12 * noise(p, 5, 107), 0.75 * step(0.40, 0.46, p[:, 1]) * step(0.58, 0.52, p[:, 1]) * step(0.02, -0.06, p[:, 0]))
        mix(c, [0.25, 0.165, 0.13], step(0.36, 0.29, p[:, 1] + 0.05 * noise(p, 20, 108)) * 0.55)
        # Patch pockets on the seat.
        beside, high = np.abs(np.abs(p[:, 2]) - 0.105), p[:, 1] - 0.520
        rim = np.maximum(beside - 0.047, np.abs(high) - 0.044)
        seam(c, np.where(p[:, 0] < -0.10, rim, 1), 0.9)
        seam(c, np.where(normal[:, 2] * np.sign(p[:, 2]) > 0.8, p[:, 0] + 0.045, 1), 0.7)
        if kind == "pelvis":
            seam(c, np.where(np.abs(normal[:, 0]) > 0.4, p[:, 2] - 0.012, 1), 0.8)
        if kind == "rag":
            mix(c, BLOOD * 0.8, ragged(p, 26, 74, 0.02, 8) * 0.8)
            mix(c, LINEN, step(0.80, 1.0, local[:, 1] + 0.3 * noise(p, 60, 75)) * 0.5)
    elif kind == "fray":
        c = np.where(p[:, 1:2] > 0.6, LINEN, TROUSER) * (1 + 0.8 * noise(p, 60, 151) + 0.5 * noise(p, 190, 152))[:, None]
        mix(c, BLOOD * (0.95 + 0.6 * noise(p, 50, 153))[:, None], ragged(p, 22, 154, -0.10, 8) * 0.95)
    elif kind == "sock":
        c = LINEN * 0.92 * (0.95 + 0.4 * noise(p, 30, 81) + 0.10 * np.sin(np.arctan2(p[:, 2] - 0.24 * np.sign(p[:, 2]), p[:, 0] + 0.06) * 46))[:, None]
        mix(c, BLOOD * 0.9, (np.abs((p[:, 1] / 0.026 + 0.25 * noise(p, 20, 82)) % 1 - 0.5) < 0.24) * 0.95)
        mix(c, [0.31, 0.215, 0.175], ragged(p, 14, 83, 0.06, 4) * 0.5)
    elif kind in ("belt", "buckle"):
        c = np.array([0.215, 0.120, 0.090]) * (1 + 0.6 * noise(p, 30, 87) + 0.4 * noise(p, 90, 88))[:, None]
        mix(c, [0.46, 0.35, 0.29], np.exp(-(((np.abs(p[:, 1] - 0.613) - 0.0145) / 0.0018) ** 2)) * 0.45)
        for a in (0.9, -0.9, 2.3, -2.3):
            loop = np.abs(np.arctan2(np.sin(turn - a), np.cos(turn - a))) * 0.17
            c = np.where((loop < 0.011)[:, None], TROUSER * 0.9 * (1 + 0.5 * noise(p, 40, 89))[:, None], c)
    elif kind in ("shoe", "lace", "tongue_"):
        c = np.array([0.185, 0.165, 0.200]) * (1 + 0.35 * noise(p, 24, 91) + 0.5 * noise(p, 110, 92))[:, None]
        x, z = shoe_frame(p)
        y = p[:, 1]
        cream = np.array([0.47, 0.39, 0.35]) * (1 + 0.5 * noise(p, 60, 97))[:, None]
        # Three stripes down each flank, a pale heel tab and toe, stitched quarters.
        flank = step(0.026, 0.036, np.abs(z)) * step(0.046, 0.052, y) * step(0.150, 0.142, y)
        for at in (-0.052, -0.016, 0.020):
            mix(c, cream, flank * step(0.0105, 0.0080, np.abs(x - at - (y - 0.09) * 0.55)) * (ragged(p, 60, 98, 0.30, 9) < 0.5) * 0.92)
        heel = x + 0.118 + 0.05 * (y - 0.1)
        mix(c, [0.105, 0.085, 0.105], step(0.004, -0.002, heel) * 0.65)
        mix(c, cream, step(0.013, 0.010, np.abs(z)) * (x < -0.10) * step(0.136, 0.142, y) * 0.7)
        seam(c, heel, 0.9)
        seam(c, np.where(y > 0.04, x - 0.118 + 1.6 * z**2 * 4, 1), 0.9)
        mix(c, cream, step(0.118, 0.124, x + 6.4 * z**2) * 0.85)
        seam(c, np.where(np.abs(z) > 0.03, y - 0.172 + 0.10 * np.maximum(x, 0), 1), 0.8)
        mix(c, [0.36, 0.25, 0.20], ragged(p, 26, 93, 0.24, 6) * 0.55)
        mix(c, [0.34, 0.235, 0.185], step(0.085, 0.045, y + 0.03 * rough(p, 30, 99)) * 0.55)
        mix(c, BLOOD * 0.8, ragged(p, 40, 100, 0.42, 9) * 0.7)
        if kind == "lace":
            c = np.array([0.50, 0.42, 0.37]) * (1 + 0.6 * noise(p, 70, 94))[:, None]
    elif kind == "sole":
        c = np.array([0.46, 0.36, 0.31]) * (0.95 + 0.5 * noise(p, 26, 95))[:, None]
        mix(c, [0.27, 0.17, 0.13], ragged(p, 20, 96, 0.08, 8) * 0.5 + step(0.022, 0.004, p[:, 1]) * 0.6)
        mix(c, [0.17, 0.10, 0.08], np.exp(-(((p[:, 1] - 0.037) / 0.0025) ** 2)) * 0.8)
        under = normal[:, 1] < -0.6
        tread = (np.sin(p[:, 0] * 210) > 0.1) ^ (np.sin(p[:, 2] * 120) > 0.5)
        c[under] = np.where(tread[under, None], [[0.22, 0.14, 0.12]], [[0.11, 0.07, 0.06]])
    elif kind in ("hand", "finger", "forearm"):
        c = flesh(p)
        if kind == "forearm":
            mix(c, BLOOD * 0.9, ragged(p, 12, 121, 0.02, 7) * step(0.735, 0.775, p[:, 1]))
    elif kind == "lining":
        c = np.array([0.100, 0.060, 0.055]) * (1 + 0.5 * noise(p, 60, 19))[:, None]
    elif kind in ("cap", "button", "bill"):
        c = cap_cloth(target, kind, p, local)
    elif kind == "raw":
        r = local[:, 0] + 0.12 * noise(p, 40, 111)
        c = np.array([0.46, 0.045, 0.045]) * (1 + 0.9 * noise(p, 55, 112))[:, None]
        mix(c, [0.62, 0.20, 0.15], ragged(p, 45, 113, 0.10, 8) * 0.6)
        mix(c, [0.17, 0.015, 0.02], step(0.72, 0.95, r) + np.exp(-(((r - 0.36) / 0.06) ** 2)))
        mix(c, [0.74, 0.62, 0.47], step(0.33, 0.27, r))
        mix(c, [0.36, 0.10, 0.08], step(0.15, 0.08, r))
    return c


def number(c, p, back):
    """A faded 7 across his shoulders."""
    z, y = p[:, 2] - body.LEAN, p[:, 1] - 0.895
    bar = (np.abs(y - 0.070) < 0.018) & (np.abs(z) < 0.062)
    leg_ = (np.abs(z - 0.036 - (y - 0.05) * 0.42) < 0.019) & (y < 0.07) & (y > -0.085)
    hook = (np.abs(z + 0.050) < 0.012) & (y > 0.030) & (y < 0.088)
    on = back & (bar | leg_ | hook) & (ragged(p, 34, 77, 0.34, 10) < 0.5)
    mix(c, BLOOD * 0.95 * (1 + 0.5 * noise(p, 60, 78))[:, None], on * 0.9)


def cap_cloth(target, kind, p, local):
    h = to_head(p)
    if kind == "bill":
        c = cloth(target, p, MOSS * 1.05, 43, 0.0, 0.3)
        mix(c, BLOOD * 0.95, step(0.42, 0.52, local[:, 1]))
        mix(c, DARK_BLOOD, step(0.78, 0.86, local[:, 1]) * 0.8)
        return c
    if kind == "button":
        return BLOOD * (1 + 0.6 * noise(p, 60, 41))[:, None]
    turn = np.arctan2(h[:, 2], h[:, 0] - CAP_U)
    reach = np.hypot(h[:, 2], h[:, 0] - CAP_U)
    c = cloth(target, p, LINEN * 0.98, 13, 0.20, 0.24)
    side = np.abs(turn)
    red = (side > 0.93) & (side < 1.32)
    mix(c, BLOOD * (0.95 + 0.5 * noise(p, 30, 14))[:, None], red * (ragged(p, 26, 16, 0.32, 10) < 0.5) * 0.95)
    for a in (0, 0.93, 1.32, 1.98, 2.62):
        seam(c, (side - a) * reach, 0.8)
    v = h[:, 1] - body.rim_v(turn)
    seam(c, v - 0.016, 0.8)
    mix(c, [0.24, 0.17, 0.13], step(0.09, 0.0, v + 0.05 * noise(p, 14, 17)) * step(1.2, 1.9, side) * 0.7)
    hole = np.hypot((np.pi - side) * 0.20 / 0.052, (v - 0.022) / 0.036)
    mix(c, [0.10, 0.06, 0.05], step(1.03, 0.94, hole) * (v > 0.020))
    seam(c, np.where(side > 2.4, (hole - 1.14) * 0.036, 1), 0.8)
    inside = (v < 0.003) & (reach < 0.190)
    c[inside] = [0.11, 0.06, 0.055]
    return c


def warp(q, pairs, reach=80):
    a, z = (np.array([p[k] for p in pairs], float) for k in (0, 1))
    shift = RBFInterpolator(a, z - a, kernel="thin_plate_spline", smoothing=4.0)(q)
    far = np.min(np.linalg.norm(q[:, None] - a[None], axis=2), 1)
    return q + shift * step(reach, reach * 0.4, far)[:, None]


def paint_near(b, uv):
    target = np.asarray(Image.open(HERE / "paint/target.webp").convert("RGB")).astype(np.float32) / 255
    posed = pose_of(b)
    screen = body.on_picture(posed)
    used, face, bary = texels(b, uv, SIZE[0])
    at = lambda values: (values[b.f[face]] * bary[:, :, None]).sum(1)
    where, normal, spot, local = at(b.v), unit(at(normals(b.v, b.f))), at(screen), at(b.local)
    facing = (unit(at(normals(posed, b.f))) * unit(body.SHOT["eye"] - at(posed))).sum(1)
    kind = b.part[b.f[face][:, 0]]
    right = where[:, 2] > 0
    _, depth, _ = raster(screen[b.f], W, H)
    shown = map_coordinates(maximum_filter(depth, 3), [spot[:, 1] - 0.5, spot[:, 0] - 0.5], order=0) - spot[:, 2] < 0.0011
    r, g, bl = target.transpose(2, 0, 1)
    # Edges the low sun gilds are light, not paint.
    gilt = ((r - bl > 0.26) & (g > 0.45 * r) & (g - bl > 0.10) & (bl < 0.55 * r) & (r > 0.52)).astype(np.uint8)
    gilt = cv2.dilate(cv2.morphologyEx(gilt, cv2.MORPH_OPEN, np.ones((3, 3), np.uint8)), np.ones((11, 11), np.uint8)) > 0
    # Along the outline it warms everything.
    whole = np.zeros((H, W), np.uint8)
    for shape in sum(AREAS.values(), []):
        cv2.fillPoly(whole, [np.array(shape)], 1)
    rim = cv2.distanceTransform(whole, cv2.DIST_L2, 5)
    rim = rim < np.where(np.arange(H) < 860, 22, 40)[:, None]
    warm = ((r - bl > 0.20) & (g > 0.44 * r) & (g < 0.84 * r) & (r > 0.52) & rim).astype(np.uint8)
    warm = cv2.GaussianBlur(cv2.dilate(cv2.morphologyEx(warm, cv2.MORPH_OPEN, np.ones((3, 3), np.uint8)), np.ones((13, 13), np.uint8)).astype(np.float32), (7, 7), 0)
    backdrop = cv2.dilate(((bl > r + 0.02) & (g < 0.45)).astype(np.uint8), np.ones((7, 7), np.uint8))
    seen, amount = np.zeros((len(where), 3)), np.zeros(len(where))
    for k in np.unique(kind):
        for side, half in (("R", right), ("L", ~right)):
            rows = np.flatnonzero((kind == k) & half)
            if k in ("raw", "lining") or not len(rows):
                continue
            name = AREA_OF.get(k, k) if not (k == "button") else ("cap" if where[rows, 1].mean() > 1.3 else "shirt")
            name += side if name in SIDED else ""
            q = spot[rows, :2]
            if name in STRAY:
                q = warp(q, STRAY[name])
            pix = [q[:, 1] - 0.5, q[:, 0] - 0.5]
            seen[rows] = sample(target, q[:, 0] - 0.5, q[:, 1] - 0.5)
            a = step(0.36, 0.58, facing[rows]) * shown[rows] * (map_coordinates(area(name), pix, order=0, mode="constant") > 0)
            if k not in ("face", "tooth", "tongue", "bill"):
                a[map_coordinates(gilt.astype(np.uint8), pix, order=0) > 0] = 0
            if k in ("hand", "finger", "forearm"):
                # The low sun bleaches the skin; the game brings its own.
                seen[rows] *= np.minimum(1, 0.42 / np.maximum(seen[rows] @ LUMA, 1e-3))[:, None] ** 0.8
            if k == "shirt":
                # Inside the open neck only the red undershirt counts, not the cloth beside it.
                a[(seen[rows, 0] < 1.7 * seen[rows, 1]) & in_neck(where[rows])] = 0
            if k in ("sock", "fray"):
                a[:] = 0  # Too narrow to project cleanly: its stripes are drawn.
            if k in ("leg", "pelvis", "rag"):
                # Through the torn edge the picture shows its backdrop.
                a[map_coordinates(backdrop, pix, order=0) > 0] = 0
            if k in ("shirt", "sleeve", "leg", "pelvis", "cap", "sock", "shoe", "sole", "rag"):
                a *= 1 - np.clip(map_coordinates(warm, pix, order=1) * 1.6, 0, 1)
            amount[rows] = a
    amount[(kind == "hair") & (seen[:, 1] > 0.80 * seen[:, 0])] = 0

    out = np.zeros((len(where), 3))
    for k in np.unique(kind):
        rows = np.flatnonzero(kind == k)
        p, a = where[rows], amount[rows].copy()
        base = drawn(target, k, p, local[rows], normal[rows])
        good = np.flatnonzero(a > 0.75)
        fray = rough(p, 34, 131)
        plain = lambda c: (c.max(1) - c.min(1) < 0.20) & (c @ LUMA > 0.22)
        if k in ("cap", "shirt", "sleeve", "leg", "pelvis") and len(good) > 400:
            # The drawn cloth takes the tone of the pictured one.
            tone = np.median(seen[rows][good][plain(seen[rows][good])], 0) / np.median(base[plain(base)], 0)
            base *= (1 + (np.clip(tone, 0.75, 1.3) - 1) * 0.8) * [0.86, 0.89, 0.93]
        if len(good) > 400 and k in ("cap", "shirt", "sleeve", "leg", "pelvis", "shoe", "sock", "sole", "belt", "forearm", "bill"):
            # His other half shows what this one hides.
            centre = to_head(p) if k in ("cap", "bill") else p - ([0, 0, body.LEAN] if k in ("shirt", "belt") else 0)
            left = centre[:, 2] < 0
            other = centre * [1, 1, -1]
            if k in ("sleeve", "leg", "shoe", "sock", "sole", "forearm"):
                shift = np.array([body.leg_shift(y, -1)[0] for y in (0.1, 0.3)]).mean() if k in ("leg", "shoe", "sock", "sole") else 0
                other = other + np.column_stack([np.where(left, -shift, shift), 0 * a, 0 * a])
            some = good[:: max(1, len(good) // 200000)]
            # Single spots seen between fingers would be mirrored as round discs: only whole patches lend.
            _, cell = np.unique(np.floor(centre[good] / 0.005).astype(int), axis=0, return_index=True)
            solid = cKDTree(centre[good][cell]).query(other, k=14)[0][:, 13]
            far, i = cKDTree(np.c_[centre, normal[rows] * 0.05][some]).query(np.c_[other, normal[rows] * [1, 1, -1] * 0.05], k=3)
            borrowed = seen[rows][some][i].mean(1)
            fit = step(0.034, 0.012, far[:, 0]) * step(0.034, 0.020, solid)
            if k == "cap":
                fit *= step(2.1, 1.8, np.abs(np.arctan2(centre[:, 2], centre[:, 0] - CAP_U)))
            if k == "sleeve":
                fit *= step(0.020, 0.008, far[:, 0])
            if k in ("shirt",):
                fit *= step(0.0, 0.25, normal[rows][:, 0])
            if k == "shirt":
                fit[in_neck(p)] = 0
            base += (borrowed - base) * (step(0.35, 0.65, fit + 0.45 * fray * (fit < 0.98)) * 0.95)[:, None]
        if k in ("cap", "shirt", "sleeve", "leg", "pelvis") and len(good) > 400:
            # Around each pictured patch the drawn cloth starts out in that patch's own light.
            clean = good[plain(seen[rows][good])]
            _, cell = np.unique(np.floor(p[clean] / 0.006).astype(int), axis=0, return_index=True)
            near_, i = cKDTree(p[clean][cell]).query(p, k=24)
            goal = seen[rows][clean][cell][i].mean(1)
            calm = plain(base)
            _, cell = np.unique(np.floor(p[calm] / 0.006).astype(int), axis=0, return_index=True)
            _, i = cKDTree(p[calm][cell]).query(p, k=24)
            own = base[calm][cell][i].mean(1)
            base *= 1 + (np.clip(goal / np.maximum(own, 1e-3), 0.65, 1.45) - 1) * (step(0.16, 0.02, near_[:, 0]) * 0.9)[:, None]
        if k in ("forearm", "hand", "finger") and len(good) > 400:
            # The sunlit skin of the picture takes the green of the skin beside it.
            tone = lambda c: np.median(c[c[:, 0] < c[:, 1] * 1.35], 0)
            shift = tone(base) / tone(seen[rows][good])
            green = step(1.45, 1.25, seen[rows, 0] / np.maximum(seen[rows, 1], 1e-3))[:, None]
            seen[rows] *= 1 + (np.clip(shift, 0.6, 1.3) - 1) * green * 0.75
        if k == "sleeve":
            # Inside the torn hem it is raw and dark.
            deep = local[rows][:, 1] > 0.80
            base[deep] = DARK_BLOOD * (1 + 0.8 * noise(p[deep], 40, 71))[:, None]
            mix(base, BLOOD * 0.8, step(0.60, 0.70, local[rows][:, 1]) * ~deep * ragged(p, 22, 72, -0.15, 8))
        if k not in ("face", "tooth", "tongue", "hair"):
            # One surface frays into the other instead of fading.
            a = step(0.30, 0.70, a + 0.55 * fray * (a > 0.01) * (a < 0.98))
        out[rows] = base + (seen[rows] - base) * a[:, None]
    head_paint(out, target, where, seen, amount, facing, kind, local)
    nails(out, where, kind, b.nails)
    rows = kind == "raw"

    limb = np.isin(b.part, ("sleeve", "fray", "hand", "finger", "forearm"))
    apart = lambda p, m: p + np.column_stack([0 * m, 0 * m, np.sign(p[:, 2]) * m * 0.06])
    light = 0.45 + 0.65 * sky(apart(b.v, limb), b.f, apart(where, np.isin(kind, ("sleeve", "hand", "finger", "forearm"))), normal, 64, 560) ** 0.8
    light = 1 - (1 - np.minimum(light, 1.05)) * (1 - 0.7 * amount)
    soft = np.isin(kind, ("face", "tooth", "ear"))
    light[soft] = 1 - (1 - light[soft]) * 0.4
    light[rows] = 1
    # The sock is soaked where the trousers hide it: a lost shin folds this band into the raw end.
    soaked = np.flatnonzero((kind == "sock") & (where[:, 1] > 0.18))
    p = where[soaked]
    wet = step(0.246, 0.254, p[:, 1] + 0.030 * noise(p, 32, 121))[:, None]
    gore = np.array([0.34, 0.030, 0.034]) * (1 + 1.1 * noise(p, 50, 122))[:, None]
    out[soaked] += (gore - out[soaked]) * wet
    light[soaked] += (1 - light[soaked]) * wet[:, 0]
    trousers = np.isin(kind, ("leg", "pelvis")) & (where[:, 1] > 0.36)
    light[trousers] = np.maximum(light[trousers], 0.74)
    h = to_head(where)
    glowing = (kind == "face") & (h[:, 0] > 0) & (eye_r(h[:, 2], h[:, 1]) < 0.97)
    seams = np.isin(kind, ("shirt", "sleeve")) & (where[:, 1] > 0.86)
    light[seams] = np.maximum(light[seams], 0.72)
    # The bench's sun stands higher than the picture's.
    top = np.where(np.isin(kind, ("bill", "shoe", "lace", "sole")), 0.30, 0.10) * step(0.45, 0.95, normal[:, 1])
    light = light * (1 - top)
    out *= np.where(glowing, 1, light)[:, None] ** np.array([0.90, 1.02, 1.05])
    return used, where, normal, kind, grade(np.clip(out, 0, 1), kind, glowing)


# Spots of the face: aside and height in the head frame, and where the picture has them.
FEATURES = [
    ((EYE_W, EYE_V), (373, 433)), ((EYE_W + EYE_RW, EYE_V + EYE_RW * 0.22), (337, 430)), ((EYE_W - EYE_RW, EYE_V - EYE_RW * 0.22), (405, 437)), ((EYE_W, EYE_V + EYE_RV), (373, 422)), ((EYE_W, EYE_V - EYE_RV), (373, 445)),
    ((-EYE_W, EYE_V), (482, 402)), ((-EYE_W - EYE_RW, EYE_V + EYE_RW * 0.22), (499, 388)), ((-EYE_W + EYE_RW, EYE_V - EYE_RW * 0.22), (463, 418)), ((-EYE_W, EYE_V + EYE_RV), (484, 390)), ((-EYE_W, EYE_V - EYE_RV), (481, 415)),
    ((0, 0.176), (449, 455)), ((0, 0.158), (443, 467)), ((0.026, 0.170), (428, 457)), ((-0.026, 0.170), (463, 450)),
    ((0, MOUTH_V + MOUTH_H), (440, 482)), ((MOUTH_W, MOUTH_V), (396, 522)), ((-MOUTH_W, MOUTH_V), (478, 500)), ((0, MOUTH_V - MOUTH_H), (434, 551)), ((0.040, MOUTH_V + 0.034), (410, 499)), ((0.038, MOUTH_V - 0.036), (407, 544)), ((-0.040, MOUTH_V + 0.034), (470, 481)), ((-0.038, MOUTH_V - 0.036), (464, 534)),
    ((0, 0.016), (428, 574)), ((0.045, 0.016), (398, 562)), ((0.085, 0.060), (352, 510)), ((0.110, 0.130), (322, 462)),
]


def head_paint(out, target, where, seen, amount, facing, kind, local):
    rows = np.flatnonzero(kind == "face")
    h = to_head(where[rows])
    place = lambda p: body.on_picture((np.c_[p, np.ones(len(p))] @ POSE["head"].T)[:, :3])[:, :2]
    a = np.array([q for q, _ in FEATURES], float)
    mark = place(from_head(body.face_at(body.turn_of(a[:, 0], a[:, 1]), a[:, 1])))
    goal = np.array([c for _, c in FEATURES], float)
    shift = RBFInterpolator(mark, goal - mark, kernel="thin_plate_spline", smoothing=2.0)

    def lay(p):
        q = place(p)
        q = q + shift(q) * step(70, 25, np.min(np.linalg.norm(q[:, None] - mark[None, ::2], axis=2), 1))[:, None]
        return sample(target, q[:, 0] - 0.5, q[:, 1] - 0.5)

    own, twin = lay(where[rows]), lay(from_head(h * [1, 1, -1]))
    skin = SKIN * [0.80, 0.86, 0.86] * (0.95 + 0.7 * noise(h, 14, 121) + 0.5 * noise(h, 60, 122))[:, None]
    mix(skin, [0.20, 0.12, 0.08], ragged(h, 55, 123, 0.30, 9) * 0.7)
    mix(skin, [0.44, 0.08, 0.07], ragged(h, 16, 124, 0.22, 7) * 0.7)
    good = np.maximum(step(-0.030, 0.0, h[:, 2]), step(0.35, 0.60, facing[rows]))
    c = twin + (own - twin) * good[:, None]
    wide = np.abs(np.arctan2(h[:, 2], h[:, 0] + 0.02))
    c += (skin - c) * np.maximum(step(0.75, 1.15, wide + 0.35 * step(0.08, 0.02, h[:, 1])), step(0.000, -0.018, h[:, 1]))[:, None]
    # Under the bill and the hair: brow skin, then dark roots.
    c += (skin * 0.72 - c) * step(0.250, 0.262, h[:, 1])[:, None]
    mix(c, [0.15, 0.09, 0.06], np.maximum(step(0.290, 0.310, h[:, 1]), step(1.98, 2.2, wide) * step(0.04, 0.10, h[:, 1])))
    m, e = mouth_r(h[:, 2], h[:, 1]), eye_r(h[:, 2], h[:, 1])
    # On the far edge of the drawn cheek lies the low sun.
    c += (skin - c) * (step(-0.045, -0.065, h[:, 2]) * step(0.36, 0.46, c @ LUMA) * step(1.15, 1.35, m) * step(1.1, 1.3, e))[:, None]
    m[h[:, 0] < 0] = e[h[:, 0] < 0] = 9
    aside = np.abs(h[:, 2])
    # Knitted brows.
    line = 0.238 + (aside - 0.04) * 0.34
    brow = (h[:, 0] > 0) * np.exp(-(((h[:, 1] - line) / 0.009) ** 4)) * step(0.012, 0.022, aside) * step(0.118, 0.098, aside)
    mix(c, [0.13, 0.075, 0.055], brow * 0.75)
    mix(c, [0.27, 0.045, 0.05], step(1.03, 0.97, m))
    mix(c, [0.085, 0.015, 0.022], step(0.93, 0.80, m))
    # The living face darkens the sockets again, so they start out as skin.
    dim = step(0.26, 0.12, c @ LUMA) * step(3.4, 2.4, e) * step(1.15, 1.4, e) * (1 - brow) * (m > 1.3)
    mix(c, [0.31, 0.245, 0.190], dim * 0.6)
    s = aside - EYE_W
    mix(c, [0.13, 0.045, 0.040], np.exp(-(((e - 1.06) / 0.13) ** 2)) * 0.6)
    mix(c, [0.95, 0.055, 0.04], step(1.0, 0.93, e))
    glow = np.exp(-((s / 0.017) ** 2) - ((h[:, 1] - EYE_V - s * 0.22 - 0.002) / 0.009) ** 2)
    mix(c, [1.0, 0.36, 0.27], glow * step(1.0, 0.9, e) * 0.65)
    out[rows] = c
    rows = np.flatnonzero(kind == "ear")
    h = to_head(where[rows])
    c = SKIN * 0.82 * (0.95 + 0.5 * noise(h, 30, 71))[:, None]
    mix(c, [0.16, 0.055, 0.05], step(0.95, 0.45, np.hypot((h[:, 0] + 0.024) / 0.014, (h[:, 1] - 0.180) / 0.024)) * 0.55)
    out[rows] = c
    rows = np.flatnonzero(kind == "tooth")
    p = to_head(where[rows])
    c = np.tile([0.72, 0.60, 0.47], (len(rows), 1))
    mix(c, [0.42, 0.17, 0.12], step(0.40, 0.0, local[rows][:, 1]) * 0.8 + 0.2 * (np.abs(local[rows][:, 0] - 0.5) > 0.36))
    out[rows] = c * (1 + 0.35 * noise(p, 60, 75))[:, None]
    rows = np.flatnonzero(kind == "tongue")
    p = to_head(where[rows])
    c = np.tile([0.40, 0.07, 0.085], (len(rows), 1))
    mix(c, [0.16, 0.03, 0.04], np.exp(-((p[:, 2] / 0.005) ** 2)) * 0.6 + step(0.055, 0.025, p[:, 0]) * 0.7)
    out[rows] = c * (1 + 0.5 * noise(p, 70, 77))[:, None]
    rows = np.flatnonzero(kind == "hair")
    h = to_head(where[rows])
    along, seed = local[rows].T
    lane = np.column_stack([np.arctan2(h[:, 2], h[:, 0] + 0.03) * 0.17, h[:, 1] * 0.10, seed * 0.05])
    streak = noise(lane, 190, 81) + 0.8 * noise(lane, 430, 82)
    lock = seed >= 9
    # In a lock the strands run from root to tip.
    which, across = np.floor(seed / 2), np.clip(seed % 2, 0, 1)
    strand = np.column_stack([across * 7.5 + which * 3.7, along * 0.5 + 0.35 * np.sin(which), which * 1.3])
    streak = np.where(lock, 1.1 * noise(strand, 1, 83) + 0.9 * noise(strand * [1, 1.4, 1], 3.1, 84) + 0.35 * np.sin(which * 2.4), streak)
    c = np.tile([0.196, 0.148, 0.116], (len(rows), 1))
    mix(c, [0.325, 0.255, 0.200], step(-0.12, 0.60, streak + 0.45 * (along - 0.4)) * 0.95)
    mix(c, [0.120, 0.078, 0.056], step(-0.14, -0.55, streak) * 0.8)
    rim = np.where(lock, np.minimum(across, 1 - across), 0.5)
    c *= (0.68 + 0.46 * step(0.05, 0.6, along))[:, None] * (0.72 + 0.28 * step(0.03, 0.16, rim))[:, None]
    out[rows] = c + (seen[rows] - c) * (amount[rows] * 0.35)[:, None]


def nails(out, where, kind, spots):
    rows = np.flatnonzero(kind == "finger")
    for a, tip in spots:
        d, t = where[rows] - a, unit(tip - a)
        along = d @ t
        r = np.hypot(along / 0.0115, np.linalg.norm(d - along[:, None] * t, axis=1) / 0.0092)
        c = out[rows]
        mix(c, [0.15, 0.07, 0.055], step(1.30, 1.08, r) * 0.8)
        mix(c, [0.56, 0.45, 0.35], step(1.04, 0.92, r))
        out[rows] = c


# What the bench's midday light shows for each paint value, measured on painted figures.
SHOWN = [0.10, 0.13, 0.18, 0.24, 0.34, 0.42, 0.52, 0.62, 0.78, 1.0]
PAINT = [0.01, 0.06, 0.17, 0.29, 0.43, 0.55, 0.68, 0.79, 0.92, 1.0]


def grade(c, kind, glowing):
    """Paint that comes out as the picture once the game's flat light is on it."""
    grey = (c @ LUMA)[:, None]
    red = step(0.18, 0.34, c[:, 0] - np.maximum(c[:, 1], c[:, 2]) * 1.1)[:, None] * ~glowing[:, None]
    c = np.interp(np.clip((grey + (c - grey) * 0.98) * 1.10, 0.105, 1), SHOWN, PAINT)
    plain = np.isin(kind, ("shirt", "sleeve", "cap", "leg", "pelvis", "rag", "sock"))[:, None] * step(0.42, 0.20, c.max(1) - c.min(1))[:, None]
    c = c * (1 + plain * [-0.02, 0.05, 0.03])
    # Old blood stays deep instead of glaring.
    c += (c * [0.80, 1, 1] + [0, 0.022, 0.026] - c) * red
    face = (kind == "face")[:, None] * (1 - red)
    c *= 1 + 0.10 * face
    c[glowing] = np.clip(c[glowing] * [1.15, 0.8, 0.8], 0, 1)
    return c


FAMILY = {"finger": "hand", "forearm": "hand", "sole": "shoe", "lace": "shoe", "tooth": "face", "tongue": "face", "ear": "face", "rag": "leg", "fray": "none", "collar": "shirt", "buckle": "belt", "pelvis": "leg"}


def paint_far(b, uv, near):
    used, face, bary = texels(b, uv, SIZE[b.lod])
    at = lambda v: (v[b.f[face]] * bary[:, :, None]).sum(1)
    where, normal = at(b.v), unit(at(normals(b.v, b.f)))
    kind = b.part[b.f[face][:, 0]]
    _, p, n, k, colour = near
    fk, fn = (np.array([FAMILY.get(x, x) for x in a]) for a in (kind, k))
    # The cap's button is drawn onto the crown, a shirt button is too small to matter.
    fn[(k == "button")] = "none"
    out = np.zeros((len(where), 3))
    q = to_head(p)
    near_eye = (k == "face") & (q[:, 0] > 0) & (eye_r(q[:, 2], q[:, 1]) < 2.0)
    hidden = (k == "sleeve") & (colour @ LUMA < 0.10)
    for part in np.unique(fk):
        mine, his = fk == part, np.flatnonzero((fn == part) & ~near_eye & ~hidden & ~((k == part) & np.isin(k, ("face", "hair")) & (colour @ LUMA < 0.24)))
        his = his[:: max(1, len(his) // 150000)]
        _, i = cKDTree(np.c_[p[his], n[his] * 0.10]).query(np.c_[where[mine], normal[mine] * 0.10], k=5 if b.lod == 1 else 12)
        out[mine] = colour[his][i].mean(1) * (0.76 if part == "hair" else 1)
    h = to_head(where)
    crown = (kind == "cap") & (np.hypot(h[:, 0] - CAP_U - 0.016, h[:, 2]) < 0.030) & (h[:, 1] > CAP_TOP - 0.05)
    out[crown] = [0.60, 0.05, 0.05]
    rows = (kind == "face") & (h[:, 0] > 0.0)
    e, m = eye_r(h[:, 2], h[:, 1]), mouth_r(h[:, 2], h[:, 1])
    c = out[rows]
    mix(c, [0.10, 0.02, 0.03], step(1.0, 0.8, m[rows]))
    mix(c, [0.86, 0.76, 0.58], step(1.0, 0.9, m[rows]) * step(0.55, 0.65, m[rows]) * (np.abs(h[rows, 1] - MOUTH_V) > 0.020) * 0.85)
    # Only dark sockets: the living face draws the eyes.
    mix(c, [0.17, 0.05, 0.05], step(1.6, 1.0, e[rows]) * 0.75)
    out[rows] = c
    return used, where, normal, kind, out


def smaller(image, factor, path, quality):
    """The tiers the game loads, averaged in linear light."""
    w = image.shape[0] // factor
    a = (image.astype(np.float32) / 255) ** 2.2
    a = a.reshape(w, factor, w, factor, 3).mean((1, 3)) ** (1 / 2.2)
    Image.fromarray(np.clip(a * 255 + 0.5, 0, 255).astype(np.uint8)).save(path, quality=quality, method=6)
    return path.stat().st_size // 1024


def main():
    CACHE.mkdir(parents=True, exist_ok=True)
    near = None
    for lod in range(3):
        b = body.sculpt(lod)
        uv = unwrap(b, SIZE[lod])
        done = paint_near(b, uv) if lod == 0 else paint_far(b, uv, near)
        near = near or done
        image = np.clip(np.rint(spread(done[4], done[0]) * 255), 0, 255).astype(np.uint8)
        path = WEB / f"skin.inf.baseball-cap.lod{lod}.webp"
        Image.fromarray(image).save(path, quality=84, method=5)
        sizes = [smaller(image, 2, path.with_suffix(".mid.webp"), 70 if lod == 0 else 86), smaller(image, 4, path.with_suffix(".low.webp"), 80)]
        flat = [(i, body.NAMES.index(n), w) for i, row in enumerate(b.w) for n, w in row]
        up = uv * [1, -1] + [0, 1]
        np.savez(CACHE / f"baseball-cap.lod{lod}.npz", v=b.v, f=b.f, uv=up.reshape(-1, 2), w=np.array(flat), role=b.role)
        print(lod, len(b.f), "triangles", f"{done[0].mean():.2f} of the map used", path.stat().st_size // 1024, "KB, mid and low", sizes)


if __name__ == "__main__":
    main()
