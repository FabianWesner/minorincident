"""Surface of the infected riot cop: the body of sculpt.py and an atlas that carries his target picture.

paint/view.npz holds the workbench camera and the joints' moves of the frame the picture shows. Every texel is posed,
seen through that camera and takes the picture's colour there, or its mirror twin's when it is hidden. MARKS nudge the
picture onto the sculpt. What neither side shows is painted garment by garment in the colours measured beside it.
LOD1 and LOD2 take over LOD0's finished surface. Called by tools/blender/figures/surface_transfer.py per LOD, LOD0
first. The paint tools are those of the infected nurse.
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
W, H = 1056, 1489
EYE, MOUTH = body.EYE, body.MOUTH
HEADWEAR = ("dome", "ridge", "plate", "peak", "band")
GROUPS = [("vest", "pad", "tab", "pouch", "belt", "case", "seat"), ("sleeve", "torn"), ("leg", "strap", "metal", "seat"), ("bag",), ("knee",), ("hand", "finger"), ("boot", "sole", "lace"), ("dome", "ridge", "plate"), ("peak",), ("band",), ("scalp", "lock"), ("neck",)]
# What the coarsest body leaves out it wears as paint.
MERGED = {"leg": ("leg", "strap", "metal", "knee"), "scalp": ("lock",)}
# Where the sculpt lies in the frame, and where the picture has that spot.
MARKS = {
    "head": [
        ((472, 101), (470, 100)), ((312, 217), (327, 220)), ((623, 225), (628, 232)), ((534, 225), (549, 233)), ((668, 254), (663, 272)), ((336, 286), (371, 291)), ((498, 299), (515, 313)), ((488, 255), (510, 259)),
        ((281, 221), (303, 224)), ((352, 282), (370, 287)), ((364, 355), (362, 338)), ((299, 364), (302, 334)), ((451, 144), (482, 145)), ((491, 231), (519, 250)), ((564, 218), (575, 245)), ((475, 100), (508, 106)),
        ((396, 112), (412, 112)), ((498, 396), (503, 385)), ((604, 369), (615, 368)), ((412, 411), (418, 400)), ((640, 416), (648, 420)), ((622, 306), (648, 310)), ((393, 440), (395, 425)),
    ],
    "face": [
        ((479, 372), (503, 385)), ((586, 354), (615, 368)), ((485, 359), (503, 370)), ((485, 386), (503, 400)), ((451, 372), (470, 383)), ((512, 373), (537, 390)), ((565, 402), (577, 407)), ((562, 422), (570, 432)),
        ((571, 490), (560, 491)), ((509, 467), (514, 474)), ((610, 448), (606, 452)), ((568, 535), (556, 538)), ((491, 331), (495, 348)), ((590, 312), (622, 335)), ((544, 331), (566, 345)), ((436, 458), (440, 455)),
        ((415, 405), (428, 390)), ((460, 505), (478, 508)), ((626, 473), (604, 498)), ((631, 367), (650, 385)),
    ],
    "torso": [
        ((545, 569), (540, 573)), ((450, 601), (435, 590)), ((411, 695), (413, 655)), ((510, 687), (505, 655)), ((517, 778), (480, 755)), ((406, 785), (386, 752)), ((626, 630), (592, 622)), ((680, 615), (660, 612)),
        ((579, 727), (551, 731)), ((645, 700), (612, 718)), ((406, 785), (405, 770)), ((498, 768), (480, 755)), ((500, 820), (482, 828)), ((417, 832), (408, 836)), ((276, 778), (300, 768)), ((352, 784), (379, 774)),
        ((353, 832), (376, 833)), ((282, 837), (318, 830)), ((524, 759), (502, 744)), ((605, 728), (570, 740)), ((605, 801), (576, 820)), ((530, 813), (506, 826)), ((612, 717), (582, 716)), ((645, 708), (616, 710)),
        ((639, 775), (613, 778)), ((678, 595), (658, 585)), ((335, 611), (320, 560)), ((334, 706), (325, 690)), ((450, 915), (447, 885)),
    ],
    "pad": [
        ((215, 495), (214, 440)), ((282, 415), (275, 394)), ((357, 392), (338, 392)), ((311, 563), (338, 513)), ((385, 646), (408, 597)), ((452, 631), (438, 578)), ((426, 554), (390, 490)), ((692, 465), (689, 440)),
        ((690, 569), (658, 548)), ((640, 560), (643, 540)), ((462, 575), (420, 548)), ((631, 535), (631, 512)),
    ],
    "armR": [
        ((113, 630), (104, 588)), ((230, 635), (232, 624)), ((330, 700), (312, 655)), ((235, 485), (235, 478)), ((330, 575), (332, 540)), ((165, 520), (165, 505)), ((120, 720), (110, 690)), ((200, 850), (192, 842)),
        ((305, 800), (285, 808)), ((140, 800), (125, 790)), ((325, 755), (312, 762)), ((278, 768), (263, 748)), ((228, 788), (236, 775)), ((176, 782), (195, 812)), ((200, 712), (192, 742)), ((255, 690), (245, 694)),
        ((300, 690), (285, 705)),
    ],
    "armL": [
        ((797, 480), (746, 488)), ((782, 520), (745, 520)), ((695, 595), (668, 566)), ((690, 397), (680, 405)), ((845, 575), (800, 565)), ((810, 735), (810, 714)), ((720, 720), (735, 690)), ((672, 600), (662, 610)),
        ((905, 607), (850, 612)), ((1012, 705), (950, 690)), ((990, 660), (938, 630)), ((872, 752), (818, 698)), ((860, 650), (802, 655)), ((935, 748), (903, 688)), ((960, 750), (922, 696)), ((988, 738), (936, 734)),
        ((930, 622), (890, 614)),
    ],
    "legR": [
        ((182, 855), (190, 868)), ((235, 862), (258, 846)), ((278, 872), (299, 850)), ((254, 994), (264, 998)), ((264, 966), (303, 984)), ((190, 960), (196, 984)), ((350, 908), (375, 918)), ((436, 881), (436, 932)),
        ((273, 912), (307, 908)), ((371, 982), (370, 992)), ((304, 1050), (308, 1060)), ((416, 1055), (426, 1056)), ((362, 1147), (365, 1126)), ((201, 1132), (190, 1070)), ((293, 1192), (290, 1153)), ((174, 1094), (176, 1130)),
        ((178, 1230), (180, 1230)), ((173, 1320), (167, 1300)), ((330, 1300), (313, 1290)), ((172, 1362), (162, 1346)), ((330, 1362), (319, 1346)), ((250, 1398), (240, 1383)), ((300, 1192), (300, 1180)), ((250, 1255), (252, 1262)),
    ],
    "legL": [
        ((615, 870), (598, 885)), ((590, 887), (553, 892)), ((490, 864), (500, 906)), ((650, 830), (625, 850)), ((640, 908), (628, 945)), ((539, 974), (545, 964)), ((462, 1029), (485, 1022)), ((599, 1023), (600, 1030)),
        ((518, 1096), (540, 1098)), ((618, 1049), (600, 1080)), ((526, 1179), (520, 1143)), ((609, 1148), (585, 1122)), ((429, 1114), (406, 1145)), ((422, 1205), (414, 1220)), ((638, 1290), (638, 1290)), ((412, 1330), (400, 1320)),
        ((645, 1350), (650, 1350)), ((555, 1400), (560, 1386)), ((480, 1380), (480, 1364)), ((577, 1195), (588, 1215)), ((540, 1290), (550, 1285)),
    ],
}
HANDS = [[(140, 740), (200, 680), (290, 678), (330, 760), (255, 805), (232, 850), (165, 845)], [(785, 650), (865, 605), (945, 608), (968, 690), (935, 748), (810, 710)]]
FAMILY = {**dict.fromkeys(("head", "eye"), "face"), **dict.fromkeys((*HEADWEAR, "lock", "scalp"), "head"), **dict.fromkeys(("pad", "tab"), "pad"), **dict.fromkeys(("sleeve", "torn", "hand", "finger"), "arm"), **dict.fromkeys(("leg", "knee", "strap", "metal", "bag", "boot", "sole", "lace"), "leg")}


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
    """The target with the figure's edge colours run out over the background."""
    image = np.asarray(Image.open(HERE / "paint/target.webp").convert("RGB")).copy()
    mask = np.zeros(image.shape[:2], np.uint8)
    cv2.setRNGSeed(1)
    cv2.grabCut(image, mask, (90, 90, 880, 1305), np.zeros((1, 65)), np.zeros((1, 65)), 6, cv2.GC_INIT_WITH_RECT)
    inside = cv2.erode(((mask == 1) | (mask == 3)).astype(np.uint8), np.ones((9, 9), np.uint8))
    near = distance_transform_edt(inside == 0, return_distances=False, return_indices=True)
    return image[tuple(near)].astype(float) / 255


def twins(sculpted):
    """Each point's place on the piece's mirror image: its other half, or the same piece of the other side."""
    points, _, _, _, names, grid, number = sculpted
    out = np.full((len(points), 3), np.nan)
    source = np.full(len(points), -1)
    pieces = {}
    for k in np.unique(number):
        rows = np.flatnonzero(number == k)
        z = points[rows, 2].mean()
        pieces.setdefault((names[rows[0]], 0 if abs(z) < 0.02 else int(np.sign(z))), []).append(rows)
    for (name, side), many in pieces.items():
        if name in ("pouch", "case", "stub"):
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
        self.matrix, self.eye, self.picture = v["screen"], v["eye"], picture()
        self.faces, self.names = faces, names
        shown = faces[~np.isin(names[faces[:, 0]], ("stub", "lining"))]
        depth = depths(self.screen(self.posed)[shown], W, H)
        self.depth = maximum_filter(depth, 7)
        lit = kit.shading((self.posed, *sculpted[1:]))
        face, bary = s.face, s.bary[:, :, None]
        self.side = np.sign(points[:, 2])
        at = lambda q: (q[faces[face]] * bary).sum(1)
        self.own = self.look(at(self.posed), at(lit), s.kind, np.sign(s.p[:, 2]))
        source = twins(sculpted)
        has = (source[faces[face]] >= 0).all(1)
        twin = np.where(source[:, None] >= 0, self.posed[source], self.posed)
        turned = np.where(source[:, None] >= 0, lit[source], lit)
        colour, sure = self.look(at(twin), at(turned), s.kind, -np.sign(s.p[:, 2]))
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
        sure = np.where(np.isin(kind, ("leg", "seat", "boot", "vest", "pad", "bag")), smooth(0.30, 0.60, facing), smooth(0.20, 0.52, facing)) * (1 - hidden)
        to = q[:, :2].copy()
        family = np.array([FAMILY.get(k, "torso") for k in kind])
        family = np.where(np.isin(family, ("arm", "leg")), np.char.add(family, np.where(side > 0, "R", "L")), family)
        for name in np.unique(family):
            m = family == name
            a, b = (np.array(v, float) for v in zip(*MARKS[name]))
            _, first = np.unique(a, axis=0, return_index=True)
            to[m] += np.clip(RBFInterpolator(a[first], (b - a)[first], kernel="linear", smoothing=2.0)(q[m, :2]), -75, 75)
        c = sample(self.picture, to[:, 0] - 0.5, to[:, 1] - 0.5)
        # The evening's orange edge is light, not paint.
        glow = smooth(0.08, 0.20, c[:, 1] - c[:, 2]) * smooth(0.08, 0.19, c[:, 0] - c[:, 1])
        glow = np.maximum(glow, (kind != "head") * smooth(0.62, 0.75, c[:, 0]) * smooth(0.10, 0.20, c[:, 0] - c[:, 2]) * smooth(0.45, 0.6, c[:, 1]))
        # Denim is never warm: what is, is the sun on his edge. On his boots only a strong orange is.
        glow = np.maximum(glow, np.isin(kind, ("leg", "seat")) * smooth(0.01, 0.07, c[:, 0] - c[:, 2]))
        warm = (c[:, 0] - c[:, 2]) / np.maximum(c[:, 0], 0.05)
        glow = np.maximum(glow, np.isin(kind, ("boot", "sole", "strap", "pad", "knee")) * smooth(0.42, 0.56, warm) * smooth(0.25, 0.40, c[:, 0]))
        # Where the picture's hands hang before the sleeves it shows no sleeve.
        hands = np.zeros((H, W), np.uint8)
        cv2.fillPoly(hands, [np.array(h) for h in HANDS], 1)
        covered = np.isin(kind, ("sleeve", "torn")) & (hands[np.clip(to[:, 1].astype(int), 0, H - 1), np.clip(to[:, 0].astype(int), 0, W - 1)] > 0)
        return tone(c), sure * (1 - glow) * ~covered


# ---------------------------------------------------------------- what the picture does not show


def thread(c, d, along, step=0.011, dark=(0.06, 0.06, 0.08), light=(0.42, 0.42, 0.46)):
    """A seam in heavy cloth: a groove and light stitches."""
    mix(c, dark, line(d, 0.0045) * 0.6)
    mix(c, light, line(d, 0.0022) * (((along / step) % 1) < 0.6) * 0.6)


def cloth(p, x, y, tint, seed, grain=0.05):
    c = np.tile(np.asarray(tint, float), (len(p), 1))
    c *= (1 + 0.30 * rough(p, 11, seed) + 0.10 * noise(p, 80, seed))[:, None]
    c *= (1 + grain * np.sin((x + y) * 1100) * np.sin((x - y) * 1100))[:, None]
    mix(c, np.asarray(tint) * 1.5 + 0.03, smooth(0.10, 0.45, rough(p, 17, seed + 2)) * 0.40)
    mix(c, [0.26, 0.17, 0.12], smooth(0.14, 0.42, rough(p, 9, seed + 3)) * 0.35)
    return c


def hide(p, tint, seed, wear=0.45):
    """Old leather or painted steel: mottled, scuffed light where it rubs, rust in the scratches."""
    c = np.tile(np.asarray(tint, float), (len(p), 1))
    c *= (1 + 0.36 * rough(p, 17, seed) + 0.12 * noise(p, 95, seed))[:, None]
    mix(c, np.asarray(tint) * 1.6 + 0.04, smooth(0.12, 0.45, rough(p, 24, seed + 2)) * wear)
    mix(c, [0.36, 0.21, 0.14], smooth(0.18, 0.36, rough(p, 20, seed + 3)) * 0.55)
    mix(c, np.asarray(tint) * 0.5, line(rough(p, 28, seed + 4), 0.05) * smooth(0.0, 0.3, noise(p, 7, seed + 5)) * 0.4)
    return c


def green_skin(q, seed):
    c = np.tile([0.44, 0.47, 0.27], (len(q), 1)) * (1 + 0.24 * rough(q, 16, seed) + 0.08 * noise(q, 120, seed + 1))[:, None]
    mix(c, [0.30, 0.33, 0.18], smooth(0.05, 0.4, rough(q, 10, seed + 2)) * 0.6)
    mix(c, [0.42, 0.17, 0.13], smooth(0.18, 0.42, rough(q, 15, seed + 3)) * 0.55)
    mix(c, [0.24, 0.14, 0.09], smooth(0.36, 0.40, noise(q, 90, seed + 4)) * 0.5)
    return c


def flesh(q, seed):
    c = np.array([0.80, 0.12, 0.09]) * (1 + 0.6 * rough(q, 24, seed))[:, None]
    mix(c, [0.34, 0.02, 0.02], smooth(0.05, 0.35, rough(q, 17, seed + 1)) * 0.8)
    return c


NAVY, DENIM, OLIVE, LEATHER, STEEL = (0.13, 0.21, 0.40), (0.112, 0.130, 0.185), (0.41, 0.39, 0.31), (0.30, 0.23, 0.21), (0.21, 0.27, 0.40)


def under(s):
    """Every piece painted all round in its own coordinates."""
    p, k, (x, y), (across, along) = s.p, s.kind, s.metres.T, s.grid.T
    c = np.zeros((len(p), 3))
    turn = np.arctan2(p[:, 2], p[:, 0] + 0.09)
    behind = p[:, 0] < -0.10

    def on(names, paint):
        m = np.isin(k, names)
        if m.any():
            c[m] = paint(p[m], x[m], y[m], m)

    def vest(q, x, y, m):
        c = cloth(q, turn[m] * 0.3, q[:, 1], NAVY, 1)
        h, a, z = q[:, 1], turn[m], q[:, 2]
        crease(c, np.sin(h * 46 + 5 * np.sin(a * 3 + 1) + 9 * noise(q, 7, 2)), 0.10, 0.05)
        # Padded panels: a yoke, two side plates laced to the back with straps and buckles.
        side = (abs(z) > 0.175) & (q[:, 0] < 0.02)
        for row in (0.875, 0.985):
            d = np.where(side, h - row, 1)
            mix(c, [0.16, 0.13, 0.13], smooth(0.021, 0.018, abs(d)) * 0.92)
            thread(c, abs(d) - 0.014, q[:, 0], light=(0.46, 0.40, 0.36))
            mix(c, [0.05, 0.05, 0.07], line(abs(d) - 0.021, 0.005) * 0.8)
            buckle = np.maximum(abs(q[:, 0] + 0.13) / 0.022, abs(d) / 0.024)
            mix(c, [0.46, 0.40, 0.36], smooth(1.0, 0.9, buckle))
            mix(c, [0.08, 0.07, 0.08], smooth(0.62, 0.52, buckle) + line(buckle - 1.05, 0.1) * 0.7)
        yoke = np.where(q[:, 0] < -0.02, h - 1.105 - 0.03 * np.cos(z * 9), 1)
        mix(c, [0.04, 0.05, 0.09], line(yoke, 0.007) * 0.85)
        thread(c, yoke - 0.012, z)
        thread(c, np.where(q[:, 0] < 0.0, abs(z) - 0.172, 1), h)
        mix(c, np.array(NAVY) * 1.9, smooth(0.02, 0.0, abs(yoke + 0.012)) * smooth(-0.1, 0.3, noise(q, 30, 5)) * 0.35)
        mix(c, [0.24, 0.33, 0.52], smooth(0.14, 0.34, rough(q, 14, 6)) * 0.35)
        # Webbing across the back, a grab handle, side seams.
        for row in (0.88, 0.935, 0.99, 1.045):
            d = np.where(behind[m] & (abs(z) < 0.17), h - row, 1)
            mix(c, [0.17, 0.17, 0.20], smooth(0.016, 0.012, abs(d)) * 0.85)
            thread(c, abs(d) - 0.013, z)
            mix(c, [0.05, 0.05, 0.08], smooth(0.016, 0.012, abs(d)) * line((z / 0.042 + 0.5) % 1 - 0.5, 0.09) * 0.7)
        thread(c, np.where(abs(z) > 0.2, q[:, 0] + 0.09, 1), h)
        thread(c, along[m] * 0 + (h - 0.835), a * 0.3)
        # The rip across the chest runs on round his sides.
        rip = h - 1.075 - 0.020 * np.sin(a * 9) - 0.012 * np.sin(a * 23 + 1)
        mix(c, [0.03, 0.02, 0.03], line(rip, 0.006) * smooth(2.0, 1.6, abs(a)) * 0.9)
        mix(c, [0.52, 0.22, 0.12], line(abs(rip) - 0.008, 0.003) * smooth(2.0, 1.6, abs(a)) * 0.8)
        mix(c, np.array([0.05, 0.06, 0.09]), smooth(0.985, 1.0, along[m]))
        return c

    on(("vest",), vest)
    def knit(q, d, seed):
        c = cloth(q, d * 0, d, OLIVE, seed)
        crease(c, np.sin(d * 330 + 3 * noise(q, 9, seed)), 0.12, 0.06)
        return c

    on(("shirt", "neck"), lambda q, x, y, m: knit(q, q[:, 1], 21))

    def sleeve(q, x, y, m):
        c = knit(q, y, 31)
        crease(c, np.sin(y * 95 + 2 * np.sin(across[m] * 12.6) + 7 * noise(q, 7, 32)), 0.22, 0.10)
        mix(c, [0.44, 0.07, 0.05], smooth(0.22, 0.38, rough(q, 16, 33)) * 0.45)
        return c * (1 - 0.5 * smooth(0.12, 0.0, along[m]))[:, None]

    def torn(q, x, y, m):
        """Charcoal camouflage in pale square flakes, burnt through to raw flesh."""
        c = cloth(q, x, y, (0.23, 0.21, 0.22), 41)
        cell = np.floor(q / 0.0095) * 0.0095
        mix(c, [0.56, 0.52, 0.55], (rough(cell, 15, 42) > 0.22) * 0.75)
        mix(c, [0.12, 0.11, 0.13], (rough(cell, 13, 43) > 0.20) * 0.7)
        hole = rough(q * [1, 0.8, 1], 11, 44) - 0.31 + 0.08 * smooth(0.45, 0.8, along[m])
        c += (flesh(q, 45) - c) * smooth(0.0, 0.03, hole)[:, None]
        mix(c, [0.74, 0.62, 0.52], line(hole + 0.012, 0.014) * 0.7)
        # The rim is burnt: charred cloth, a line that still glows, pale frayed threads at the edge.
        rim = along[m] + 0.05 * noise(q, 26, 46) + 0.03 * noise(q, 70, 47)
        mix(c, [0.07, 0.05, 0.05], smooth(0.60, 0.68, rim) * smooth(0.80, 0.74, rim) * 0.75)
        mix(c, [1.0, 0.24, 0.07], line(rim - 0.750, 0.050) * 0.95)
        mix(c, [1.0, 0.66, 0.30], line(rim - 0.760, 0.020) * 0.9)
        mix(c, [0.62, 0.42, 0.30], smooth(0.775, 0.80, rim) * (0.55 + 0.35 * np.sin(across[m] * 260)))
        return c * (1 - 0.6 * smooth(0.90, 0.97, along[m]))[:, None]

    on(("sleeve",), sleeve)
    on(("torn",), torn)

    def pad(q, x, y, m):
        c = hide(q, (0.21, 0.185, 0.19), 51, 0.6)
        d = abs(across[m] - 0.5)
        # Quilted ribs between a thick bound edge.
        crease(c, np.sin(along[m] * 62) * smooth(0.36, 0.28, d), 0.20, 0.12)
        mix(c, [0.40, 0.34, 0.32], line(d - 0.405, 0.022) * 0.7)
        thread(c, d - 0.36, y, light=(0.48, 0.42, 0.38))
        for at in (0.30, 0.68):
            thread(c, (along[m] - at) * 0.6, x, light=(0.48, 0.42, 0.38))
        return c * (1 - 0.5 * smooth(0.42, 0.50, d))[:, None]

    def bag(tint, leather=False):
        def paint(q, x, y, m):
            c = hide(q, tint, 61) if leather else cloth(q, x, y, tint, 61)
            out = np.zeros(len(q))
            for number in np.unique(s.number[m]):
                t = s.number[m] == number
                up = q[t, 1]
                out[t] = (up - up.min()) / np.ptp(up)
            mix(c, np.asarray(tint) * 0.35, line(out - 0.56, 0.030) * 0.8)
            thread(c, (out - 0.61) * 0.1, x + q[:, 2])
            thread(c, (along[m] - 0.52) * 0.16, x)
            return c * (0.72 + 0.28 * smooth(0.0, 0.4, out))[:, None]
        return paint

    on(("pad",), pad)
    on(("pouch",), bag((0.15, 0.24, 0.46)))
    on(("case",), bag((0.27, 0.23, 0.26), True))
    on(("bag", "tab"), bag((0.36, 0.38, 0.22)))
    on(("belt",), lambda q, x, y, m: hide(q, (0.27, 0.18, 0.14), 71))

    def webbing(q, x, y, m):
        c = cloth(q, x, y, (0.36, 0.25, 0.20), 72, 0.12)
        crease(c, np.sin(x * 900), 0.18, 0.08)
        return c

    on(("strap",), webbing)
    on(("metal",), lambda q, x, y, m: hide(q, (0.46, 0.36, 0.31), 73))

    def denim(q, x, y, m):
        c = cloth(q, x, q[:, 1], DENIM, 81, 0.09)
        crease(c, np.sin(q[:, 1] * 75 + 2.4 * np.sin(across[m] * 12.6 + 1) + 8 * noise(q, 6, 82)) * smooth(0.60, 0.46, q[:, 1]), 0.36, 0.15)
        crease(c, np.sin(q[:, 1] * 30 + across[m] * 9 + 5 * noise(q, 5, 83)), 0.22, 0.10)
        # Hip pockets, a seam down the back and a worn patch behind each knee.
        hip = np.maximum(abs(abs(q[:, 2]) - 0.105) / 0.062, abs(q[:, 1] - 0.690) / 0.062)
        rear = q[:, 0] < -0.14
        mix(c, np.array(DENIM) * 1.35, rear * smooth(1.0, 0.97, hip) * 0.5)
        mix(c, [0.04, 0.05, 0.09], rear * line(hip - 1.0, 0.09) * 0.8)
        thread(c, np.where(rear, (hip - 0.86) * 0.06, 1), x + y, light=(0.50, 0.42, 0.34))
        mix(c, [0.04, 0.05, 0.09], line(np.where(rear & (q[:, 1] > 0.6), q[:, 2], 1), 0.006) * 0.7)
        mix(c, np.array(DENIM) * 1.8, smooth(0.10, 0.36, rough(q, 13, 86)) * smooth(0.35, 0.5, q[:, 1]) * 0.45)
        thread(c, np.where(abs(across[m] - 0.25) < 0.12, (across[m] - 0.25) * 0.75, 1), y)
        mix(c, [0.30, 0.20, 0.16], smooth(0.12, 0.35, rough(q, 9, 84)) * 0.5)
        return c

    on(("leg", "seat"), denim)

    def cup(q, x, y, m):
        c = hide(q, (0.30, 0.35, 0.47), 91, 0.7)
        mix(c, [0.10, 0.10, 0.14], line(along[m] - 0.60, 0.03) * 0.6)
        return c

    on(("knee",), cup)

    def boot(q, x, y, m):
        c = hide(q, (0.33, 0.27, 0.25), 101, 0.7)
        side, h = np.sign(q[:, 2]), q[:, 1]
        d = q - body.FOOT * np.column_stack([np.ones(len(q)), np.ones(len(q)), side])
        ahead = d[:, 0] * np.cos(body.SPLAY) + d[:, 2] * side * np.sin(body.SPLAY)
        thread(c, np.where(h < 0.30, ahead + 0.055, 1), h, light=(0.52, 0.44, 0.38))
        thread(c, np.where(ahead < 0.12, h - 0.115, 1), ahead, light=(0.52, 0.44, 0.38))
        thread(c, h - 0.330, x, light=(0.52, 0.44, 0.38))
        crease(c, np.sin(h * 120 + 6 * noise(q, 9, 102)) * smooth(0.15, 0.19, h) * smooth(0.30, 0.26, h), 0.36, 0.14)
        mix(c, [0.36, 0.40, 0.52], smooth(0.14, 0.17, ahead) * smooth(0.0, 0.3, rough(q, 14, 103)) * 0.5)
        return c * (1 - 0.7 * smooth(0.90, 0.96, along[m]) - 0.35 * smooth(0.075, 0.046, h))[:, None]

    def sole(q, x, y, m):
        c = hide(q, (0.27, 0.215, 0.19), 104, 0.4)
        mix(c, [0.09, 0.07, 0.06], line(q[:, 1] - 0.036, 0.005) * 0.8)
        return c * (0.55 + 0.45 * smooth(0.0, 0.02, q[:, 1]))[:, None]

    on(("boot",), boot)
    on(("sole",), sole)
    on(("lace",), lambda q, x, y, m: cloth(q, x, y, (0.46, 0.40, 0.36), 105))
    on(("dome", "ridge", "plate", "peak"), lambda q, x, y, m: hide(q, STEEL, 111, 0.5))

    def band(q, x, y, m):
        c = hide(q, STEEL, 112, 0.5)
        cushion = smooth(0.50, 0.54, along[m])
        c += (hide(q, (0.25, 0.17, 0.13), 113) - c) * cushion[:, None]
        mix(c, [0.05, 0.04, 0.05], line(along[m] - 0.52, 0.030) * 0.9)
        mix(c, [0.36, 0.44, 0.62], line(along[m] - 0.12, 0.02) * 0.5)
        for at in (0.18, 0.5, 0.82):
            mix(c, [0.07, 0.07, 0.10], line((across[m] - at) * 0.8, 0.007) * (1 - cushion) * 0.7)
        return c

    on(("band",), band)

    def hair(q, x, y, m):
        lock, t = k[m] == "lock", along[m]
        around = np.where(lock, across[m] * 11, x * 30)
        strand = np.clip(2.6 * rough(np.column_stack([around + 0.8 * np.sin(t * 5), t * 1.3, s.number[m] * 3.7]), 1.0, 121), -1, 1)
        c = np.tile([0.47, 0.42, 0.44], (m.sum(), 1))
        mix(c, [0.74, 0.68, 0.71], smooth(0.1, 1, strand) * 0.7)
        mix(c, [0.17, 0.13, 0.13], smooth(0.0, -0.9, strand) * 0.7)
        fine = np.sin(around * 9 + 3 * np.sin(t * 4 + s.number[m]) + 5 * strand)
        mix(c, [0.14, 0.10, 0.10], smooth(0.35, 0.95, fine) * 0.55)
        return c * np.where(lock, 0.80 + 0.30 * ((s.number[m] * 0.618) % 1), 0.6)[:, None]

    on(("lock", "scalp"), hair)
    on(("head", "ear"), lambda q, x, y, m: green_skin(body.upright(q) * 1.5, 131))

    def hands(q, x, y, m):
        """Dead skin: blotched, creased at the joints, the tendons drawn tight over the back."""
        finger, side = k[m] == "finger", np.where(q[:, 2] > 0, 1, -1)
        c = green_skin(q, 141) * [1.02, 0.88, 1.04]
        mix(c, [0.25, 0.23, 0.13], smooth(0.02, 0.34, rough(q, 30, 144)) * 0.65)
        mix(c, [0.60, 0.54, 0.38], smooth(0.10, 0.36, rough(q, 38, 145)) * 0.55)
        for at in (0.36, 0.60):
            for by in (-0.030, 0.0, 0.028):
                mix(c, [0.17, 0.14, 0.07], finger * line(along[m] - at - by + 0.03 * noise(q, 60, 142), 0.010) * (0.75 if by == 0 else 0.25))
            mix(c, [0.62, 0.57, 0.38], finger * line(along[m] - at - 0.075, 0.03) * 0.35)
        beside, back = np.zeros(len(q)), np.zeros(len(q))
        for one in (-1, 1):
            t = side == one
            _, palm, thumb = body.frame(one)
            beside[t] = ((q[t] * [1, 1, one]) - body.WRIST[one]) @ thumb / body.SIZE
            back[t] = -(s.n[m][t] * [1, 1, one]) @ palm
        back = smooth(0.25, 0.7, back) * ~finger * smooth(0.30, 0.55, along[m])
        for at in (0.0350, 0.0118, -0.0118, -0.0345):
            mix(c, [0.60, 0.55, 0.36], line(beside - at, 0.0035) * back * 0.55)
            mix(c, [0.20, 0.18, 0.09], line(abs(beside - at) - 0.0075, 0.0035) * back * 0.6)
        mix(c, [0.36, 0.09, 0.06], smooth(0.12, 0.34, rough(q, 20, 143)) * 0.7)
        return c * (1 - 0.45 * ~finger * smooth(0.30, 0.10, along[m]))[:, None]

    on(("hand", "finger"), hands)
    m = k == "stub"
    q = np.array([0.50, 0.045, 0.05]) * (1 + 0.8 * rough(p[m], 30, 181))[:, None]
    # Bone in the middle of each cut.
    mix(q, [0.80, 0.68, 0.54], smooth(0.80, 0.82, along[m]) * 0.95)
    mix(q, [0.40, 0.12, 0.08], smooth(0.92, 0.95, along[m]) * 0.8)
    mix(q, [0.22, 0.01, 0.015], line(along[m] - 0.79, 0.02) * 0.8)
    mix(q, [0.70, 0.30, 0.20], line(along[m] - 0.42, 0.03) * 0.7)
    c[m] = q
    return c


def nails(s, c):
    """Dark worn nails on the back of each last joint."""
    m = s.kind == "finger"
    p, n, along, across, number = s.p[m], s.n[m], s.grid[m, 1], s.grid[m, 0], s.number[m]
    crown = np.full(len(p), 9.0)
    for one in np.unique(number):
        t = number == one
        side = 1 if p[t, 2].mean() > 0 else -1
        ahead, palm, _ = body.frame(side)
        way = (n[t] * [1, 1, side]) @ (ahead - 0.35 * palm)
        tip = (along[t] > 0.6) & (along[t] < 0.9)
        best = across[t][tip][np.argsort(-way[tip])[: max(20, tip.sum() // 12)]]
        middle = np.angle(np.exp(2j * np.pi * best).mean()) / (2 * np.pi)
        crown[t] = np.hypot(abs((across[t] - middle + 0.5) % 1 - 0.5) / 0.125, (along[t] - 0.79) / 0.090)
    q = c[m]
    mix(q, [0.15, 0.10, 0.07], smooth(1.30, 1.05, crown) * 0.75)
    mix(q, [0.42, 0.33, 0.27], smooth(1.0, 0.80, crown) * 0.9)
    c[m] = q


def features(s, c):
    """What the game animates on the face: sockets under the burning eyes. The snarl itself is the picture's."""
    m = s.kind == "head"
    u, q = body.upright(s.p[m]), c[m]
    z, h, front = abs(u[:, 2]), u[:, 1], u[:, 0] > 0.02
    slant = h - EYE[0] - 0.16 * (z - EYE[1])
    ball = np.hypot((z - EYE[1]) / 0.0245, slant / 0.0125)
    mix(q, [0.16, 0.05, 0.04], smooth(1.45, 1.05, ball) * front * 0.75)
    mix(q, [0.98, 0.09, 0.05], smooth(1.0, 0.82, ball) * front)
    brow = (h - 0.250 - 0.34 * (z - 0.045)) / 0.0070
    mix(q, [0.13, 0.09, 0.08], np.exp(-(brow**2)) * smooth(0.012, 0.022, z) * smooth(0.092, 0.074, z) * (0.55 + noise(u * [1, 0.3, 1], 150, 198)) * front)
    q *= (1 - 0.45 * smooth(0.268, 0.296, h))[:, None]
    c[m] = q


def rivets(s, c):
    """Heads round the knee cups, where the picture's are not seen."""
    m = s.kind == "knee"
    q, (across, along) = c[m], s.grid[m].T
    d = np.hypot((((across * 6) % 1) - 0.5) / 6 * 0.55, (along - 0.50) * 0.20)
    mix(q, [0.10, 0.08, 0.09], smooth(0.0085, 0.0070, d) * 0.7)
    mix(q, [0.62, 0.50, 0.44], smooth(0.0060, 0.0045, d) * 0.8)
    c[m] = q


def project(s, view):
    """The picture over the paint underneath, matched to each other piece kind by piece kind."""
    base = under(s)
    nails(s, base)
    rivets(s, base)
    (own, a), (twin, b) = view.own, view.twin
    fixed = np.isin(s.kind, ("stub", "lining", "neck", "hand", "finger", "lock"))
    a, b = np.where(fixed, 0, a), np.where(fixed, 0, b)
    # The turned-away half of the face is stretched: his near half serves both sides.
    m = s.kind == "head"
    u = body.upright(s.p)
    lips = m & (u[:, 0] > 0) & (body.mouth(u[:, 2] / MOUTH[1], (u[:, 1] - MOUTH[0]) / MOUTH[2]) < 1.45)
    a = np.where(m & ~lips & (s.p[:, 2] < 0), a * smooth(-0.045, 0.0, s.p[:, 2]), a)
    a = np.where(lips, np.maximum(a, 0.98), a)
    # Beyond the crest of a shoulder and round the far knee the picture only has its light edge.
    a = np.where(s.kind == "pad", a * smooth(-0.075, -0.02, s.p[:, 0]), a)
    b = np.where(s.kind == "pad", b * smooth(-0.075, -0.02, s.p[:, 0]), b)
    a = np.where(s.kind == "knee", a * smooth(-0.245, -0.215, s.p[:, 2]), a)
    # The cloth behind a knee cup shows when he folds up: it must not wear the cup's steel.
    cup = np.hypot((s.p[:, 1] - 0.462) / 0.118, (abs(s.p[:, 2]) - 0.197) / 0.100)
    behind = np.where((s.kind == "leg") & (s.p[:, 0] > -0.02), smooth(0.86, 1.04, cup), 1)
    a, b = a * behind, b * behind
    share = b * (1 - a)
    seen = a + share
    shown = (own * a[:, None] + twin * share[:, None]) / np.maximum(seen, 1e-6)[:, None]
    for names in [("dome", "ridge", "plate", "peak"), ("leg", "seat"), ("head",), ("shirt", "sleeve"), *((k,) for k in ("vest", "pad", "tab", "pouch", "case", "bag", "belt", "strap", "metal", "knee", "boot", "sole", "torn", "band", "lock"))]:
        m, kind = np.isin(s.kind, names), names[0]
        good = m & (seen > 0.7)
        if good.sum() < 200:
            continue
        gain = np.median(shown[good], 0) / np.maximum(np.median(base[good], 0), 0.02)
        base[m] *= np.clip(gain, 0.55, 1.8) if kind not in ("torn", "band", "leg", "dome", "shirt", "pad", "boot", "strap") else np.clip(gain.mean(), 0.7, 1.4)
    out = base + (shown - base) * smooth(0.05, 0.75, seen)[:, None]
    return out


def finish(c, kind):
    """The game's flat midday light eats contrast and colour."""
    c = np.clip(c, 0, 1)
    grey = (c @ [0.3, 0.59, 0.11])[:, None]
    return np.clip(((grey + (c - grey) * 1.22) * 1.02 - 0.34) * 1.12 + 0.34, 0, 1)


def take_over(s, source, lod):
    """Coarse surfaces sit off LOD0's: hand them its finished colour. The face is laid flat onto its planes."""
    pool_kind = source["k"]
    for names in GROUPS:
        rows, pool = np.isin(s.kind, names) & (s.colour.sum(1) == 0), np.isin(pool_kind, MERGED.get(names[0], names) if lod == 2 or names[0] == "scalp" else names)
        if rows.any():
            _, pick = cKDTree(np.c_[source["p"][pool], source["n"][pool] * 0.03]).query(np.c_[s.p[rows], s.n[rows] * 0.03], k=5 if lod == 1 else 10)
            s.colour[rows] = source["c"][pool][pick].mean(1)
    m = s.kind == "head"
    u, w = body.upright(s.p[m]), body.upright(source["p"])
    pool = np.isin(pool_kind, ("head",))
    flat = lambda q: np.column_stack([np.arctan2(q[:, 2], q[:, 0] + 0.05) * 0.13, q[:, 1]])
    front = pool
    _, pick = cKDTree(flat(w[front])).query(flat(u), k=4)
    s.colour[m] = source["c"][front][pick].mean(1)
    s.colour[s.kind == "scalp"] *= 0.72
    s.colour[s.kind == "stub"] = [0.45, 0.05, 0.05]


def surface(lod):
    size = SIZE[lod]
    sculpted = body.sculpt(lod)
    _, faces, uv, _, _, _, _ = sculpted
    uv = np.column_stack([uv[:, 0], 1 - uv[:, 1]])[faces]
    s = kit.Spot(sculpted, uv, size)
    _, s.face, s.bary = kit.texels(faces, uv, size)
    saved = CACHE / "inf.riot-cop.paint.npz"
    if lod == 0:
        c = project(s, View(sculpted, s))
        features(s, c)
        s.colour = finish(c, s.kind)
        # What only shows inside a hem or under the peak is no outside to a coarser body.
        along = s.grid[:, 1]
        kind = np.where(((s.kind == "torn") & (along > 0.88)) | ((s.kind == "peak") & (along > 0.55)) | ((s.kind == "boot") & (along > 0.93)), "lining", s.kind)
        np.savez(saved, p=s.p[::2], n=s.n[::2], c=s.colour[::2], k=kind[::2])
    else:
        take_over(s, np.load(saved), lod)
    texture = np.zeros((size, size, 3))
    texture[s.used] = s.colour
    texture = texture[tuple(distance_transform_edt(~s.used, return_distances=False, return_indices=True))]
    if lod == 0:
        texture = np.clip(texture + 0.35 * (texture - gaussian_filter(texture, (1.6, 1.6, 0))), 0, 1)
    return sculpted, uv, texture


def paint(state):
    """Called by tools/blender/figures/surface_transfer.py per LOD, LOD0 first."""
    lod = int(str(state["atlas"]).split(".lod")[-1][0])
    (points, faces, _, weights, names, _, _), uv, texture = sculpted = surface(lod)
    size = len(texture)
    rgb = np.zeros((len(points), 3))
    rgb[faces.ravel()] = sample(texture, uv[:, :, 0].ravel() * size - 0.5, (1 - uv[:, :, 1].ravel()) * size - 0.5)
    (CACHE / f"inf.riot-cop.finish.lod{lod}.json").write_text(json.dumps(dict(normals=kit.shading(sculpted[0]).tolist())))
    order = np.argsort(-weights, axis=1)[:, :4]
    top = np.take_along_axis(weights, order, 1)
    state.update(points=points, faces=faces, uv=uv, texture=texture, rgb=rgb, indices=order, weights=top / top.sum(1, keepdims=True))
    return state
