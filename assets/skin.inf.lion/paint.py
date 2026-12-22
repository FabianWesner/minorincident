"""Repaint the reconstructed infected lion from its target picture and add the mane locks and fangs.

surface_transfer.py calls paint() with the fitted game-space mesh (x forward, y up, z to its right). LOD0 aims a
camera at the body the way the target picture was taken (fitted to the outline), follows the picture with a dense
flow and mirrors the seen side onto the far one; the far tiers take their colours from that painted body.
"""

from pathlib import Path
import json

import numpy as np
from numba import njit
from PIL import Image
from scipy.ndimage import binary_fill_holes, binary_opening, binary_erosion, distance_transform_edt, gaussian_filter, map_coordinates
from scipy.spatial import cKDTree
from skimage.registration import optical_flow_tvl1

HERE = Path(__file__).resolve().parent
CACHE = HERE.parents[1] / ".cache/assets/figures"
CLOUD = CACHE / "inf.lion.cloud.npz"
# yaw, pitch, roll, position and focal length of the target picture.
CAMERA = np.array([0.5004, 0.1666, -0.00584, 3.41782, 1.19551, 1.80471, 2951.8])
SIZE = (1187, 1325)
# Target pixels: the two eyes, then the four fangs as (root, tip).
EYES = [(830, 368), (990, 369)]
FANGS = [((910, 501), (914, 545)), ((994, 505), (990, 543)), ((908, 624), (910, 590)), ((982, 612), (980, 586))]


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


def camera():
    yaw, pitch, roll, x, y, z, focal = CAMERA
    cy, sy, cp, sp, cr, sr = np.cos(yaw), np.sin(yaw), np.cos(pitch), np.sin(pitch), np.cos(roll), np.sin(roll)
    right, forward = np.array([sy, 0, -cy]), np.array([-cy * cp, -sp, -sy * cp])
    up = np.cross(right, forward)
    return right * cr + up * sr, up * cr - right * sr, forward, np.array([x, y, z]), focal


def look(p):
    right, up, forward, eye, focal = camera()
    q = np.asarray(p) - eye
    depth = np.maximum(q @ forward, 0.2)
    return np.column_stack([SIZE[0] / 2 + focal * (q @ right) / depth, SIZE[1] / 2 - focal * (q @ up) / depth]), depth


def sample(image, x, y):
    return np.stack([map_coordinates(image[..., i], [y, x], order=1, mode="nearest") for i in range(3)], -1)


def luma(c):
    return c @ [0.3, 0.55, 0.15]


def unit(v):
    return v / np.maximum(np.linalg.norm(v, axis=-1, keepdims=True), 1e-9)


def noise(p, seed=0.0):
    x, y, z = (p + seed).T
    n = np.sin(x * 1.7 + 1.9 * np.sin(y * 1.3 + z)) + np.sin(y * 2.3 + 1.6 * np.sin(z * 1.9 + x))
    return (n + np.sin(z * 2.9 + 1.4 * np.sin(x * 2.1 + y))) / 3


def welded(points):
    _, first, weld = np.unique(points.round(5), axis=0, return_index=True, return_inverse=True)
    return first, weld.ravel()


def soften(points, faces, rounds):
    """Taubin smoothing over the welded surface: rounds the facets off without shrinking the lion."""
    first, weld = welded(points)
    p = points[first].copy()
    f = weld[faces]
    edges = np.concatenate([f[:, [0, 1]], f[:, [1, 2]], f[:, [2, 0]]])
    edges = np.concatenate([edges, edges[:, ::-1]])
    degree = np.maximum(np.bincount(edges[:, 0], minlength=len(p)), 1)
    start = p.copy()
    for _ in range(rounds):
        for step in (0.5, -0.52):
            mean = np.column_stack([np.bincount(edges[:, 0], p[edges[:, 1], k], len(p)) / degree for k in range(3)])
            p += step * (mean - p)
    # Paws stay planted on their soles.
    keep = np.clip((start[:, 1] - 0.03) / 0.1, 0, 1)[:, None]
    p = start + (p - start) * keep
    return p[weld]


def shading(points, faces):
    first, weld = welded(points)
    cross = np.cross(points[faces[:, 1]] - points[faces[:, 0]], points[faces[:, 2]] - points[faces[:, 0]])
    n = np.zeros((len(first), 3))
    for k in range(3):
        np.add.at(n, weld[faces[:, k]], cross)
    return unit(n)[weld]


class Picture:
    def __init__(self, points, faces, uv, texture):
        rgb = np.asarray(Image.open(HERE / "paint/target.webp").convert("RGB")).astype(float) / 255
        figure = binary_fill_holes(binary_opening((rgb[..., 0] > rgb[..., 2] + 0.02) | (rgb[..., 0] > 0.6), iterations=2))
        figure[:40] = False
        near = distance_transform_edt(~binary_erosion(figure, iterations=3), return_distances=False, return_indices=True)
        filled = rgb[tuple(near)]
        # Flatten a part of the picture's own shading; the game lights the coat again.
        light = luma(filled)
        broad = gaussian_filter(light * figure, 40) / np.maximum(gaussian_filter(figure.astype(float), 40), 1e-3)
        self.rgb = filled * np.clip((0.36 / np.maximum(broad, 0.08)) ** 0.3, 0.85, 1.35)[..., None]
        self.outside = distance_transform_edt(~figure)
        at, depth = look(points)
        face, z, bary = raster(np.concatenate([at, (1 / depth)[:, None]], 1)[faces], *SIZE)
        self.depth = np.where(face >= 0, 1 / np.maximum(z, 1e-9), 1e3)
        self.face, self.bary = face, bary
        seen = face >= 0
        coord = (uv[face[seen]] * bary[seen][..., None]).sum(1)
        h, w = texture.shape[:2]
        image = np.zeros((SIZE[1], SIZE[0], 3))
        image[seen] = sample(texture, coord[:, 0] * w - 0.5, (1 - coord[:, 1]) * h - 0.5)

        def flat(picture, mask):
            light = np.where(mask, luma(picture), 0.0)
            count = np.maximum(gaussian_filter(mask.astype(float), 16), 1e-3)
            mean = gaussian_filter(light, 16) / count
            spread = np.sqrt(np.maximum(gaussian_filter(light * light, 16) / count - mean * mean, 1e-4))
            return np.where(mask, np.clip((light - mean) / (spread + 0.08), -2, 2) * 0.25 + 0.5, 0.0)

        v, u = optical_flow_tvl1(flat(image, seen), flat(rgb, figure), attachment=9, tightness=0.3, num_warp=10, num_iter=20)
        self.flow = np.stack([np.clip(gaussian_filter(k, 4), -28, 28) for k in (u, v)], -1)

    def read(self, p, n):
        """Colour of surface points and how well the picture shows them (0..1)."""
        at, depth = look(p)
        x, y = at[:, 0] - 0.5, at[:, 1] - 0.5
        u, v = (map_coordinates(self.flow[..., k], [y, x], order=1, mode="nearest") for k in (0, 1))
        view = unit(CAMERA[3:6] - p)
        facing = np.clip(((n * view).sum(1) - 0.22) / 0.34, 0, 1)
        front = np.full(len(p), -1.0)
        for dx, dy in ((0, 0), (3, 0), (-3, 0), (0, 3), (0, -3)):
            front = np.maximum(front, map_coordinates(self.depth, [y + dy, x + dx], order=0, mode="nearest"))
        off = map_coordinates(self.outside, [y + v, x + u], order=1, mode="nearest")
        return sample(self.rgb, x + u, y + v), facing * ~(depth > front + 0.07) * np.clip(1 - off / 7, 0, 1)

    def surface(self, points, faces, pixel):
        """The body point under a target pixel (nearest covered pixel), and its face."""
        x, y = pixel
        ys, xs = np.nonzero(self.face >= 0)
        i = np.argmin((xs - x) ** 2 + (ys - y) ** 2)
        f = self.face[ys[i], xs[i]]
        return (points[faces[f]] * self.bary[ys[i], xs[i]][:, None]).sum(0), f


def swell(points, faces):
    """The picture's mane stands fuller than the scan's: lift it off the neck, leaving the face alone."""
    x, y, z = points.T
    mane = np.clip((x - 0.1) / 0.18, 0, 1) * np.clip((y - 0.55) / 0.2, 0, 1)
    face = np.clip((x - 0.6) / 0.1, 0, 1) * np.clip((1.16 - y) / 0.1, 0, 1) * np.clip((0.26 - np.abs(z)) / 0.08, 0, 1)
    face = np.maximum(face, np.clip((x - 0.72) / 0.08, 0, 1))
    crest = np.clip((y - 1.08) / 0.15, 0, 1)
    return points + shading(points, faces) * ((0.022 + 0.022 * crest) * mane * (1 - face))[:, None]


def hairiness(colour, p):
    """1 where the scan shows the chestnut mane or the dark tail tuft."""
    x, y, z = p.T
    red = np.clip((0.68 - colour[:, 1] / np.maximum(colour[:, 0], 0.05)) / 0.1, 0, 1)
    mane = np.clip((x - 0.05) / 0.15, 0, 1) * np.clip((y - 0.55) / 0.1, 0, 1)
    tuft = np.clip((-0.9 - x) / 0.04, 0, 1) * np.clip((y - 0.4) / 0.08, 0, 1) * np.clip((0.2 - np.abs(z)) / 0.05 + (-1.0 - x) / 0.04, 0, 1)
    nape = np.clip((x + 0.06) / 0.1, 0, 1) * np.clip((y - 0.98) / 0.08, 0, 1)
    mane = np.maximum(mane, nape)
    red = np.maximum(red, nape)
    return np.maximum(mane * np.maximum(red, np.clip((0.3 - x) / -0.2, 0, 1) * 0.6), tuft), tuft


def drape(points, faces, colour, indices, weights, names):
    """The head hands the mane over to the chest gradually: a raised head stretches no hair into streaks."""
    x, y, z = points.T
    head, body = names.index("head"), names.index("body")

    def ease(t):
        t = np.clip(t, 0, 1)
        return t * t * (3 - 2 * t)

    share = ease((x - 0.08) / 0.62) * (0.15 + 0.85 * ease((y - 0.4) / 0.62))
    share = np.maximum(share, ease((x - 0.58) / 0.14) * ease((y - 0.66) / 0.12))
    hair = np.clip((0.68 - colour[:, 1] / np.maximum(colour[:, 0], 0.05)) / 0.1, 0, 1)
    owned = ((indices == head) * weights).sum(1)
    mane = np.maximum(owned, hair * ease((x - 0.0) / 0.15) * ease((y - 0.45) / 0.15))
    mane = np.where(indices[:, 0] == names.index("jaw"), 0, mane)
    table = np.zeros((len(points), len(names)))
    for k in range(indices.shape[1]):
        np.add.at(table, (np.arange(len(points)), indices[:, k]), weights[:, k])
    draped = np.zeros_like(table)
    draped[:, head] = share
    draped[:, body] = 1 - share
    table += (draped - table) * mane[:, None]
    # Even the handover out along the surface.
    first, weld = welded(points)
    f = weld[faces]
    edges = np.concatenate([f[:, [0, 1]], f[:, [1, 2]], f[:, [2, 0]]])
    edges = np.concatenate([edges, edges[:, ::-1]])
    t = table[first]
    free = ((x > -0.1) & (y > 0.42) & (x < 0.66))[first][:, None]
    degree = np.maximum(np.bincount(edges[:, 0], minlength=len(t)), 1)[:, None]
    for _ in range(6 if len(points) > 1000 else 1):
        mean = np.zeros_like(t)
        np.add.at(mean, edges[:, 0], t[edges[:, 1]])
        t = np.where(free, 0.5 * t + 0.5 * mean / degree, t)
    table = t[weld]
    best = np.argsort(-table, axis=1)[:, : indices.shape[1]]
    kept = np.take_along_axis(table, best, 1)
    return best, kept / kept.sum(1, keepdims=True)


def anatomy(p):
    """Soft region weights in game space: mane and paws."""
    x, y, z = p.T
    paw = np.clip((0.2 - y) / 0.05, 0, 1)
    mane = np.clip((x - 0.1) / 0.15, 0, 1) * np.clip((y - 0.5) / 0.1, 0, 1)
    return mane, paw


def grade(c):
    """The game's lamps are dimmer and cooler than the picture's."""
    c = c.clip(0, 1) ** 0.76 * 1.12 * [1.0, 1.035, 0.95]
    grey = luma(c)[:, None]
    return (grey + (c - grey) * 1.14).clip(0, 1)


def strands(p, n):
    """Fur grain: fine streaks sweeping down and back over the body (mean 1)."""
    x, y, z = p.T
    q = np.column_stack([(x - 0.55 * y) * 9, (y + 0.55 * x) * 2.2, z * 9])
    return 1 + 0.22 * noise(q * 3.1, 2) + 0.14 * noise(q * 7.3, 9)


def locks(points, faces, uv, shade, indices, weights, pick, count, length, width, sweep):
    """Tapered blades of hair grown from the picked faces; each reads the coat it grows from and lights with it."""
    rng = np.random.default_rng(7)
    centre = points[faces[pick]].mean(1)
    chosen = [int(rng.integers(len(pick)))]
    gap = np.linalg.norm(centre - centre[chosen[0]], axis=1)
    while len(chosen) < count:
        chosen.append(int(np.argmax(gap)))
        gap = np.minimum(gap, np.linalg.norm(centre - centre[chosen[-1]], axis=1))
    P, F, U, N, I, W = [], [], [], [], [], []
    base = len(points)
    for c in chosen:
        f = pick[c]
        n = unit(shade[faces[f]].mean(0))
        flow = sweep(centre[c])
        flow = unit(flow - n * (flow @ n))
        side = unit(np.cross(n, flow))
        root = centre[c] - n * 0.012
        L, Wd = length * rng.uniform(0.8, 1.25), width * rng.uniform(0.8, 1.2)
        tip = root + flow * L + n * L * 0.17
        v = faces[f][0]
        corners = [root + side * Wd / 2, root - side * Wd / 2, tip]
        t = uv[f]
        coords = [t[0], t[1], t[2]]
        for order in ((0, 1, 2), (1, 0, 2)):
            F.append([base + len(P) + k for k in range(3)])
            U.append([coords[k] for k in order])
            for k in order:
                P.append(corners[k]); N.append(n); I.append(indices[v]); W.append(weights[v])
    return P, F, U, N, I, W


def paint(s):
    points, faces, uv, rest = s["points"], s["faces"], s["uv"], s["rest"]
    indices, weights = s["indices"], s["weights"]
    lod = int(Path(s["atlas"]).name.split(".lod")[1][0])
    old = s["texture"]
    size = old.shape[0]
    points = soften(points, faces, (4, 2, 0)[lod])
    if lod == 0:
        points = swell(points, faces)
    shade = shading(points, faces)
    colour = np.zeros((len(points), 3))
    for k in range(3):
        colour[faces[:, k]] = sample(old, uv[:, k, 0] * size - 0.5, (1 - uv[:, k, 1]) * size - 0.5)
    indices, weights = drape(points, faces, colour, indices, weights, list(rest))

    face_id, _, bary = raster(np.concatenate([uv * size * [1, -1] + [0, size], np.ones((len(faces), 3, 1))], 2), size, size)
    used = face_id >= 0
    f, b = face_id[used], bary[used]
    p = (points[faces[f]] * b[..., None]).sum(1)
    n = unit((shade[faces[f]] * b[..., None]).sum(1))
    before = old[used]
    mane, paw = anatomy(p)

    if lod == 0:
        picture = Picture(points, faces, uv, old)
        direct, seen = picture.read(p, n)
        mirrored, far = picture.read(p * [1, 1, -1], n * [1, 1, -1])
        far = far * (1 - seen)
        have = seen + far
        mixed = (direct * seen[:, None] + mirrored * far[:, None]) / np.maximum(have, 1e-6)[:, None]
        # What no picture shows keeps the scan's markings in the tones the picture gives the same colours.
        # Coat and mane each take one even tone from the seen side, broken up by fur grain.
        sure = have > 0.8
        hair, tuft = hairiness(before, p)
        ratio = mixed[:, 1] / np.maximum(mixed[:, 0], 0.05)
        coat = np.median(mixed[sure & (hair < 0.1) & (p[:, 0] < -0.1) & (p[:, 1] > 0.3) & (ratio > 0.45) & (ratio < 0.85)], axis=0) * [0.96, 0.9, 0.86]
        locks_tone = np.median(mixed[sure & (hair > 0.8)], axis=0)
        cream = np.median(mixed[sure & (paw > 0.9) & (luma(mixed) > 0.5)], axis=0)
        key = np.column_stack([p, n * 0.1])
        _, row = cKDTree(key[::9]).query(key, k=40)
        soft = before[::9][row].mean(1)
        shadeing = np.clip((luma(soft) / np.median(luma(soft))) ** 0.3, 0.8, 1.15)
        grain = strands(p, n)
        unseen = coat * (shadeing * (1 + (grain - 1) * 0.6 + 0.1 * noise(p * [46, 30, 46], 8) + 0.07 * noise(p * [9, 9, 9], 3)))[:, None]
        toes = np.clip((luma(before) / np.maximum(luma(soft), 0.05)) ** 1.3, 0.3, 1.15)
        unseen += (cream * toes[:, None] * 0.92 - unseen) * paw[:, None]
        flow = 1 + (grain - 1) * 1.3 + 0.18 * noise(p * [30, 11, 30], 4)
        dark = locks_tone * (flow * (1 - 0.3 * tuft))[:, None]
        unseen += (dark - unseen) * hair[:, None]
        sore = np.clip((before[:, 0] - before[:, 1] * 2.2) / 0.1, 0, 1) * (1 - hair) * np.clip((-0.15 - p[:, 0]) / 0.1 + (0.5 - p[:, 1]) / 0.1, 0, 1)
        unseen += (np.array([0.5, 0.05, 0.04]) - unseen) * sore[:, None]
        cover = np.clip(have * 1.5, 0, 1)[:, None]
        colour = grade(unseen + (mixed - unseen) * cover)
        # The tail tuft is chestnut, and the back stands square under the lamps.
        colour += (grade(dark) - colour) * tuft[:, None]
        colour *= 1 - 0.15 * np.clip(n[:, 1] * 1.5 - 0.3, 0, 1)[:, None] * (1 - np.clip((p[:, 0] - 0.55) / 0.1, 0, 1))[:, None]
    else:
        cloud = np.load(CLOUD)
        tree = cKDTree(np.column_stack([cloud["p"], cloud["n"] * 0.09]))
        _, row = tree.query(np.column_stack([p, n * 0.09]), k=(24, 40)[lod - 1])
        colour = cloud["c"][row].mean(1) * (None, 0.95, 0.9)[lod]

    texture = np.zeros((size, size, 3))
    texture[used] = colour.clip(0, 1)
    texture = texture[tuple(distance_transform_edt(~used, return_distances=False, return_indices=True))]

    # Crisper strands and torn edges; the mane carries the picture's deep locks and orange crests.
    soft = gaussian_filter(texture, (1.6, 1.6, 0))
    boost = np.zeros(len(p))
    boost[:] = 0.5 + 0.5 * mane
    crisp = np.clip(texture[used] + (texture - soft)[used] * boost[:, None], 0, 1)
    if lod == 0:
        light = luma(crisp)
        crest = np.clip((light - 0.3) / 0.3, 0, 1) * mane
        crisp = (crisp * (1 + crest[:, None] * [0.2, 0.12, -0.05])).clip(0, 1)
        colour = crisp
        texture[used] = crisp
        texture = texture[tuple(distance_transform_edt(~used, return_distances=False, return_indices=True))]
    if lod == 0:
        np.savez(CLOUD, p=p[::3], n=n[::3], c=colour[::3])
        # Ragged silhouette: locks over the mane, short tufts on the elbows, shoulders and tail end.
        centre = points[faces].mean(1)
        cx, cy, cz = centre.T
        sample_rgb = sample(texture, uv.mean(1)[:, 0] * size - 0.5, (1 - uv.mean(1)[:, 1]) * size - 0.5)
        r, g, bl = sample_rgb.T
        hair = (cx > 0.12) & (cy > 0.55) & (g < r * 0.62) & (bl < 0.3)
        face_zone = (cx > 0.62) & (cy < 1.1) & (np.abs(cz) < 0.2)
        pick = np.flatnonzero(hair & ~face_zone)
        print("mane faces", len(pick))

        def sweep(c):
            out = np.array([-0.55, (c[1] - 0.98) * 1.6, c[2] * 1.3])
            if c[1] < 0.95:
                out[1] = -1.0
            return unit(out)

        P, F, U, N, I, W = locks(points, faces, uv, shade, indices, weights, pick, min(80, len(pick)), 0.1, 0.064, sweep)
        # Four fangs where the picture has them.
        for k, (root_px, tip_px) in enumerate(FANGS):
            root, face = picture.surface(points, faces, root_px)
            tip, _ = picture.surface(points, faces, tip_px)
            out = unit(CAMERA[3:6] - root) * 0.3 + unit(shade[faces[face]].mean(0)) * 0.7
            root = root + unit(out) * 0.004
            end = root + np.array([0.012, -0.08 if k < 2 else 0.058, 0])
            radius = 0.022 if k < 2 else 0.018
            ring = [root + radius * np.array([np.cos(a), 0, np.sin(a)]) for a in np.arange(5) * 2 * np.pi / 5]
            v = faces[face][0]
            for j in range(5):
                tri = [ring[j], end, ring[(j + 1) % 5]] if k < 2 else [ring[(j + 1) % 5], end, ring[j]]
                F.append([len(points) + len(P) + m for m in range(3)])
                U.append([(-1, -1)] * 3)
                nn = unit(np.cross(tri[1] - tri[0], tri[2] - tri[0]))
                for q in tri:
                    P.append(q); N.append(nn); I.append(indices[v]); W.append(weights[v])
        points = np.concatenate([points, P])
        faces = np.concatenate([faces, F])
        shade = np.concatenate([shade, N])
        indices, weights = np.concatenate([indices, I]), np.concatenate([weights, W])
        uv = np.concatenate([uv, U])
        # The fangs read one ivory swatch in the widest gap of the map.
        room = distance_transform_edt(np.pad(~used, 1))[1:-1, 1:-1]
        y, x = np.unravel_index(np.argmax(room), room.shape)
        r = min(16, int(room[y, x] * 0.7))
        assert r >= 3, "no room for the ivory swatch"
        texture[y - r : y + r, x - r : x + r] = [0.93, 0.83, 0.62]
        uv[uv[:, 0, 0] < 0] = [(x + 0.5) / size, 1 - (y + 0.5) / size]
        # Where the eyes sit; build.py sets the two glowing balls there.
        eyes = []
        for pixel in EYES:
            at, face = picture.surface(points, faces, pixel)
            eyes.append([at.tolist(), unit(shade[faces[face]].mean(0)).tolist()])
        (CACHE / "inf.lion.fit.json").write_text(json.dumps(dict(eyes=eyes, normals=shade.round(4).tolist())))
        print("eyes", np.round([e[0] for e in eyes], 3).tolist())

    rgb = np.zeros((len(points), 3))
    for k in range(3):
        rgb[faces[:, k]] = sample(texture, uv[:, k, 0] * size - 0.5, (1 - uv[:, k, 1]) * size - 0.5)
    s.update(points=points, faces=faces, uv=uv, texture=texture, rgb=rgb, indices=indices, weights=weights)
    return s
