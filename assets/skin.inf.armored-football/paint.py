"""Surface of the infected football player: the body of sculpt.py and an atlas that carries his target picture.

paint/view.npz holds the workbench camera and the joints' moves of the frame the picture shows. Every texel is posed,
seen through that camera and takes the picture's colour there, or its mirror twin's when it is hidden. MARKS nudge the
picture onto the sculpt. The face and the shell are read from a copy of the picture with the cage's bars painted out.
What neither side shows is painted garment by garment in the colours measured beside it. LOD1 and LOD2 take over LOD0's
finished surface. Called by tools/blender/figures/surface_transfer.py per LOD, LOD0 first. The paint tools are the nurse's.
"""

from pathlib import Path
import importlib.util
import json
import sys

import cv2
import numpy as np
from numba import njit
from PIL import Image
from scipy.interpolate import RBFInterpolator
from scipy.ndimage import distance_transform_edt, gaussian_filter, maximum_filter
from scipy.spatial import cKDTree

HERE = Path(__file__).resolve().parent
sys.path.insert(0, str(HERE))
import sculpt as body

# The nurse's paint.py asks for its own sculpt.py by the same name.
_spec = importlib.util.spec_from_file_location("nurse_paint", HERE.parent / "skin.inf.nurse/paint.py")
kit = importlib.util.module_from_spec(_spec)
sys.modules["sculpt"] = body.lofts
_spec.loader.exec_module(kit)
sys.modules["sculpt"] = body
smooth, mix, line, noise, rough, sample, crease = body.smooth, kit.mix, kit.line, kit.noise, kit.rough, kit.sample, kit.crease

CACHE = HERE.parents[1] / ".cache/assets/figures"
SIZE = [2048, 512, 256]
W, H = 1059, 1485
EYE, MOUTH = body.EYE, body.MOUTH
BARED = ("head", "dome", "lock", "scalp")
GROUPS = [("jersey", "collar"), ("pad",), ("arm",), ("hand", "finger", "band"), ("leg",), ("seat",), ("sock",), ("boot", "sole", "lace", "tongue"), ("dome",), ("cage", "clip"), ("scalp", "lock"), ("neck",)]
# Where the bars run in the picture.
BARS = [
    [(496, 266), (530, 281), (580, 298), (630, 308), (680, 314), (720, 311), (746, 298)], [(522, 296), (570, 314), (620, 327), (670, 332), (715, 332), (742, 320)],
    [(474, 328), (500, 350), (540, 375), (590, 392), (640, 400), (690, 406), (715, 400), (730, 384)], [(524, 272), (512, 320), (503, 352), (500, 400), (502, 440), (520, 470), (550, 493), (590, 505), (630, 508), (662, 504)],
    [(744, 302), (733, 360), (728, 385), (715, 425), (695, 470), (662, 504)], [(589, 396), (575, 440), (557, 492)], [(702, 404), (686, 450), (664, 502)], [(625, 292), (626, 322)], [(707, 300), (712, 328)], [(610, 290), (690, 300)],
]
# Where the sculpt lies in the frame, and where the picture has that spot.
MARKS = {
    "head": [
        ((651, 297), (655, 294)), ((656, 244), (660, 244)), ((651, 189), (655, 190)), ((628, 132), (632, 132)), ((539, 283), (545, 282)), ((550, 213), (556, 213)), ((450, 293), (458, 285)), ((458, 214), (466, 214)),
        ((421, 276), (440, 262)), ((427, 214), (447, 214)), ((722, 302), (726, 300)), ((724, 232), (727, 232)), ((528, 151), (534, 151)), ((704, 172), (706, 172)), ((464, 182), (480, 184)), ((603, 220), (607, 220)), ((699, 230), (702, 230)),
        ((592, 108), (592, 112)),
    ],
    "face": [
        ((559, 357), (573, 358)), ((648, 365), (664, 371)), ((565, 347), (575, 346)), ((562, 369), (573, 373)), ((537, 351), (550, 351)), ((582, 367), (596, 371)), ((636, 372), (645, 379)), ((665, 363), (681, 361)), ((620, 390), (621, 388)),
        ((611, 408), (612, 410)), ((600, 486), (601, 490)), ((555, 442), (560, 444)), ((646, 449), (650, 450)), ((596, 511), (600, 512)), ((583, 337), (590, 340)), ((651, 344), (660, 347)), ((616, 346), (625, 350)), ((524, 390), (532, 392)),
        ((666, 403), (680, 402)), ((503, 347), (518, 345)), ((667, 362), (690, 366)), ((522, 465), (536, 466)), ((643, 475), (650, 478)),
    ],
    "torso": [
        ((558, 583), (572, 562)), ((437, 505), (430, 470)), ((625, 520), (668, 520)), ((475, 565), (510, 520)), ((590, 545), (620, 530)), ((330, 690), (330, 660)), ((285, 590), (318, 575)), ((370, 775), (388, 770)), ((590, 755), (588, 715)), ((480, 770), (490, 773)),
        ((605, 700), (603, 680)), ((670, 600), (668, 590)), ((690, 540), (695, 560)), ((520, 680), (520, 685)), ((400, 620), (400, 625)), ((450, 870), (450, 870)), ((560, 840), (560, 840)), ((440, 775), (440, 790)), ((575, 750), (575, 745)),
    ],
    "armR": [
        ((95, 480), (107, 520)), ((110, 420), (118, 430)), ((180, 330), (160, 330)), ((320, 290), (300, 268)), ((410, 300), (385, 278)), ((470, 400), (440, 400)), ((455, 490), (430, 480)), ((340, 610), (318, 590)), ((330, 560), (325, 545)), ((220, 665), (225, 580)),
        ((115, 690), (115, 612)), ((105, 600), (107, 560)), ((180, 480), (185, 470)), ((280, 420), (280, 410)), ((250, 560), (250, 530)), ((240, 645), (240, 610)), ((340, 660), (300, 632)),
    ],
    "handR": [
        ((150, 700), (150, 610)), ((310, 630), (305, 610)), ((220, 690), (235, 665)), ((165, 780), (170, 700)), ((225, 830), (195, 760)), ((320, 680), (300, 645)),
        ((215, 750), (205, 720)), ((365, 725), (345, 700)), ((290, 700), (270, 690)), ((280, 775), (265, 760)), ((245, 860), (255, 835)), ((295, 862), (300, 850)), ((345, 855), (345, 838)), ((400, 835), (372, 790)), ((255, 790), (232, 775)), ((300, 790), (290, 752)), ((350, 790), (320, 730)), ((390, 760), (405, 725)),
    ],
    "armL": [
        ((745, 270), (750, 320)), ((820, 320), (800, 345)), ((850, 400), (845, 400)), ((860, 440), (868, 450)), ((862, 530), (860, 500)), ((790, 545), (790, 548)), ((700, 560), (695, 562)), ((690, 490), (690, 490)), ((720, 400), (740, 400)), ((780, 440), (790, 440)), ((790, 380), (795, 380)),
    ],
    "handL": [
        ((700, 570), (695, 570)), ((820, 520), (780, 540)), ((740, 650), (720, 605)), ((770, 610), (745, 590)), ((800, 550), (775, 555)), ((830, 665), (800, 630)), ((835, 580), (800, 580)), ((860, 545), (840, 535)), ((925, 565), (895, 560)), ((985, 610), (950, 640)), ((950, 655), (930, 668)), ((900, 650), (895, 630)), ((890, 600), (870, 590)),
        ((960, 575), (930, 585)),
    ],
    "legR": [
        ((228, 860), (232, 820)), ((240, 960), (258, 960)), ((255, 1025), (262, 1020)), ((285, 1070), (265, 1055)), ((360, 1125), (355, 1110)), ((430, 1130), (425, 1115)), ((462, 1040), (463, 1030)), ((452, 975), (455, 960)), ((435, 900), (440, 880)), ((435, 810), (425, 800)), ((350, 1010), (355, 985)), ((350, 900), (350, 880)), ((420, 1000), (420, 985)),
        ((290, 960), (300, 960)), ((240, 1090), (250, 1090)), ((200, 1140), (215, 1145)), ((355, 1135), (375, 1140)), ((310, 1190), (330, 1155)),
    ],
    "legL": [
        ((520, 780), (480, 790)), ((625, 775), (620, 775)), ((642, 850), (637, 850)), ((630, 920), (620, 920)), ((605, 975), (610, 965)), ((615, 1010), (608, 1000)), ((595, 1050), (580, 1045)), ((570, 1072), (555, 1072)), ((470, 1075), (470, 1072)), ((465, 1010), (465, 1000)), ((450, 900), (450, 900)), ((540, 960), (540, 960)), ((560, 860), (555, 860)),
        ((475, 1090), (420, 1110)), ((575, 1090), (550, 1095)), ((470, 1190), (420, 1150)), ((530, 1185), (500, 1140)),
    ],
    "bootR": [
        ((168, 1300), (173, 1290)), ((175, 1190), (180, 1180)), ((180, 1130), (190, 1150)), ((345, 1330), (348, 1330)), ((330, 1240), (340, 1240)), ((318, 1200), (350, 1200)), ((170, 1365), (176, 1345)), ((345, 1365), (346, 1345)), ((255, 1370), (260, 1352)), ((255, 1412), (260, 1378)), ((180, 1385), (182, 1372)), ((340, 1395), (340, 1365)),
        ((255, 1290), (262, 1272)), ((210, 1210), (246, 1190)), ((300, 1210), (350, 1190)), ((255, 1175), (300, 1160)), ((250, 1258), (290, 1218)), ((180, 1250), (178, 1240)),
    ],
    "bootL": [
        ((425, 1240), (400, 1245)), ((428, 1180), (402, 1170)), ((455, 1115), (420, 1155)), ((690, 1220), (670, 1250)), ((695, 1290), (700, 1290)), ((610, 1315), (610, 1300)), ((520, 1295), (520, 1280)), ((430, 1270), (400, 1265)), ((610, 1352), (610, 1340)), ((530, 1335), (520, 1318)), ((690, 1325), (695, 1310)), ((450, 1300), (420, 1300)),
        ((560, 1150), (510, 1130)), ((632, 1110), (595, 1125)), ((575, 1102), (550, 1105)), ((625, 1185), (585, 1190)), ((640, 1230), (600, 1230)), ((540, 1230), (520, 1230)), ((480, 1220), (455, 1220)), ((600, 1270), (590, 1265)),
    ],
}
# What the hands cover in the picture.
HANDS = [[(150, 700), (175, 655), (290, 640), (330, 660), (412, 705), (408, 745), (385, 770), (372, 835), (310, 855), (250, 830), (205, 765), (165, 745)], [(735, 560), (840, 528), (920, 560), (958, 650), (930, 675), (880, 640), (800, 640), (735, 620)]]
FAMILY = {"head": "face", **dict.fromkeys(("dome", "lock", "scalp"), "head"), "pad": "arm", **dict.fromkeys(("arm", "band", "hand", "finger"), "hand"), **dict.fromkeys(("leg", "sock"), "leg"), **dict.fromkeys(("boot", "sole", "lace", "tongue"), "boot")}


def tone(c):
    """The picture is an evening: lift it to the colours it stands for."""
    return np.clip(c, 0, 1) ** 0.80 * 1.08


@njit
def depths(tri, w, h):
    """Nearest depth per pixel, larger is closer."""
    out = np.zeros((h, w))
    for i in range(len(tri)):
        a, b, c = tri[i]
        det = (b[0] - a[0]) * (c[1] - a[1]) - (b[1] - a[1]) * (c[0] - a[0])
        if abs(det) < 1e-9:
            continue
        for y in range(max(0, int(min(a[1], b[1], c[1]))), min(h - 1, int(max(a[1], b[1], c[1])) + 1) + 1):
            for x in range(max(0, int(min(a[0], b[0], c[0]))), min(w - 1, int(max(a[0], b[0], c[0])) + 1) + 1):
                px, py = x + 0.5, y + 0.5
                s = ((px - a[0]) * (c[1] - a[1]) - (py - a[1]) * (c[0] - a[0])) / det
                t = ((b[0] - a[0]) * (py - a[1]) - (b[1] - a[1]) * (px - a[0])) / det
                if min(s, t, 1 - s - t) >= -1e-3:
                    out[y, x] = max(out[y, x], (1 - s - t) * a[2] + s * b[2] + t * c[2])
    return out


def picture():
    """The target with the figure's edge colours run out over the background, and the same without the cage."""
    image = np.asarray(Image.open(HERE / "paint/target.webp").convert("RGB")).copy()
    mask = np.zeros(image.shape[:2], np.uint8)
    cv2.setRNGSeed(1)
    cv2.grabCut(image, mask, (95, 95, 870, 1290), np.zeros((1, 65)), np.zeros((1, 65)), 6, cv2.GC_INIT_WITH_RECT)
    inside = cv2.erode(((mask == 1) | (mask == 3)).astype(np.uint8), np.ones((9, 9), np.uint8))
    near = distance_transform_edt(inside == 0, return_distances=False, return_indices=True)
    flat = image[tuple(near)]
    bars = np.zeros(mask.shape, np.uint8)
    for path in BARS:
        cv2.polylines(bars, [np.array(path)], False, 255, 19)
    bare = cv2.inpaint(flat, bars, 7, cv2.INPAINT_TELEA)
    return flat.astype(float) / 255, bare.astype(float) / 255


def twins(sculpted):
    """Each point's place on the piece's mirror image: its other half, or the same piece of the other side."""
    points, _, _, _, names, grid, number = sculpted
    out = np.full((len(points), 3), np.nan)
    source = np.full(len(points), -1)
    pieces = {}
    for k in np.unique(number):
        rows = np.flatnonzero(number == k)
        z = points[rows, 2].mean() - {**dict.fromkeys(("head", "dome", "scalp", "neck"), body.HEAD[2]), **dict.fromkeys(("jersey", "collar", "seat"), body.MIDDLE)}.get(names[rows[0]], 0)
        pieces.setdefault((names[rows[0]], 0 if abs(z) < 0.02 else int(np.sign(z))), []).append(rows)
    for (name, side), many in pieces.items():
        if name == "stub":
            continue
        for rows, other in zip(many, pieces.get((name, -side), [])):
            if len(rows) != len(other):
                continue
            cols = int((grid[rows, 1] == grid[rows[0], 1]).sum())
            a, b = rows.reshape(-1, cols), other.reshape(-1, cols)
            mirrored = points[a] * [1, 1, -1]
            closed = np.allclose(points[a[:, 0]], points[a[:, -1]])
            n = cols - 1 if closed else cols
            i = np.arange(cols) % n
            choices = [(k - i) % n for k in range(n if closed else 0)] + [(k + i) % n for k in range(n if closed else 0)] or [i, i[::-1]]
            centred = lambda p: p - p.mean(1, keepdims=True)
            best = min(choices, key=lambda j: np.linalg.norm(centred(mirrored) - centred(points[b[:, j]]), axis=2).sum())
            source[a] = b[:, best]
    return source


class View:
    """The picture's camera, looking at the sculpt in the pose the picture shows."""

    def __init__(self, sculpted, s):
        points, faces, _, weights, names, _, _ = sculpted
        v = np.load(HERE / "paint/view.npz")
        order = [list(v["names"]).index(j) if j in v["names"] else 0 for j in body.lofts.JOINTS]
        moves = v["moves"].astype(float)[order]
        self.posed = np.einsum("ij,ik,jkl->il", weights, np.column_stack([points, np.ones(len(points))]), moves)
        self.matrix, self.eye, self.picture = v["screen"], v["eye"], None
        self.picture, self.bare = picture()
        self.faces, self.names = faces, names
        shown = faces[~np.isin(names[faces[:, 0]], ("stub", "cage", "clip"))]
        depth = depths(self.screen(self.posed)[shown], W, H)
        self.depth = maximum_filter(depth, 7)
        lit = kit.shading((self.posed, *sculpted[1:]))
        face, bary = s.face, s.bary[:, :, None]
        at = lambda q: (q[faces[face]] * bary).sum(1)
        self.own = self.look(at(self.posed), at(lit), s.kind, s.side)
        source = twins(sculpted)
        has = (source[faces[face]] >= 0).all(1)
        twin = np.where(source[:, None] >= 0, self.posed[source], self.posed)
        turned = np.where(source[:, None] >= 0, lit[source], lit)
        colour, sure = self.look(at(twin), at(turned), s.kind, -s.side)
        self.twin = colour, sure * has

    def screen(self, p):
        c = np.column_stack([p, np.ones(len(p))]) @ self.matrix.T
        return np.column_stack([(c[:, 0] / c[:, 3] + 1) / 2 * W, (1 - c[:, 1] / c[:, 3]) / 2 * H, 1 / c[:, 3]])

    def look(self, p, n, kind, side):
        """Colour in the picture and how much of the point it shows."""
        q = self.screen(p)
        way = self.eye - p
        far = np.linalg.norm(way, axis=1)
        facing = (n * way).sum(1) / far / np.maximum(np.linalg.norm(n, axis=1), 1e-9)
        x, y = np.clip(q[:, 0].astype(int), 0, W - 1), np.clip(q[:, 1].astype(int), 0, H - 1)
        # Depth is 1 / distance: something nearer by 3 cm hides it.
        hidden = smooth(0.022, 0.045, 1 / q[:, 2] - 1 / np.maximum(self.depth[y, x], 1e-6))
        sure = np.where(np.isin(kind, ("leg", "seat", "boot", "jersey", "pad", "sock")), smooth(0.30, 0.60, facing), smooth(0.20, 0.52, facing)) * (1 - hidden)
        to = q[:, :2].copy()
        family = np.array([FAMILY.get(k, "torso") for k in kind])
        family = np.where(np.isin(family, ("arm", "hand", "leg", "boot")), np.char.add(family, np.where(side > 0, "R", "L")), family)
        for name in np.unique(family):
            m = family == name
            a, b = (np.array(v, float) for v in zip(*MARKS[name]))
            _, first = np.unique(a, axis=0, return_index=True)
            to[m] += np.clip(RBFInterpolator(a[first], (b - a)[first], kernel="linear", smoothing=2.0)(q[m, :2]), -75, 75)
        c = np.where(np.isin(kind, BARED)[:, None], sample(self.bare, to[:, 0] - 0.5, to[:, 1] - 0.5), sample(self.picture, to[:, 0] - 0.5, to[:, 1] - 0.5))
        # The evening's orange edge is light, not paint: far more red than blue, and bright green too.
        warm = (c[:, 0] - c[:, 2]) / np.maximum(c[:, 0], 0.05)
        glow = smooth(0.42, 0.56, warm) * smooth(0.30, 0.42, c[:, 1])
        cloth = np.isin(kind, ("jersey", "pad", "collar", "hand", "finger"))
        glow = np.maximum(glow, cloth * smooth(0.10, 0.17, c[:, 1] - c[:, 2]))
        glow = np.maximum(glow, np.isin(kind, ("leg", "seat", "boot", "sole", "sock", "arm", "band", "lace", "tongue", "dome")) * smooth(0.40, 0.55, warm) * smooth(0.12, 0.20, c[:, 1] - c[:, 2]))
        glow = np.maximum(glow, np.isin(kind, ("leg", "boot", "sock")) * smooth(0.26, 0.38, warm) * smooth(0.45, 0.60, c[:, 0]))
        # Where the picture's hands hang before the sleeves it shows no sleeve.
        hands = np.zeros((H, W), np.uint8)
        cv2.fillPoly(hands, [np.array(h) for h in HANDS], 1)
        covered = np.isin(kind, ("jersey", "leg", "seat", "pad", "arm")) * sample(gaussian_filter(hands.astype(float), 9)[:, :, None], to[:, 0] - 0.5, to[:, 1] - 0.5)[:, 0] * 1.6
        # Nor is the cage in front of a shoulder part of it, nor the dusk between his legs.
        cage = np.zeros((H, W), np.uint8)
        for path in BARS:
            cv2.polylines(cage, [np.array(path)], False, 1, 34)
        spot = np.clip(to[:, 1].astype(int), 0, H - 1), np.clip(to[:, 0].astype(int), 0, W - 1)
        covered = np.clip(np.maximum(covered, np.isin(kind, ("pad", "jersey", "collar")) & (cage[spot] > 0)), 0, 1)
        dusk = ~np.isin(kind, ("head", "dome", "jersey", "lock", "scalp")) * np.where(np.isin(kind, ("sock", "boot", "leg")), smooth(-0.05, -0.01, c[:, 2] - c[:, 0]) * smooth(0.50, 0.38, c[:, 0]), smooth(0.0, 0.03, c[:, 2] - c[:, 0]))
        # White cloth and leather are cream by day, not blue.
        pale = np.isin(kind, ("leg", "seat", "boot", "tongue", "dome", "band", "arm"))
        light, spread = c.mean(1), np.ptp(c, axis=1) / np.maximum(c.max(1), 0.05)
        cream = np.outer(light, [1.07, 1.01, 0.90])
        green = smooth(0.055, 0.015, c[:, 0] - c[:, 1]) * smooth(0.03, 0.07, c[:, 1] - c[:, 2])
        c = c + (cream - c) * (pale * (1 - green) * smooth(0.36, 0.20, spread) * smooth(0.25, 0.45, light))[:, None]
        # Dead skin in the holes of his trousers, green by day.
        c = np.where((np.isin(kind, ("leg", "arm")) & (green > 0))[:, None], c * (1 + green[:, None] * ([0.94, 1.05, 0.80] - np.ones(3))), c)
        # No white scraps of the shoe on a dark sock.
        dusk = np.maximum(dusk, (kind == "sock") * smooth(0.36, 0.46, light))
        return tone(c), sure * (1 - glow) * (1 - dusk) * (1 - covered)


# ---------------------------------------------------------------- what the picture does not show

RED, CANVAS, GLOVE, SOCK, HIDE, SHELL, BONE = (0.40, 0.092, 0.078), (0.54, 0.505, 0.46), (0.35, 0.095, 0.090), (0.25, 0.125, 0.10), (0.54, 0.475, 0.415), (0.72, 0.69, 0.69), (0.60, 0.56, 0.50)


def thread(c, d, along, step=0.012, dark=(0.10, 0.03, 0.03), light=(0.62, 0.42, 0.36)):
    """A seam in heavy cloth: a groove and light stitches."""
    mix(c, dark, line(d, 0.0050) * 0.6)
    mix(c, light, line(d, 0.0022) * (((along / step) % 1) < 0.6) * 0.32)


def weave(box):
    """The light and dark of a patch of the picture, as a repeating mirrored swatch round 1."""
    x, y, w, h = box
    image = np.asarray(Image.open(HERE / "paint/target.webp").convert("RGB"))[y : y + h, x : x + w].astype(float) / 255
    ratio = image / np.maximum(gaussian_filter(image, (11, 11, 0), mode="reflect"), 0.02)
    return np.clip(ratio, 0.45, 1.9)


SWATCH = {"red": weave((205, 285, 95, 75)), "canvas": weave((455, 850, 110, 170)), "hide": weave((200, 1255, 130, 75)), "shell": weave((530, 140, 80, 130))}


def worn(c, name, x, y, amount=0.9):
    """The picture's own wear over plain paint, at the picture's scale (680 pixels a metre)."""
    swatch = SWATCH[name]
    h, w = swatch.shape[:2]
    fold = lambda v, n: abs((v * 680 + n) % (2 * n) - n)
    warp = 14 * np.sin(x * 23 + 1.3 * np.sin(y * 17)), 14 * np.sin(y * 19 + 1.7 * np.sin(x * 21))
    q = sample(swatch, np.clip(fold(x + warp[0] / 680, w), 1, w - 2), np.clip(fold(y + warp[1] / 680, h), 1, h - 2))
    c *= 1 + (q - 1) * amount


def cloth(p, x, y, tint, seed, grain=0.05, dirt=0.35):
    c = np.tile(np.asarray(tint, float), (len(p), 1))
    c *= (1 + 0.32 * rough(p, 9, seed) + 0.12 * noise(p, 70, seed))[:, None]
    c *= (1 + grain * np.sin((x + y) * 900) * np.sin((x - y) * 900))[:, None]
    mix(c, np.asarray(tint) * 1.35 + 0.03, smooth(0.10, 0.45, rough(p, 14, seed + 2)) * 0.40)
    mix(c, [0.20, 0.10, 0.07], smooth(0.12, 0.42, rough(p, 8, seed + 3)) * dirt)
    return c


def hide(p, tint, seed, wear=0.45):
    """Old leather or painted steel: mottled, scuffed light where it rubs, rust in the scratches."""
    c = np.tile(np.asarray(tint, float), (len(p), 1))
    c *= (1 + 0.32 * rough(p, 14, seed) + 0.12 * noise(p, 85, seed))[:, None]
    mix(c, np.asarray(tint) * 1.35 + 0.04, smooth(0.12, 0.45, rough(p, 20, seed + 2)) * wear)
    mix(c, [0.34, 0.15, 0.10], smooth(0.16, 0.34, rough(p, 22, seed + 3)) * 0.6)
    mix(c, np.asarray(tint) * 0.5, line(rough(p, 24, seed + 4), 0.05) * smooth(0.0, 0.3, noise(p, 7, seed + 5)) * 0.4)
    return c


def dead_skin(q, seed):
    c = np.tile([0.44, 0.455, 0.345], (len(q), 1)) * (1 + 0.24 * rough(q, 14, seed) + 0.10 * noise(q, 110, seed + 1))[:, None]
    mix(c, [0.27, 0.29, 0.19], smooth(0.05, 0.4, rough(q, 9, seed + 2)) * 0.6)
    mix(c, [0.42, 0.13, 0.10], smooth(0.14, 0.36, rough(q, 13, seed + 3)) * 0.65)
    mix(c, [0.22, 0.13, 0.09], smooth(0.36, 0.40, noise(q, 80, seed + 4)) * 0.5)
    return c


def torn(c, q, seed, at=0.30, deep=None):
    """Holes with a pale frayed rim through which dead skin shows."""
    hole = rough(q, 7, seed) + 0.22 * noise(q, 38, seed + 1) * 0.5 - at
    under = dead_skin(q, seed + 2) if deep is None else deep
    c += (under - c) * smooth(0.0, 0.015, hole)[:, None]
    mix(c, [0.10, 0.03, 0.03], smooth(0.09, 0.0, hole) * (hole > 0) * 0.75)
    mix(c, [0.30, 0.035, 0.03], smooth(-0.13, -0.01, hole + 0.10 * noise(q, 90, seed + 6)) * (hole <= 0) * 0.65)


def digits(z, y, word="86"):
    """Block numerals in a box of width 1 and height 1: how deep inside a stroke (0 outside)."""
    board = np.zeros((220, 300), np.uint8)
    strokes = {"8": [[(20, 25), (110, 25)], [(20, 110), (110, 110)], [(20, 195), (110, 195)], [(20, 25), (20, 195)], [(110, 25), (110, 195)]], "6": [[(20, 25), (110, 25)], [(20, 110), (110, 110)], [(20, 195), (110, 195)], [(20, 25), (20, 195)], [(110, 110), (110, 195)]]}
    for i, letter in enumerate(word):
        for a, b in strokes[letter]:
            cv2.line(board, (a[0] + 10 + i * 150, a[1]), (b[0] + 10 + i * 150, b[1]), 255, 30)
    soft = cv2.GaussianBlur(board, (0, 0), 2.5).astype(float) / 255
    return sample(soft[:, :, None], np.clip(z, 0, 1) * 299, np.clip(1 - y, 0, 1) * 219)[:, 0]


def under(s):
    """Every piece painted all round in its own coordinates."""
    p, k, (x, y), (across, along) = s.p, s.kind, s.metres.T, s.grid.T
    c = np.zeros((len(p), 3))
    side = s.side

    def on(names, paint):
        m = np.isin(k, names)
        if m.any():
            c[m] = paint(p[m], x[m], y[m], m)

    def mesh(q, x, y, seed, tint=RED):
        """Knitted jersey cloth: rows of small dark holes."""
        c = cloth(q, x, y, tint, seed)
        mix(c, np.asarray(tint) * 0.35, smooth(0.55, 0.95, np.cos(x * 780) * np.cos(y * 780)) * 0.45)
        worn(c, "red", x, y, 0.75)
        return c

    def number(c, q, z, h, seed):
        ink = digits(z, h) * ((z > 0) & (z < 1) & (h > 0) & (h < 1))
        wear = smooth(0.26, 0.06, rough(q, 16, seed))
        mix(c, [0.12, 0.03, 0.03], smooth(0.12, 0.45, ink) * 0.7)
        mix(c, BONE, smooth(0.55, 0.75, ink) * (0.12 + 0.76 * wear))

    def jersey(q, x, y, m):
        h, z, rear = q[:, 1], q[:, 2] - body.MIDDLE, q[:, 0] < -0.26
        c = mesh(q, x, y, 1)
        crease(c, np.sin(h * 38 + 5 * np.sin(z * 14 + 1) + 8 * noise(q, 6, 2)), 0.24, 0.12)
        turn = np.arctan2(z, q[:, 0] + 0.26)
        # The yoke seam with its torn zigzag runs all round, a striped panel under the number.
        yoke = h - 1.235 - 0.008 * np.sin(turn * 26)
        mix(c, [0.05, 0.03, 0.03], line(yoke, 0.011) * 0.9)
        mix(c, [0.62, 0.50, 0.40], line(abs(yoke) - 0.013, 0.004) * (np.sin(turn * 190) > -0.2) * 0.75)
        thread(c, np.where(abs(z) > 0.24, q[:, 0] + 0.27, 1), h)
        number(c, q, np.where(rear, z / 0.40 + 0.5, -1), (h - 0.915) / 0.235, 3)
        number(c, q, np.where(q[:, 0] > -0.2, -z / 0.36 + 0.5, -1), (h - 0.908) / 0.215, 4)
        # His name plate between the shoulders, half torn off.
        plate = np.maximum(abs(z) / 0.17, abs(h - 1.195) / 0.026)
        mix(c, BONE, rear * smooth(1.0, 0.94, plate) * smooth(0.28, 0.14, rough(q, 15, 6)) * 0.85)
        mix(c, [0.40, 0.09, 0.08], rear * smooth(1.0, 0.94, plate) * (abs((z / 0.034 + 0.5) % 1 - 0.5) < 0.27) * (abs(h - 1.195) < 0.016) * 0.8)
        torn(c, q, 7, 0.47)
        mix(c, [0.26, 0.02, 0.02], smooth(0.16, 0.36, rough(q, 10, 9)) * 0.55)
        thread(c, h - 0.905, x)
        return c * (1 - 0.6 * smooth(0.90, 0.99, along[m]) - 0.45 * smooth(0.07, 0.0, along[m]))[:, None]

    on(("jersey",), jersey)
    on(("collar",), lambda q, x, y, m: hide(q, (0.42, 0.08, 0.07), 12, 0.3))

    def pad(q, x, y, m):
        c = mesh(q, x, y, 21)
        t = along[m]
        crease(c, np.sin(t * 34 + 3 * np.sin(across[m] * 12.6) + 6 * noise(q, 6, 22)) * smooth(0.40, 0.60, t), 0.34, 0.15)
        crease(c, np.sin(across[m] * 44 + 5 * noise(q, 5, 23)) * smooth(0.55, 0.30, t), 0.16, 0.08)
        # His number on the outside of the sleeve, half torn away.
        across_him = (q[:, 0] + 0.300) * side[m] / 0.20 + 0.5
        up = (q[:, 1] - 1.375) / 0.150
        out = (abs(q[:, 2] - body.MIDDLE) > 0.30) & (across_him > 0) & (across_him < 1) & (up > 0) & (up < 1)
        ink = digits(across_him, up) * out
        mix(c, [0.14, 0.06, 0.05], smooth(0.12, 0.45, ink) * 0.7)
        mix(c, BONE, smooth(0.55, 0.75, ink) * (0.10 + 0.85 * smooth(0.24, 0.10, rough(q, 17, 25))))
        thread(c, (t - 0.60) * 0.6, x)
        thread(c, (t - 0.80) * 0.6, x)
        torn(c, q, 27, 0.47)
        mix(c, [0.26, 0.02, 0.02], smooth(0.14, 0.36, rough(q, 9, 29)) * 0.55)
        mix(c, [0.55, 0.30, 0.24], smooth(0.845, 0.875, t) * (0.4 + 0.4 * np.sin(across[m] * 420)))
        return c * (1 - 0.72 * smooth(0.90, 0.95, t))[:, None]

    on(("pad",), pad)

    def arm(q, x, y, m):
        c = dead_skin(q, 31)
        hole = rough(q, 11, 34) - 0.12
        mix(c, [0.20, 0.10, 0.07], smooth(-0.07, 0.0, hole) * 0.6)
        mix(c, [0.44, 0.06, 0.05], smooth(0.0, 0.04, hole) * 0.85)
        mix(c, [0.22, 0.02, 0.02], smooth(0.05, 0.14, hole) * 0.8)
        mix(c, [0.24, 0.24, 0.16], line(rough(q, 15, 35), 0.04) * 0.5)
        c *= [0.92, 0.92, 0.88]
        return c * (1 - 0.6 * smooth(0.30, 0.05, along[m]))[:, None]

    on(("arm",), arm)
    on(("band",), lambda q, x, y, m: cloth(q, x, y, (0.64, 0.60, 0.52), 41) * (0.80 + 0.20 * np.sin(across[m] * 420))[:, None])

    def glove(q, x, y, m):
        """Red leather in padded segments, scraped through to grey-green at the knuckles."""
        finger, t = k[m] == "finger", along[m]
        c = hide(q, GLOVE, 51, 0.45)
        worn(c, "red", x, y, 0.8)
        for at in (0.30, 0.56, 0.80):
            mix(c, [0.09, 0.02, 0.02], finger * line(t - at + 0.03 * noise(q, 40, 52), 0.016) * 0.6)
            mix(c, [0.62, 0.22, 0.20], finger * line(t - at - 0.045, 0.034) * 0.25)
        mix(c, [0.10, 0.03, 0.03], finger * smooth(0.90, 1.0, np.cos((across[m] - 0.02) * 4 * np.pi)) * 0.35)
        scuff = rough(q, 24, 53) - 0.21
        mix(c, [0.38, 0.39, 0.30], smooth(0.0, 0.04, scuff) * 0.75)
        mix(c, [0.10, 0.03, 0.03], line(scuff, 0.018) * 0.6)
        beside, back = np.zeros(len(q)), np.zeros(len(q))
        for one in (-1, 1):
            u = side[m] == one
            _, palm, thumb = body.frame(one)
            beside[u] = (q[u] - body.base(one)) @ thumb / body.BIG
            back[u] = -s.n[m][u] @ palm
        back = smooth(0.2, 0.6, back) * ~finger
        for at in (0.0245, 0.0, -0.0245):
            mix(c, [0.10, 0.02, 0.02], line(beside - at, 0.0035) * back * smooth(0.35, 0.55, t) * 0.8)
        thread(c, np.where(finger, 1, (t - 0.34) * 0.2), x)
        return c * (1 - 0.35 * smooth(0.12, 0.0, t))[:, None]

    on(("hand", "finger"), glove)

    def trousers(q, x, y, m):
        h, a = q[:, 1], across[m]
        c = cloth(q, x, h, CANVAS, 61, 0.07, 0.30)
        worn(c, "canvas", x, h, 0.45)
        crease(c, np.sin(h * 62 + 2.4 * np.sin(a * 12.6 + 1) + 8 * noise(q, 5, 62)) * smooth(0.62, 0.46, h), 0.30, 0.10)
        crease(c, np.sin(h * 26 + a * 9 + 5 * noise(q, 5, 63)), 0.18, 0.08)
        thread(c, np.where(abs(a - 0.25) < 0.12, (a - 0.25) * 0.9, 1), y, dark=(0.26, 0.17, 0.13), light=(0.80, 0.74, 0.66))
        rear = q[:, 0] < -0.36
        thread(c, np.where(rear & (h > 0.7), q[:, 2] - body.MIDDLE, 1), h, dark=(0.26, 0.17, 0.13), light=(0.80, 0.74, 0.66))
        # A red stripe down the outside, worn through; dried blood; holes over dead skin.
        out = np.where(k[m] == "leg", line((a - np.where(side[m] > 0, 0.75, 0.25)) * 0.9, 0.055), 0)
        mix(c, RED, out * smooth(0.30, 0.12, rough(q, 15, 64)) * 0.85)
        torn(c, q, 65, 0.33)
        # Blood in the weave: dense in a few stains, spattered everywhere.
        mix(c, [0.36, 0.07, 0.06], smooth(0.12, 0.62, rough(q, 9, 67) + 0.55 * noise(q, 60, 68) + 0.35 * noise(q, 140, 70)) * 0.75)
        mix(c, [0.33, 0.06, 0.05], smooth(0.42, 0.52, rough(q, 42, 74)) * 0.8)
        mix(c, [0.34, 0.24, 0.17], smooth(0.10, 0.36, rough(q, 7, 69)) * 0.35)
        # Under each leg the seat is one open wound: only seen once that leg is gone.
        for one, rows in body.LEG.items():
            wide = np.linalg.norm((q - [rows[2, 1] - 0.02, 0.765, rows[2, 3] + 0.05 * one]) * [0.85, 1, 0.7], axis=1) + 0.012 * noise(q, 40, 75)
            sore = (k[m] == "seat") * smooth(0.112, 0.100, wide)
            mix(c, np.array([0.40, 0.03, 0.035]), sore * 0.97)
            mix(c, [0.72, 0.40, 0.27], sore * line(wide - 0.088, 0.010) * 0.7)
            mix(c, [0.20, 0.01, 0.015], sore * smooth(0.1, 0.5, rough(q, 40, 76)))
        return c * np.where(k[m] == "leg", 1 - 0.55 * smooth(0.94, 1.0, along[m]), 1)[:, None]

    on(("leg", "seat"), trousers)

    def sock(q, x, y, m):
        c = cloth(q, x, y, SOCK, 71, 0.12)
        crease(c, np.sin(q[:, 1] * 150 + 3 * noise(q, 8, 72)), 0.30, 0.12)
        mix(c, [0.46, 0.34, 0.28], smooth(0.18, 0.40, rough(q, 14, 73)) * 0.45)
        return c

    on(("sock",), sock)

    def boot(q, x, y, m):
        c = hide(q, HIDE, 81, 0.6)
        worn(c, "hide", x, y, 0.55)
        h, ahead = q[:, 1], np.zeros(len(q))
        for one, (centre, splay) in body.FOOT.items():
            u = side[m] == one
            d = q[u] - centre
            ahead[u] = d[:, 0] * np.cos(splay) + d[:, 2] * np.sin(splay)
        # Red panels at the quarters, a heel patch, the seam of the toe cap.
        panel = smooth(-0.075, -0.065, ahead - 0.22 * (h - 0.15)) * smooth(0.165, 0.155, ahead + 0.35 * (h - 0.12))
        c += (hide(q, (0.33, 0.085, 0.075), 82, 0.5) - c) * (panel * (1 - 0.7 * smooth(0.18, 0.3, rough(q, 15, 83))))[:, None]
        for seam in (ahead - 0.22 * (h - 0.15) + 0.070, ahead + 0.35 * (h - 0.12) - 0.160):
            thread(c, seam, h, dark=(0.14, 0.07, 0.05), light=(0.70, 0.58, 0.48))
        thread(c, h - 0.232, x, dark=(0.14, 0.07, 0.05), light=(0.70, 0.58, 0.48))
        crease(c, np.sin(h * 100 + 6 * noise(q, 9, 84)) * smooth(0.15, 0.19, h), 0.28, 0.12)
        mix(c, [0.36, 0.05, 0.04], smooth(0.20, 0.34, rough(q, 17, 85)) * 0.6)
        mix(c, [0.25, 0.15, 0.10], smooth(0.10, 0.055, h) * 0.55)
        return c * (1 - 0.70 * smooth(0.86, 0.92, along[m]))[:, None]

    on(("boot",), boot)
    on(("tongue",), lambda q, x, y, m: hide(q, (0.57, 0.47, 0.40), 86, 0.6))
    on(("sole",), lambda q, x, y, m: hide(q, (0.36, 0.23, 0.16), 87, 0.4) * (0.50 + 0.50 * smooth(0.0, 0.03, q[:, 1]))[:, None])
    on(("lace",), lambda q, x, y, m: cloth(q, x, y, (0.42, 0.30, 0.23), 88))

    def dome(q, x, y, m):
        u = body.upright(q)
        c = hide(q, SHELL, 91, 0.3)
        worn(c, "shell", x, y, 0.7)
        # Two red stripes over the crown.
        d = abs(u[:, 2]) - 0.036
        chip = smooth(0.30, 0.18, rough(q, 15, 92))
        mix(c, [0.10, 0.03, 0.03], line(abs(d) - 0.018, 0.003) * 0.4)
        c += (hide(q, (0.56, 0.095, 0.085), 93, 0.3) - c) * (smooth(0.0185, 0.0165, abs(d)) * (0.35 + 0.65 * chip))[:, None]
        mix(c, [0.30, 0.19, 0.12], smooth(0.10, 0.32, rough(q, 9, 94)) * 0.45)
        mix(c, [0.40, 0.47, 0.60], smooth(0.24, 0.34, rough(q, 13, 95)) * 0.5)
        # A dent knocked through behind each temple.
        hole = np.hypot((u[:, 0] + 0.10) / 0.035, (u[:, 1] - 0.36 - 0.08 * np.sign(u[:, 2])) / 0.022) + 0.3 * noise(q, 30, 96) + 9.0 * (abs(u[:, 2]) < 0.1)
        hole += 0.8 * noise(q, 60, 97)
        mix(c, [0.42, 0.24, 0.16], smooth(1.9, 1.1, hole) * 0.7)
        mix(c, [0.24, 0.10, 0.07], smooth(1.0, 0.6, hole) * 0.8)
        return c * (1 - 0.8 * smooth(0.17, 0.12, along[m]))[:, None]

    on(("dome",), dome)

    def steel(q, x, y, m):
        """Pale olive enamel over steel, chipped to rust and blood; its round lit side painted in."""
        c = hide(q, (0.47, 0.47, 0.345), 101, 0.4)
        mix(c, [0.44, 0.10, 0.07], smooth(0.24, 0.32, rough(q, 38, 102)) * 0.85)
        lit = s.n[m][:, 1] * 0.7 + s.n[m][:, 0] * 0.5
        return c * (0.55 + 0.55 * smooth(-0.7, 0.8, lit))[:, None]

    on(("cage", "clip"), steel)

    def hair(q, x, y, m):
        lock, t = k[m] == "lock", along[m]
        around = np.where(lock, across[m] * 11, x * 30)
        strand = np.clip(2.6 * rough(np.column_stack([around + 0.8 * np.sin(t * 5), t * 1.3, s.number[m] * 3.7]), 1.0, 121), -1, 1)
        c = np.tile([0.25, 0.165, 0.11], (m.sum(), 1))
        mix(c, [0.50, 0.34, 0.21], smooth(0.0, 0.8, strand) * 0.85)
        c *= np.where(lock, 0.85 + 0.55 * smooth(0.1, 0.9, t), 1)[:, None]
        mix(c, [0.10, 0.06, 0.04], smooth(0.0, -0.9, strand) * 0.7)
        fine = np.sin(around * 14 + 3 * np.sin(t * 4 + s.number[m]) + 5 * strand)
        mix(c, [0.09, 0.05, 0.035], smooth(0.35, 0.95, fine) * 0.55)
        return c * np.where(lock, 0.80 + 0.35 * ((s.number[m] * 0.618) % 1), 0.55)[:, None]

    on(("lock", "scalp"), hair)
    on(("head", "neck"), lambda q, x, y, m: dead_skin(q * 1.4, 131) * np.where(k[m] == "neck", 0.42 + 0.36 * smooth(1.32, 1.42, q[:, 1]), 1)[:, None] * np.where(k[m] == "neck", 1 + 0.30 * np.sin(across[m] * 62 + 2 * noise(q, 9, 133)), 1)[:, None])
    # Shade where cloth and limbs lie close: under the arms, on the nape, between the thighs.
    away = np.linalg.norm((p - [-0.24, 1.10, 0]) * [1, 0.7, 0] + np.column_stack([np.zeros(len(p)), 0.7 * (p[:, 1] - 1.10), abs(p[:, 2] - body.MIDDLE) - 0.36]), axis=1)
    pit = np.isin(k, ("jersey", "pad", "arm")) * smooth(0.22, 0.05, away)
    crotch = np.isin(k, ("leg", "seat")) * smooth(0.13, 0.03, abs(p[:, 2] - body.MIDDLE)) * smooth(0.90, 0.80, p[:, 1])
    nape = np.where(k == "pad", 0.25, 1) * np.isin(k, ("jersey", "pad", "collar")) * smooth(0.36, 0.22, np.linalg.norm(p - [-0.22, 1.47, -0.02], axis=1))
    c *= (1 - 0.50 * np.maximum.reduce([pit, crotch, nape]))[:, None]
    m = k == "stub"
    q = np.array([0.30, 0.014, 0.018]) * (1 + 1.3 * rough(p[m], 34, 181))[:, None]
    # Torn muscle, a rim of fat and skin, a splintered bone off the middle.
    mix(q, [0.50, 0.07, 0.06], smooth(0.05, 0.35, rough(p[m], 60, 183)) * 0.7)
    ragged = along[m] + 0.34 * noise(p[m], 30, 184) + 0.12 * noise(p[m], 80, 185)
    mix(q, [0.62, 0.40, 0.26], line(ragged - 0.42, 0.08) * 0.7)
    mix(q, [0.74, 0.62, 0.48], smooth(0.84, 0.88, ragged) * 0.9)
    mix(q, [0.20, 0.02, 0.02], smooth(0.95, 0.98, ragged) * 0.8)
    c[m] = q
    return c


def features(s, c):
    """What the game animates on the face: sockets under the burning eyes. The scream itself is the picture's."""
    m = s.kind == "head"
    u, q = body.upright(s.p[m]), c[m]
    z, h, front = abs(u[:, 2]), u[:, 1], u[:, 0] > 0.02
    slant = h - EYE[0] - 0.16 * (z - EYE[1])
    ball = np.hypot((z - EYE[1]) / 0.0265, slant / 0.0145)
    mix(q, [0.13, 0.04, 0.035], smooth(1.50, 1.05, ball) * front * 0.75)
    mix(q, [0.98, 0.09, 0.05], smooth(1.0, 0.82, ball) * front)
    mix(q, [1.0, 0.42, 0.28], smooth(0.62, 0.15, ball) * front)
    # By day his skin is grey-green, not lit red by his own eyes; the raw mouth stays.
    skin = 1 - smooth(1.45, 1.10, body.mouth(u[:, 2] / MOUTH[1], (h - MOUTH[0]) / MOUTH[2])) * front
    skin = skin * np.where(front, smooth(1.0, 1.4, ball), 1)
    day = np.column_stack([np.minimum(q[:, 0], q[:, 1] * 1.05 + 0.03), q[:, 1], np.minimum(q[:, 2], q[:, 1] * 0.90)]) * [1.15, 1.35, 1.17]
    q += (day - q) * skin[:, None]
    # In the shade of the shell.
    q *= (1 - 0.35 * smooth(0.236, 0.275, h))[:, None]
    c[m] = q


def project(s, view):
    """The picture over the paint underneath, matched to each other piece kind by piece kind."""
    base = under(s)
    (own, a), (twin, b) = view.own, view.twin
    fixed = np.isin(s.kind, ("stub", "neck", "finger", "lock", "cage", "clip", "lace", "band"))
    a, b = np.where(fixed, 0, a), np.where(fixed | np.isin(s.kind, ("hand", "band")), 0, b)
    # The turned-away half of the face is stretched: his near half serves both sides.
    m = s.kind == "head"
    u = body.upright(s.p)
    lips = m & (u[:, 0] > 0) & (body.mouth(u[:, 2] / MOUTH[1], (u[:, 1] - MOUTH[0]) / MOUTH[2]) < 1.35)
    a = np.where(m & ~lips & (u[:, 2] < 0), a * smooth(-0.050, 0.0, u[:, 2]), a)
    a = np.where(lips, np.maximum(a, 0.98), a)
    # The picture's hand hides half the number on his belly: that one is painted, and the panel above it is not mirrored.
    belly, z = (s.kind == "jersey") & (s.p[:, 0] > -0.2), abs(s.p[:, 2] - body.MIDDLE)
    clear = np.where(belly, 1 - smooth(0.215, 0.195, z) * smooth(1.150, 1.138, s.p[:, 1]) * smooth(0.868, 0.878, s.p[:, 1]), 1)
    a, b = a * clear, b * clear * np.where(belly & (s.p[:, 1] < 1.24), smooth(0.18, 0.26, z), 1)
    # The folds under his knees turn to the light when he squats: there the picture's dusk would be a stain.
    dim = np.where(s.kind == "leg", 1 - 0.75 * smooth(0.60, 0.74, s.grid[:, 1]), 1)
    a, b = a * dim, b * dim
    share = b * (1 - a)
    seen = a + share
    shown = (own * a[:, None] + twin * share[:, None]) / np.maximum(seen, 1e-6)[:, None]
    for names in [("leg", "seat"), ("head",), ("jersey", "pad", "collar"), ("hand", "finger"), *((k,) for k in ("arm", "band", "sock", "boot", "sole", "tongue", "dome"))]:
        m, kind = np.isin(s.kind, names), names[0]
        good = m & (seen > 0.7)
        if good.sum() < 200:
            continue
        gain = np.median(shown[good], 0) / np.maximum(np.median(base[good], 0), 0.02)
        print(kind, int(good.sum()), gain.round(2))
        # Cloth takes the picture's brightness only: its pale numbers must not turn green.
        base[m] *= np.clip(gain, 0.6, 1.6) if kind == "head" else np.clip(np.median(shown[good]) / np.median(base[good]), 0.66 if kind == "leg" else 0.80, 1.12)
    return base + (shown - base) * smooth(0.05, 0.75, seen)[:, None]


def finish(c, kind):
    """The game's flat midday light eats contrast and colour."""
    c = np.clip(c, 0, 1)
    grey = (c @ [0.3, 0.59, 0.11])[:, None]
    return np.clip(((grey + (c - grey) * 1.18) * 1.02 - 0.34) * 1.12 + 0.34, 0, 1)


def take_over(s, source, lod):
    """Coarse surfaces sit off LOD0's: hand them its finished colour. The face is laid flat onto its planes."""
    pool_kind = source["k"]
    for names in GROUPS:
        rows, pool = np.isin(s.kind, names), np.isin(pool_kind, names)
        if rows.any():
            _, pick = cKDTree(np.c_[source["p"][pool], source["n"][pool] * 0.03]).query(np.c_[s.p[rows], s.n[rows] * 0.03], k=5 if lod == 1 else 10)
            s.colour[rows] = source["c"][pool][pick].mean(1)
    m = s.kind == "head"
    u, w = body.upright(s.p[m]), body.upright(source["p"])
    pool = pool_kind == "head"
    flat = lambda q: np.column_stack([np.arctan2(q[:, 2], q[:, 0] + 0.05) * 0.16, q[:, 1]])
    _, pick = cKDTree(flat(w[pool])).query(flat(u), k=4)
    q = source["c"][pool][pick].mean(1)
    s.colour[m] = q
    s.colour[s.kind == "stub"] = [0.45, 0.05, 0.05]


def surface(lod):
    size = SIZE[lod]
    sculpted = body.sculpt(lod)
    points, faces, uv, _, _, _, number = sculpted
    uv = np.column_stack([uv[:, 0], 1 - uv[:, 1]])[faces]
    s = kit.Spot(sculpted, uv, size)
    _, s.face, s.bary = kit.texels(faces, uv, size)
    middle = np.bincount(number, points[:, 2]) / np.bincount(number)
    s.side = np.where(middle > 0, 1, -1)[s.number]
    saved = CACHE / "inf.armored-football.paint.npz"
    if lod == 0:
        c = project(s, View(sculpted, s))
        features(s, c)
        s.colour = finish(c, s.kind)
        # What only shows inside a hem or a collar is no outside to a coarser body.
        along = s.grid[:, 1]
        kind = np.where(((s.kind == "pad") & (along > 0.88)) | ((s.kind == "dome") & (along < 0.18)) | ((s.kind == "boot") & (along > 0.86)) | ((s.kind == "jersey") & ((along < 0.06) | (along > 0.95))), "lining", s.kind)
        np.savez(saved, p=s.p[::2], n=s.n[::2], c=s.colour[::2], k=kind[::2])
    else:
        take_over(s, np.load(saved), lod)
    texture = np.zeros((size, size, 3))
    texture[s.used] = s.colour
    texture = texture[tuple(distance_transform_edt(~s.used, return_distances=False, return_indices=True))]
    if lod == 0:
        texture = np.clip(texture + 0.35 * (texture - gaussian_filter(texture, (1.6, 1.6, 0))), 0, 1)
    return body.swell(sculpted), uv, texture


def paint(state):
    """Called by tools/blender/figures/surface_transfer.py per LOD, LOD0 first."""
    lod = int(str(state["atlas"]).split(".lod")[-1][0])
    (points, faces, _, weights, names, _, _), uv, texture = sculpted = surface(lod)
    size = len(texture)
    rgb = np.zeros((len(points), 3))
    rgb[faces.ravel()] = sample(texture, uv[:, :, 0].ravel() * size - 0.5, (1 - uv[:, :, 1].ravel()) * size - 0.5)
    (CACHE / f"inf.armored-football.finish.lod{lod}.json").write_text(json.dumps(dict(normals=kit.shading(sculpted[0]).tolist())))
    order = np.argsort(-weights, axis=1)[:, :4]
    top = np.take_along_axis(weights, order, 1)
    state.update(points=points, faces=faces, uv=uv, texture=texture, rgb=rgb, indices=order, weights=top / top.sum(1, keepdims=True))
    return state
