"""Authored infected lioness: the infected lion's sculpting tools with a sleek body, a lioness head without mane,
short fur tufts, and an atlas painted by projecting the target picture onto the sculpt.

Run by build.py with the 3dpipeline Python: sculpt.py <blueprint.json> <out prefix> <atlas pattern>.
Game metres: x forward, y up, z to the figure's right. Writes <out prefix>.lodN.json and the atlases.
"""

from pathlib import Path
import importlib.util
import sys

import numpy as np
from numba import njit
from PIL import Image
import xatlas
from scipy.spatial import cKDTree
from scipy.ndimage import binary_fill_holes, distance_transform_edt, gaussian_filter, map_coordinates

HERE = Path(__file__).resolve().parent
LION = HERE.parent / "skin.inf.lion"
sys.path.insert(0, str(LION))
spec = importlib.util.spec_from_file_location("lion", LION / "sculpt.py")
lion = importlib.util.module_from_spec(spec)
spec.loader.exec_module(lion)

from strokes import mix, noise, smooth  # noqa: E402

v, unit, ball, cone, lock, peg, swatch = lion.v, lion.unit, lion.ball, lion.cone, lion.lock, lion.peg, lion.swatch
PAWS = lion.PAWS
lion.STRIP = STRIP = 0.06
UNDER_JAW = 19  # place of the skin under the jaw in `body`
lion.UNDER = 1.0  # no mane hides her shoulders
# The far tiers keep the figure's declared counts (330 and 227 triangles with jaw, eyes and fangs).
lion.BODY, lion.JAW = [3200, 206, 142], [400, 34, 27]
TUFTS = 396
TAIL_GAIN = 2.2  # the farthest tier's reduction ate the tail
EAR = (0.612, 1.048, 0.180)
PAW = 1.3
# Five round toes that fan out from the middle of the paw: angle, and from it the place across and ahead, and the radius.
FAN = np.array((-0.95, -0.46, 0.0, 0.46, 0.95))
TOES = [(0.130 / PAW * np.sin(a), 0.008 - 0.135 * (1 - np.cos(a)), r) for a, r in zip(FAN, (0.029, 0.031, 0.032, 0.031, 0.029))]
HEAD, HINGE = 0.96, v(0.58, 0.800, 0)
MUZZLE = 0.33  # how much of the muzzle ahead of the eyes is taken back
lion.FOCUS = [((0.88, 0.93, 0), 0.20, 2.4)] + [((EAR[0], EAR[1], s * EAR[2]), 0.10, 1.75) for s in (-1, 1)] + [((0.505, 0.325, s * 0.325), 0.07, 1.6) for s in (-1, 1)] + [((0.30, 0.42, s * 0.25), 0.13, 1.35) for s in (-1, 1)] + [((x + 0.05, 0.05, z), 0.13, 1.45) for x, z in PAWS.values()]
# The near tier bends its elbows close to the camera: more points there.
NEAR_FOCUS = [((0.25, 0.46, c[2]), 0.17, 2.3) if c[:2] == (0.30, 0.42) else (c, r, gain) for c, r, gain in lion.FOCUS]
# The open mouth: what it takes out of the head, and the trough of the jaw. The paint finds gums and lips by them.
GAPE = [ball("head", (0.965, 0.775, 0), (0.135, 0.088, 0.080), 0.020), ball("head", (1.02, 0.742, 0), (0.135, 0.100, 0.16), 0.012)]
TROUGH = ball("jaw", (0.850, 0.796, 0), (0.105, 0.036, 0.056), 0.010)


def paw(name, bone):
    """The big round paws of the picture."""
    x, z = PAWS[name]
    parts = [ball(bone, (x - 0.026, 0.078, z), (0.126, 0.094, 0.124), 0.03)]
    for dz, dx, r in TOES:
        parts.append(ball(bone, (x + 0.076 + dx, 0.062, z + PAW * dz * np.sign(z)), (0.070, r * 2.2, r * PAW * 1.02), 0.005))
    return parts


def ear(s):
    """LOD1 wears a shell instead (see `far_ears`): what the reduction left of this one stood beside it."""
    part = ball("head", (EAR[0], EAR[1], s * EAR[2]), (0.036, 0.092, 0.086), 0.034, 0.22, s * 0.55)
    part.ear = True
    return part


def toe_gap(p, px, pz):
    """Metres to the nearest fold between two toes; the folds fan out from the heel."""
    way = np.arctan2((p[:, 2] - pz) * np.sign(pz), p[:, 0] - px + 0.06)
    folds = (FAN[1:] + FAN[:-1]) / 2 * 0.88
    return np.abs(way[:, None] - folds).min(1) * np.hypot(p[:, 2] - pz, p[:, 0] - px + 0.06)


def body():
    add = [
        cone("hip", (-0.44, 0.740, 0), (-0.08, 0.725, 0), 0.198, 0.208, 0.08),
        cone("torso", (-0.08, 0.720, 0), (0.30, 0.725, 0), 0.208, 0.268, 0.08),
        ball("hip", (-0.46, 0.815, 0), (0.18, 0.125, 0.150), 0.06, -0.15),
        ball("torso", (0.24, 0.665, 0), (0.25, 0.205, 0.225), 0.06),
        cone("tail", (-0.61, 0.80, 0), (-0.76, 0.70, 0), 0.050, 0.036, 0.05),
        cone("tail", (-0.76, 0.70, 0), (-0.89, 0.52, 0), 0.036, 0.029, 0.03),
        cone("tail", (-0.89, 0.52, 0), (-1.00, 0.44, 0), 0.029, 0.027, 0.02),
        cone("tail", (-1.00, 0.44, 0), (-1.08, 0.455, 0), 0.034, 0.046, 0.02),
        # A thick neck carried forward, and the deep fluffy chest under it.
        cone("mane", (0.32, 0.820, 0), (0.62, 0.930, 0), 0.225, 0.185, 0.07),
        ball("mane", (0.41, 0.690, 0), (0.215, 0.216, 0.255), 0.07),
        ball("mane", (0.51, 0.745, 0), (0.180, 0.205, 0.225), 0.06),
        # Skull, the long flat bridge, the deep broad muzzle and its nose.
        ball("head", (0.682, 0.998, 0), (0.165, 0.156, 0.170), 0.05),
        ball("head", (0.775, 1.030, 0), (0.090, 0.070, 0.108), 0.04, -0.45),
        cone("head", (0.78, 0.985, 0), (0.975, 0.960, 0), 0.084, 0.054, 0.04, 1.42),
        cone("head", (0.79, 0.920, 0), (0.955, 0.908, 0), 0.094, 0.080, 0.035, 1.34),
        ball("head", (1.012, 0.976, 0), (0.034, 0.019, 0.047), 0.010),
        ball("head", (1.018, 0.953, 0), (0.030, 0.027, 0.028), 0.012),
        ball("head", (0.985, 0.880, 0), (0.030, 0.045, 0.050), 0.02),
        # Throat and jaw hinge: the open mouth stays joined to the neck.
        ball("head", (0.660, 0.805, 0), (0.125, 0.110, 0.135), 0.05),
        # The skin under the jaw (near tier only): it swings with the jaw (see `weights`) and hides where the jaw enters the throat.
        ball("head", (0.735, 0.733, 0), (0.135, 0.058, 0.108), 0.06),
    ]
    cut = list(GAPE)
    for s in (-1, 1):
        S = "L" if s < 0 else "R"
        front, back = PAWS["F" + S], PAWS["B" + S]
        add += [
            # The heavy brow slants down to the bridge.
            ball("head", (0.840, 1.017, s * 0.088), (0.066, 0.031, 0.064), 0.016, -0.42, -s * 0.30),
            ball("head", (0.725, 0.895, s * 0.118), (0.115, 0.120, 0.090), 0.04),
            ball("head", (0.650, 0.850, s * 0.160), (0.088, 0.150, 0.088), 0.07),
            # The neck comes up full behind cheek and ear, so no fold opens there when she turns her head.
            ball("mane", (0.545, 0.865, s * 0.150), (0.120, 0.150, 0.085), 0.07),
            ball("head", (0.955, 0.868, s * 0.054), (0.068, 0.060, 0.056), 0.014),
            # The corner of the mouth: one skin from the upper lip down to the jaw.
            cone("head", (0.835, 0.862, s * 0.092), (0.800, 0.778, s * 0.074), 0.048, 0.034, 0.03),
            # Big round ears low on the sides of the skull.
            ear(s),
            ball("legF" + S, (0.322, 0.690, s * 0.180), (0.170, 0.215, 0.128), 0.06),
            cone("legF" + S, (0.338, 0.640, s * 0.205), (0.390, 0.400, s * 0.250), 0.150, 0.118, 0.05),
            ball("legF" + S, (0.362, 0.49, s * 0.240), (0.104, 0.15, 0.095), 0.06),
            # The shoulder's round muscle, and below the elbow the forearm's; the leg narrows to the wrist.
            ball("legF" + S, (0.335, 0.665, s * 0.232), (0.152, 0.160, 0.124), 0.022),
            cone("foreArm" + S, (0.388, 0.395, s * 0.248), (front[0] - 0.055, 0.12, front[1]), 0.122, 0.103, 0.04),
            ball("foreArm" + S, (0.425, 0.330, s * 0.262), (0.128, 0.120, 0.126), 0.04),
            ball("legB" + S, (-0.475, 0.665, s * 0.142), (0.190, 0.235, 0.132), 0.06, 0.35),
            cone("legB" + S, (-0.455, 0.60, s * 0.175), (-0.385, 0.40, s * 0.228), 0.152, 0.114, 0.05),
            # Along the bone, its front filled down to the paw: a hollow there would close over the paw when the ankle bends.
            cone("shin" + S, (-0.395, 0.385, s * 0.230), (-0.590, 0.150, s * 0.252), 0.112, 0.094, 0.04),
            cone("shin" + S, (-0.520, 0.290, s * 0.244), (back[0] - 0.040, 0.10, back[1]), 0.070, 0.097, 0.03),
            ball("shin" + S, (-0.528, 0.212, s * 0.252), (0.080, 0.090, 0.090), 0.05),
            *paw("F" + S, "pawF" + S),
            *paw("B" + S, "pawB" + S),
        ]
        cut += [
            ball("head", (0.848, 0.974, s * 0.114), (0.030, 0.021, 0.024), 0.012),
            ball("head", (EAR[0] + 0.040, EAR[1] + 0.002, s * (EAR[2] + 0.006)), (0.034, 0.075, 0.066), 0.012, 0.22, s * 0.55),
            # The torn hole in the forearm.
            ball("foreArm" + S, (0.505, 0.325, s * 0.350), (0.036, 0.046, 0.036), 0.008),
            ball("head", (1.042, 0.962, s * 0.026), (0.014, 0.008, 0.013), 0.004),
        ]
    # The torn gash on top of the shoulders.
    cut.append(ball("mane", (0.385, 1.040, 0.070), (0.095, 0.072, 0.058), 0.012, 0.55))
    return add, cut


def lower_jaw():
    add = [
        cone("jaw", (0.710, 0.772, 0), (0.84, 0.745, 0), 0.040, 0.050, 0.03, 1.60),
        cone("jaw", (0.84, 0.745, 0), (0.918, 0.750, 0), 0.050, 0.042, 0.03, 1.45),
        ball("jaw", (0.915, 0.735, 0), (0.052, 0.044, 0.068), 0.02),
    ]
    return add, [TROUGH]


def far_parts(parts):
    add = [p for p in parts[0] if not (p.bone.startswith("paw") and (p.hi - p.lo).max() < 0.20) and p is not parts[0][UNDER_JAW]]
    for name, (x, z) in PAWS.items():
        add.append(ball("paw" + name, (x + 0.02, 0.068, z), (0.150, 0.092, 0.132), 0.03))
    return add, [p for p in parts[1] if (p.hi - p.lo).max() > 0.16]


# --------------------------------------------------------------------------- the picture and its camera

PICTURE = np.asarray(Image.open(HERE / "paint/target.webp").convert("RGB")).astype(float) / 255
H, W = PICTURE.shape[:2]
# yaw, pitch, roll, look-at x and y, distance and focal length of the target picture: the sculpt's outline fitted to
# the picture's figure (overlay with `sculpt.py --overlay out.png`).
CAMERA = np.array((0.4751, 0.0845, 0.0061, 0.1486, 0.515, 2.954, 2474.4))


def project(cam, p):
    yaw, pitch, roll, cx, cy, dist, focal = cam
    cs, sn = np.cos(yaw), np.sin(yaw)
    # The camera stands ahead of the figure and to its right, looking back and slightly down.
    forward = v(-cs * np.cos(pitch), -np.sin(pitch), -sn * np.cos(pitch))
    right = unit(np.cross(forward, v(0, 1, 0)))
    up = np.cross(right, forward)
    right, up = right * np.cos(roll) + up * np.sin(roll), up * np.cos(roll) - right * np.sin(roll)
    eye = v(cx, cy, 0) - forward * dist
    q = p - eye
    depth = q @ forward
    return np.column_stack([W / 2 + focal * (q @ right) / depth, H / 2 - focal * (q @ up) / depth]), depth, eye


# (point on the sculpt, pixel of the target picture): what the camera alone does not bring together is bent here.
MARKS = [
    ((0.850, 0.974, 0.114), (826, 226)), ((1.042, 0.962, 0.027), (1000, 246)), ((1.044, 0.928, 0.0), (1040, 285)), ((0.935, 0.700, 0.0), (955, 525)), ((1.010, 0.845, 0.0), (1033, 355)),
    ((0.845, 0.835, 0.105), (880, 385)), ((0.60, 1.125, 0.175), (655, 115)), ((0.74, 1.140, 0.0), (850, 85)), ((-0.42, 0.935, 0.0), (392, 265)),
    ((-0.10, 0.92, 0.0), (520, 275)), ((0.705, 0.075, 0.268), (582, 1160)), ((0.660, 0.075, -0.268), (945, 1110)),
    ((-0.45, 0.075, 0.262), (200, 955)), ((-0.62, 0.55, 0.20), (215, 560)), ((0.36, 0.45, 0.30), (500, 790)),
]


def bend(xy):
    at = project(CAMERA, np.array([a for a, _ in MARKS]))[0]
    shift = np.array([b for _, b in MARKS], float) - at
    kernel = lambda q: np.exp(-((np.linalg.norm(q[:, None] - at[None], axis=2) / 200) ** 2))
    weight = np.linalg.solve(kernel(at) + 0.08 * np.eye(len(at)), shift)
    return xy + kernel(xy) @ weight


def cut_out():
    """The picture's figure; background pixels take the colour of the nearest fur so a slight misfit never paints sky."""
    r, b = PICTURE[..., 0], PICTURE[..., 2]
    mask = (r - b > 0.09) | (r > 0.55)
    core = binary_fill_holes(gaussian_filter(mask.astype(float), 3) > 0.8)
    index = distance_transform_edt(~core, return_distances=False, return_indices=True)
    # Take out the picture's own light: broad shade comes up to the lit fur, strands and wounds stay.
    lit = PICTURE @ [0.3, 0.55, 0.15]
    share = gaussian_filter(core.astype(float), 45) + 1e-3
    broad = gaussian_filter(np.maximum(lit, 0.16) * core, 45) / share
    flat = PICTURE * np.clip(0.50 / np.maximum(broad, 0.05), 0.85, 2.1)[..., None] ** 0.85
    return flat[tuple(index)], gaussian_filter(core.astype(float), 6)


FIGURE, INSIDE = cut_out()


@njit(cache=True)
def zbuffer(xy, depth, faces, width, height):
    out = np.full((height, width), 1e9)
    for f in range(len(faces)):
        i, j, k = faces[f]
        ax, ay, bx, by, cx, cy = xy[i, 0], xy[i, 1], xy[j, 0], xy[j, 1], xy[k, 0], xy[k, 1]
        det = (bx - ax) * (cy - ay) - (by - ay) * (cx - ax)
        if abs(det) < 1e-9:
            continue
        for y in range(max(0, int(min(ay, by, cy))), min(height, int(max(ay, by, cy)) + 2)):
            for x in range(max(0, int(min(ax, bx, cx))), min(width, int(max(ax, bx, cx)) + 2)):
                s = ((x - ax) * (cy - ay) - (y - ay) * (cx - ax)) / det
                t = ((bx - ax) * (y - ay) - (by - ay) * (x - ax)) / det
                if s < -0.02 or t < -0.02 or s + t > 1.02:
                    continue
                d = (1 - s - t) * depth[i] + s * depth[j] + t * depth[k]
                if d < out[y, x]:
                    out[y, x] = d
    return out


DEPTH = {}


def sample(colours, xy):
    return np.stack([map_coordinates(colours[..., i], [xy[:, 1], xy[:, 0]], order=1, mode="nearest") for i in range(3)], -1)


def seen(p, n):
    """The picture's colour at a surface point and how far to trust it (facing the camera and not hidden)."""
    xy, depth, eye = project(CAMERA, p)
    facing = (unit(eye - p) * n).sum(1)
    nearest = map_coordinates(DEPTH["z"], [xy[:, 1], xy[:, 0]], order=0, mode="constant", cval=1e9)
    trust = np.where((p[:, 1] < 0.62) & (p[:, 0] > 0.2), smooth(0.60, 0.85, facing), smooth(0.36, 0.68, facing)) * smooth(0.075, 0.030, depth - nearest)
    at = bend(xy)
    # Only well inside the picture's figure: beyond its outline the edge pixels would smear into stripes.
    trust *= smooth(0.80, 0.98, map_coordinates(INSIDE, [at[:, 1], at[:, 0]], order=1, mode="constant"))
    return sample(FIGURE, at), trust


# --------------------------------------------------------------------------- paint

TAN, CREAM, SHADE = v(0.77, 0.515, 0.265), v(0.86, 0.67, 0.49), v(0.52, 0.31, 0.15)
BLOOD = v(0.36, 0.03, 0.02)


def flowing(p):
    """Which way the hair lies: back over the body, down the legs; the bib and the cheek ruff hang."""
    x, y, z = p.T
    w = np.abs(z)
    side = smooth(0.80, 0.50, y)
    flow = np.column_stack([-1 + 0.80 * side, -0.12 - 0.95 * side, 0 * x])
    hang = lambda share, way: np.add(flow, (way - flow) * share[:, None], out=flow)
    hang(smooth(0.36, 0.46, x) * smooth(0.90, 0.80, y) * smooth(0.38, 0.46, y) * smooth(0.25, 0.18, w), np.column_stack([-0.25 + 0 * x, -1 + 0 * x, 0.5 * z]))
    hang(smooth(0.56, 0.64, x), np.column_stack([-1 + 0 * x, 1.2 * (y - 0.98), 0.5 * np.sign(z)]))
    hang(smooth(0.54, 0.60, x) * smooth(0.80, 0.74, x) * smooth(0.96, 0.90, y) * smooth(0.06, 0.11, w), np.column_stack([-0.75 + 0 * x, -0.75 + 0 * x, 0.35 * np.sign(z)]))
    return flow


def strands(p, n, fine=120, reach=0.045):
    """Long strands around 0: noise drawn out along the lie of the hair."""
    f = flowing(p)
    f = unit(f - n * (f * n).sum(1)[:, None])
    drawn = np.mean([noise(p + f * t, fine) for t in np.linspace(-reach, reach, 19)], 0) - 0.5
    return drawn / max(drawn.std(), 1e-6) * 0.25


def layers(p, n, long=0.12, fine=42):
    """Fur in overlapping locks: 0 where one comes out from under the last, 1 at its pointed tip."""
    # One slant for the whole coat, back and down: measured along each hair's own way the rows broke up into spots.
    return (p @ v(-0.75, -0.75, 0) / long + 1.7 * strands(p, n, fine, 0.6 * long) + 2.2 * noise(p, 5)) % 1


def coated(c, p, n, much=1.0):
    """Strands over a finished colour: sunlit tips, warm brown between them."""
    hair = 0.75 * strands(p, n, 130, 0.075) + 0.60 * strands(p, n, 62, 0.110)
    c *= (1.03 + 0.44 * much * hair)[:, None]
    mix(c, c * [0.90, 0.74, 0.55], smooth(0.05, 0.5, -hair) * 0.55 * much)
    # Long locks over one another: each tip is sunlit and throws a shade on the next one's root.
    lock_ = layers(p, n, 0.13, 38)
    c *= (0.90 + 0.22 * lock_)[:, None]
    mix(c, c * [0.72, 0.60, 0.48], smooth(0.16, 0.0, lock_) * 0.55 * much)


def grade(c):
    """The picture carries its own light and the game lights the figure again: lift shadows, keep the gold."""
    c = np.clip(c, 0, 1) ** 0.76 * [1.01, 0.985, 0.915]
    grey = (c @ [0.3, 0.55, 0.15])[:, None]
    return (grey + (c - grey) * 1.16).clip(0, 1)


def fallback(p, n):
    """Short golden fur for what the picture does not show."""
    x, y, z = p.T
    hair = lion.fur(p, n)
    c = np.tile(TAN, (len(p), 1)) * (1 + 0.40 * hair + 0.14 * (noise(p, 6) - 0.5))[:, None]
    mix(c, SHADE, smooth(0.55, 0.75, noise(p * [1, 0.7, 1], 11)) * 0.12)
    mix(c, CREAM * (0.95 + 0.4 * hair)[:, None], smooth(0.2, 0.8, -n[:, 1]) * smooth(0.3, 0.45, y) * 0.8)
    mix(c, CREAM * (1 + 0.45 * hair)[:, None], smooth(0.19, 0.12, y))
    for px, pz in PAWS.values():
        near = (np.abs(x - px) < 0.19) & (np.abs(z - pz) < 0.14) & (y < 0.12)
        mix(c, v(0.36, 0.20, 0.13), smooth(0.011, 0.002, toe_gap(p, px, pz)) * near * smooth(px, px + 0.05, x) * smooth(0.112, 0.085, y) * 0.9)
    return c


def projected(p, n, base):
    """The picture on the side it shows, mirrored onto the other side; `base` elsewhere."""
    mirror = p[:, 2] < 0
    q, m = p.copy(), n.copy()
    q[mirror, 2] *= -1
    m[mirror, 2] *= -1
    colour, trust = seen(q, m)
    # The far legs are in the picture too: take them where the near side shows them.
    own, sure = seen(p, n)
    use = sure > trust
    colour[use], trust[use] = own[use], sure[use]
    # The picture's haunch is all rim light and shade; painted fur is better there.
    trust *= 1 - 0.75 * smooth(-0.02, -0.14, p[:, 0]) * smooth(0.22, 0.32, p[:, 1])
    # The forelegs' brown shade came out as blotches.
    trust *= 1 - 0.65 * smooth(0.10, 0.20, p[:, 0]) * smooth(0.20, 0.27, p[:, 1]) * smooth(0.62, 0.50, p[:, 1])
    # So is the side of the neck, where the picture has the head's shade.
    x, y, w = p[:, 0], p[:, 1], np.abs(p[:, 2])
    trust *= 1 - 0.9 * smooth(0.28, 0.38, x) * smooth(0.66, 0.60, x) * smooth(0.10, 0.16, w) * smooth(0.60, 0.70, y)
    # Grey and mauve shade in the picture's coat turns back to gold; blood and lips keep their red.
    coaty = smooth(0.42, 0.56, colour[:, 1] / np.maximum(colour[:, 0], 1e-3)) * smooth(0.17, 0.24, p[:, 1]) * (p[:, 0] < 0.80)
    gold = (0.35 * (TAN @ [0.3, 0.55, 0.15]) + 0.65 * (colour @ [0.3, 0.55, 0.15]))[:, None] / (TAN @ [0.3, 0.55, 0.15]) * TAN * 1.12
    colour = colour + (gold - colour) * (0.75 * coaty)[:, None]
    c = base.copy()
    c += (colour - c) * trust[:, None]
    coated(c, p, n)
    return c


# Torn patches of the target picture: centre, radii. Right side (+z) and left.
WOUNDS = [
    ((0.38, 0.755, 0.26), (0.085, 0.092, 0.11)), ((0.02, 0.84, 0.20), (0.030, 0.105, 0.09)), ((0.13, 0.82, 0.22), (0.028, 0.095, 0.09)),
    ((-0.50, 0.66, 0.26), (0.085, 0.080, 0.09)), ((0.51, 0.205, 0.30), (0.072, 0.034, 0.09)), ((0.483, 0.335, 0.345), (0.060, 0.072, 0.08)),
    ((0.34, 0.74, -0.27), (0.070, 0.100, 0.09)), ((-0.10, 0.82, -0.20), (0.075, 0.075, 0.09)), ((-0.52, 0.55, -0.26), (0.055, 0.070, 0.08)),
    ((-0.43, 0.49, 0.32), (0.045, 0.055, 0.07)), ((-0.20, 0.925, 0.04), (0.060, 0.050, 0.045)),
]


def wounds(c, p):
    """Torn flesh: a dark ragged edge, wet strings of muscle, near black where it is deepest."""
    ragged = 1.3 * (noise(p, 24) - 0.5) + 0.8 * (noise(p, 75) - 0.5)
    fibre = noise(p * [1, 0.35, 1], 170)
    for centre, radii in WOUNDS:
        d = np.linalg.norm((p - v(*centre)) / radii, axis=1) + ragged
        mix(c, v(0.26, 0.07, 0.04), smooth(1.30, 1.08, d) * 0.6)
        mix(c, v(0.48, 0.028, 0.026) * (0.45 + 1.0 * fibre)[:, None], smooth(1.04, 0.99, d))
        mix(c, v(0.60, 0.10, 0.08), smooth(0.62, 0.80, fibre) * smooth(0.98, 0.85, d) * 0.55)
        mix(c, v(0.10, 0.006, 0.008), smooth(0.62, 0.34, d + 0.9 * (noise(p, 55) - 0.5)) * 0.5)


def locks(p, n):
    """Long soft hair in layers down the chest, cream with a rosy shade; it lies in shade, so it is painted light."""
    hair = 0.75 * strands(p, n, 85, 0.055) + 0.40 * strands(p, n, 45, 0.080) + 0.25 * strands(p, n, 180, 0.030)
    # In front the hair hangs straight, a little wavy, down and under the chest: drawn across z, so it never swirls.
    wavy = np.column_stack([0.10 * p[:, 0], 0.10 * p[:, 1], p[:, 2] * (1 + 0.25 * p[:, 1]) + 0.040 * noise(p, 7) + 0.010 * noise(p, 22)])
    hung = 0.60 * (noise(wavy, 120) - 0.5) + 0.35 * (noise(wavy + 3, 60) - 0.5) + 0.35 * (noise(wavy + 7, 210) - 0.5)
    hung = (hung - hung.mean()) / max(hung.std(), 1e-6) * 0.30
    hair += (hung - hair) * smooth(0.80, 0.45, np.abs(n[:, 2]))
    c = v(0.92, 0.63, 0.44) * (1.0 + 0.62 * hair)[:, None]
    mix(c, v(0.62, 0.385, 0.27), smooth(0.03, 0.42, -hair) * 0.62)
    lock_ = layers(p, n, 0.15, 34)
    c *= (0.94 + 0.12 * lock_)[:, None]
    mix(c, v(0.60, 0.36, 0.25), smooth(0.15, 0.0, lock_) * 0.22)
    return c


def bibbed(c, p, n):
    """The broad pale chest, up to the chin: its edge runs out in locks into the gold."""
    x, y, z = p.T
    front = smooth(0.0, 0.5, np.maximum(n[:, 0], -n[:, 1]))
    wide = np.abs(z) + 0.09 * (layers(p, n) - 0.5) + 0.05 * strands(p, n, 60, 0.06)
    bib = smooth(0.27, 0.42, x) * smooth(0.43, 0.50, y) * smooth(0.90, 0.78, y) * smooth(0.265, 0.185, wide) * front * smooth(0.80, 0.76, x)
    mix(c, locks(p, n), bib * 0.94 * off_leg(p))


def off_leg(p):
    """The pale chest stops at the inner side of the upper arm, which turns up to the light when she runs."""
    return 1 - smooth(0.10, 0.15, np.abs(p[:, 2])) * smooth(0.43, 0.35, p[:, 0])


def golden(c, p, n):
    """The picture's rim light on neck and cheek burns out to yellow-green in the game's sun: calm it to gold."""
    x, y, z = p.T
    here = smooth(0.45, 0.52, x) * smooth(0.84, 0.78, x) * smooth(0.74, 0.80, y) * smooth(1.04, 0.98, y) * smooth(0.06, 0.10, np.abs(z))
    r = np.maximum(c[:, 0], 1e-3)
    calm = c * (np.minimum(1, 0.76 / r) * (0.98 + 0.55 * strands(p, n, 80, 0.060)))[:, None]
    calm[:, 1] = np.minimum(calm[:, 1], 0.63 * calm[:, 0])
    c += (calm - c) * here[:, None]


def coat(p, n):
    x, y, z = p.T
    c = projected(p, n, fallback(p, n))
    hole = np.linalg.norm((np.column_stack([x, y, np.abs(z)]) - v(0.495, 0.322, 0.340)) / [0.040, 0.048, 0.050], axis=1) + 0.45 * (noise(p, 70) - 0.5)
    # The picture's own blood lands bent and blurred: fur again, `wounds` tears it anew.
    red = smooth(0.50, 0.36, c[:, 1] / np.maximum(c[:, 0], 1e-3)) * smooth(0.10, 0.16, y)
    mix(c, TAN * (1.0 + 0.6 * strands(p, n))[:, None], red)
    bibbed(c, p, n)
    pale = smooth(0.74, 0.90, c @ [0.3, 0.55, 0.15]) * smooth(0.14, 0.20, y) * (1 - smooth(0.30, 0.46, x) * smooth(0.22, 0.12, np.abs(z)))
    mix(c, TAN * (1.05 + 0.5 * lion.fur(p, n))[:, None], pale * 0.85)
    # Cream ventral coat and socks remain visible after target projection and grading.
    long = strands(p, n, 95) + 0.6 * strands(p, n, 48, 0.085)
    loose = np.abs(z) + 0.10 * long
    chest = smooth(0.24, 0.40, x) * smooth(0.28, 0.17, loose) * smooth(0.95, 0.68, y) * smooth(0.40, 0.46, y) * smooth(-0.1, 0.45, np.maximum(n[:, 0], -n[:, 1]))
    socks = smooth(0.34, 0.13, y + 0.10 * long)
    cream = v(0.93, 0.79, 0.61) * (0.98 + 0.42 * long)[:, None]
    mix(cream, v(0.68, 0.45, 0.30), smooth(0.10, 0.55, -long) * 0.35)
    mix(c, cream, socks * 0.88)
    mix(c, locks(p, n), chest * 0.95 * off_leg(p))
    # The back of the elbow turns up to the light when she runs: gold all round.
    elbow = smooth(0.37, 0.31, x) * smooth(0.05, 0.12, x) * smooth(0.34, 0.42, y) * smooth(0.66, 0.60, y) * smooth(0.08, 0.12, np.abs(z))
    mix(c, TAN * (0.95 + 0.6 * strands(p, n))[:, None], elbow * 0.9)
    mix(c, v(0.40, 0.205, 0.080) * (0.95 + 1.1 * strands(p, n))[:, None], elbow * smooth(0.45, 0.85, -n[:, 0] - 0.5 * n[:, 1]) * 0.9)
    # Shade in the fold under the shoulder's muscle.
    under = smooth(0.445, 0.475, y) * smooth(0.545, 0.500, y) * smooth(0.17, 0.24, np.abs(z)) * smooth(0.16, 0.24, x) * (1 + strands(p, n))
    mix(c, c * [0.66, 0.54, 0.44], under * 0.6)
    golden(c, p, n)
    wounds(c, p)
    mix(c, v(0.52, 0.20, 0.13), smooth(1.45, 1.15, hole) * smooth(0.85, 1.05, hole) * 0.8)
    mix(c, v(0.11, 0.006, 0.008), smooth(1.05, 0.80, hole))
    # The gash on the shoulders: dark hole, wet torn rim.
    gash = np.linalg.norm((p - v(0.385, 1.025, 0.070)) / [0.120, 0.082, 0.075], axis=1) + 0.5 * (noise(p, 55) - 0.5)
    mix(c, BLOOD, smooth(1.35, 1.05, gash) * 0.9)
    mix(c, v(0.17, 0.010, 0.012), smooth(0.98, 0.75, gash))
    # The dark tuft's core, and toes parted by shade: the far tiers wear these instead of locks.
    mix(c, v(0.26, 0.13, 0.06) * (1 + strands(p, n))[:, None], smooth(-0.99, -1.03, x))
    for px, pz in PAWS.values():
        here = (np.abs(x - px) < 0.22) & (np.abs(z - pz) < 0.16)
        mix(c, v(0.27, 0.14, 0.085), smooth(0.011, 0.002, toe_gap(p, px, pz)) * here * smooth(px, px + 0.05, x) * smooth(0.140, 0.10, y) * 0.9)
    return grade(c)


def near(prims, p):
    return np.min([prim.fn(p) for prim in prims], 0)


def face(p, n):
    x, y, z = p.T
    w = np.abs(z)
    m = np.column_stack([x, y, w])
    at = lambda c, r: np.linalg.norm((m - v(*c)) / r, axis=1)
    c = fallback(p, n)
    mix(c, v(0.74, 0.53, 0.41), smooth(0.86, 0.92, x) * smooth(1.01, 0.97, y))
    c = projected(p, n, c)
    golden(c, p, n)
    # Where the outline misses the picture its blue-grey ground came along: skin is never green or blue.
    c[:, 1:] = np.minimum(c[:, 1:], c[:, :1] * [0.84, 0.78])
    # Pale whisker pads and chin side, golden cheek.
    mix(c, v(0.90, 0.67, 0.46) * (1 + 0.40 * lion.fur(p, n, 0.9))[:, None], smooth(1.35, 0.75, at((0.965, 0.872, 0.056), [0.080, 0.056, 0.060])) * 0.65)
    for k in range(3):
        for j in range(4):
            spot = v(0.995 - 0.024 * j, 0.893 - 0.016 * k, 0.055 + 0.013 * j)
            mix(c, v(0.22, 0.10, 0.06), smooth(0.0065, 0.002, np.linalg.norm(m - spot, axis=1)) * 0.7)
    eye = at((0.848, 0.974, 0.110), [0.031, 0.025, 0.032])
    mix(c, v(0.42, 0.045, 0.045) * (0.8 + 0.5 * noise(p, 60))[:, None], smooth(2.3, 1.1, eye + 0.5 * (noise(p, 40) - 0.5)) * 0.7)
    mix(c, v(0.10, 0.012, 0.012), smooth(1.05, 0.80, eye))
    # The lid's shadow slants down to the bridge: she scowls.
    a, b = v(0.892, 0.980, 0.084), v(0.826, 0.998, 0.124)
    lid = np.linalg.norm(m - a - np.clip((m - a) @ (b - a) / ((b - a) @ (b - a)), 0, 1)[:, None] * (b - a), axis=1)
    mix(c, v(0.12, 0.025, 0.02), smooth(0.015, 0.004, lid) * 0.65)
    # A wedge: broad on top, narrow where it meets the lip.
    nose = np.linalg.norm(np.column_stack([(x - 1.022) / 0.038, (y - 0.963) / 0.028, w / (0.022 + 0.034 * smooth(0.932, 0.980, y))]), axis=1)
    mix(c, v(0.43, 0.20, 0.17) * (0.85 + 0.35 * noise(p, 150))[:, None], smooth(1.12, 0.90, nose))
    mix(c, v(0.05, 0.012, 0.012), smooth(1.3, 0.7, at((1.042, 0.961, 0.026), [0.018, 0.009, 0.012])))
    mix(c, v(0.14, 0.05, 0.035), smooth(0.006, 0.002, w) * (x > 0.96) * (y < 0.935))
    back = (at(EAR, [0.06, 0.095, 0.09]) < 1) & (y > 1.03) & (n[:, 0] < 0.15)
    c[back] = (TAN * (1 + 0.5 * lion.fur(p, n))[:, None])[back]
    ear = np.linalg.norm((m - v(EAR[0] + 0.030, EAR[1] + 0.002, EAR[2] + 0.006)) / [0.05, 0.068, 0.060], axis=1)
    front = smooth(0.0, 0.4, n[:, 0]) * (y > 0.99)
    mix(c, v(0.30, 0.13, 0.09) * (0.8 + 0.8 * noise(p * [1, 0.3, 1], 120))[:, None], smooth(1.05, 0.75, ear) * front)
    # The gape: wet red walls into a black throat, and dark lips round it.
    gape = near(GAPE, p)
    inside = smooth(0.012, 0.005, gape)
    lip = smooth(0.036, 0.024, gape) * (y < 0.868)
    mix(c, v(0.92, 0.63, 0.36) * (1 + 0.8 * strands(p, n))[:, None], smooth(0.90, 0.82, y) * smooth(0.82, 0.76, x) * 0.6)
    bibbed(c, p, n)
    mix(c, throat(p, n), smooth(0.66, 0.76, x) * smooth(0.800, 0.755, y) * 0.9)
    rim = smooth(0.35, 0.65, -n[:, 1]) * smooth(0.880, 0.866, y) * smooth(0.83, 0.86, x) * smooth(0.98, 0.94, x)
    # The upper lip's rear edge turns into the mouth.
    tuck = smooth(-0.05, 0.35, -n[:, 0]) * smooth(0.900, 0.880, y) * smooth(0.84, 0.87, x) * smooth(0.97, 0.94, x)
    mix(c, v(0.34, 0.045, 0.050), np.maximum(np.maximum(lip * (y > 0.775), rim), tuck))
    mix(c, v(0.46, 0.06, 0.06) * (0.8 + 0.5 * noise(p * [1, 1, 0.3], 110))[:, None], inside)
    mix(c, v(0.27, 0.014, 0.020), inside * smooth(0.90, 0.85, x))
    mix(c, v(0.50, 0.028, 0.042), smooth(0.090, 0.075, w) * smooth(0.87, 0.85, y) * smooth(0.755, 0.775, y) * smooth(0.1, 0.4, n[:, 0]) * smooth(0.70, 0.73, x))
    # The upper lip's front rolls over dark, never a red slab.
    mix(c, v(0.25, 0.085, 0.085) * (0.8 + 0.5 * noise(p, 70))[:, None], smooth(0.92, 0.95, x) * smooth(0.030, 0.018, gape) * smooth(0.80, 0.82, y) * smooth(-0.35, 0.05, n[:, 0]))
    # The inner side of the cheeks and lips is wet flesh too.
    inner = smooth(0.1, 0.5, -n[:, 2] * np.sign(z)) * smooth(0.10, 0.085, w) * smooth(0.885, 0.865, y) * smooth(0.755, 0.775, y) * smooth(0.74, 0.78, x)
    mix(c, v(0.52, 0.030, 0.045), inner)
    # The front edge of the cheek, seen when the mouth is wide.
    edge = smooth(0.1, 0.5, n[:, 0]) * smooth(0.105, 0.095, w) * smooth(0.875, 0.855, y) * smooth(0.750, 0.765, y) * smooth(0.77, 0.80, x) * smooth(0.90, 0.87, x)
    mix(c, v(0.50, 0.028, 0.042), edge)
    # The mouth goes back into the dark; in front its wet walls are ribbed.
    wet = np.maximum.reduce([inside, inner, edge]) * (y < 0.90)
    c *= (1 - 0.45 * wet * smooth(0.45, 0.65, noise(p * [1, 0.5, 0.5], 75)))[:, None]
    mix(c, v(0.075, 0.008, 0.012), wet * smooth(0.90, 0.80, x) * 0.9)
    return grade(c)


def chin(p, n):
    x, y, z = p.T
    base = np.tile(CREAM, (len(p), 1)) * (0.92 + 0.4 * lion.fur(p, n, 1.0))[:, None]
    c = projected(p, n, base)
    mix(c, throat(p, n), np.maximum(smooth(0.2, -0.4, n[:, 1]) * 0.6, smooth(0.885, 0.835, x) * smooth(0.765, 0.745, y)))
    mix(c, BLOOD, smooth(0.58, 0.8, noise(p * [1, 0.45, 1], 42)) * smooth(0.70, 0.75, y) * 0.8)
    mix(c, v(0.28, 0.085, 0.105) * (0.8 + 0.5 * noise(p, 60))[:, None], smooth(0.744, 0.758, y) * smooth(0.80, 0.84, x) * 0.9)
    trough = TROUGH.fn(p)
    up = smooth(-0.3, 0.2, n[:, 1])
    mix(c, v(0.27, 0.075, 0.095), smooth(0.042, 0.030, trough) * smooth(-0.6, -0.1, n[:, 1]) * smooth(0.78, 0.82, x))
    mix(c, v(0.48, 0.07, 0.08) * (0.8 + 0.5 * noise(p, 90))[:, None], np.maximum(smooth(0.011, 0.004, trough), smooth(0.80, 0.77, x) * smooth(0.075, 0.060, np.abs(z))) * up)
    return grade(c)


TONES = [(0.55, 0.30, 0.13), (0.68, 0.40, 0.17), (0.80, 0.50, 0.22), (0.90, 0.61, 0.29), (0.72, 0.52, 0.35), (0.86, 0.71, 0.55), (0.94, 0.85, 0.72), (0.30, 0.14, 0.06)]


def throat(p, n):
    """Where the jaw enters the skin under it both wear this: the cheek's gold at the sides, cream below."""
    c = v(0.93, 0.66, 0.40) * (1 + 0.8 * strands(p, n))[:, None]
    mix(c, v(0.95, 0.77, 0.57) * (1 + 0.6 * strands(p, n))[:, None], smooth(0.35, 0.95, -n[:, 1]))
    return c


def panels(size):
    """Short-hair panels for the tufts, and above them the flat swatches."""
    rows = round(size * STRIP)
    v_, u_ = np.mgrid[0:rows, 0:size]
    t = np.clip(((1 - (v_ + 0.5) / rows) / 0.8 - 0.03) / 0.94, 0, 1)
    across = (u_ + 0.5) / size * lion.HAIR
    index = np.minimum(across.astype(int), lion.HAIR - 1)
    a = np.clip((across - index - 0.06) / 0.88, 0, 1)
    spread = (a - 0.5) * (1 + 1.1 * t ** 3)
    q = np.column_stack([(spread * 14 + index * 40).ravel(), (t * 1.8).ravel(), np.full(t.size, 3.0)])
    light = 0.82 + 0.36 * noise(q, 1.0).reshape(t.shape) + 0.16 * t
    c = grade((np.array(TONES)[index] * light[..., None]).reshape(-1, 3)).reshape(*t.shape, 3)
    # gum, tongue, tooth, claw, eye, whisker, tongue tip, eye facet
    flat = np.array([(0.45, 0.05, 0.06), (0.66, 0.13, 0.13), (0.86, 0.76, 0.56), (0.24, 0.12, 0.10), (1.0, 0.12, 0.07), (0.95, 0.90, 0.80), (0.84, 0.46, 0.40), (0.66, 0.02, 0.02)])
    top = (v_ + 0.5) / rows < 0.2
    c[top] = flat[np.minimum((u_ / size * 8).astype(int), 7)][top]
    # Tongue and claw run from their deep tone to a light one across their swatch (`tone`).
    for i, deep, light in ((1, (0.34, 0.03, 0.05), (0.93, 0.50, 0.44)), (3, (0.10, 0.040, 0.034), (0.56, 0.35, 0.29)), *(((7, (0.20, 0.07, 0.055), (0.80, 0.52, 0.27)),) if size < 1000 else ())):
        t = np.clip((u_[0] / size * 8 - i - 0.1) / 0.8, 0, 1)
        here = top & (u_ / size * 8 >= i) & (u_ / size * 8 < i + 1)
        c[here] = np.broadcast_to(np.array(deep) + (np.array(light) - np.array(deep)) * t[:, None], c.shape)[here]
    return c


# --------------------------------------------------------------------------- fur, mouth, claws


def tone(i, t):
    """A place on the graded swatches: 1 tongue, 3 claw, 7 on the far tiers the cup of an ear; t from deep to light."""
    return ((i + 0.12 + 0.76 * float(np.clip(t, 0, 1))) / 8, STRIP * 0.9)


def strand(mesh, root, out, flow, length, width):
    """One pointed tuft, a ridge of two triangles; `unwrap` gives it the colour of the skin under it."""
    side = unit(np.cross(out, flow))
    points = np.array([root + side * width / 2, root + out * width * 0.25, root - side * width / 2, root + flow * length])
    tris = [t if np.cross(points[t[1]] - points[t[0]], points[t[2]] - points[t[0]]) @ out > 0 else t[::-1] for t in ((0, 1, 3), (1, 2, 3))]
    mesh.add(points, tris, "strand", "body", [out] * 4, [[swatch(6)] * 3] * 2)


def tufts(mesh):
    """Short pointed strands all over the coat, longest where the picture's outline is shaggy."""
    rng = np.random.default_rng(7)
    points, faces, mats = np.array(mesh.v), np.array(mesh.f), np.array(mesh.mat)
    faces = faces[np.isin(mats[faces[:, 0]], ("coat", "face"))]
    corner = points[faces]
    area = np.linalg.norm(np.cross(corner[:, 1] - corner[:, 0], corner[:, 2] - corner[:, 0]), axis=1) / 2
    pick = rng.choice(len(faces), 6000, p=area / area.sum())
    share = rng.dirichlet((1, 1, 1), len(pick))[..., None]
    at = (corner[pick] * share).sum(1)
    out = unit((np.array(mesh.n)[faces[pick]] * share).sum(1))
    x, y, z = at.T
    w = np.abs(z)
    flow = flowing(at)
    head = x > 0.60
    bib = (x > 0.40) & (y < 0.86) & (y > 0.40) & (w < 0.22)
    ruff = (x > 0.56) & (x < 0.76) & (y < 0.93) & (w > 0.10)
    long = np.full(len(at), 0.075)
    neck = (x > 0.18) & (x < 0.60) & (y > 0.62) & (w > 0.10) & ~bib & ~ruff
    long[bib], long[ruff], long[head & ~ruff], long[neck] = 0.095, 0.130, 0.080, 0.100
    long[y < 0.35] = 0.050
    want = np.full(len(at), 0.0)
    want[bib] = 0.45
    want[ruff] = 1.0
    want[neck] = 0.45
    want[(y > 0.90) & ~ruff | (x < -0.52) | head & ~ruff | (out[:, 0] < -0.75)] = 1.0
    ear = np.linalg.norm((np.column_stack([x, y, w]) - v(*EAR)) / [0.06, 0.10, 0.09], axis=1)
    bare = (y < 0.15) | (x > 0.80) | (x < -0.66) & (y < 0.80) | (out[:, 1] < -0.75) | (near(GAPE, at) < 0.05) | (ear < 1.25)
    bare |= np.linalg.norm((at - v(0.42, 1.03, 0.07)) / [0.23, 0.14, 0.155], axis=1) < 1
    # Hanging points along the lower edge of the chest and under the jaw read as saw teeth.
    bare |= (x > 0.25) & (y < 0.80) & (y > 0.40) & (w < 0.20) & (out[:, 1] < -0.25)
    for centre, radii in WOUNDS:
        bare |= np.linalg.norm((at - v(*centre)) / radii, axis=1) < 2.5
    bare |= np.linalg.norm((np.column_stack([x, y, w]) - v(0.848, 0.974, 0.11)) / [0.075, 0.055, 0.06], axis=1) < 1
    # The hole in the forearm, on both sides.
    bare |= np.linalg.norm((np.column_stack([x, y, w]) - v(0.495, 0.322, 0.340)) / [0.09, 0.11, 0.10], axis=1) < 1
    # Nor in the bends of the elbow and the ankle, where they would stand up.
    bare |= (x > 0.18) & (y < 0.60) & (w > 0.10)
    bare |= (x < -0.30) & (y < 0.32)
    bare |= (x > 0.05) & (x < 0.30) & (y < 0.66) & (w > 0.12)
    # A lone one below the cheek lies there like a chip.
    bare |= (x > 0.655) & (y < 0.82)
    kept = []
    for i in np.flatnonzero(~bare & (rng.random(len(at)) < want)):
        gap = 0.021 if want[i] > 0.8 else 0.034
        if all(np.linalg.norm(at[i] - at[j]) > gap for j in kept[-4000:]):
            kept.append(i)
    kept = kept[:TUFTS]
    for i in kept:
        o = out[i]
        f = unit(flow[i] + rng.uniform(-0.22, 0.22, 3) * (0.35 if ruff[i] or neck[i] else 1))
        f = unit(unit(f - o * (f @ o)) + o * (rng.uniform(0.06, 0.14) if bib[i] else rng.uniform(0.05, 0.13) if ruff[i] else rng.uniform(0.03, 0.08) if neck[i] else rng.uniform(0.07, 0.17)))
        o = unit(o - f * (o @ f))
        strand(mesh, at[i] - out[i] * 0.004, o, f, long[i] * rng.uniform(0.75, 1.25), long[i] * rng.uniform(0.22, 0.32) * (0.72 if ruff[i] else 1))
    # The dark tuft closes over the end of the tail.
    for ring, (count, back, spread, long_) in enumerate(((7, -1.02, 0.07, 0.17), (5, -1.06, 0.04, 0.19), (3, -1.09, 0.02, 0.18))):
        for i in range(count):
            a = 2 * np.pi * (i + 0.5 * ring) / count
            o = v(0.15 * np.cos(a), np.cos(a), np.sin(a))
            lock(mesh, v(back, 0.452, 0) + o * (0.036 - 0.012 * ring), unit(o), unit(v(-1, -0.30 + spread * 2 * np.cos(a), spread * 2 * np.sin(a))), long_, 0.050, 7, "tail", 2, 0.08, 0.10, -0.12)
    # Lit as one soft drop, not lock by lock.
    for i in np.flatnonzero((np.array(mesh.bone) == "tail") & (np.array(mesh.mat) == "lock")):
        mesh.n[i] = unit((mesh.v[i] - v(-1.08, 0.440, 0)) * [0.4, 1, 1])


def roof(x, z):
    """Height of the upper gums over a place in the mouth."""
    y = np.linspace(0.74, 0.90, 161)
    return y[near(GAPE, np.column_stack([np.full(161, x), y, np.full(161, z)])) < 0].max()


def mouth(mesh):
    for s in (-1, 1):
        for x, z, deep, r in ((0.988, 0.046, 0.048, 0.0115), (1.004, 0.017, 0.018, 0.0080), (0.955, 0.058, 0.026, 0.0085), (0.925, 0.060, 0.026, 0.0085)):
            gum = roof(x, z)
            peg(mesh, (x, gum + 0.014, s * z), (x + 0.003, gum - deep, s * z * 0.97), r, 2, "head", 5 if deep > 0.04 else 4, (0.004, 0, 0) if deep > 0.04 else (0, 0, 0))
        peg(mesh, (0.930, 0.768, s * 0.042), (0.934, 0.808, s * 0.043), 0.0090, 2, "jaw", 5, (0.003, 0, 0))
        for x, z in ((0.960, 0.016), (0.895, 0.052), (0.868, 0.056)):
            peg(mesh, (x, 0.770, s * z), (x + 0.001, 0.796, s * z), 0.0065, 2, "jaw", 4)
        # Whiskers.
        for y, x, rise, long in ((0.896, 0.965, 0.030, 0.12), (0.880, 0.975, 0.000, 0.135), (0.864, 0.960, -0.030, 0.115), (0.906, 0.940, 0.050, 0.10)):
            peg(mesh, (x, y, s * 0.078), (x - 0.045, y + rise - 0.015, s * (0.085 + long)), 0.0014, 5, "head", 3, (0.003, 0.0035, 0))
    # Strings of blood that start on the lip.
    for x, z, long, bone in ((0.945, 0.040, 0.070, "jaw"), (0.905, 0.066, 0.055, "jaw"), (0.940, -0.044, 0.050, "jaw"), (0.975, 0.066, 0.045, "head")):
        y = 0.762 if bone == "jaw" else 0.835
        peg(mesh, (x + 0.014, y, z * 1.10), (x + 0.018, y - long, z * 1.14), 0.0048, 7, bone, 4, (0.003, 0, 0))
    # Tongue: thick and round, a groove along it; its tip stays behind the dark lower lip.
    rings = [(0.735, 0.776, 0.040, 0.016), (0.80, 0.782, 0.045, 0.024), (0.86, 0.788, 0.047, 0.029), (0.915, 0.788, 0.046, 0.030), (0.938, 0.780, 0.038, 0.026), (0.952, 0.770, 0.026, 0.018), (0.956, 0.750, 0.018, 0.0)]
    around = np.linspace(-np.pi / 2, np.pi / 2, 9)
    points = np.array([(x, y + h * np.cos(a) * (1 - 0.26 * smooth(0.960, 0.90, x) * np.exp(-(a / 0.3) ** 2)), w * np.sin(a)) for x, y, w, h in rings for a in around])
    light = [0.05 + 0.78 * smooth(0.76, 0.95, np.array(x)) + 0.16 * np.cos(a) - 0.24 * np.exp(-(a / 0.3) ** 2) for x, *_ in rings for a in around]
    tris = [t for k in range(6) for i in range(8) for t in ((9 * k + i, 9 * k + i + 10, 9 * k + i + 1), (9 * k + i, 9 * k + i + 9, 9 * k + i + 10))]
    tris = [t if np.cross(points[t[1]] - points[t[0]], points[t[2]] - points[t[0]]) @ (points[list(t)].mean(0) - v(0.84, 0.74, 0)) > 0 else t[::-1] for t in tris]
    mesh.add(points, tris, "peg", "jaw", unit((points - v(0.84, 0.74, 0)) * [0.5, 1.6, 1]), [[tone(1, light[i]) for i in t] for t in tris])


def neck_flesh(mesh):
    """Raw flesh round a pale bone inside the neck: only a lost head uncovers it."""
    angles = np.arange(8) * np.pi / 4
    rings = [(0.43, 0.125, 0.150), (0.535, 0.090, 0.105), (0.545, 0.034, 0.036)]
    points = np.array([(x, 0.840 + h * np.sin(a), w * np.cos(a)) for x, h, w in rings for a in angles] + [(0.570, 0.840, 0)])
    tris, tints = [], []
    for i in range(8):
        j = (i + 1) % 8
        for k, tint in ((0, 0), (8, 1)):
            tris += [(k + i, k + j, k + 8 + j), (k + i, k + 8 + j, k + 8 + i)]
            tints += [tint] * 2
        tris.append((16 + i, 16 + j, 24))
        tints.append(2)
    centre = v(0.40, 0.840, 0)
    tris = [t if np.cross(points[t[1]] - points[t[0]], points[t[2]] - points[t[0]]) @ (points[list(t)].mean(0) - centre) > 0 else t[::-1] for t in tris]
    mesh.add(points, tris, "peg", "body", unit(points - centre), [[swatch(t)] * 3 for t in tints])


def elbow_flesh(mesh):
    """The same inside the elbow, carried by the upper arm: only a lost forearm uncovers it."""
    for side, s in (("L", -1), ("R", 1)):
        axis = unit(v(0.055, -0.289, s * 0.043))
        joint, a = v(0.405, 0.390, s * 0.250), unit(np.cross(axis, v(0, 0, 1)))
        b = np.cross(axis, a)
        rings = [(-0.045, 0.040), (0.015, 0.040), (0.023, 0.018)]
        around = np.arange(8) * np.pi / 4
        points = np.array([joint + axis * t + (a * np.cos(q) + b * np.sin(q)) * r for t, r in rings for q in around] + [joint + axis * 0.034])
        tris = [t for k in (0, 8) for i in range(8) for j in [(i + 1) % 8] for t in ((k + i, k + j, k + 8 + j), (k + i, k + 8 + j, k + 8 + i))]
        tris += [(16 + i, 16 + (i + 1) % 8, 24) for i in range(8)]
        centre = joint - axis * 0.05
        tris = [t if np.cross(points[t[1]] - points[t[0]], points[t[2]] - points[t[0]]) @ (points[list(t)].mean(0) - centre) > 0 else t[::-1] for t in tris]
        mesh.add(points, tris, "peg", "legF" + side, unit(points - centre), [[swatch(tint)] * 3 for tint in [0] * 16 + [1] * 16 + [2] * 8])


def fangs(mesh):
    for s in (-1, 1):
        peg(mesh, (0.975, 0.865, s * 0.052), (0.982, 0.805, s * 0.048), 0.012, 2, "head", 3)
        peg(mesh, (0.920, 0.765, s * 0.042), (0.926, 0.806, s * 0.043), 0.012, 2, "jaw", 3)


def far_ears(mesh, lod):
    """The reduction eats the ears: round cups stand in for them, their rims sunk into the skull they are found on."""
    a0, b0, c0 = np.array(mesh.v)[np.array(mesh.f)].transpose(1, 0, 2)
    wall = np.cross(b0 - a0, c0 - a0)
    sides, r = (7, 5)[lod - 1], 0.078
    for s in (-1, 1):
        start, ray, front = v(EAR[0], 0.96, 0), unit(v(0, 0.62, s)), unit(v(0.88, 0.10, s * 0.46))
        a = unit(ray - front * (ray @ front))
        b = np.cross(front, a)
        slant = wall @ ray
        far = ((a0 - start) * wall).sum(1) / np.where(np.abs(slant) < 1e-9, 1e-9, slant)
        hit = start + ray * far[:, None]
        inside = np.min([(np.cross(q - p, hit - p) * wall).sum(1) for p, q in ((a0, b0), (b0, c0), (c0, a0))], 0) >= 0
        c = start + ray * (far[inside & (slant > 0)].max() + 0.026)
        cup = np.array([c + (a * np.cos(q) + b * np.sin(q)) * r + front * 0.012 for q in np.arange(sides) * 2 * np.pi / sides] + [c - front * 0.020, c - front * (0.062, 0.034)[lod - 1]])
        for push, rim, deep in ((1, tone(7, 0.80), tone(7, 0.0)), (-1, tone(7, 1), tone(7, 0.85))):
            tris = [(i, (i + 1) % sides, sides if push > 0 else sides + 1) for i in range(sides)]
            tris = [t if np.cross(cup[t[1]] - cup[t[0]], cup[t[2]] - cup[t[0]]) @ front * push > 0 else t[::-1] for t in tris]
            mesh.add(cup, tris, "peg", "head", [unit(front * push + v(0, 0.7, 0))] * len(cup), [[deep if i >= sides else rim for i in t] for t in tris])


def claws(mesh):
    """Thick hooked claws that grow out of the toes: a lit ridge in front, the tip darkest."""
    path = ((0.124, 0.084, 0.0140), (0.150, 0.062, 0.0195), (0.161, 0.034, 0.0150), (0.155, 0.005, 0.0))
    around = np.arange(6) * np.pi / 3
    for name, (x, z) in PAWS.items():
        for (dz, dx, _), turn in zip(TOES, FAN * 0.35 * np.sign(z)):
            # Each points the way of its toe.
            toe = v(x + 0.06 + dx, 0, z + dz * PAW * np.sign(z))
            way, across = v(np.cos(turn), 0, np.sin(turn)), v(-np.sin(turn), 0, np.cos(turn))
            points, normals, light = [], [], []
            for k, (ahead, y, r) in enumerate(path[:3]):
                along = unit(v(path[k + 1][0] - ahead, path[k + 1][1] - y, 0))
                front = v(0, along[0], 0) - way * along[1]
                for a in around:
                    d = front * np.cos(a) + across * np.sin(a)
                    points.append(toe + way * (ahead - 0.06) + v(0, y, 0) + d * r * 0.88)
                    normals.append(d)
                    light.append((1.0, 0.80, 0.40)[k] * max(0.0, 0.15 + 0.85 * np.cos(a)))
            points.append(toe + way * (path[3][0] - 0.06) + v(0, path[3][1], 0))
            normals.append(v(0.4, -0.9, 0))
            light.append(0.0)
            tris = [t for k in (0, 6) for i in range(6) for j in [(i + 1) % 6] for t in ((k + i, k + j, k + 6 + j), (k + i, k + 6 + j, k + 6 + i))]
            tris += [(12 + i, 12 + (i + 1) % 6, 18) for i in range(6)]
            p, n = np.array(points), np.array(normals)
            tris = [t if np.cross(p[t[1]] - p[t[0]], p[t[2]] - p[t[0]]) @ n[list(t[:2])].sum(0) > 0 else t[::-1] for t in tris]
            mesh.add(points, tris, "peg", "paw" + name, normals, [[tone(3, light[i]) for i in t] for t in tris])


# --------------------------------------------------------------------------- assembly


def eyes(mesh, lod):
    """Small cut stones seated in the sockets: a flat table with six slanted facets, as in the picture."""
    r = (0.0265, 0.028, 0.030)[lod]
    for s in (-1, 1):
        axis = unit(v(0.66, 0.06, s * 0.75))
        a = unit(np.cross(axis, v(0, 1, 0)))
        b = np.cross(a, axis)
        c = v(0.846, 0.974, s * 0.106) + axis * (0.010, 0.022, 0.026)[lod]
        ring = lambda size, out: [c + axis * out + (a * np.cos(q) + b * np.sin(q)) * r * size for q in np.arange(6) * np.pi / 3 + np.pi / 6]
        points = [c + axis * 0.013] + ring(0.62, 0.012) + ring(1.0, 0.002)
        tris = [t for i in range(6) for j in [(i + 1) % 6] for t in ((0, 1 + i, 1 + j), (1 + i, 7 + i, 7 + j), (1 + i, 7 + j, 1 + j))]
        tints = [4, 7, 7] * 6
        if lod:
            points = [c + axis * 0.010] + ring(1.0, 0.004)
            tris, tints = [(0, 1 + i, 1 + (i + 1) % 6) for i in range(6)], [4] * 6
        p = np.array(points)
        tris = [t if np.cross(p[t[1]] - p[t[0]], p[t[2]] - p[t[0]]) @ axis > 0 else t[::-1] for t in tris]
        # The table and the facets towards the brow burn; the lower facets are plain dark red glass, so the stone reads as cut.
        middle = p[np.array(tris)].mean(1) - c
        burns = np.array([lod > 0 or tint == 4 or m[1] > 0.002 for tint, m in zip(tints, middle)])
        for rows, role in ((burns, "eye"), (~burns, "peg")):
            if rows.any():
                used, part = np.unique(np.array(tris)[rows], return_inverse=True)
                mesh.add(p[used], part.reshape(-1, 3), role, "head", unit(p - c + axis * 0.02)[used], [[swatch(tint)] * 3 for tint in np.array(tints)[rows]])


def charts(mesh, size):
    """The atlas goes to what the game's camera sees: little for the gullet, the belly and the inner legs."""
    points, faces, mats = np.array(mesh.v), np.array(mesh.f), np.array(mesh.mat)
    free = np.array([u is None for u in mesh.uv])
    uv = np.zeros((len(faces), 3, 2))
    for i in np.flatnonzero(~free):
        uv[i] = mesh.uv[i]
    kind, centre = mats[faces[:, 0]], points[faces].mean(1)
    normal = unit(np.array(mesh.n)[faces].mean(1))
    dark = (kind == "face") & (near(GAPE, centre) < 0.004) | (kind == "chin") & (TROUGH.fn(centre) < 0.004)
    low = (kind == "coat") & (normal[:, 1] < -0.55) & ~((centre[:, 0] > 0.40) & (centre[:, 1] > 0.45))
    fore = (kind == "coat") & ~low & (centre[:, 0] > 0.20)
    groups = [(free & dark, 0.75), (free & low, 0.55), (free & fore, 1.12), (free & (kind == "coat") & ~low & ~fore, 0.95), (free & (kind == "face") & ~dark, 1.9), (free & (kind == "chin") & ~dark, 1.5)]
    groups = [g for g in groups if g[0].any()]
    at = xatlas.Atlas()
    for rows, gain in groups:
        used, tris = np.unique(faces[rows], return_inverse=True)
        at.add_mesh((points[used] * gain).astype(np.float32), tris.reshape(-1, 3).astype(np.uint32))
    chart, pack = xatlas.ChartOptions(), xatlas.PackOptions()
    chart.max_iterations, chart.max_cost = 2, 8
    pack.resolution, pack.padding, pack.bruteForce = size, 3, True
    at.generate(chart, pack)
    assert at.atlas_count == 1, at.atlas_count
    print("charts", at.chart_count, "atlas used", round(at.utilization, 2))
    for k, (rows, _) in enumerate(groups):
        _, tris, place = at[k]
        uv[rows] = place[tris] * [1, 1 - STRIP] + [0, STRIP]
    return uv


LION_UNWRAP = lion.unwrap


def unwrap(mesh, size):
    """Every strand wears a piece of the fur under its root: it breaks the outline without a patch of its own."""
    uv = charts(mesh, size) if size > 1000 else LION_UNWRAP(mesh, size)
    faces, points, mats = np.array(mesh.f), np.array(mesh.v), np.array(mesh.mat)
    tuft = np.flatnonzero(mats[faces[:, 0]] == "strand")
    skin = np.flatnonzero(np.isin(mats[faces[:, 0]], ("coat", "face")))
    if len(tuft):
        # A shrunken patch of the fur under the root, so a strand is streaked like the coat round it.
        near = cKDTree(points[faces[skin]].mean(1)).query(points[faces[tuft]].mean(1))[1]
        patch = uv[skin][near]
        uv[tuft] = patch + (patch.mean(1, keepdims=True) - patch) * 0.1
        # And it is lit as the skin is, not as a shard of its own.
        normals = np.array(mesh.n)
        body_points = np.unique(faces[skin])
        verts = np.unique(faces[tuft])
        under = body_points[cKDTree(points[body_points]).query(points[verts])[1]]
        for at, source in zip(verts, under):
            mesh.n[at] = normals[source]
    return uv


LION_WEIGHTS = lion.weights


def soften(mesh, names, index, value, body_count, here):
    """Even the bones out along the skin of one place, so it bends round instead of to a peak."""
    _, weld = np.unique(np.array(mesh.v)[:body_count].round(5), axis=0, return_inverse=True)
    weld = weld.ravel()
    f = np.array(mesh.f)
    f = weld[f[(f < body_count).all(1)]]
    edges = np.concatenate([f[:, [0, 1]], f[:, [1, 2]], f[:, [2, 0]]])
    edges = np.concatenate([edges, edges[:, ::-1]])
    table = np.zeros((body_count, len(names)))
    np.add.at(table, (np.arange(body_count)[:, None], index[:body_count]), value[:body_count])
    t, free = np.zeros((weld.max() + 1, len(names))), np.zeros(weld.max() + 1, bool)
    t[weld], free[weld] = table, here
    degree = np.maximum(np.bincount(edges[:, 0], minlength=len(t)), 1)[:, None]
    for _ in range(4):
        mean = np.zeros_like(t)
        np.add.at(mean, edges[:, 0], t[edges[:, 1]])
        t[free] = (0.4 * t + 0.6 * mean / degree)[free]
    on = np.flatnonzero(here)
    index[on] = np.argsort(-t[weld[on]], axis=1)[:, :3]
    value[on] = np.take_along_axis(t[weld[on]], index[on], 1)
    value[on] /= value[on].sum(1, keepdims=True)


def weights(mesh, names, body_count):
    """The short tufts move with the skin under them, so no leg or neck leaves them behind."""
    index, value = LION_WEIGHTS(mesh, names, body_count)
    points, mats = np.array(mesh.v), np.array(mesh.mat)
    # The corners of the mouth stretch with the jaw.
    x, y = points[:body_count, 0], points[:body_count, 1]
    # ... only there: the upper lip further forward stays with the skull, and the skin under the jaw goes all the way with it.
    pull = 0.8 * smooth(0.855, 0.775, y) * smooth(0.735, 0.79, x) * smooth(0.890, 0.850, x) * (y > 0.60)
    if body_count > 1000:
        pull = np.maximum(pull, smooth(0.68, 0.80, x) * smooth(0.79, 0.765, y) * (y > 0.60))
    held = np.flatnonzero(pull > 0.02)
    index[held], value[held] = [names.index("jaw"), names.index("head")], np.column_stack([pull, 1 - pull])[held]
    # The hind paw turns far against the shin: spread the bend over the whole ankle, so its front creases and never folds.
    for side, s in (("L", -1), ("R", 1)):
        hock, knee = v(-0.593, 0.101), v(-0.383, 0.367)
        rise = (points[:body_count, :2] - hock) @ unit(knee - hock)
        on = (x < -0.33) & (y < 0.36) & (points[:body_count, 2] * s > 0) & (rise < 0.27)
        share = np.maximum(smooth(0.26, 0.0, rise), smooth(0.20, 0.11, y))[on]
        index[:body_count][on] = [names.index("paw" + "B" + side), names.index("shin" + side)]
        value[:body_count][on] = np.column_stack([share, 1 - share])
    index, value = np.pad(index, ((0, 0), (0, 1))), np.pad(value, ((0, 0), (0, 1)))
    # The front elbow bends over a long stretch of the leg, so its inside never creases to an edge. Behind the
    # shoulder the skin stays with the ribs: carried along, it stood up as a second corner over the folded elbow.
    for side, s in (("L", -1), ("R", 1)):
        upper, lower = names.index("legF" + side), names.index("foreArm" + side)
        pair = [upper, lower]
        on = np.flatnonzero((np.isin(index[:body_count], pair) | (value[:body_count] < 0.02)).all(1))
        # The point of the elbow, behind the joint, goes with the forearm: left on the upper arm it stood up as a peak.
        share = smooth(0.48, 0.26, points[on, 1] - 0.35 * np.clip(0.35 - points[on, 0], 0, 0.14))
        index[on, :2], value[on] = pair, np.column_stack([1 - share, share, 0 * share])
        x, y, z = points[:body_count].T
        behind = 0.336 + (0.671 - y) * 0.187 - x
        web = 0.60 * smooth(0.02, 0.15, behind) * smooth(0.42, 0.62, y)
        limb = (value[:body_count] * np.isin(index[:body_count], [*pair, names.index("arm" + side)])).sum(1)
        fore = (value[:body_count] * (index[:body_count] == lower)).sum(1)
        on = np.flatnonzero((web > 0.01) & (limb > 0.02) & (z * s > 0.05))
        share = np.column_stack([limb * web, limb * (1 - web) - fore * (1 - web), fore * (1 - web)])[on]
        share[:, 0] += (1 - limb)[on]
        index[on], value[on] = [names.index("torso"), upper, lower], share / share.sum(1, keepdims=True)
        if body_count > 1000:
            soften(mesh, names, index, value, body_count, np.linalg.norm((points[:body_count] - v(0.25, 0.47, s * 0.22)) / [0.15, 0.17, 0.20], axis=1) < 1)
        # The wrist bends over the whole heel of the paw, which else steps out behind it.
        paw_ = names.index("pawF" + side)
        wrist, elbow = v({"L": 0.508, "R": 0.570}[side], 0.148), v(0.390, 0.382)
        rise = (points[:body_count, :2] - wrist) @ unit(elbow - wrist)
        on = (x > 0.30) & (y < 0.30) & (z * s > 0.12) & (rise < 0.13)
        share = np.maximum(smooth(0.12, -0.05, rise), smooth(0.13, 0.05, y))[on]
        index[:body_count][on], value[:body_count][on] = [paw_, lower, lower], np.column_stack([share, 1 - share, 0 * share])
    tuft = np.flatnonzero(mats == "strand")
    skin = np.flatnonzero(np.isin(mats[:body_count], ("coat", "face")))
    under = skin[cKDTree(points[skin]).query(points[tuft])[1]]
    index[tuft], value[tuft] = index[under], value[under]
    # Long chest hair catches light where the bare skin under it would face the ground.
    x, y, z = points.T
    hair = smooth(0.24, 0.40, x) * smooth(0.94, 0.80, y) * smooth(0.36, 0.48, y) * smooth(0.24, 0.12, np.abs(z)) * smooth(0.84, 0.76, x)
    hair *= np.isin(mats, ("coat", "face", "chin", "strand"))
    mesh.n = list(unit(np.array(mesh.n) + hair[:, None] * [0.40, 0.95, 0]))
    # The point of the elbow is the top edge of the folded leg when she runs: lit from the side, it wears no pale rim.
    edge = smooth(1.0, 0.45, np.linalg.norm((np.column_stack([x, y, np.abs(z)]) - v(0.235, 0.47, 0.22)) / [0.12, 0.16, 0.17], axis=1))
    mesh.n = list(unit(np.array(mesh.n) + np.column_stack([0 * x, 0 * x, 1.3 * np.sign(z) * edge * np.isin(mats, ("coat", "strand"))])))
    # The head is fitted to the picture about its hinge, after the paint has landed.
    held = (value * np.isin(index, [names.index("head"), names.index("jaw")])).sum(1, keepdims=True)
    # Short, deep and square: the bridge runs level to a high nose, the lips hang broad and full.
    skull = (value * (index == names.index("head"))).sum(1)
    front = smooth(0.84, 0.97, points[:, 0]) * skull
    level = front * (1 - 0.9 * smooth(0.97, 1.04, points[:, 0]))
    high, wide = points[:, 1].copy(), np.abs(points[:, 2])
    lips = smooth(0.945, 0.885, high)
    points[:, 1] -= front * (0.010 * smooth(0.93, 0.975, high) + 0.010 * smooth(0.90, 0.85, high) - 0.012 * smooth(0.045, 0.10, wide) * smooth(0.90, 0.85, high))
    points[:, 2] *= 1 + smooth(0.86, 0.94, points[:, 0]) * skull * (0.02 + 0.20 * lips)
    points[:, 0] -= front * 0.034 * smooth(0.030, 0.095, wide) * (0.5 + 0.5 * lips)
    points[:, 0] -= MUZZLE * np.maximum(points[:, 0] - 0.845, 0) * held[:, 0]
    mesh.v = list(points + (points - HINGE) * (HEAD - 1) * held)
    return index, value


def eased(points, faces, normals):
    """The fold between the cheek and the jaw is lit as one soft surface: a single point in it shone like a chip."""
    edges = np.concatenate([faces[:, [0, 1]], faces[:, [1, 2]], faces[:, [2, 0]]])
    edges = np.concatenate([edges, edges[:, ::-1]])
    x, y, z = points.T
    here = (smooth(0.62, 0.68, x) * smooth(0.86, 0.80, y) * smooth(0.04, 0.07, np.abs(z)) * (near(GAPE, points) > 0.03))[:, None]
    for _ in range(6):
        mean = np.zeros_like(normals)
        np.add.at(mean, edges[:, 0], normals[edges[:, 1]])
        normals = unit(normals + (unit(mean) - normals) * here * 0.7)
    return normals


def build(lod):
    mesh = lion.Mesh()
    near = body()
    parts = far_parts(near) if lod else near
    if lod == 1:
        parts = [p for p in parts[0] if not getattr(p, "ear", False)], parts[1]
    for part, count, bone, shape in ((parts, lion.BODY[lod], "body", "coat"), (lower_jaw(), lion.JAW[lod], "jaw", "chin")):
        fine = lion.surface(part, (0.022 if lod else 0.0075) if bone == "body" else 0.006)
        focus = NEAR_FOCUS if not lod else [((0.86, 0.93, 0), 0.22, (1.7, 2.4)[lod - 1])] + lion.FOCUS[3:]
        if lod == 2:
            focus = [*focus, ((-0.82, 0.60, 0), 0.20, TAIL_GAIN)]
        points, faces = lion.reduce(*fine, count, focus)
        faces = lion.outward(points, faces)[1]
        if lod == 2 and bone == "jaw":
            # The reduction leaves one splinter of a jaw: give the farthest tier a solid wedge.
            points, faces = wedge((0.68, 0.790, 0.088), (0.950, 0.762, 0.060), 0.062)
        normals = lion.facets(points, faces) if lod == 2 else lion.gradient(points, part)
        if lod == 1 and bone == "body":
            # Its one point in the gash took the light of the hollow's wall, edge-on to the view: a grey patch like a hole.
            torn = part[1][-1].fn(points) < 0.035
            normals[torn] = lion.facets(points, faces)[torn]
        if bone == "body":
            if not lod:
                normals = eased(points, faces, normals)
            c = points[faces].mean(1)
            skin = (c[:, 0] > 0.655) & (c[:, 1] > 0.70) | (np.linalg.norm((np.abs(c) - v(*EAR)) / [0.06, 0.095, 0.085], axis=1) < 1)
            for rows, name in ((~skin, "coat"), (skin, "face")):
                used, tris = np.unique(faces[rows], return_inverse=True)
                mesh.add(points[used], tris.reshape(-1, 3), name, "body", normals[used])
            skinned = len(mesh.v)
        else:
            mesh.add(points, faces, shape, bone, normals)
    if not lod:
        # What the picture's camera sees of the sculpt itself decides where its colours may land.
        xy, depth, _ = project(CAMERA, np.array(mesh.v))
        DEPTH["z"] = zbuffer(xy, depth, np.array(mesh.f), W, H)
        DEPTH["xy"] = xy
    eyes(mesh, lod)
    if lod:
        far_ears(mesh, lod)
    if lod == 1:
        fangs(mesh)
    if not lod:
        mouth(mesh)
        neck_flesh(mesh)
        elbow_flesh(mesh)
        claws(mesh)
        before = len(mesh.f)
        tufts(mesh)
        print("tufts", len(mesh.f) - before)
    print("lod", lod, "triangles", len(mesh.f))
    return mesh, skinned


def wedge(back, tip, deep):
    (x0, y0, w0), (x1, y1, w1) = back, tip
    p = np.array([(x, y + h, s * w) for x, y, w, h0 in ((x0, y0, w0, deep), (x1, y1, w1, deep * 0.7)) for h, s in ((0.014, -1), (0.014, 1), (-h0, 1), (-h0, -1))])
    quads = ((0, 1, 2, 3), (4, 7, 6, 5), (0, 4, 5, 1), (1, 5, 6, 2), (2, 6, 7, 3), (3, 7, 4, 0))
    tris = [t for a, b, c, d in quads for t in ((a, b, c), (a, c, d))]
    centre = p.mean(0)
    tris = [t if np.cross(p[t[1]] - p[t[0]], p[t[2]] - p[t[0]]) @ (p[list(t)].mean(0) - centre) > 0 else t[::-1] for t in tris]
    return p, np.array(tris)


def overlay(path):
    """The sculpt's outline over the picture, for fitting."""
    mesh, _ = build(0)
    xy, depth, _ = project(CAMERA, np.array(mesh.v))
    cover = zbuffer(xy, depth, np.array(mesh.f), W, H) < 1e8
    out = PICTURE.copy()
    edge = cover ^ (gaussian_filter(cover.astype(float), 2) > 0.85)
    out[cover] = out[cover] * 0.55 + np.array([0.1, 0.9, 0.9]) * 0.45
    out[edge] = [1, 1, 1]
    Image.fromarray((out * 255).astype(np.uint8)).resize((W // 2, H // 2)).save(path)


LION_PAINTED = lion.painted


def painted(mesh, uv, size, source):
    image, found = LION_PAINTED(mesh, uv, size, source)
    if source is None:
        # The far tiers average their colours: leave the claw beds out, or whole paws turn dark.
        dark = (found["p"][:, 1] < 0.13) & (found["c"] @ [0.3, 0.55, 0.15] < 0.42)
        # Fur and wet flesh averaged to a grey patch in the corner of the mouth: only the flesh counts there.
        dark |= (near(GAPE, found["p"]) < 0.022) & (found["p"][:, 1] < 0.88) & (found["c"][:, 1] > 0.42 * found["c"][:, 0])
        found = {key: value[~dark] for key, value in found.items()}
        # The gash is a flat place there: painted as dark as the near tier's hollow it only mirrored the grey sky.
        gash = np.linalg.norm((found["p"] - v(0.385, 1.025, 0.070)) / [0.120, 0.095, 0.080], axis=1)
        wet = lion.grade(v(0.50, 0.030, 0.028) * (0.45 + 1.0 * noise(found["p"] * [1, 0.35, 1], 110))[:, None])
        mix(found["c"], wet, smooth(1.05, 0.80, gash) * smooth(0.30, 0.20, found["c"][:, 0]))
    return image, found


lion.painted = painted
lion.unwrap, lion.weights = unwrap, weights
lion.body, lion.lower_jaw, lion.build, lion.coat, lion.face, lion.chin, lion.panels = body, lower_jaw, build, coat, face, chin, panels
lion.in_mane = lambda p: np.zeros(len(p), bool)

if __name__ == "__main__":
    if sys.argv[1] == "--overlay":
        overlay(sys.argv[2])
    else:
        lion.main(*sys.argv[1:])
