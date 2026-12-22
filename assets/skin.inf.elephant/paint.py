"""Repaint the reconstructed infected elephant from its target picture and give its eyes heavy lids.

surface_transfer.py calls paint() with the fitted game-space mesh (x forward, y up, z to its right). LOD0 aims a
camera at the body the way the target picture was taken, follows the picture with a dense flow and mirrors the seen
side onto the far one. It leaves the painted body as a point cloud from which the far tiers take their colours.
"""

from pathlib import Path
import os

import numpy as np
import xatlas
from numba import njit
from PIL import Image
from scipy.ndimage import binary_erosion, binary_opening, distance_transform_edt, gaussian_filter, map_coordinates
from scipy.spatial import cKDTree
from skimage.registration import optical_flow_tvl1

HERE = Path(__file__).resolve().parent
ROOT = HERE.parents[1]
CLOUD = ROOT / ".cache/assets/figures/inf.elephant.cloud.npz"
# yaw, pitch, roll, position and focal length of the target picture, fitted to the body's outline.
CAMERA = np.array([0.4547, 0.1545, 0.0207, 13.9107, 3.8397, 6.6251, 4974.6691])
SIZE = (1221, 1289)
ATLAS = [2048, 512, 256]
# The eye balls of build.py.
EYE = np.array([1.748, 2.34, 0.418])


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


def normals(points, faces):
    # Smooth across the split vertices of the scan.
    _, weld = np.unique(points.round(5), axis=0, return_inverse=True)
    weld = weld.ravel()
    n = np.zeros((weld.max() + 1, 3))
    cross = np.cross(points[faces[:, 1]] - points[faces[:, 0]], points[faces[:, 2]] - points[faces[:, 0]])
    for k in range(3):
        np.add.at(n, weld[faces[:, k]], cross)
    n = n[weld]
    return n / np.maximum(np.linalg.norm(n, axis=1, keepdims=True), 1e-9)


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


def hide_detail(q, n):
    """Creases and pores lifted from the picture's foreleg and laid over the body from three sides (mean 1)."""
    rgb = np.asarray(Image.open(HERE / "paint/target.webp").convert("L")).astype(float) / 255
    patch = rgb[840:1010, 455:600]
    patch = np.clip(patch / np.maximum(gaussian_filter(patch, 9), 0.05), 0.55, 1.45)
    # Mirrored once each way so it tiles without a seam.
    tile = np.block([[patch, patch[:, ::-1]], [patch[::-1], patch[::-1, ::-1]]])
    weight = np.abs(n) ** 4
    weight /= weight.sum(1, keepdims=True)
    out = 0
    for axis, (a, b) in enumerate(((2, 1), (0, 2), (0, 1))):
        u, v = q[:, a] * 330 + 71 * axis, -q[:, b] * 330 + 37 * axis
        out = out + weight[:, axis] * map_coordinates(tile, [v % tile.shape[0], u % tile.shape[1]], order=1, mode="grid-wrap")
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
        view = CAMERA[3:6] - p
        view /= np.linalg.norm(view, axis=1, keepdims=True)
        facing = np.clip(((n * view).sum(1) - 0.1) / 0.36, 0, 1)
        front = np.full(len(p), -1.0)
        for dx, dy in ((0, 0), (3, 0), (-3, 0), (0, 3), (0, -3)):
            front = np.maximum(front, map_coordinates(self.depth, [y + dy, x + dx], order=0, mode="nearest"))
        hidden = depth > front + 0.09
        off = map_coordinates(self.outside, [y + v, x + u], order=1, mode="nearest")
        return sample(self.rgb, x + u, y + v), facing * ~hidden * np.clip(1 - off / 9, 0, 1)


def skin_depth(points, faces, x, y, side):
    """|z| of the outermost hide at (x, y) on one side."""
    a, b, c = (points[faces[:, i]] for i in range(3))
    det = (b[:, 0] - a[:, 0]) * (c[:, 1] - a[:, 1]) - (b[:, 1] - a[:, 1]) * (c[:, 0] - a[:, 0])
    det = np.where(np.abs(det) < 1e-9, 1e-9, det)
    u = ((x - a[:, 0]) * (c[:, 1] - a[:, 1]) - (y - a[:, 1]) * (c[:, 0] - a[:, 0])) / det
    v = ((b[:, 0] - a[:, 0]) * (y - a[:, 1]) - (b[:, 1] - a[:, 1]) * (x - a[:, 0])) / det
    z = side * ((1 - u - v) * a[:, 2] + u * b[:, 2] + v * c[:, 2])
    hit = (np.minimum(np.minimum(u, v), 1 - u - v) > -0.01) & (z > 0.2) & (z < 0.6)
    return z[hit].max() if hit.any() else EYE[2] - 0.02


def lid(side, lower, hide):
    """A thick fold of hide arching over (or under) one eye ball. `along` runs 0..1 from rear to front."""
    n, m = 7, 4
    t = np.linspace(0, 1, n)
    swing = (t - 0.5) * 2
    x = EYE[0] + swing * 0.098
    if lower:
        y = EYE[1] - 0.072 * (1 - swing**2) - 0.008 - swing * 0.012
        thick = 0.012 + 0.016 * (1 - swing**2)
    else:
        # The brow drops towards the trunk: an angry eye.
        y = EYE[1] + 0.062 * (1 - swing**2) + 0.012 - swing * 0.03
        thick = 0.018 + 0.03 * (1 - swing**2)
    # Half sunk into the hide, arching out over the ball in the middle.
    skin = np.array([skin_depth(*hide, a, b, side) for a, b in zip(x, y)])
    z = np.clip(skin - 0.008, EYE[2] - 0.05, EYE[2] + 0.04) * np.abs(swing) + (EYE[2] + 0.052) * (1 - np.abs(swing))
    path = np.column_stack([x, y, side * z])
    points, along = [], []
    for i, centre in enumerate(path):
        for k in range(m):
            q = k / m * 2 * np.pi
            points.append(centre + thick[i] * np.array([0, np.cos(q), side * np.sin(q)]))
            along.append((t[i], np.cos(q) * (-1 if lower else 1), np.sin(q)))
    faces = []
    for i in range(n - 1):
        for k in range(m):
            a, b = i * m + k, i * m + (k + 1) % m
            faces += [(a, b, a + m), (a + m, b, b + m)]
    # A flange of hide runs from the fold back into the head, so no gap shows behind it.
    away = -1 if lower else 1
    reach = y + away * (thick + 0.06 * (1 - swing**2) + 0.01)
    for i in range(n):
        points.append(np.array([x[i] + swing[i] * 0.02, reach[i], side * (skin_depth(*hide, x[i], reach[i], side) - 0.006)]))
        along.append((t[i], 1.0, 2.0))
    top = 0 if not lower else m // 2
    for i in range(n - 1):
        a, b, c, d = i * m + top, i * m + m + top, n * m + i, n * m + i + 1
        faces += [(a, b, c), (c, b, d)] if side * away < 0 else [(a, c, b), (c, d, b)]
    points, faces = np.array(points), np.array(faces)
    # Wind the tube outwards.
    core = np.concatenate([np.repeat(path, m, axis=0), path - [0, 0, side * 0.2]])
    a, b, c = (points[faces[:, i]] for i in range(3))
    normal = np.cross(b - a, c - a)
    flip = (((a + b + c) / 3 - core[faces].mean(1)) * normal).sum(1) < 0
    faces[flip] = faces[flip][:, ::-1]
    return points, faces, np.array(along)


def settle(points, faces, rounds=8):
    """Smooths the loose shards the scan left standing on the neck and withers."""
    _, first, weld = np.unique(points.round(5), axis=0, return_index=True, return_inverse=True)
    weld = weld.ravel()
    at = points[first].copy()
    w = weld[faces]
    edges = np.concatenate([w[:, [0, 1]], w[:, [1, 2]], w[:, [2, 0]]])
    edges = np.concatenate([edges, edges[:, ::-1]])
    x, y, z = at.T
    share = np.clip((x - 0.1) / 0.3, 0, 1) * np.clip((1.45 - x) / 0.25, 0, 1) * np.clip((y - 2.5) / 0.2, 0, 1) * (np.abs(z) < 0.45)
    for _ in range(rounds):
        total, count = np.zeros_like(at), np.zeros(len(at))
        np.add.at(total, edges[:, 0], at[edges[:, 1]])
        np.add.at(count, edges[:, 0], 1)
        at += (total / np.maximum(count, 1)[:, None] - at) * (0.6 * share * (count > 0))[:, None]
    return at[weld]


def collapse(points, faces, uv, indices, weights, target):
    """Merge the ends of the shortest edges until a far tier fits its budget with its eyes."""
    points = points.copy()
    while len(faces) > target:
        edges = np.concatenate([faces[:, [0, 1]], faces[:, [1, 2]], faces[:, [2, 0]]])
        a, b = edges[np.argmin(np.linalg.norm(points[edges[:, 0]] - points[edges[:, 1]], axis=1) + 9 * (np.abs(points[edges[:, 0]] - points[edges[:, 1]]).max(1) < 1e-6))]
        middle = (points[a] + points[b]) / 2
        points[(np.abs(points - points[a]).max(1) < 1e-6) | (np.abs(points - points[b]).max(1) < 1e-6)] = middle
        _, weld = np.unique(points.round(5), axis=0, return_inverse=True)
        w = weld.ravel()[faces]
        keep = (w[:, 0] != w[:, 1]) & (w[:, 1] != w[:, 2]) & (w[:, 2] != w[:, 0])
        faces, uv = faces[keep], uv[keep]
    used, faces = np.unique(faces, return_inverse=True)
    return points[used], faces.reshape(-1, 3), uv, indices[used], weights[used]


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
    points = settle(points, faces)
    picture = Picture((points, faces), old_uv, old) if lod == 0 else None
    if lod:
        points, faces, old_uv, indices, weights = collapse(points, faces, old_uv, indices, weights, (None, 540, 280)[lod])

    body_count, body_faces = len(points), len(faces)
    along = np.zeros((len(points), 3))
    kinds = np.zeros(len(faces), int)
    names = list(rest)
    if lod == 0:
        for side in (-1, 1):
            for lower in (False, True):
                p, f, t = lid(side, lower, (points[:body_count], s["faces"]))
                faces = np.concatenate([faces, f + len(points)])
                points = np.concatenate([points, p])
                along = np.concatenate([along, t])
                kinds = np.append(kinds, np.full(len(f), 1))
                indices = np.concatenate([indices, np.full((len(p), indices.shape[1]), names.index("head"))])
                share = np.zeros((len(p), weights.shape[1]))
                share[:, 0] = 1
                weights = np.concatenate([weights, share])

    size = ATLAS[lod]
    atlas = xatlas.Atlas()
    head = np.clip((points[:, 0] - 1.0) / 0.4, 0, 1) * (points[:, 1] > 1.4)
    # The face is looked at closest: give it more of the map.
    atlas.add_mesh((points * (1 + 0.45 * head)[:, None]).astype(np.float32), faces.astype(np.uint32))
    charts, pack = xatlas.ChartOptions(), xatlas.PackOptions()
    charts.max_iterations, charts.max_cost = 2, 8 if lod == 0 else 30
    pack.resolution, pack.padding, pack.bruteForce = size, 5 if lod == 0 else 2, False
    atlas.generate(charts, pack)
    mapping, corners, chart_uv = atlas[0]
    assert len(corners) == len(faces)
    assert (mapping[corners] == faces).all()
    new_uv = chart_uv[corners].astype(float)

    face_id, _, bary = raster(np.concatenate([new_uv * size * [1, -1] + [0, size], np.ones((len(faces), 3, 1))], 2), size, size)
    used = face_id >= 0
    f, b = face_id[used], bary[used]
    p = (points[faces[f]] * b[..., None]).sum(1)
    smooth = normals(points, faces)
    n = (smooth[faces[f]] * b[..., None]).sum(1)
    n /= np.maximum(np.linalg.norm(n, axis=1, keepdims=True), 1e-9)
    kind = kinds[f]
    body = kind == 0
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
        shade = np.clip((light / np.median(light)) ** 0.25, 0.85, 1.08)
        detail = hide_detail(q, m)
        unseen = tone * (shade * (0.35 + 0.65 * detail) * (1 + 0.08 * noise(q * [6, 8, 6], 5)))[:, None]
        sore = ((scan[:, 0] > scan[:, 1] * 1.9) & (scan[:, 0] > 0.3)).astype(float)
        # Torn skin with a soft, bruised border.
        sore = np.clip(around(q, sore, np.ones(len(q)), 0.05) * 1.3 - 0.15, 0, 1)[:, None]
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
        rear = np.clip((1.1 - q[:, 0]) / 0.9, 0, 1)
        goal = level * (1 - 0.24 * rear - 0.08 * np.clip(m[:, 1], 0, 1))
        tint = tint * [0.96, 0.99, 1.06]
        even = mixed * np.clip(goal / np.maximum(local, 0.05), 0.5, 1.3)[:, None] ** 0.9
        even += ((even @ [0.3, 0.55, 0.15])[:, None] * tint - even) * 0.55
        even *= (1 + 0.45 * (detail - 1) * (1 - 0.6 * cover[:, 0]))[:, None]
        even += (even * [0.94, 0.95, 1.07] - even) * rear[:, None]
        mixed += (even - mixed) * keep
        # Old ivory, warmer than the hide around it.
        ivory = np.maximum(ivory, tusks)
        mixed += (np.clip(mixed @ [0.3, 0.55, 0.15] * 1.25, 0.35, 0.72)[:, None] * [1.14, 1.02, 0.8] - mixed) * tusks[:, None]
        # Round ivory ends on the tusks.
        for side in (-1, 1):
            tusk = (ivory > 0.5) & (q[:, 0] > 2.0) & (q[:, 2] * side > 0.3)
            if tusk.sum() > 50:
                tip = q[tusk][np.argsort(q[tusk][:, 0])[-max(20, tusk.sum() // 100):]].mean(0)
                end = np.clip((0.17 - np.linalg.norm(q - tip, axis=1)) / 0.06, 0, 1)[:, None]
                bone = np.median(mixed[tusk], axis=0) * (0.9 + 0.1 * detail)[:, None]
                mixed = mixed * (1 - end) + bone * end
        # The game's lamps are dimmer than the picture's: lift the midtones.
        mixed = (mixed.clip(0, 1) ** 0.82 * 1.22).clip(0, 1) * (1 - 0.1 * ivory)[:, None]
        cracks = 1 - np.clip(np.abs(noise(q * [70, 24, 70], 14)) / 0.07, 0, 1)
        mixed += ivory[:, None] * (np.array([0.02, 0.0, -0.025]) - 0.14 * cracks[:, None])
        # Sore, dark skin folding around both eyes.
        eye = q * [1, 1, 1]
        eye[:, 2] = np.abs(eye[:, 2])
        d = np.linalg.norm((eye - EYE) / [1.2, 0.85, 1.2], axis=1)
        rim = np.clip((0.2 - d) / 0.1, 0, 1)[:, None] * 0.85
        ring = 0.72 + 0.5 * np.clip(noise(np.column_stack([d * 190, d * 0, d * 0])), -0.6, 0.6)
        sore = np.where(d[:, None] < 0.1, [0.17, 0.018, 0.022], [0.27, 0.11, 0.12]) * ring[:, None]
        mixed = mixed * (1 - rim) + sore * rim
        colour[body] = mixed
    else:
        cloud = np.load(CLOUD)
        tree = cKDTree(np.column_stack([cloud["p"], cloud["n"] * 0.09]))
        _, row = tree.query(np.column_stack([p[body], n[body] * 0.09]), k=[9, 6][lod - 1] * 4)
        # Flat far facets catch more light than the creased near hide.
        colour[body] = cloud["c"][row].mean(1) * (None, 0.86, 0.74)[lod]

    fold = kind == 1
    if fold.any():
        _, lip, out = (along[faces[f[fold]]] * b[fold][..., None]).sum(1).T
        # The lids wear the hide around them; only the rim on the ball is raw and dark.
        _, row = cKDTree(p[body][::7]).query(p[fold], k=40)
        near = colour[body][::7][row]
        ordinary = near[..., 0] < near[..., 1] * 1.9
        skin = (near * ordinary[..., None]).sum(1) / np.maximum(ordinary.sum(1), 1)[:, None]
        skin = np.where(ordinary.any(1)[:, None], skin, [0.3, 0.18, 0.2])
        # The brow faces the lamp: keep it well under the hide around it.
        skin *= (np.array([0.56, 0.5, 0.55]) * (0.3 + 0.7 * hide_detail(p[fold] * 1.6, n[fold]))[:, None])
        edge = (np.clip((-lip - 0.35) / 0.5, 0, 1) * (out < 1.2))[:, None]
        colour[fold] = skin * (1 - edge) + np.array([0.13, 0.015, 0.02]) * edge

    colour = colour.clip(0, 1)
    if lod == 0:
        on = np.flatnonzero(body)
        np.savez(CLOUD, p=p[on[::3]], n=n[on[::3]], c=colour[on[::3]])
    texture = np.zeros((size, size, 3))
    texture[used] = colour
    nearest = distance_transform_edt(~used, return_distances=False, return_indices=True)
    texture = texture[tuple(nearest)]

    points = plant(points)
    rgb = np.zeros((len(points), 3))
    for k in range(3):
        rgb[faces[:, k]] = sample(texture, new_uv[:, k, 0] * size - 0.5, (1 - new_uv[:, k, 1]) * size - 0.5)
    print("elephant lod", lod, "triangles", body_faces, "+ lids", len(faces) - body_faces)
    s.update(points=points, faces=faces, uv=new_uv, texture=texture, rgb=rgb, indices=indices, weights=weights)
    return s
