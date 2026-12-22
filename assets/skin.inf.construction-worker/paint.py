"""Camera-project the figure's target picture onto the fitted scan's atlases.

    ~/.venvs/3dpipeline/bin/python assets/skin.inf.construction-worker/paint.py

paint/view.npz holds the figure bench's target-angle camera and the vertices as drawn there
(first infected-idle frame). The picture is warped onto that drawing by the landmarks below.
Texels the camera cannot see are painted garment by garment in the picture's colours.
Run after bake-civilians, portrait_atlas.py and sculpt.py, which lays out the atlas.
Always paints from the atlases in BASE (a git revision), so it can be run repeatedly.
"""

import io
import json
import subprocess
import sys
from pathlib import Path

import cv2
import numpy as np
from numba import njit
from PIL import Image
from scipy.interpolate import RBFInterpolator
from scipy.ndimage import distance_transform_edt, map_coordinates
from scipy.spatial import cKDTree

import sculpt as shape
from sculpt import HAT, UPWARD, read, sculpt, starts

HERE = Path(__file__).resolve().parent
ROOT = HERE.parents[1]
SKINS = "public/assets/models/skinned/skin.inf.construction-worker"
BASE = "fc9c6fc17"
W, H = 787, 1096
# Drawing pixel -> target pixel.
MARKS = [
    ((335, 197), (308, 80)), ((250, 340), (193, 262)), ((470, 292), (478, 212)), ((380, 335), (345, 262)),
    ((300, 352), (232, 282)), ((360, 372), (345, 309)), ((431, 354), (431, 285)), ((398, 399), (395, 345)),
    ((372, 424), (355, 385)), ((424, 398), (425, 352)), ((396, 444), (388, 405)), ((400, 464), (392, 432)), ((295, 375), (252, 322)),
    ((215, 392), (137, 345)), ((268, 375), (215, 318)), ((495, 345), (500, 290)), ((185, 450), (95, 450)),
    ((524, 375), (552, 320)), ((262, 708), (197, 725)), ((372, 700), (343, 743)), ((545, 655), (560, 705)),
    ((470, 695), (452, 732)), ((420, 699), (405, 736)), ((172, 575), (80, 572)), ((285, 640), (225, 625)),
    ((200, 650), (108, 642)), ((318, 685), (264, 718)), ((272, 765), (212, 808)), ((208, 730), (118, 740)),
    ((560, 490), (603, 455)), ((555, 520), (590, 522)), ((640, 625), (698, 660)), ((646, 595), (704, 615)),
    ((590, 600), (600, 600)), ((228, 785), (167, 840)), ((385, 745), (357, 830)), ((560, 755), (558, 820)),
    ((250, 825), (187, 900)), ((240, 903), (172, 995)), ((332, 908), (300, 995)), ((596, 858), (602, 975)),
    ((515, 884), (476, 1010)), ((418, 860), (360, 962)), ((470, 790), (432, 870)), ((405, 792), (392, 880)),
]

HELMET = slice(0, 4)


@njit(cache=True)
def raster(tri, w, h):
    """Nearest face and barycentric weights per pixel. tri: x, y, depth (larger is closer)."""
    face = np.full((h, w), -1, np.int32)
    depth = np.full((h, w), -1e18, np.float64)
    bary = np.zeros((h, w, 3), np.float64)
    for i in range(len(tri)):
        a, b, c = tri[i, 0], tri[i, 1], tri[i, 2]
        det = (b[0] - a[0]) * (c[1] - a[1]) - (b[1] - a[1]) * (c[0] - a[0])
        if abs(det) < 1e-9:
            continue
        for y in range(max(0, int(min(a[1], b[1], c[1]) - 1)), min(h - 1, int(max(a[1], b[1], c[1]) + 1)) + 1):
            for x in range(max(0, int(min(a[0], b[0], c[0]) - 1)), min(w - 1, int(max(a[0], b[0], c[0]) + 1)) + 1):
                px, py = x + 0.5, y + 0.5
                s = ((px - a[0]) * (c[1] - a[1]) - (py - a[1]) * (c[0] - a[0])) / det
                t = ((b[0] - a[0]) * (py - a[1]) - (b[1] - a[1]) * (px - a[0])) / det
                if min(s, t, 1 - s - t) < -1e-5:
                    continue
                z = (1 - s - t) * a[2] + s * b[2] + t * c[2]
                if z > depth[y, x]:
                    depth[y, x], face[y, x] = z, i
                    bary[y, x, 0], bary[y, x, 1], bary[y, x, 2] = 1 - s - t, s, t
    return face, depth, bary


def git(path):
    return subprocess.run(["git", "show", f"{BASE}:{path}"], cwd=ROOT, check=True, capture_output=True).stdout


def old(suffix):
    return np.asarray(Image.open(io.BytesIO(git(f"{SKINS}.{suffix}.webp"))).convert("RGBA")).copy()


def normals(points, faces):
    """Outward vertex normals, joined across seams."""
    _, same = np.unique(points.round(4), axis=0, return_inverse=True)
    same = same.ravel()
    cross = np.cross(points[faces[:, 1]] - points[faces[:, 0]], points[faces[:, 2]] - points[faces[:, 0]])
    n = np.zeros_like(points)
    for k in range(3):
        np.add.at(n, same[faces[:, k]], cross)
    n = n[same]
    return n / np.maximum(np.linalg.norm(n, axis=1, keepdims=True), 1e-12)


def texels(uv, faces, size):
    """Used texel mask, and each used texel's face corners and weights."""
    tri = np.concatenate([uv * size, np.zeros((len(uv), 1))], 1)[faces]
    face, _, bary = raster(tri, size, size)
    used = face >= 0
    return used, faces[face[used]], bary[used][:, :, None]


def fill(colour, used, size):
    out = np.zeros((size, size, colour.shape[1]))
    out[used] = colour
    near = distance_transform_edt(~used, return_distances=False, return_indices=True)
    return out[tuple(near)]


def noise(p, cell, seed):
    """Smooth 3D value noise in -1..1."""
    q = p / cell
    base = np.floor(q).astype(np.int64)
    f = q - base
    f = f * f * (3 - 2 * f)
    out = 0
    for corner in range(8):
        o = np.array([(corner >> k) & 1 for k in range(3)])
        h = (base + o) @ [73856093, 19349663, 83492791] + seed * 2654435761
        h = ((h ^ (h >> 13)) * 1274126177) & 0xFFFFFF
        out = out + (h / 0x7FFFFF - 1) * np.prod(np.where(o, f, 1 - f), axis=1)
    return out


def target():
    """The picture (at its own resolution, sharpened) and each drawing pixel's distance outside the figure."""
    image = Image.open(HERE / "paint/target.webp").convert("RGB")
    fine = np.asarray(image).astype(float)
    fine = np.clip(fine + 0.6 * (fine - cv2.GaussianBlur(fine, (0, 0), 1.6)), 0, 255)
    rgb = np.asarray(image.resize((W, H), Image.Resampling.LANCZOS)).copy()
    mask = np.zeros((H, W), np.uint8)
    back, front = np.zeros((1, 65)), np.zeros((1, 65))
    cv2.setRNGSeed(1)
    cv2.grabCut(rgb, mask, (60, 60, 670, 965), back, front, 6, cv2.GC_INIT_WITH_RECT)
    figure = cv2.erode(((mask == 1) | (mask == 3)).astype(np.uint8), np.ones((3, 3), np.uint8))
    near = distance_transform_edt(figure == 0, return_distances=False, return_indices=True)
    scale = image.width / W
    big = cv2.resize(figure, image.size, interpolation=cv2.INTER_NEAREST)
    near = distance_transform_edt(big == 0, return_distances=False, return_indices=True)
    return fine[tuple(near)], scale, distance_transform_edt(figure == 0)


class Camera:
    """The figure bench at the picture's angle, looking at the body in the pose it drew."""

    def __init__(self, bind, faces, weights):
        v = np.load(HERE / "paint/view.npz")
        self.eye, self.matrix = v["eye"], v["view"].reshape(4, 4).T
        # The joints' moves follow from the scan as drawn there and its weights.
        _, scan = read(0)
        _, at = cKDTree(v["bind"].astype(float)).query(scan["position"].astype(float))
        skin, count = scan["_skin"], len(scan["position"])
        w = np.zeros((count, 19))
        rest = [skin[:, 1], skin[:, 2], skin[:, 3] % 1]
        np.add.at(w, (np.arange(count), scan["_part_index"][:, 0].astype(int)), 1 - sum(rest))
        for k, value in enumerate(rest):
            np.add.at(w, (np.arange(count), (skin[:, 0].astype(int) >> (5 * k)) % 32), value)
        spread = lambda w, p: (w[:, :, None] * np.column_stack([p, np.ones(len(p))])[:, None]).reshape(len(p), -1)
        moves = np.linalg.lstsq(spread(w, scan["position"].astype(float)), v["posed"][at].astype(float), rcond=1e-6)[0]
        self.posed = spread(weights, bind) @ moves
        self.normal = normals(self.posed, faces)
        self.head = lambda p: np.column_stack([p, np.ones(len(p))]) @ moves[12:16]
        _, self.depth, _ = raster(self.screen(self.posed)[faces], W, H)

    def screen(self, points):
        clip = np.column_stack([points, np.ones(len(points))]) @ self.matrix.T
        w = clip[:, 3]
        return np.column_stack([(clip[:, 0] / w + 1) / 2 * W, (1 - clip[:, 1] / w) / 2 * H, 1 / w])


    def lifted(self, pixels):
        """How far the raised helmet moved on screen, at pixels of the helmet as first drawn."""
        a, y = (q.ravel() for q in np.meshgrid(np.linspace(-1.5, 1.7, 60), np.linspace(-0.01, 0.25, 30)))
        out = np.sqrt(np.clip(1 - (np.clip(y, 0, 1) / 0.262) ** 2, 0, 1)) + 0.22 * (y < 0.01)
        shell = np.column_stack([0.253 * out * np.cos(a) - 0.012, y, 0.213 * out * np.sin(a)])
        was = np.radians(27)
        frame = np.array([[np.cos(was), np.sin(was), 0], [-np.sin(was), np.cos(was), 0], [0, 0, 1]])
        before = self.screen(self.head(np.array([-0.235, 1.37, -0.008]) + shell @ frame))[:, :2]
        after = self.screen(self.head(HAT + shell @ np.array([shape.AHEAD, UPWARD, [0, 0, 1]])))[:, :2]
        _, k = cKDTree(before).query(pixels)
        return (after - before)[k]


@njit(cache=True)
def openness(points, ways, tri, reach):
    """Share of the sky each point sees past the body."""
    out = np.zeros(len(points))
    for i in range(len(points)):
        n = ways[i]
        total = 0.0
        for k in range(28):
            z = 1 - 2 * (k + 0.5) / 28
            t = k * 2.399963
            r = np.sqrt(1 - z * z)
            d = np.array([r * np.cos(t), z, r * np.sin(t)])
            c = d @ n
            if c < 0.08:
                continue
            total += c
            free = True
            o = points[i] + n * 0.006
            for j in range(len(tri)):
                a, u, v = tri[j, 0], tri[j, 1] - tri[j, 0], tri[j, 2] - tri[j, 0]
                h = np.cross(d, v)
                det = u @ h
                if abs(det) < 1e-12:
                    continue
                s = o - a
                x = (s @ h) / det
                if x < 0 or x > 1:
                    continue
                q = np.cross(s, u)
                y = (d @ q) / det
                if y < 0 or x + y > 1:
                    continue
                if 1e-4 < (v @ q) / det < reach:
                    free = False
                    break
            if free:
                out[i] += c
        out[i] /= max(total, 1e-6)
    return out


# Albedo by piece. The picture's own colours sit on what the camera saw.
CLOTH = {
    "helmet": (186, 78, 14), "ridge": (186, 78, 14), "clip": (178, 72, 12), "head": (112, 50, 48), "ear": (112, 50, 48), "flap": (112, 28, 30), "neck": (96, 18, 20), "hair": (44, 28, 19),
    "vest": (160, 60, 12), "shirt": (66, 32, 46), "collar": (62, 34, 50), "sleeve": (74, 34, 48), "cuff": (104, 94, 70), "glove": (124, 114, 84), "finger": (124, 114, 84),
    "trousers": (68, 50, 38), "boot": (66, 37, 24), "sole": (38, 26, 20),
}


def garment(piece, where, normal):
    """The costume part of each texel."""
    x, y, z = where.T
    kind = piece.astype("<U8")
    gap = 0.108 + 0.03 * np.clip((y - 0.9) / 0.15, 0, 1)
    kind[(piece == "vest") & (x > -0.14) & (abs(z) < gap)] = "shirt"
    kind[piece == "tail"] = "shirt"
    kind[(piece == "head") & (x < -0.24) & (y > 1.14)] = "hair"
    # Strands hang from under the brim over brow and temples.
    strand = 0.02 * noise(where * [1, 0.15, 1], 0.009, 31) + 0.012 * noise(where * [1, 0.2, 1], 0.02, 32)
    kind[(piece == "head") & (y > 1.468 + strand - 0.6 * np.clip(-0.06 - x, 0, 0.3))] = "hair"
    return kind


def cloth(piece, kind, where, normal, along):
    """Every garment painted from all sides: weave, seams, bands, grime and old blood."""
    x, y, z = where.T
    n = lambda cell, seed, k=(1, 1, 1): noise(where * k, cell, seed)
    colour = np.array([CLOTH[k] for k in kind], float)
    soft, grain, fine = n(0.09, 1), n(0.028, 2), n(0.008, 3)
    colour = colour * (1 + 0.13 * soft + 0.1 * grain + 0.09 * fine)[:, None]

    def over(amount, value):
        nonlocal colour
        colour = colour + (np.array(value, float) - colour) * np.clip(amount, 0, 1)[:, None]

    def line(d, half, edge=0.0025):
        return np.clip((half - abs(d)) / edge + 0.5, 0, 1)

    stitch = lambda d, run, seed=0: line(d, 0.0022, 0.0015) * (np.sin(run * 420) > -0.2)
    wool = np.isin(kind, ["vest", "shirt", "collar", "sleeve", "cuff", "trousers", "glove", "finger"])
    # Folds: long soft creases across the hang of the cloth.
    crease = n(0.05, 21, (1, 1.8, 1)) + 0.5 * n(0.024, 22, (1, 1.6, 1))
    colour *= np.where(wool, 1 + 0.2 * np.clip(crease, -0.8, 0.8), 1)[:, None]

    vest = (kind == "vest").astype(float)
    behind = np.clip((-x - 0.1) / 0.03, 0, 1)
    bend = 0.004 * n(0.08, 4)
    upright = abs(z) - np.where(x < -0.1, 0.17, 0.195) + bend
    level = np.where(x < -0.02, y - 0.665 + bend, 9)
    grey = np.array([150, 138, 122]) * (1 + 0.14 * grain + 0.1 * fine)[:, None]
    for d, half in ((upright, 0.03), (level, 0.028)):
        over(vest * line(d, half + 0.009), (92, 38, 14))
        band = vest * line(d, half)
        colour += (grey - colour) * (band * 0.92)[:, None]
        over(band * np.clip((n(0.03, 5) - 0.15) * 3, 0, 1) * 0.6, (104, 66, 46))
        over(vest * stitch(abs(d) - half - 0.004, np.where(d is level, z + x, y)), (150, 104, 62))
    over(vest * line(y - 0.51, 0.004) * 0.7, (92, 38, 14))
    over(vest * stitch(y - 0.518, z + x) * behind, (168, 112, 60))
    over(vest * line(z, 0.002) * (normal[:, 0] < -0.3) * (y > 0.69) * 0.6, (92, 38, 14))
    over(vest * np.clip((0.62 - y) / 0.12, 0, 1) * (0.45 + 0.4 * grain), (84, 44, 24))
    over(vest * np.clip((n(0.075, 8) - 0.12) * 2, 0, 1) * 0.42, (92, 46, 22))

    hat = np.isin(kind, ["helmet", "ridge", "clip"]).astype(float)
    worn = n(0.055, 6) + 0.5 * n(0.016, 7) + 0.25 * n(0.006, 9)
    over(hat * np.clip((worn - 0.28) * 4, 0, 1) * 0.62, (168, 132, 104))
    over(hat * np.clip((n(0.07, 12) + 0.6 * n(0.012, 13) - 0.5) * 4, 0, 1) * 0.5, (112, 34, 22))
    over(hat * np.clip((n(0.0065, 10) - 0.42) * 6, 0, 1) * 0.7, (84, 40, 18))
    over((kind == "ridge") * np.clip((n(0.04, 14) + 0.4 * fine + 0.05) * 2.4, 0, 1) * 0.5, (172, 140, 116))
    # Shade under the brim and the seam where shell meets brim.
    over((piece == "helmet") * np.clip(-normal @ UPWARD - 0.2, 0, 1) * 1.2, (70, 30, 12))
    rise = (where - HAT) @ UPWARD
    over((piece == "helmet") * line(rise - 0.02, 0.004, 0.006) * 0.55, (86, 34, 10))

    trousers = (kind == "trousers").astype(float)
    over(trousers * np.clip((n(0.08, 15) - 0.1) * 2, 0, 1) * 0.5, (54, 40, 32))
    over(trousers * line(abs(z) - 0.31 - 0.03 * np.clip(1 - y * 2, 0, 1), 0.003) * (abs(normal[:, 2]) > 0.6) * 0.6, (44, 32, 26))
    pocket = np.maximum(abs(abs(z) - 0.19) - 0.062, abs(y - 0.475) - 0.045)
    over(trousers * (normal[:, 0] < -0.35) * line(pocket, 0.003) * 0.65, (44, 32, 26))
    over(trousers * np.clip((0.3 - y) / 0.1, 0, 1) * (0.5 + 0.4 * grain), (62, 42, 30))
    over(trousers * line(y - 0.243, 0.003) * 0.5, (40, 28, 22))
    over(trousers * line(y - 0.585, 0.02) * (abs(z) < 0.3) * 0.8, (52, 30, 22))

    boot = (kind == "boot").astype(float)
    heel = (where - [-0.092, 0, 0]) @ [0.962, 0, 0] + np.sign(z) * 0.273 * (z - np.sign(z) * 0.282)
    over(boot * np.clip((n(0.03, 16) + 0.5 * fine - 0.1) * 2, 0, 1) * 0.45, (128, 84, 58))
    over(boot * line(heel + 0.13 + 0.1 * np.clip(y - 0.1, 0, 1), 0.003) * (y < 0.2), (42, 24, 16))
    over(boot * stitch(heel + 0.12, y), (128, 88, 56))
    over(boot * line(y - 0.075, 0.004) * 0.6, (42, 24, 16))
    over(boot * line(y - 0.2, 0.0035) * (heel < 0.02) * 0.7, (42, 24, 16))
    over(boot * line(heel - 0.1, 0.0035) * (y > 0.08) * 0.8, (42, 24, 16))
    turn = np.arctan2(z - np.sign(z) * 0.282, x + 0.09)
    lug = (np.sin(turn * 17) > -0.35) * (kind == "sole")
    over(lug * (y > 0.004) * (y < 0.03) * 0.5, (84, 60, 44))
    over((kind == "sole") * (y > 0.034) * (0.6 + 0.4 * grain), (72, 46, 32))

    sleeve = (kind == "sleeve").astype(float)
    over(sleeve * np.clip((n(0.06, 17) - 0.05) * 2.2, 0, 1) * 0.6, (128, 34, 40))
    over(sleeve * np.clip((n(0.07, 18) - 0.2) * 2.2, 0, 1) * 0.5, (104, 70, 72))
    over((kind == "cuff") * line(y - 0.783 - 0.02 * soft, 0.006, 0.008) * 0.6, (54, 46, 34))
    over((kind == "cuff") * line(y - 0.838, 0.006, 0.008) * 0.6, (44, 26, 30))
    knit = np.isin(kind, ["glove", "finger", "cuff"])
    colour *= np.where(knit, 1 + 0.1 * np.sin(y * 900) * np.sin((x + z) * 700), 1)[:, None]
    red = np.where(kind == "finger", np.clip((along - 0.42 + 0.2 * n(0.02, 19)) * 5, 0, 1), np.clip((n(0.03, 20) + 0.4 * fine - 0.34) * 4, 0, 1) * (kind == "glove"))
    over(red * 0.85, (142, 26, 34))

    skin = np.isin(kind, ["head", "ear"]).astype(float)
    over(skin * np.clip((n(0.045, 23) - 0.05) * 2, 0, 1) * 0.5, (84, 30, 40))
    over(skin * np.clip((n(0.03, 24) - 0.2) * 2.5, 0, 1) * 0.45, (142, 82, 66))
    over((kind == "ear") * np.clip(1 - abs(along - 0.8) * 5, 0, 1) * 0.6, (62, 22, 26))
    strand = n(0.0075, 25, (1, 0.18, 1))
    over((kind == "hair") * np.clip(strand * 1.6, 0, 1) * 0.6, (84, 58, 36))
    over((kind == "hair") * np.clip(-strand * 1.6, 0, 1) * 0.6, (24, 15, 12))
    over((piece == "neck") * (normal[:, 1] > 0.5), (132, 16, 20))
    over((piece == "neck") * (normal[:, 1] > 0.5) * np.clip((0.03 - np.hypot(x + 0.17, z)) / 0.004, 0, 1), (196, 170, 140))
    gore = np.isin(kind, ["vest", "shirt", "trousers", "sleeve", "cuff"]) * np.clip((n(0.06, 26) + 0.45 * n(0.016, 27) + 0.2 * fine - 0.52) * 7, 0, 1)
    over(gore * 0.85, (98, 14, 18))
    # What an arm leaves behind when it goes.
    over(vest * np.clip((0.085 - np.hypot(x + 0.13, y - 0.94)) / 0.012, 0, 1) * (abs(z) > 0.3), (118, 14, 18))
    return colour


def paint_lod0():
    """Paint the 2048 portrait atlas and return its surface for the other maps."""
    bind, faces, uv, weights, _, names = sculpt(0)
    camera = Camera(bind, faces, weights)
    size = 2048
    used, corner, weight = texels(uv, faces, size)
    interp = lambda v: (v[corner] * weight).sum(1)
    where, here, facing, rest = interp(bind), interp(camera.posed), interp(camera.normal), interp(normals(bind, faces))
    rest /= np.maximum(np.linalg.norm(rest, axis=1, keepdims=True), 1e-9)
    piece = names[corner[:, 0]]
    # How far along its own piece a texel sits.
    along = np.zeros(len(uv))
    row = np.zeros(len(uv))
    for part in np.unique(names):
        own = np.flatnonzero(names == part)
        for run in np.split(own, np.flatnonzero(np.diff(own) > 1) + 1):
            row[run] = uv[run, 1]
    order = np.cumsum(np.r_[0, starts()])
    for a, b in zip(order[:-1], order[1:]):
        t = row[a:b]
        along[a:b] = (t - t.min()) / max(np.ptp(t), 1e-9)
    along = interp(along[:, None])[:, 0]

    screen = camera.screen(here)
    pixel = [screen[:, 1] - 0.5, screen[:, 0] - 0.5]
    near = np.zeros(len(screen), bool)
    for dx in (-1, 0, 1):
        for dy in (-1, 0, 1):
            d = map_coordinates(camera.depth, [pixel[0] + dy, pixel[1] + dx], order=0, mode="nearest")
            near |= (d > 0) & (1 / screen[:, 2] - 1 / np.where(d > 0, d, 1) < 0.02)
    view = camera.eye - here
    view /= np.linalg.norm(view, axis=1, keepdims=True)
    cos = (view * facing).sum(1) / np.maximum(np.linalg.norm(facing, axis=1), 1e-9)

    marks = np.array(MARKS, float)
    marks[HELMET, 0] += camera.lifted(marks[HELMET, 0])
    warp = RBFInterpolator(marks[:, 0], marks[:, 1], kernel="thin_plate_spline", smoothing=2.0)
    moved = warp(screen[:, :2])
    rgb, scale, outside = target()
    pick = [moved[:, 1] - 0.5, moved[:, 0] - 0.5]
    paint = np.stack([map_coordinates(rgb[:, :, i], [p * scale for p in pick], order=1, mode="nearest") for i in range(3)], 1)
    # The picture is lit. This curve gives the albedo that shows it under the game's lights.
    lit = paint
    paint = np.interp(paint, *CURVE)
    kind = garment(piece, where, rest)
    edge = np.where(np.isin(kind, ["head", "flap", "helmet", "ridge"]), 0.32, 0.26)
    amount = near * np.clip((cos - edge) / 0.34, 0, 1)
    amount *= np.clip(1 - (map_coordinates(outside, pick, order=1, mode="nearest") - 1) / 4, 0, 1)
    # Where the outlines miss each other, a garment does not take its neighbour's colours.
    red, green, blue = lit.T
    orange = np.clip((red / np.maximum(green, 1) - 1.75) * 4, 0, 1) * np.clip((green / np.maximum(blue, 1) - 1.25) * 4, 0, 1) * np.clip((red - 100) / 30, 0, 1)
    dull = np.clip((1.06 - green / np.maximum(blue, 1)) * 8, 0, 1) + np.clip((58 - red) / 15, 0, 1)
    amount *= 1 - orange * np.isin(kind, ["trousers", "boot", "sole", "sleeve", "cuff", "glove", "finger", "shirt"])
    rust = np.clip((green / np.maximum(blue, 1) - 1.15) * 6, 0, 1)
    amount *= 1 - rust * np.isin(kind, ["head", "hair", "ear"]) * ((where[:, 1] > 1.425) | ((abs(where[:, 2]) > 0.115) & (where[:, 1] > 1.35)) | (kind == "hair"))
    # Nor does his neck take the collar's purple.
    purple = np.clip((blue / np.maximum(red, 1) - 0.62) * 8, 0, 1)
    amount *= 1 - np.isin(kind, ["head", "ear"]) * np.clip((-0.07 - where[:, 0]) / 0.03, 0, 1) * np.clip((1.28 - where[:, 1]) / 0.03, 0, 1)
    amount *= 1 - purple * np.isin(kind, ["head", "ear"]) * np.clip((abs(where[:, 2]) - 0.1) / 0.02, 0, 1) * (where[:, 1] < 1.29)
    amount *= 1 - np.minimum(dull, 1) * (kind == "vest")
    # Nothing on him is blue: that is the picture's backdrop.
    amount *= 1 - np.clip((blue - red) / 8, 0, 1)
    amount *= 1 - (kind == "hair") * (piece == "head") * 0.6
    amount *= ~np.isin(piece, ["neck", "clip"])

    # The picture's rim light and the skin beside his collar are not cloth.
    bright = np.clip((lit.max(1) - 175) / 40, 0, 1)
    amount *= 1 - bright * np.isin(kind, ["sleeve", "cuff", "glove", "trousers", "shirt", "collar"])
    amount *= 1 - np.clip((red - 1.7 * blue) / 20, 0, 1) * (kind == "collar")

    colour = cloth(piece, kind, where, rest, along)
    light = openness(bind, normals(bind, faces), bind[faces], 0.3)
    deep = np.where(np.isin(piece, ["helmet", "ridge", "clip"]), 0.22, np.where(kind == "vest", 0.4, 0.58))
    colour *= (1 - deep * (1 - np.clip(interp(light[:, None])[:, 0] * 1.15, 0, 1)))[:, None]
    # Under the brim and between the arms the game lights him less than the picture does.
    lift = np.array([LIFT.get(k, (1, 1, 1)) for k in kind], float)
    # The reflective strips stay grey.
    grey = np.clip(1.6 - 2.6 * (1 - paint[:, 2] / np.maximum(paint[:, 0], 1)), 0, 1)[:, None] * (kind == "vest")[:, None]
    paint *= lift * (1 - grey) + 1.35 * grey
    if REPORT:
        for name in np.unique(kind):
            seen = (kind == name) & (amount > 0.8)
            print(name, "seen", np.median(paint[seen], 0).round() if seen.sum() > 50 else "-", "own", np.median(colour[kind == name], 0).round())
    colour = join(colour, paint, amount, kind, where, rest)
    # 255 glows: the eyes.
    glow = (piece == "head") & (amount > 0.3) & (abs(where[:, 1] - 1.374) < 0.045) & (colour[:, 0] > 150) & (colour[:, 1] < 0.4 * colour[:, 0])
    alpha = np.where(glow, 255, np.where((kind == "sole") & (rest[:, 1] < -0.8), 38, 128))
    return dict(where=where, normal=rest, colour=colour, used=used, alpha=alpha, piece=piece, size=size, screen=screen[:, :2], pick=moved, amount=amount)


def join(colour, paint, amount, kind, where, normal):
    """Lay the picture over the garments, repeat it on his other side, and carry its tone round the edge."""
    for name in np.unique(kind):
        own = np.flatnonzero(kind == name)
        seen = own[amount[own] > 0.75]
        if len(seen) < 2000:
            continue
        if name in ("head", "ear", "sleeve", "cuff", "trousers", "boot", "sole", "collar"):
            blank = own[amount[own] < 0.99]
            flip = np.array([1, 1, -1])
            drop = 0.027 if name in ("boot", "sole") else 0
            ask = where[blank] * flip + np.outer(np.sign(where[blank, 2]) * drop, [0, 1, 0])
            gap, k = cKDTree(np.column_stack([where[seen], normal[seen] * 0.04])).query(np.column_stack([ask, normal[blank] * flip * 0.04]), distance_upper_bound=0.04)
            hit = np.isfinite(gap)
            share = np.clip((0.034 - gap[hit]) / 0.016, 0, 1) * (1 - amount[blank[hit]])
            at, source = blank[hit], seen[k[hit]]
            whole = amount[at] + share
            paint[at] = (paint[at] * amount[at, None] + paint[source] * share[:, None]) / np.maximum(whole, 1e-6)[:, None]
            amount[at] = whole
            seen = own[amount[own] > 0.75]
        # Average ratio of picture to garment near the edge, fading with distance.
        some = seen[:: max(1, len(seen) // 20000)]
        gap, k = cKDTree(where[some]).query(where[own[::16]], k=64)
        near = np.exp(-((gap / 0.05) ** 2)) + 1e-9
        mean = lambda c: (c[some][k] * near[:, :, None]).sum(1) / near.sum(1)[:, None]
        ratio = np.clip(mean(paint) / np.maximum(mean(colour), 1), 0.55, 1.6)
        ratio = 1 + (ratio - 1) * (0.75 * np.exp(-gap.min(1) / 0.14))[:, None]
        _, k = cKDTree(where[own[::16]]).query(where[own], k=4)
        colour[own] *= ratio[k].mean(1)
    return colour + (paint - colour) * amount[:, None]


CURVE = [0, 30, 50, 80, 100, 130, 160, 200, 255], [5, 19, 50, 91, 112, 135, 163, 200, 246]
LIFT = {
    "head": (1.45, 1.35, 1.35), "flap": (1.4, 1.3, 1.3), "vest": (1.4, 1.55, 1.2), "shirt": (1.4, 1.35, 1.45), "collar": (1.45, 1.4, 1.5), "sleeve": (1.4, 1.35, 1.4),
    "cuff": (1.2, 1.2, 1.2), "trousers": (1.4, 1.45, 1.4), "boot": (1.25, 1.2, 1.15),
}
REPORT = "--report" in sys.argv


def surfaces(uv, bind, faces, size, lod0, soft, names=None):
    """Colour another map of the same figure from the painted surface, piece by piece."""
    used, corner, weight = texels(uv, faces, size)
    where = (bind[corner] * weight).sum(1)
    normal = (normals(bind, faces)[corner] * weight).sum(1)
    known = np.column_stack([lod0["where"], lod0["normal"] * 0.05])
    ask = np.column_stack([where, normal * 0.05])
    colour, alpha = np.zeros((len(ask), 3)), np.zeros(len(ask))
    own = names[corner[:, 0]] if names is not None else np.full(len(ask), "all")
    for name in np.unique(own):
        rows = np.flatnonzero(own == name)
        source = np.arange(len(known)) if name == "all" else np.flatnonzero(np.isin(lod0["piece"], ALIKE.get(name, (name,))))
        _, k = cKDTree(known[source]).query(ask[rows], k=soft)
        k = k.reshape(len(rows), -1)
        colour[rows] = lod0["colour"][source[k]].mean(1)
        alpha[rows] = lod0["alpha"][source[k[:, 0]]]
    return used, colour, fill(alpha[:, None], used, size)[:, :, 0].astype(np.uint8)


# Far bodies merge some pieces.
ALIKE = {"sleeve": ("sleeve", "cuff"), "helmet": ("helmet", "ridge"), "boot": ("boot", "sole"), "head": ("head", "hair", "flap"), "glove": ("glove", "finger"), "vest": ("vest", "collar")}


def save(name, colour, used, size, alpha):
    """Write a map with its .mid and .low siblings at the sizes they had."""
    rgb = fill(colour, used, size).clip(0, 255).round().astype(np.uint8)
    for suffix in ("", ".mid", ".low"):
        was = old(name + suffix)
        height, width = was.shape[:2]
        out = Image.fromarray(rgb).resize((width, height), Image.Resampling.LANCZOS)
        label = Image.fromarray(alpha).resize((width, height), Image.Resampling.NEAREST)
        out.putalpha(label)
        out.save(ROOT / f"{SKINS}.{name}{suffix}.webp", quality=90, method=6)


def main():
    lod0 = paint_lod0()
    size = lod0["size"]
    alpha = fill(lod0["alpha"][:, None].astype(float), lod0["used"], size)[:, :, 0].astype(np.uint8)
    save("lod0.portrait", lod0["colour"], lod0["used"], size, alpha)
    for lod in (1, 2):
        side = old(f"lod{lod}").shape[0]
        bind, faces, uv, _, _, names = sculpt(lod)
        used, colour, label = surfaces(uv, bind, faces, side, lod0, 8, names)
        save(f"lod{lod}", colour, used, side, label)
    # The loose GLB (severed parts, rigid fallback) keeps the source unwrap.
    glb = json.loads(Path(HERE / "paint/glb0.json").read_text())
    uv, bind, faces = np.array(glb["uv"]).reshape(-1, 2), np.array(glb["bind"]).reshape(-1, 3), np.array(glb["index"]).reshape(-1, 3)
    side = old("lod0").shape[0]
    used, colour, label = surfaces(uv, bind, faces, side, lod0, 1)
    save("lod0", colour, used, side, label)


if __name__ == "__main__":
    main()
