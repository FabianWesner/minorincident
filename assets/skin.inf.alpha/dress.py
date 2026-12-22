"""Assemble and paint the yellow-vest Alpha in rest space. Runs as the `paint` hook of surface_transfer.py.

Face, fists and boots come from the fitted scan; sculpt.py models everything else. All pieces share one
new atlas. paint/swatches.webp holds four flat-lit cloth and skin patches taken from the target picture.
"""

from pathlib import Path
import sys
import numpy as np
import trimesh
import xatlas
from numba import njit
from PIL import Image
from scipy.ndimage import distance_transform_edt, gaussian_filter, map_coordinates
from scipy.spatial import cKDTree

HERE = Path(__file__).resolve().parent if "__file__" in globals() else Path("assets/skin.inf.alpha")
sys.path.insert(0, str(HERE))
from sculpt import BONES, SHOULDER, ease, sculpt, settle

MEGA = Path.home() / "Workspace/trellis-highs/astra-mega-alpha-refined/downstream/fal-trellis-2/matched/lod0.glb"
SIZE = (2048, 512, 256)
SWATCH = {k: np.asarray(Image.open(HERE / "paint/swatches.webp").convert("RGB"))[:, i * 256 : i * 256 + 256] / 255.0 for i, k in enumerate(("skin", "shirt", "trousers", "vest"))}


def texel(image, uv):
    h, w = image.shape[:2]
    at = [(1 - uv[:, 1]) * h - 0.5, uv[:, 0] * w - 0.5]
    return np.stack([map_coordinates(image[..., i], at, order=1, mode="nearest") for i in range(3)], 1)


def owners(surface):
    first = surface["weights"].argmax(1)
    joint = surface["indices"][np.arange(len(first)), first]
    names = list(surface["rest"])
    return np.array(names)[np.sort(joint[surface["faces"]], axis=1)[:, 1]]


def scan(surface, mega):
    """The scan's face, fists and boots: points, uv, part and rigid joint per corner."""
    p, f, uv = surface["points"], surface["faces"], surface["uv"]
    owner, corner = owners(surface), p[f]
    x, y, z = corner.mean(1).T
    spots = np.concatenate([uv.mean(1)[:, None], uv * 0.6 + uv.mean(1)[:, None] * 0.4], 1)
    r, g, b = texel(mega, spots.reshape(-1, 2)).reshape(-1, 4, 3).mean(1).T
    head = owner == "head"
    hairy = (r > g * 1.75) & (g > b * 1.05)
    vest = ((r > 0.6) & (b < 0.45)) | ((r > g * 1.35) & (g > b * 1.25))
    face = head & ~hairy & ~vest & (y < 2.25) & (abs(z) < 0.27) & (corner[..., 1].min(1) > 1.66)
    core = head & (x > 0.28)
    face |= core & (abs(z) < 0.18) & (y > 2.03) & (y < 2.2) & ~(vest & (r > 0.6) & (g > 0.3))
    face |= core & (abs(z) < 0.15) & (y > 1.78) & (y < 2.06)
    face &= ~((abs(z) > 0.185) & (y < 1.95)) & ~((y < 1.78) & (x < 0.36)) & (x > 0.1)
    # The scan frays behind the cheek; the modelled skull and ear take over there.
    seat = settle(corner, surface["rest"]["head"])
    face &= (seat[..., 0].mean(1) > 0.355) & (seat[..., 0].min(1) > 0.305)
    boot = np.char.startswith(owner, "foot") & (corner[..., 1].max(1) < 0.34) & (r > g * 1.12) & ~((g > r * 0.86) & (y > 0.3))
    side = np.sign(z)
    along = (x - 0.569) * 0.846 + (y - 1.4163) * 0.189 + (abs(z) - 0.8224) * 0.5
    fist = np.char.startswith(owner, "hand") & (along > -0.075)
    out = []
    for part, chosen, joint in (("face", face, "head"), ("fist", fist, "hand"), ("boot", boot, "foot")):
        rows = np.flatnonzero(chosen)
        names = np.where(joint == "head", "head", np.where(side[rows] > 0, joint + "R", joint + "L"))
        place = corner[rows]
        if part == "fist":
            # Tuck the torn edge of the scan into the forearm.
            outward = np.sign(place[..., 2:].mean(1, keepdims=True))
            way, wrist = np.array((0.846, 0.189, 0.5)), np.array((0.569, 1.4163, 0.8224))
            local = place * np.concatenate([np.ones_like(outward), np.ones_like(outward), outward], 2) - wrist
            reach = local @ way
            radial = local - reach[..., None] * way
            girth = np.linalg.norm(radial, axis=2)
            slim = np.where(girth > 0.13, 0.13 / girth, 1)
            slim += (1 - slim) * ease(-0.03, 0.055, reach)
            local = reach[..., None] * way + radial * slim[..., None] + wrist
            place = local * np.concatenate([np.ones_like(outward), np.ones_like(outward), outward], 2)
        if part == "boot":
            # The rag behind the ankle goes inside the modelled shaft.
            tuck = 0.75 * ease(0.17, 0.25, place[..., 1] - 0.06 * ease(-0.05, 0.08, place[..., 0]))
            axis = np.stack([np.full(tuck.shape, -0.09), place[..., 1], 0.35 * np.sign(place[..., 2])], -1)
            place = place + (axis - place) * tuck[..., None]
        if part == "face":
            place = settle(place, surface["rest"]["head"])
        out.append((part, place, uv[rows], names))
    return out


@njit
def raster(tri, w, h):
    face, depth, bary = np.full((h, w), -1, np.int32), np.full((h, w), -1e9), np.zeros((h, w, 3))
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
                if min(s, t, 1 - s - t) < -1e-6:
                    continue
                z = (1 - s - t) * a[2] + s * b[2] + t * c[2]
                if z > depth[y, x]:
                    depth[y, x], face[y, x] = z, i
                    bary[y, x, 0], bary[y, x, 1], bary[y, x, 2] = 1 - s - t, s, t
    return face, depth, bary


def openness(corners, where, facing, looks=48, size=360):
    """Share of the sky every texel sees, from depth pictures all round the body."""
    k = np.arange(looks) + 0.5
    tall, turn = 1 - 2 * k / looks, k * np.pi * (1 + 5**0.5)
    level = np.sqrt(1 - tall**2)
    seen, total = np.zeros(len(where)), np.full(len(where), 1e-6)
    for d in np.column_stack([level * np.cos(turn), tall, level * np.sin(turn)]):
        u = np.cross(d, (0.31, 0.2, 0.93))
        u /= np.linalg.norm(u)
        v = np.cross(d, u)
        frame = lambda q: np.stack([(q @ u + 1.8) / 3.6 * size, (q @ v - v[1] * 1.2 + 1.8) / 3.6 * size, q @ d], -1)
        _, depth, _ = raster(frame(corners), size, size)
        at = frame(where)
        share = np.clip(facing @ d, 0, None)
        clear = map_coordinates(depth, [at[:, 1] - 0.5, at[:, 0] - 0.5], order=0, mode="constant", cval=-1e9) < at[:, 2] + 0.03
        seen += share * clear
        total += share
    return seen / total


def wave(p, scale, seed=0.0):
    """Smooth uneven blots, about -1..1."""
    x, y, z = (p / scale + seed).T
    return (np.sin(2.1 * x + 1.7 * np.sin(1.3 * y + z)) + np.sin(2.7 * y + 1.9 * np.sin(1.9 * z + 0.8 * x)) + np.sin(2.3 * z + 1.4 * np.sin(1.6 * x - y))) / 3


def rough(p, scale, seed=0.0):
    """Ragged edges: blots of several sizes."""
    return wave(p, scale, seed) + 0.5 * wave(p, scale * 0.42, seed + 3) + 0.28 * wave(p, scale * 0.17, seed + 7)


def weave(name, p, n, scale):
    """A mirrored swatch laid over the body from its dominant side, as deviation from its mean."""
    image = SWATCH[name]
    fold = lambda q: abs((q / scale) % 2 - 1)
    sides = [np.column_stack([fold(p[:, a]), fold(p[:, b])]) for a, b in ((2, 1), (0, 2), (0, 1))]
    share = np.abs(n) ** 4
    share /= share.sum(1, keepdims=True)
    return sum(texel(image, at) * share[:, i : i + 1] for i, at in enumerate(sides))


def along(x, y, line):
    best, run, total = np.full(x.shape, 9.0), np.zeros(x.shape), 0.0
    for (ax, ay), (bx, by) in zip(line, line[1:]):
        dx, dy = bx - ax, by - ay
        length = np.hypot(dx, dy)
        t = np.clip(((x - ax) * dx + (y - ay) * dy) / length**2, 0, 1)
        d = np.hypot(x - ax - t * dx, y - ay - t * dy)
        near = d < best
        best[near], run[near] = d[near], total + t[near] * length
        total += length
    return best, run


ZIP = [(0.42, 1.205), (0.33, 1.175), (0.265, 1.225), (0.17, 1.195), (0.05, 1.235), (-0.08, 1.262), (-0.2, 1.275), (-0.29, 1.31), (-0.4, 1.33)]
MEAT, BLOOD = np.array((0.33, 0.075, 0.062)), np.array((0.335, 0.11, 0.098))


def cover(colour, amount, tint):
    colour += (np.asarray(tint) - colour) * np.clip(amount, 0, 1)[:, None]


def tear(colour, p, spot, size, seed):
    """A small hole with a frayed pale rim over dark flesh."""
    at = (p - spot) / np.asarray(size)
    turn = np.arctan2(at[:, 1], at[:, 0] + at[:, 2])
    # Slits run out of the hole in four or five directions.
    spikes = 0.32 * np.abs(np.sin(2.5 * turn + seed)) ** 3 + 0.12 * np.sin(9 * turn + 2 * seed)
    far = np.linalg.norm(at, axis=1) - spikes + 0.22 * rough(p, 0.03, seed)
    cover(colour, ease(1.75, 1.0, far) * 0.45, (0.20, 0.07, 0.06))
    cover(colour, ease(1.13, 1.05, far) * ease(0.9, 0.98, far) * (0.55 + 0.45 * np.sin(46 * turn)), (0.46, 0.36, 0.30))
    cover(colour, ease(1.0, 0.94, far), (0.40, 0.115, 0.10))
    cover(colour, 0.75 * ease(1.0, 0.8, far) * ease(-0.2, 0.5, at[:, 1]), MEAT * 0.4)
    cover(colour, 0.5 * ease(0.5, 0.2, far) * (np.sin(80 * p[:, 1] + 30 * p[:, 0]) > 0.2), (0.56, 0.22, 0.18))


def skin(p, n):
    """Dead grey green with raw patches and faint veins."""
    colour = weave("skin", p, n, 0.33) * (1.5, 1.75, 1.6)
    raw = np.clip((colour[:, 0] - colour[:, 1] * 1.12) * 9, 0, 1) * ease(-0.25, 0.3, wave(p, 0.10, 21))
    green = colour.mean(1, keepdims=True) * (1.0, 1.04, 0.80) + (0.115, 0.125, 0.075)
    colour = green * (1 - raw[:, None]) + colour * raw[:, None] * (1.05, 0.8, 0.8)
    vein = abs(wave(p, 0.055, 11) + 0.35 * wave(p, 0.02, 5))
    cover(colour, 0.3 * ease(0.07, 0.0, vein) * (1 - raw), (0.27, 0.33, 0.30))
    return colour


def paint_part(part, p, n, q, colour):
    """Colour of one piece. `q` is (cos, sin, along) of its loft; `colour` is the scan's own paint."""
    x, y, z = p.T
    side = np.sign(z)
    grain = np.random.default_rng(5).standard_normal(len(p))
    if part == "stump":
        far = np.hypot(q[:, 0], q[:, 1])
        out = MEAT * (1.45 + 0.45 * wave(p, 0.03))[:, None]
        cover(out, ease(0.27, 0.2, far), (0.80, 0.70, 0.55))
        cover(out, ease(0.84, 0.95, far), (0.30, 0.05, 0.045))
        return out
    if part == "face":
        out = colour * (1.0, 1.0, 0.93)
        r, g, b = out.T
        # Orange and hair paint that leaked onto the cheek and ear.
        leak = ((r > g * 1.3) & (g > b * 1.22)) & ~((abs(z) < 0.16) & (x > 0.35))
        cover(out, leak * 0.95, (0.42, 0.42, 0.34))
        # The painted ear gives way to the modelled one.
        fresh = skin(p, n) * 0.95
        cover(fresh, 0.7 * ease(0.1, 0.4, rough(p, 0.05, 8)), BLOOD)
        out += (fresh - out) * (ease(0.405, 0.375, x) * ease(1.94, 1.91, y))[:, None]
        # Blood runs from the eyes and mouth corners.
        for ax, ay, bx, by, w in ((0.115, 1.97, 0.135, 1.83, 0.009), (-0.12, 1.97, -0.128, 1.86, 0.008), (0.06, 1.69, 0.05, 1.63, 0.009)):
            far, run = along(z + 0.006 * np.sin(y * 90), y, [(ax, ay), (bx, by)])
            cover(out, 0.85 * ease(w, w * 0.5, far * (1 + 2.5 * run)), (0.33, 0.05, 0.045))
        return out
    if part == "fist":
        r, g, b = colour.T
        wet = np.clip((r - g) * 5, 0, 1)
        # The scan's paint still holds the creases between the fingers.
        light = colour @ (0.3, 0.6, 0.1)
        ground = 0.40 - 0.20 * wet
        shade = np.clip(light / ground, 0.35, 1.3) ** 1.25
        out = skin(p, n)
        cover(out, 0.92 * ease(0.42, 0.58, wet + 0.3 * rough(p * (0.45, 1, 0.7), 0.05, 2) + 0.3 * rough(p * (0.3, 1, 0.55), 0.014, 5)), BLOOD * 1.1 * (1 + 0.16 * wave(p, 0.018, 3))[:, None])
        # Knuckle creases and pores.
        out *= (1 - 0.16 * ease(0.8, 1.0, np.sin(190 * (0.846 * x + 0.189 * y + 0.5 * abs(z)) + 2.5 * wave(p, 0.03, 4))) + 0.03 * grain)[:, None]
        out *= shade[:, None]
        return out
    if part == "arm":
        out = skin(p, n)
        down = q[:, 2]
        cover(out, 0.88 * ease(0.38, 0.5, rough(p * (1, 0.6, 1), 0.085, 4) + 0.25 * rough(p, 0.018, 6) + 1.6 * (down - 0.95)), BLOOD * (1 + 0.2 * wave(p, 0.02, 3))[:, None])
        cover(out, 0.6 * ease(0.2, 0.0, down), BLOOD)
        # The raw end under the fist.
        end = ease(0.96, 0.9, np.hypot(q[:, 0], q[:, 1])) * (down > 0.98)
        cover(out, end, MEAT)
        cover(out, end * ease(0.3, 0.2, np.hypot(q[:, 0], q[:, 1])), (0.8, 0.7, 0.55))
        return out
    if part == "neck":
        out = skin(p, n)
        cover(out, 0.75 * ease(0.1, 0.8, wave(p, 0.09, 2) + 1.1 * q[:, 0]), (0.36, 0.13, 0.115))
        return out
    if part in ("shirt", "sleeve", "collar", "hem"):
        cloth = weave("shirt", p, n, 0.15)
        cloth /= cloth.mean(1).mean()
        out = cloth.mean(1, keepdims=True) ** 0.7 * np.array((0.185, 0.168, 0.19))
        out *= (1 + 0.16 * wave(p, 0.11, 1) + 0.025 * grain)[:, None]
        cover(out, 0.35 * np.clip(rough(p, 0.13, 9) - 0.35, 0, 1), (0.27, 0.11, 0.10))
        if part == "collar":
            out = out * 1.05 + (0.050, 0.078, 0.088)
            fold = q[:, 2]
            rim = np.arctan2(q[:, 1], q[:, 0]) % (2 * np.pi)
            out *= 1 - 0.35 * ease(0.12, 0.0, abs(rim - 1.5 * np.pi))[:, None]
            cover(out, 0.55 * (abs(rim - 1.5 * np.pi + 0.35) < 0.07) * (np.sin(fold * 330) > -0.2), (0.36, 0.34, 0.30))
        if part == "hem":
            out = out * 1.1 + (0.07, 0.03, 0.03)
            cover(out, 0.8 * ease(0.35, 0.0, q[:, 2]), (0.40, 0.27, 0.24))
        if part == "sleeve":
            down = q[:, 2]
            crease = np.sin(38 * down + 3 * wave(p, 0.12, 6))
            out *= (1 + 0.16 * crease * ease(0.35, 0.7, down))[:, None]
            for ax, ay, az, seed in ((0.30, 1.70, 0.60, 1.0), (0.06, 1.78, 0.67, 4.0)):
                for hand in (-1, 1):
                    spot = p[np.linalg.norm(p - (ax, ay, az * hand), axis=1).argmin()]
                    tear(out, p, spot, (0.062, 0.045, 0.062), seed + hand)
            cover(out, 0.6 * ease(0.74, 0.83, down), (0.30, 0.2, 0.19))
            end = (down > 0.985) & (np.hypot(q[:, 0], q[:, 1]) < 0.93)
            cover(out, end * 1.0, MEAT * 0.9)
        if part == "shirt":
            front = q[:, 0] > 0
            throat = front * ease(0.012, -0.004, abs(z) - np.clip((y - 1.43) * 0.42, 0, 0.3) + 0.006 * np.sin(70 * y))
            flesh = skin(p, n)
            cover(flesh, 0.75 * ease(-0.3, 0.5, wave(p, 0.08, 2)), (0.36, 0.11, 0.095))
            out += (flesh - out) * throat[:, None]
            seam = front * (y < 1.44)
            cover(out, seam * ease(0.034, 0.03, abs(z)) * 0.25, (0.25, 0.2, 0.2))
            cover(out, seam * ease(0.004, 0.002, abs(z - 0.031)) * 0.9, (0.36, 0.13, 0.09))
            cover(out, seam * ease(0.004, 0.002, abs(z + 0.031)) * 0.9, (0.36, 0.13, 0.09))
            for height in (1.39, 1.13):
                cover(out, front * ease(0.017, 0.013, np.hypot(z, y - height)), (0.62, 0.56, 0.46))
            zipper(out, p, front)
        return out
    if part == "vest":
        cloth = weave("vest", p, n, 0.12)
        cloth = np.clip(cloth.mean(1, keepdims=True) / cloth.mean(), 0.6, 1.4)
        out = np.array((0.66, 0.29, 0.05)) * (0.8 + 0.2 * cloth)
        out *= (1 + 0.13 * wave(p, 0.12, 3) + 0.03 * grain)[:, None]
        cover(out, 0.6 * np.clip(rough(p, 0.16, 6) - 0.05, 0, 1), (0.42, 0.15, 0.045))
        # Soft pulls in the cloth fan out from the armholes and hang at the hem.
        pull = np.sin(24 * (y + 0.5 * abs(z)) + 4 * wave(p, 0.22, 4))
        out *= (1 + 0.11 * pull * ease(1.55, 1.2, y))[:, None]
        turn = np.arctan2(q[:, 1], q[:, 0]) % (2 * np.pi)
        opening = np.minimum(turn, 2 * np.pi - turn)  # 0 at the zip edges, pi at the spine
        front = opening < 1.9
        lane = np.interp(y, (0.94, 1.2, 1.45, 1.62, 1.76, 1.88, 1.96), (0.285, 0.283, 0.268, 0.262, 0.262, 0.262, 0.255))
        band = np.where(front, abs(abs(z) - lane), 9.0)
        cross, _ = along(abs(z), y, [(0.255, 1.96), (0.25, 1.82), (0.0, 1.42)])
        lower, _ = along(abs(z), y, [(0.0, 1.42), (0.33, 1.0)])
        band = np.where(front, band, np.minimum(cross, lower))
        wide = 0.044
        cream = np.array((0.68, 0.60, 0.46)) * (0.8 + 0.2 * cloth) * (1 + 0.10 * wave(p, 0.05, 8))[:, None]
        on = ease(wide, wide - 0.004, band)[:, None]
        out += (cream - out) * on
        cover(out, on[:, 0] * 0.65 * np.clip(rough(p, 0.06, 4) - 0.15, 0, 1), (0.42, 0.22, 0.12))
        piping = ease(0.011, 0.006, abs(band - wide - 0.008))
        cover(out, piping * 0.85, (0.50, 0.17, 0.03))
        dash = (np.sin((y + abs(z) * 0.6) * 300) > -0.1)
        cover(out, 0.9 * (abs(band - wide - 0.009) < 0.0035) * dash, (0.95, 0.62, 0.2))
        # Bound edges: the opening, the hem and the armholes.
        reach = opening * np.interp(y, (0.95, 1.9), (0.42, 0.33))
        hem = np.maximum(y - 0.955 + 0.035 * np.maximum(q[:, 0], 0), 0)
        shoulder = SHOULDER * (1, 1, 0) + np.column_stack([np.zeros((len(p), 2)), SHOULDER[2] * side])
        centre = shoulder + np.column_stack([np.full(len(p), -0.03), np.full(len(p), 0.09), 0.03 * side])
        hole = np.linalg.norm(p - centre, axis=1) - 0.318
        edge = np.minimum(np.minimum(np.where(front, reach, 9), hem), np.where(hole > -0.02, abs(hole), 9))
        cover(out, 0.55 * ease(0.034, 0.028, edge), (0.62, 0.22, 0.035))
        cover(out, 0.6 * ease(0.006, 0.002, abs(edge - 0.034)), (0.30, 0.09, 0.02))
        cover(out, 0.9 * (abs(edge - 0.024) < 0.0033) * (np.sin((y * 1.1 + x + abs(z)) * 260) > -0.1), (0.93, 0.58, 0.17))
        # The armhole is cut by the paint: the coarse shells meet under dark sleeve cloth.
        cover(out, ease(0.002, -0.002, hole), np.array((0.185, 0.168, 0.19)) * 0.9)
        # Deep inside it lies the raw shoulder that a lost arm leaves behind.
        raw = -hole + 0.03 * rough(p, 0.05, 4)
        cover(out, ease(0.14, 0.155, raw), MEAT * (1.5 + 0.5 * wave(p, 0.03))[:, None])
        core = np.linalg.norm(p - (0.12, 1.56, 0) - np.column_stack([np.zeros((len(p), 2)), 0.53 * side]), axis=1)
        cover(out, ease(0.075, 0.06, core), (0.80, 0.70, 0.55))
        cover(out, 0.8 * ease(0.03, 0.02, core), (0.45, 0.12, 0.10))
        # His back is as worn as his front: duller, with grime rubbed in between the shoulders and along the hem.
        out *= np.where(front, 1.0, 0.8)[:, None]
        cover(out, ~front * 0.55 * ease(0.0, 0.7, rough(p, 0.13, 17) + 0.5 * ease(1.2, 0.98, y)), (0.27, 0.115, 0.05))
        # Panel seam across the chest.
        seam = np.where(front, abs(y - 1.4 - 0.1 * (abs(z) - 0.2)), 9)
        cover(out, 0.7 * ease(0.006, 0.002, seam), (0.33, 0.1, 0.02))
        cover(out, 0.5 * np.clip(rough(p, 0.09, 13) - 0.62, 0, 1) * 2, (0.33, 0.06, 0.04))
        zipper(out, p, q[:, 0] > 0)
        return out
    if part == "trousers":
        cloth = weave("trousers", p, n, 0.17)
        cloth = np.clip(cloth / cloth.mean(0), 0.55, 1.5)
        out = (0.72 + 0.28 * cloth) * (1 + 0.05 * np.sin(1500 * (y + 0.6 * z)))[:, None] * np.array((0.29, 0.293, 0.215))
        # Creases run round the knee and hang off the hip.
        fold = np.sin(46 * y + 5 * x + 3.2 * wave(p, 0.2, 2)) * ease(0.72, 0.45, y) + np.sin(26 * x + 30 * y + 2.6 * wave(p, 0.2, 5)) * ease(0.55, 0.85, y)
        # Sharp creases where the cloth breaks behind the knee, over the boot and out of the crotch.
        bend = 30 * y + 7 * abs(z) + 2.6 * wave(p, 0.16, 9)
        out *= (1 - 0.3 * np.exp(-((np.sin(bend) / 0.32) ** 2)) + 0.14 * np.exp(-((np.sin(bend + 0.45) / 0.25) ** 2)))[:, None] ** (0.35 + 0.65 * ease(0.62, 0.5, y) + 0.4 * ease(0.82, 0.92, y))[:, None]
        out *= (1 + 0.17 * fold + 0.12 * wave(p, 0.17, 7) + 0.02 * grain)[:, None]
        seam = abs(x - 0.02 - 0.24 * ease(0.95, 0.5, y) + 0.12 * ease(0.5, 0.34, y))
        outer = abs(z) > 0.36
        cover(out, outer * 0.6 * ease(0.008, 0.003, seam), (0.15, 0.14, 0.09))
        cover(out, outer * 0.7 * (abs(seam - 0.013) < 0.003) * (np.sin(y * 280) > 0), (0.55, 0.50, 0.33))
        for spot, size, seed in (((0.42, 0.545, 0.30), (0.13, 0.085, 0.115), 2.0), ((0.36, 0.42, 0.40), (0.1, 0.05, 0.1), 6.0)):
            at = np.column_stack([np.full(len(p), spot[0]), np.full(len(p), spot[1]) + 0.03 * side, spot[2] * side + 0.02])
            far = np.linalg.norm((p - at) / size, axis=1) + 0.5 * rough(p, 0.07, seed)
            cover(out, 0.55 * ease(1.55, 1.0, far), (0.27, 0.11, 0.085))
            cover(out, 0.9 * ease(1.0, 0.9, far), (0.275, 0.055, 0.05))
            cover(out, 0.5 * ease(0.55, 0.3, far), (0.19, 0.03, 0.03))
            # A few loose threads of uneven length bridge the torn edge.
            loose = wave(p * (0.3, 0.3, 1), 0.008, seed)
            cover(out, 0.6 * ease(0.62, 0.75, loose) * (far > 0.78 + 0.2 * wave(p, 0.03, 2)) * (far < 1.04), (0.42, 0.38, 0.28))
            run = ease(1.9, 1.0, far) * (y < spot[1]) * ease(0.35, 0.7, wave(p * (1, 0.12, 1), 0.03, seed))
            cover(out, 0.6 * run, (0.25, 0.06, 0.05))
        tear(out, p, p[np.linalg.norm(p - (0.36, 0.80, 0.27), axis=1).argmin()], (0.085, 0.03, 0.085), 3.0)
        cover(out, 0.45 * ease(0.445, 0.38, y), (0.17, 0.12, 0.08))
        cover(out, 0.6 * ease(0.392, 0.38, y + 0.008 * np.sin(np.arctan2(q[:, 1], q[:, 0]) * 31)), (0.36, 0.34, 0.24))
        cover(out, ((q[:, 2] > 0.985) & (y < 0.5)) * ease(0.95, 0.85, np.hypot(q[:, 0], q[:, 1])), (0.10, 0.09, 0.065))
        # Belt loops and pockets behind.
        behind = q[:, 0] < -0.2
        pocket = np.maximum(abs(abs(z) - 0.17) - 0.075, abs(y - 0.83) - 0.07)
        cover(out, behind * (abs(pocket) < 0.004) * 0.7, (0.60, 0.53, 0.33))
        return out
    if part == "scalp":
        flow = np.sin(np.arctan2(z, x - 0.2) * 40 + 9 * y + 3 * wave(p, 0.05, 2))
        return np.array((0.17, 0.10, 0.064)) * (1 + 0.45 * flow)[:, None]
    if part in ("skull", "ear"):
        out = skin(p, n)
        if part == "ear":
            cover(out, 0.75 * ease(0.62, 0.95, q[:, 2]), (0.20, 0.12, 0.09))
            cover(out, 0.35 * ease(0.1, 0.5, wave(p, 0.03, 3)), BLOOD)
        else:
            # Short sideburns run into the jaw.
            burn = ease(-0.04, 0.03, y - 1.89 + 0.9 * np.maximum(0.05 - abs(x - 0.355), 0) - 0.5 * np.maximum(0.27 - x, 0) + 0.02 * wave(p, 0.012, 3))
            cover(out, 0.9 * burn, (0.15, 0.09, 0.06))
            cover(out, 0.2 * ease(0.2, 0.6, rough(p, 0.05, 8)) * (1 - burn), BLOOD)
        return out
    if part == "hair":
        turn, t = np.arctan2(q[:, 1], q[:, 0]), q[:, 2]
        own = np.sin(37 * x + 53 * z) * 0.6
        strand = np.sin(turn * 7 + 1.5 * np.sin(6 * t + own)) * 0.55 + 0.45 * np.sin(turn * 17 + 3 * np.sin(9 * t) + 4 * own) + 0.3 * np.sin(turn * 31 + 5 * t)
        light = 0.72 + 0.5 * ease(0.0, 0.4, t) + 0.34 * strand
        # Locks turn dark where they sink into one another.
        light *= 0.3 + 0.7 * ease(1.7, 0.7, abs(turn))
        shine = np.exp(-(((t - 0.48 - 0.05 * own) / 0.13) ** 2)) + 0.6 * np.exp(-(((t - 0.86) / 0.1) ** 2))
        out = np.array((0.232, 0.146, 0.10)) * light[:, None]
        cover(out, 0.8 * shine * ease(1.0, 0.2, abs(turn - 0.25)) * np.clip(0.45 + 0.8 * strand, 0, 1), (0.70, 0.51, 0.38))
        return out
    if part == "boot":
        out = colour * (1.0, 0.96, 0.92)
        r, g, b = out.T
        cream = (y > 0.28) & (r > 0.6) & (g > 0.45) & (x < 0.05)
        cover(out, cream * 1.0, (0.42, 0.17, 0.15))
        for hand in (-1, 1):
            boot = side == hand
            cx, cz = np.median(x[boot]), np.median(z[boot])
            dx, dz = np.linalg.eigh(np.cov(x[boot] - cx, z[boot] - cz))[1][:, -1] * 1.0
            if dx < 0:
                dx, dz = -dx, -dz
            ahead, across = (x - cx) * dx + (z - cz) * dz, (z - cz) * dx - (x - cx) * dz
            tip = np.percentile(ahead[boot], 98)
            # One leather over the scan's hard bar behind the toe cap.
            low = boot & (y > 0.115) & (ahead > tip - 0.26) & (out @ (0.3, 0.6, 0.1) < 0.24)
            cover(out, low * 0.85, (0.40, 0.17, 0.15))
            cover(out, boot * 0.4 * ease(0.005, 0.002, abs(ahead - tip + 0.155 + 0.5 * across**2 / 0.1)) * (y > 0.12), (0.2, 0.07, 0.06))
            toe = boot * ease(tip - 0.17, tip - 0.10, ahead) * (y > 0.12)
            # Oxblood shaft and quarters, a pale scuffed cap.
            cover(out, boot * 0.42 * ease(tip - 0.16, tip - 0.2, ahead) * (y > 0.125), (0.27, 0.075, 0.07))
            cover(out, 0.68 * toe * ease(-0.6, 0.4, rough(p, 0.05, 5)), (0.62, 0.43, 0.38))
            # Tongue, laces and eyelets climb from the toe cap to the hem.
            front = n[:, 0] * dx + n[:, 2] * dz + 0.9 * n[:, 1]
            lane = boot & (front > 0.3) & (ahead < tip - 0.165) & (ahead > tip - 0.5) & (abs(across) < 0.078)
            climb = y - 0.55 * (ahead - tip)
            cover(out, lane * 0.55 * ease(0.078, 0.06, abs(across)), (0.24, 0.10, 0.09))
            for lean in (-1, 1):
                rung = abs(((climb + lean * 0.42 * across) / 0.042) % 1 - 0.5) * 0.042
                cover(out, lane * (abs(across) < 0.058) * ease(0.0095, 0.0065, rung), (0.66, 0.48, 0.42))
                cover(out, lane * (abs(across) < 0.058) * 0.5 * ease(0.004, 0.0, abs(rung - 0.0095)), (0.16, 0.06, 0.05))
            hole = np.hypot(abs(across) - 0.066, (((climb / 0.042) % 1) - 0.5) * 0.042)
            cover(out, lane * ease(0.012, 0.009, hole), (0.60, 0.55, 0.47))
            cover(out, lane * ease(0.0065, 0.004, hole), (0.08, 0.04, 0.04))
        sole = y < 0.105
        cover(out, 0.35 * sole, (0.45, 0.31, 0.25))
        # Deep lugs cut into the sole.
        lug = ease(0.72, 0.9, np.sin(np.arctan2(z - 0.35 * side, x - 0.04) * 13))
        cover(out, lug * ease(0.066, 0.05, y) * 0.6, (0.17, 0.09, 0.07))
        cover(out, 0.7 * ease(0.006, 0.002, abs(y - 0.107)), (0.2, 0.09, 0.07))
        cover(out, 0.5 * np.clip(rough(p, 0.08, 3) - 0.25, 0, 1) * (y > 0.11), (0.36, 0.07, 0.065))
        return out
    if part == "shaft":
        # The scan's oxblood leather with a tongue, crossed laces and eyelets, and a padded collar.
        turn = np.arctan2(q[:, 1], q[:, 0])
        across = turn * 0.16
        out = np.array((0.35, 0.115, 0.10)) * (1 + 0.16 * wave(p, 0.06, 3) + 0.03 * grain)[:, None]
        out *= (1 - 0.2 * ease(0.75, 1.0, np.sin(75 * y + 2.5 * wave(p, 0.07, 6))))[:, None]
        cover(out, 0.4 * np.clip(rough(p, 0.05, 5), 0, 1), (0.56, 0.36, 0.31))
        cover(out, 0.6 * (abs(across) < 0.05), (0.25, 0.10, 0.09))
        cover(out, 0.6 * ease(0.005, 0.002, abs(abs(across) - 0.088)), (0.16, 0.06, 0.05))
        for lean in (-1, 1):
            rung = abs(((y + lean * 0.42 * across) / 0.042) % 1 - 0.5) * 0.042
            cover(out, (abs(across) < 0.06) * 0.6 * ease(0.006, 0.0, abs(rung - 0.0105)), (0.14, 0.05, 0.045))
            cover(out, (abs(across) < 0.06) * ease(0.0095, 0.0065, rung), (0.68, 0.51, 0.45))
        hole = np.hypot(abs(across) - 0.069, ((y / 0.042) % 1 - 0.5) * 0.042)
        cover(out, ease(0.012, 0.009, hole), (0.60, 0.55, 0.47))
        cover(out, ease(0.0065, 0.004, hole), (0.08, 0.04, 0.04))
        cover(out, 0.6 * ease(0.005, 0.002, abs(y - 0.392)) * (abs(across) > 0.06), (0.16, 0.06, 0.05))
        # The heel seam.
        cover(out, 0.6 * ease(0.006, 0.002, abs(abs(across) - 0.45)), (0.16, 0.06, 0.05))
        return out
    raise ValueError(part)


def zipper(out, p, front):
    """One torn zip straggles right across the belly."""
    far, run = along(p[:, 2], p[:, 1], ZIP)
    on = front & (far < 0.0155)
    out[on] = (0.075, 0.055, 0.045)
    out[on & (far < 0.0095) & ((run / 0.0135) % 1 < 0.55)] = (0.62, 0.55, 0.43)
    out[on & (far < 0.0018)] = (0.12, 0.09, 0.07)


GAIN = {"face": 2.0, "fist": 1.0, "boot": 1.0, "stump": 0.35, "scalp": 0.4, "hair": 0.85, "skull": 0.7, "ear": 0.9, "hem": 0.8, "neck": 0.7, "arm": 1.0}


def unwrap(corners, part, size):
    """Charts for a list of loose triangles, welded where a piece is continuous."""
    offset = {k: i * 6.0 for i, k in enumerate(sorted(set(part)))}
    spread = np.concatenate([(corners * np.array([GAIN.get(k, 1.0) for k in part])[:, None, None]) + np.array([(offset[k], 0, 0) for k in part])[:, None]])
    points, same = np.unique(spread.reshape(-1, 3).round(5), axis=0, return_inverse=True)
    atlas = xatlas.Atlas()
    atlas.add_mesh(points.astype(np.float32), same.reshape(-1, 3).astype(np.uint32))
    charts, pack = xatlas.ChartOptions(), xatlas.PackOptions()
    charts.max_iterations, charts.max_cost = 3, 6 if size > 1000 else 14
    pack.resolution, pack.padding, pack.bruteForce = size, 6 if size > 1000 else 2, size < 1000
    atlas.generate(charts, pack)
    _, indices, uv = atlas[0]
    if len(indices) != len(corners):
        raise ValueError("The unwrap dropped triangles")
    return uv[indices]


def paint(surface):
    lod = int(surface["atlas"][surface["atlas"].rindex(".lod") + 4])
    rest, size = surface["rest"], SIZE[lod]
    near = HERE.parents[1] / ".cache/assets/figures/inf.alpha.near.npz"
    body = sculpt(lod, rest["head"])
    faces = np.array(body.f)
    points, part = np.array(body.p), np.array(body.part)[faces[:, 0]]
    names = [k + s for k in BONES for s in ("L", "R")]
    weight = np.array(body.weight)
    count = len(points)
    corner_param = np.array(body.param)[faces]
    corner_uv = np.zeros((len(faces), 3, 2))
    if lod == 0:
        mega = np.asarray(trimesh.load(MEGA, force="mesh", process=False).visual.material.baseColorTexture.convert("RGB")) / 255.0
        for kind, place, uv, joint in scan(surface, mega):
            loose, same = np.unique(place.reshape(-1, 3).round(5), axis=0, return_inverse=True)
            rows = same.reshape(-1, 3)
            table = np.zeros((len(loose), weight.shape[1]))
            column = [names.index("headL" if j == "head" else j) for j in joint]
            for k in range(3):
                table[rows[:, k], column] = 1
            table /= table.sum(1, keepdims=True)
            faces = np.vstack([faces, rows + len(points)])
            points, weight = np.vstack([points, loose]), np.vstack([weight, table])
            part = np.concatenate([part, np.full(len(rows), kind)])
            corner_param = np.concatenate([corner_param, np.zeros((len(rows), 3, 3))])
            corner_uv = np.concatenate([corner_uv, uv])
    corners = points[faces]
    # Normals joined across every point the pieces share.
    _, same = np.unique(points.round(4), axis=0, return_inverse=True)
    same = same.ravel()
    normal = np.zeros_like(points)
    cross = np.cross(corners[:, 1] - corners[:, 0], corners[:, 2] - corners[:, 0])
    for k in range(3):
        np.add.at(normal, same[faces[:, k]], cross)
    normal = normal[same]
    normal /= np.maximum(np.linalg.norm(normal, axis=1, keepdims=True), 1e-9)

    uv = unwrap(corners, part, size)
    flat = np.concatenate([uv * size, np.zeros((*uv.shape[:2], 1))], 2)
    face, _, bary = raster(flat, size, size)
    used = face >= 0
    row, w = face[used], bary[used][:, :, None]
    where = (corners[row] * w).sum(1)
    facing = (normal[faces[row]] * w).sum(1)
    facing /= np.maximum(np.linalg.norm(facing, axis=1, keepdims=True), 1e-9)
    param = (corner_param[row] * w).sum(1)
    owner = part[row]
    if lod == 0:
        colour = np.zeros((len(where), 3))
        old = (corner_uv[row] * w).sum(1)
        for kind in np.unique(owner):
            on = owner == kind
            image = mega if kind == "face" else surface["texture"]
            given = texel(image, old[on]) if kind in ("face", "fist", "boot") else colour[on]
            colour[on] = paint_part(kind, where[on], facing[on], param[on], given)
        sky = openness(corners, where, facing)
        floor = np.where(owner == "face", 0.8, np.where(owner == "stump", 1.0, np.where(np.isin(owner, ("arm", "hair", "ear", "skull")), 0.75, 0.42)))
        colour *= (floor + (1.04 - floor) * ease(0.05, 0.85, sky))[:, None]
        # The raw ends inside sleeves and cuffs stay out of the coarse levels.
        inner = (param[:, 2] > 0.9) & np.isin(owner, ("sleeve", "arm", "trousers"))
        inner |= np.isin(owner, ("hair", "skull")) & (sky < 0.35)
        inner |= np.isin(owner, ("shirt", "vest", "neck", "trousers")) & (sky < 0.12)
        inner |= np.isin(owner, ("shaft", "boot")) & (sky < 0.3)
        np.savez(near, where=where, facing=facing, owner=owner, colour=colour, inner=inner)
    else:
        full = np.load(near)
        colour = np.zeros((len(where), 3))
        if lod == 2:
            # One block for the head: below the fringe it shows the face, not the hair in front of it.
            owner = np.where((owner == "head") & (where[:, 1] < 1.965) & (where[:, 0] > 0.22), "brow", owner)
        for kind in np.unique(owner):
            on = owner == kind
            stands = ["vest", "shirt"] if kind == "vest" and lod == 2 else ["face", "skull"] if kind == "head" and lod == 1 else STANDS_FOR.get(kind, [kind])
            known = np.isin(full["owner"], stands)
            if len(stands) > 1 and "shirt" in stands:
                # The closed shell shows the shirt between the open fronts only.
                gap = (abs(full["where"][:, 2]) < 0.19) & (full["where"][:, 0] > 0.1)
                known &= gap == (full["owner"] == "shirt")
            known &= ~full["inner"]
            tree = cKDTree(np.hstack([full["where"], full["facing"] * 0.05])[known])
            _, at = tree.query(np.hstack([where, facing * 0.05])[on], k=3)
            colour[on] = full["colour"][known][at].mean(1)
    texture = np.zeros((size, size, 3))
    texture[used] = colour.clip(0, 1)
    nearest = distance_transform_edt(~used, return_distances=False, return_indices=True)
    texture = texture[tuple(nearest)]
    uv = np.stack([uv[..., 0], 1 - uv[..., 1]], -1)
    rgb = np.zeros((len(points), 3))
    rgb[faces.ravel()] = texel(texture, uv.reshape(-1, 2))

    order = np.argsort(-weight, axis=1)[:, :3]
    value = np.take_along_axis(weight, order, 1)
    value /= value.sum(1, keepdims=True)
    joint = np.array([list(rest).index(k[:-1] if k[:-1] in ("hip", "torso", "head") else k) for k in names])
    print("inf.alpha lod", lod, len(faces), "triangles", {k: int((part == k).sum()) for k in np.unique(part)}, "atlas used", round(used.mean(), 2))
    return dict(surface, points=points, faces=faces, uv=uv, texture=texture, rgb=rgb, indices=joint[order], weights=value)


STANDS_FOR = {"boot": ["boot", "shaft"], "head": ["hair", "face", "skull", "ear"], "mop": ["hair"], "brow": ["face", "skull"]}
