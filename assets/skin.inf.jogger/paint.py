"""Unwrap and paint the jogger of sculpt.py, then hand the three tiers to build.py.

    nice -n 10 ~/.venvs/3dpipeline/bin/python assets/skin.inf.jogger/paint.py

The target picture (paint/target.webp) is laid onto the body as the figure bench posed it for the
picture (paint/pose.npz: camera, bones, and how that body hung on them). Her other half takes the
mirrored paint; what the picture never shows is drawn from the same cloth and skin. Far tiers take
over the near tier's finished surface.
"""

import json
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
from sculpt import EYE_RV, EYE_RW, EYE_V, EYE_W, MOUTH_H, MOUTH_V, MOUTH_W, eye_r, from_head, mouth_r, step, to_head

ROOT = HERE.parents[1]
CACHE = ROOT / ".cache/assets/figures"
WEB = ROOT / "public/assets/models/skinned"
SIZE = [2048, 512, 256]
QUALITY = {"": 84, "mid": 80, "low": 82}
W, H = 993, 1584
LUMA = np.array([0.3, 0.59, 0.11])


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


_guide = {}


def picture(points):
    """Rest spots on the picture: posed place, and pixel with nearness in metres."""
    if not _guide:
        d = np.load(HERE / "paint/pose.npz")
        share = np.zeros((len(d["rest"]), len(d["names"])))
        rows = np.arange(len(share))
        for k in range(3):
            np.add.at(share, (rows, d["part"][:, k].astype(int)), d["share"][:, k].astype(float))
        _guide.update(tree=cKDTree(d["rest"]), share=share, bones=d["bones"], view=d["view"], proj=d["proj"], eye=d["eye"])
    g, p = _guide, np.atleast_2d(np.asarray(points, float))
    away, k = g["tree"].query(p, k=8)
    w = 1 / (away + 0.006) ** 2
    share = (g["share"][k] * (w / w.sum(1, keepdims=True))[:, :, None]).sum(1)
    posed = np.einsum("ij,jkl,il->ik", share, g["bones"], np.c_[p, np.ones(len(p))])
    near = np.c_[posed, np.ones(len(p))] @ g["view"].T
    c = near @ g["proj"].T
    c = c[:, :2] / c[:, 3:]
    zoom = 1.375 * W / 679
    return posed, np.column_stack([((c[:, 0] + 1) / 2 * 784 - 165) * zoom, ((1 - c[:, 1]) / 2 * 1049 - 119) * zoom, near[:, 2]])


def skin(w, v):
    return from_head(body.face_at(body.turn_of(np.array(float(w)), np.array(float(v))), np.array(float(v))))


def on_band(deg, k):
    return from_head(body.band_at(np.radians(np.array(float(deg))), np.array(float(k))))


def on_brim(deg, k):
    return from_head(body.brim_at(np.radians(np.array(float(deg))), k))


# Spots on the body and where the picture shows them.
FACE = [
    ((EYE_W, EYE_V), (452, 492)), ((EYE_W + EYE_RW, EYE_V + 0.0066), (425, 483)), ((EYE_W - EYE_RW, EYE_V - 0.0066), (479, 502)), ((EYE_W, EYE_V + EYE_RV), (453, 476)), ((EYE_W, EYE_V - EYE_RV), (450, 506)),
    ((-EYE_W, EYE_V), (552, 503)), ((-EYE_W + EYE_RW, EYE_V - 0.0066), (529, 507)), ((-EYE_W - EYE_RW, EYE_V + 0.0066), (573, 493)), ((-EYE_W, EYE_V + EYE_RV), (553, 490)), ((-EYE_W, EYE_V - EYE_RV), (552, 516)),
    ((0, 0.075), (508, 521)), ((0, 0.064), (507, 534)), ((0.013, 0.072), (494, 524)), ((-0.013, 0.072), (520, 527)), ((0, 0.104), (513, 482)),
    ((0, MOUTH_V + MOUTH_H), (488, 547)), ((MOUTH_W, MOUTH_V), (440, 569)), ((-MOUTH_W, MOUTH_V), (527, 575)), ((0, MOUTH_V - MOUTH_H), (479, 597)), ((0.034, MOUTH_V + 0.026), (459, 548)), ((-0.034, MOUTH_V + 0.026), (520, 553)), ((0.034, MOUTH_V - 0.026), (448, 592)), ((-0.034, MOUTH_V - 0.026), (516, 600)),
    ((0, -0.040), (480, 622)), ((0.03, -0.034), (448, 611)), ((-0.03, -0.034), (508, 616)), ((0.066, -0.008), (412, 570)), ((0.088, 0.035), (392, 535)), ((0.082, 0.060), (404, 515)), ((-0.085, 0.045), (573, 545)), ((-0.075, 0.06), (566, 530)), ((0.03, 0.125), (485, 455)), ((-0.03, 0.125), (545, 460)),
]
BAND = [
    (on_band(0, 1), (521, 329)), (on_band(0, 0), (521, 399)), (on_band(30, 1), (436, 335)), (on_band(30, 0), (436, 414)), (on_band(60, 1), (362, 372)), (on_band(60, 0), (353, 416)), (on_band(80, 0.9), (334, 394)), (on_band(80, 0), (333, 408)),
    (on_band(-30, 1), (586, 345)), (on_band(-30, 0), (590, 404)), (on_band(-58, 1), (616, 367)), (on_band(-58, 0), (620, 412)),
]
BRIM = [(on_brim(0, 1), (545, 405)), (on_brim(0, 0), (521, 399)), (on_brim(30, 1), (440, 446)), (on_brim(30, 0), (436, 415)), (on_brim(55, 1), (378, 440)), (on_brim(70, 0.8), (352, 421)), (on_brim(-30, 1), (612, 428)), (on_brim(-30, 0), (590, 405)), (on_brim(-58, 1), (650, 468)), (on_brim(-58, 0), (620, 414))]
# Limb edges in the picture: W NW N NE E SE S SW.
WAYS = [(-1, 0), (-1, -1), (0, -1), (1, -1), (1, 0), (1, 1), (0, 1), (-1, 1)]
PIECES = {
    "armR": (("arm",), 1), "cuffR": (("cuff",), 1), "handR": (("hand", "finger"), 1), "legR": (("leg",), 1), "shoeR": (("shoe", "sole", "lace", "tongue2"), 1), "shortsR": (("shorts",), 1),
    "armL": (("arm",), -1), "cuffL": (("cuff",), -1), "handL": (("hand", "finger"), -1), "legL": (("leg",), -1), "shoeL": (("shoe", "sole", "lace", "tongue2"), -1), "shortsL": (("shorts",), -1),
}
EDGES = {
    "handR": [(129, 940), (132, 930), (217, 924), (247, 932), (250, 990), (241, 1015), (217, 1027), (140, 1000)],
    "handL": [(782, 850), (785, 807), (850, 807), (877, 815), (882, 840), (860, 880), (810, 897), (797, 890)],
    "cuffR": [(117, 920), (140, 867), (157, 861), (197, 880), (204, 905), (195, 922), (130, 942), (122, 935)],
    "cuffL": [(736, 832), (777, 765), (787, 761), (812, 775), (820, 800), (782, 850), (765, 852), (742, 840)],
    "shoeR": [(168, 1440), (221, 1204), (248, 1193), (313, 1268), (325, 1440), (322, 1451), (248, 1458), (173, 1452)],
    "shoeL": [(336, 1382), (377, 1204), (411, 1193), (507, 1253), (587, 1385), (573, 1415), (444, 1440), (346, 1415)],
}


def axis_of(name):
    s = 1 if name.endswith("R") else -1
    ends = {
        "arm": ((-0.072, 0.732, 0.12), (-0.050, 0.665, 0.32)), "cuff": ((-0.048, 0.663, 0.328), (-0.032, 0.629, 0.364)), "hand": ((-0.030, 0.625, 0.370), (0.002, 0.550, 0.398)),
        "leg": ((-0.030, 0.41, 0.112), (-0.060, 0.19, 0.230)) if s > 0 else ((-0.080, 0.41, 0.108), (-0.150, 0.19, 0.216)),
        "shorts": ((-0.030, 0.48, 0.09), (-0.036, 0.39, 0.12)) if s > 0 else ((-0.050, 0.48, 0.09), (-0.09, 0.39, 0.115)),
        "shoe": ((0.0, 0.0, 0.242), (0.0, 0.25, 0.242)) if s > 0 else ((-0.098, 0.0, 0.229), (-0.098, 0.25, 0.229)),
    }[name[:-1]]
    a, c = (np.array(e) * [1, 1, s] for e in ends)
    return a, unit(c - a)


def wrap(p, name):
    a, d = axis_of(name)
    u = np.array([0, 1.0, 0]) if name[:-1] in ("hand", "cuff", "arm") else np.array([1.0, 0, 0])
    u = unit(u - d * (d @ u))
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


# ---------------------------------------------------------------- unwrap
GAIN = {"face": 3.0, "tooth": 1.7, "ear": 1.3, "band": 1.5, "brim": 1.4, "trunk": 1.35, "hem": 1.1, "hand": 1.5, "finger": 1.5, "skull": 1.0, "lock": 0.8, "tie": 1.0, "sole": 1.0, "shoe": 1.35, "neck": 0.9, "tongue": 0.8, "tongue2": 1.0, "lace": 0.8, "plug": 0.7, "seat": 1.1, "shorts": 1.3, "cuff": 1.2, "arm": 1.2, "leg": 1.15}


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
        flat[rows] = np.column_stack([move["face"] + np.where(np.abs(q[:, 0]) < 1.5, q[:, 0], np.sign(q[:, 0]) * (1.5 + (np.abs(q[:, 0]) - 1.5) * 0.35)) * body.FLAT * 3, q[:, 1] * 3, 0 * q[:, 0]])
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
    c *= (1 - 0.35 * np.exp(-((away / 0.0038) ** 2)))[:, None]
    mix(c, tint, step(0.0021, 0.0011, np.abs(away)) * ((along % 0.010) < 0.0066) * 0.75)


def apart(p, kind):
    """Arms held off the trunk for the shading."""
    limb = np.isin(kind, ("arm", "cuff", "hand", "finger"))
    return p + np.column_stack([0 * limb, 0 * limb, np.sign(p[:, 2]) * limb * 0.05])


# What the bench's midday light shows for each paint value, measured on this figure.
SHOWN = [0.10, 0.13, 0.18, 0.24, 0.34, 0.42, 0.52, 0.62, 0.78, 1.0]
PAINT = [0.01, 0.06, 0.17, 0.29, 0.43, 0.55, 0.68, 0.79, 0.92, 1.0]




def grade(c, kind, glowing):
    """Paint that comes out as the picture once the game's flat light is on it."""
    grey = (c @ LUMA)[:, None]
    vivid = np.isin(kind, ("trunk", "hem", "band", "brim", "tie", "cuff", "shoe", "tongue2"))
    c = np.clip(grey + (c - grey) * np.where(vivid, 0.98, 0.96)[:, None], 0.08, 1)
    c = np.interp(c, SHOWN, PAINT)
    c[glowing] = np.clip(c[glowing] * [1.15, 0.8, 0.8], 0, 1)
    return np.clip(c, 0, 1)


# ---------------------------------------------------------------- the near tier
SKIN, GREEN = np.array([0.500, 0.325, 0.248]), np.array([0.370, 0.380, 0.270])
PINK, PLUM = np.array([0.52, 0.098, 0.225]), np.array([0.185, 0.130, 0.160])
BLOOD = np.array([0.50, 0.075, 0.075])
# Where the picture shows only this cloth or skin.
SHOES = [[(205, 1215), (235, 1195), (330, 1262), (330, 1462), (160, 1462)], [(372, 1205), (412, 1192), (512, 1245), (592, 1380), (580, 1445), (330, 1430)]]
HANDS = [[(122, 936), (165, 925), (250, 922), (256, 1000), (235, 1030), (140, 1016)], [(778, 850), (782, 803), (885, 800), (888, 860), (820, 902), (790, 895)]]
CUFFS = [[(114, 920), (140, 862), (200, 876), (208, 912), (186, 926), (128, 944)], [(733, 835), (775, 760), (815, 768), (822, 803), (792, 800), (782, 852), (760, 855)]]
HEAD = [(335, 90), (690, 90), (690, 480), (585, 500), (545, 605), (505, 625), (470, 630), (425, 600), (385, 580), (280, 520), (260, 300)]
HAIR = [(318, 400), (345, 383), (400, 343), (470, 319), (530, 319), (590, 337), (624, 366), (640, 300), (600, 245), (540, 222), (430, 222), (350, 265), (315, 320)]
SHORTS = [(372, 902), (430, 938), (520, 948), (572, 896), (582, 930), (522, 1048), (458, 1062), (442, 1098), (412, 1080), (330, 1020), (318, 985), (284, 1015), (282, 985), (330, 950)]


def region(shapes, shrink=0):
    m = np.zeros((H, W), np.uint8)
    for s in shapes:
        cv2.fillPoly(m, [np.array(s)], 1)
    if shrink:
        m = cv2.erode(m, np.ones((shrink * 2 + 1,) * 2, np.uint8))
    return cv2.GaussianBlur(m.astype(np.float32), (0, 0), 1.5)


def look(mask, q):
    return map_coordinates(mask, [q[:, 1] - 0.5, q[:, 0] - 0.5], order=1)


def skin_like(p, base, seed, wounds=0.32):
    """Freckled skin with a few old wounds."""
    c = base * (0.97 + 0.30 * noise(p, 9, seed) + 0.16 * noise(p, 42, seed + 1) + 0.10 * noise(p, 130, seed + 2))[:, None]
    mix(c, base * [0.80, 0.62, 0.62], ragged(p, 26, seed + 3, 0.34, 7) * 0.45)
    mix(c, BLOOD, ragged(p, 13, seed + 5, wounds, 10) * 0.80)
    return c


def cloth_like(p, base, seed):
    c = base * (0.96 + 0.50 * noise(p, 12, seed) + 0.25 * noise(p, 45, seed + 1) + 0.20 * noise(p, 150, seed + 2))[:, None]
    mix(c, base * [0.62, 0.55, 0.60], ragged(p, 9, seed + 3, 0.18, 6) * 0.55)
    return c


def calm(c, top, keep=0.3):
    """The low sun of the picture is light, not paint."""
    lum = np.maximum(c @ LUMA, 1e-3)
    return c * (np.where(lum > top, top + (lum - top) * keep, lum) / lum)[:, None]


def strands(lane, seed, dark=1.0):
    """Hair: `lane` runs across the strands in metres."""
    s = noise(lane, 210, seed) + 0.8 * noise(lane, 470, seed + 1)
    c = np.tile([0.275, 0.158, 0.110], (len(lane), 1))
    mix(c, [0.470, 0.290, 0.200], step(0.0, 0.65, s) * 0.80)
    mix(c, [0.110, 0.060, 0.048], step(-0.05, -0.65, s) * 0.70)
    return c * dark * [0.80, 0.86, 0.96]


def paint_near(b, uv):
    target = np.asarray(Image.open(HERE / "paint/target.webp").convert("RGB")).astype(np.float32) / 255
    posed, screen = picture(b.v)
    eye = _guide["eye"]
    used, face, bary = texels(b, uv, SIZE[0])
    at = lambda values: (values[b.f[face]] * bary[:, :, None]).sum(1)
    where, normal, local = at(b.v), unit(at(normals(b.v, b.f))), at(b.local)
    kind = b.part[b.f[face][:, 0]]
    seen_face, depth, _ = raster(screen[b.f], W, H)
    near = maximum_filter(depth, 3)
    r, g, bl = target.transpose(2, 0, 1)
    wall = cv2.morphologyEx(((g > r * 1.10) & (bl > g * 1.03)).astype(np.uint8), cv2.MORPH_OPEN, np.ones((5, 5), np.uint8))
    wall = cv2.GaussianBlur(cv2.dilate(wall, np.ones((13, 13), np.uint8)).astype(np.float32), (0, 0), 1.2)
    # Along a limb's edge the low sun of the picture draws a pale line that is not paint.
    rim_ = cv2.GaussianBlur(cv2.dilate((wall > 0.5).astype(np.uint8), np.ones((17, 17), np.uint8)).astype(np.float32), (0, 0), 3)
    masks = {k: region(v) for k, v in {"shoe": SHOES, "hand": HANDS, "cuff": CUFFS, "head": [HEAD], "shorts": [SHORTS], "hair": [HAIR]}.items()}
    masks["rim"] = rim_
    masks["shoe"] = cv2.dilate(masks["shoe"], np.ones((9, 9)))
    spot, posed_at, posed_n = at(screen), at(posed), unit(at(normals(posed, b.f)))

    def shown(rows, twin=False):
        """How well the picture shows each texel (or its mirror image), and where."""
        if not twin:
            s, facing = spot[rows], (posed_n[rows] * unit(eye - posed_at[rows])).sum(1)
        else:
            p, n = where[rows] * [1, 1, -1], normal[rows] * [1, 1, -1]
            if len(rows) and np.isin(kind[rows[0]], ("leg", "shoe", "sole", "lace", "tongue2", "shorts")):
                # Her legs stand one behind the other: the twin spot lies as far along its own leg.
                side = np.sign(where[rows][:, 2])
                shift = lambda sd: body.leg_rows(1, np.clip(p[:, 1], 0.15, 0.5))[:, 0] if sd > 0 else body.leg_rows(-1, np.clip(p[:, 1], 0.15, 0.5))[:, 0]
                a, c = shift(1), shift(-1)
                p[:, 0] += np.where(side > 0, c - a, a - c)
            pp, s = picture(p)
            tip, _ = picture(p + n * 0.01)
            facing = (unit(tip - pp) * unit(eye - pp)).sum(1)
        free = look(near, s) - s[:, 2] < 0.022
        return s, step(0.30, 0.60, facing) * free * (look(wall, s) < 0.15)

    out = np.tile([0.3, 0.2, 0.2], (len(where), 1)).astype(float)
    owner, right = b.part[b.f[:, 0]], b.v[b.f].mean(1)[:, 2] > 0

    def fit(name):
        kinds, side = PIECES[name]
        if name not in EDGES:
            return None
        mine = np.isin(owner, kinds) & (right == (side > 0))
        ys, xs = np.nonzero(np.isin(seen_face, np.flatnonzero(mine)))
        return [((xs[k], ys[k]), goal) for (dx, dy), goal in zip(WAYS, EDGES[name]) for k in [np.argmax(xs * dx + ys * dy)]]

    marks = {name: fit(name) for name in PIECES}

    def limb(rows, name, twin):
        what = name[:-1]
        other = what + ("L" if name.endswith("R") else "R")
        s, a = shown(rows, twin)
        m = marks[other if twin else name]
        colour, q = stretch(target, s, m) if m else (sample(target, s[:, 0] - 0.5, s[:, 1] - 0.5), s)
        a = a * (look(wall, q) < 0.15)
        if what in ("arm", "cuff", "hand", "leg"):
            a = a * step(0.55, 0.15, look(rim_, q))
        for mask in ("head", "hand", "cuff", "shoe", "shorts"):
            inside = look(masks[mask], q)
            if mask == what:
                a = a * step(0.4, 0.9, inside)
            elif what in ("arm", "leg", "shorts") or mask == "head":
                a = a * (inside < 0.08)
        top = {"arm": 0.38, "leg": 0.46, "hand": 0.36, "cuff": 0.34, "shoe": 0.62, "shorts": 0.30}[what]
        colour = calm(colour, top)
        if what == "shoe":
            a = a * step(1.60, 1.35, colour[:, 1] / np.maximum(colour[:, 2], 1e-3))
        if what == "leg":
            # Shade under the shorts is not on the skin.
            a = a * step(0.13, 0.22, colour @ LUMA)
        if what in ("arm", "leg"):
            # Sunlit orange back to skin.
            lum = (colour @ LUMA)[:, None]
            glare = step(1.9, 2.6, colour[:, 0] / np.maximum(colour[:, 2], 1e-3)) * step(0.30, 0.45, lum[:, 0])
            colour = colour + (SKIN / (SKIN @ LUMA) * lum - colour) * (glare * 0.7)[:, None]
        return colour, a

    def plain(rows, name):
        """What the picture never shows of a limb."""
        p, what = where[rows], name[:-1]
        if what in ("arm", "hand"):
            z = np.abs(p[:, 2]) + 0.05 * noise(p, 16, 201)
            skin_ = skin_like(p, SKIN, 203)
            return skin_ + (skin_like(p, GREEN, 207, 0.30) - skin_) * step(0.232, 0.244, z)[:, None]
        if what == "leg":
            return skin_like(p, SKIN * 0.97, 211, 0.33)
        if what == "cuff":
            return cloth_like(p, GREEN * 0.95, 215) if name == "cuffR" else cloth_like(p, PINK * 0.95, 217)
        if what == "shorts":
            return cloth_like(p, PLUM, 219)
        c = np.tile([0.500, 0.430, 0.400], (len(p), 1)) * (0.96 + 0.35 * noise(p, 18, 221) + 0.20 * noise(p, 80, 222))[:, None]
        mix(c, [0.40, 0.30, 0.24], ragged(p, 30, 223, 0.20, 8) * 0.6)
        mix(c, [0.33, 0.25, 0.21], step(0.11, 0.05, p[:, 1] + 0.05 * noise(p, 14, 226)) * 0.45)
        mix(c, BLOOD, ragged(p, 14, 227, 0.36, 9) * 0.7)
        y = p[:, 1] + 0.012 * noise(p, 22, 224)
        mix(c, PINK, step(0.150, 0.156, y) * step(0.190, 0.184, y) * ragged(p, 16, 225, -0.25, 9))
        return c

    for name, (kinds, side) in PIECES.items():
        rows = np.flatnonzero(np.isin(kind, kinds) & ((where[:, 2] > 0) == (side > 0)))
        what, p = name[:-1], where[rows]
        c1, a1 = limb(rows, name, False)
        c2, a2 = limb(rows, name, True)
        if what == "cuff":
            a2 = a2 * 0
        a = a1 + (1 - a1) * a2
        c = (c1 * a1[:, None] + c2 * ((1 - a1) * a2)[:, None]) / np.maximum(a, 1e-3)[:, None]
        base = plain(rows, name)
        if what in ("arm", "leg"):
            folded = fold_on(p, c, a, name)
            base += (folded - base) * 0.45
        if what == "shorts":
            # The picture's trim runs elsewhere: only its dark cloth is taken over.
            a = a * step(1.60, 1.40, c[:, 0] / np.maximum(c[:, 1], 1e-3)) * step(0.27, 0.21, c @ LUMA) * step(0.80, 0.70, local[rows][:, 1])
            a1 = a1 * 0
        out[rows] = base + (c - base) * a[:, None]
        c = out[rows]
        if what == "shorts":
            u, h = local[rows].T
            q = step(0.872, 0.880, h)
            trim = cloth_like(p, PINK * 0.95, 231)
            c += (trim - c) * (q * (1 - 0.55 * a1))[:, None]
            seam = (h - 0.855) * 0.11
            stitched(c, seam, u * 0.4, (0.46, 0.20, 0.27))
            inner = step(1.005, 1.012, h) + (normal[rows] @ np.array([0, -1.0, 0]) > 0.8) * (h < 0.95)
            c *= (1 - 0.45 * np.clip(inner, 0, 1))[:, None]
        if what == "shoe":
            shoe(c, p, kind[rows], side, a1, normal[rows])
        if what == "leg":
            # The ankle darkens down into the collar.
            c *= (1 - 0.45 * step(0.215, 0.180, p[:, 1]))[:, None]
        out[rows] = c

    rows = np.flatnonzero(kind == "hand")
    p, c = where[rows] * 1.0, out[rows]
    p[:, 2] = np.abs(p[:, 2])
    back = step(0.2, 0.6, np.abs(normal[rows][:, 2]) * (p[:, 2] > 0.385))
    # Tendons fan out to four bruised knuckles, veins between them.
    row = np.array([[f[0][0], f[0][1]] for f in body.FINGERS[:4]])
    wrist_ = np.array([-0.026, 0.617])
    for i, k in enumerate(row):
        d = (k - wrist_) / np.linalg.norm(k - wrist_)
        q = p[:, :2] - wrist_
        off, far = q @ np.array([-d[1], d[0]]), q @ d
        line = np.exp(-((off / 0.0030) ** 2)) * step(0.008, 0.02, far)
        c *= (1 + 0.22 * line * back)[:, None]
        c *= (1 - 0.30 * np.exp(-(((off - 0.006) / 0.0024) ** 2)) * step(0.008, 0.02, far) * back)[:, None]
        mix(c, BLOOD, np.exp(-((np.hypot(*(p[:, :2] - k).T) / 0.0062) ** 2)) * back * (0.35 + 0.35 * (i % 2)))
    mix(c, BLOOD * 0.8, ragged(p, 34, 261, 0.22, 8) * back * 0.6)
    out[rows] = c
    trunk_paint(out, target, where, normal, local, kind, shown, masks)
    lift = lambda ms: [(picture(p)[1][0, :2], q) for p, q in ms]
    visor_paint(out, target, where, local, kind, shown, lift)
    hair_paint(out, target, where, normal, local, kind, shown, masks)

    rows = np.flatnonzero(kind == "plug")
    p, far = where[rows], local[rows][:, 0]
    flesh = np.tile([0.52, 0.055, 0.055], (len(rows), 1)) * (0.95 + 1.3 * noise(p, 45, 111) + 0.6 * noise(p, 120, 112))[:, None]
    mix(flesh, [0.12, 0.014, 0.018], np.exp(-(((far - 0.42) / 0.09) ** 2)) * 0.85)
    mix(flesh, [0.60, 0.22, 0.14], np.exp(-(((far - 0.80) / 0.08) ** 2)) * 0.45)
    mix(flesh, [0.66, 0.55, 0.42], step(0.31, 0.26, far))
    mix(flesh, [0.34, 0.09, 0.07], step(0.13, 0.08, far))
    out[rows] = flesh

    head_paint(out, target, where, normal, local, kind, shown, lift)
    rows = np.flatnonzero(kind == "finger")
    t, p, c = local[rows][:, 0], where[rows], out[np.flatnonzero(kind == "finger")]
    _, sure = shown(rows)
    c *= (1 - 0.20 * np.exp(-(((t - 0.30) / 0.05) ** 2)) - 0.14 * np.exp(-(((t - 0.56) / 0.04) ** 2)))[:, None]
    red = BLOOD * (1.05 + 0.7 * noise(p, 45, 97))[:, None]
    c += (red - c) * (step(0.62, 0.84, t + 0.6 * noise(p, 26, 96)) * (0.9 - 0.4 * sure))[:, None]
    out[rows] = c
    light = 0.46 + 0.62 * sky(apart(b.v, b.part), b.f, apart(where, kind), normal) ** 0.8
    # Seen paint already carries the picture's shade.
    _, amount = shown(np.arange(len(where)))
    light = 1 - (1 - np.minimum(light, 1.05)) * (1 - 0.65 * amount)
    soft = np.isin(kind, ("face", "tooth", "ear"))
    light[soft] = 1 - (1 - light[soft]) * 0.45
    # A wound sees daylight once the limb is gone.
    low = (kind == "seat") & (where[:, 1] < 0.480)
    light[low] = np.maximum(light[low], 0.72)
    light[(kind == "plug")] = 1.0
    h = to_head(where)
    # The hair at the temples would go black between visor and ear.
    temple = (kind == "skull") & (h[:, 0] > -0.06) & (h[:, 1] < 0.17)
    light[temple] = np.maximum(light[temple], 1.15)
    glowing = (kind == "face") & (h[:, 0] > 0.05) & (eye_r(h[:, 2], h[:, 1]) < 1.04)
    out *= np.where(glowing, 1, light)[:, None] ** np.array([0.92, 1.02, 1.04])
    return used, where, normal, kind, grade(np.clip(out, 0, 1), kind, glowing)


def shoe(c, p, part, side, sure, n):
    """Trainer panels the picture only shows from one side: stitched toe cap, pink stripes, dirty sole, red toe."""
    yaw, f = body.YAW[side], body.FEET[side]
    x, z = p[:, 0] - f[0], p[:, 2] * side - f[2]
    along, across = x * np.cos(yaw) + z * np.sin(yaw), -x * np.sin(yaw) + z * np.cos(yaw)
    free = 1 - 0.85 * sure
    upper = part == "shoe"
    stripe = step(0.006, 0.003, np.abs(along - 0.050 + 0.20 * (p[:, 1] - 0.12) + 0.006 * noise(p, 40, 241)) - 0.014) * step(0.060, 0.070, p[:, 1]) * step(0.150, 0.140, p[:, 1])
    mix(c, PINK, stripe * upper * free)
    stitched(c, np.where(upper & (p[:, 1] < 0.13), along - 0.078 + 1.2 * across**2 / 0.09, 1), across, (0.34, 0.26, 0.22))
    stitched(c, np.where(upper & (p[:, 1] < 0.15), along + 0.062 - 0.35 * (p[:, 1] - 0.1), 1), p[:, 1], (0.34, 0.26, 0.22))
    c[:] = c * (1 - 0.35 * np.exp(-(((p[:, 1] - 0.156) / 0.005) ** 2)) * upper * free)[:, None]
    # The heel: a pink counter with a stitched edge, a seam up to the pull tab, scuffs.
    heel = upper * step(-0.075, -0.088, along) * free
    y = p[:, 1]
    mix(c, PINK * 0.95, heel * step(0.112, 0.106, y + 0.35 * np.abs(across)) * ragged(p, 26, 251, -0.22, 9))
    stitched(c, np.where(heel > 0.5, y + 0.35 * np.abs(across) - 0.115, 1), across, (0.62, 0.52, 0.48))
    c *= (1 - 0.5 * heel * np.exp(-((across / 0.0024) ** 2)) * step(0.10, 0.12, y))[:, None]
    mix(c, [0.25, 0.17, 0.14], heel * ragged(p, 38, 252, 0.16, 9) * 0.7)
    lining = upper & (p[:, 1] > 0.155) & ((n[:, 0] * (p[:, 0] - f[0] + 0.055) + n[:, 2] * side * z) < 0)
    mix(c, [0.17, 0.095, 0.095], lining * 0.9)
    sole = part == "sole"
    rim = np.array([0.50, 0.405, 0.360]) * (0.95 + 0.5 * noise(p, 28, 243) + 0.4 * noise(p, 90, 244))[:, None]
    red = np.array([0.42, 0.095, 0.115]) * (0.95 + 0.6 * noise(p, 30, 245))[:, None]
    toe = step(0.085, 0.092, along - 0.5 * np.abs(across) * (np.abs(across) > 0.03) + 0.010 * noise(p, 30, 246))
    low = step(0.016, 0.011, p[:, 1] - 0.05 * np.clip(along - 0.07, 0, 1))
    rim += (red - rim) * np.maximum(toe, low)[:, None]
    mix(rim, [0.16, 0.10, 0.10], (n[:, 1] < -0.8) * 0.7)
    c += (rim - c) * (sole * (1 - 0.25 * sure))[:, None]
    tie = np.array([0.62, 0.53, 0.53]) * (0.95 + 0.6 * noise(p, 110, 247))[:, None]
    c += (tie - c) * ((part == "lace") * 0.7)[:, None]
    c += (cloth_like(p, PINK, 249) - c) * ((part == "tongue2") * free)[:, None]


def chain(c, p):
    """A thin necklace of beads low on the neck."""
    c, turn = c.copy(), np.arctan2(p[:, 2], p[:, 0] + 0.10)
    off = p[:, 1] - 0.836 + 0.022 * np.clip(np.cos(turn), 0, 1)
    mix(c, [0.16, 0.08, 0.07], step(0.0028, 0.0018, np.abs(off)) * 0.6)
    mix(c, [0.50, 0.47, 0.44], step(0.0018, 0.0011, np.abs(off)) * (np.sin(turn * 95) > 0))
    return c


def trunk_paint(out, target, where, normal, local, kind, shown, masks):
    """Tank top over skin, and the seat of the shorts."""
    rows = np.flatnonzero(np.isin(kind, ("trunk", "neck")))
    p = where[rows]
    skin_ = skin_like(p, SKIN, 301, 0.30)
    cloth = cloth_like(p, PINK * 0.95, 311)
    mix(cloth, [0.33, 0.035, 0.075], ragged(p, 8, 313, 0.02, 5) * 0.65)
    mix(cloth, [0.20, 0.050, 0.085], ragged(p, 15, 314, 0.24, 6) * 0.6)
    edge = body.shirt_edge(p) + 0.003 * noise(p, 60, 315)
    inside = step(-0.0008, 0.0010, edge) * (kind[rows] == "trunk")
    stitched(cloth, edge - 0.0085, p[:, 1] + p[:, 2], (0.80, 0.42, 0.52))
    cloth *= (1 - 0.38 * np.exp(-(((edge - 0.011) / 0.0022) ** 2)))[:, None]
    # Her back: hanging folds, sweat between the shoulder blades and old blood.
    rear = step(-0.03, -0.07, p[:, 0])
    weave = (np.sin(p[:, 2] * 1500) * np.sin(p[:, 1] * 1500))
    cloth += (PINK * 0.90 * (1 + 0.22 * noise(p, 60, 316) + 0.16 * noise(p, 170, 320))[:, None] - cloth) * (rear * 0.85)[:, None]
    # Creases drawn from the armholes to the spine, and small ones gathered over the hem.
    y, z = p[:, 1], np.abs(p[:, 2])
    crease = lambda at, slope, wide, fade: np.exp(-(((y - at - slope * z + 0.010 * noise(p, 14, 317)) / wide) ** 2)) * fade
    dark = crease(0.690, 0.62, 0.0042, step(0.010, 0.035, z)) + crease(0.655, 0.40, 0.0036, step(0.030, 0.050, z)) + crease(0.632, -0.22, 0.0040, step(0.085, 0.055, z)) + 0.8 * crease(0.612, 0.12, 0.0032, step(0.0, 0.03, z))
    pale = crease(0.699, 0.62, 0.0050, step(0.010, 0.035, z)) + crease(0.663, 0.40, 0.0044, step(0.030, 0.050, z)) + crease(0.641, -0.22, 0.0050, step(0.085, 0.055, z))
    cloth *= (1 + rear * (0.20 * pale - 0.34 * dark + 0.05 * weave))[:, None]
    mix(cloth, [0.30, 0.045, 0.105], rear * np.exp(-((p[:, 2] / 0.032) ** 2) - ((p[:, 1] - 0.735) / 0.055) ** 2) * 0.35)
    mix(cloth, [0.21, 0.025, 0.035], rear * ragged(p, 17, 319, 0.10, 9) * 0.7)
    mix(cloth, [0.23, 0.05, 0.085], rear * ragged(p, 7, 322, 0.06, 4) * 0.55)
    cloth *= (1 - 0.30 * rear * step(0.66, 0.59, y))[:, None]
    # Side seams.
    cloth *= (1 - 0.35 * np.exp(-(((p[:, 0] + 0.020 + 0.3 * (p[:, 1] - 0.65)) / 0.0022) ** 2)))[:, None]
    skin_ += (chain(skin_, p) - skin_)
    skin_ *= (1 - 0.35 * step(-0.010, 0.0, edge) * (kind[rows] == "trunk"))[:, None]
    c = skin_ + (cloth - skin_) * inside[:, None]
    s1, a1 = shown(rows)
    seen = calm(sample(target, s1[:, 0] - 0.5, s1[:, 1] - 0.5), 0.52)
    a1 = a1 * (look(masks["head"], s1) < 0.05) * (look(masks["shorts"], s1) < 0.10) * step(0.55, 0.15, look(masks["rim"], s1))
    # The far side takes its cloth from its mirror image, not the wounds of the chest.
    s2, a2 = shown(rows, True)
    a2 = a2 * (look(masks["head"], s2) < 0.05) * (look(masks["shorts"], s2) < 0.10) * step(0.03, 0.06, np.abs(p[:, 2]))
    twin = calm(sample(target, s2[:, 0] - 0.5, s2[:, 1] - 0.5), 0.50)
    # Only pink lands on the cloth: no lit skin from beside it.
    pink = lambda q: 1 - inside * step(2.3, 1.8, q[:, 0] / np.maximum(q[:, 1], 1e-3)) * step(0.03, 0.06, np.abs(p[:, 2]))
    a1, a2 = a1 * pink(seen), a2 * pink(twin)
    c += (twin - c) * (a2 * 0.8)[:, None]
    c += (seen - c) * a1[:, None]
    bare = inside < 0.5
    c[bare] = chain(c[bare], p[bare])
    # The torn hole over her right breast, its frayed rim and the skin behind it.
    hole = np.hypot((s1[:, 0] - 462) / 15, (s1[:, 1] - 788 - 0.35 * (s1[:, 0] - 462)) / 10) + 1.5 * noise(p, 75, 341) + 0.8 * noise(p, 190, 342)
    hole[p[:, 0] < 0.02] = 9
    mix(c, [0.80, 0.42, 0.50], step(1.35, 1.15, hole) * 0.8)
    mix(c, [0.13, 0.02, 0.05], step(1.08, 0.98, hole) * 0.95)
    mix(c, [0.44, 0.29, 0.30], step(0.78, 0.62, hole) * 0.95)
    out[rows] = c
    rows = np.flatnonzero(kind == "hem")
    p = where[rows]
    c = cloth_like(p, PINK * 0.92, 321)
    stitched(c, p[:, 1] - 0.594, np.arctan2(p[:, 2], p[:, 0]) * 0.09, (0.80, 0.42, 0.52))
    s1, a1 = shown(rows)
    seen = calm(sample(target, s1[:, 0] - 0.5, s1[:, 1] - 0.5), 0.45)
    a1 = a1 * step(1.7, 2.1, seen[:, 0] / np.maximum(seen[:, 1], 1e-3)) * step(1.25, 1.1, seen[:, 1] / np.maximum(seen[:, 2], 1e-3))
    out[rows] = c + (seen - c) * a1[:, None]
    rows = np.flatnonzero(kind == "seat")
    p = where[rows]
    c = cloth_like(p, PLUM, 331)
    turn = np.arctan2(p[:, 2], p[:, 0] - 0.005)
    band = p[:, 1] + 0.012 * np.clip(np.cos(turn), 0, 1)
    stitched(c, band - 0.520, turn * 0.12, (0.42, 0.24, 0.24))
    behind = p[:, 0] < -0.02
    # The fly and its button.
    ahead = p[:, 0] > 0.05
    fly = np.where(p[:, 1] > 0.470, 0.016, 0.016 * np.sqrt(np.clip((p[:, 1] - 0.448) / 0.022, 0, 1)))
    stitched(c, np.where(ahead & (p[:, 1] < 0.520), p[:, 2] + fly, 1), p[:, 1], (0.46, 0.25, 0.27))
    c *= (1 - 0.45 * np.exp(-((p[:, 2] / 0.0025) ** 2)))[:, None]
    # Two back pockets.
    pocket = np.maximum(np.abs(np.abs(p[:, 2]) - 0.052) / 0.030, np.abs(p[:, 1] - 0.462) / 0.030)
    stitched(c, np.where(behind, (pocket - 1) * 0.030, 1), p[:, 1] + p[:, 2], (0.46, 0.25, 0.27))
    s1, a1 = shown(rows)
    seen = calm(sample(target, s1[:, 0] - 0.5, s1[:, 1] - 0.5), 0.30)
    a1 = a1 * step(0.5, 0.95, look(masks["shorts"], s1)) * step(1.70, 1.45, seen[:, 0] / np.maximum(seen[:, 1], 1e-3)) * step(0.27, 0.21, seen @ LUMA)
    c += (seen - c) * a1[:, None]
    knob = np.hypot(p[:, 2] + 0.002, band - 0.533) / 0.0075
    knob[~ahead] = 9
    mix(c, [0.07, 0.04, 0.05], step(1.5, 1.1, knob) * 0.8)
    mix(c, [0.52, 0.34, 0.24], step(1.05, 0.9, knob))
    mix(c, [0.16, 0.08, 0.07], step(0.35, 0.2, knob) * 0.8)
    out[rows] = c


def visor_paint(out, target, where, local, kind, shown, lift):
    rows = np.flatnonzero(kind == "band")
    p, (turn, k) = where[rows], local[rows].T
    c = cloth_like(p, np.array([0.475, 0.455, 0.340]), 401)
    mix(c, PINK * 1.12, ragged(p, 9, 403, 0.02, 14))
    edge = np.minimum(k, 1 - k) * 0.05
    stitched(c, edge - 0.006, turn * 0.15, (0.24, 0.20, 0.15))
    mix(c, PINK * 1.1, step(0.93, 0.96, k))
    s, a = shown(rows)
    seen, _ = lay(target, s, lift(BAND), 1.0)
    a = a * step(1.25, 1.08, turn) * step(-1.05, -0.92, turn) * (k < 1.01)
    out[rows] = c + (calm(seen, 0.60) - c) * a[:, None]
    rows = np.flatnonzero(kind == "brim")
    p, (turn, k) = where[rows], local[rows].T
    c = cloth_like(p, PINK * 1.08, 411)
    mix(c, [0.475, 0.455, 0.340], ragged(p, 11, 413, 0.24, 14) * (k < 0.9))
    stitched(c, (k - 0.82) * 0.066, turn * 0.15, (0.80, 0.42, 0.52))
    s, a = shown(rows)
    seen, _ = lay(target, s, lift(BRIM), 1.0)
    a = a * (k < 1.04) * step(1.2, 1.05, turn) * step(1.35, 1.7, seen[:, 0] / np.maximum(seen[:, 1], 1e-3))
    c += (calm(seen, 0.60) - c) * a[:, None]
    under = k > 1.06
    c[under] = (cloth_like(p, PINK * 0.42, 415))[under]
    out[rows] = c


def hair_paint(out, target, where, normal, local, kind, shown, masks):
    rows = np.flatnonzero(kind == "skull")
    h = to_head(where[rows])
    # Strands run from the hem up to the tie.
    turn = np.arctan2(h[:, 2] + 0.012, h[:, 0] + 0.075)
    c = strands(np.column_stack([turn * 0.13, h[:, 1] * 0.06, 0 * turn]), 501)
    c *= (0.72 + 0.40 * step(0.16, 0.30, h[:, 1]))[:, None]
    # Where the hem turns in to the skin it lies in shadow.
    c *= (0.35 + 0.65 * step(0.06, 0.15, local[rows][:, 1]))[:, None]
    s, a = shown(rows)
    seen = calm(sample(target, s[:, 0] - 0.5, s[:, 1] - 0.5), 0.20, 0.36)
    # Skin and visor beside the hair stay out of it, and it fades into the drawn strands above the band.
    a = a * step(0.6, 1.0, look(masks["hair"], s)) * step(1.35, 1.60, seen[:, 0] / np.maximum(seen[:, 2], 1e-3))
    a = a * step(1.30, 0.55, np.abs(turn) + 0.5 * noise(h, 40, 507)) * step(0.15, 0.18, h[:, 1])
    c *= (1 + 0.35 * step(0.17, 0.14, h[:, 1]) * step(-0.06, -0.02, h[:, 0]))[:, None]
    front = step(0.9, 0.3, np.abs(turn)) * step(0.285, 0.255, h[:, 1])
    c += (np.array([0.235, 0.135, 0.095]) * (1 + 0.5 * noise(h, 30, 505))[:, None] - c) * (front * 0.75)[:, None]
    out[rows] = c + (seen * [0.96, 1.05, 1.16] - c) * (a * 0.85)[:, None]
    rows = np.flatnonzero(kind == "lock")
    h, (t, seed) = to_head(where[rows]), local[rows].T
    n = normal[rows]
    # Across a lock its normal turns quickest: strands follow its length.
    lane = np.column_stack([np.arctan2(n[:, 2], n[:, 1]) * 0.020 + seed * 0.7, t * 0.012, n[:, 0] * 0.012])
    c = strands(lane, 511) * (0.82 + 0.35 * step(0.1, 0.8, t))[:, None]
    s, a = shown(rows)
    seen = calm(sample(target, s[:, 0] - 0.5, s[:, 1] - 0.5), 0.20, 0.36)
    a = a * step(1.35, 1.6, seen[:, 0] / np.maximum(seen[:, 2], 1e-3)) * (seen[:, 0] / np.maximum(seen[:, 1], 1e-3) < 2.4)
    out[rows] = c + (seen * [0.96, 1.05, 1.16] - c) * (a * 0.6)[:, None]
    rows = np.flatnonzero(kind == "tie")
    p = where[rows]
    c = cloth_like(p, PINK, 521)
    h = to_head(p)
    a = np.arctan2(h[:, 2] + 0.012, h[:, 0] + 0.082)
    out[rows] = c * (0.80 + 0.35 * np.sin(h[:, 1] * 420 + a * 3 + 5 * noise(p, 20, 523)))[:, None]


def head_paint(out, target, where, normal, local, kind, shown, lift):
    rows = np.flatnonzero(kind == "face")
    h = to_head(where[rows])
    marks = lift([(skin(*a), c) for a, c in FACE])
    s, a1 = shown(rows)
    own, _ = lay(target, s, marks, 0.5)
    _, a2 = shown(rows, True)
    # The mirror runs through her nose, not through the world's middle.
    s2 = picture(where[rows] * [1, 1, -1] + [0, 0, 2 * body.NECK[2]])[1]
    other, _ = lay(target, s2, marks, 0.5)
    flesh = np.array([0.420, 0.405, 0.285]) * (0.96 + 0.40 * noise(h, 18, 21) + 0.30 * noise(h, 80, 22))[:, None]
    mix(flesh, [0.45, 0.10, 0.09], ragged(h, 22, 23, 0.32) * 0.5)
    good = step(-0.066, -0.050, h[:, 2])
    c = other + (own - other) * good[:, None]
    wide = np.abs(np.arctan2(h[:, 2], h[:, 0]))
    lost = (1 - np.maximum(a1 * good, a2 * (h[:, 2] < 0.02))) * (step(0.07, 0.03, h[:, 1]) + step(0.7, 1.0, wide))
    c += (flesh - c) * np.clip(lost, 0, 1)[:, None]
    c += (flesh - c) * np.maximum(step(0.95, 1.20, wide), step(-0.034, -0.044, h[:, 1]))[:, None]
    back = 0.55 * flesh + 0.45 * skin_like(h, SKIN * 0.85, 25)
    c += (back - c) * step(1.05, 1.75, wide)[:, None]
    # The picture's face lies in the visor's shade: lift the skin, keep the blood.
    lum = np.maximum(c @ LUMA, 1e-3)
    bare = step(1.60, 1.25, c[:, 0] / np.maximum(c[:, 1], 1e-3)) * step(1.75, 1.15, wide)
    green = (0.12 + 0.90 * lum)[:, None] * [1.02, 1.04, 0.74]
    c += (green - c) * (bare * 0.60)[:, None]
    c += (flesh * 0.80 - c) * step(0.128, 0.142, h[:, 1])[:, None]
    # The side of her face: a hollow under the cheekbone, the jaw's edge, veins and old blood.
    side = step(0.75, 1.05, wide) * step(2.3, 1.9, wide)
    slant = h[:, 1] - 0.040 - 0.30 * (h[:, 0] - 0.02)
    c *= (1 - side * (0.42 * np.exp(-((slant / 0.017) ** 2)) + 0.40 * step(-0.012, -0.036, h[:, 1])))[:, None]
    c *= (1 + side * 0.22 * np.exp(-(((slant - 0.030) / 0.012) ** 2)))[:, None]
    vein = np.abs(noise(h, 26, 31) + 0.5 * noise(h, 55, 32))
    mix(c, [0.19, 0.17, 0.16], side * step(0.030, 0.010, vein) * 0.25)
    mix(c, [0.40, 0.055, 0.050], side * ragged(h, 24, 33, 0.20, 12) * 0.80)
    m, e = mouth_r(h[:, 2], h[:, 1]), eye_r(h[:, 2], h[:, 1])
    m[h[:, 0] < 0.03] = e[h[:, 0] < 0.03] = 9
    a = np.abs(h[:, 2])
    line = 0.1115 + (a - 0.014) * 0.36
    brow = (h[:, 0] > 0.05) * np.exp(-(((h[:, 1] - line) / 0.0052) ** 4)) * step(0.008, 0.015, a) * step(0.086, 0.074, a)
    mix(c, [0.115, 0.065, 0.050], brow * 0.80)
    mix(c, [0.30, 0.075, 0.085], step(1.02, 0.97, m))
    mix(c, [0.085, 0.012, 0.018], step(0.93, 0.80, m))
    # Bruised lips, fuller below.
    mix(c, [0.40, 0.125, 0.135], np.exp(-(((m - 1.14) / 0.10) ** 2)) * 0.65)
    mix(c, [0.15, 0.04, 0.045], np.exp(-(((m - 1.02) / 0.04) ** 2)) * 0.7)
    # Dark sockets round the embers.
    mix(c, [0.22, 0.075, 0.075], np.exp(-(((e - 1.35) / 0.32) ** 2)) * 0.50)
    mix(c, [0.10, 0.03, 0.035], np.exp(-(((e - 1.08) / 0.12) ** 2)) * 0.62)
    # One plain glow, hardly brighter in the middle.
    mix(c, [1.0, 0.25, 0.16], step(1.00, 0.92, e))
    out[rows] = c
    rows = np.flatnonzero(kind == "ear")
    h = to_head(where[rows])
    c = np.array([0.435, 0.385, 0.270]) * (0.95 + 0.4 * noise(h, 40, 71))[:, None]
    cup = np.hypot((h[:, 0] - 0.012) / 0.012, (h[:, 1] - 0.090) / 0.022)
    mix(c, [0.42, 0.16, 0.12], ragged(h, 26, 72, 0.16) * 0.4)
    mix(c, [0.18, 0.075, 0.060], step(1.05, 0.5, cup) * (np.abs(h[:, 2]) < 0.119) * 0.7)
    # The fold inside the rim, and a crusted lobe.
    c *= (1 - 0.45 * np.exp(-(((cup - 1.18) / 0.12) ** 2)))[:, None]
    mix(c, [0.36, 0.05, 0.045], step(0.072, 0.064, h[:, 1] + 0.012 * noise(h, 60, 73)) * 0.7)
    out[rows] = c
    rows = np.flatnonzero(kind == "tooth")
    p = to_head(where[rows])
    c = np.tile([0.72, 0.60, 0.45], (len(rows), 1))
    mix(c, [0.45, 0.20, 0.13], step(0.35, 0.0, local[rows][:, 1]) * 0.8)
    mix(c, [0.17, 0.07, 0.05], step(0.36, 0.48, np.abs(local[rows][:, 0] - 0.5)) * 0.8)
    out[rows] = c * (1 + 0.35 * noise(p, 60, 75))[:, None]
    rows = np.flatnonzero(kind == "tongue")
    p = to_head(where[rows])
    c = np.tile([0.42, 0.11, 0.12], (len(rows), 1))
    mix(c, [0.16, 0.03, 0.04], np.exp(-((p[:, 2] / 0.004) ** 2)) * 0.7 + step(0.105, 0.085, p[:, 0]) * 0.7)
    out[rows] = c * (1 + 0.5 * noise(p, 70, 77))[:, None]


FAMILY = {"finger": "hand", "sole": "shoe", "lace": "shoe", "tongue2": "shoe", "hem": "trunk", "tooth": "none", "tongue": "none", "ear": "face", "plug": "none", "cuff": "cuff"}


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
        if part == "face":
            # Neither the pit of the mouth nor the embers smear over the cheeks.
            q = to_head(p[his])
            his = his[(q[:, 0] < 0.03) | ((mouth_r(q[:, 2], q[:, 1]) > 1.35) & (eye_r(q[:, 2], q[:, 1]) > 1.7))]
        if part == "arm":
            # Nor the raw flesh inside the wrist band over the arm.
            his = his[p[his][:, 1] > 0.668]
        his = his[:: max(1, len(his) // 150000)]
        _, i = cKDTree(np.c_[p[his], n[his] * 0.10]).query(np.c_[where[mine], normal[mine] * 0.10], k=5 if b.lod == 1 else 12)
        out[mine] = colour[his][i].mean(1)
    # The strap round the back of her hair is paint here.
    h = to_head(where)
    ahead = (h[:, 0] + 0.020) / np.maximum(np.hypot(h[:, 0] + 0.020, h[:, 2]), 1e-6)
    strap = (kind == "skull") & (ahead < 0.1) & (np.abs(h[:, 1] - 0.137 - 0.058 * np.clip(ahead, -0.25, 1)) < 0.012)
    out[strap] = grade(PINK * 1.05 * np.ones((strap.sum(), 3)), kind[strap], np.zeros(strap.sum(), bool))
    # At a distance the face is two embers and a shout.
    h = to_head(where)
    rows = (kind == "face") & (h[:, 0] > 0.03)
    e, m = eye_r(h[rows, 2], h[rows, 1]), mouth_r(h[rows, 2], h[rows, 1])
    c = out[rows]
    mix(c, [0.26, 0.035, 0.04], step(1.25, 1.02, m))
    mix(c, [0.035, 0.008, 0.012], step(1.0, 0.90, m))
    # A dark shout with two broken rows of teeth.
    gap = np.abs(np.sin(h[rows, 2] * 210)) > 0.35
    mix(c, [0.62, 0.52, 0.38], step(1.0, 0.92, m) * (np.abs(h[rows, 1] - MOUTH_V) > (0.020 if b.lod == 1 else 0.018)) * gap * (0.85 if b.lod == 1 else 0.35))
    mix(c, [0.12, 0.03, 0.04], step(1.8, 1.4, e))
    mix(c, [1.0, 0.10, 0.06], step(1.3, 1.05, e))
    out[rows] = c
    return used, where, normal, kind, out


def save(image, path):
    """The full map, and the half and quarter the tiers draw, averaged in linear light."""
    Image.fromarray(image).save(path, quality=QUALITY[""], method=6)
    full = (image / 255.0) ** 2.2
    for tier, k in (("mid", 2), ("low", 4)):
        n = image.shape[0] // k
        small = full.reshape(n, k, n, k, 3).mean((1, 3)) ** (1 / 2.2)
        Image.fromarray(np.rint(small * 255).astype(np.uint8)).save(path.with_suffix(f".{tier}.webp"), quality=QUALITY[tier], method=6)


def main():
    CACHE.mkdir(parents=True, exist_ok=True)
    near = None
    for lod in range(3):
        b = body.sculpt(lod)
        uv = unwrap(b, SIZE[lod])
        done = paint_near(b, uv) if lod == 0 else paint_far(b, uv, near)
        near = near or done
        path = WEB / f"skin.inf.jogger.lod{lod}.webp"
        save(spread(done[4], done[0], SIZE[lod]), path)
        flat = [(i, body.NAMES.index(n), w) for i, row in enumerate(b.w) for n, w in row]
        # Blender's texture origin is bottom left.
        up = uv * [1, -1] + [0, 1]
        (CACHE / f"jogger.lod{lod}.ends.json").write_text(json.dumps(b.ends))
        np.savez(CACHE / f"jogger.lod{lod}.npz", v=b.v, f=b.f, uv=up.reshape(-1, 2), w=np.array(flat), role=b.role)
        print(lod, len(b.f), "triangles", f"{done[0].mean():.2f} of the map used", [path.with_suffix(s).stat().st_size // 1024 for s in (".webp", ".mid.webp", ".low.webp")], "KB")


if __name__ == "__main__":
    main()
