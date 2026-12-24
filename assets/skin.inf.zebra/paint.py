"""Repaint the reconstructed infected zebra from its target picture and add what a scan cannot hold.

surface_transfer.py calls paint() with the fitted game-space mesh (x forward, y up, z to its right). LOD0 aims a
camera at the body the way the target picture was taken, follows the picture's stripes with a dense flow, mirrors
the seen side onto the far one and adds mane locks and teeth. It leaves the painted body as a point cloud from
which the far tiers take their colours.
"""

from pathlib import Path

import numpy as np
import xatlas
from numba import njit
from PIL import Image
from scipy.ndimage import binary_erosion, binary_opening, distance_transform_edt, gaussian_filter, map_coordinates
from scipy.spatial import cKDTree
from skimage.registration import optical_flow_tvl1

HERE = Path(__file__).resolve().parent
ROOT = HERE.parents[1]
CLOUD = ROOT / ".cache/assets/figures/inf.zebra.cloud.npz"
# yaw, pitch, roll, position and focal length of the target picture, fitted to eyes, ears, hooves and rump.
CAMERA = np.array([0.4586, 0.1951, 0.0334, 10.2341, 3.2823, 4.828, 5748.969])
SIZE = (1058, 1486)
ATLAS = [2048, 512, 256]
# Scan triangles kept up close: the whole figure has to fit 6500 with its hair, teeth and eyes.
BODY = 4500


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
    n = np.zeros_like(points)
    cross = np.cross(points[faces[:, 1]] - points[faces[:, 0]], points[faces[:, 2]] - points[faces[:, 0]])
    for k in range(3):
        np.add.at(n, faces[:, k], cross)
    return n / np.maximum(np.linalg.norm(n, axis=1, keepdims=True), 1e-9)


def noise(p, seed=0.0):
    """Cheap smooth value noise in -1..1."""
    x, y, z = (p + seed).T
    n = np.sin(x * 1.7 + 1.9 * np.sin(y * 1.3 + z)) + np.sin(y * 2.3 + 1.6 * np.sin(z * 1.9 + x))
    return (n + np.sin(z * 2.9 + 1.4 * np.sin(x * 2.2 - y))) / 3


class Picture:
    """The target, its backdrop filled from the coat, and the flow from the body's render onto it."""

    def __init__(self, surface, uv_source, texture_source):
        rgb = np.asarray(Image.open(HERE / "paint/target.webp").convert("RGB")).astype(float) / 255
        r, g, b = rgb[..., 0], rgb[..., 1], rgb[..., 2]
        figure = binary_opening((r > b - 0.012) | (r > 0.55), iterations=1)
        figure[:80] = False
        near = distance_transform_edt(~binary_erosion(figure, iterations=3), return_distances=False, return_indices=True)
        self.figure = figure
        rgb_in = rgb[tuple(near)]
        # The orange backlight belongs to the picture's own lamp: keep its hair, cool its colour.
        r, g, b = rgb_in[..., 0] * 255, rgb_in[..., 1] * 255, rgb_in[..., 2] * 255
        lamp = gaussian_filter(np.clip((r - 130) / 80, 0, 1) * np.clip((g - b * 1.08) / 18, 0, 1), 1.0)[..., None]
        light = (rgb_in @ [0.3, 0.55, 0.15])[..., None]
        self.rgb = rgb_in * (1 - lamp) + lamp * (np.array([1.06, 0.93, 0.9]) * light * 0.82)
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
            count = np.maximum(gaussian_filter(mask.astype(float), 14), 1e-3)
            mean = gaussian_filter(light, 14) / count
            spread = np.sqrt(np.maximum(gaussian_filter(light * light, 14) / count - mean * mean, 1e-4))
            return np.where(mask, np.clip((light - mean) / (spread + 0.08), -2, 2) * 0.25 + 0.5, 0.0)

        v, u = optical_flow_tvl1(flat(image, seen), flat(rgb, figure), attachment=9, tightness=0.3, num_warp=12, num_iter=20)
        # Only trust small, smooth corrections.
        u, v = (np.clip(gaussian_filter(k, 3), -34, 34) for k in (u, v))
        self.flow = np.stack([u, v], -1)
        print("flow median px", np.median(np.hypot(u, v)[seen]).round(1))

    def read(self, p, n):
        """Colour of surface points and how well the picture shows them (0..1)."""
        at, depth = look(p)
        x, y = at[:, 0] - 0.5, at[:, 1] - 0.5
        u = map_coordinates(self.flow[..., 0], [y, x], order=1, mode="nearest")
        v = map_coordinates(self.flow[..., 1], [y, x], order=1, mode="nearest")
        view = CAMERA[3:6] - p
        view /= np.linalg.norm(view, axis=1, keepdims=True)
        facing = np.clip(((n * view).sum(1) - 0.08) / 0.34, 0, 1)
        front = np.full(len(p), -1.0)
        for dx, dy in ((0, 0), (2, 0), (-2, 0), (0, 2), (0, -2)):
            front = np.maximum(front, map_coordinates(self.depth, [y + dy, x + dx], order=0, mode="nearest"))
        hidden = depth > front + 0.07
        # The jaw's outline must not be drawn on the chest behind it: trust fades out well before the edge.
        clear = np.ones(len(p))
        for reach in (6, 12, 18, 24, 30):
            for turn in np.arange(12) / 6 * np.pi:
                edge = map_coordinates(self.depth, [y + reach * np.sin(turn), x + reach * np.cos(turn)], order=0, mode="nearest")
                clear = np.where(depth > edge + 0.15, np.minimum(clear, (reach - 6) / 30), clear)
        chest = np.clip((p[:, 0] - 0.55) / 0.15, 0, 1) * np.clip((1.3 - p[:, 0]) / 0.1, 0, 1) * np.clip((p[:, 1] - 1.0) / 0.1, 0, 1) * np.clip((1.9 - p[:, 1]) / 0.15, 0, 1)
        facing = facing * (1 - chest * (1 - clear))
        off = map_coordinates(self.outside, [y + v, x + u], order=1, mode="nearest")
        return sample(self.rgb, x + u, y + v), facing * ~hidden * np.clip(1 - off / 9, 0, 1)


def lock(path, out, width, seed, across=3, arch=0.35, blunt=2.6, grow=3.4):
    """A tuft of hair lying on the body: one arched skin along a path, tapered at both ends.

    `out` points away from the body at every path point. There is no underside, so both edges light like the hair
    around them instead of like the rim of a slab. Hair coordinates: length, side to side, and one number per tuft."""
    path, out = np.asarray(path, float), np.asarray(out, float)
    last, points, faces, along = len(path) - 1, [], [], []
    for i, centre in enumerate(path):
        t = i / last
        if i == last:
            points.append(centre)
            along.append((1, 0, seed))
            break
        ahead = path[i + 1] - path[max(i - 1, 0)]
        side = np.cross(ahead, out[i])
        side /= np.linalg.norm(side)
        up = np.cross(side, ahead / np.linalg.norm(ahead))
        wide = (width[i] if np.ndim(width) else width) * min(1, 0.1 + grow * t) * (1 - t**blunt)
        for s in np.linspace(-1, 1, across):
            points.append(centre + side * wide * s + up * wide * arch * (1 - s * s))
            along.append((t, s, seed))
    for i in range(last):
        for k in range(across - 1):
            a = i * across + k
            faces += [(a, a + 1, last * across)] if i == last - 1 else [(a, a + 1, a + across), (a + across, a + 1, a + across + 1)]
    return np.array(points), np.array(faces), np.array(along)


def peg(root, tip, wide, deep):
    """A blunt horse tooth."""
    points = [root + (i * wide, j * deep) @ np.array([[0, 0, 1.0], [1.0, 0, 0]]) for i, j in ((1, 1), (-1, 1), (-1, -1), (1, -1))]
    points += [tip + 0.8 * (p - root) for p in points]
    faces = [(4, 5, 6), (4, 6, 7)]
    for k in range(4):
        a, b = k, (k + 1) % 4
        faces += [(a, b, a + 4), (a + 4, b, b + 4)]
    return np.array(points), np.array(faces), np.zeros((8, 3))


def wind_outward(points, faces):
    a, b, c = (points[faces[:, i]] for i in range(3))
    outward = ((a + b + c) / 3 - points.mean(0)) * np.cross(b - a, c - a)
    return faces if outward.sum() > 0 else faces[:, ::-1]


def surface_top(points, x, width):
    near = (abs(points[:, 0] - x) < width) & (abs(points[:, 2]) < 0.12)
    return points[near, 1].max() if near.any() else None



def loft(rings):
    """A closed skin over rings of equal size; hair coordinates run from the first ring to the last."""
    n, m, _ = rings.shape
    points = rings.reshape(-1, 3)
    faces = []
    for i in range(n - 1):
        for k in range(m):
            a, b = i * m + k, i * m + (k + 1) % m
            faces += [(a, b, a + m), (a + m, b, b + m)]
    for i in range(1, m - 1):
        faces += [(0, i + 1, i), ((n - 1) * m, (n - 1) * m + i, (n - 1) * m + i + 1)]
    ring = np.arange(m) / m * 2 * np.pi
    along = np.array([(i / (n - 1), np.cos(q), np.sin(q)) for i in range(n) for q in ring])
    return points, np.array(faces), along


def hairline(x):
    """Height at which the mane and forelock leave the neck and brow."""
    return np.interp(x, [0.3, 0.45, 0.62, 1.2, 1.36, 1.7], [1.74, 1.96, 2.13, 2.19, 2.17, 2.02])


def groom(points):
    """The scan's own mane and forelock are a thin blade: fill them out, raise the crest and lay the forelock on the brow.

    Every tier goes through this, so the outline stays the same when tiers switch. Returns the points and how much
    each one belongs to the hair."""
    points = points.copy()
    x, y, z = points.T
    # The scan's quiff juts out over the brow: draw it back behind the new one before anything is lowered onto the skin.
    over = np.clip((y - np.interp(x, [1.48, 1.6, 1.7], [2.13, 2.02, 1.88])) / 0.04, 0, 1) * (np.abs(z) < 0.14)
    points[:, 0] -= over * np.maximum(x - 1.43, 0) * 0.85
    points[:, 2] *= 1 - 0.4 * over * np.clip((x - 1.4) / 0.08, 0, 1)
    x, y, z = points.T
    base = hairline(x)
    share = np.clip((y - base) / 0.07, 0, 1) * np.clip((0.115 - np.abs(z)) / 0.03, 0, 1) * (x > 0.28)
    swell = np.interp(x, [0.3, 0.5, 1.0, 1.25, 1.42, 1.68], [0.2, 0.9, 1.05, 1.0, 0.1, -0.7])
    points[:, 2] += z * share * swell
    points[:, 1] += share * np.interp(x, [0.3, 0.6, 1.0, 1.3, 1.42, 1.52, 1.6, 1.7], [0.01, 0.09, 0.115, 0.07, 0.02, -0.06, -0.16, -0.3])
    points[:, 0] -= share * np.interp(x, [0.3, 0.6, 1.0, 1.4, 1.7], [0.02, 0.05, 0.03, 0.0, 0.03])
    # The scan's forelock runs on down to the eyes: draw it back to the core of a roll that ends above the brow.
    base = base - np.interp(x, [1.5, 1.6], [0, 0.03])
    keep = np.interp(x, [1.26, 1.35, 1.44, 1.5, 1.56, 1.6], [1.0, 0.86, 0.62, 0.36, 0.08, 0.0])
    high = share > 0
    points[high, 1] = (base + (points[:, 1] - base) * np.where(points[:, 1] > base, keep, 1))[high]
    return points, share * np.clip((1.6 - x) / 0.05, 0, 1)


def crest_top(points, x):
    top = surface_top(points, x, 0.05)
    return top if top is not None else 2.3


def crest_side(points, x, y):
    """Half width of the hair at a height."""
    near = (abs(points[:, 0] - x) < 0.07) & (abs(points[:, 1] - y) < 0.05) & (abs(points[:, 2]) < 0.2)
    return np.quantile(np.abs(points[near, 2]), 0.6) if near.any() else 0.1


def crest_rear(points, y):
    """Where the hair ends towards the back at a height."""
    near = (np.abs(points[:, 1] - y) < 0.05) & (np.abs(points[:, 2]) < 0.12) & (points[:, 0] > 0.2)
    return points[near, 0].min() if near.any() else 0.34


# The nape's edge below the scan's own mane, from the withers up.
NAPE = np.array([(0.33, 1.7), (0.365, 1.82), (0.4, 1.93), (0.45, 2.06), (0.52, 2.165), (0.6, 2.24), (0.68, 2.33)])


def nape_locks(points):
    """Broad overlapping locks from the scan's mane down to the withers. Each is rooted on the neck, crosses the nape's edge
    and lies down along it over the next one, so no bare neck shows between them."""
    rng = np.random.default_rng(5)
    run = np.concatenate([[0], np.cumsum(np.linalg.norm(np.diff(NAPE, axis=0), axis=1))])

    def edge(s):
        return np.array([np.interp(s, run, NAPE[:, i]) for i in (0, 1)])

    for k in (-1, 1):
        for i in range(9):
            s = run[-1] * (0.17 + 0.83 * i / 8) + 0.016 * k + rng.uniform(-0.012, 0.012)
            size = np.interp(s / run[-1], [0.15, 0.6], [0.72, 1.0]) * rng.uniform(0.92, 1.08)
            path, out, reach = [], [], rng.uniform(0.8, 1.2)
            for deep, down, stand in ((0.17 * reach, -0.075, -0.012), (0.11 * reach, -0.01, 0.012), (0.05, 0.065, 0.02), (0.0, 0.14, 0.018), (-0.02 * reach, 0.23 * reach, 0.004)):
                at = max(s - down * size, -0.02)
                a, b = edge(max(at, 0) + 0.03), edge(min(at, run[-1]) - 0.03)
                along = (a - b) / np.linalg.norm(a - b)
                back = np.array([-along[1], along[0]])
                x, y = edge(at) + min(at, 0) * along - back * deep * size
                near = np.linalg.norm(points[:, :2] - [x, y], axis=1) < 0.055
                half = np.quantile(np.abs(points[near, 2]), 0.7) if near.any() else 0.05
                half = max(min(half, 0.13), 0.02) * np.interp(deep, [-0.012, 0.0, 0.045, 0.1], [0.3, 0.55, 0.85, 1])
                path.append([x, y, k * (half + stand)])
                out.append([back[0] * (1.1 - 7 * max(deep, 0)), back[1] * (1.1 - 7 * max(deep, 0)), k * (0.35 + 6 * max(deep, 0))])
            yield *lock(path, out, rng.uniform(0.046, 0.062) * size, rng.uniform(0, 9), arch=0.62, blunt=2.4, grow=1.7), "lock"


def mane_locks(points, rng):
    """Overlapping locks along both flanks of the mane, rooted low on the neck and swept up and back along the crest."""
    yield from nape_locks(points)
    for k in (-1, 1):
        for i in range(15):
            x = 0.52 + 0.64 * i / 14 + 0.022 * k
            top = crest_top(points, x)
            deep = rng.uniform(0.22, 0.31)
            long = rng.uniform(0.75, 1.2)
            path, out = [], []
            for back, up in ((-0.035, 1.05), (0.0, 0.66), (0.05, 0.32), (0.105, 0.06), (0.16, -0.17)):
                at = max(x - back * (0.3 + 0.7 * long), 0.34)
                high = crest_top(points, at) if up < 0.9 else top
                y = high - deep * (up if up > 0 else up * long)
                at = max(at, crest_rear(points, y) + 0.015)  # no tip stands free behind the nape
                half = max(crest_side(points, at, min(y, high - 0.03)), 0.03)
                path.append([at, y, k * (half * (1 if up > 0.1 else 0.8 if up > 0 else 0.4) + (-0.012 if up > 1 else 0.01))])
                out.append([0, 1.1 - up, k * (0.35 + up)])
            wide, seed = rng.uniform(0.054, 0.068), rng.uniform(0, 9)
            if x > 0.63:  # nape_locks() dresses the neck behind
                yield *lock(path, out, wide, seed, arch=0.3, grow=1.8), "lock"


# The forelock as one swept roll: the line of its top from the poll forward and down to its tip on the brow,
# with the half width and the depth it has there and how far it swings aside.
TUFT = np.array(
    [
        (0.98, 2.42, 0.1, 0.17, 0.0),
        (1.1, 2.47, 0.135, 0.19, -0.01),
        (1.23, 2.485, 0.15, 0.2, -0.03),
        (1.35, 2.455, 0.155, 0.19, -0.05),
        (1.455, 2.39, 0.145, 0.165, -0.055),
        (1.52, 2.305, 0.125, 0.14, -0.04),
        (1.54, 2.225, 0.1, 0.11, -0.005),
        (1.535, 2.155, 0.068, 0.07, 0.035),
        (1.53, 2.095, 0.03, 0.03, 0.07),
    ]
)


def tuft_at(t, turn, lift=1.0):
    """Point and outward direction on the forelock: t along it, `turn` around it from its top."""
    row = np.array([np.interp(t * (len(TUFT) - 1), np.arange(len(TUFT)), TUFT[:, i]) for i in range(5)])
    ahead = np.array([np.interp(min(t + d, 1) * (len(TUFT) - 1), np.arange(len(TUFT)), TUFT[:, i]) for d in (0.08, -0.08) for i in (0, 1)])
    ahead = ahead[:2] - ahead[2:] if t > 0.08 else TUFT[1, :2] - TUFT[0, :2]
    up = np.array([-ahead[1], ahead[0], 0]) / np.hypot(*ahead)
    turn = turn + 0.85 * t * t  # the hair crosses the roll from one side to the other
    out = up * np.cos(turn) / row[3] + np.array([0, 0, np.sin(turn) / row[2]])
    at = np.array([row[0], row[1], row[4]]) - up * row[3] + (up * np.cos(turn) * row[3] + [0, 0, np.sin(turn) * row[2]]) * lift
    return at, out / np.linalg.norm(out)


def fore_locks(rng):
    """Locks side by side around the roll, each with its own height and end, and thin ones over them that break its outline."""
    count = 9
    for j in range(count):
        turn = (j / (count - 1) * 2 - 1) * 1.9 - 0.3
        reach = 0.99 - 0.09 * (j % 2) - 0.05 * (j % 3 == 1)
        spots = np.linspace(0.02 + 0.03 * (j % 2), reach, 7)
        path, out = zip(*(tuft_at(t, turn, 0.92 + 0.13 * (j % 2)) for t in spots))
        width = [0.37 * np.interp(t * (len(TUFT) - 1), np.arange(len(TUFT)), TUFT[:, 2]) + 0.012 for t in spots]
        yield *lock(path, out, width, 11 + j * 1.7, arch=0.75, blunt=4), "lock"
    for turn in (-1.2, 0.6):  # the roll's inside: closes the gap between its front and the brow
        spots = np.linspace(0.62, 0.98, 5)
        path, out = zip(*(tuft_at(t, turn, 0.62) for t in spots))
        yield *lock(path, out, 0.055, 5.3 + turn, blunt=5), "lock"
    for turn, start, reach in ((-1.5, 0.12, 0.74), (-0.95, 0.25, 0.95), (-0.4, 0.1, 0.8), (0.05, 0.34, 1.03), (0.7, 0.15, 0.78)):
        spots = np.linspace(start, reach, 6)
        path, out = zip(*(tuft_at(t, turn + 0.3 * (t - start), 1.04 + 0.03 * i / 5) for i, t in enumerate(spots)))
        yield *lock(path, out, 0.034, rng.uniform(0, 9), arch=0.5), "lock"


# The tail's hair: middle line from the end of the bare tail down, with its half width.
SWITCH = np.array([(-1.158, 1.12, 0.036), (-1.185, 1.02, 0.056), (-1.222, 0.89, 0.082), (-1.25, 0.74, 0.088), (-1.262, 0.59, 0.066), (-1.25, 0.45, 0.03)])


def slim_tail(points):
    """The scan ends the tail in a hard ball: draw it in to a core the hair hides."""
    points = points.copy()
    x, y, z = points.T
    low = (x < -1.02) & (y < 1.12) & (np.abs(z) < 0.14)
    middle = np.interp(y, SWITCH[::-1, 1], SWITCH[::-1, 0])
    keep = 1 - 0.68 * np.clip((1.1 - y) / 0.14, 0, 1)
    points[low, 0] = (middle + (x - middle) * keep)[low]
    points[low, 2] = (z * keep)[low]
    return points


def tuft(count, rng):
    """Hair falling from the end of the tail: a full ring of wavy locks and a few longer ones among them."""
    for i in range(count + 5):
        inner = i >= count
        a = i * 2 * np.pi / count if not inner else 0.4 + (i - count) * 2 * np.pi / 5
        start, reach = (rng.uniform(0, 0.05), rng.uniform(0.76, 0.96)) if not inner else (0.3, rng.uniform(0.96, 1.05))
        path, out, width = [], [], []
        for t in np.linspace(start, reach, 6 if not inner else 5):
            x, y, r = (np.interp(t * 5, np.arange(6), SWITCH[:, k]) for k in range(3))
            y -= max(t - 1, 0) * 0.8
            turn = a + 0.45 * t + 0.12 * np.sin(7 * t + i)
            away = np.array([np.cos(turn), 0.15, np.sin(turn)])
            path.append(np.array([x, y, 0]) + away * r * (1.0 if not inner else 0.86))
            out.append(away)
            width.append(r * 0.62 + 0.006 if not inner else 0.022)
        yield *lock(path, out, width, rng.uniform(0, 9), arch=0.45, blunt=3), "lock"


# The ball fills its socket; the lids are one ring of skin around it.
BALL, RADIUS = np.array([1.54, 1.922, 0.131]), 0.062


def socket(k):
    """Outward, forward and upward directions of an eye."""
    out = np.array([0.56, 0.1, 0.82 * k])
    out /= np.linalg.norm(out)
    front = np.array([0.82, 0, -0.56 * k])
    front /= np.linalg.norm(front)
    up = np.cross(front, out) * -k
    return out, front, up if up[1] > 0 else -up


def sink_sockets(points):
    """Clear the scan's own ragged lids out of the way of the ball and the ring."""
    points = points.copy()
    for k in (-1, 1):
        out, front, up = socket(k)
        d = points - BALL * [1, 1, k]
        away = np.hypot(d @ front / 1.1, d @ up)
        depth = np.where((points[:, 2] * k > 0) & (points[:, 0] > 1.3), np.clip((0.088 - away) / 0.03, 0, 1), 0)
        points -= out * (depth * np.maximum(d @ out - 0.012, 0))[:, None]
    return points


def eyelid(points, faces, k):
    """Heavy, angry lids: a fold rooted on the brow that drops towards the nose, and a swollen lower rim."""
    out, front, up = socket(k)
    eye = BALL * [1, 1, k]
    corner = points[faces]
    corner = corner[(np.linalg.norm(corner.mean(1) - eye, axis=1) < 0.3)]
    a, b, c = corner[:, 0], corner[:, 1] - corner[:, 0], corner[:, 2] - corner[:, 0]
    det = np.cross(b, c) @ out

    def skin(p):
        """Where the line through p along `out` leaves the head."""
        s = p - a
        with np.errstate(divide="ignore", invalid="ignore"):
            t = -(np.cross(b, c) * s).sum(1) / det
            u = (np.cross(s, c) @ out) / det
            v = (np.cross(b, s) @ out) / det
        hit = (u >= -0.01) & (v >= -0.01) & (u + v <= 1.01) & (np.abs(t) < 0.12)
        return p + out * (t[hit].max() if hit.any() else 0.0)

    rows, turns = [], 16
    for q in np.arange(turns) / turns * 2 * np.pi:
        c0, s0 = np.cos(q), np.sin(q)
        upper = max(s0, 0)
        x, y = 0.054 * c0, (0.027 if s0 > 0 else 0.036) * s0
        y -= 0.3 * x * upper**0.6 + 0.004
        ball = np.sqrt(max(RADIUS**2 - x * x - y * y, 0))
        root = skin(eye + front * c0 * 0.104 + up * ((0.092 if s0 > 0 else 0.086) * s0 - 0.12 * c0 * 0.1 * upper)) - out * 0.004
        rim = eye + front * x + up * y + out * (ball + 0.005 + 0.003 * upper)
        # Above, the fold hugs the ball so the brow stays flat; below it stands clear of it.
        over, under = (np.sqrt(max(RADIUS**2 - (1.3 * x) ** 2 - h * h, 0)) for h in (y, y + 0.026 * s0))
        fold = eye + front * x * 1.3 + up * (y + (0.026 if s0 > 0 else 0.016) * s0) + out * (over + (under - over) * 0.7 * upper**0.5 + 0.005)
        # Never let the fold drop under the straight line from brow to rim.
        crown = 0.5 * root + 0.5 * fold + out * 0.002
        # The scan's coarse skin must not break through the lid.
        crown, fold = (p + out * max((skin(p) - p) @ out + 0.003, 0) for p in (crown, fold))
        rows.append([root, crown, fold, rim, eye + front * x * 0.96 + up * y * 0.96 + out * (ball - 0.02)])
    rows = np.array(rows)
    n, m, _ = rows.shape
    ring = []
    for i in range(n):
        for j in range(m - 1):
            p, r = i * m + j, ((i + 1) % n) * m + j
            ring += [(p, p + 1, r), (r, p + 1, r + 1)]
    ring = np.array(ring)
    flat = rows.reshape(-1, 3)
    p0, p1, p2 = (flat[ring[:, i]] for i in range(3))
    if (np.cross(p1 - p0, p2 - p0) @ out).sum() < 0:
        ring = ring[:, ::-1]
    # Hair coordinate: 0 on the brow, 1 at the wet edge.
    return flat, ring, np.tile(np.array([(0, 0, 0), (0.4, 0, 0), (0.72, 0, 0), (1, 0, 0), (1.3, 0, 0)]), (n, 1)), "lid"


def far_body(lod, names):
    """The distant tiers: straight tubes measured on the near body. Collapsing the scan this far costs legs, hooves and ears."""
    cloud = np.load(CLOUD)
    dense, joint, hair = cloud["body"], cloud["joint"], cloud["hair"] > 0.15
    x, y, z = dense.T
    ear = (x > 1.05) & (y > 2.05) & (np.abs(z) > 0.17)
    jaw = joint == names.index("jaw")
    parts = []
    fine = lod == 1

    def add(rings, joints, front=True, back=True, hairy=False):
        n, m = len(rings), len(rings[0])
        p, f, _ = loft(np.array(rings, float))
        f = wind_outward(p, f)
        ring = f // m
        flat = (ring == ring[:, :1]).all(1)
        f = f[~(flat & (ring[:, 0] == 0) & (not back)) & ~(flat & (ring[:, 0] == n - 1) & (not front))]
        parts.append((p, f, np.repeat([names.index(j) for j in joints], m), hairy))

    def section(centre, axis, sides, among, limit=9.0, thick=0.05):
        """The outline of the near body where a plane crosses it."""
        axis = np.array([*axis, 0.0]) / np.linalg.norm(axis)
        up, centre = np.array([-axis[1], axis[0], 0.0]), np.array([*centre] if len(centre) == 3 else [*centre, 0.0])
        d = dense[among & (np.abs((dense - centre) @ axis) < thick)] - centre
        a, b = d @ up, d[:, 2]
        size, angle = np.hypot(a, b), np.arctan2(a, b)
        near = size < limit
        size, angle = size[near], angle[near]
        out = []
        for q in (np.arange(sides) + 0.5) / sides * 2 * np.pi:
            off = np.abs((angle - q + np.pi) % (2 * np.pi) - np.pi)
            best = np.argsort(off)[:3]
            here = off < np.pi / sides
            r = np.quantile(size[here], 0.85) if here.sum() > 2 else size[best].mean()
            out.append(centre + 1.04 * r * (np.sin(q) * up + np.cos(q) * np.array([0, 0, 1.0])))
        return out

    sides = 5 if fine else 4
    for low, high, chain in ((0.2, 1.05, ("legF", "foreArm", "hand", "pawF")), (-1.12, -0.2, ("legB", "shin", "foot", "pawB"))):
        for side, k in (("L", -1), ("R", 1)):
            leg = (x > low) & (x < high) & (z * k > 0.05) & (y < 1.3) & (joint != names.index("tail"))
            rings, joints = [], []
            for level, j in ((1.1, 0), (0.84, 1), (0.52, 1), (0.27, 1), (0.13, 3), (0.0, 3)) if fine else ((1.1, 0), (0.8, 1), (0.25, 1), (0.0, 3)):
                on = leg & (np.abs(y - max(level, 0.03)) < 0.05)
                centre = (dense[on].min(0) + dense[on].max(0)) / 2
                rings.append(section((centre[0], max(level, 0.02), centre[2]), (0, -1), sides, leg, 0.2 if level > 1 else 9.0))
                joints.append(chain[j] + side)
            rings[-1] = [np.array([p[0], 0.0, p[2]]) for p in rings[-1]]
            add(rings, joints, back=False)
    trunk = (y > 0.86) & (y < 1.86) & ~hair & np.isin(joint, [i for i, n in enumerate(names) if not n.startswith(("tail", "head", "jaw", "neck"))])
    at = (-0.84, -0.66, -0.35, 0.05, 0.45, 0.8, 0.96) if fine else (-0.8, -0.45, 0.5, 0.92)
    rings = [section((v, 1.32 if -0.7 < v < 0.9 else 1.36), (1, 0), 8 if fine else 6, trunk, 0.55) for v in at]
    add(rings, ["body"] * len(at))
    neck = ~hair & ~ear & (x > 0.3)
    path = ((0.66, 1.54), (0.88, 1.8), (1.14, 1.95)) if fine else ((0.66, 1.54), (1.16, 1.94))
    rings = [np.array(section(c, (0.8, 0.55), 6 if fine else 4, neck, 0.52 if fine else 0.42)) for c in path]
    rings[-1] = rings[-1].mean(0) + (rings[-1] - rings[-1].mean(0)) * [0.74, 0.74, 0.8]  # ends inside the head, not beside its jaw
    add(rings, ["body", "neck", "neck"] if fine else ["body", "neck"], front=False, back=False)
    head = ~hair & ~ear & ~(jaw & (y < 1.56))
    path = ((1.2, 1.94), (1.38, 1.9), (1.56, 1.84), (1.74, 1.74), (1.87, 1.66)) if fine else ((1.22, 1.93), (1.54, 1.85), (1.86, 1.67))
    add([section(c, (0.9, -0.42), 6 if fine else 4, head, 0.36) for c in path], ["head"] * len(path), back=False)
    path = ((1.38, 1.62, 0.12), (1.56, 1.45, 0.11), (1.69, 1.42, 0.085)) if fine else ((1.38, 1.62, 0.12), (1.69, 1.42, 0.09))
    add([[(px + 0.03 * i, py + 0.055 * i, wide * j) for i, j in ((1, 1), (1, -1), (-1, -1), (-1, 1))] for px, py, wide in path], ["jaw"] * len(path), back=False)
    for k in (-1, 1):
        shape = np.array([(1.19, 2.1, k * 0.15), (1.37, 2.09, k * 0.17), (1.27, 2.02, k * 0.27), (1.27, 2.43, k * 0.35)] + ([(1.33, 2.27, k * 0.36), (1.2, 2.27, k * 0.3)] if fine else []))
        f = [(0, 1, 3), (1, 4, 3), (1, 2, 4), (2, 3, 4), (2, 5, 3), (2, 0, 5), (0, 3, 5)] if fine else [(0, 1, 3), (1, 2, 3), (2, 0, 3)]
        parts.append((shape, wind_outward(shape, np.array(f)), np.full(len(shape), names.index("head")), False))
    crest = []
    line = (0.36, 0.48, 0.62, 0.8, 1.0, 1.2, 1.38, 1.5, 1.58) if fine else (0.36, 0.62, 1.0, 1.4, 1.57)
    for i, v in enumerate(line):
        on = hair & (np.abs(x - min(v, 1.44)) < 0.06)
        top, wide = y[on].max(), 1.1 * np.quantile(np.abs(z[on]), 0.9)
        if v > 1.1:  # the forelock's roll lies over the scan's own
            top, wide = max(top, np.interp(v, TUFT[:6, 0], TUFT[:6, 1])), 0.9 * np.interp(v, TUFT[:7, 0], TUFT[:7, 2])
        # Deep enough behind the ears to close the joint of neck and head.
        deep = top - hairline(v) + np.interp(v, [0.36, 0.6, 1.0, 1.2, 1.4, 1.58], [0.1, 0.14, 0.27, 0.27, 0.1, -0.02]) + (0 if fine else 0.09 * (v < 1.5))
        saw = 0.03 * (i % 2) if fine else 0.0
        crest.append([(v - saw, top + saw, 0), (v + 0.03, top - deep, wide + 0.01), (v + 0.03, top - deep, -wide - 0.01)])
    p, f, _ = loft(np.array(crest))
    f = wind_outward(p, f)
    last = len(line) - 1
    f = f[~(np.isin(f % 3, (1, 2)).all(1) & (f // 3 != 0).any(1) & (f // 3 != last).any(1))]  # no underside
    # Each flank has its own ridge: a shared one points at the sky and lights the whole mane like a rim.
    bones = np.repeat([names.index("body" if v < 0.4 else "neck" if v < 1.1 else "head") for v in line], 3)
    for k in (-1, 1):
        side = f[(p[f][:, :, 2].mean(1) * k > 0) | ((k > 0) & (np.abs(p[f][:, :, 2].mean(1)) < 1e-6))]
        kept, side = np.unique(side, return_inverse=True)
        flank = p[kept] + (p[kept][:, 2:] == 0) * [0, 0, 0.002 * k]
        parts.append((flank, side.reshape(-1, 3), bones[kept], True))
    path = ((-0.84, 1.52, 0.05), (-1.02, 1.3, 0.04), (-1.13, 1.05, 0.045), (-1.2, 0.8, 0.09), (-1.27, 0.5, 0.015))
    path = path if fine else (path[0], *path[3:])
    ring = np.arange(4 if fine else 3) * 2 * np.pi / (4 if fine else 3)
    add([[(px + r * np.cos(q), py, r * np.sin(q)) for q in ring] for px, py, r in path], ["body", *["tail"] * (len(path) - 1)], back=False)
    start, points, faces, joints, share = 0, [], [], [], []
    for p, f, j, hairy in parts:
        points.append(p)
        faces.append(f + start)
        joints.append(j)
        share.append(np.full(len(p), float(hairy)))
        start += len(p)
    joints = np.concatenate(joints)
    print("far body", sum(map(len, faces)))
    return np.concatenate(points), np.concatenate(faces), np.column_stack([joints, joints]), np.tile([1.0, 0.0], (start, 1)), np.concatenate(share)


def gum(points, faces, x, z, upper):
    """Height of the mouth's roof or floor."""
    a, b, c = (points[faces[:, i]] for i in range(3))
    area = (b[:, 0] - a[:, 0]) * (c[:, 2] - a[:, 2]) - (b[:, 2] - a[:, 2]) * (c[:, 0] - a[:, 0])
    with np.errstate(divide="ignore", invalid="ignore"):
        s = ((x - a[:, 0]) * (c[:, 2] - a[:, 2]) - (z - a[:, 2]) * (c[:, 0] - a[:, 0])) / area
        t = ((b[:, 0] - a[:, 0]) * (z - a[:, 2]) - (b[:, 2] - a[:, 2]) * (x - a[:, 0])) / area
    hit = (s >= 0) & (t >= 0) & (s + t <= 1)
    y = (a[:, 1] + s * (b[:, 1] - a[:, 1]) + t * (c[:, 1] - a[:, 1]))[hit]
    y = y[y > 1.52] if upper else y[(y < 1.52) & (y > 1.2)]
    return (y.min() if upper else y.max()) if len(y) else None


def extras(points, faces, lod):
    """Hair, eyelids, teeth and tongue: (points, faces, hair coordinates, kind)."""
    if lod:
        return []
    rng = np.random.default_rng(7)
    parts = [*mane_locks(points, rng), *fore_locks(rng), *tuft(8, rng)]
    parts += [eyelid(points, faces, k) for k in (-1, 1)]
    # Blunt stained teeth on both gums, one upper pair longer.
    for upper, x, width, long, count in ((False, 1.69, 0.066, 0.022, 7), (True, 1.8, 0.076, -0.036, 7)):
        for i in range(count):
            t = i / (count - 1) * 2 - 1
            at = x - 0.085 * t * t
            y = gum(points, faces, at, t * width, upper)
            if y is None or not (1.62 > y > 1.42):
                continue
            root = np.array([at, y - 0.2 * long, t * width])
            size = 1.45 if upper and i == 1 else rng.uniform(0.75, 1.15)
            parts.append((*peg(root, root + [0.004, long * size, 0], 0.0108, 0.01), "tooth"))
    rings = []
    for x, y, wide, thick in ((1.53, 1.448, 0.056, 0.018), (1.575, 1.474, 0.062, 0.022), (1.625, 1.488, 0.055, 0.022), (1.665, 1.484, 0.03, 0.011)):
        rings.append([(x, y + thick * np.sin(q) * (1 - 0.3 * abs(np.cos(q))), wide * np.cos(q)) for q in np.linspace(0, 2 * np.pi, 6, endpoint=False)])
    parts.append((*loft(np.array(rings)), "tongue"))
    return parts


def smooth_spikes(points, faces, held):
    """Pull single vertices that stick out of the coat back between their neighbours."""
    edges = np.concatenate([faces[:, [0, 1]], faces[:, [1, 2]], faces[:, [2, 0]]])
    edges = np.concatenate([edges, edges[:, ::-1]])
    degree = np.maximum(np.bincount(edges[:, 0], minlength=len(points)), 1)[:, None]
    points = points.copy()
    for turn in range(3):
        mean = np.zeros_like(points)
        np.add.at(mean, edges[:, 0], points[edges[:, 1]])
        mean /= degree
        size = np.bincount(edges[:, 0], np.linalg.norm(points[edges[:, 0]] - points[edges[:, 1]], axis=1), len(points)) / degree[:, 0]
        off = np.abs(((mean - points) * normals(points, faces)).sum(1)) / np.maximum(size, 1e-6)
        out = np.clip((off - 0.22) / 0.2, 0, 1) * ~held
        points += (mean - points) * out[:, None]
    # The scan's shoulders, chest and throat are creased where its limbs were bent onto the rig.
    x, y, _ = points.T
    crease = np.clip((x - 0.15) / 0.15, 0, 1) * np.clip((1.12 - x) / 0.12, 0, 1) * np.clip((y - np.interp(x, [0.55, 0.7], [0.86, 1.0])) / 0.12, 0, 1) * np.clip((1.95 - y) / 0.15, 0, 1) * ~held
    for turn in range(6):
        mean = np.zeros_like(points)
        np.add.at(mean, edges[:, 0], points[edges[:, 1]])
        points += (mean / degree - points) * (0.5 * crease if turn % 2 == 0 else -0.42 * crease)[:, None]
    return points


def shoulders(points, dense, names):
    """Hand neck, trunk and legs over to each other along smooth, wide ramps that never let three joints pull at one point.

    The numbers are fitted: they leave the fewest folds over crawl, gallops, kick, falls and get-up.
    Returns how far each point took these ramps."""

    def ease(t):
        t = np.clip(t, 0, 1)
        return t * t * (3 - 2 * t)

    x, y, z = points.T
    apart = 1 - ease(dense[:, [names.index(j) for j in ("head", "jaw", "tail")]].sum(1) / 0.1)
    along = (x - 0.58) * 0.62 + (y - 1.47) * 0.78
    front = ease((x + 0.092) / 0.543) * ease((1.167 - x) / 0.29) * ease((1.467 - y) / 0.679) * ease((np.abs(z) + 0.073) / 0.085)
    rear = ease((x + 1.08) / 0.562) * ease((0.072 - x) / 0.43) * ease((1.534 - y) / 0.678) * ease((np.abs(z) + 0.096) / 0.256)
    neck = ease(((x - 0.58) * np.cos(0.93) + (y - 1.47) * np.sin(0.93) - 0.081) / 0.405)
    both, done = np.minimum(front, neck), np.zeros(len(points))
    for leg, bend, pair, here in (
        (front - both, neck - both, ("legFL", "legFR"), ease((x + 0.02) / 0.1) * (1 - ease((along - 0.42) / 0.12))),
        (rear, 0 * neck, ("legBL", "legBR"), ease((0.02 - x) / 0.1)),
    ):
        new = np.zeros_like(dense)
        new[:, names.index(pair[0])], new[:, names.index(pair[1])] = leg * (z < 0), leg * (z >= 0)
        new[:, names.index("neck")], new[:, names.index("body")] = bend, 1 - leg - bend
        share = apart * here * ease((y - 0.88) / 0.14)
        dense += (new - dense) * share[:, None]
        done = np.maximum(done, share)
        # Belly skin between a pair of legs follows the trunk, not the far leg: that tore it as they parted.
        for name, far in zip(pair, (z >= 0, z < 0)):
            dense[far, names.index("body")] += dense[far, names.index(name)]
            dense[far, names.index(name)] = 0
    return done


def reweight(points, faces, indices, weights, rest):
    """Give the lower jaw only the lower jaw, and soften the hard hand-overs that crease when the head turns."""
    names = list(rest)
    dense = np.zeros((len(points), len(names)))
    np.add.at(dense, (np.arange(len(points))[:, None], indices), weights)
    head, jaw = names.index("head"), names.index("jaw")
    x, y = points[:, 0], points[:, 1]
    muzzle = (x > 1.45) & (y > 1.2) & (dense[:, head] + dense[:, jaw] > 0.5)
    share = dense[muzzle, head] + dense[muzzle, jaw]
    # The mouth line falls from its corner to the lip.
    lower = np.clip((1.555 - 0.18 * (x[muzzle] - 1.5) - y[muzzle]) / 0.05, 0, 1)
    dense[muzzle, jaw] = share * lower
    dense[muzzle, head] = share * (1 - lower)
    edges = np.concatenate([faces[:, [0, 1]], faces[:, [1, 2]], faces[:, [2, 0]]])
    edges = np.concatenate([edges, edges[:, ::-1]])
    degree = np.maximum(np.bincount(edges[:, 0], minlength=len(points)), 1)[:, None]
    # The trunk's joints never move against each other, nor do the two names of one upper leg: one weight each.
    for alias, name in (("hip", "body"), ("torso", "body"), ("root", "body"), ("armL", "legFL"), ("armR", "legFR"), ("legL", "legBL"), ("legR", "legBR")):
        dense[:, names.index(name)] += dense[:, names.index(alias)]
        dense[:, names.index(alias)] = 0
    soft = np.array([n.rstrip("LR") in ("body", "torso", "neck", "head", "hip", "leg", "arm", "legF", "legB", "foreArm", "shin") for n in names])
    free = (dense[:, soft].sum(1) > 0.99) & ~(muzzle & (y < 1.62))
    # Hips, shoulders and the root of the neck fold far: spread their hand-over wide. Knees stay crisp.
    wide = free & (y > 0.95) & (x < 1.0)
    for turn in range(34):
        mean = np.zeros_like(dense)
        np.add.at(mean, edges[:, 0], dense[edges[:, 1]])
        on = free if turn < 4 else wide
        dense[on] = 0.5 * dense[on] + 0.5 * (mean / degree)[on]
    ramped = shoulders(points, dense, names)
    # A lower leg follows its own joints only: a stray share of another limb stands out as a spike when they part.
    low = (y < 0.7) & (np.abs(points[:, 2]) > 0.08) & (x > -1.0) & (dense[:, names.index("tail")] < 0.3)
    for front, chain in ((True, ("legF", "foreArm", "hand", "pawF")), (False, ("legB", "shin", "foot", "pawB"))):
        for side, k in (("L", -1), ("R", 1)):
            own = np.isin(names, [j + side for j in chain])
            here = low & ((x > -0.05) == front) & (points[:, 2] * k > 0)
            sound = here & (dense[:, own].sum(1) > 0.05)
            dense[np.ix_(sound, ~own)] = 0
            rows = np.flatnonzero(here & ~sound)
            if len(rows):
                dense[rows] = dense[np.flatnonzero(sound)[cKDTree(points[sound]).query(points[rows])[1]]]
    top = np.argsort(-dense, axis=1)[:, :2]
    share = np.take_along_axis(dense, top, 1)
    # Elsewhere near the trunk a vertex may still keep two joints of three: fade one out before its neighbour drops it.
    third = np.sort(dense, axis=1)[:, -3:-2] * (1 - ramped)[:, None]
    share = np.where(wide[:, None], np.maximum(share - third, 0) + 1e-4, share)
    return top, share / share.sum(1, keepdims=True)


def thin(points, faces, uv, indices, weights, target):
    """Collapse the flattest short edges until `target` triangles are left, to pay for the hair.

    Only closed, one-joint neighbourhoods off the face and hooves move, so cuts and features stay. A vertex on a chart
    border stays too, and the scan's map keeps fitting."""
    import heapq

    faces, uv = faces.copy(), uv.copy()
    around = [set() for _ in points]
    for i, face in enumerate(faces):
        for v in face:
            around[v].add(i)
    alive = np.ones(len(faces), bool)
    joint = indices[:, 0]
    x, y = points[:, 0], points[:, 1]
    kept = ((x > 1.15) & (y > 1.3)) | (y < 0.16)

    def near(v):
        return {int(w) for i in around[v] for w in faces[i]} - {v}

    def cost(v, u):
        """Distance the surface moves when v slides onto u, or None when the collapse would tear or fold it."""
        ring = list(around[v])
        gone = [i for i in ring if u in faces[i]]
        if len(gone) != 2 or joint[u] != joint[v] or len(near(u) & near(v)) != 2:
            return None
        worst = 0.0
        for i in ring:
            a, b, c = points[faces[i]]
            old = np.cross(b - a, c - a)
            size = np.linalg.norm(old)
            if size > 1e-9:
                worst = max(worst, abs(old @ (points[u] - points[v])) / size)
            if i in gone:
                continue
            a, b, c = points[np.where(faces[i] == v, u, faces[i])]
            new = np.cross(b - a, c - a)
            area = np.linalg.norm(new)
            longest = max(np.linalg.norm(b - a), np.linalg.norm(c - b), np.linalg.norm(a - c))
            if area < 0.12 * longest**2 or (size > 1e-9 and old @ new < 0.6 * size * area):
                return None
        return worst + 0.08 * np.linalg.norm(points[u] - points[v])

    def free(v):
        ring = around[v]
        if kept[v] or not ring or any(joint[w] != joint[v] for w in near(v)):
            return False
        if any(sum(w in faces[i] for i in ring) != 2 for w in near(v)):
            return False
        corners = np.array([uv[i][faces[i] == v][0] for i in ring])
        return np.ptp(corners, axis=0).max() < 1e-5

    def offer(v):
        if free(v):
            for u in near(v):
                c = cost(v, u)
                if c is not None:
                    heapq.heappush(heap, (c, v, u))

    heap = []
    for v in range(len(points)):
        offer(v)
    while heap and alive.sum() > target:
        c, v, u = heapq.heappop(heap)
        if not around[v] or not around[u] or u not in near(v) or not free(v):
            continue
        now = cost(v, u)
        if now is None:
            continue
        if now > c + 1e-9:
            heapq.heappush(heap, (now, v, u))
            continue
        gone = [i for i in around[v] if u in faces[i]]
        corner = uv[gone[0]][faces[gone[0]] == u][0].copy()
        touched = near(v)
        for i in gone:
            alive[i] = False
            for w in faces[i]:
                around[w].discard(i)
        for i in list(around[v]):
            uv[i][faces[i] == v] = corner
            faces[i][faces[i] == v] = u
            around[u].add(i)
        around[v].clear()
        for w in touched:
            offer(w)
    faces, uv = faces[alive], uv[alive]
    used, faces = np.unique(faces, return_inverse=True)
    print("thinned to", len(faces))
    return points[used], faces.reshape(-1, 3), uv, indices[used], weights[used]


def neck_stripes(q, m, colour):
    """Behind the jaw no picture shows the coat cleanly: grow its stripes up from the shoulder to the mane."""
    x, y, z = q.T
    line = 1.665
    light = colour @ [0.3, 0.55, 0.15]
    low = (np.abs(y - line) < 0.018) & (z > 0.05) & (x > 0.2) & (x < 1.25)
    bins = np.linspace(0.2, 1.25, 90)
    count = np.histogram(x[low], bins)[0]
    profile = np.histogram(x[low], bins, weights=light[low])[0] / np.maximum(count, 1)
    centre = (bins[1:] + bins[:-1]) / 2
    profile = np.interp(centre, centre[count > 0], profile[count > 0])
    mean = gaussian_filter(profile, 9)
    value = np.clip((gaussian_filter(profile, 0.8) - mean) * 7 + 0.5, 0, 1)
    rise = y - line
    at = x + rise * 0.42 - 0.12 * rise**2 + 0.006 * noise(q * [22, 9, 22], 5) + 0.004 * noise(q * [90, 40, 90], 8)
    stripe = np.interp(at, centre, value)
    stripe = np.clip((stripe - 0.5) * 2.6 + 0.5, 0, 1)
    fur = noise(np.column_stack([(x + 0.35 * y) * 150, y * 28, z * 60]), 3) * 0.75 + noise(q * [50, 20, 60], 9) * 0.25
    coat = np.array([0.165, 0.138, 0.13]) + stripe[:, None] * np.array([0.54, 0.5, 0.465])
    coat *= (1 + 0.2 * fur)[:, None]
    share = np.clip(rise / 0.03, 0, 1) * np.clip((x - 0.3) / 0.06, 0, 1) * np.clip((1.2 - x) / 0.05, 0, 1)
    share *= np.clip((0.75 - m[:, 0]) * 5, 0, 1)
    return colour + (coat - colour) * share[:, None]


def flank_stripes(q, m, colour):
    """Between elbow and thigh the picture's body turns away and smears: grow its stripes down from the clean ribs above."""
    x, y, z = q.T
    line = 1.37
    light = colour @ [0.3, 0.55, 0.15]
    clean = (np.abs(y - line) < 0.015) & (z > 0.1) & (x > -0.3) & (x < 0.75)
    bins = np.linspace(-0.3, 0.75, 90)
    count = np.histogram(x[clean], bins)[0]
    profile = np.histogram(x[clean], bins, weights=light[clean])[0] / np.maximum(count, 1)
    centre = (bins[1:] + bins[:-1]) / 2
    profile = gaussian_filter(np.interp(centre, centre[count > 0], profile[count > 0]), 0.8)
    drop = line - y
    at = x + drop * np.interp(x, [-0.2, 0.05, 0.35], [-0.1, 0.05, 0.5]) + 0.007 * noise(q * [16, 9, 16], 5) + 0.004 * noise(q * [90, 40, 90], 8)
    stripe = np.clip((np.interp(at, centre, profile) - 0.36) * 4 + 0.5, 0, 1)
    # The dark ones narrow downwards and end in points where the belly turns under.
    stripe = np.clip(stripe + np.clip((drop - 0.3) / 0.2, 0, 1) * 0.3 + np.clip((-m[:, 1] - 0.72) / 0.2, 0, 1), 0, 1)
    fur = noise(np.column_stack([(x + 0.3 * y) * 130, y * 30, z * 60]), 3) * 0.7 + noise(q * [50, 20, 60], 9) * 0.3
    coat = np.array([0.165, 0.138, 0.13]) + stripe[:, None] * np.array([0.5, 0.44, 0.41])
    coat *= (1 + 0.17 * fur)[:, None] * (1 - 0.22 * np.clip((-m[:, 1] - 0.35) * 1.8, 0, 1))[:, None]
    share = np.clip((drop - 0.02) / 0.05, 0, 1) * np.clip((x + 0.19) / 0.035, 0, 1) * np.clip((0.44 - x) / 0.04, 0, 1)
    share *= np.clip((np.abs(z) - 0.06) / 0.06, 0, 1)
    return colour + (coat - colour) * share[:, None]


def paint(s):
    lod = int(s["atlas"].split(".lod")[-1][0])
    points, faces, uv = s["points"].copy(), s["faces"].copy(), s["uv"]
    old = s["texture"]
    print("scan triangles", len(faces))
    if lod == 0:
        points, faces, uv, s["indices"], s["weights"] = thin(points, faces, uv, s["indices"], s["weights"], BODY)
        s["points"], s["faces"] = points.copy(), faces.copy()
    if lod:
        points, faces, indices, weights, hairiness = far_body(lod, list(s["rest"]))
        uv = np.zeros((len(faces), 3, 2))
    else:
        held = (points[:, 0] > 1.12) & (points[:, 1] > 1.3) | (points[:, 1] < 0.2)
        points = smooth_spikes(points, faces, held)
        points, hairiness = groom(points)
        # Points of the scan's quiff that stand up beside the forelock go down onto the poll.
        side = (points[:, 0] > 1.37) & (points[:, 0] < 1.62) & (np.abs(points[:, 2]) > 0.085) & (np.abs(points[:, 2]) < 0.2)
        points[side, 1] = np.minimum(points[side, 1], np.interp(points[side, 0], [1.37, 1.42, 1.5, 1.6], [2.2, 2.13, 2.095, 2.03]))
        points = slim_tail(sink_sockets(points))
        indices, weights = reweight(points, faces, s["indices"], s["weights"], s["rest"])
    body_count, body_faces = len(points), len(faces)
    height, width = old.shape[:2]
    # Keep the scan's own colour per vertex-corner, sampled again per texel below.
    old_uv = uv.copy()
    picture = Picture((points, faces), old_uv, old) if lod == 0 else None

    kinds, along = np.zeros(body_faces, int), np.zeros((body_count, 3))
    added_points, added_faces = [points], [faces]
    total = body_count
    pieces = []
    for p, f, t, kind in extras(points, faces, lod):
        added_points.append(p)
        pieces.append((kind, int((t[:, 0] == 0).sum())))
        added_faces.append((f if kind in ("lid", "lock") else wind_outward(p, f)) + total)
        kinds = np.append(kinds, np.full(len(f), {"lock": 1, "lid": 2, "tooth": 3, "tongue": 5}[kind]))
        along = np.concatenate([along, t])
        total += len(p)
    points, faces = np.concatenate(added_points), np.concatenate(added_faces)
    # A lock of the tail moves with the skin at its root as one piece; forelock and lids with the skull, teeth and tongue with their own jaw.
    names, body_tree = list(s["rest"]), cKDTree(points[:body_count])
    for p, (kind, step) in zip(added_points[1:], pieces):
        if kind == "lock" and 0 < p[:, 0].mean() < 1.2:
            # The mane bends with the neck under it, each cross-section as one.
            middle = np.repeat([p[i : i + step].mean(0) for i in range(0, len(p), step)], step, axis=0)[: len(p)]
            row = body_tree.query(middle)[1]
            indices, weights = np.concatenate([indices, indices[row]]), np.concatenate([weights, weights[row]])
            continue
        if kind == "lock" and p[:, 0].mean() < 0:
            row = body_tree.query(p[:3].mean(0))[1]
            joints, share = indices[row], weights[row]
        else:
            jaw = kind in ("tooth", "tongue") and p[:, 1].mean() < 1.5
            joints, share = np.array([names.index("jaw" if jaw else "head")] * 2), np.array([1.0, 0.0])
        indices = np.concatenate([indices, np.tile(joints, (len(p), 1))])
        weights = np.concatenate([weights, np.tile(share, (len(p), 1))])

    size = ATLAS[lod]
    atlas = xatlas.Atlas()
    head = np.clip((points[:, 0] - 0.95) / 0.3, 0, 1) * (points[:, 1] > 1.45)
    # The face is looked at closest: give it more of the map, and the seen side more than the far one.
    spread = points * (1 + 0.55 * head)[:, None]
    atlas.add_mesh(spread.astype(np.float32), faces.astype(np.uint32))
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
        # Match the scan's coat to the picture's where both exist, for everything no picture shows.
        both = seen > 0.9
        design = np.column_stack([scan[both] @ [0.3, 0.55, 0.15], np.ones(both.sum())])
        match = np.linalg.lstsq(design, direct[both], rcond=None)[0]
        light = scan @ [0.3, 0.55, 0.15]
        stripe = np.clip((light - 0.5) * 2.2 + 0.5, 0, 1)
        unseen = np.array([0.16, 0.125, 0.12]) + stripe[:, None] * (np.array([0.73, 0.65, 0.62]) - [0.16, 0.125, 0.12])
        red = (scan[:, 0] > scan[:, 1] * 1.5) & (scan[:, 0] > 0.3) & (q[:, 0] > 1.1)  # the mouth, not the scan's belly stain
        unseen[red] = scan[red] * [0.78, 0.55, 0.55]
        # Short hair lying back and down.
        strand = noise(q * [55, 130, 150], 3) * 0.6 + noise(q * [23, 60, 70], 9) * 0.4
        unseen *= (1 + 0.17 * strand)[:, None]
        have = seen + far
        mixed = (direct * seen[:, None] + mirrored * far[:, None]) / np.maximum(have, 1e-6)[:, None]
        cover = np.clip(have * 1.6, 0, 1)[:, None]
        mixed = unseen + (mixed - unseen) * cover
        # The belly and the inner thighs sit in their own shade.
        mixed *= (1 - 0.25 * np.clip((-m[:, 1] - 0.35) * 1.8, 0, 1))[:, None]
        mixed = (mixed * [1.42, 1.38, 1.3]).clip(0, 1) ** 0.94
        # Black and white hair, not brown smears: drain the lamp's warmth everywhere but the open sores.
        grey = (mixed @ [0.3, 0.55, 0.15])[:, None]
        sores = (np.clip((mixed[:, 0] - mixed[:, 1] - 0.12) / 0.08, 0, 1) * np.clip(1 - (mixed[:, 1] - mixed[:, 2] - 0.03) / 0.05, 0, 1))[:, None]
        mixed = mixed + (grey * [1.04, 0.985, 0.97] - mixed) * 0.7 * (1 - sores)
        mixed = np.where(mixed > 0.7, 0.7 + (mixed - 0.7) * 0.45, mixed)
        mixed = flank_stripes(q, m, neck_stripes(q, m, mixed))
        # Black hair stays black under the game's lamps, and the back keeps its hair in full light.
        light = (mixed @ [0.3, 0.55, 0.15])[:, None]
        muzzle = np.clip((q[:, 0] - 1.68) / 0.08, 0, 1) * np.clip((q[:, 1] - 1.42) / 0.05, 0, 1)
        mixed *= 1 - 0.56 * (1 - muzzle[:, None]) * np.clip((0.5 - light) / 0.22, 0, 1) * np.clip((light - 0.06) / 0.1, 0, 1)
        # Bare wrinkled skin on the nose: grey-brown, lifted out of the black.
        crinkle = np.abs(noise(q * [70, 130, 60], 12)) + 0.5 * np.abs(noise(q * [160, 240, 150], 15))
        bare = muzzle[:, None] * np.clip((0.36 - light) / 0.12, 0, 1)
        nose = (0.075 + 1.05 * light) * np.array([1.12, 0.96, 0.9]) * (0.78 + 0.5 * crinkle)[:, None]
        mixed += (nose - mixed) * bare
        mixed *= (1 - 0.2 * np.clip(m[:, 1] * 1.4 - 0.2, 0, 1))[:, None]
        # Fine hair lies down the legs.
        leg = np.clip((0.95 - q[:, 1]) / 0.2, 0, 1) * (q[:, 0] > -1.0)
        mixed *= (1 + 0.17 * leg * noise(np.column_stack([q[:, 0] * 130, q[:, 1] * 24, q[:, 2] * 130]), 19))[:, None] * (1 + leg[:, None] * [0.03, 0.0, -0.05])
        # Horn: grey-brown with upright grain, darkest at the ground, under a dark coronet.
        horn = noise(q * [60, 7, 60], 6)
        hoof = np.array([0.25, 0.2, 0.18]) * (0.72 + 2.2 * np.clip(q[:, 1], 0, 0.13) + 0.3 * horn)[:, None]
        hoof *= (1 - 0.45 * np.clip(1 - np.abs(q[:, 1] - 0.135) / 0.014, 0, 1))[:, None]
        mixed = mixed + (hoof - mixed) * np.clip((0.15 - q[:, 1] + 0.006 * strand) / 0.012, 0, 1)[:, None]
        # The cleft down the front of each hoof.
        for front in (False, True):
            for k in (-1, 1):
                here = (q[:, 1] < 0.15) & ((q[:, 0] > 0) == front) & (q[:, 2] * k > 0) & (m[:, 0] > 0.35)
                if here.any():
                    middle = (q[here, 2].min() + q[here, 2].max()) / 2
                    mixed[here] *= (1 - 0.85 * np.exp(-(((q[here, 2] - middle) / 0.009) ** 2)))[:, None]
        # The tail's tuft hangs in dark strands.
        hang = np.clip((0.98 - q[:, 1]) / 0.06, 0, 1) * (q[:, 0] < -0.98) * (q[:, 1] > 0.45)
        tress = noise(q * [110, 6, 110], 7)
        mixed = mixed + (np.array([0.15, 0.115, 0.1]) * (1 + 0.8 * np.clip(tress, -0.6, 0.9))[:, None] - mixed) * hang[:, None]
        # Backs of the ears: short fur, a dark band and a dark tip.
        back = np.clip((q[:, 1] - 2.1) / 0.05, 0, 1) * np.clip((np.abs(q[:, 2]) - 0.17) / 0.03, 0, 1) * np.clip(0.25 - m[:, 0] * 3, 0, 1)
        fur = noise(q * [60, 16, 90], 4)
        bars = np.clip(np.maximum((q[:, 1] - 2.335) / 0.03, 1 - np.abs(q[:, 1] - 2.2 + 0.02 * fur) / 0.035), 0, 1)
        fur = (np.array([0.56, 0.5, 0.47]) - bars[:, None] * [0.45, 0.41, 0.385]) * (1 + 0.22 * fur)[:, None]
        mixed = mixed + (fur - mixed) * back[:, None]
        # The mane and forelock of the scan itself: dark strands along the sweep of the locks that lie on them.
        on = (hairiness[faces[f[body]]] * b[body]).sum(1)
        # Its lower edge runs out in points between the stripes, not along a line.
        comb = noise(np.column_stack([(q[:, 0] + 0.5 * q[:, 1]) * 60, q[:, 1] * 4, q[:, 2] * 6]), 4)
        on = np.clip(on * 9, 0, 1) * np.clip((q[:, 1] - hairline(q[:, 0]) - 0.035 + 0.045 * comb) / 0.03, 0, 1)
        crest = np.interp(q[:, 1], NAPE[:, 1], NAPE[:, 0])
        under = np.clip((crest + 0.085 + 0.03 * comb - q[:, 0]) / 0.025, 0, 1) * np.clip((q[:, 1] - 1.76) / 0.05, 0, 1) * np.clip((2.36 - q[:, 1]) / 0.05, 0, 1) * (q[:, 0] > 0.25)
        on = np.maximum(on, under)
        fore = np.clip((q[:, 0] - 1.12) / 0.1, 0, 1)
        neckward = noise(np.column_stack([(q[:, 0] + 0.5 * q[:, 1]) * 95, q[:, 1] * 5, q[:, 2] * 9]), 2)
        across = np.where(np.abs(m[:, 2]) > 0.6, (q[:, 1] + 0.9 * (q[:, 0] - 1.35) ** 2) * 100, q[:, 2] * 105)
        forward = noise(np.column_stack([across, q[:, 0] * 5, q[:, 1] * 3]), 6)
        streak = neckward * (1 - fore) + forward * fore
        strand = np.array([0.15, 0.118, 0.11]) * (1 + 0.95 * np.clip(streak, -0.65, 0.9))[:, None]
        strand *= (1 - 0.5 * fore * np.clip(m[:, 0] * 0.8 - m[:, 1] * 0.9 + 0.1, 0, 1))[:, None]  # the roll's hollow front
        mixed = mixed + (strand - mixed) * on[:, None]
        # Wet flesh inside the mouth, darkest in the throat; the outside of both lips is the muzzle's bare dark skin.
        floor = (q[:, 0] > 1.42) & (q[:, 0] < 1.78) & (q[:, 1] > 1.37) & (q[:, 1] < 1.55) & (np.abs(q[:, 2]) < 0.115)
        roof = (q[:, 0] > 1.5) & (q[:, 0] < 1.862) & (q[:, 1] > 1.5) & (q[:, 1] < 1.66) & (np.abs(q[:, 2]) < 0.13)
        inside = np.where(floor & (np.abs(m[:, 2]) < 0.6), np.clip((m[:, 1] - 0.05) / 0.2 + (1.6 - q[:, 0]) / 0.05, 0, 1), 0)
        inside = np.maximum(inside, np.where(roof, np.clip((-0.2 - m[:, 1]) / 0.15, 0, 1) * np.clip((1.845 - q[:, 0]) / 0.02, 0, 1) * np.where(q[:, 0] > 1.775, np.clip((q[:, 1] - 1.53) / 0.01, 0, 1), 1), 0))
        lip = np.clip((q[:, 0] - 1.6) / 0.04, 0, 1) * (floor | (roof & (q[:, 0] > 1.775) & (m[:, 1] < 0))) * (1 - inside)
        fold = noise(q * [90, 60, 190], 21)
        mixed += (np.array([0.2, 0.14, 0.135]) * (1 + 0.4 * fold)[:, None] - mixed) * lip[:, None]
        deep = 0.45 + 0.55 * np.clip((q[:, 0] - 1.5) / 0.13, 0, 1)
        flesh = np.array([0.6, 0.075, 0.085]) * (deep * (1 + 0.16 * noise(q * [60, 90, 60], 3)))[:, None]
        row = np.where(floor, 1.69, 1.8) - 0.085 * np.minimum((q[:, 2] / 0.07) ** 2, 1.5)
        gums = np.clip(1.3 - np.abs(q[:, 0] - row) / 0.022, 0, 1)[:, None]
        flesh += (np.array([0.7, 0.27, 0.27]) * (1 + 0.2 * noise(q * [40, 60, 150], 13))[:, None] - flesh) * gums * 0.8
        mixed += (flesh - mixed) * inside[:, None]
        # Nostrils: a dark hole in a raised, paler rim, placed where the picture shows the near one.
        shown = np.flatnonzero((seen > 0.3) & (q[:, 0] > 1.65))
        at = look(q[shown])[0]
        at = at + np.column_stack([map_coordinates(picture.flow[..., i], [at[:, 1], at[:, 0]], order=1, mode="nearest") for i in (0, 1)])
        hole = q[shown[np.argmin(np.hypot(*(at - [866, 607]).T))]]
        print("nostril", hole.round(3), np.hypot(*(at - [866, 607]).T).min().round(1))
        near = np.column_stack([q[:, 0], q[:, 1], np.abs(q[:, 2])]) - [hole[0], hole[1], abs(hole[2])]
        d = np.linalg.norm(near / [1.05, 1.15, 1.0], axis=1) + 0.003 * fold
        ring = np.exp(-(((d - 0.047) / 0.012) ** 2)) * (0.75 + 0.5 * np.clip(near[:, 1] / 0.04, -1, 1))
        mixed += (np.array([0.35, 0.275, 0.26]) * (1 + 0.25 * fold)[:, None] - mixed) * np.clip(ring, 0, 0.85)[:, None]
        mixed *= (1 - 0.85 * np.clip((0.034 - d) / 0.012, 0, 1))[:, None]
        # Creases run around the snout behind the nostrils.
        snout = np.clip((q[:, 0] - 1.64) / 0.04, 0, 1) * np.clip((hole[0] + 0.01 - q[:, 0]) / 0.04, 0, 1) * np.clip((q[:, 1] - 1.52) / 0.03, 0, 1)
        mixed *= (1 - 0.3 * snout * bare[:, 0] * np.clip(np.sin((q[:, 0] + 0.25 * q[:, 1]) * 190 + 2.2 * noise(q * 30, 17)), 0, 1))[:, None]
        # Sore, dark skin around both eyes.
        eye = q * [1, 1, 1]
        eye[:, 2] = np.abs(eye[:, 2])
        d = np.linalg.norm((eye - BALL - [0.02, 0, 0.03]) / [1.15, 0.9, 1.15], axis=1)
        rim = np.clip((0.15 - d) / 0.07, 0, 1)[:, None] * 0.6
        mixed = mixed * (1 - rim) + np.array([0.36, 0.11, 0.115]) * rim
        colour[body] = mixed
    else:
        cloud = np.load(CLOUD)
        tree = cKDTree(np.column_stack([cloud["p"], cloud["n"] * 0.07]))
        _, row = tree.query(np.column_stack([p[body], n[body] * 0.07]), k=[9, 6][lod - 1] * 4)
        colour[body] = cloud["c"][row].mean(1)
        hairy = np.zeros(len(p), bool)
        hairy[body] = (hairiness[faces[f[body]]] * b[body]).sum(1) > 0.5
        colour[hairy] = np.array([0.135, 0.103, 0.093]) * (1 + 0.4 * noise(p[hairy] * [60, 20, 60], 1))[:, None]

    # Locks: paler at the root, near black at the tip, combed along their length.
    hair = kind == 1
    if hair.any():
        t, across, seed = (along[faces[f[hair]]] * b[hair][..., None]).sum(1).T
        strand = noise(np.column_stack([across * 7 + seed * 40, t * 2.2, seed * 7]), 1) * 0.6
        strand += noise(np.column_stack([across * 9.5 + seed * 90, t * 1.6, seed * 3]), 5) * 0.4
        tail = p[hair][:, 0] < -0.9
        fore = p[hair][:, 0] > 1.2
        dark = np.clip(t * 1.7 + 0.1 + 0.3 * strand, 0, 1)
        dark = np.where(tail | fore, 1.0, dark)[:, None]
        tip = np.array([0.122, 0.09, 0.086]) * (1 + 1.1 * np.clip(strand, -0.7, 1.1))[:, None]
        # Single pale hairs run the whole length.
        pale = np.clip((noise(np.column_stack([across * 6.5 + seed * 60, t * 1.1, seed * 5]), 8) - 0.15) / 0.35, 0, 1)[:, None] * np.where(tail, 0.4, np.where(fore, 0.45, 1))[:, None]
        tip += pale * np.array([0.36, 0.28, 0.235])
        tip *= np.where(fore, 1.3, 1)[:, None]  # the roll turns its front away from the light
        # At the neck a lock still has the colour of the stripe it grows from.
        skin = np.flatnonzero(body)
        skin = skin[(p[skin, 1] > 1.9) & (p[skin, 1] < 2.2)]
        coat = colour[skin[cKDTree(p[skin]).query(p[hair])[1]]]
        colour[hair] = coat + (tip - coat) * dark
        colour[hair] *= (1 - np.where(fore, 0.68, 0.5) * np.abs(across) ** 3)[:, None]  # each lock ends in its own shadow

    lid = kind == 2
    if lid.any():
        # The fold carries the stripes of the brow it hangs from and reddens towards the eye.
        t = (along[faces[f[lid]]] * b[lid][..., None]).sum(1)[:, 0]
        brow = np.flatnonzero(body)
        near = np.abs(p[brow] - BALL * [1, 1, 0])
        brow = brow[(near[:, 0] < 0.25) & (near[:, 1] < 0.25)]
        away = p[brow] - np.where(p[brow, 2:] > 0, 1, -1) * BALL * [0, 0, 1] - BALL * [1, 1, 0]
        brow = brow[np.linalg.norm(away / [1.1, 0.95, 1.1], axis=1) > 0.092]
        coat = colour[brow[cKDTree(p[brow]).query(p[lid], k=3)[1]]].mean(1)
        above = np.clip((p[lid, 1] - BALL[1]) / 0.03, 0, 1)[:, None]
        # Creases follow the lid; the skin darkens and reddens to a raw wet rim.
        crease = 0.5 + 0.5 * np.sin(t * 26 + 1.2 * noise(p[lid] * 40, 3))
        coat = coat * (1 - (0.42 * crease * np.clip(t * 2.5, 0, 1))[:, None]) * (1 - 0.35 * above * np.clip(t * 3, 0, 1)[:, None])
        flush = np.clip((t - 0.12) / 0.4, 0, 1)[:, None]
        edge = np.clip((t - 0.66) / 0.26, 0, 1)[:, None]
        coat = coat + (np.array([0.34, 0.1, 0.105]) * (1 - 0.35 * above) * (1.1 - 0.4 * crease)[:, None] - coat) * flush * 0.8
        colour[lid] = coat + (np.array([0.17, 0.02, 0.026]) - coat) * edge
    wet = kind == 5
    colour[wet] = np.array([0.68, 0.12, 0.14]) * (1 + 0.2 * noise(p[wet] * [50, 90, 50], 2))[:, None]
    tooth = kind == 3
    colour[tooth] = np.array([0.66, 0.56, 0.42]) * (1 + 0.14 * noise(p[tooth] * [90, 40, 90], 4))[:, None]

    # The scan's ears are small for the picture: grow them from their roots.
    grown = np.clip((points[:, 1] - 2.08) / 0.12, 0, 1) * (np.abs(points[:, 2]) > 0.17) * (points[:, 0] > 1.05) * (points[:, 0] < 1.5)
    grown[body_count:] = 0
    root = np.column_stack([np.full(len(points), 1.27), np.full(len(points), 2.08), np.sign(points[:, 2]) * 0.24])
    points = points + (points - root) * (0.14 * grown)[:, None]
    colour = colour.clip(0, 1)
    if lod == 0:
        on = np.flatnonzero(body)
        np.savez(CLOUD, p=p[::3], n=n[::3], c=colour[::3], body=p[on[::9]], joint=indices[faces[f[on[::9]], b[on[::9]].argmax(1)], 0], hair=(hairiness[faces[f[on[::9]]]] * b[on[::9]]).sum(1))
    texture = np.zeros((size, size, 3))
    texture[used] = colour
    nearest = distance_transform_edt(~used, return_distances=False, return_indices=True)
    texture = texture[tuple(nearest)]

    rgb = np.zeros((len(points), 3))
    for k in range(3):
        rgb[faces[:, k]] = sample(texture, new_uv[:, k, 0] * size - 0.5, (1 - new_uv[:, k, 1]) * size - 0.5)
    s.update(points=points, faces=faces, uv=new_uv, texture=texture, rgb=rgb, indices=indices, weights=weights)
    return s
