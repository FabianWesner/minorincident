"""Surface of the infected hazmat worker: the body of sculpt.py and an atlas that carries his target picture.

paint/view.npz holds the workbench camera and the joints' moves of the frame the picture shows. Every texel is posed,
seen through that camera and takes the picture's colour there, or its mirror twin's when it is hidden. anchors() ties
spots of the sculpt to their place in the picture. What neither side shows is painted garment by garment in the colours
measured beside it. LOD1 and LOD2 take over LOD0's finished surface. Called by tools/blender/figures/surface_transfer.py
per LOD, LOD0 first. The paint tools are the nurse's.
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
KNEE_HOLE = 0.455, 0.215  # height and place across of the wound on his right knee
HEMLINE = 0.83  # along a trouser leg: behind it the cloth is turned in
W, H = 1042, 1509
EYE, MOUTH = body.EYE, body.MOUTH
GROUPS = [("jacket", "collar"), ("strap", "pouch"), ("sleeve",), ("hand", "band", "finger"), ("leg",), ("seat",), ("boot", "sole", "tab"), ("hood",), ("lining", "lock"), ("filter", "grille"), ("neck",)]
CLOTH = ("jacket", "collar", "sleeve", "leg", "seat", "hood")
FAMILY = {"head": "face", "hood": "hood", "filter": "filter", "grille": "filter", "strap": "strap", "pouch": "pouch", "sleeve": "sleeve", **dict.fromkeys(("hand", "band"), "hand"), "finger": "finger", "leg": "leg",
          **dict.fromkeys(("boot", "sole", "tab"), "boot")}
SIDED = ("filter", "strap", "sleeve", "hand", "finger", "leg", "boot")
# Lines of the picture a rim of the sculpt is pulled onto.
RIM = [(520, 583), (490, 560), (468, 530), (447, 490), (437, 440), (447, 395), (462, 345), (487, 300), (530, 272), (597, 263), (660, 268), (705, 290), (738, 335), (735, 380), (715, 420), (700, 450)]
SEAM = [(597, 263), (590, 225), (575, 170), (550, 130), (519, 107)]
CUFF = {1: [(140, 785), (150, 735), (190, 692), (250, 680), (310, 702)], -1: [(735, 725), (712, 690), (715, 650), (745, 620), (790, 612), (815, 620)]}
HEM = {1: [(150, 1060), (165, 1100), (205, 1135), (240, 1152), (300, 1155), (345, 1120), (368, 1095)], -1: [(370, 1085), (390, 1115), (440, 1140), (500, 1150), (540, 1140), (600, 1115), (612, 1090)]}
FINGERS = {1: [((262, 790), (335, 852)), ((232, 838), (292, 905)), ((205, 872), (255, 922)), None, ((312, 745), (366, 778))], -1: [((880, 690), (922, 728)), ((890, 735), (930, 772)), ((880, 775), (905, 803)), None, ((800, 655), (776, 692))]}
# What stands before the cloth in the picture: hands, canisters, face.
BEFORE = {
    "hands": [[(155, 705), (200, 690), (300, 700), (330, 735), (385, 765), (372, 790), (345, 800), (352, 865), (312, 900), (300, 922), (225, 932), (185, 890), (158, 800)], [(735, 640), (790, 615), (860, 655), (930, 665), (950, 750), (930, 815), (865, 800), (820, 770), (735, 715)]],
    "canisters": [[(435, 440), (450, 395), (500, 372), (555, 395), (560, 450), (535, 500), (485, 515), (445, 490)], [(635, 470), (655, 420), (700, 415), (720, 450), (712, 510), (680, 545), (640, 530)]],
}


def tone(c):
    """The picture is an evening: lift it to the colours it stands for."""
    return np.clip(c, 0, 1) ** 0.80 * 1.10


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
    cv2.grabCut(image, mask, (90, 90, 870, 1325), np.zeros((1, 65)), np.zeros((1, 65)), 6, cv2.GC_INIT_WITH_RECT)
    inside = cv2.erode(((mask == 1) | (mask == 3)).astype(np.uint8), np.ones((15, 15), np.uint8))
    near = distance_transform_edt(inside == 0, return_distances=False, return_indices=True)
    return image[tuple(near)].astype(float) / 255


def nearest(line, p):
    """The point of a polyline next to p."""
    a, b = np.array(line[:-1], float), np.array(line[1:], float)
    t = np.clip(((p - a) * (b - a)).sum(1) / ((b - a) ** 2).sum(1), 0, 1)[:, None]
    q = a + (b - a) * t
    return q[np.argmin(np.linalg.norm(q - p, axis=1))]


def twins(sculpted):
    """Each point's place on the piece's mirror image: its other half, or the same piece of the other side."""
    points, _, _, _, names, grid, number = sculpted
    out = np.full((len(points), 3), np.nan)
    source = np.full(len(points), -1)
    pieces = {}
    for k in np.unique(number):
        rows = np.flatnonzero(number == k)
        z = points[rows, 2].mean() - {**dict.fromkeys(("head", "hood", "lining", "neck"), 0), **dict.fromkeys(("jacket", "collar", "seat"), body.MIDDLE)}.get(names[rows[0]], 0)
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
        self.matrix, self.eye, self.picture = v["screen"], v["eye"], picture()
        self.marks = self.anchors(sculpted)
        shown = faces[~np.isin(names[faces[:, 0]], ("stub", "lock"))]
        depth = depths(self.screen(self.posed)[shown], W, H)
        self.depth = maximum_filter(depth, 7)
        self.before = {}
        for name, shapes in BEFORE.items():
            image = np.zeros((H, W), np.uint8)
            cv2.fillPoly(image, [np.array(h) for h in shapes], 1)
            self.before[name] = gaussian_filter(image.astype(float), 14 if name == "hands" else 5)[:, :, None]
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

    def anchors(self, sculpted):
        """Where spots of the sculpt lie in the frame, and where the picture has them."""
        points, _, _, _, names, _, number = sculpted
        seen, marks = self.screen(self.posed)[:, :2], {}
        middle = np.bincount(number, points[:, 2]) / np.bincount(number)
        side = np.where(middle > 0, 1, -1)[number]

        def spot(family, kind, at, to, one=0, up=False):
            m = np.flatnonzero((names == kind) & ((side == one) | (one == 0)))
            p = body.tipped(at) if up else np.asarray(at, float)
            d = np.linalg.norm(points[m] - p, axis=1)
            pick = np.argsort(d)[:3]
            w = 1 / (d[pick] + 0.004)
            marks.setdefault(family, []).append(((seen[m[pick]] * w[:, None]).sum(0) / w.sum(), to))

        def pulled(family, rows, line):
            for i in rows:
                marks.setdefault(family, []).append((seen[i], nearest(line, seen[i])))

        for at, to in (((0.07, EYE[0], EYE[1]), (562, 338)), ((0.07, EYE[0], -EYE[1]), (656, 363)), ((0.06, 0.245, 0.083), (535, 332)), ((0.08, 0.235, 0.032), (590, 350)), ((0.08, 0.235, -0.032), (636, 361)), ((0.06, 0.245, -0.083), (676, 361)),
                       ((0.12, 0.184, 0), (615, 408)), ((0.10, 0.250, 0), (621, 345)), ((0.13, 0.148, 0), (607, 440)), ((0.13, 0.066, 0), (591, 519)), ((0.11, 0.100, 0.053), (554, 480)), ((0.11, 0.100, -0.053), (637, 468)), ((0.13, 0.052, 0), (586, 532)),
                       ((0.10, 0.272, 0), (626, 318)), ((0.09, 0.272, 0.06), (556, 304)), ((0.09, 0.272, -0.06), (682, 335)), ((0.10, 0.300, 0), (612, 292)), ((0.08, 0.200, 0.08), (527, 385)), ((0.08, 0.200, -0.08), (670, 408)),
                       ((0.10, 0.135, 0.080), (545, 440)), ((0.10, 0.135, -0.080), (650, 445))):
            spot("face", "head", at, to, up=True)
        n = 23
        hood = np.flatnonzero(names == "hood").reshape(-1, n)
        pulled("hood", hood[0, [0, 2, 4, 6, 8, 9, 14, 15, 16, 18, 20]], RIM)
        pulled("hood", hood[1:5, 0], SEAM)
        for one, spots in ((1, ((482, 449), (487, 399), (478, 499), (446, 452), (518, 446))), (-1, ((687, 480), (692, 436), (681, 524), (668, 483), (706, 477)))):
            rows = np.flatnonzero((names == "grille") & (side == one))
            ring = rows[np.linalg.norm(points[rows] - points[rows[-1]], axis=1) > 0.045]
            q = seen[ring]
            for i, to in zip((None, q[:, 1].argmin(), q[:, 1].argmax(), q[:, 0].argmin(), q[:, 0].argmax()), spots):
                marks.setdefault(f"filter{one}", []).append((seen[rows[-1]] if i is None else q[i], to))
            sleeve = np.flatnonzero((names == "sleeve") & (side == one)).reshape(-1, 17)[8, :-1]
            line = np.array(CUFF[one], float)
            pulled(f"sleeve{one}", [i for i in sleeve if np.linalg.norm(nearest(CUFF[one], seen[i]) - seen[i]) < 45 and self.faces_eye(i, sleeve)], line)
            hem = np.flatnonzero((names == "leg") & (side == one)).reshape(-1, 15)[11, :-1]
            pulled(f"leg{one}", [i for i in hem if self.faces_eye(i, hem)], HEM[one])
            fingers = [k for k in np.unique(number[(names == "finger") & (side == one)])]
            for k, to in zip(fingers, FINGERS[one]):
                if to is None:
                    continue
                rows = np.flatnonzero(number == k).reshape(-1, 8)
                marks.setdefault(f"finger{one}", []).extend([(seen[rows[0]].mean(0), to[0]), (seen[rows[-1, 0]], to[1])])
        for y, to in ((1.075, (515, 592)), (0.95, (487, 675)), (0.84, (458, 755)), (0.735, (432, 808))):
            spot("torso", "jacket", (0.16, y, 0), to)
        for i, to in ((5, (350, 328)), (6, (384, 378)), (7, (393, 465)), (8, (356, 625))):
            t, y = body.STRAP[i, :2]
            spot("strap1", "strap", body.trunk(np.radians(t), y, 0.03), to, 1)
        for y, to in ((0.90, (600, 668)), (0.81, (585, 735)), (0.72, (583, 795))):
            spot("pouch", "pouch", (0.12, y, -0.158), to)
        for one, wrist, back in ((1, (205, 712), (215, 775)), (-1, (752, 660), (835, 680))):
            spot(f"hand{one}", "band", body.base(one) - body.frame(one)[1] * 0.1, wrist, one)
            spot(f"hand{one}", "hand", body.base(one) + body.frame(one)[0] * 0.08 - body.frame(one)[1] * (0.07 if one > 0 else -0.03), back, one)
        for one, toe, tabs, sole in ((1, (252, 1305), ((250, 1203), (252, 1236)), (255, 1362)), (-1, (556, 1300), ((498, 1220), (522, 1245)), (585, 1372))):
            centre, splay = body.FOOT[one]
            ahead = np.array([np.cos(splay), 0, np.sin(splay)])
            spot(f"boot{one}", "boot", centre + ahead * 0.20 + [0, 0.125, 0], toe, one)
            spot(f"boot{one}", "tab", centre + ahead * 0.10 + [0, 0.24, 0], tabs[0], one)
            spot(f"boot{one}", "tab", centre + ahead * 0.13 + [0, 0.20, 0], tabs[1], one)
            spot(f"boot{one}", "sole", centre + ahead * 0.21 + [0, 0.05, 0], sole, one)
        return marks

    def faces_eye(self, i, ring):
        middle = self.posed[ring].mean(0)
        return (self.posed[i] - middle) @ (self.eye - middle) > 0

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
        sure = np.select([np.isin(kind, ("sleeve", "hood")), np.isin(kind, ("leg", "boot", "jacket"))], [smooth(0.48, 0.72, facing), smooth(0.38, 0.64, facing)], smooth(0.22, 0.52, facing)) * (1 - hidden)
        to = q[:, :2].copy()
        family = np.array([FAMILY.get(k, "torso") for k in kind])
        family = np.where(np.isin(family, SIDED), np.char.add(family, side.astype(int).astype(str)), family)
        for name in np.unique(family):
            m = family == name
            if name not in self.marks:
                continue
            a, b = (np.array(v, float) for v in zip(*self.marks[name]))
            _, first = np.unique(a.round(), axis=0, return_index=True)
            shift = (b - a)[first]
            to[m] += np.clip(RBFInterpolator(a[first], shift, kernel="linear", smoothing=40.0 if name == "hood" else 2.0, degree=0)(q[m, :2]), -75, 75)
        px = to[:, 0] - 0.5, to[:, 1] - 0.5
        c = sample(self.picture, *px)
        # The evening's orange edge is light, not paint. On the yellow cloth only its brightest part can be told.
        warm = (c[:, 0] - c[:, 2]) / np.maximum(c[:, 0], 0.05)
        cloth = np.isin(kind, CLOTH)
        side_on = smooth(0.85, 0.60, facing)
        glow = np.where(cloth, np.maximum(smooth(0.80, 0.93, c[:, 0]), side_on * smooth(0.62, 0.76, c[:, 0])) * smooth(0.40, 0.55, warm), np.isin(kind, ("boot", "sole", "strap", "hand", "band", "pouch", "filter")) * smooth(0.42, 0.56, warm) * smooth(0.34, 0.44, c[:, 1]))
        pale = c.min(1)
        glow = np.maximum(glow, np.isin(kind, ("strap", "sleeve", "hood", "jacket", "collar", "tab")) * (side_on * smooth(0.56, 0.70, c[:, 0]) * smooth(0.12, 0.25, warm) + smooth(0.46, 0.56, pale)))
        glow = np.maximum(glow, np.isin(kind, ("boot", "sole", "tab")) * side_on * smooth(0.46, 0.58, c[:, 0]) * np.where(kind == "tab", smooth(0.25, 0.34, c[:, 2]), 1))
        glow = np.maximum(glow, (kind == "leg") * side_on * smooth(0.42, 0.52, pale))
        glow = np.minimum(glow, 1)
        glow = np.maximum(glow, np.isin(kind, ("boot", "sole", "hand", "band")) * np.maximum(side > 0, side_on) * smooth(0.32, 0.44, warm) * smooth(0.18, 0.25, c[:, 1]) * smooth(0.36, 0.48, c[:, 0]))
        # Fingers are red, the back of the hand is plum: nothing else in the picture is theirs.
        glow = np.maximum(glow, (kind == "finger") * smooth(0.52, 0.42, c[:, 0] - c[:, 1]) * smooth(0.28, 0.16, c[:, 0] - c[:, 1]))
        glow = np.maximum(glow, np.isin(kind, ("hand", "finger")) * smooth(0.07, 0.13, c[:, 1] - c[:, 2]))
        # A canister has nothing yellow: that is the hood behind it.
        glow = np.maximum(glow, np.isin(kind, ("filter", "grille", "strap")) * smooth(0.40, 0.55, warm) * smooth(0.16, 0.24, c[:, 1] - c[:, 2]))
        covered = np.isin(kind, ("jacket", "leg", "seat", "sleeve", "strap", "pouch")) * sample(self.before["hands"], *px)[:, 0]
        covered = np.maximum(covered, np.isin(kind, ("hood", "jacket", "collar", "strap", "head", "neck")) * sample(self.before["canisters"], *px)[:, 0])
        # Nor is the dusk between his legs or behind his arm part of him.
        dusk = smooth(0.0, 0.03, c[:, 2] - c[:, 0]) * ~np.isin(kind, ("strap", "hand", "pouch", "head"))
        return tone(c), sure * (1 - glow) * (1 - dusk) * (1 - np.clip(covered * 1.6, 0, 1))


# ---------------------------------------------------------------- what the picture does not show

YELLOW, OLIVE, PLUM, LEATHER, RUBBER, SILVER, FLESH = (0.80, 0.585, 0.11), (0.50, 0.50, 0.33), (0.31, 0.19, 0.25), (0.34, 0.22, 0.26), (0.34, 0.24, 0.25), (0.56, 0.52, 0.50), (0.46, 0.16, 0.15)


def thread(c, d, along, step=0.012, dark=(0.26, 0.15, 0.05), light=(0.86, 0.68, 0.28)):
    """A seam in heavy cloth: a groove and light stitches."""
    mix(c, dark, line(d, 0.0050) * 0.6)
    mix(c, light, line(d, 0.0022) * (((along / step) % 1) < 0.6) * 0.32)


def weave(box):
    """The light and dark of a patch of the picture, as a repeating mirrored swatch round 1."""
    x, y, w, h = box
    image = np.asarray(Image.open(HERE / "paint/target.webp").convert("RGB"))[y : y + h, x : x + w].astype(float) / 255
    ratio = image / np.maximum(gaussian_filter(image, (11, 11, 0), mode="reflect"), 0.02)
    return np.clip(ratio, 0.45, 1.9)


SWATCH = {"cloth": weave((455, 850, 110, 90)), "hood": weave((480, 150, 80, 90)), "boot": weave((200, 1265, 110, 70)), "glove": weave((185, 735, 70, 60))}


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
    c *= (1 + 0.16 * rough(p, 7, seed) + 0.09 * noise(p, 70, seed))[:, None]
    c *= (1 + grain * np.sin((x + y) * 900) * np.sin((x - y) * 900))[:, None]
    mix(c, np.asarray(tint) * 1.35 + 0.03, smooth(0.10, 0.45, rough(p, 14, seed + 2)) * 0.22)
    mix(c, [0.40, 0.24, 0.10], smooth(0.12, 0.42, rough(p, 8, seed + 3)) * dirt)
    return c


def hide(p, tint, seed, wear=0.45):
    """Old leather or painted steel: mottled, scuffed light where it rubs, rust in the scratches."""
    c = np.tile(np.asarray(tint, float), (len(p), 1))
    c *= (1 + 0.32 * rough(p, 14, seed) + 0.12 * noise(p, 85, seed))[:, None]
    mix(c, np.asarray(tint) * 1.35 + 0.04, smooth(0.12, 0.45, rough(p, 20, seed + 2)) * wear)
    mix(c, [0.42, 0.26, 0.22], smooth(0.16, 0.34, rough(p, 22, seed + 3)) * 0.6)
    mix(c, np.asarray(tint) * 0.5, line(rough(p, 24, seed + 4), 0.05) * smooth(0.0, 0.3, noise(p, 7, seed + 5)) * 0.4)
    return c


def flesh(q, seed):
    c = np.tile(np.array(FLESH), (len(q), 1)) * (1 + 0.40 * rough(q, 22, seed) + 0.16 * noise(q, 110, seed + 1))[:, None]
    mix(c, [0.26, 0.05, 0.07], smooth(0.05, 0.4, rough(q, 14, seed + 2)) * 0.7)
    mix(c, [0.62, 0.32, 0.26], smooth(0.18, 0.40, rough(q, 30, seed + 3)) * 0.5)
    return c


# Tears the picture leaves to the imagination: piece, middle on his right, radii along x, y, z, seed. Every one on one side only.
TEARS = [("jacket", (-0.300, 0.850, -0.095), (0.09, 0.052, 0.036), 201), ("jacket", (-0.270, 0.985, 0.070), (0.09, 0.030, 0.046), 202), ("jacket", (-0.10, 0.830, 0.250), (0.040, 0.045, 0.08), 203),
         ("leg", (-0.215, 0.570, 0.285), (0.06, 0.046, 0.050), 204), ("leg", (-0.270, 0.470, -0.220), (0.09, 0.034, 0.050), 205), ("leg", (-0.120, 0.560, 0.330), (0.038, 0.060, 0.09), 206),
         ("sleeve", (-0.150, 1.020, 0.330), (0.07, 0.042, 0.050), 207), ("hood", (-0.240, 1.300, -0.150), (0.055, 0.040, 0.09), 210)]


def tears(c, q, kind):
    for name, at, size, seed in TEARS:
        if name == kind:
            torn(c, q, seed, lambda q: 0.30 * (1 - np.linalg.norm((q - at) / size, axis=1)) + 0.22 * noise(q, 34, seed + 1) + 0.10 * noise(q, 90, seed + 8))


def torn(c, q, seed, at=0.30, edge=1.0):
    """Holes with depth and a frayed edge, through which raw skin shows. `at` is a threshold or the hole's own shape."""
    shape = at if callable(at) else lambda q: rough(q, 7, seed) + 0.17 * noise(q, 38, seed + 1) + 0.07 * noise(q, 95, seed + 8) - at
    hole = shape(q)
    under_edge = hole - shape(q + [0, 0.010, 0])  # above 0 below the upper edge, which shades it; the lower edge catches light
    c += (flesh(q, seed + 2) - c) * smooth(0.0, 0.015, hole)[:, None]
    mix(c, [0.13, 0.015, 0.03], smooth(0.11, 0.24, hole + 0.08 * noise(q, 60, seed + 9)) * 0.75)
    mix(c, [0.12, 0.015, 0.03], smooth(0.10, 0.0, hole) * (hole > 0) * (0.55 + 0.45 * smooth(-0.01, 0.03, under_edge)))
    mix(c, [0.62, 0.24, 0.20], smooth(0.09, 0.02, hole) * (hole > 0.012) * smooth(0.0, -0.03, under_edge) * 0.6)
    mix(c, [0.36, 0.13, 0.16], smooth(-0.10, -0.01, hole + 0.10 * noise(q, 90, seed + 6)) * (hole <= 0) * 0.55)
    # Loose pale threads hang over the edge at uneven lengths.
    fray = 0.055 * smooth(0.05, 0.45, noise(q, 210, seed + 7)) + 0.020 * smooth(0.0, 0.4, noise(q, 70, seed + 5))
    mix(c, [0.90, 0.72, 0.36], smooth(-0.030, -0.010, hole) * smooth(0.004, -0.004, hole - fray) * 0.75 * edge)


def stained(c, q, seed, much=0.5):
    """Old plum-coloured blood soaked into the cloth."""
    soak = rough(q, 6.5, seed) + 0.20 * noise(q, 34, seed + 1) + 0.10 * noise(q, 120, seed + 2)
    mix(c, [0.37, 0.18, 0.21], smooth(0.30, 0.40, soak) * much)
    mix(c, [0.46, 0.13, 0.16], smooth(0.42, 0.54, soak) * much)


def suit(q, x, y, seed, tint=YELLOW, swatch="cloth"):
    c = cloth(q, x, y, tint, seed, 0.05, 0.40)
    worn(c, swatch, x, y, 0.9)
    # Creases of heavy cloth: dark in the fold, light on its crest.
    crease(c, np.sin(q[:, 1] * 58 + 7 * rough(q, 7, seed + 9) + 3 * np.sin(q[:, 2] * 17 + q[:, 0] * 11)) * smooth(-0.1, 0.25, noise(q, 7, seed + 10)), 0.16, 0.10)
    return c


def reflective(c, q, d, seed):
    """A sewn-on silver band, d metres from its middle."""
    band = smooth(0.026, 0.022, abs(d))
    c += (cloth(q, q[:, 0], q[:, 2], SILVER, seed, 0.04, 0.3) - c) * (band * 0.95)[:, None]
    mix(c, [0.32, 0.22, 0.14], line(abs(d) - 0.024, 0.004) * 0.6)
    mix(c, [0.80, 0.74, 0.62], line(abs(d) - 0.019, 0.0018) * 0.4)


def under(s):
    """Every piece painted all round in its own coordinates."""
    p, k, (x, y), (across, along) = s.p, s.kind, s.metres.T, s.grid.T
    c = np.zeros((len(p), 3))
    side = s.side

    def on(names, paint):
        m = np.isin(k, names)
        if m.any():
            c[m] = paint(p[m], x[m], y[m], m)

    def jacket(q, x, y, m):
        h, z, rear = q[:, 1], q[:, 2], q[:, 0] < -0.07
        c = suit(q, x, y, 1)
        crease(c, np.sin(h * 40 + 5 * np.sin(z * 14 + 1) + 8 * noise(q, 6, 2)), 0.22, 0.10)
        # A faded olive yoke, a dark plum panel over the chest and between the shoulders.
        yoke = h - 1.075 + 0.02 * np.sin(z * 9)
        c += (suit(q, x, y, 3, OLIVE) - c) * (rear * smooth(0, 0.006, yoke))[:, None]
        thread(c, np.where(rear, yoke, 1), z)
        thread(c, z, h)
        reflective(c, q, np.where(rear, h - 0.92, 1), 4)
        stained(c, q, 5, 0.55)
        torn(c, q, 7, 0.52)
        tears(c, q, "jacket")
        return c * (1 - 0.6 * smooth(0.965, 0.995, along[m]))[:, None]

    on(("jacket",), jacket)

    def collar(q, x, y, m):
        c = suit(q, x, y, 11)
        c += (suit(q, x, y, 13, OLIVE) - c) * smooth(0.02, -0.08, q[:, 0])[:, None]
        stained(c, q, 12, 0.7)
        return c * (0.72 + 0.28 * smooth(1.05, 1.2, q[:, 1]))[:, None]

    on(("collar",), collar)

    def strap(q, x, y, m):
        """Padded harness: quilted plum leather with rolled, stitched edges."""
        edge = along[m]
        c = hide(q, PLUM, 21, 0.35)
        worn(c, "glove", x, y, 0.5)
        mix(c, OLIVE, smooth(1.10, 1.17, q[:, 1]) * smooth(0.25, 0.05, rough(q, 9, 22)) * 0.75)
        mix(c, [0.12, 0.06, 0.09], (line(edge - 0.31, 0.022) + line(edge - 0.69, 0.022)) * 0.7)
        mix(c, [0.58, 0.44, 0.36], (line(edge - 0.35, 0.011) + line(edge - 0.65, 0.011)) * (np.sin(x * 500 + y * 500) > 0) * 0.45)
        mix(c, [0.45, 0.15, 0.17], smooth(0.18, 0.38, rough(q, 11, 23)) * 0.5)
        return c

    on(("strap",), strap)
    on(("pouch",), lambda q, x, y, m: hide(q, PLUM, 26, 0.5) * (0.75 + 0.25 * smooth(0.86, 0.80, q[:, 1]))[:, None])

    def sleeve(q, x, y, m):
        t = along[m]
        c = suit(q, x, y, 31)
        c += (suit(q, x, y, 32, OLIVE) - c) * (smooth(0.30, 0.27, t + 0.03 * np.sin(across[m] * 12.6)))[:, None]
        thread(c, (t - 0.285 + 0.03 * np.sin(across[m] * 12.6)) * 0.5, x)
        crease(c, np.sin(t * 40 + 3 * np.sin(across[m] * 12.6) + 6 * noise(q, 6, 33)) * smooth(0.25, 0.45, t), 0.26, 0.10)
        reflective(c, q, (t - 0.60) * 0.55, 34)
        stained(c, q, 35, 0.95)
        # Faded grey-green ahead, from the shoulder down into the elbow, as the picture has it.
        ahead = smooth(-0.04, 0.06, q[:, 0])
        faded = smooth(-0.06, 0.08, rough(q, 5.5, 39) + 0.35 * noise(q, 26, 40) + 0.10 * ahead + 0.06 * side[m]) * (0.15 + 0.85 * ahead) * smooth(0.80, 0.72, t)
        c += (suit(q, x, y, 32, OLIVE) * 0.92 - c) * (faded * smooth(0.040, 0.055, abs(t - 0.60)) * 0.85)[:, None]
        # Old dirt rubbed into the yellow, as on the chest and the legs beside it.
        mix(c, [0.40, 0.25, 0.13], smooth(-0.05, 0.40, rough(q, 9, 37) + 0.4 * noise(q, 30, 38)) * 0.45)
        c *= 0.90
        # The left arm bears him when he crawls: a hole there would be drawn out to a slit.
        torn(c, q, 36, np.where(side[m] > 0, 0.50, 9))
        tears(c, q, "sleeve")
        # The rags ahead: on his right above the band, on his left on the cuff, where the cloth does not stretch.
        for at, size, seed in (((0.098, 1.064, 0.395), (0.054, 0.027, 0.044), 211), ((0.150, 0.945, -0.428), (0.055, 0.030, 0.046), 212)):
            torn(c, q, seed, lambda q: np.minimum(0.13, 0.22 * (1 - np.linalg.norm((q - at) / size, axis=1)) + 0.34 * noise(q, 30, seed + 1) + 0.16 * noise(q, 80, seed + 8)), 0.45)
        thread(c, (t - 0.76) * 0.5, x)
        return c * (1 - 0.45 * smooth(0.94, 0.98, t))[:, None]

    on(("sleeve",), sleeve)

    def band(q, x, y, m):
        c = cloth(q, x, y, (0.42, 0.27, 0.29), 41, 0.05, 0.1)
        return c * (0.80 + 0.26 * np.sin(across[m] * 330))[:, None]

    on(("band",), band)

    def glove(q, x, y, m):
        """Dead plum skin, the fingers raw red to the nails."""
        finger, t = k[m] == "finger", along[m]
        c = hide(q, (0.41, 0.27, 0.30), 51, 0.45)
        worn(c, "glove", x, y, 0.8)
        red = np.tile([0.55, 0.095, 0.11], (len(q), 1)) * (1 + 0.28 * rough(q, 18, 54) + 0.12 * noise(q, 90, 55))[:, None]
        mix(red, [0.42, 0.05, 0.09], smooth(0.10, 0.40, rough(q, 14, 56)) * 0.6)
        mix(red, [0.72, 0.27, 0.26], smooth(0.16, 0.40, rough(q, 22, 57)) * 0.4)
        c += (red - c) * (finger * smooth(0.36, 0.50, t + 0.10 * noise(q, 30, 58)))[:, None]
        for at in (0.36, 0.62):
            mix(c, [0.30, 0.03, 0.06], finger * (line(t - at + 0.03 * noise(q, 40, 52), 0.016) + line(t - at - 0.05, 0.010) * 0.6) * 0.6)
        # Dark between the fingers.
        beside = np.zeros(len(q))
        for one in (-1, 1):
            u = side[m] == one
            beside[u] = abs(s.n[m][u] @ body.frame(one)[2])
        c *= (1 - finger * 0.55 * smooth(0.60, 0.95, beside))[:, None]
        # Dirty nails on the back of every finger.
        out = np.zeros(len(q))
        for one in (-1, 1):
            u = side[m] == one
            out[u] = -s.n[m][u] @ body.frame(one)[1] + 0.6 * (s.n[m][u] @ body.frame(one)[0])
        nail = finger * smooth(0.35, 0.60, out) * smooth(0.76, 0.80, t) * smooth(0.97, 0.93, t)
        mix(c, [0.40, 0.17, 0.16], nail * 0.75)
        mix(c, [0.24, 0.05, 0.07], finger * smooth(0.35, 0.60, out) * line(t - 0.775, 0.012) * 0.7)
        return c * (1 - 0.35 * smooth(0.12, 0.0, t) * ~finger)[:, None]

    on(("hand", "finger"), glove)

    def trousers(q, x, y, m):
        h, a = q[:, 1], across[m]
        c = suit(q, x, h, 61)
        crease(c, np.sin(h * 62 + 2.4 * np.sin(a * 12.6 + 1) + 8 * noise(q, 5, 62)) * smooth(0.60, 0.46, h), 0.38, 0.14)
        crease(c, np.sin(h * 26 + a * 9 + 5 * noise(q, 5, 63)), 0.18, 0.08)
        thread(c, np.where((q[:, 0] < -0.11) & (h > 0.6), q[:, 2], 1), h)
        leg = k[m] == "leg"
        thread(c, np.where(leg, (a - np.where(side[m] > 0, 0.75, 0.25)) * 0.9, 1), h)
        reflective(c, q, np.where(leg, h - 0.410 - 0.10 * (q[:, 0] + 0.1), 1), 64)
        stained(c, q, 65, 0.50)
        torn(c, q, 67, 0.50)
        tears(c, q, "leg")
        thread(c, h - 0.352, x)
        # Under each leg the seat is one open wound: only seen once that leg is gone.
        for one in (-1, 1):
            wide = np.linalg.norm((q - [-0.056, 0.660, 0.176 * one]) * [0.95, 1, 0.85], axis=1) + 0.012 * noise(q, 40, 75)
            sore = (k[m] == "seat") * smooth(0.088, 0.078, wide)
            mix(c, np.array([0.40, 0.03, 0.035]), sore * 0.97)
            mix(c, [0.72, 0.40, 0.27], sore * line(wide - 0.069, 0.009) * 0.7)
            mix(c, [0.20, 0.01, 0.015], sore * smooth(0.1, 0.5, rough(q, 40, 76)))
        return c * np.where(leg, 1 - 0.55 * smooth(HEMLINE - 0.02, HEMLINE + 0.02, along[m]), 1)[:, None]

    on(("leg", "seat"), trousers)

    def boot(q, x, y, m):
        c = hide(q, LEATHER, 81, 0.6)
        worn(c, "boot", x, y, 0.6)
        h, ahead = q[:, 1], np.zeros(len(q))
        for one, (centre, splay) in body.FOOT.items():
            u = side[m] == one
            d = q[u] - centre
            ahead[u] = d[:, 0] * np.cos(splay) + d[:, 2] * np.sin(splay)
        dark, light = (0.13, 0.07, 0.09), (0.50, 0.36, 0.34)
        # The seam of the toe cap, a yellow piping behind it, the quarters and the heel.
        thread(c, ahead + 0.30 * (h - 0.12) - 0.105, h, dark=dark, light=light)
        mix(c, np.array(YELLOW) * 0.9, line(ahead + 0.30 * (h - 0.12) - 0.075, 0.009) * smooth(0.20, 0.17, h) * 0.8)
        thread(c, ahead - 0.22 * (h - 0.15) + 0.090, h, dark=dark, light=light)
        thread(c, h - 0.205, x, dark=dark, light=light)
        crease(c, np.sin(h * 100 + 6 * noise(q, 9, 84)) * smooth(0.18, 0.22, h), 0.28, 0.12)
        mix(c, [0.44, 0.17, 0.17], smooth(0.20, 0.34, rough(q, 17, 85)) * 0.5)
        mix(c, [0.30, 0.19, 0.15], smooth(0.10, 0.055, h) * 0.55)
        c *= (1 - 0.45 * smooth(0.27, 0.30, h))[:, None]
        # Its top never shows but in a bent knee, where it passes for the trouser leg.
        return c + (suit(q, x, h, 61) * 0.8 - c) * smooth(0.292, 0.300, h)[:, None]

    on(("boot",), boot)

    def sole(q, x, y, m):
        c = hide(q, (0.44, 0.29, 0.25), 87, 0.4)
        crease(c, line(q[:, 1] - 0.046, 0.005), 0.35, 0.0)
        return c * (0.50 + 0.50 * smooth(0.0, 0.03, q[:, 1]))[:, None]

    on(("sole",), sole)

    def tab(q, x, y, m):
        c = suit(q, x, y, 88, (0.66, 0.45, 0.10))
        t = along[m]
        mix(c, [0.40, 0.24, 0.06], smooth(0.24, 0.30, t) * smooth(0.40, 0.34, t) * 0.7 + smooth(0.60, 0.66, t) * smooth(0.76, 0.70, t) * 0.7)
        thread(c, abs(t - 0.5) - 0.13, x)
        c *= (0.62 + 0.46 * smooth(0.50, 0.28, abs(t - 0.5)))[:, None]
        # Its ends are riveted down.
        stud = np.hypot(abs(across[m] - 0.5) - 0.39, (t - 0.5) * 0.45)
        mix(c, [0.16, 0.08, 0.05], smooth(0.062, 0.050, stud) * 0.85)
        mix(c, [0.60, 0.52, 0.46], smooth(0.040, 0.026, stud) * 0.9)
        stained(c, q, 89, 0.4)
        return c

    on(("tab",), tab)

    def hood(q, x, y, m):
        u = body.upright(q)
        # Seen from behind the weave runs straight on over the pole of the hood.
        rear, flank = u[:, 0] < -0.2, abs(u[:, 2]) > 0.12
        x, y = np.where(rear, u[:, 2], np.where(flank, u[:, 0], x)), np.where(rear | flank, u[:, 1], y)
        c = suit(q, x, y, 91, (0.79, 0.60, 0.15), "hood")
        # Faded patches at the back, a stitched seam over the crown, a hem round the face.
        c += (suit(q, x, y, 92, OLIVE) - c) * (smooth(0.02, 0.05, rough(q, 5, 93) - 0.9 * (u[:, 0] + 0.12)) * smooth(0.30, 0.26, u[:, 1]))[:, None]
        crease(c, np.sin(u[:, 0] * 34 + 5 * noise(q, 5, 94) + 4 * u[:, 1]), 0.18, 0.08)
        thread(c, np.where(u[:, 1] > 0.2, u[:, 2] - 0.004, 1), x + y)
        stained(c, q, 95, 0.6)
        tears(c, q, "hood")
        thread(c, (along[m] - 0.10) * 0.5, across[m])
        return c

    on(("hood",), hood)
    on(("lining",), lambda q, x, y, m: cloth(q, x, y, (0.30, 0.19, 0.08), 97) * (0.25 + 0.75 * smooth(0.6, 0.0, along[m]))[:, None])

    def rubber(q, x, y, m):
        c = hide(q, RUBBER, 101, 0.5)
        t = along[m]
        mix(c, [0.10, 0.05, 0.07], line(t - 0.62, 0.02) * 0.7)
        mix(c, [0.55, 0.42, 0.40], line(t - 0.74, 0.03) * 0.35)
        return c * (1 - 0.6 * smooth(0.90, 1.0, t))[:, None]

    on(("filter",), rubber)
    on(("grille",), lambda q, x, y, m: hide(q, (0.20, 0.10, 0.13), 104, 0.4) * (0.5 + 0.7 * (np.sin(q[:, 1] * 520) * np.sin((q[:, 0] - abs(q[:, 2])) * 420) > -0.1))[:, None])

    def hair(q, x, y, m):
        t = along[m]
        around = across[m] * 11
        strand = np.clip(2.6 * rough(np.column_stack([around + 0.8 * np.sin(t * 5), t * 1.3, s.number[m] * 3.7]), 1.0, 121), -1, 1)
        c = np.tile([0.34, 0.135, 0.065], (m.sum(), 1))
        mix(c, [0.80, 0.42, 0.20], smooth(0.05, 0.7, strand) * 0.95)
        c *= (0.62 + 0.75 * smooth(0.0, 0.8, t))[:, None]
        mix(c, [0.10, 0.035, 0.025], smooth(0.0, -0.7, strand) * 0.75)
        fine = np.sin(around * 14 + 3 * np.sin(t * 4 + s.number[m]) + 5 * strand)
        mix(c, [0.16, 0.05, 0.03], smooth(0.20, 0.80, fine) * 0.60)
        return c * (0.85 + 0.35 * ((s.number[m] * 0.618) % 1))[:, None]

    on(("lock",), hair)

    def skin(q, x, y, m):
        c = hide(q * 1.3, (0.39, 0.23, 0.25), 131, 0.5)
        mix(c, [0.50, 0.16, 0.16], smooth(0.10, 0.36, rough(q, 16, 132)) * 0.6)
        crease(c, np.sin(q[:, 1] * 190 + 8 * noise(q, 12, 133)), 0.20, 0.10)
        return c

    on(("head",), skin)
    on(("neck",), lambda q, x, y, m: np.where(q[:, :1] < 0.01, [0.20, 0.13, 0.12], cloth(q, x, y, (0.44, 0.09, 0.10), 135, 0.05, 0.3)) * (0.30 + 0.50 * smooth(1.20, 1.09, q[:, 1]))[:, None])
    # Shade where cloth and limbs lie close: under the arms, on the nape, between the thighs.
    pit = np.isin(k, ("jacket", "sleeve")) * smooth(0.17, 0.04, np.linalg.norm((p - [-0.03, 0.96, 0]) * [1, 0.7, 0] + np.column_stack([np.zeros(len(p)), np.zeros(len(p)), abs(p[:, 2]) - 0.25]), axis=1))
    crotch = np.isin(k, ("leg", "seat")) * smooth(0.10, 0.02, abs(p[:, 2])) * smooth(0.76, 0.66, p[:, 1])
    nape = np.select([k == "jacket", k == "collar"], [0.45, 0.2], 0) * smooth(1.14, 1.20, p[:, 1])
    c *= (1 - 0.45 * np.maximum.reduce([pit, crotch, nape]))[:, None]
    m = k == "stub"
    q = np.array([0.42, 0.022, 0.026]) * (1 + 1.1 * rough(p[m], 34, 181))[:, None]
    # Torn muscle, a rim of fat and skin, a splintered bone off the middle.
    mix(q, [0.50, 0.07, 0.06], smooth(0.05, 0.35, rough(p[m], 60, 183)) * 0.7)
    ragged = along[m] + 0.34 * noise(p[m], 30, 184) + 0.12 * noise(p[m], 80, 185)
    mix(q, [0.70, 0.44, 0.30], line(ragged - 0.40, 0.07) * 0.75)
    mix(q, [0.74, 0.62, 0.48], smooth(0.80, 0.85, ragged) * 0.95)
    mix(q, [0.20, 0.02, 0.02], smooth(0.95, 0.98, ragged) * 0.8)
    c[m] = q
    return c


def seam(c, d, along, strong=1.0):
    """A felled seam that still reads at arm's length: a groove, the raised cloth beside it, two rows of stitches."""
    mix(c, [0.19, 0.105, 0.05], line(d, 0.0052) * 0.80 * strong)
    c *= (1 + 0.13 * strong * smooth(0.0045, 0.0070, abs(d)) * smooth(0.0150, 0.0110, abs(d)))[:, None]
    mix(c, [0.24, 0.14, 0.06], line(abs(d) - 0.0105, 0.0030) * (((along / 0.017) % 1) < 0.62) * 0.62 * strong)


def tailored(s, c):
    """What makes it a sewn suit, laid over the picture too: twill, seams all round, shade under what lies on the cloth."""
    x, y = s.metres.T
    m = np.isin(s.kind, CLOTH)
    # Coarse enough to survive in the half size map the game draws.
    twill = np.sin((x + y) * 2 * np.pi / 0.0190) + 0.6 * np.sin((x - y) * 2 * np.pi / 0.0165)
    c[m] *= (1 + 0.075 * twill[m] * (0.75 + 0.9 * noise(s.p[m], 16, 401)))[:, None]

    # Deep folds where the cloth is gathered, over the knees, in the elbows and round the waist.
    h, wob = s.p[:, 1], 7 * noise(s.p, 5, 411) + 3 * noise(s.p, 11, 412)
    turn = 2 * np.pi * s.grid[:, 0]
    for names, wave, amount in ((("leg", "seat"), np.sin(h * 74 + 2.2 * np.sin(turn * 2 + 1) + wob), smooth(0.33, 0.38, h) * (0.45 + 0.55 * smooth(0.60, 0.50, h))),
                                (("sleeve",), np.sin(s.grid[:, 1] * 38 + 2.0 * np.sin(turn * 2) + wob), smooth(0.20, 0.36, s.grid[:, 1]) * smooth(0.74, 0.66, s.grid[:, 1])),
                                (("jacket",), np.sin(h * 46 + 2.5 * np.sin(turn * 3) + wob), smooth(0.96, 0.84, h)),
                                (("hood",), np.sin(s.p[:, 0] * 44 + h * 18 + wob), np.full(len(h), 0.5))):
        m = np.isin(s.kind, names)
        fold = wave[m] * amount[m] * smooth(-0.45, 0.25, noise(s.p[m], 6, 413))
        c[m] *= (1 - 0.52 * smooth(0.30, 0.95, fold) + 0.26 * smooth(0.25, 0.90, -fold))[:, None]
    # Grime: ground into the seat, the knees, the hems and the cuffs, a film elsewhere.
    m = np.isin(s.kind, CLOTH)
    p, t = s.p[m], s.grid[m, 1]
    dirt = rough(p, 6, 421) + 0.45 * noise(p, 24, 422) + 0.25 * noise(p, 70, 423)
    worst = np.maximum.reduce([(s.kind[m] == "leg") * smooth(0.46, 0.34, p[:, 1]), (s.kind[m] == "sleeve") * smooth(0.60, 0.74, t), (p[:, 0] < -0.15) * smooth(0.86, 0.74, p[:, 1]) * 0.8])
    q = c[m]
    mix(q, [0.36, 0.24, 0.12], smooth(0.18, 0.62, dirt + 0.30 * worst) * (0.42 + 0.25 * worst))
    mix(q, [0.33, 0.17, 0.20], smooth(0.34, 0.62, rough(p, 8, 424) + 0.35 * noise(p, 40, 425)) * 0.55)
    c[m] = q
    m = np.isin(s.kind, CLOTH)

    # The evening leaves the faded cloth white: it is olive.
    m = (s.kind == "hood") | ((s.kind == "sleeve") & (s.grid[:, 1] < 0.52)) | ((s.kind == "jacket") & (s.p[:, 1] > 0.98))
    q = c[m]
    grey = q @ [0.3, 0.59, 0.11]
    wash = smooth(0.26, 0.38, grey) * smooth(0.42, 0.22, (q[:, 1] - q[:, 2]) / np.maximum(q[:, 1], 0.05))
    q += (np.array(OLIVE) / 0.48 * np.minimum(grey, 0.52)[:, None] - q) * wash[:, None] * 0.85
    c[m] = q
    # Under the hood's shadow the picture's chest is all but black: midday shows the yellow between the stains.
    m = (s.kind == "jacket") & (s.p[:, 0] > -0.02)
    c[m] *= (1 + 0.30 * smooth(0.42, 0.18, c[m] @ [0.3, 0.59, 0.11]) * smooth(1.06, 0.98, s.p[m, 1]))[:, None]
    m = np.isin(s.kind, ("strap", "collar"))
    c[m] *= np.minimum(1, 0.40 / np.maximum(c[m] @ [0.3, 0.59, 0.11], 0.05))[:, None]
    # Nor is its orange glow part of the yellow.
    m = np.isin(s.kind, CLOTH)
    q = c[m]
    orange = smooth(0.66, 0.54, q[:, 1] / np.maximum(q[:, 0], 0.05)) * smooth(0.36, 0.48, q[:, 0]) * smooth(0.18, 0.28, q[:, 1] - q[:, 2] + 0.08)
    q += (np.array(YELLOW) / 0.60 * np.minimum(q @ [0.3, 0.59, 0.11], 0.6)[:, None] - q) * orange[:, None] * 0.8
    c[m] = q

    def on(name, paint):
        m = s.kind == name
        q = c[m]
        paint(q, s.p[m], *s.grid[m].T, x[m], y[m], s.side[m])
        c[m] = q

    def jacket(q, p, a, t, x, y, side):
        front, h, z = p[:, 0] > -0.05, p[:, 1], p[:, 2]
        seam(q, z + 0.004 * np.sin(h * 30), h)
        seam(q, np.where(abs(z) > 0.15, p[:, 0] + 0.085, 1), h, 0.8)
        seam(q, h - 0.752 - 0.012 * np.cos(np.arctan2(z, p[:, 0] + 0.1)), x)
        seam(q, np.where(front, 1, h - 1.075 + 0.02 * np.sin(z * 9)), x)
        # The turned-in hem is as plain as the seat: at the back a deep bend shows slivers of it.
        mix(q, np.array(YELLOW) * 0.66, smooth(0.075, 0.045, t) * ~front)

    def sleeve(q, p, a, t, x, y, side):
        long = y.max()
        seam(q, (t - 0.285 + 0.03 * np.sin(a * 12.6)) * long, x)
        seam(q, (t - 0.735) * long, x)
        seam(q, (((a - np.where(side > 0, 0.62, 0.88)) + 0.5) % 1 - 0.5) * x.max() * smooth(0.75, 0.70, t) + (t > 0.75), y, 0.8)

    def leg(q, p, a, t, x, y, side):
        seam(q, (((a - np.where(side > 0, 0.75, 0.25)) + 0.5) % 1 - 0.5) * x.max(), y)
        seam(q, p[:, 1] - 0.362 - 0.10 * (p[:, 0] + 0.1), x)

    def hood(q, p, a, t, x, y, side):
        u = body.upright(p)
        seam(q, np.where(u[:, 1] > 0.12, u[:, 2] - 0.003, 1), u[:, 0] - u[:, 1])
        seam(q, u[:, 0] + 0.135 + 0.10 * (u[:, 1] - 0.2), u[:, 1] + abs(u[:, 2]))
        seam(q, (t - 0.115) * y.max(), x)

    for name, paint in dict(jacket=jacket, sleeve=sleeve, leg=leg, hood=hood).items():
        on(name, paint)

    def strap(q, p, a, t, x, y, side):
        # Its back lies out of the picture's light.
        q *= 1 - smooth(0.02, -0.06, p[:, 0])[:, None] * [0.34, 0.27, 0.26]
        q *= (0.80 + 0.42 * np.exp(-(((t - 0.5) / 0.20) ** 2)))[:, None]
        mix(q, [0.09, 0.04, 0.07], (line(t - 0.28, 0.027) + line(t - 0.72, 0.027)) * 0.75)
        mix(q, [0.60, 0.46, 0.42], (line(t - 0.335, 0.017) + line(t - 0.665, 0.017)) * (((x / 0.016) % 1) < 0.6) * 0.6)
        # A steel slider before the chest.
        d = np.where(p[:, 0] > 0, p[:, 1] - 0.905, 1)
        mix(q, [0.10, 0.06, 0.07], smooth(0.024, 0.021, abs(d)) * 0.8)
        mix(q, [0.56, 0.50, 0.47], smooth(0.018, 0.015, abs(d)) * smooth(0.005, 0.008, abs(d)) * 0.9)

    def pouch(q, p, a, t, x, y, side):
        h = p[:, 1] - 0.846 - 1.6 * (p[:, 2] + 0.158) ** 2 * -1
        mix(q, [0.08, 0.03, 0.05], line(h, 0.007) * 0.85)
        mix(q, [0.58, 0.44, 0.40], line(h - 0.012, 0.0028) * (((x / 0.015) % 1) < 0.6) * 0.6)
        q *= (1 + 0.22 * smooth(0.0, 0.01, h))[:, None]
        mix(q, [0.62, 0.52, 0.44], smooth(0.0105, 0.0085, np.hypot(p[:, 1] - 0.856, p[:, 2] + 0.158)) * (p[:, 0] > 0.08))

    on("strap", strap)
    on("pouch", pouch)
    for name, above, far in (("jacket", ("strap", "pouch"), 0.040), ("leg", ("jacket",), 0.030), ("sleeve", ("band",), 0.030), ("hand", ("band",), 0.022), ("boot", ("tab",), 0.018), ):
        m = s.kind == name
        d, _ = cKDTree(s.p[np.isin(s.kind, above)][::6]).query(s.p[m], distance_upper_bound=far)
        # Not at the back: the top of a leg comes through the seat in a deep bend, and must look like it.
        back = smooth(-0.16, -0.20, s.p[m, 0]) if name == "leg" else 0
        c[m] *= (1 - 0.48 * (1 - back) * smooth(far, far * 0.25, np.minimum(d, far)))[:, None]


def features(s, c):
    """What the game animates on the face: sockets under the burning eyes. The scream itself is the picture's."""
    m = s.kind == "head"
    u, q = body.upright(s.p[m]), c[m]
    z, h, front = abs(u[:, 2]), u[:, 1], u[:, 0] > 0.02
    slant = h - EYE[0] - 0.22 * (z - EYE[1])
    ball = np.hypot((z - EYE[1]) / 0.0265, slant / 0.0150)
    mix(q, [0.17, 0.045, 0.05], smooth(1.50, 1.05, ball) * front * 0.75)
    # The glow spills over the rim of the socket and dies away.
    mix(q, [0.66, 0.055, 0.035], smooth(2.1, 1.05, ball) ** 1.5 * front * 0.92)
    # A closed, bruised lid with its dark slit. build.py lays the burning eye over it.
    mix(q, np.array([0.23, 0.10, 0.12]) * (1 + 0.5 * smooth(-0.010, 0.014, slant))[:, None], smooth(1.08, 0.90, ball) * front)
    mix(q, [0.03, 0.01, 0.015], line(slant + 0.004, 0.0022) * smooth(1.15, 0.95, ball) * front)
    # In the shade of the hood.
    q *= (1 - 0.45 * smooth(0.285, 0.325, h) - 0.4 * smooth(0.085, 0.108, z) * smooth(0.18, 0.21, h))[:, None]
    c[m] = q
    # His right knee: cloth torn open over raw flesh, a deep hole in its middle.
    m = (s.kind == "leg") & (s.side > 0) & (s.p[:, 0] > -0.08)
    p, q = s.p[m], c[m]
    lump = lambda freq, seed: (noise(p + [0.002, 0.004, 0], freq, seed) - noise(p - [0.002, 0.004, 0], freq, seed)) * 2.6
    z, h = (p[:, 2] - KNEE_HOLE[1]) / 0.066, (p[:, 1] - KNEE_HOLE[0]) / 0.112
    # Narrower at the top, with tongues of cloth left standing in it.
    far = np.hypot(z * (1 + 0.35 * h), h)
    hole = 1 - far + 0.62 * noise(p, 21, 501) + 0.34 * noise(p, 58, 502) + 0.12 * noise(p, 130, 509)
    raw = np.array([0.50, 0.125, 0.130]) * (1 + 0.45 * rough(p, 34, 503) + 0.55 * lump(30, 504) + 0.5 * lump(105, 510))[:, None]
    mix(raw, [0.74, 0.36, 0.33], smooth(0.08, 0.36, lump(42, 504) + 0.3 * rough(p, 40, 505)) * 0.55)
    mix(raw, [0.30, 0.05, 0.085], smooth(0.10, 0.45, rough(p, 26, 506)) * 0.55)
    deep = 1 - np.hypot((z + 0.05) / 0.52, (h + 0.18) / 0.34) + 0.42 * noise(p, 34, 507) + 0.25 * noise(p, 90, 511)
    mix(raw, [0.68, 0.23, 0.20], smooth(-0.32, -0.12, deep) * smooth(0.03, -0.06, deep) * (0.35 + 0.5 * (h < -0.18)))
    mix(raw, [0.085, 0.008, 0.014], smooth(-0.02, 0.22, deep) * 0.96)
    # The cloth's upper edge throws its shade on the flesh.
    mix(raw, [0.17, 0.02, 0.03], smooth(0.20, 0.0, hole) * (0.30 + 0.5 * smooth(-0.3, 0.4, h)))
    mix(q, [0.38, 0.13, 0.14], smooth(-0.40, -0.02, hole + 0.3 * noise(p, 45, 512)) * 0.65)
    q += (raw - q) * smooth(0.0, 0.03, hole)[:, None]
    fray = 0.16 * smooth(0.05, 0.45, noise(p, 190, 508))
    mix(q, [0.86, 0.64, 0.28], smooth(-0.060, -0.015, hole) * smooth(0.012, -0.004, hole - fray) * (0.25 + 0.65 * smooth(-0.1, 0.2, noise(p, 30, 513))))
    c[m] = q
    # Along his left thigh the cloth has burst: a long strip of raw flesh, down to the band over the knee.
    m = (s.kind == "leg") & (s.side < 0) & (s.p[:, 0] > -0.16)
    p, q = s.p[m], c[m]
    burst = lambda p: 0.30 * (1 - np.linalg.norm((p - [0.03, 0.560, -0.285]) / [0.080, 0.120, 0.062], axis=1)) + 0.30 * noise(p, 24, 521) + 0.16 * noise(p, 75, 522)
    torn(q, p, 520, lambda p: np.minimum(0.15 + 0.12 * noise(p, 40, 523), burst(p)), 0.5)
    # Strands of muscle run down it, wet on their crests.
    strand = np.sin(p[:, 2] * 260 + 2.6 * np.sin(p[:, 1] * 24) + 9 * noise(p, 14, 524)) * 0.6 + 1.5 * lump(46, 525)
    raw = smooth(0.02, 0.06, burst(p))
    mix(q, [0.19, 0.03, 0.055], smooth(-0.15, -0.75, strand) * raw * 0.65)
    mix(q, [0.72, 0.31, 0.29], smooth(0.35, 0.95, strand) * raw * 0.55)
    c[m] = q
    # Under the chin the hood gives way to the red shirt.
    m = s.kind == "hood"
    q, u = c[m], body.upright(s.p[m])
    shirt = cloth(s.p[m], u[:, 2], u[:, 0], (0.27, 0.055, 0.065), 331, 0.05, 0.3)
    crease(shirt, np.sin(u[:, 0] * 95 + 60 * u[:, 2] ** 2 * 9 + 4 * noise(s.p[m], 9, 333)), 0.45, 0.25)
    q += (shirt - q) * (smooth(0.066, 0.050, u[:, 1] + 0.012 * noise(s.p[m], 40, 332)) * smooth(-0.12, -0.04, u[:, 0]) * smooth(0.125, 0.105, abs(u[:, 2])) * 0.95)[:, None]
    c[m] = q
    # The cuff's roll and the knit show their own cloth: the picture has the glove's shadow there.
    m = s.kind == "sleeve"
    q, t = c[m], s.grid[m, 1]
    q *= (1 + smooth(0.80, 0.86, t) * smooth(0.97, 0.94, t) * np.clip((0.40 / np.maximum(q @ [0.3, 0.59, 0.11], 0.1)) ** 0.75 - 1, 0, 1.0))[:, None]
    turn = 2 * np.pi * s.grid[m, 0]
    crease(q, np.sin(turn * 5 + 26 * t + 5 * noise(s.p[m], 9, 334)) * smooth(0.76, 0.82, t), 0.34, 0.12)
    mix(q, OLIVE, smooth(0.80, 0.84, t) * smooth(0.05, 0.30, rough(s.p[m], 9, 335)) * 0.55)
    mix(q, [0.36, 0.17, 0.19], smooth(0.80, 0.84, t) * smooth(0.16, 0.32, rough(s.p[m], 13, 336)) * 0.6)
    seam(q, (t - 0.885) * s.metres[m, 1].max(), s.metres[m, 0], 0.7)
    c[m] = q
    # A bead chain across the open collar.
    m = np.isin(s.kind, ("jacket", "neck", "collar")) & (s.p[:, 0] > 0.03)
    q, z, h = c[m], s.p[m, 2], s.p[m, 1]
    sag = h - (1.045 + 6.0 * z**2)
    near = abs(z) < 0.135
    mix(q, [0.07, 0.04, 0.05], line(sag, 0.0085) * near * 0.85)
    mix(q, [0.72, 0.68, 0.66], smooth(0.0048, 0.0030, np.hypot(sag, (z * 1.6 + 0.005) % 0.0115 - 0.00575)) * near)
    c[m] = q
    # Under the knit the glove ends in raw flesh, soaking out of the cuff. A lost hand folds this ring shut over the wrist.
    m = s.kind == "hand"
    q, t = c[m], s.grid[m, 1] + 0.03 * rough(s.p[m], 40, 321)
    raw = np.array([0.44, 0.025, 0.03]) * (1 + 1.0 * rough(s.p[m], 34, 322))[:, None]
    mix(raw, [0.68, 0.42, 0.29], line(t - 0.12, 0.018) * 0.7)
    mix(raw, [0.62, 0.20, 0.17], smooth(0.05, 0.35, rough(s.p[m], 60, 323)) * 0.6)
    q += (raw - q) * smooth(0.24, 0.20, t)[:, None]
    c[m] = q
    # Every finger ends in a dirty nail, whether the picture shows it or not.
    m = s.kind == "finger"
    q, t = c[m], s.grid[m, 1]
    out = np.zeros(m.sum())
    for one in (-1, 1):
        u = s.side[m] == one
        ahead, palm, _ = body.frame(one)
        out[u] = s.n[m][u] @ (0.55 * ahead - 0.83 * palm)
    plum = np.array([0.37, 0.235, 0.275]) * (1 + 0.45 * rough(s.p[m], 26, 313) + 0.25 * noise(s.p[m], 90, 314))[:, None]
    red = np.array([0.56, 0.090, 0.120]) * (1 + 0.40 * rough(s.p[m], 34, 311) + 0.20 * rough(s.p[m], 110, 312))[:, None]
    worn(plum, "glove", *s.metres[m].T, 0.7)
    mix(red, [0.80, 0.27, 0.25], smooth(0.35, 0.85, out) * smooth(0.10, 0.40, rough(s.p[m], 40, 315)) * 0.5)
    q = plum + (red - plum) * smooth(0.36, 0.47, t + 0.09 * noise(s.p[m], 40, 316))[:, None]
    mix(q, [0.22, 0.05, 0.08], np.maximum(line(t - 0.33, 0.020), line(t - 0.57, 0.016)) * smooth(0.2, 0.8, out) * 0.38)
    q *= (0.74 + 0.34 * smooth(-0.6, 0.7, out))[:, None]
    # Shade between one finger and the next keeps them apart.
    beside = np.zeros(m.sum())
    for one in (-1, 1):
        u = s.side[m] == one
        beside[u] = abs(s.n[m][u] @ body.frame(one)[2])
    q *= (1 - 0.45 * smooth(0.55, 0.95, beside) * smooth(0.85, 0.55, t))[:, None]
    # Broad nails on the backs of the tips, turned ahead by the curl: a dark bed round a worn, pale plate.
    p, number = s.p[m], s.number[m]
    for k in np.unique(number):
        u = number == k
        a, b = p[u & (t > 0.97)].mean(0), p[u & (t > 0.55) & (t < 0.66)].mean(0)
        ahead, palm, _ = body.frame(s.side[m][u][0])
        way = (a - b) / np.linalg.norm(a - b)
        back = ahead * 0.75 - palm * 0.66
        back -= way * (back @ way)
        back /= np.linalg.norm(back)
        d = p[u] - a
        long, wide = (d @ way + 0.0215) / 0.0165, (d @ np.cross(way, back)) / 0.0150
        ring = (abs(long) ** 2.6 + abs(wide) ** 2.6) ** (1 / 2.6)
        top = smooth(0.0, 0.012, d @ back)
        one = q[u]
        mix(one, [0.17, 0.035, 0.055], smooth(1.32, 1.12, ring) * top * 0.85)
        mix(one, np.array([0.50, 0.27, 0.27]), smooth(1.02, 0.86, ring) * top * 0.95)
        mix(one, [0.72, 0.50, 0.46], np.exp(-((wide - 0.25) / 0.30) ** 2 - ((long + 0.1) / 0.55) ** 2) * smooth(1.0, 0.8, ring) * top * 0.6)
        mix(one, [0.22, 0.10, 0.10], smooth(0.55, 0.95, long) * smooth(1.05, 0.9, ring) * top * 0.6)
        q[u] = one
    c[m] = q


def project(s, view):
    """The picture over the paint underneath, matched to each other piece kind by piece kind."""
    base = under(s)
    (own, a), (twin, b) = view.own, view.twin
    fixed = np.isin(s.kind, ("stub", "lock", "lining", "neck", "tab")) | ((s.kind == "collar") & (s.p[:, 0] < 0.02)) | ((s.kind == "jacket") & (s.p[:, 0] < -0.04) & (s.p[:, 1] > 1.06)) | ((s.kind == "boot") & (s.p[:, 1] > 0.28))
    a, b = np.where(fixed, 0, a), np.where(fixed | np.isin(s.kind, ("finger", "pouch")), 0, b)
    # A sleeve turns away from the picture in every direction, and what it shows there is drawn out to streaks once the arm bends.
    a, b = (np.where(s.kind == "sleeve", 0, v) for v in (a, b))
    # The turned-away half of the face is stretched: his near half serves both sides.
    m = s.kind == "head"
    u = body.upright(s.p)
    lips = m & (u[:, 0] > 0) & (body.mouth(u[:, 2] / MOUTH[1], (u[:, 1] - MOUTH[0]) / MOUTH[2]) < 1.35)
    cuff = np.where(s.kind == "band", smooth(0.30, 0.42, s.grid[:, 1]), 1)
    a, b = a * cuff, b * cuff
    # Before his right thigh the picture has only the hand.
    a = np.where((s.kind == "leg") & (s.side > 0), a * smooth(0.585, 0.510, s.p[:, 1]), a)
    a = np.where(m & ~lips & (u[:, 2] < 0), a * smooth(-0.050, 0.0, u[:, 2]), a)
    a = np.where(lips, np.maximum(a, 0.98), a)
    # His wounds stay where the picture has them: the far leg does not repeat the near knee.
    b = np.where((s.kind == "leg") & (s.p[:, 0] > -0.10), b * 0.25, b)
    share = b * (1 - a)
    seen = a + share
    shown = (own * a[:, None] + twin * share[:, None]) / np.maximum(seen, 1e-6)[:, None]
    for names in [("leg", "seat"), ("head",), ("jacket", "collar"), ("hand",), ("hood",), *((k,) for k in ("sleeve", "strap", "finger", "band", "boot", "sole", "tab", "filter", "pouch"))]:
        m = np.isin(s.kind, names)
        good = m & (seen > 0.7)
        if good.sum() < 200:
            continue
        gain = np.median(shown[good].mean(1)) / np.median(base[good].mean(1))
        print(names[0], int(good.sum()), gain.round(2))
        base[m] *= np.clip(gain, 0.7, 1.4)
    return base + (shown - base) * smooth(0.05, 0.75, seen)[:, None]


def finish(c, kind):
    """The game's flat midday light eats contrast and colour."""
    c = np.clip(c, 0, 1)
    grey = (c @ [0.3, 0.59, 0.11])[:, None]
    c = grey + (c - grey) * np.where(np.isin(kind, ("finger", "strap", "boot")), 0.92, np.where(np.isin(kind, CLOTH), 0.93, 1.04))[:, None]
    c *= np.where(np.isin(kind, ("hand", "band")), 0.80, np.where(np.isin(kind, ("boot", "sole")), 0.88, 1))[:, None]
    # His cloth stays yellow in its folds; only stains are dark.
    warm = smooth(0.25, 0.50, (c[:, 1] - c[:, 2]) / np.maximum(c[:, 0], 0.05)) * np.isin(kind, CLOTH)
    c *= (1 + warm * (np.clip((0.52 / np.maximum(c @ [0.3, 0.59, 0.11], 0.08)) ** 0.30, 1, 1.22) - 1))[:, None]
    # Midday turns his lemon yellow into orange.
    yellow = smooth(0.12, 0.35, c[:, 1] - c[:, 2])[:, None]
    c = c * (1 + yellow * ([-0.060, 0.030, 0.0] * np.ones(3)))
    return np.clip((c * 1.10 - 0.34) * 1.08 + 0.34, 0, 1)


def take_over(s, source, lod):
    """Coarse surfaces sit off LOD0's: hand them its finished colour. The face is laid flat onto its planes."""
    pool_kind = source["k"]
    for names in GROUPS:
        rows, pool = np.isin(s.kind, names), np.isin(pool_kind, names)
        if rows.any():
            _, pick = cKDTree(np.c_[source["p"][pool], source["n"][pool] * 0.03]).query(np.c_[s.p[rows], s.n[rows] * 0.03], k=5 if lod == 1 else 10)
            s.colour[rows] = source["c"][pool][pick].mean(1)
    # The harness is only paint this far away.
    m = np.isin(s.kind, ("jacket", "collar")) & (s.p[:, 1] > 0.74)
    p = s.p[m]
    back, front, wide = (np.interp(p[:, 1], body.TRUNK[:, 0], body.TRUNK[:, k]) for k in (1, 2, 3))
    turn = np.degrees(np.arctan2(abs(p[:, 2]) / wide, (2 * p[:, 0] - back - front) / (front - back)))
    rear, ahead = body.STRAP[:4], body.STRAP[4:][::-1]
    at = np.where(turn > 95, np.interp(p[:, 1], rear[:, 1], rear[:, 0]), np.interp(p[:, 1], ahead[:, 1], ahead[:, 0]))
    band = smooth(0.056, 0.040, np.radians(abs(turn - at)) * wide)
    band = np.maximum(band * ((turn < 95) | (p[:, 1] > body.BELT)), smooth(0.034, 0.024, abs(p[:, 1] - body.BELT)) * smooth(40, 44, turn))
    s.colour[m] += (hide(p, np.array(PLUM) * 0.95, 21, 0.2) - s.colour[m]) * band[:, None] * 0.92
    if lod == 2:
        # The rim of the seat is cloth; the wound of a lost leg starts under it.
        m = s.kind == "seat"
        s.colour[m] += (np.array(YELLOW) * 0.75 - s.colour[m]) * smooth(0.60, 0.30, s.grid[m, 1])[:, None]
        m = s.kind == "hand"
        s.colour[m] += (np.array([0.45, 0.05, 0.05]) - s.colour[m]) * smooth(0.12, 0.07, s.grid[m, 1])[:, None]
    m = s.kind == "head"
    u, w = body.upright(s.p[m]), body.upright(source["p"])
    pool = pool_kind == "head"
    flat = lambda q: np.column_stack([np.arctan2(q[:, 2], q[:, 0] + 0.05) * 0.16, q[:, 1]])
    _, pick = cKDTree(flat(w[pool])).query(flat(u), k=4)
    q = source["c"][pool][pick].mean(1)
    s.colour[m] = q
    s.colour[s.kind == "stub"] = [0.45, 0.05, 0.05]
    # Behind hem and cuff it is dark.
    m = np.isin(s.kind, ("leg", "sleeve")) & (s.grid[:, 1] > 0.81)
    s.colour[m] *= 0.35
    # Under the hood it is dark, with a rim of copper hair over the brow.
    m = s.kind == "lining"
    u = body.upright(s.p[m])
    s.colour[m] = np.array([0.11, 0.055, 0.05]) + np.array([0.33, 0.13, 0.03]) * (smooth(0.27, 0.33, u[:, 1]) * smooth(0.0, 0.05, u[:, 0]))[:, None]


def behind(p, names, n, lod):
    """Seat and thighs are two sheets of one pair of trousers: at the back they take the same light, or their crossing reads as a flap."""
    if lod:
        return n
    one = np.column_stack([-np.ones(len(p)), np.full(len(p), -0.10), p[:, 2] * 2.6])
    one /= np.linalg.norm(one, axis=1)[:, None]
    share = np.isin(names, ("seat", "leg")) * smooth(0.53, 0.61, p[:, 1]) * smooth(-0.14, -0.21, p[:, 0]) * (n @ [-1, 0, 0] > -0.2) * 0.85
    n = n + (one - n) * share[:, None]
    return n / np.maximum(np.linalg.norm(n, axis=1), 1e-9)[:, None]


def surface(lod):
    size = SIZE[lod]
    sculpted = body.sculpt(lod)
    points, faces, uv, _, _, _, number = sculpted
    uv = np.column_stack([uv[:, 0], 1 - uv[:, 1]])[faces]
    s = kit.Spot(sculpted, uv, size)
    _, s.face, s.bary = kit.texels(faces, uv, size)
    middle = np.bincount(number, points[:, 2]) / np.bincount(number)
    s.side = np.where(middle > 0, 1, -1)[s.number]
    saved = CACHE / "inf.hazmat.paint.npz"
    if lod == 0:
        c = project(s, View(sculpted, s))
        tailored(s, c)
        features(s, c)
        # Inside the hems it is dark.
        c *= 1 - 0.78 * ((s.kind == "leg") * smooth(HEMLINE, HEMLINE + 0.05, s.grid[:, 1]))[:, None]
        s.colour = finish(c, s.kind)
        # What only shows inside a hem or a collar is no outside to a coarser body.
        along = s.grid[:, 1]
        kind = np.where(((s.kind == "sleeve") & (along > 0.88)) | ((s.kind == "jacket") & ((along < 0.06) | (along > 0.95))) | ((s.kind == "hand") & (along < 0.30)) | ((s.kind == "leg") & (along > HEMLINE)) | ((s.kind == "boot") & (s.p[:, 1] > 0.285)), "inside", s.kind)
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
    (CACHE / f"inf.hazmat.finish.lod{lod}.json").write_text(json.dumps(dict(normals=behind(points, names, kit.shading(sculpted[0]), lod).tolist(), kind=[str(k) for k in names[faces[:, 0]]])))
    order = np.argsort(-weights, axis=1)[:, :4]
    top = np.take_along_axis(weights, order, 1)
    state.update(points=points, faces=faces, uv=uv, texture=texture, rgb=rgb, indices=order, weights=top / top.sum(1, keepdims=True))
    return state
