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
# Scan triangles kept per tier: the whole figure has to fit 6500 / 600 / 300 with its hair, teeth and eyes.
BODY = [5030, 484, 170]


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
        off = map_coordinates(self.outside, [y + v, x + u], order=1, mode="nearest")
        return sample(self.rgb, x + u, y + v), facing * ~hidden * np.clip(1 - off / 9, 0, 1)


def lock(root, direction, side, length, width, segments, bend, blunt=1.7):
    """A tapered flat tuft of mane: two sheets meeting at the tip."""
    points, faces, along = [], [], []
    direction = direction / np.linalg.norm(direction)
    side = side - direction * (side @ direction)
    side = side / np.linalg.norm(side)
    face = np.cross(direction, side)
    for i in range(segments + 1):
        t = i / segments
        centre = root + direction * length * t + bend * t * t
        if i == segments:
            points.append(centre)
            along.append(t)
            break
        w, thick = width * (1 - t**blunt), width * 0.45 * (1 - t)
        for offset in (side * w, face * thick, -side * w, -face * thick):
            points.append(centre + offset)
            along.append(t)
    for i in range(segments):
        for k in range(4):
            a, b = i * 4 + k, i * 4 + (k + 1) % 4
            if i == segments - 1:
                faces.append((a, b, segments * 4))
            else:
                faces += [(a, b, a + 4), (a + 4, b, b + 4)]
    return np.array(points), np.array(faces), np.array(along)


def wind_outward(points, faces):
    a, b, c = (points[faces[:, i]] for i in range(3))
    outward = ((a + b + c) / 3 - points.mean(0)) * np.cross(b - a, c - a)
    return faces if outward.sum() > 0 else faces[:, ::-1]


def surface_top(points, x, width):
    near = (abs(points[:, 0] - x) < width) & (abs(points[:, 2]) < 0.12)
    return points[near, 1].max() if near.any() else None


def tube(path, radius):
    """A closed triangular cord along a path, tapered at both ends."""
    points, faces = [], []
    n = len(path)
    for i, p in enumerate(path):
        ahead = path[min(i + 1, n - 1)] - path[max(i - 1, 0)]
        ahead = ahead / np.linalg.norm(ahead)
        u = np.cross(ahead, [0, 1.0, 0])
        u /= np.linalg.norm(u)
        v = np.cross(ahead, u)
        r = radius * (0.35 + 0.65 * np.sin(np.pi * (i + 0.5) / n))
        points += [p + r * (np.cos(a) * u + np.sin(a) * v) for a in (0, 2.1, 4.2)]
    for i in range(n - 1):
        for k in range(3):
            a, b = i * 3 + k, i * 3 + (k + 1) % 3
            faces += [(a, b, a + 3), (a + 3, b, b + 3)]
    faces += [(0, 2, 1), (n * 3 - 3, n * 3 - 2, n * 3 - 1)]
    points, faces = np.array(points), np.array(faces)
    return points, faces, np.zeros(len(points))


EYE = np.array([1.555, 1.928, 0.152])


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


def raise_crest(points, height):
    """The far tiers have no triangles to spare for hair: lift the neck's own crest into the mane's outline."""
    lifted = points.copy()
    line = np.linspace(0.4, 1.35, 12)
    top = np.array([crest_top(points, x) for x in line])
    x, y, z = points.T
    share = np.clip((y - np.interp(x, line, top) + 0.14) / 0.13, 0, 1) * np.clip((0.13 - np.abs(z)) / 0.07, 0, 1)
    share *= np.clip((x - 0.38) / 0.25, 0, 1) * np.clip((1.5 - x) / 0.2, 0, 1)
    lifted[:, 1] += height * share
    lifted[:, 0] += 0.45 * height * share * np.clip((x - 0.95) / 0.3, 0, 1)
    return lifted


def crest_top(points, x):
    top = surface_top(points, x, 0.07)
    return top if top is not None else 2.3


def mane(points, rings, around):
    """One dense brush from the withers to the poll, leaning back; the locks are painted and lie along it."""
    out = []
    for i, t in enumerate(np.linspace(0, 1, rings)):
        x = 0.4 + 0.74 * t
        # Past the poll the forelock takes over: the brush sinks into its root, with no end face over the brow.
        top = min(crest_top(points, x), 2.48 - 0.6 * max(x - 0.95, 0))
        swell = np.sin(np.pi * (0.12 + 0.84 * t))
        high = 0.02 + 0.15 * swell + 0.012 * np.sin(t * np.pi * 9)
        wide = 0.05 + 0.04 * swell
        lean = -0.19 + 0.1 * t * t
        ring = []
        for k in range(around):
            q = k / around * 2 * np.pi
            u = np.cos(q) * 0.5 + 0.5  # 1 at the crown, 0 at the buried root
            ring.append((x + lean * u**1.6, top - 0.11 + (0.11 + high) * u, wide * np.sign(np.sin(q)) * abs(np.sin(q)) ** 0.6))
        out.append(ring)
    return (*loft(np.array(out)), "lock")


def forelock(points, rings, around):
    """A swept quiff: up off the poll, rolling forward and down to a point over one side of the brow."""
    a, b, c, d = np.array([[1.07, 2.2, 0], [1.13, 2.41, 0], [1.49, 2.41, 0.02], [1.66, 2.17, -0.09]])
    out = []
    for t in np.linspace(0, 1, rings):
        centre = a * (1 - t) ** 3 + 3 * b * t * (1 - t) ** 2 + 3 * c * t * t * (1 - t) + d * t**3
        ahead = 3 * (b - a) * (1 - t) ** 2 + 6 * (c - b) * t * (1 - t) + 3 * (d - c) * t * t
        ahead /= np.linalg.norm(ahead)
        up = np.cross([0, 0, 1.0], ahead)
        up /= np.linalg.norm(up)
        swell = np.sin(np.pi * (0.22 + 0.77 * t)) ** 0.7
        broad = np.sin(np.pi * (0.24 + 0.75 * t)) ** 0.6  # wide on the poll, to a point on the brow
        ring = []
        for k, q in enumerate(np.linspace(0, 2 * np.pi, around, endpoint=False)):
            # The underside reaches down to the head, so the roll has no hole under it.
            deep = 0.1 if np.sin(q) > 0 else 0.17
            ring.append(centre + (1 + 0.05 * (k % 2)) * (up * np.sin(q) * deep * swell + np.array([0, 0, 0.16 * broad * np.cos(q)])))
        out.append(ring)
    return (*loft(np.array(out)), "lock")


def tuft(points, count, segments, rng):
    """Hair hanging off the end of the tail."""
    end = points[(points[:, 0] < -1.02) & (np.abs(points[:, 2]) < 0.14)]
    low = end[:, 1].min()
    root = end[(end[:, 1] > low + 0.2) & (end[:, 1] < low + 0.32)].mean(0)
    for i in range(count):
        a = i * 2.4
        out = np.array([np.cos(a) * 0.3 - 0.14, -1.0, np.sin(a) * 0.3])
        yield *lock(root + [np.cos(a) * 0.028, 0.05, np.sin(a) * 0.028], out, np.array([-np.sin(a), 0, np.cos(a)]),
                    rng.uniform(0.27, 0.4), 0.034, segments, np.array([-0.02, -0.01, 0])), "lock"


def extras(points, lod):
    """Mane, forelock, tail hair, brows, teeth and tongue: (points, faces, kind, along)."""
    parts = []
    rng = np.random.default_rng(7)
    if lod:
        return parts
    parts.append(mane(points, 16, 10))
    parts.append(forelock(points, 10, 10))
    # Lock ends sweep back off the crest and lie close to it.
    for i in range(7):
        x = 0.5 + 0.62 * i / 6
        swell = np.sin(np.pi * (0.12 + 0.74 * (x - 0.4) / 0.74))
        root = np.array([x - 0.09, crest_top(points, min(x, 1.12)) + 0.15 * swell - 0.032, (-1) ** i * 0.028])
        parts.append((*lock(root, np.array([-0.85, 0.48, (-1) ** i * 0.14]), np.array([0.5, 0.87, 0]),
                            rng.uniform(0.12, 0.16), 0.042, 2, np.array([0, -0.035, 0])), "lock"))
    parts += tuft(points, 9, 2, rng)
    for k in (-1, 1):
        out = np.array([0.45, 0.08, 0.89 * k])
        out /= np.linalg.norm(out)
        front = np.array([0.89, 0, -0.45 * k])

        def arc(a0, a1, wide, high, lift, tilt, push):
            return [EYE * [1, 1, k] + out * push + front * np.cos(a) * wide + np.array([0, np.sin(a) * high + lift - tilt * np.cos(a), 0])
                    for a in np.linspace(a0, a1, 7)]

        # A heavy brow fold that cuts the top of the eye and drops towards the nose, and a wet rim under it.
        parts.append((*tube(arc(2.95, 0.1, 0.095, 0.032, 0.026, 0.034, 0.008), 0.038), "lid"))
        parts.append((*tube(arc(3.2, 6.2, 0.064, 0.045, 0.0, 0.006, 0.002), 0.012), "rim"))
    # Uneven stained teeth on both lips, the corner pair longer.
    for x, y, width, rise, count in ((1.665, 1.392, 0.064, 0.05, 4), (1.718, 1.592, 0.068, -0.062, 5)):
        for i in range(count):
            t = i / (count - 1) * 2 - 1
            root = np.array([x - 0.05 * t * t, y, t * width])
            long = 1.25 if abs(t) > 0.5 and abs(t) < 0.9 else rng.uniform(0.6, 1.0)
            parts.append((*lock(root, np.array([0.1, np.sign(rise), t * 0.12]), np.array([0, 0, 1.0]),
                                abs(rise) * long, 0.019, 2, np.zeros(3)), "tooth"))
    tongue = [np.array(p) for p in ((1.5, 1.405, 0), (1.57, 1.425, 0), (1.64, 1.418, 0), (1.71, 1.396, 0))]
    parts.append((*tube(tongue, 0.043), "tongue"))
    return parts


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
    soft = np.array([n.rstrip("LR") in ("body", "torso", "neck", "head", "hip", "leg", "arm", "legF", "legB", "foreArm", "shin") for n in names])
    free = (dense[:, soft].sum(1) > 0.99) & ~(muzzle & (y < 1.62))
    for _ in range(4):
        mean = np.zeros_like(dense)
        np.add.at(mean, edges[:, 0], dense[edges[:, 1]])
        dense[free] = 0.5 * dense[free] + 0.5 * (mean / degree)[free]
    top = np.argsort(-dense, axis=1)[:, :3]
    share = np.take_along_axis(dense, top, 1)
    return top, share / share.sum(1, keepdims=True)


def thin(points, faces, uv, indices, weights, target, seams):
    """Collapse the flattest short edges until `target` triangles are left, to pay for the hair.

    Only closed, one-joint neighbourhoods off the face and hooves move, so cuts and features stay. With `seams` a
    vertex on a chart border stays too, and the scan's map keeps fitting."""
    import heapq

    faces, uv = faces.copy(), uv.copy()
    around = [set() for _ in points]
    for i, face in enumerate(faces):
        for v in face:
            around[v].add(i)
    alive = np.ones(len(faces), bool)
    joint = indices[:, 0]
    x, y = points[:, 0], points[:, 1]
    kept = (((x > 1.15) & (y > 1.3)) & seams) | (y < 0.16)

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
            if area < (0.12 if seams else 0.06) * longest**2 or (size > 1e-9 and old @ new < (0.6 if seams else 0.35) * size * area):
                return None
        return worst + 0.08 * np.linalg.norm(points[u] - points[v])

    def free(v):
        ring = around[v]
        if kept[v] or not ring or any(joint[w] != joint[v] for w in near(v)):
            return False
        if any(sum(w in faces[i] for i in ring) != 2 for w in near(v)):
            return False
        if seams:
            corners = np.array([uv[i][faces[i] == v][0] for i in ring])
            return np.ptp(corners, axis=0).max() < 1e-5
        return True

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


def paint(s):
    lod = int(s["atlas"].split(".lod")[-1][0])
    points, faces, uv = s["points"].copy(), s["faces"].copy(), s["uv"]
    old = s["texture"]
    print("scan triangles", len(faces))
    points, faces, uv, s["indices"], s["weights"] = thin(points, faces, uv, s["indices"], s["weights"], BODY[lod], lod == 0)
    s["points"], s["faces"] = points.copy(), faces.copy()
    if lod:
        high = raise_crest(points, 0.15 if lod == 1 else 0.09)
        maned = high[:, 1] > points[:, 1] + 0.04
        points = high
    else:
        # The scan's own forelock is a tall tube: press it down so the brushed quiff covers it.
        x, y, z = points.T
        share = np.clip((x - 1.1) / 0.14, 0, 1) * np.clip((0.15 - np.abs(z)) / 0.04, 0, 1)
        high = share * np.clip((y - 2.17) / 0.08, 0, 1)
        points[:, 0] -= high * 0.75 * np.clip(x - 1.3, 0, None)
        points[:, 1] -= share * 0.75 * np.clip(y - 2.19, 0, None)
    body_count, body_faces = len(points), len(faces)
    indices, weights = reweight(points, faces, s["indices"], s["weights"], s["rest"])
    height, width = old.shape[:2]
    # Keep the scan's own colour per vertex-corner, sampled again per texel below.
    old_uv = uv.copy()
    picture = Picture((points, faces), old_uv, old) if lod == 0 else None

    kinds, along = np.zeros(body_faces, int), np.zeros((body_count, 3))
    added_points, added_faces = [points], [faces]
    total = body_count
    rings_of = []
    for p, f, t, kind in extras(points, lod):
        added_points.append(p)
        rings_of.append(int((t[:, 0] == 0).sum()) if t.ndim == 2 else 0)
        added_faces.append(wind_outward(p, f) + total)
        kinds = np.append(kinds, np.full(len(f), {"lock": 1, "lid": 2, "tooth": 3, "rim": 4, "tongue": 5}[kind]))
        along = np.concatenate([along, t if t.ndim == 2 else np.column_stack([t, t * 0 + (len(rings_of) * 0.618) % 1, t * 0])])
        total += len(p)
    points, faces = np.concatenate(added_points), np.concatenate(added_faces)
    near = cKDTree(s["points"]).query(points[body_count:])[1]
    # A lock moves with the skin at its root as one piece.
    start = 0
    for p, ring in zip(added_points[1:], rings_of):
        for i in range(0, len(p), ring or len(p)):
            # A lock moves with the skin at its root; a long brush follows the skin under each of its rings.
            # A loose lock end hangs on the same skin as the brush ring beside it.
            root = p[i : i + ring].mean(0) - [0, 0.09, 0] if ring else p[:4].mean(0) - [0, 0.09, 0] if 0.3 < p[0, 0] < 1.25 else p[0]
            near[start + i : start + i + (ring or len(p))] = cKDTree(s["points"]).query(root)[1]
        start += len(p)
    indices = np.concatenate([indices, indices[near]])
    weights = np.concatenate([weights, weights[near]])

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
        # The neck's own crest is the foot of the mane.
        line = np.array([crest_top(s["points"], x) for x in np.linspace(0.4, 1.12, 19)])
        under = np.interp(q[:, 0], np.linspace(0.4, 1.12, 19), line)
        foot = np.clip((q[:, 1] - under + 0.15) * 14, 0, 1) * np.clip((0.12 - np.abs(q[:, 2])) * 30, 0, 1)
        foot *= (q[:, 0] > 0.38) & (q[:, 0] < 1.24)
        streak = noise(q * [140, 14, 90], 2)[:, None]
        mixed = mixed + (np.array([0.27, 0.2, 0.17]) * (1 + 0.6 * np.clip(streak, -0.6, 0.8)) - mixed) * foot[:, None]
        # Nothing grey inside the mouth.
        inside = (q[:, 0] > 1.42) & (q[:, 0] < 1.76) & (q[:, 1] > 1.37) & (q[:, 1] < 1.55) & (np.abs(q[:, 2]) < 0.105) & (np.abs(m[:, 2]) < 0.6)
        mixed[inside] = np.array([0.36, 0.045, 0.05]) * (0.75 + 0.6 * grey[inside])
        # Sore, dark skin around both eyes.
        eye = q * [1, 1, 1]
        eye[:, 2] = np.abs(eye[:, 2])
        d = np.linalg.norm((eye - EYE) / [1.15, 0.8, 1.15], axis=1)
        rim = np.clip((0.115 - d) / 0.05, 0, 1)[:, None] * 0.92
        sore = np.where(d[:, None] < 0.064, [0.13, 0.025, 0.03], [0.36, 0.1, 0.11])
        mixed = mixed * (1 - rim) + sore * rim
        # The scan's forelock is one smooth roll: comb it into strands running forward.
        roll = np.clip((q[:, 1] - 2.13) * 14, 0, 1) * np.clip((0.12 - np.abs(q[:, 2])) * 30, 0, 1) * (q[:, 0] > 1.25)
        fine = noise(q * [20, 120, 130], 6) * 0.65 + noise(q * [12, 55, 60], 8) * 0.35
        combed = np.array([0.34, 0.25, 0.2]) * (1 + 0.75 * np.clip(fine, -0.55, 0.9))[:, None]
        mixed = mixed + (combed - mixed) * roll[:, None]
        colour[body] = mixed
    else:
        cloud = np.load(CLOUD)
        tree = cKDTree(np.column_stack([cloud["p"], cloud["n"] * 0.07]))
        _, row = tree.query(np.column_stack([p[body], n[body] * 0.07]), k=[9, 6][lod - 1] * 4)
        colour[body] = cloud["c"][row].mean(1)
        hairy = np.zeros(len(p), bool)
        hairy[body] = (maned[faces[f[body]]] * b[body]).sum(1) > 0.5
        colour[hairy] = np.array([0.24, 0.18, 0.155]) * (1 + 0.4 * noise(p[hairy] * [60, 20, 60], 1))[:, None]

    # Mane: dark ends, paler roots, with fine strands running its length.
    hair = kind == 1
    if hair.any():
        co = (along[faces[f[hair]]] * b[hair][..., None]).sum(1)
        q = p[hair]
        x, y, z = q.T
        brow = x > 1.2
        tail = x < -0.9
        line = np.array([crest_top(s["points"], v) for v in np.linspace(0.4, 1.12, 19)])
        above = y - np.interp(x, np.linspace(0.4, 1.12, 19), line)
        # Strands lie along each sweep: back and up the neck, forward over the brow.
        rising = np.column_stack([(x + 0.55 * y) * 150, y * 8, z * 110])
        combed = np.column_stack([z * 170, x * 9, y * 14])
        at = np.where(brow[:, None], combed, rising)
        strand = noise(at * [0.6, 1, 0.6], 1) * 0.65 + noise(at * [0.27, 0.6, 0.27], 5) * 0.35
        across = np.where(brow, z * 75, (x + 0.55 * y) * 55)
        band = np.sin(across + 1.3 * noise(q * [9, 9, 30], 3))
        root = np.array([0.48, 0.43, 0.41])
        tip = np.array([0.125, 0.103, 0.095])
        dark = np.clip((above + 0.01) * 5.5 + strand * 0.35, 0, 1)
        dark = np.where(brow, np.clip(0.76 + strand * 0.55, 0, 1), dark)
        dark = np.where(tail, 1.0, dark)[:, None]
        colour[hair] = (root + (tip - root) * dark) * (1 + 0.42 * band[:, None]) * (1 + 0.8 * np.clip(strand, -0.45, 0.9))[:, None]

    lid = kind == 2
    colour[lid] = np.array([0.23, 0.14, 0.135]) * (1 + 0.55 * noise(p[lid] * [60, 140, 60], 7))[:, None]
    colour[kind == 4] = [0.45, 0.06, 0.07]
    wet = kind == 5
    colour[wet] = np.array([0.6, 0.12, 0.15]) * (1 + 0.2 * noise(p[wet] * [50, 90, 50], 2))[:, None]
    tooth = kind == 3
    colour[tooth] = np.array([0.76, 0.68, 0.5]) * (1 + 0.14 * noise(p[tooth] * [90, 40, 90], 4))[:, None]

    colour = colour.clip(0, 1)
    if lod == 0:
        np.savez(CLOUD, p=p[::3], n=n[::3], c=colour[::3])
    texture = np.zeros((size, size, 3))
    texture[used] = colour
    nearest = distance_transform_edt(~used, return_distances=False, return_indices=True)
    texture = texture[tuple(nearest)]

    rgb = np.zeros((len(points), 3))
    for k in range(3):
        rgb[faces[:, k]] = sample(texture, new_uv[:, k, 0] * size - 0.5, (1 - new_uv[:, k, 1]) * size - 0.5)
    s.update(points=points, faces=faces, uv=new_uv, texture=texture, rgb=rgb, indices=indices, weights=weights)
    return s
