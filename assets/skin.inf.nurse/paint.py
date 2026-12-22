"""Atlas of the nurse, taken from her target picture.

paint/target.webp shows the figure bench's idle view; paint/pose.npz holds that camera and
the posed body (bind and posed points). Each limb is laid into the picture with its own
marks. What the camera cannot see takes the colour the picture gives the same material,
shaded by the scan's own paint. LOD1 and LOD2 take over LOD0's finished surface.

Called by tools/blender/figures/surface_transfer.py per LOD, LOD0 first.
"""

from pathlib import Path

import numpy as np
import xatlas
from numba import njit
from PIL import Image
from scipy.interpolate import RBFInterpolator
from scipy.ndimage import distance_transform_edt, map_coordinates, maximum_filter
from scipy.spatial import cKDTree

HERE = Path(__file__).resolve().parent
CACHE = HERE.parents[1] / ".cache/assets/figures"
W, H = 1059, 1486
# The bench view in which the marks were read.
SEEN_W, SEEN_H = 754, 1058
SIZE = [2048, 512, 256]
HEAD, BODY, ARM_A, ARM_B, LEG_A, LEG_B, FOOT_A, FOOT_B = range(8)
# Spots of the posed body in the bench view (754 x 1058) and the same spots in the picture,
# the latter read in a crop that starts at CROP.
CROP = (50, 60)
MOUTH = (512, 424)
MARKS = {
    HEAD: [((391, 308), (462, 274)), ((428, 321), (533, 307)), ((413, 337), (498, 322)), ((372, 355), (428, 362)), ((412, 347), (498, 358)),
           ((392, 345), (465, 342)), ((395, 362), (462, 395)), ((382, 376), (455, 406)), ((365, 187), (410, 55)), ((490, 242), (642, 155)),
           ((442, 230), (552, 132)), ((287, 297), (262, 265)), ((492, 317), (630, 305)), ((315, 220), (330, 85)), ((400, 285), (470, 238)),
           ((345, 330), (362, 330))],
    BODY: [((285, 342), (262, 320)), ((408, 375), (552, 478)), ((352, 368), (372, 395)), ((400, 465), (465, 583)), ((408, 520), (478, 670)),
           ((345, 522), (368, 668)), ((436, 520), (518, 650)), ((395, 605), (455, 848)), ((260, 642), (182, 900)), ((372, 677), (398, 985)),
           ((476, 608), (570, 895)), ((310, 575), (270, 822)), ((342, 450), (355, 545)), ((426, 436), (525, 525))],
    ARM_A: [((277, 445), (230, 510)), ((245, 482), (175, 590)), ((222, 525), (112, 692)), ((200, 550), (68, 730)), ((262, 557), (188, 742)),
            ((212, 588), (100, 786)), ((212, 532), (106, 700)), ((282, 440), (226, 540)), ((310, 400), (240, 420)), ((300, 448), (290, 585))],
    ARM_B: [((450, 432), (575, 522)), ((495, 440), (650, 535)), ((550, 480), (750, 622)), ((600, 457), (860, 573)), ((630, 480), (898, 630)),
            ((605, 503), (848, 668)), ((500, 480), (648, 610)), ((420, 385), (515, 465))],
    LEG_A: [((300, 665), (245, 960)), ((277, 697), (232, 1032)), ((250, 742), (198, 1092)), ((222, 748), (150, 1108)), ((345, 652), (352, 950)),
            ((296, 712), (265, 1080)), ((265, 765), (198, 1135))],
    LEG_B: [((440, 665), (478, 975)), ((476, 690), (512, 1052)), ((490, 718), (505, 1115)), ((425, 676), (436, 975)), ((508, 703), (522, 1098))],
    FOOT_A: [((245, 762), (190, 1135)), ((245, 872), (185, 1315)), ((210, 840), (115, 1250)), ((282, 842), (255, 1270)), ((258, 820), (208, 1225)),
             ((230, 757), (160, 1128))],
    FOOT_B: [((490, 725), (470, 1125)), ((535, 822), (560, 1302)), ((452, 752), (395, 1198)), ((562, 800), (600, 1268)), ((540, 770), (548, 1215)),
             ((465, 800), (398, 1270))],
}
CLOTH, SKIN, BLOOD, HAIR = range(4)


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


def classify(colour, group):
    r, g, b = colour.T
    light = colour @ [0.3, 0.59, 0.11]
    pale = colour.max(1) - colour.min(1) < 0.16
    white = pale & (light > 0.66)
    limb = np.isin(group, (ARM_A, ARM_B, LEG_A, LEG_B))
    out = np.full(len(colour), CLOTH)
    out[limb & ~white] = SKIN
    out[(group == BODY) & (r - b > 0.17) & (light < 0.72)] = SKIN
    out[(group == HEAD) & ~white] = SKIN
    out[(group == HEAD) & (light < 0.47)] = HAIR
    out[(r > 0.3) & (g < r * 0.5) & (b < r * 0.55)] = BLOOD
    return out


# The unseen sides take the picture's colours: linen, green skin, dark red, brown locks.
PALETTE = np.array([[190, 168, 166], [112, 108, 74], [96, 7, 5], [62, 31, 18]]) / 255
NURSE_SOLE, NURSE_SEAM = np.array([112, 74, 50]) / 255, np.array([96, 68, 66]) / 255
CAP_EDGE, CAP_NORMAL = np.array([-0.15, 1.36]), np.array([-0.62, 0.78])


def band(x, centre, half):
    return smoothstep(half * 1.5, half * 0.5, np.abs(x - centre))


def cap_of(where, group):
    """The cap's top and back, above the plane it sits on."""
    return (group == HEAD) & ((where[:, :2] - CAP_EDGE) @ CAP_NORMAL > -0.035)


def material(where, group):
    """What the picture cannot show, drawn from where it sits on the body."""
    x, y, z = where.T
    hem = 0.45 + noise(where * [1, 0, 1], 38, 6) * 0.05
    sleeve = np.isin(group, (ARM_A, ARM_B)) & (np.abs(z) < 0.272)
    skirt = np.isin(group, (BODY, LEG_A, LEG_B)) & (y > hem)
    dress = sleeve | skirt & (y < 0.965)
    hair = (group == HEAD) & ~((x > -0.075) & (y < 1.2) & (np.abs(z) < 0.15))
    shoe = np.isin(group, (FOOT_A, FOOT_B)) & (y < 0.215)
    cap = cap_of(where, group)
    out = np.tile(PALETTE[SKIN], (len(where), 1))
    out *= (1 + noise(where, 24, 8) * 0.34)[:, None]
    stain = smoothstep(0.02, 0.3, noise(where, 30, 13) + noise(where, 70, 14) * 0.5)
    out += (np.array([118, 40, 28]) / 255 - out) * stain[:, None] * 0.55
    out[dress | shoe | cap] = PALETTE[CLOTH]
    # Locks: twisted ropes falling from the crown.
    angle = np.arctan2(z, x + 0.16) + noise(where, 9, 9) * 1.1
    rope = np.abs(np.sin(angle * 11))
    twist = np.sin(y * 210 + angle * 30) * 0.5 + 0.5
    locks = PALETTE[HAIR] * (0.42 + 0.95 * rope**0.6 + 0.22 * twist)[:, None]
    out[hair & ~cap] = locks[hair & ~cap]
    # Seams, belt, cuffs and the frayed hem.
    seam = np.maximum.reduce([
        band(y, 0.691, 0.003) * dress, band(y, 0.737, 0.003) * dress,
        band(np.abs(z), 0.247, 0.0035) * sleeve, band(np.abs(z), 0.268, 0.0025) * sleeve,
        band(z, 0.0, 0.0025) * (x < -0.02) * skirt * (np.abs(y - 0.714) > 0.025),
        band(y, hem + 0.012, 0.005) * skirt,
        band(np.abs(z), 0.085, 0.0025) * (x < -0.02) * (y > 0.74) * skirt,
    ])
    # Skirt folds.
    folds = np.sin(np.arctan2(z, x) * 17 + noise(where, 12, 11) * 3) * smoothstep(0.68, 0.5, y) * skirt
    out *= (1 + 0.09 * folds + noise(where, 55, 1) * 0.14 + noise(where, 140, 2) * 0.1)[:, None]
    out += (NURSE_SEAM - out) * seam[:, None] * 0.6
    # Shoes: tan sole, its welt and a heel stitch.
    out[shoe & (y < 0.042)] = NURSE_SOLE
    welt = band(y, 0.047, 0.004) * shoe + band(y, 0.165, 0.003) * shoe * (x < 0) * 0.7
    out += (NURSE_SEAM - out) * np.clip(welt, 0, 1)[:, None]
    # A few splashes with drips, not a hide pattern.
    drip = noise(where * [1.3, 0.55, 1.3], 17, 3) + noise(where, 48, 4) * 0.4
    spatter = np.maximum(smoothstep(0.24, 0.29, drip), smoothstep(0.40, 0.44, noise(where, 95, 12)))
    spatter *= ~hair & ~cap
    return out + (PALETTE[BLOOD] - out) * spatter[:, None] * 0.92


def paint_mouth(target):
    """The scream at game size: red lips round a dark hole with a full row of teeth above and below."""
    yy, xx = np.mgrid[0:H, 0:W]
    cos, sin = np.cos(0.36), np.sin(0.36)
    u = (xx - MOUTH[0]) * cos + (yy - MOUTH[1] - 2) * sin
    v = -(xx - MOUTH[0]) * sin + (yy - MOUTH[1] - 2) * cos
    round_ = np.hypot(u / 38, v / 29)

    def lay(colour, amount):
        target[:] += (np.array(colour) / 255 - target) * np.clip(amount, 0, 1)[:, :, None]

    lay((168, 22, 20), band(round_, 1.1, 0.13) * 0.92)
    lay((46, 4, 4), smoothstep(1.02, 0.9, round_))
    tooth = 0.45 + 0.55 * smoothstep(0.08, 0.3, np.abs(np.sin(u * np.pi / 9.5)))
    for centre, half, wide in ((-17, 6.5, 29), (17, 5, 24)):
        row = band(v - (u / wide) ** 2 * (7 if centre > 0 else -7) * -1, centre, half) * smoothstep(wide, wide - 5, np.abs(u))
        lay((238, 218, 170), row * tooth)
    lay((150, 40, 40), smoothstep(1.0, 0.6, np.hypot(u / 18, (v - 6) / 6)))


def paint_lod0(s, faces, uv, group):
    points = s["points"]
    target = np.asarray(Image.open(HERE / "paint/target.webp").convert("RGB")).astype(float) / 255
    paint_mouth(target)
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

    colour, amount = np.zeros((len(face), 3)), np.zeros(len(face))
    for g, marks in MARKS.items():
        rows = mine == g
        if not rows.any():
            continue
        marks = np.array(marks, float)
        marks[:, 1] += CROP
        shift = RBFInterpolator(marks[:, 0], marks[:, 1] - marks[:, 0] * [W / SEEN_W, H / SEEN_H], kernel="thin_plate_spline", smoothing=8.0)
        to = spot[rows, :2] * [W / SEEN_W, H / SEEN_H] + shift(spot[rows, :2])
        c = sample(target, to[:, 0] - 0.5, to[:, 1] - 0.5)
        r, gr, bl = c.T
        # The slate backdrop is no paint.
        backdrop = (bl > r * 1.04) & (gr > r * 0.98) & (bl < 0.55)
        colour[rows] = c
        amount[rows] = ~backdrop
    amount *= smoothstep(0.06, 0.55, facing) * front * ~(edge & (facing < 0.55))

    # Hair hanging in front of the picture's shoulders is not their colour.
    r, g, bl = colour.T
    brown = (colour @ [0.3, 0.59, 0.11] < 0.42) & (r - bl > 0.06) & (g > r * 0.4)
    amount *= ~(np.isin(mine, (BODY, ARM_A, ARM_B)) & (where[:, 1] > 0.83) & (np.abs(where[:, 2]) > 0.075) & brown)
    # The lapels' blue piping is thin; keep it blue at game size.
    piping = (mine == BODY) & (where[:, 1] > 0.72) & (bl > r * 1.06) & (bl > 0.45) & (amount > 0.3)
    colour[piping] = colour[piping] * [0.75, 0.92, 1.12]
    # The cap is closed: white wherever the picture saw the hair behind it.
    cap = cap_of(where, mine)
    amount[cap] *= (classify(colour, mine) != HAIR)[cap]
    rest = material(where, mine)
    # The other side of the body borrows what its mirror spot shows, so details run on.
    seen = np.flatnonzero(amount > 0.85)[::3]
    tree = cKDTree(np.c_[where[seen], normal[seen] * 0.03])
    far, pick = tree.query(np.c_[where * [1, 1, -1], normal * [1, 1, -1] * 0.03])
    pair = np.array([HEAD, BODY, ARM_B, ARM_A, LEG_B, LEG_A, FOOT_B, FOOT_A])
    mirrored = smoothstep(0.035, 0.012, far) * np.isin(mine, (ARM_A, ARM_B, LEG_A, LEG_B, FOOT_A, FOOT_B)) * (group[faces[face[seen[pick]], 0]] == pair[mine])
    rest += (colour[seen[pick]] - rest) * mirrored[:, None]
    out = rest + (colour - rest) * amount[:, None]

    # The picture's low sun gilds the edges. The game lights the figure itself.
    # Its shading is baked in and the game shades again: lift the paint, the face most.
    locks = (mine == HEAD) & (classify(out, mine) == HAIR)
    out = np.clip(out, 0, 1) ** np.where(locks, 0.98, np.where(mine == HEAD, 0.74, 0.82))[:, None]
    grey = (out @ [0.3, 0.59, 0.11])[:, None]
    out = np.clip(grey + (out - grey) * 1.08, 0, 1)
    red = smoothstep(2.0, 3.2, out[:, 0] / np.maximum(np.maximum(out[:, 1], out[:, 2]), 0.02))
    # The eyes keep their glow; blood stays deep.
    out *= (1 - 0.16 * red * smoothstep(0.4, 0.75, out[:, 0]) * (mine != HEAD))[:, None]
    return used, where, normal, out, mine


def take_over(s, faces, uv, group, lod, source):
    """Coarse surfaces sit off LOD0's: hand them its finished colour."""
    points = s["points"]
    used, face, bary = texels(faces, uv, SIZE[lod])
    at = lambda values: (values[faces[face]] * bary[:, :, None]).sum(1)
    where, normal = at(points), at(vertex_normals(points, faces))
    mine = group[faces[face, 0]]
    colour = np.zeros((len(face), 3))
    where_0, normal_0, colour_0, group_0 = source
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
    points, faces = s["points"], np.asarray(s["faces"])
    group = groups(s)
    uv = unwrap(faces, points, group, SIZE[lod])
    saved = CACHE / "inf.nurse.paint.npz"
    if lod == 0:
        used, where, normal, colour, mine = paint_lod0(s, faces, uv, group)
        np.savez(saved, p=where[::2], n=normal[::2], c=colour[::2], g=mine[::2])
    else:
        source = [np.load(saved)[k] for k in ("p", "n", "c", "g")]
        used, colour = take_over(s, faces, uv, group, lod, source)
    texture = np.zeros((SIZE[lod], SIZE[lod], 3))
    texture[used] = colour
    fill = distance_transform_edt(~used, return_distances=False, return_indices=True)
    texture = texture[tuple(fill)].clip(0, 1)
    # Vertex colour is the fallback where no map is bound.
    rgb = np.zeros((len(points), 3))
    rgb[faces.ravel()] = sample(texture, uv[:, :, 0].ravel() * SIZE[lod] - 0.5, (1 - uv[:, :, 1].ravel()) * SIZE[lod] - 0.5)
    s.update(uv=uv, texture=texture, rgb=rgb)
    return s
