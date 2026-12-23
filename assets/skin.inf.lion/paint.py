"""Repaint the reconstructed infected lion from its target picture and add the mane locks and fangs.

surface_transfer.py calls paint() with the fitted game-space mesh (x forward, y up, z to its right). LOD0 aims a
camera at the body the way the target picture was taken (fitted to the outline), follows the picture with a dense
flow and mirrors the seen side onto the far one; the far tiers take their colours from that painted body.
"""

from pathlib import Path
import heapq
import json
import runpy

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


def patch(rgb, box, a, b, scale):
    """The picture's strands repeated over a plane: a mirrored tile of one crop, `scale` pixels per metre."""
    x0, y0, x1, y1 = box
    tile = rgb[y0:y1, x0:x1]
    h, w = tile.shape[:2]
    u = np.abs((a * scale / w) % 2 - 1) * (w - 1)
    v = np.abs((b * scale / h) % 2 - 1) * (h - 1)
    return sample(tile, u, v)


def carried(p, n, box, scale, lean):
    """Triplanar: strands sweep down and back on every side."""
    x, y, z = p.T
    rgb = np.asarray(Image.open(HERE / "paint/target.webp").convert("RGB")).astype(float) / 255
    weight = np.abs(n) ** 4
    weight /= weight.sum(1, keepdims=True)
    planes = (patch(rgb, box, z, -y, scale), patch(rgb, box, z + 0.31, -x + 0.2, scale), patch(rgb, box, x * np.cos(lean) - y * np.sin(lean), -(y * np.cos(lean) + x * np.sin(lean)), scale))
    return sum(plane * weight[:, i : i + 1] for i, plane in enumerate(planes))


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
    # Broad swept locks break the smooth cap; the crest stands highest over the brow.
    flow = np.column_stack([(x + 0.55 * y) * 11, (y - 0.55 * x) * 24, z * 24])
    ridge = np.clip(noise(flow, 4) * 1.8, -0.6, 1)
    lift = (0.022 + 0.024 * crest + (0.018 + 0.008 * crest) * ridge) * mane * (1 - face)
    peak = np.exp(-(((x - 0.55) / 0.14) ** 2 + (z / 0.15) ** 2)) * np.clip((y - 1.08) / 0.1, 0, 1)
    out = points + shading(points, faces) * lift[:, None]
    out[:, 1] += 0.05 * peak * (0.75 + ridge * 0.25)
    out[:, 0] -= 0.04 * peak
    return out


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
    share = np.maximum(share, ease((x - 0.42) / 0.16) * ease((y - 0.6) / 0.16))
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


def thin(points, faces, uv, body, target):
    """Half-edge collapses of the flattest scan vertices inside one map island, until `target` faces remain."""
    first, weld = welded(points)
    pos = points[first]
    f = weld[faces]
    corner = uv.copy()
    alive = np.ones(len(f), bool)
    around = [set() for _ in pos]
    for i, tri in enumerate(f):
        for v in tri:
            around[v].add(i)
    keep_index = first[weld]
    index = faces.copy()

    def normal(t):
        n = np.cross(pos[t[1]] - pos[t[0]], pos[t[2]] - pos[t[0]])
        return n / max(np.linalg.norm(n), 1e-12)

    def cost(u, v):
        plane = sum(abs(normal(f[i]) @ (pos[v] - pos[u])) for i in around[u])
        return plane + 0.12 * np.linalg.norm(pos[v] - pos[u])

    queue = []
    for u in range(len(pos)):
        for i in around[u]:
            if not body[i]:
                break
            for v in f[i]:
                if v != u:
                    queue.append((cost(u, v), u, int(v)))
    heapq.heapify(queue)
    count = len(f)
    while count > target and queue:
        c, u, v = heapq.heappop(queue)
        star = list(around[u])
        if not star or not around[v] or not all(body[i] for i in star):
            continue
        uvs = np.array([corner[i][list(f[i]).index(u)] for i in star])
        shared = [i for i in star if v in f[i]]
        # The vertex must lie inside one island, away from open edges.
        ring = [w for i in star for w in f[i] if w != u]
        if len(shared) != 2 or np.ptp(uvs, axis=0).max() > 1e-4 or any(ring.count(w) != 2 for w in set(ring)):
            continue
        link = {int(w) for i in around[v] for w in f[i]} & set(map(int, ring))
        if len(link - {v}) != 2:
            continue
        now = cost(u, v)
        if now > c * 1.01 + 1e-6:
            heapq.heappush(queue, (now, u, v))
            continue
        rest_ = [i for i in star if i not in shared]
        moved = [np.where(f[i] == u, v, f[i]) for i in rest_]
        if any(normal(t) @ normal(f[i]) < 0.35 for t, i in zip(moved, rest_)):
            continue
        k = list(f[shared[0]]).index(v)
        v_uv, v_index = corner[shared[0]][k].copy(), index[shared[0]][k]
        for i in shared:
            alive[i] = False
            for w in f[i]:
                around[w].discard(i)
        for t, i in zip(moved, rest_):
            k = list(f[i]).index(u)
            f[i] = t
            corner[i][k] = v_uv
            index[i][k] = v_index
            around[v].add(i)
        around[u] = set()
        count -= 2
        for i in around[v]:
            for w in f[i]:
                if w != v:
                    heapq.heappush(queue, (cost(int(w), v), int(w), v))
    return index[alive], corner[alive], alive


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
        fade = np.clip((p[:, 0] - 0.0 + 0.09 * noise(p * [14, 11, 14], 12) + 0.05 * noise(p * [45, 30, 45], 1)) / 0.3, 0.0, 1)
        hairy = hairiness(before, p)[0]
        seen, far = seen * (1 - hairy * (1 - fade)), far * (1 - hairy * (1 - fade))
        have = seen + far
        mixed = (direct * seen[:, None] + mirrored * far[:, None]) / np.maximum(have, 1e-6)[:, None]
        # What no picture shows keeps the scan's markings in the tones the picture gives the same colours.
        # Coat and mane each take one even tone from the seen side, broken up by fur grain.
        sure = have > 0.8
        hair, tuft = hairiness(before, p)
        ratio = mixed[:, 1] / np.maximum(mixed[:, 0], 0.05)
        coat = np.median(mixed[sure & (hair < 0.1) & (p[:, 0] < -0.1) & (p[:, 1] > 0.3) & (ratio > 0.45) & (ratio < 0.85)], axis=0) * [0.89, 0.86, 0.88]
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
        strand = carried(p, n, (520, 420, 720, 800), 620, 0.55)
        dark = 0.86 * locks_tone * np.clip((luma(strand) / np.median(luma(strand))) ** 0.85, 0.35, 2.0)[:, None] * (1 - 0.3 * tuft)[:, None]
        pelt = carried(p, n, (285, 600, 385, 860), 520, 0.5)
        unseen *= (1 + (1 - paw) * (1 - hair) * np.clip(luma(pelt) / np.median(luma(pelt)) - 1, -0.3, 0.3) * 0.8)[:, None]
        unseen += (dark - unseen) * hair[:, None]
        # Pale belly and inner legs, as the target's underside.
        belly = np.clip((-n[:, 1] - 0.25) / 0.45, 0, 1) * (1 - hair) * (1 - paw) * np.clip((p[:, 0] + 0.75) / 0.2, 0, 1)
        unseen += (cream * 0.95 - unseen) * (belly * 0.7)[:, None]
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
        colour = runpy.run_path(str(HERE / "head.py"))["far"](p, colour)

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
        # Ragged silhouette: locks over the mane, short tufts on the elbows, shoulders and tail end.
        centre = points[faces].mean(1)
        cx, cy, cz = centre.T
        sample_rgb = sample(texture, uv.mean(1)[:, 0] * size - 0.5, (1 - uv.mean(1)[:, 1]) * size - 0.5)
        r, g, bl = sample_rgb.T
        hair = (cx > 0.12) & (cy > 0.55) & (g < r * 0.62) & (bl < 0.3)
        face_zone = (cx > 0.62) & (cy < 1.1) & (np.abs(cz) < 0.2)
        pick = np.flatnonzero(hair & ~face_zone)
        print("mane faces", len(pick))

        # The scan's closed snout sinks back to a dark wall of mane behind the modelled face, so no gap opens
        # when the head lifts away from the ruff.
        x, y, z = points.T
        deep = ((x - 0.80) / 0.22) ** 2 + ((y - 0.86) / 0.25) ** 2 + (z / 0.17) ** 2
        snout = (deep < 1) & (x > 0.6)
        points = points.copy()
        points[snout, 0] = np.minimum(x[snout], 0.6 + 0.03 * np.clip(deep[snout], 0, 1))
        hidden = snout[faces].sum(1) >= 2
        uv = uv.copy()
        uv[hidden] = -1
        shade = shading(points, faces)
        print("snout faces sunk", int(hidden.sum()))

        head = runpy.run_path(str(HERE / "head.py"))
        model = head["build"]()
        extra = np.array(model.points)
        extra_faces = np.array(model.faces)
        extra_uv = np.array(model.uv)
        normals = shading(extra, extra_faces)
        owner = np.array([list(rest).index(bone) for bone in model.owner])
        bound = np.zeros((len(extra), indices.shape[1]), indices.dtype)
        bound[:, 0] = owner
        firm = np.zeros((len(extra), weights.shape[1]))
        firm[:, 0] = 1

        # The body keeps the upper part of the map; the face panels fill the strip below it.
        strip = head["STRIP"]
        kept = round(size * (1 - strip))
        sheet = np.zeros((size, size, 3))
        sheet[:kept] = np.asarray(Image.fromarray(np.rint(texture * 255).astype(np.uint8)).resize((size, kept), Image.Resampling.LANCZOS)) / 255
        uv = np.where(uv < 0, uv, uv * [1, 1 - strip] + [0, strip])
        at, _, share = raster(np.concatenate([extra_uv * size * [1, -1] + [0, size], np.ones((len(extra_faces), 3, 1))], 2), size, size)
        cloud_p, cloud_n, cloud_c = [], [], []
        parts = np.array(model.part)
        for part in head["PANELS"]:
            if part == "lock":
                continue
            mask = (at >= 0) & (parts[np.maximum(at, 0)] == part)
            fi, b_ = at[mask], share[mask]
            where = (extra[extra_faces[fi]] * b_[..., None]).sum(1)
            painted = head["colour"](part, where)
            if part in ("skull", "jaw"):
                px = head["pictured"](where)
                real = grade(sample(picture.rgb, px[:, 0], px[:, 1]))
                x, y = where[:, 0], where[:, 1]
                if part == "skull":
                    mouth = (y < 0.858 - 0.02 * np.clip((0.90 - x) / 0.1, 0, 1)) & (x > 0.66)
                else:
                    mouth = (y > 0.738 + 0.035 * np.clip((0.80 - x) / 0.14, 0, 1)) & (x < 0.89)
                keep = (np.clip((x - 0.66) / 0.08, 0, 1) * ~mouth)[:, None]
                painted = painted + (real - painted) * keep
                # Behind the cheeks the modelled head is mane: strands, not bare skin.
                ruff = np.clip((0.755 - x + 0.03 * noise(where * [60, 45, 45], 2)) / 0.05, 0, 1) * ~mouth
                hairs = grade(carried(where, unit(np.column_stack([x - 0.55, y - 0.86, where[:, 2]])), (520, 420, 720, 800), 620, 0.55) * 0.8)
                painted = painted + (hairs - painted) * ruff[:, None]
            sheet[mask] = painted
            cloud_p.append(where[::5])
            cloud_n.append(unit((normals[extra_faces[fi]] * b_[..., None]).sum(1))[::5])
            cloud_c.append(sheet[mask][::5])
        filled = at >= 0
        near = distance_transform_edt(~filled, return_distances=False, return_indices=True)
        lower = np.arange(size)[:, None] >= kept + 1
        sheet = np.where((lower & ~filled)[..., None], sheet[tuple(near)], sheet)
        u0, v0, pw, ph = head["PANELS"]["lock"]
        left, right = round(u0 * size), round((u0 + pw) * size)
        rows = slice(round((1 - v0 - ph) * size), size)
        dark_hair = carried(np.column_stack([np.zeros((right - left) * len(range(*rows.indices(size)))), *[g.ravel() / size for g in np.mgrid[rows, left:right]]]), np.tile([1.0, 0, 0], ((right - left) * len(range(*rows.indices(size))), 1)), (520, 520, 720, 800), 900, 0.3)
        sheet[rows, left:right] = grade(dark_hair * 0.55).reshape(-1, right - left, 3)
        sunk = uv[:, 0, 0] < 0
        uv[sunk] = [(u0 + pw * 0.15, v0 + ph * 0.15), (u0 + pw * 0.85, v0 + ph * 0.2), (u0 + pw * 0.5, v0 + ph * 0.85)]
        texture = sheet
        # The far tiers read their colours from this cloud: the modelled face replaces the scan's snout in it.
        cx, cy, cz = (p[::3]).T
        outside = ~((((cx - 0.80) / 0.22) ** 2 + ((cy - 0.86) / 0.25) ** 2 + (cz / 0.17) ** 2 < 1) & (cx > 0.66))
        np.savez(CLOUD, p=np.concatenate([p[::3][outside], *cloud_p]), n=np.concatenate([n[::3][outside], *cloud_n]), c=np.concatenate([colour[::3][outside], *cloud_c]))

        before_count = len(faces)
        faces, uv, _ = thin(points, faces, uv, np.ones(len(faces), bool), 6290 - len(extra_faces))
        print("scan faces", before_count, "->", len(faces))
        used_points, faces = np.unique(faces, return_inverse=True)
        faces = faces.reshape(-1, 3)
        points, shade, indices, weights = points[used_points], shade[used_points], indices[used_points], weights[used_points]

        faces = np.concatenate([faces, extra_faces + len(points)])
        uv = np.concatenate([uv, extra_uv])
        points = np.concatenate([points, extra])
        shade = np.concatenate([shade, normals])
        indices, weights = np.concatenate([indices, bound]), np.concatenate([weights, firm])
        eyes = []
        for eye in head["EYES"]:
            out = unit(np.array([0.85, 0.1, np.sign(eye[2]) * 0.45]))
            eyes.append([list(eye), out.tolist()])
        (CACHE / "inf.lion.fit.json").write_text(json.dumps(dict(eyes=eyes, normals=shade.round(4).tolist())))
        print("faces", len(faces), "face model", len(extra_faces))

    rgb = np.zeros((len(points), 3))
    for k in range(3):
        rgb[faces[:, k]] = sample(texture, uv[:, k, 0] * size - 0.5, (1 - uv[:, k, 1]) * size - 0.5)
    s.update(points=points, faces=faces, uv=uv, texture=texture, rgb=rgb, indices=indices, weights=weights)
    return s
