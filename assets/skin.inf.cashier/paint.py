"""Atlas of the cashier, taken from her target picture.

paint/target.webp shows the figure bench's idle view; paint/pose.npz holds that camera and
the posed body (bind and posed points). Each limb is laid into the picture with its own
marks. What the camera cannot see takes the picture's colour for the same paint of the scan.
LOD1 and LOD2 take over LOD0's finished surface.

Called by tools/blender/figures/surface_transfer.py per LOD, LOD0 first.
"""
from pathlib import Path

import numpy as np
import xatlas
import fast_simplification
from numba import njit
from PIL import Image
from scipy.interpolate import RBFInterpolator
from scipy.ndimage import binary_closing, binary_opening, distance_transform_edt, gaussian_filter, label, map_coordinates, maximum_filter
from scipy.sparse import coo_matrix
from scipy.sparse.csgraph import connected_components
from scipy.spatial import cKDTree

HERE = Path(__file__).resolve().parent
CACHE = HERE.parents[1] / ".cache/assets/figures"
W, H = 1020, 1542
# The bench view in which the marks were read.
SEEN_W, SEEN_H = 700, 1059
SIZE = [2048, 512, 256]
HEAD, BODY, ARM_A, ARM_B, LEG_A, LEG_B, FOOT_A, FOOT_B = range(8)
# Spots of the posed body in the bench view and the same spots in the picture.
MARKS = {
    HEAD: [((373, 284), (501, 440)), ((442, 300), (604, 464)), ((400, 324), (555, 502)), ((364, 372), (481, 547)), ((423, 345), (571, 525)),
           ((396, 355), (526, 533)), ((392, 376), (523, 583)), ((381, 397), (517, 606)), ((343, 60), (450, 105)), ((459, 84), (621, 152)),
           ((196, 233), (207, 390)), ((547, 214), (739, 362)), ((213, 288), (226, 463)), ((373, 231), (534, 340)), ((510, 288), (688, 407)),
           ((304, 307), (383, 407))],
    BODY: [((226, 373), (269, 604)), ((433, 389), (560, 604)), ((357, 416), (476, 694)), ((307, 504), (406, 765)), ((402, 477), (542, 735)),
           ((248, 574), (308, 833)), ((402, 547), (538, 827)), ((238, 774), (317, 1174)), ((479, 742), (648, 1104)), ((318, 751), (412, 1115))],
    ARM_A: [((147, 509), (162, 756)), ((244, 547), (272, 840)), ((153, 565), (166, 843)), ((122, 624), (120, 927)), ((228, 624), (269, 940)),
            ((190, 685), (224, 1018)), ((226, 385), (275, 620))],
    ARM_B: [((521, 486), (729, 726)), ((469, 556), (638, 837)), ((591, 533), (813, 824)), ((646, 565), (903, 863)), ((616, 606), (852, 930)),
            ((524, 520), (703, 772)), ((433, 395), (560, 610))],
    LEG_A: [((157, 801), (183, 1154)), ((188, 742), (219, 1065)), ((270, 827), (373, 1227)), ((262, 700), (300, 1010))],
    LEG_B: [((492, 792), (619, 1210)), ((353, 798), (398, 1194)), ((470, 740), (610, 1110))],
    FOOT_A: [((199, 970), (233, 1415)), ((153, 938), (177, 1367)), ((258, 927), (323, 1362)), ((210, 857), (242, 1283))],
    FOOT_B: [((542, 909), (681, 1384)), ((473, 927), (597, 1420)), ((362, 901), (412, 1356)), ((473, 820), (558, 1266))],
}


@njit
def raster(tri, w, h):
    face = np.full((h, w), -1, np.int32)
    depth = np.full((h, w), -1e9)
    bary = np.zeros((h, w, 3))
    for i in range(len(tri)):
        a, b, c = tri[i]
        det = (b[0] - a[0]) * (c[1] - a[1]) - (b[1] - a[1]) * (c[0] - a[0])
        if abs(det) < 1e-9:
            continue
        for y in range(max(0, int(min(a[1], b[1], c[1]) - 1)), min(h - 1, int(max(a[1], b[1], c[1]) + 1)) + 1):
            for x in range(max(0, int(min(a[0], b[0], c[0]) - 1)), min(w - 1, int(max(a[0], b[0], c[0]) + 1)) + 1):
                px, py = x + 0.5, y + 0.5
                s = ((px - a[0]) * (c[1] - a[1]) - (py - a[1]) * (c[0] - a[0])) / det
                t = ((b[0] - a[0]) * (py - a[1]) - (b[1] - a[1]) * (px - a[0])) / det
                if min(s, t, 1 - s - t) < -1e-4:
                    continue
                z = (1 - s - t) * a[2] + s * b[2] + t * c[2]
                if z > depth[y, x]:
                    depth[y, x], face[y, x] = z, i
                    bary[y, x, 0], bary[y, x, 1], bary[y, x, 2] = 1 - s - t, s, t
    return face, depth, bary


def sample(image, x, y):
    return np.stack([map_coordinates(image[:, :, i], [y, x], order=1, mode="nearest") for i in range(3)], 1)


def noise(p, freq, seed):
    """Smooth value noise in [-0.5, 0.5]."""
    q = p * freq + seed * 17.31
    base = np.floor(q)
    t = q - base
    t = t * t * (3 - 2 * t)
    out = 0.0
    for k in range(8):
        o = np.array([k & 1, k >> 1 & 1, k >> 2 & 1])
        h = np.sin((base + o) @ [127.1, 311.7, 74.7]) * 43758.5453
        out = out + (h - np.floor(h)) * np.prod(np.where(o, t, 1 - t), axis=1)
    return out - 0.5


def smoothstep(a, b, x):
    t = np.clip((x - a) / (b - a), 0, 1)
    return t * t * (3 - 2 * t)


def vertex_normals(points, faces):
    # Welded by place, so seams do not split the shading.
    _, weld = np.unique(np.round(points, 4), axis=0, return_inverse=True)
    weld = weld.ravel()
    normal = np.zeros((weld.max() + 1, 3))
    cross = np.cross(points[faces[:, 1]] - points[faces[:, 0]], points[faces[:, 2]] - points[faces[:, 0]])
    for k in range(3):
        np.add.at(normal, weld[faces[:, k]], cross)
    normal /= np.maximum(np.linalg.norm(normal, axis=1, keepdims=True), 1e-12)
    return normal[weld]


def groups(s):
    """Limb of each point from its strongest joint. Arm A and leg A lie left in the picture."""
    names = list(s["rest"])
    strongest = np.array([names[i] for i in s["indices"][np.arange(len(s["points"])), s["weights"].argmax(1)]])
    right = np.array([n.endswith("R") for n in strongest])
    out = np.full(len(strongest), BODY)
    out[strongest == "head"] = HEAD
    for kind, prefixes in ((ARM_A, ("arm", "foreArm", "hand")), (LEG_A, ("leg", "shin")), (FOOT_A, ("foot",))):
        mine = np.array([n.rstrip("LR") in prefixes for n in strongest])
        out[mine] = kind + ~right[mine]  # the rig's right side lies left in the picture
    return out


def screen(s):
    """The mesh in the picture's pose: screen pixel (bench view) and depth, posed points, eye."""
    pose = np.load(HERE / "paint/pose.npz")
    _, near = cKDTree(pose["bind"]).query(s["points"])
    posed = pose["posed"][near] + (s["points"] - pose["bind"][near])
    clip = np.c_[posed, np.ones(len(posed))] @ (pose["proj"] @ pose["view"]).T
    ndc = clip[:, :3] / clip[:, 3:]
    pixel = np.column_stack([(ndc[:, 0] + 1) / 2 * SEEN_W, (1 - ndc[:, 1]) / 2 * SEEN_H, -clip[:, 3]])  # depth in metres
    return pixel, posed, np.linalg.inv(pose["view"])[:3, 3]


def texels(faces, uv, size):
    flat = np.zeros((len(faces), 3, 3))
    flat[:, :, 0] = uv[:, :, 0] * size
    flat[:, :, 1] = (1 - uv[:, :, 1]) * size
    face, _, bary = raster(flat, size, size)
    used = face >= 0
    return used, face[used], bary[used]


def unwrap(faces, points, group, size):
    """New charts; face and hands get more texels than the cloth."""
    gain = np.array([1.9, 1.0, 1.2, 1.2, 0.95, 0.95, 1.0, 1.0])
    kind = group[faces[:, 0]]
    keys, index = np.unique(np.c_[faces.reshape(-1), np.repeat(kind, 3)], axis=0, return_inverse=True)
    spread = points[keys[:, 0]] * gain[keys[:, 1]][:, None] + keys[:, 1:] * [10.0, 0, 0]
    atlas = xatlas.Atlas()
    atlas.add_mesh(spread.astype(np.float32), index.reshape(-1, 3).astype(np.uint32))
    charts, pack = xatlas.ChartOptions(), xatlas.PackOptions()
    charts.max_iterations, charts.max_cost = 2, 8 if size > 1000 else 24
    pack.padding, pack.resolution, pack.bruteForce = 4 if size > 1000 else 2, size, size < 1000
    atlas.generate(charts, pack)
    _, tris, uv = atlas[0]
    uv = uv[tris].astype(float)
    uv[:, :, 1] = 1 - uv[:, :, 1]
    return uv


def shade(s, faces_of, bary):
    """The scan's own paint under each texel."""
    uv = (s["uv"][faces_of] * bary[:, :, None]).sum(1)
    h, w = s["texture"].shape[:2]
    return sample(s["texture"], uv[:, 0] * w - 0.5, (1 - uv[:, 1]) * h - 0.5)


# The rolled sleeves end this far out along her arms (metres, bind pose).
SLEEVE = 0.28
SKIN, HAIR, SHIRT, STRAP, APRON, TROUSERS, SHOE, SOLE, GORE = range(9)
# Colours read off the target picture.
PAINT = np.array([
    (0.55, 0.53, 0.39), (0.25, 0.075, 0.062), (0.70, 0.60, 0.545), (0.33, 0.10, 0.08), (0.46, 0.10, 0.09),
    (0.21, 0.14, 0.11), (0.44, 0.10, 0.08), (0.80, 0.74, 0.69), (0.36, 0.03, 0.03),
])


def garments(old, where, normal, mine):
    """Which garment each texel is, from the scan's flat drawing and its place on the body."""
    r, g, b = old.T
    x, y, z = where.T
    light = old @ [0.3, 0.59, 0.11]
    red = (r > 0.45) & (g < r * 0.42)
    deep = (r > 0.2) & (g < r * 0.45) & (b < r * 0.5)
    white = (np.minimum(g, b) > 0.45) & (r - b < 0.3)
    head, arm = mine == HEAD, np.isin(mine, (ARM_A, ARM_B))
    leg, foot = np.isin(mine, (LEG_A, LEG_B)), np.isin(mine, (FOOT_A, FOOT_B))
    kind = np.full(len(old), TROUSERS)
    upper = (mine == BODY) | arm
    kind[upper & (y > 0.53)] = SHIRT
    kind[upper & (y > 0.53) & ~white & ~red & (light < 0.42) & (np.abs(z) < 0.1)] = STRAP
    kind[upper & (y > 0.53) & red] = SHIRT
    kind[deep & (mine == BODY) & (y > 0.27) & (y < 0.75) & (x > 0.0)] = APRON
    # The bib stands on her chest between the straps.
    kind[(mine == BODY) & (y > 0.5) & (y < 0.71) & (np.abs(z) < 0.095) & (normal[:, 0] > 0.3)] = APRON
    kind[red & leg & (y > 0.27) & (x > 0.0)] = APRON
    kind[red & (mine == BODY) & (y > 0.6) & (np.abs(z) < 0.1)] = STRAP
    # Bare skin: the forearms and fists below the rolled sleeve.
    kind[arm] = np.where(np.abs(z[arm]) > SLEEVE, SKIN, SHIRT)
    # Skin of the head is light and peach; everything darker is her hair.
    face_skin = head & (((r > 0.72) & (g > 0.34) & (x > 0.05) & (y < 1.19)) | ((x > 0.08) & (y < 1.14) & (r > 0.6) & (g > 0.3)))
    neck = head & (y < 1.0) & (np.abs(z) < 0.075) & (x > 0.0)
    kind[head] = HAIR
    kind[face_skin | neck] = SKIN
    collar = head & (np.hypot(x + 0.02, z - 0.02) < 0.105)
    kind[collar & white & (y < 0.945) & ~neck] = SHIRT
    kind[collar & (y < 0.91) & ~neck] = SHIRT
    kind[head & white & (y < 0.905) & ~neck] = SHIRT
    # The tops of her shoulders move with the head but wear the shirt.
    kind[head & (y < 0.925) & (normal[:, 1] > 0.2) & (x > -0.22) & ~neck] = SHIRT
    # Under the fringe is hair, not forehead.
    kind[head & (y > 1.165) & (kind == SKIN)] = HAIR
    kind[head & red & (x > 0.09) & (y < 1.1)] = GORE
    kind[foot] = np.where(white[foot] | (y[foot] < 0.045), SOLE, SHOE)
    # The cuffs ride on the foot joint but stay trouser cloth; the apron is tied round the waist.
    kind[foot & (y > 0.155)] = TROUSERS
    kind[leg & (y < 0.155)] = SHOE
    # Behind, both straps run down from the collar and cross to the tie at her waist.
    back = (mine == BODY) & (normal[:, 0] < 0.25) & (x < 0.03) & (y > 0.52)
    kind[back] = SHIRT
    kind[back & (np.abs(np.abs(z - 0.01) - (0.03 + (y - 0.52) * 0.17)) < 0.016) & (y < 0.9)] = STRAP
    kind[(mine == BODY) & (np.abs(y - 0.53) < 0.02)] = STRAP
    out = PAINT[kind]
    # The scan's own folds and shading, relative to each garment's usual lightness.
    for k in range(len(PAINT)):
        rows = kind == k
        if rows.any():
            mean = np.median(light[rows])
            out[rows] *= np.clip(light[rows] / max(mean, 0.05), 0.6, 1.25)[:, None] ** (0.8 if k == HAIR else 0.25 if k == SHIRT else 0.45)
    return out, kind


def strand_paint(across, along, ramp):
    """Fine strands along a lock, in the picture's own hair colours (dark, middle, light)."""
    p = lambda a, b, seed: noise(np.column_stack([across * a, along * b, np.full(len(across), 0.37)]), 1.0, seed)
    lock = p(70, 7, 3)
    tone = 0.54 + 0.8 * lock + 0.55 * p(260, 14, 4) + 0.4 * p(620, 26, 5)
    tone = np.clip(tone, 0, 1)[:, None]
    low, middle, high = ramp
    return np.where(tone < 0.5, low + (middle - low) * tone * 2, middle + (high - middle) * (tone * 2 - 1))


def hair_paint(where, ramp):
    """Combed up to the bun, which is wound round itself."""
    x, y, z = where.T
    turn = np.arctan2(z - 0.02, x + 0.06)
    radius = np.hypot(z - 0.02, x + 0.06)
    wave = noise(where, 9, 31) * 0.05 + noise(where, 24, 32) * 0.012
    combed = strand_paint(turn * 0.15 + wave, y - radius * 0.6, ramp)
    wound = strand_paint(y * 0.8 + turn * 0.03 + wave, turn * 0.09, ramp)
    bun = smoothstep(1.225, 1.265, y + noise(where, 20, 33) * 0.03)[:, None]
    return combed + (wound - combed) * bun


def details(out, where, normal, mine, kind):
    """Weave, grime, blood, stitching and her hair strands on top of the flat garments."""
    x, y, z = where.T
    cloth = np.isin(kind, (SHIRT, APRON, TROUSERS, STRAP, SHOE, SOLE))
    grain = noise(where, 190, 2) * 0.14 + noise(where, 55, 1) * 0.1 + noise(where, 18, 4) * 0.12
    out = out * (1 + grain * np.where(cloth, 1.0, 0.6))[:, None]
    blot = noise(where, 14, 11) + 0.45 * noise(where, 45, 12)
    for k, level, colour in ((SHIRT, 0.27, (0.5, 0.04, 0.03)), (SOLE, 0.25, (0.45, 0.05, 0.04)), (SKIN, 0.32, (0.45, 0.06, 0.04)),
                             (APRON, 0.3, (0.24, 0.04, 0.03)), (TROUSERS, 0.22, (0.19, 0.1, 0.08)), (SHOE, 0.28, (0.3, 0.04, 0.03))):
        hit = smoothstep(level, level + 0.07, blot) * (kind == k) * 0.85
        out += (colour - out) * hit[:, None]
    # The rolled sleeve ends in a cuff all round the arm.
    gap = SLEEVE - np.abs(z)
    cuff = np.isin(mine, (ARM_A, ARM_B)) & (kind == SHIRT)
    out[cuff] *= (1 - 0.45 * smoothstep(0.006, 0.002, gap) - 0.3 * smoothstep(0.004, 0.001, np.abs(gap - 0.032)))[cuff, None]
    # Fists are dipped red.
    fists = np.isin(mine, (ARM_A, ARM_B)) * smoothstep(0.6, 0.55, y) * smoothstep(-0.15, 0.2, noise(where, 40, 5))
    out += ((0.5, 0.04, 0.03) - out) * (fists * 0.85)[:, None]
    # A dark rim follows the apron wherever it ends, so it reads as its own cloth.
    apron, other = np.flatnonzero(kind == APRON), np.flatnonzero((kind != APRON) & (kind != STRAP))
    if len(apron):
        gap = cKDTree(where[other]).query(where[apron], distance_upper_bound=0.03)[0]
        out[apron] *= (1 - 0.4 * smoothstep(0.006, 0.002, gap))[:, None]
    seam = (kind == TROUSERS) * smoothstep(0.006, 0.002, np.abs(x + 0.02)) * (np.abs(z) > 0.2)
    out *= (1 - 0.35 * seam)[:, None]
    # Soft folds bunch over the shoes.
    fold = np.sin(y * 150 + 3 * np.sin(np.arctan2(np.abs(z) - 0.13, x + 0.04) * 2))
    bunch = (kind == TROUSERS) * smoothstep(0.36, 0.25, y)
    out *= (1 + bunch * np.where(fold > 0, 0.1, 0.2) * fold)[:, None]
    # White laces across the top of each shoe.
    for foot in (FOOT_A, FOOT_B):
        shoe = (mine == foot) & (kind == SHOE)
        if shoe.any():
            middle = np.median(where[mine == foot], 0)
            lace = shoe * (normal[:, 1] > 0.3) * smoothstep(0.034, 0.022, np.abs(z - middle[2])) * (x > middle[0]) * (x < middle[0] + 0.065) * (np.sin((x - middle[0]) * 330) > 0.35)
            out += ((0.86, 0.82, 0.78) - out) * (lace * 0.9)[:, None]
            # A dark heel patch and a darker foxing line behind.
            heel = shoe * (normal[:, 0] < -0.3)
            tab = heel * smoothstep(0.018, 0.014, np.abs(z - middle[2])) * (y > 0.06)
            out += ((0.24, 0.08, 0.07) - out) * (tab * 0.5)[:, None]
            out *= (1 - 0.45 * heel * smoothstep(0.006, 0.002, np.abs(np.abs(z - middle[2]) - 0.024)))[:, None]
    return np.clip(out, 0, 1)


def hem(out, where, normal, kind):
    """The skirt of the apron as one clean panel: stitched along its free edges, no red scraps beside it."""
    x, y, z = where.T
    red = out[:, 0] > out[:, 1] * 1.9
    skirt = (kind == APRON) & red & (normal[:, 0] > 0.15) & (x > 0.05) & (y > 0.2) & (y < 0.62)
    cell = 0.003
    grid = np.zeros((160, 160), bool)
    at = lambda rows: (((y[rows] - 0.17) / cell).astype(int).clip(0, 159), ((z[rows] + 0.24) / cell).astype(int).clip(0, 159))
    grid[at(skirt)] = True
    ball = np.hypot(*np.mgrid[-9:10, -9:10]) < 9
    grid = binary_opening(binary_closing(grid, ball[3:16, 3:16]), ball)
    parts, _ = label(grid)
    grid = parts == np.bincount(parts[parts > 0]).argmax()
    grid = gaussian_filter(grid.astype(float), 3) > 0.5
    inside, outside = (gaussian_filter(distance_transform_edt(m) * cell, 1.5) for m in (grid, ~grid))
    row, column = (y - 0.17) / cell - 0.5, (z + 0.24) / cell - 0.5
    deep, off = (map_coordinates(m, [row, column], order=1, mode="nearest") for m in (inside, outside))
    cloth = np.isin(kind, (APRON, TROUSERS)) & (x > 0.0) & (y < 0.47)
    brown = np.median(out[(kind == TROUSERS) & ~red], 0)
    light = out @ [0.3, 0.59, 0.11]
    scrap = cloth * red * smoothstep(0.004, 0.016, off)
    out += (brown * (light / max(np.median(light[cloth & red]), 0.05)).clip(0.7, 1.2)[:, None] - out) * scrap[:, None] * 0.9
    front = (kind == APRON) & (normal[:, 0] > 0.1) & (x > 0.05) & (y < 0.5)
    dash = front * smoothstep(0.003, 0.0014, np.abs(deep - 0.013)) * (np.sin((y - z) * 380) > -0.4)
    out += ((0.74, 0.44, 0.35) - out) * (dash * 0.75)[:, None]


def rim_lit(c):
    return (c[:, 0] - c[:, 2] > 0.24) & (c[:, 1] > c[:, 0] * 0.5)


def paint_lod0(s, faces, uv, group):
    points = s["points"]
    target = np.asarray(Image.open(HERE / "paint/target.webp").convert("RGB")).astype(float) / 255
    # The open mouth carries the scream: ivory teeth in a dark throat, also at game size.
    yy, xx = np.mgrid[0:H, 0:W]
    mouth = smoothstep(1.2, 0.8, np.hypot((xx - 526) / 52, (yy - 558) / 46))
    light = target @ [0.3, 0.59, 0.11]
    teeth = mouth * smoothstep(0.34, 0.52, light) * smoothstep(0.55, 0.78, target[:, :, 1] / np.maximum(target[:, :, 0], 0.01))
    target += ([0.98, 0.9, 0.7] - target) * (teeth * 0.75)[:, :, None]
    target *= 1 - 0.3 * (mouth * smoothstep(0.3, 0.14, light))[:, :, None]
    # The game draws her glowing eyes: the painted ones under them are dark sockets, or she has four.
    for x, y in ((502, 439), (603, 464)):
        ball = (np.hypot((xx - x) / 50, (yy - y) / 34) < 1) & (target[:, :, 0] > 0.62) & (target[:, :, 1] < target[:, :, 0] * 0.62)
        ball = gaussian_filter(maximum_filter(ball.astype(float), 7), 2)
        target += ([0.15, 0.035, 0.035] - target) * ball[:, :, None]
    pixel, posed, eye = screen(s)
    used, face, bary = texels(faces, uv, SIZE[0])
    at = lambda values: (values[faces[face]] * bary[:, :, None]).sum(1)
    unit = lambda v: v / np.maximum(np.linalg.norm(v, axis=1, keepdims=True), 1e-9)
    where, normal, spot = at(points), unit(at(vertex_normals(points, faces))), at(pixel)
    facing = (unit(at(vertex_normals(posed, faces))) * unit(eye - at(posed))).sum(1)
    mine = group[faces[face, 0]]
    _, depth, _ = raster(pixel[faces] * [2, 2, 1], SEEN_W * 2, SEEN_H * 2)
    here = [spot[:, 1] * 2 - 0.5, spot[:, 0] * 2 - 0.5]
    front = map_coordinates(maximum_filter(depth, 3), here, order=0) - spot[:, 2] < 0.012
    near = np.where(depth > -1e8, depth, depth[depth > -1e8].min())
    edge = map_coordinates((maximum_filter(near, 7) - near > 0.035).astype(np.uint8), here, order=0) > 0

    # One picture spot per texel, blended by its corners' limbs: no seam along a limb boundary.
    to, total = np.zeros((len(face), 2)), np.zeros(len(face))
    scale = np.array([W / SEEN_W, H / SEEN_H])
    for g, marks in MARKS.items():
        share = ((group[faces[face]] == g) * bary).sum(1)
        rows = share > 0
        if not rows.any():
            continue
        marks = np.array(marks, float)
        shift = RBFInterpolator(marks[:, 0], marks[:, 1] - marks[:, 0] * scale, kernel="thin_plate_spline", smoothing=6.0)
        to[rows] += (spot[rows, :2] * scale + shift(spot[rows, :2])) * share[rows, None]
        total[rows] += share[rows]
    to /= total[:, None]
    colour = sample(target, to[:, 0] - 0.5, to[:, 1] - 0.5)
    r, gr, bl = colour.T
    # The slate backdrop and its grid are no paint.
    amount = 1.0 - ((bl > r * 1.04) & (gr > r * 0.98) & (bl < 0.62))
    amount *= smoothstep(0.08, 0.42, facing) * front * ~(edge & (facing < 0.5))

    # What the camera cannot see is painted garment by garment: the scan's clean drawing says which.
    old = shade(s, face, bary)
    rest, kind = garments(old, where, normal, mine)
    rest = details(rest, where, normal, mine, kind)
    lift = lambda c, power: np.clip(c, 0, 1) ** power[:, None]
    rest = lift(rest, np.where(kind == SHIRT, 1.12, np.where(mine == HEAD, 0.76, 0.82)))
    # The picture's shading is baked in and the game shades again: lift the paint, cloth most.
    colour = lift(colour, np.where(mine == HEAD, 0.74, np.where(kind == SHIRT, 0.76, 0.7)))
    # The picture's cool light turns the brown trousers violet.
    colour[(kind == TROUSERS) & (colour[:, 0] < colour[:, 1] * 1.9)] *= [1.05, 1.0, 0.86]
    # Blood is no colour of her shirt or skin.
    stain = np.isin(kind, (SHIRT, SKIN)) & (colour[:, 0] > colour[:, 1] * 1.22)
    # Each unseen garment starts from the shade the picture gives it.
    for k in (SKIN, SHIRT, STRAP, APRON, TROUSERS, SHOE, SOLE):
        for part in (mine == HEAD, mine != HEAD) if k == SKIN else (mine >= 0,):
            rows = part & (kind == k)
            pool = rows & (amount > 0.9) & ~stain
            if pool.sum() > 500:
                rest[rows] *= np.clip(np.median(colour[pool], 0) / np.median(rest[pool], 0), 0.55, 1.35) * (1.0 if k in (SKIN, SHIRT) else SIDE_SHADE)
    # The warm sun on her back must not turn the shirt peach or the arms yellow.
    rest[kind == SHIRT] *= [0.85, 0.9, 0.93]
    rest[(kind == SKIN) & (mine != HEAD)] *= [0.8, 0.88, 0.88]
    rest = np.clip(rest, 0, 1)
    # The picture's orange edge light is no colour of her cloth.
    glow = np.isin(kind, (TROUSERS, SHIRT)) & rim_lit(colour)
    amount[glow] *= 0.25
    amount[np.isin(kind, (TROUSERS, STRAP, APRON)) & (where[:, 1] > 0.4) & (where[:, 1] < 0.6) & (colour[:, 0] > 0.5) & (colour[:, 1] > colour[:, 0] * 0.5)] = 0
    # Near the edge of view a mark easily slides onto the next garment: there the picture must agree.
    agrees = smoothstep(0.5, 0.25, np.linalg.norm(colour - rest, axis=1))
    cloth = mine != HEAD
    amount *= np.where(cloth, np.maximum(smoothstep(0.35, 0.6, facing), agrees), 1.0)
    amount *= np.where(cloth, 1.0, smoothstep(0.2, 0.5, facing))
    # The picture fades in over a centimetre: no torn outline where another part hid it.
    some = np.arange(0, len(where), 7)
    near_by = cKDTree(where[some]).query(where, k=20)[1]
    amount *= smoothstep(0.25, 0.9, amount[some][near_by].mean(1))
    wide = cKDTree(where[some]).query(where[cloth], k=90)[1]
    amount[cloth] *= smoothstep(0.3, 1.0, amount[some][wide].mean(1))
    # Her unseen strands take the colours of the seen ones.
    red_hair = (mine == HEAD) & (amount > 0.9) & (kind == HAIR) & (colour[:, 0] > colour[:, 1] * 1.45) & (where[:, 1] > 1.16)
    tone = colour[red_hair] @ [0.3, 0.59, 0.11]
    ramp = [np.median(colour[red_hair][np.abs(tone - np.quantile(tone, q)) < 0.02], axis=0) for q in (0.1, 0.62, 0.97)]
    ramp = [np.clip(c * HAIR_SHADE, 0, 1) for c in ramp]
    s["hair_ramp"] = ramp
    strands = (mine == HEAD) & (kind == HAIR)
    rest[strands] = hair_paint(where[strands], ramp)
    # The other side of a limb or of her face borrows what its mirror spot shows.
    seen = np.flatnonzero(amount > 0.85)[::3]
    tree = cKDTree(np.c_[where[seen], normal[seen] * 0.03])
    is_head = mine == HEAD
    flip = np.where(is_head, 0.05, 0.0)
    far, pick = tree.query(np.c_[where[:, :2], flip - where[:, 2], normal * [1, 1, -1] * 0.03])
    pair = np.array([HEAD, BODY, ARM_B, ARM_A, LEG_B, LEG_A, FOOT_B, FOOT_A])
    mirrored = np.where(is_head, smoothstep(0.03, 0.012, far), smoothstep(0.035, 0.012, far) * 0.75)
    mirrored *= np.isin(mine, (HEAD, ARM_A, ARM_B, FOOT_A, FOOT_B)) * (group[faces[face[seen[pick]], 0]] == pair[mine])
    # Skin on hair or hair on skin would read as a stray patch.
    warm = colour[seen[pick]][:, 0] > colour[seen[pick]][:, 1] * 1.4
    mirrored *= np.where(is_head, ~warm & (kind == SKIN) & (where[:, 1] > 1.0) | (kind == GORE), 1.0)
    rest += (colour[seen[pick]] - rest) * mirrored[:, None]
    # Where the picture ends its tone runs on and fades out over a palm: one shirt, one pair of trousers.
    for k in (SKIN, HAIR, SHIRT, APRON, TROUSERS, SHOE):
        for part in (is_head, ~is_head):
            pool = np.flatnonzero(part & (kind == k) & (amount > 0.8) & ~stain)[::40]
            rows = np.flatnonzero(part & (kind == k) & (amount < 1))
            if len(pool) < 60 or not len(rows):
                continue
            far, pick = cKDTree(where[pool]).query(where[rows], k=40)
            step = np.clip((colour[pool] - rest[pool])[pick].mean(1), -0.22, 0.22)
            rest[rows] += step * smoothstep(0.1, 0.01, far.mean(1))[:, None] * (0.6 if k == HAIR else 1)
    out = rest + (colour - rest) * amount[:, None]
    # Under the fringe lies shade, not a loose lit lock.
    x, y, z = where.T
    brow = is_head & (x > 0.06) & (y > 1.135) & (y < 1.195) & (np.abs(z - 0.057) < 0.03) & (out[:, 0] > out[:, 1] * 1.25)
    out[brow] += ((0.2, 0.085, 0.075) - out[brow]) * 0.85
    hem(out, where, normal, kind)
    grey = (out @ [0.3, 0.59, 0.11])[:, None]
    out = np.clip(grey + (out - grey) * 1.08, 0, 1)
    # The warm game sun turns her sallow skin yellow: keep it grey-green.
    sallow = ((mine == HEAD) | np.isin(mine, (ARM_A, ARM_B))) & (out[:, 1] > out[:, 0] * 0.72) & (out[:, 0] > 0.3)
    out[sallow] *= [0.91, 0.99, 1.02]
    return used, where, normal, out, mine


def tidy(s):
    """Two scraps of the scan float behind her neck: drop them."""
    faces = np.asarray(s["faces"])
    middle = s["points"][faces].mean(1)
    _, weld = np.unique(np.round(s["points"], 4), axis=0, return_inverse=True)
    tri = weld.ravel()[faces]
    link = np.concatenate([tri[:, :2], tri[:, 1:]])
    _, part = connected_components(coo_matrix((np.ones(len(link)), link.T), shape=(weld.max() + 1,) * 2))
    part = part[tri[:, 0]]
    keep = np.bincount(part)[part] > 20
    s["faces"], s["uv"] = faces[keep], np.asarray(s["uv"])[keep]


def calm(s, group):
    """Taubin smoothing of the trouser legs: the ragged scan leaves spikes at the cuffs."""
    points, faces = s["points"], np.asarray(s["faces"])
    _, first, weld = np.unique(np.round(points, 4), axis=0, return_index=True, return_inverse=True)
    weld = weld.ravel()
    p = points[first].copy()
    edges = weld[np.concatenate([faces[:, [0, 1]], faces[:, [1, 2]], faces[:, [2, 0]]])]
    edges = np.concatenate([edges, edges[:, ::-1]])
    degree = np.maximum(np.bincount(edges[:, 0], minlength=len(p)), 1)
    move = np.isin(group[first], (LEG_A, LEG_B))
    for step in (0.55, -0.56) * 3:
        mean = np.stack([np.bincount(edges[:, 0], p[edges[:, 1], k], len(p)) for k in range(3)], 1) / degree[:, None]
        p[move] += (mean - p)[move] * step
    s["points"] = points + (p - points[first])[weld]


def bag(s, group):
    """Baggy trousers: each leg swells round its own middle and bunches over the shoe, its torn shelf drawn in."""
    points = s["points"].copy()
    rgb = s["rgb"]
    legs = np.isin(group, (LEG_A, LEG_B, FOOT_A, FOOT_B)) & (points[:, 1] > 0.15) & (points[:, 1] < 0.42)
    cloth = legs & ~((rgb[:, 0] > rgb[:, 1] * 2) & (points[:, 0] > 0.07))
    height = [0.15, 0.175, 0.215, 0.26, 0.31, 0.36, 0.42]
    wide = [0.082, 0.118, 0.128, 0.108, 0.112, 0.1, 0.085]
    pull = [0.6, 0.75, 0.7, 0.55, 0.45, 0.25, 0.0]
    for sign in (-1, 1):
        mine = cloth & (points[:, 2] * sign > 0.02)
        if mine.sum() < 8:
            continue
        low = mine & (points[:, 1] < 0.34)
        middle = np.array([np.median(points[low, 0]), sign * np.median(np.abs(points[low, 2]))])
        away = points[mine][:, [0, 2]] - middle
        radius = np.maximum(np.linalg.norm(away, axis=1), 1e-6)
        y = points[mine, 1]
        angle = np.arctan2(away[:, 1], away[:, 0])
        fold = 1 + 0.09 * np.sin(y * 120 + 2 * angle * sign) * smoothstep(0.34, 0.24, y)
        goal = np.interp(y, height, wide) * fold
        new = radius + (goal - radius) * np.interp(y, height, pull)
        # Nothing stands off the leg as a flat flap.
        # The cuff's rear shelf over the heel is drawn right in.
        new = np.minimum(new, goal * np.where((y < 0.2) & (away[:, 0] < 0), 0.9, 1.12))
        moved = points[mine]
        moved[:, [0, 2]] = middle + away * (new / radius)[:, None]
        points[mine] = moved
    s["points"] = points


def cuffs(s, group):
    """Shoe, cuff and trouser leg hand over by height. Her knee sits a palm above the ankle, so any
    sharper change tears the cuff into a lid when she runs and a spike when she crawls."""
    names = list(s["rest"])
    # The scan's heels are boxes up to the cuff, a hand's breadth behind the ankle: a bent foot tears
    # them off the leg. Draw the upper in to the ankle and keep the sole.
    points = s["points"].copy()
    x, y, _ = points.T
    behind = np.isin(group, (LEG_A, LEG_B, FOOT_A, FOOT_B)) & (y < 0.24) & (x < -0.09)
    keep = 1 - 0.75 * smoothstep(0.045, 0.1, y) * smoothstep(0.24, 0.19, y)
    points[behind, 0] = -0.09 + (x[behind] + 0.09) * keep[behind]
    s["points"] = points
    y = points[:, 1]
    apron = (points[:, 0] > 0.06) & (y > 0.2)
    low = np.flatnonzero(np.isin(group, (LEG_A, LEG_B, FOOT_A, FOOT_B)) & (y < 0.26) & ~apron)
    foot, leg = 1 - smoothstep(0.06, 0.16, y[low]), smoothstep(0.13, 0.26, y[low])
    for sign, side in ((-1, "L"), (1, "R")):
        mine = points[low, 2] * sign > 0
        s["indices"][low[mine]] = [names.index(joint + side) for joint in ("shin", "foot", "leg")]
    share = np.column_stack([1 - foot - leg, foot, leg]).clip(0)
    s["weights"][low] = share / share.sum(1, keepdims=True)


def fringe(s, group):
    """The fringe stops above her brows, so the face reads from the game camera."""
    points = s["points"].copy()
    r, g, _ = s["rgb"].T
    low = (group == HEAD) & (points[:, 0] > 0.085) & (points[:, 1] > 1.13) & (points[:, 1] < 1.23) & (r < np.where(points[:, 1] > 1.16, 1, 0.7)) & (g < r * 0.62)
    points[low, 1] += (1.23 - points[low, 1]) * 0.55
    # One torn tongue of the scan still hangs before her right eye.
    for spot, height in (((0.084, 1.138, 0.064), 1.187), ((0.099, 1.155, 0.046), 1.183)):
        points[np.linalg.norm(points - spot, axis=1) < 0.003, 1] = height
    s["points"] = points


def reduce(s, count, arms, shoes, hair, agg):
    """The distant cuts are LOD0's finished body with fewer triangles; the scan's own reductions
    lost the feet, the apron and one forearm."""
    near = np.load(CACHE / "inf.cashier.body.npz")
    points = near["points"]
    _, first, weld = np.unique(np.round(points, 4), axis=0, return_index=True, return_inverse=True)
    faces = weld.ravel()[near["faces"]]
    p = points[first]
    # The shoes come back as whole blocks below; reduced, they end in spikes.
    shoe = np.isin(groups(dict(s, points=points, indices=near["indices"], weights=near["weights"]))[first], (FOOT_A, FOOT_B)) & (p[:, 1] < 0.125)
    faces = faces[~shoe[faces].all(1)]
    # Arms and shoes are swollen while the triangles are spent, the hair ball shrunk: thin tubes fold flat otherwise.
    names = list(s["rest"])
    weights, indices = near["weights"][first], near["indices"][first]
    bias = np.zeros_like(p)
    for side in "LR":
        for joints, onto, gain in ((("foreArm", "hand"), ("foreArm", "hand"), arms), (("foot",), ("foot", "foot"), shoes)):
            share = np.where(np.isin(indices, [names.index(n + side) for n in joints]), weights, 0).sum(1)
            a, b = (s["rest"][n + side] for n in onto)
            axis = (b - a) / max(np.linalg.norm(b - a), 1e-6)
            along = np.clip((p - a) @ axis, 0, 0.12 if joints[0] == "foreArm" else 0)
            bias += (p - a - along[:, None] * axis) * (gain * share)[:, None]
    head = np.where(indices == names.index("head"), weights, 0).sum(1)
    bias -= (p - s["rest"]["head"]) * (hair * head)[:, None]
    out, tris = fast_simplification.simplify(p + bias, faces.astype(np.int64), target_count=count, agg=agg)
    # Folds collapse onto themselves: keep one of each face.
    order = np.sort(tris, 1)
    solid = np.flatnonzero((order[:, 0] != order[:, 1]) & (order[:, 1] != order[:, 2]))
    tris = tris[solid[np.sort(np.unique(order[solid], axis=0, return_index=True)[1])]]
    _, pick = cKDTree(p + bias).query(out)
    out = out - bias[pick]
    s["points"], s["faces"] = out.astype(float), tris
    s["indices"], s["weights"] = near["indices"][first][pick], near["weights"][first][pick]
    s["rgb"] = near["rgb"][first][pick]
    for sign, side in ((-1, "L"), (1, "R")):
        block(s, p[shoe & (p[:, 2] * sign > 0)], names.index("foot" + side))
    s["uv"] = np.zeros((len(s["faces"]), 3, 2))


def block(s, shoe, bone):
    """A shoe of 14 triangles: flat sole, round toe, instep up into the cuff."""
    x0, x1 = np.quantile(shoe[:, 0], (0.03, 0.99))
    z0, z1 = np.quantile(shoe[:, 2], (0.03, 0.97))
    side = np.array([(x0 + 0.015, 0.0), (x1, 0.0), (x1, 0.055), (x0 + (x1 - x0) * 0.72, 0.155), (x0 + 0.105, 0.19)])
    n, middle = len(side), (z0 + z1) / 2
    # Narrower at the toe and the ankle than across the ball of the foot.
    half = (z1 - z0) / 2 * np.array([0.8, 0.8, 0.75, 0.8, 0.7])
    at = [len(s["points"]) + i for i in range(2 * n)]
    ring = np.vstack([np.column_stack([side, middle + k * half]) for k in (-1, 1)])
    tris = [(at[n], at[n + i], at[n + i + 1]) for i in (1, 2, 3)] + [(at[0], at[i + 1], at[i]) for i in (1, 2, 3)]
    for i in (1, 2, 3, 4):
        j = (i + 1) % n
        tris += [(at[i], at[j], at[n + j]), (at[i], at[n + j], at[n + i])]
    s["points"] = np.vstack([s["points"], ring])
    s["faces"] = np.vstack([s["faces"], tris])
    s["indices"] = np.vstack([s["indices"], np.full((2 * n, 3), bone)])
    s["weights"] = np.vstack([s["weights"], np.tile([1.0, 0, 0], (2 * n, 1))])
    s["rgb"] = np.vstack([s["rgb"], np.full((2 * n, 3), 0.5)])


# Loose curls of the picture that the scan lost, traced in its pixels: (x, y) along each
# strand, root radius in metres, depth behind (+) or before (-) the middle of the head.
CURLS = [
    ([(372, 322), (320, 338), (276, 368), (243, 406), (229, 448), (244, 478)], 0.011, 0.01),
    ([(362, 300), (312, 303), (262, 322), (228, 356), (216, 392), (226, 408)], 0.008, 0.04),
    ([(385, 262), (338, 262), (298, 240), (285, 210), (305, 182), (345, 168), (372, 176)], 0.010, 0.02),
    ([(430, 165), (434, 130), (462, 108), (500, 112), (528, 134), (536, 162)], 0.008, -0.01),
    ([(628, 240), (668, 244), (705, 266), (730, 300), (732, 344), (714, 374)], 0.011, 0.0),
    ([(640, 290), (682, 300), (704, 334), (700, 372), (682, 392)], 0.007, -0.04),
    ([(592, 190), (606, 162), (630, 158), (645, 180), (634, 202), (618, 198)], 0.007, -0.02),
    ([(352, 345), (322, 374), (318, 412), (332, 446), (352, 462)], 0.007, -0.03),
]


# The low sun of the game falls on her back and sides, the picture's front brings its own light.
SIDE_SHADE, HAIR_SHADE = 0.78, 0.74
RINGS, SIDES = 9, 5
# The bottom band of the map holds one painted lock that all curls share.
BAND = 0.045
# Triangles, swelling of arms and shoes, shrinking of the hair, and the pace of the reduction.
REDUCED = [None, (262, 1.6, 0, 0.0, 6), (146, 1.6, 0, 0.3, 5)]
DISTANT = [{}, dict(locks=[CURLS[i] for i in (0, 2, 3, 4)], rings=5, sides=3, thick=1.0), dict(locks=[CURLS[i] for i in (0, 4)], rings=4, sides=3, thick=1.15)]


def curls(s, group, locks=CURLS, rings=RINGS, sides=SIDES, thick=1.0):
    """Tapering locks on the head bone, placed where the picture shows its curls."""
    pose = np.load(HERE / "paint/pose.npz")
    _, posed, eye = screen(s)
    head = group == HEAD
    # The head's rigid turn from bind to the picture's pose.
    a, b = s["points"][head], posed[head]
    u, _, vt = np.linalg.svd((a - a.mean(0)).T @ (b - b.mean(0)))
    turn = u @ np.diag([1, 1, np.linalg.det(u @ vt)]) @ vt
    view, proj = pose["view"], pose["proj"]
    middle = -(view[:3, :3] @ b.mean(0) + view[:3, 3])[2]
    marks = np.array(MARKS[HEAD], float)
    back = RBFInterpolator(marks[:, 1], marks[:, 0] - marks[:, 1] * [SEEN_W / W, SEEN_H / H], kernel="thin_plate_spline", smoothing=20.0)
    joint = np.flatnonzero(head)[0]
    bone = s["indices"][joint, s["weights"][joint].argmax()]
    hair = np.flatnonzero(head & (s["rgb"][:, 0] > s["rgb"][:, 1] * 1.3))
    points, faces, rgb = list(s["points"]), list(s["faces"]), list(s["rgb"])
    uvs = list(s["uv"])
    added = 0
    s["curl_from"] = len(faces)
    for line, radius, depth in locks:
        line = np.array(line, float)
        # Every lock grows out of the head: lead its root back inside.
        line = np.vstack([line[0] + (np.array((490.0, 290.0)) - line[0]) * 0.45, line])
        fine = np.linspace(0, len(line) - 1, rings)
        k = np.minimum(fine.astype(int), len(line) - 2)
        f = (fine - k)[:, None]
        p0, p1, p2, p3 = (line[np.clip(k + o, 0, len(line) - 1)] for o in (-1, 0, 1, 2))
        path = 0.5 * (2 * p1 + (p2 - p0) * f + (2 * p0 - 5 * p1 + 4 * p2 - p3) * f**2 + (3 * p1 - p0 - 3 * p2 + p3) * f**3)
        seen = path * [SEEN_W / W, SEEN_H / H] + back(path)
        ndc = np.column_stack([seen[:, 0] / SEEN_W * 2 - 1, 1 - seen[:, 1] / SEEN_H * 2])
        # A lock swings out of the picture's plane too, or it is a blade from the side.
        far = middle + depth + 0.045 * np.sin(np.pi * np.linspace(0, 1, rings)) * (1 if depth >= 0 else -1)
        local = np.column_stack([(ndc + proj[:2, 2]) * far[:, None] / [proj[0, 0], proj[1, 1]], -far])
        world = (local - view[:3, 3]) @ view[:3, :3]
        centre = (world - b.mean(0)) @ turn.T + a.mean(0)
        base = len(points)
        for i, c in enumerate(centre):
            along = centre[min(i + 1, rings - 1)] - centre[max(i - 1, 0)]
            along /= np.linalg.norm(along)
            side = np.cross(along, [1.0, 0, 0])
            side /= max(np.linalg.norm(side), 1e-9)
            other = np.cross(along, side)
            reach = i / (rings - 1)
            r = 3.1 * thick * radius * (0.95 + 0.25 * np.sin(np.pi * reach)) * (1 - reach**1.25 * 0.97)
            for turn_ in np.arange(sides) * 2 * np.pi / sides:
                points.append(c + r * (side * np.cos(turn_) + 0.8 * other * np.sin(turn_)))
                rgb.append(s["rgb"][hair[0]])
        for i in range(rings - 1):
            for j in range(sides):
                q, w = base + i * sides + j, base + i * sides + (j + 1) % sides
                # Along the lock from root to tip, once there and back round it: no seam.
                at = lambda ring, k: (0.02 + 0.96 * ring / (rings - 1), BAND * (0.12 + 0.7 * abs(1 - 2 * k / sides)))
                t0, t1, t2, t3 = at(i, j), at(i, j + 1), at(i + 1, j + 1), at(i + 1, j)
                for tri, spots in (((q, w, w + sides), (t0, t1, t2)), ((q, w + sides, q + sides), (t0, t2, t3))):
                    faces.append(tri)
                    uvs.append(spots)
        added += rings * sides
    n = added
    indices = np.tile([bone, bone, bone], (n, 1))
    weights = np.tile([1.0, 0, 0], (n, 1))
    s["points"], s["faces"], s["rgb"], s["uv"] = np.array(points), np.array(faces), np.array(rgb), np.array(uvs)
    s["indices"] = np.concatenate([s["indices"], indices])
    s["weights"] = np.concatenate([s["weights"], weights])


def take_over(s, faces, uv, group, lod, source):
    """Coarse surfaces sit off LOD0's: hand them its finished colour."""
    points = s["points"]
    used, face, bary = texels(faces, uv, SIZE[lod])
    at = lambda values: (values[faces[face]] * bary[:, :, None]).sum(1)
    where, normal = at(points), at(vertex_normals(points, faces))
    mine = group[faces[face, 0]]
    colour = np.zeros((len(face), 3))
    where_0, normal_0, colour_0, group_0 = source
    # The apron hangs from her waist over both legs: trunk and legs share their paint.
    trunk = np.array([HEAD, BODY, ARM_A, ARM_B, BODY, BODY, FOOT_A, FOOT_B])
    mine, group_0 = trunk[mine], trunk[group_0]
    for g in np.unique(mine):
        rows, pool = mine == g, group_0 == g
        if not pool.any():
            pool[:] = True
        tree = cKDTree(np.c_[where_0[pool], normal_0[pool] * 0.03])
        _, pick = tree.query(np.c_[where[rows], normal[rows] * 0.03], k=6 if lod == 1 else 16)
        colour[rows] = colour_0[pool][pick].mean(1)
    return used, colour


def paint(s):
    lod = int(s["atlas"].split(".lod")[-1][0])
    if lod == 0:
        tidy(s)
        group = groups(s)
        calm(s, group)
        cuffs(s, group)
        bag(s, group)
        fringe(s, group)
        np.savez(CACHE / "inf.cashier.body.npz", **{k: np.asarray(s[k]) for k in ("points", "faces", "indices", "weights", "rgb")})
    else:
        reduce(s, *REDUCED[lod])
    group = groups(s)
    curls(s, group, **DISTANT[lod])
    group = groups(s)
    points, faces = s["points"], np.asarray(s["faces"])
    # The curls share one painted lock in a band below the charts.
    body = s["curl_from"]
    uv = unwrap(faces[:body], points, group, SIZE[lod])
    uv[:, :, 1] = BAND + uv[:, :, 1] * (1 - BAND)
    uv = np.concatenate([uv, np.asarray(s["uv"])[body:]])
    saved = CACHE / "inf.cashier.paint.npz"
    if lod == 0:
        used, where, normal, colour, mine = paint_lod0(s, faces[:body], uv[:body], group)
        np.savez(saved, p=where[::2], n=normal[::2], c=colour[::2], g=mine[::2], ramp=s["hair_ramp"])
    else:
        source = [np.load(saved)[k] for k in ("p", "n", "c", "g")]
        s["hair_ramp"] = np.load(saved)["ramp"]
        used, colour = take_over(s, faces[:body], uv[:body], group, lod, source)
    texture = np.zeros((SIZE[lod], SIZE[lod], 3))
    texture[used] = colour
    fill = distance_transform_edt(~used, return_distances=False, return_indices=True)
    texture = texture[tuple(fill)]
    rows = int(BAND * SIZE[lod]) - 4 // 2**lod
    y, x = np.mgrid[0:rows, 0 : SIZE[lod]]
    lock = strand_paint(y.ravel() / rows * 0.05, x.ravel() / SIZE[lod] * 0.25, s["hair_ramp"]).reshape(rows, SIZE[lod], 3)
    # Light along both edges, dark at the root.
    rim = np.abs(y / rows * 2 - 1)[:, :, None]
    lock = lock * (0.65 + 0.45 * smoothstep(0.0, 0.3, x / SIZE[lod]))[:, :, None] * (0.9 + 0.55 * rim**2) * (1 + 0.24 * np.sin(y / rows * 27 + 1.5 * np.sin(x / SIZE[lod] * 9)))[:, :, None]
    texture[-rows:] = lock
    if lod == 0:
        # Stitching and weave survive the halved map.
        texture += 0.45 * (texture - gaussian_filter(texture, (2.5, 2.5, 0)))
    texture = texture.clip(0, 1)
    # Vertex colour is the fallback where no map is bound.
    rgb = np.zeros((len(points), 3))
    rgb[faces.ravel()] = sample(texture, uv[:, :, 0].ravel() * SIZE[lod] - 0.5, (1 - uv[:, :, 1].ravel()) * SIZE[lod] - 0.5)
    s.update(uv=uv, texture=texture, rgb=rgb)
    return s
