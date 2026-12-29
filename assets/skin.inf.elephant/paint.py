"""Repaint the reconstructed infected elephant from its target picture; shape.py finishes its surface first.

surface_transfer.py calls paint() with the fitted game-space mesh (x forward, y up, z to its right). LOD0 aims a
camera at the body the way the target picture was taken, follows the picture with a dense flow and mirrors the seen
side onto the far one. It leaves the painted body as a point cloud from which the far tiers take their colours.
"""

from pathlib import Path
import functools
import json
import os
import sys

import fast_simplification
import numpy as np
import xatlas
from numba import njit
from PIL import Image
from scipy.ndimage import binary_erosion, binary_opening, distance_transform_edt, gaussian_filter, map_coordinates
from scipy.spatial import cKDTree
from skimage.registration import optical_flow_tvl1

HERE = Path(__file__).resolve().parent
sys.path.insert(0, str(HERE))
from shape import BODY, EYE, GUM, HAIR, IVORY, JAW, LID, TOOTH, build, normals

ROOT = HERE.parents[1]
CLOUD = ROOT / ".cache/assets/figures/inf.elephant.cloud.npz"
NEAR = CLOUD.parent / "inf.elephant.near.npz"
# yaw, pitch, roll, position and focal length of the target picture, fitted to the body's outline.
CAMERA = np.array([0.4547, 0.1545, 0.0207, 13.9107, 3.8397, 6.6251, 4974.6691])
SIZE = (1221, 1289)
ATLAS = [2048, 512, 256]
# The eye in the target picture, and its size there over the size of ours.
PUPIL = np.array([708.0, 392.0])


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
        x0, x1 = max(0, int(min(a[0], b[0], c[0]) - 1)), min(w - 1, int(max(a[0], b[0], c[0]) + 1))
        y0, y1 = max(0, int(min(a[1], b[1], c[1]) - 1)), min(h - 1, int(max(a[1], b[1], c[1]) + 1))
        for y in range(y0, y1 + 1):
            for x in range(x0, x1 + 1):
                px, py = x + 0.5, y + 0.5
                s = ((px - a[0]) * (c[1] - a[1]) - (py - a[1]) * (c[0] - a[0])) / det
                t = ((b[0] - a[0]) * (py - a[1]) - (b[1] - a[1]) * (px - a[0])) / det
                if min(s, t, 1 - s - t) < -1e-4:
                    continue
                z = (1 - s - t) * a[2] + s * b[2] + t * c[2]
                if z > depth[y, x]:
                    depth[y, x] = z
                    face[y, x] = i
                    bary[y, x, 0], bary[y, x, 1], bary[y, x, 2] = 1 - s - t, s, t
    return face, depth, bary


def look(p):
    yaw, pitch, roll, x, y, z, focal = CAMERA
    cy, sy, cp, sp, cr, sr = np.cos(yaw), np.sin(yaw), np.cos(pitch), np.sin(pitch), np.cos(roll), np.sin(roll)
    right, forward = np.array([sy, 0, -cy]), np.array([-cy * cp, -sp, -sy * cp])
    up = np.cross(right, forward)
    right, up = right * cr + up * sr, up * cr - right * sr
    q = np.asarray(p) - [x, y, z]
    depth = np.maximum(q @ forward, 0.2)
    return np.column_stack([SIZE[0] / 2 + focal * (q @ right) / depth, SIZE[1] / 2 - focal * (q @ up) / depth]), depth


def sample(image, x, y):
    return np.stack([map_coordinates(image[..., i], [y, x], order=1, mode="nearest") for i in range(3)], -1)


def noise(p, seed=0.0):
    """Cheap smooth value noise in -1..1."""
    x, y, z = (p + seed).T
    n = np.sin(x * 1.7 + 1.9 * np.sin(y * 1.3 + z)) + np.sin(y * 2.3 + 1.6 * np.sin(z * 1.9 + x))
    return (n + np.sin(z * 2.9 + 1.4 * np.sin(x * 2.2 - y))) / 3


def wrinkles(q):
    """Creases of the hide, 0..1: folds ringing the legs and trunk, and a net of fine cracks."""
    fold = 1 - np.clip(np.abs(noise(q * [5, 24, 5], 2) + 0.25 * noise(q * [23, 11, 23], 8)) / 0.16, 0, 1)
    crack = 1 - np.clip(np.abs(noise(q * [27, 31, 27], 4)) / 0.13, 0, 1)
    fine = 1 - np.clip(np.abs(noise(q * [61, 67, 61], 11)) / 0.17, 0, 1)
    return np.clip(0.55 * fold + 0.45 * crack + 0.25 * fine, 0, 1)


def around(p, value, weight, radius=0.17):
    """Weighted mean of a painted value over the hide near each point, through a coarse voxel grid."""
    cell = radius / 3
    low = p.min(0) - radius * 2
    at = ((p - low) / cell).T
    shape = tuple((at.max(1) + 8).astype(int))
    index = np.ravel_multi_index(np.round(at).astype(int), shape)
    total = gaussian_filter(np.bincount(index, value * weight, np.prod(shape)).reshape(shape), 3)
    count = gaussian_filter(np.bincount(index, weight, np.prod(shape)).reshape(shape), 3)
    return map_coordinates(total, at, order=1) / np.maximum(map_coordinates(count, at, order=1), 1e-9)


# Plain hide in the target picture (left, top, right, bottom), clear of wounds, rim light and outlines.
HIDE = ((465, 740, 575, 945), (748, 822, 850, 965), (195, 550, 292, 765))
SCALE = 215  # texels of the quilt per metre


@functools.cache
def quilt(size=1800, block=54, lap=24):
    """One large sheet of hide (mean 1), stitched from the picture's own patches along their least visible cuts."""
    grey = np.asarray(Image.open(HERE / "paint/target.webp").convert("L")).astype(float) / 255
    grey = np.clip(grey / np.maximum(gaussian_filter(grey, 12), 0.05), 0.45, 1.55)
    patches = []
    for x0, y0, x1, y1 in HIDE:
        plain = (grey[y0:y1, x0:x1] - grey[y0:y1, x0:x1].mean()) / grey[y0:y1, x0:x1].std()
        patches += [plain[y : y + block, x : x + block] for y in range(0, y1 - y0 - block + 1, 5) for x in range(0, x1 - x0 - block + 1, 5)]
    patches = np.array(patches)
    random = np.random.default_rng(7)
    step = block - lap
    count = (size - lap) // step
    sheet = np.zeros((count * step + lap,) * 2)
    used = np.full((count, count), -1)

    def cut(error):
        """How much of the new patch shows on each row of an overlap: 0 left of its cheapest cut, 1 right of it."""
        cost = error.copy()
        for i in range(1, len(cost)):
            before = np.pad(cost[i - 1], 1, constant_values=np.inf)
            cost[i] += np.minimum(np.minimum(before[:-2], before[1:-1]), before[2:])
        at = np.zeros(len(cost), int)
        at[-1] = cost[-1].argmin()
        for i in range(len(cost) - 2, -1, -1):
            low = max(at[i + 1] - 1, 0)
            at[i] = low + cost[i, low : at[i + 1] + 2].argmin()
        return np.clip((np.arange(lap) - at[:, None]) / 3 + 0.5, 0, 1)

    for row in range(count):
        for column in range(count):
            y, x = row * step, column * step
            old = sheet[y : y + block, x : x + block]
            error = np.zeros(len(patches))
            if column:
                error += ((patches[:, :, :lap] - old[:, :lap]) ** 2).sum((1, 2))
            if row:
                error += ((patches[:, :lap] - old[:lap]) ** 2).sum((1, 2))
            # A neighbourhood never shows the same piece of skin twice.
            for other in used[max(row - 3, 0) : row + 1, max(column - 3, 0) : column + 4].ravel():
                if other >= 0:
                    error[max(other - 3, 0) : other + 4] = np.inf
            pick = random.choice(np.argsort(error)[:6])
            used[row, column] = pick
            new, share = patches[pick], np.ones((block, block))
            if column:
                share[:, :lap] = np.minimum(share[:, :lap], cut((new[:, :lap] - old[:, :lap]) ** 2))
            if row:
                share[:lap] = np.minimum(share[:lap], cut(((new[:lap] - old[:lap]) ** 2).T).T)
            sheet[y : y + block, x : x + block] = old + (new - old) * share
    # Dark creases carry the look of the hide; bright grains would only speckle it.
    sheet = np.clip(1 + 0.2 * sheet, 0.4, 1.16)
    return sheet / sheet.mean()


def hide_detail(q, n, folds=0.7):
    """Creases and pores of the picture's hide laid over the body from three sides (mean 1), nowhere repeated."""
    sheet = quilt()
    weight = np.abs(n) ** 6
    weight /= weight.sum(1, keepdims=True)
    out = 0
    for axis, (a, b) in enumerate(((2, 1), (0, 2), (0, 1))):
        # Opposite sides read different parts of the sheet, so they never mirror each other.
        shift = 610 * axis + 877 * (n[:, axis] < 0)
        u, v = q[:, a] * SCALE + 900 + shift, -q[:, b] * SCALE + 1000 + 1.7 * shift
        fine, broad = (map_coordinates(sheet, [v * k % sheet.shape[0], u * k % sheet.shape[1]], order=1, mode="grid-wrap") for k in (1, 0.42))
        # The game camera reads the broad folds, a close look the fine ones.
        out = out + weight[:, axis] * fine * broad**folds
    return out


class Picture:
    """The target, its backdrop filled from the hide, and the flow from the body's render onto it."""

    def __init__(self, surface, uv_source, texture_source):
        rgb = np.asarray(Image.open(HERE / "paint/target.webp").convert("RGB")).astype(float) / 255
        figure = binary_opening((rgb[..., 0] > rgb[..., 2] + 0.012) | (rgb[..., 0] > 0.6), iterations=2)
        figure[:60] = False
        near = distance_transform_edt(~binary_erosion(figure, iterations=4), return_distances=False, return_indices=True)
        self.figure = figure
        filled = rgb[tuple(near)]
        # The orange rim light belongs to the picture's own lamp: keep its hair and creases, cool its colour.
        r, g, b = (filled[..., i] * 255 for i in range(3))
        lamp = gaussian_filter(np.clip((r - 125) / 70, 0, 1) * np.clip((g - b * 1.1) / 18, 0, 1), 1.0)[..., None]
        ivory = gaussian_filter(np.clip((g - 105) / 40, 0, 1), 2.0)[..., None]
        lamp *= 1 - ivory
        light = (filled @ [0.3, 0.55, 0.15])[..., None]
        filled = filled * (1 - lamp) + lamp * (np.array([1.08, 0.9, 0.95]) * light * 0.8)
        # Flatten part of the baked shading; the game lights the hide again.
        broad = gaussian_filter((light[..., 0] * figure), 38) / np.maximum(gaussian_filter(figure.astype(float), 38), 1e-3)
        self.rgb = filled * np.clip((0.33 / np.maximum(broad, 0.08)) ** 0.35, 0.8, 1.4)[..., None]
        self.outside = distance_transform_edt(~figure)
        points, faces = surface
        at, depth = look(points)
        face, z, bary = raster(np.concatenate([at, (1 / depth)[:, None]], 1)[faces], *SIZE)
        self.depth = np.where(face >= 0, 1 / np.maximum(z, 1e-9), 1e3)
        seen = face >= 0
        f, weight = face[seen], bary[seen]
        coord = (uv_source[f] * weight[..., None]).sum(1)
        h, w = texture_source.shape[:2]
        image = np.zeros((SIZE[1], SIZE[0], 3))
        image[seen] = sample(texture_source, coord[:, 0] * w - 0.5, (1 - coord[:, 1]) * h - 0.5)

        def flat(picture, mask):
            light = np.where(mask, picture @ [0.3, 0.55, 0.15], 0.0)
            count = np.maximum(gaussian_filter(mask.astype(float), 16), 1e-3)
            mean = gaussian_filter(light, 16) / count
            spread = np.sqrt(np.maximum(gaussian_filter(light * light, 16) / count - mean * mean, 1e-4))
            return np.where(mask, np.clip((light - mean) / (spread + 0.08), -2, 2) * 0.25 + 0.5, 0.0)

        v, u = optical_flow_tvl1(flat(image, seen), flat(rgb, figure), attachment=9, tightness=0.3, num_warp=12, num_iter=20)
        u, v = (np.clip(gaussian_filter(k, 3), -46, 46) for k in (u, v))
        self.flow = np.stack([u, v], -1)
        debug = os.environ.get("PAINT_DEBUG")
        if debug:
            y, x = np.mgrid[0:SIZE[1], 0:SIZE[0]].astype(float)
            warped = np.where(seen[..., None], sample(self.rgb, x + u, y + v), rgb * 0.4)
            Image.fromarray((np.concatenate([image, warped, rgb], 1).clip(0, 1) * 255).astype(np.uint8)).save(debug)
        print("flow median px", np.median(np.hypot(u, v)[seen]).round(1))

    def read(self, p, n):
        """Colour of surface points and how well the picture shows them (0..1)."""
        at, depth = look(p)
        x, y = at[:, 0] - 0.5, at[:, 1] - 0.5
        u = map_coordinates(self.flow[..., 0], [y, x], order=1, mode="nearest")
        v = map_coordinates(self.flow[..., 1], [y, x], order=1, mode="nearest")
        # Around the eye follow the picture's own socket exactly.
        eye = look(EYE[None])[0][0]
        near = np.exp(-(((at - eye) ** 2).sum(1) / 46**2) ** 2)
        shift = PUPIL - eye
        u, v = u + (shift[0] - u) * near, v + (shift[1] - v) * near
        view = CAMERA[3:6] - p
        view /= np.linalg.norm(view, axis=1, keepdims=True)
        facing = np.clip(((n * view).sum(1) - 0.1) / 0.36, 0, 1)
        front = np.full(len(p), -1.0)
        for dx, dy in ((0, 0), (3, 0), (-3, 0), (0, 3), (0, -3)):
            front = np.maximum(front, map_coordinates(self.depth, [y + dy, x + dx], order=0, mode="nearest"))
        hidden = depth > front + 0.09
        off = map_coordinates(self.outside, [y + v, x + u], order=1, mode="nearest")
        return sample(self.rgb, x + u, y + v), facing * ~hidden * np.clip(1 - off / 9, 0, 1)


def collapse(names, target, skin, apart=0.0, tail=True):
    """A far tier: the finished near surface welded shut and simplified, with the weights of its nearest points.
    `apart` keeps ears that hang close to the shoulder (metres) from growing onto it. `tail`: keep the tail."""
    near = np.load(NEAR)
    _, first, weld = np.unique(near["points"].round(4), axis=0, return_index=True, return_inverse=True)
    points, faces = near["points"][first], weld.ravel()[near[skin]]
    faces = faces[(faces[:, 0] != faces[:, 1]) & (faces[:, 1] != faces[:, 2]) & (faces[:, 2] != faces[:, 0])]
    held = ((near["indices"] == names.index("tail")) * near["weights"]).sum(1)[first]
    if not tail:
        faces = faces[~(held[faces] > 0.02).any(1)]
    # The curled trunk is thin and would go first: it counts for more than its size.
    grip = np.clip((points[:, 0] - 1.75) / 0.3, 0, 1) * np.clip((points[:, 1] - 1.7) / 0.3, 0, 1)
    wide = points + (points - [2.0, 2.2, 0]) * (0.9 * grip)[:, None]
    # So does the tail, or it pinches to a point halfway down.
    wide[:, 2] *= 1 + 1.6 * held
    ears = np.isin(near["indices"], [names.index("earL"), names.index("earR")])
    wide[:, 2] += apart * np.sign(points[:, 2]) * np.clip((ears * near["weights"]).sum(1)[first] * 4 - 1, 0, 1)
    tight, faces = wide.astype(np.float32), faces.astype(np.int32)
    while len(faces) > target:
        tight, faces = fast_simplification.simplify(tight, faces, target_count=target, agg=6)
    used = np.unique(weld.ravel()[near[skin]])
    points = points[used[cKDTree(wide[used]).query(tight)[1]]]
    held = np.unique(near[skin])
    row = held[cKDTree(near["points"][held]).query(points)[1]]
    return points.astype(float), faces.astype(int), np.zeros((len(faces), 3, 2)), near["indices"][row], near["weights"][row]


def plant(points):
    """The scan leaves three feet a few centimetres over the road. Draw each leg down until its sole touches."""
    points = points.copy()
    x, y, z = points.T.copy()
    for front in (True, False):
        for side in (-1, 1):
            leg = ((x > -0.1) == front) & (z * side > 0.15) & (x < 1.6)
            gap = y[leg & (y < 0.6)].min()
            points[leg, 1] -= gap * np.clip((0.95 - y[leg]) / 0.6, 0, 1)
    return points


def paint(s):
    points, faces, rest = s["points"], s["faces"], s["rest"]
    indices, weights = s["indices"], s["weights"]
    lod = int(Path(s["atlas"]).name.split(".lod")[1][0])
    old, old_uv = s["texture"], s["uv"]
    height, width = old.shape[:2]
    names = list(rest)
    if lod:
        points, faces, old_uv, indices, weights = collapse(names, *(None, (484, "faces"), (222, "body"))[lod])
    # 42 of the budget's triangles are the caps under cut limbs, the rest of the gap are the eye balls of build.py.
    points, faces, old_uv, indices, weights, kinds, shade = build(points, faces, old_uv, indices, weights, names, lod, (6358, 540, 274)[lod])
    picture = Picture((points, faces[kinds == BODY]), old_uv[kinds == BODY], old) if lod == 0 else None

    size = ATLAS[lod]
    atlas = xatlas.Atlas()
    drawn = kinds != HAIR
    head = np.clip((points[:, 0] - 1.0) / 0.4, 0, 1) * (points[:, 1] > 1.4)
    # The face is looked at closest: give it more of the map.
    atlas.add_mesh((points * (1 + 0.45 * head)[:, None]).astype(np.float32), faces[drawn].astype(np.uint32))
    charts, pack = xatlas.ChartOptions(), xatlas.PackOptions()
    charts.max_iterations, charts.max_cost = 2, 8 if lod == 0 else 30
    pack.resolution, pack.padding, pack.bruteForce = size, 5 if lod == 0 else 2, False
    atlas.generate(charts, pack)
    mapping, corners, chart_uv = atlas[0]
    assert (mapping[corners] == faces[drawn]).all()
    new_uv = np.zeros((len(faces), 3, 2))
    new_uv[drawn] = chart_uv[corners]

    face_id, _, bary = raster(np.concatenate([new_uv[drawn] * size * [1, -1] + [0, size], np.ones((drawn.sum(), 3, 1))], 2), size, size)
    used = face_id >= 0
    f, b = face_id[used], bary[used]
    p = (points[faces[f]] * b[..., None]).sum(1)
    n = (shade[faces[f]] * b[..., None]).sum(1)
    n /= np.maximum(np.linalg.norm(n, axis=1, keepdims=True), 1e-9)
    kind = kinds[f]
    body = kind == BODY
    colour = np.zeros((len(p), 3))

    if lod == 0:
        coord = (old_uv[f[body]] * b[body][..., None]).sum(1)
        scan = sample(old, coord[:, 0] * width - 0.5, (1 - coord[:, 1]) * height - 0.5)
        q, m = p[body], n[body]
        direct, seen = picture.read(q, m)
        mirrored, far = picture.read(q * [1, 1, -1], m * [1, 1, -1])
        far = far * (1 - seen)
        # What no picture shows takes the seen hide's own tone, shaded by the scan and creased like the rest.
        have = seen + far
        shown = ((direct * seen[:, None] + mirrored * far[:, None]) / np.maximum(have, 1e-6)[:, None])
        hidden = (have > 0.9) & (shown[:, 0] < shown[:, 1] * 1.9) & (shown[:, 1] < 0.4)
        tone = np.median(shown[hidden], axis=0)
        light = scan @ [0.3, 0.55, 0.15]
        gloom = np.clip((light / np.median(light)) ** 0.25, 0.85, 1.08)
        detail = hide_detail(q, m)
        # Long shallow folds ring the body and the legs.
        slack = noise(q * [10, 15, 3.5], 2) + 0.22 * noise(q * [21, 26, 17], 8)
        fold = np.clip(1 - np.abs(slack) / 0.11, 0, 1) * np.clip(0.55 + 0.9 * noise(q * [4, 5, 4], 13), 0, 1)
        unseen = tone * (gloom * detail * (1 - 0.3 * fold) * (1 + 0.08 * noise(q * [6, 8, 6], 5)))[:, None]
        sore = ((scan[:, 0] > scan[:, 1] * 1.9) & (scan[:, 0] > 0.3)).astype(float)
        # The scan smeared red along the belly.
        sore *= ~((np.abs(q[:, 2]) < 0.55) & (q[:, 1] < 1.25) & (q[:, 1] > 0.6) & (np.abs(q[:, 0]) < 1.0))
        # Red turns orange where the lamps graze the back and the ears' far side.
        sore *= 1 - np.clip((q[:, 1] - 1.25) / 0.2, 0, 1)
        # Torn skin with a soft, bruised border.
        sore = np.clip(around(q, sore, np.ones(len(q)), 0.04) * 2.6 - 0.95 + 0.5 * noise(q * [31, 37, 31], 6) + 0.9 * (detail - 1), 0, 1)[:, None]
        raw = np.clip(0.8 + 0.35 * noise(q * [13, 17, 13], 7), 0.4, 1.1) * (0.4 + 0.6 * detail)
        unseen = unseen * (1 - sore) + np.array([0.3, 0.04, 0.05]) * raw[:, None] * sore
        # The back catches the lamps squarely.
        top = 1 - 0.16 * np.clip(m[:, 1] * 1.5 - 0.3, 0, 1)
        have = seen + far
        mixed = (direct * seen[:, None] + mirrored * far[:, None]) / np.maximum(have, 1e-6)[:, None]
        # Fade the picture out over a hand's width, so its border never shows as a seam.
        cover = np.clip(have * 1.6, 0, 1)
        cover = np.minimum(cover, around(q + m * 0.3, cover, np.ones(len(q)), 0.14) ** 1.3)[:, None]
        mixed = unseen + (mixed - unseen) * cover
        mixed *= top[:, None]
        light = (mixed @ [0.3, 0.55, 0.15])[:, None]
        grey = light * [1.0, 0.99, 1.02]
        r, g, bl = mixed.T
        ivory = np.clip((g - 0.42) / 0.14, 0, 1) * np.clip((q[:, 0] - 1.2) / 0.1, 0, 1) * (q[:, 1] < 2.1)
        wound = np.clip((r - g * 2.0 - 0.06) / 0.1, 0, 1)
        hide = ((1 - ivory) * (1 - wound))[:, None]
        # A dusky mauve-brown hide with dark creases and dry, pale ridges.
        dusk = mixed + (grey - mixed) * 0.14
        dusk = (dusk * [0.94, 0.9, 0.92]).clip(0, 1) ** 1.06
        mixed = mixed + (dusk - mixed) * hide
        # One hide all over: pull each region's brightness and hue to those of the face and forelegs,
        # keeping the creases, and add the picture's grain where the projection is soft.
        flesh = np.clip((mixed[:, 0] - mixed[:, 1] * 1.55) / 0.08, 0, 1)
        tusks = np.clip((g - 0.34) / 0.1, 0, 1) * (q[:, 0] > 2.0) * (q[:, 1] < 2.05) * (np.abs(q[:, 2]) > 0.3)
        keep = hide * ((1 - flesh) * (1 - tusks))[:, None]
        plain = keep[:, 0]
        light = mixed @ [0.3, 0.55, 0.15]
        local = around(q + m * 0.3, light, plain)
        front = (cover[:, 0] > 0.9) & (plain > 0.9)
        level = np.median(light[front]) * 0.94
        tint = np.median(mixed[front] / np.maximum(light[front], 0.05)[:, None], axis=0)
        # The haunches and back stand under the lamp: a shade darker and cooler than the face.
        rear = np.maximum(np.clip((1.1 - q[:, 0]) / 0.9, 0, 1), 1 - cover[:, 0])
        goal = level * (1 - 0.34 * rear - 0.32 * np.clip(m[:, 1], 0, 1))
        tint = tint * [0.96, 0.99, 1.06]
        even = mixed * np.clip(goal / np.maximum(local, 0.05), 0.5, 1.3)[:, None] ** 0.9
        even += ((even @ [0.3, 0.55, 0.15])[:, None] * tint - even) * 0.55
        even *= (1 + 0.55 * (detail - 1) * (1 - 0.8 * cover[:, 0]))[:, None]
        even += (even * [0.86, 0.95, 1.16] - even) * rear[:, None]
        mixed += (even - mixed) * keep
        # Old ivory, warmer than the hide around it.
        ivory = np.maximum(ivory, tusks)
        mixed += (np.clip(mixed @ [0.3, 0.55, 0.15] * 1.25, 0.35, 0.72)[:, None] * [1.14, 1.02, 0.8] - mixed) * tusks[:, None]
        # The game's lamps are dimmer than the picture's: lift the midtones.
        mixed = (mixed.clip(0, 1) ** 0.82 * 1.22).clip(0, 1) * (1 - 0.1 * ivory)[:, None]
        cracks = 1 - np.clip(np.abs(noise(q * [70, 24, 70], 14)) / 0.07, 0, 1)
        mixed += ivory[:, None] * (np.array([0.02, 0.0, -0.025]) - 0.14 * cracks[:, None])
        # No orange: raw flesh on this animal is deep red.
        r, g, bl = mixed.T
        warm = np.clip((r - g * 1.28) / 0.06, 0, 1) * np.clip((g - bl * 1.06) / 0.03, 0, 1) * (1 - ivory)
        mixed += (np.column_stack([r * 0.55, g * 0.3, g * 0.36]) - mixed) * warm[:, None]
        # Horn-coloured toenails.
        nail = np.clip((0.3 - q[:, 1]) / 0.05, 0, 1) * np.clip((m[:, 0] - 0.35) / 0.3, 0, 1) * np.clip((q[:, 1] - 0.03) / 0.04, 0, 1)
        nail *= np.clip((mixed @ [0.3, 0.55, 0.15]) / np.maximum(around(q, mixed @ [0.3, 0.55, 0.15], np.ones(len(q)), 0.09), 0.02) * 3 - 2.6, 0, 1)
        mixed += (mixed * [1.42, 1.33, 1.2] - mixed) * nail[:, None]
        colour[body] = mixed
    else:
        cloud = np.load(CLOUD)
        tree = cKDTree(np.column_stack([cloud["p"], cloud["n"] * 0.09]))
        _, row = tree.query(np.column_stack([p[body], n[body] * 0.09]), k=[9, 6][lod - 1] * 4)
        # Flat far facets catch more light than the creased near hide.
        colour[body] = cloud["c"][row].mean(1) * (None, 0.86, 0.74)[lod]

    skin = np.array([0.36, 0.25, 0.27])
    if lod == 0:
        tree = cKDTree(p[body][::5])
        shown = colour[body][::5]

        def near(which, count=60):
            _, row = tree.query(p[which], k=count)
            around_it = shown[row]
            plain = (around_it[..., 0] < around_it[..., 1] * 1.75) & (around_it[..., 1] < 0.45)
            return np.where(plain.any(1)[:, None], (around_it * plain[..., None]).sum(1) / np.maximum(plain.sum(1), 1)[:, None], skin)

        lid = kind == LID
        q, eye = p[lid] * np.where(p[lid][:, 2:] < 0, [1, 1, -1], 1), np.array(EYE)
        ring = np.linalg.norm(q - eye, axis=1)
        # The picture's own wrinkled socket, read a little wider than ours so its glowing ball stays out.
        at = eye + (q - eye) * (1 + 0.12 * np.clip((0.15 - ring) / 0.06, 0, 1))[:, None]
        read, seen = picture.read(at, np.tile(CAMERA[3:6] - eye, (len(q), 1)) / np.linalg.norm(CAMERA[3:6] - eye))
        read = (read.clip(0, 1) ** 0.82 * 1.1).clip(0, 1)
        # Its red glow stays only as a sore rim.
        glow = np.clip((read[:, 0] - read[:, 1] * 2.2) / 0.1, 0, 1)[:, None]
        read = read * (1 - glow) + np.array([0.3, 0.07, 0.08]) * glow
        hide = near(lid)
        # Fade into the hide at the border.
        share = (np.clip((0.215 - ring) / 0.07, 0, 1) * np.clip(seen + 0.4, 0, 1))[:, None]
        tone = hide * (0.4 + 0.6 * hide_detail(q * 1.3, n[lid]))[:, None]
        tone = tone + (read - tone) * share
        rim = np.clip((0.1 - ring) / 0.018, 0, 1)[:, None]
        colour[lid] = tone * (1 - rim) + np.array([0.13, 0.02, 0.028]) * rim
        gum = kind == GUM
        q = p[gum]
        colour[gum] = near(gum) * (0.35 + 0.65 * hide_detail(q * 1.4, n[gum]) * np.clip(1.1 - (1.76 - q[:, 1]) * 3.5, 0.6, 1.1))[:, None]
        jaw = kind == JAW
        q = p[jaw]
        inner = np.clip((n[jaw][:, 1] * 0.8 + n[jaw][:, 0] * 0.55 - 0.18) / 0.25, 0, 1)[:, None]
        wet = np.array([0.42, 0.035, 0.05]) * (0.8 + 0.2 * noise(q * [24, 16, 30], 5))[:, None]
        colour[jaw] = (skin * 0.9 * (0.3 + 0.7 * hide_detail(q, n[jaw]))[:, None]) * (1 - inner) + wet * inner
        metal = kind == TOOTH
        q = p[metal]
        steel = 0.5 + 0.16 * noise(q * [90, 60, 90], 3) + 0.18 * n[metal][:, 1]
        colour[metal] = steel[:, None] * np.array([1.0, 0.96, 0.92])
    ivory = kind == IVORY
    q = p[ivory]
    reach = np.clip((q[:, 0] - 1.8) / 0.8, 0, 1)[:, None]
    grain = 0.9 + 0.1 * noise(q * [16, 46, 46], 21) + 0.05 * noise(q * [60, 130, 130], 8)
    crack = np.clip(1 - np.abs(noise(q * [9, 60, 60], 14)) / 0.05, 0, 1) * 0.22 + np.clip(1 - np.abs(noise(q * [52, 14, 14], 2)) / 0.045, 0, 1) * 0.14
    root = np.array([0.5, 0.36, 0.27]) * (1 - np.clip(reach * 3.2, 0, 1)) + np.array([0.84, 0.69, 0.54]) * np.clip(reach * 3.2, 0, 1)
    colour[ivory] = root * (grain * (1 - crack) * (1 - 0.12 * reach[:, 0]))[:, None]

    colour = colour.clip(0, 1)
    if lod == 0:
        on = np.flatnonzero(np.isin(kind, (BODY, LID)))
        np.savez(CLOUD, p=p[on[::3]], n=n[on[::3]], c=colour[on[::3]])
    texture = np.zeros((size, size, 3))
    texture[used] = colour
    nearest = distance_transform_edt(~used, return_distances=False, return_indices=True)
    texture = texture[tuple(nearest)]
    if (kinds == HAIR).any():
        # Every blade reads one swatch in the widest gap of the map: root dark, tip dry and light.
        room = distance_transform_edt(np.pad(~used, 1))[1:-1, 1:-1]
        y, x = np.unravel_index(np.argmax(room), room.shape)
        r = min(24, int(room[y, x] * 0.7))
        assert r >= 6, "no room for the hair swatch"
        texture[y - r : y + r, x - r : x + r] = np.linspace([0.34, 0.24, 0.23], [0.64, 0.48, 0.41], 2 * r)[:, None]
        blade = np.array([[x, y - r * 0.4], [x, y - r * 0.4], [x, y + r * 0.4]]) / size
        new_uv[kinds == HAIR] = np.column_stack([blade[:, 0], 1 - blade[:, 1]])

    unplanted = points
    points = plant(points)
    rgb = np.zeros((len(points), 3))
    for k in range(3):
        rgb[faces[:, k]] = sample(texture, new_uv[:, k, 0] * size - 0.5, (1 - new_uv[:, k, 1]) * size - 0.5)
    if lod == 0:
        solid = np.isin(kinds, (BODY, JAW))
        np.savez(NEAR, points=unplanted, faces=faces[solid], body=faces[kinds == BODY], indices=indices, weights=weights)
        # Hair and gathered skin light with the hide they grow from (build.py).
        (CLOUD.parent / "inf.elephant.normals.json").write_text(json.dumps(shade.round(4).tolist()))
    s.update(points=points, faces=faces, uv=new_uv, texture=texture, rgb=rgb, indices=indices, weights=weights)
    return s
