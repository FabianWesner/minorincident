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
from numba import njit
from PIL import Image
from scipy.interpolate import RBFInterpolator
from scipy.ndimage import distance_transform_edt, gaussian_filter, map_coordinates, maximum_filter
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

    # The unseen side keeps the scan's own drawing, graded per limb to the picture's colours.
    old = shade(s, face, bary)
    feature = np.c_[old, old**2, np.ones(len(old))]
    rest = np.zeros_like(colour)
    for g in np.unique(mine):
        rows = mine == g
        pool = rows & (amount > 0.85)
        if pool.sum() < 300:
            pool = amount > 0.85
        gram = feature[pool].T @ feature[pool] + np.eye(7) * 1e-3 * pool.sum() / 100
        rest[rows] = feature[rows] @ np.linalg.solve(gram, feature[pool].T @ colour[pool])
    rest = np.clip(rest, 0, 1) * (1 + noise(where, 60, 1) * 0.14 + noise(where, 150, 2) * 0.12)[:, None]
    # Strands run down the back of the head.
    hair = (mine == HEAD) & (old[:, 0] > old[:, 1] * 1.12)
    strand = noise(where[hair] * [0.25, 0.3, 1], 110, 7) + noise(where[hair] * [0.3, 0.3, 1], 45, 8)
    rest[hair] *= (1 + strand * 0.55)[:, None]
    # The other side of a limb borrows what its mirror spot shows.
    seen = np.flatnonzero(amount > 0.85)[::3]
    tree = cKDTree(np.c_[where[seen], normal[seen] * 0.03])
    far, pick = tree.query(np.c_[where * [1, 1, -1], normal * [1, 1, -1] * 0.03])
    pair = np.array([HEAD, BODY, ARM_B, ARM_A, LEG_B, LEG_A, FOOT_B, FOOT_A])
    mirrored = smoothstep(0.035, 0.012, far) * np.isin(mine, (ARM_A, ARM_B, LEG_A, LEG_B, FOOT_A, FOOT_B)) * (group[faces[face[seen[pick]], 0]] == pair[mine])
    rest += (colour[seen[pick]] - rest) * mirrored[:, None]
    out = rest + (colour - rest) * amount[:, None]

    # The picture's shading is baked in and the game shades again: lift the paint, cloth most.
    out = np.clip(out, 0, 1) ** np.where(mine == HEAD, 0.92, 0.86)[:, None]
    grey = (out @ [0.3, 0.59, 0.11])[:, None]
    out = np.clip(grey + (out - grey) * 1.1, 0, 1)
    # The warm game sun turns her sallow skin yellow: keep it grey-green.
    sallow = ((mine == HEAD) | np.isin(mine, (ARM_A, ARM_B))) & (out[:, 1] > out[:, 0] * 0.72) & (out[:, 0] > 0.3)
    out[sallow] *= [0.91, 0.99, 1.02]
    return used, where, normal, out, mine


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


def curls(s, group):
    """Thin three-sided tubes on the head bone, placed where the picture shows its curls."""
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
    # A head texel of dark auburn in the scan, for the sides the picture does not show.
    hair = np.flatnonzero(head & (s["rgb"][:, 0] > s["rgb"][:, 1] * 1.3))
    spot = np.argwhere(np.isin(s["faces"], hair).all(1)).ravel()[0]
    points, faces, rgb = list(s["points"]), list(s["faces"]), list(s["rgb"])
    uvs = list(s["uv"])
    added = 0
    for line, radius, depth in CURLS:
        line = np.array(line, float)
        fine = np.linspace(0, len(line) - 1, 11)
        k = np.minimum(fine.astype(int), len(line) - 2)
        f = (fine - k)[:, None]
        p0, p1, p2, p3 = (line[np.clip(k + o, 0, len(line) - 1)] for o in (-1, 0, 1, 2))
        path = 0.5 * (2 * p1 + (p2 - p0) * f + (2 * p0 - 5 * p1 + 4 * p2 - p3) * f**2 + (3 * p1 - p0 - 3 * p2 + p3) * f**3)
        seen = path * [SEEN_W / W, SEEN_H / H] + back(path)
        ndc = np.column_stack([seen[:, 0] / SEEN_W * 2 - 1, 1 - seen[:, 1] / SEEN_H * 2])
        far = middle + depth
        local = np.column_stack([(ndc + proj[:2, 2]) * far / [proj[0, 0], proj[1, 1]], np.full(len(seen), -far)])
        world = (local - view[:3, 3]) @ view[:3, :3]
        centre = (world - b.mean(0)) @ turn.T + a.mean(0)
        base = len(points)
        for i, c in enumerate(centre):
            along = centre[min(i + 1, 10)] - centre[max(i - 1, 0)]
            along /= np.linalg.norm(along)
            side = np.cross(along, [1.0, 0, 0])
            side /= max(np.linalg.norm(side), 1e-9)
            other = np.cross(along, side)
            r = 1.3 * radius * (1 - i / 11.5)
            for turn_ in (0, 2.094, 4.189):
                points.append(c + r * (side * np.cos(turn_) + other * np.sin(turn_)))
                rgb.append(s["rgb"][hair[0]])
        for i in range(10):
            for j in range(3):
                q, w = base + i * 3 + j, base + i * 3 + (j + 1) % 3
                for tri in ((q, w, w + 3), (q, w + 3, q + 3)):
                    faces.append(tri)
                    uvs.append(s["uv"][spot])
        faces.append((base + 2, base + 1, base))
        uvs.append(s["uv"][spot])
        added += 33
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
    calm(s, group)
    if lod == 0:
        curls(s, group)
        group = groups(s)
    points, faces = s["points"], np.asarray(s["faces"])
    uv = unwrap(faces, points, group, SIZE[lod])
    saved = CACHE / "inf.cashier.paint.npz"
    if lod == 0:
        used, where, normal, colour, mine = paint_lod0(s, faces, uv, group)
        np.savez(saved, p=where[::2], n=normal[::2], c=colour[::2], g=mine[::2])
    else:
        source = [np.load(saved)[k] for k in ("p", "n", "c", "g")]
        used, colour = take_over(s, faces, uv, group, lod, source)
    texture = np.zeros((SIZE[lod], SIZE[lod], 3))
    texture[used] = colour
    fill = distance_transform_edt(~used, return_distances=False, return_indices=True)
    texture = texture[tuple(fill)]
    if lod == 0:
        # Stitching and weave survive the halved map.
        texture += 0.45 * (texture - gaussian_filter(texture, (2.5, 2.5, 0)))
    texture = texture.clip(0, 1)
    # Vertex colour is the fallback where no map is bound.
    rgb = np.zeros((len(points), 3))
    rgb[faces.ravel()] = sample(texture, uv[:, :, 0].ravel() * SIZE[lod] - 0.5, (1 - uv[:, :, 1].ravel()) * SIZE[lod] - 0.5)
    s.update(uv=uv, texture=texture, rgb=rgb)
    return s
