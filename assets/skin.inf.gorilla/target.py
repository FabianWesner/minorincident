"""The target picture as a paint source: a camera fitted to matching points of picture and sculpt, a gentle warp per
body part for what the sculpt places differently, and a swatch of its fur for every side the picture does not show.

The gorilla is painted from its right side; callers mirror the left one onto it.
"""

from pathlib import Path

import numpy as np
from PIL import Image, ImageFilter
from scipy.interpolate import RBFInterpolator
from scipy.ndimage import binary_erosion, distance_transform_edt, gaussian_filter, map_coordinates
from scipy.optimize import least_squares

PICTURE = Path(__file__).resolve().parent / "paint/target.webp"
CALM = PICTURE.with_name("calm.webp")
# The drawn coat repeats after this many texels, at this many per metre.
TILE_LONG, TILE_WIDE, TILE_SCALE = 1024, 512, 480.0
# Point on the sculpt -> picture pixel. Head points are given before the head is enlarged.
CENTRE = [647, 607]
MARKS = {
    "head": [
        ((0.655, 1.366, 0.095), (690, 371)), ((0.655, 1.366, -0.095), (803, 372)), ((0.695, 1.448, 0.118), (655, 318)),
        ((0.720, 1.408, 0.0), (768, 335)), ((0.695, 1.448, -0.118), (822, 320)), ((0.745, 1.300, 0.046), (772, 400)),
        ((0.762, 1.315, 0.0), (794, 392)), ((0.752, 1.185, 0.0), (790, 468)), ((0.705, 1.170, 0.120), (690, 478)),
        ((0.640, 1.075, 0.165), (650, 540)), ((0.732, 0.938, 0.0), (775, 608)), ((0.684, 0.946, 0.125), (678, 598)),
        ((0.705, 1.170, -0.120), (832, 468)), ((0.684, 0.946, -0.125), (825, 598)), ((0.680, 0.893, 0.0), (745, 640)),
        ((0.375, 1.385, 0.262), (487, 380)), ((0.450, 0.950, 0.200), (570, 610)), ((0.570, 1.640, 0.0), (735, 180)),
        ((0.380, 1.850, 0.0), (622, 88)), ((0.220, 1.900, 0.0), (540, 100)), ((0.600, 1.280, 0.190), (620, 440)),
        ((0.500, 1.500, 0.225), (580, 285)), ((0.640, 1.530, 0.0), (775, 262)), ((0.40, 1.20, 0.250), (520, 480)),
        ((0.625, 0.740, 0.0), (752, 712)), ((0.595, 0.750, 0.070), (683, 712)),
    ],
    "arm": [
        ((-0.16, 1.610, 0.12), (330, 190)), ((-0.02, 1.440, 0.52), (230, 300)), ((0.200, 1.250, 0.52), (390, 420)),
        ((-0.12, 1.200, 0.66), (172, 430)), ((-0.05, 0.950, 0.72), (190, 590)), ((0.120, 1.000, 0.72), (300, 560)),
        ((0.260, 0.880, 0.56), (450, 590)), ((0.020, 0.680, 0.74), (262, 760)), ((0.300, 0.780, 0.52), (490, 640)),
    ],
    "fore": [
        ((0.020, 0.680, 0.74), (275, 760)), ((0.300, 0.780, 0.52), (500, 662)), ((0.420, 0.620, 0.66), (560, 730)),
        ((0.620, 0.440, 0.66), (690, 840)), ((0.590, 0.440, 0.45), (745, 800)), ((0.340, 0.300, 0.88), (400, 960)),
        ((0.560, 0.360, 0.86), (520, 900)), ((0.300, 0.560, 0.84), (350, 820)),
        ((0.880, 0.090, 0.520), (838, 965)), ((0.930, 0.090, 0.645), (775, 1030)), ((0.920, 0.090, 0.775), (670, 1060)),
        ((0.860, 0.090, 0.900), (570, 1080)), ((0.800, 0.300, 0.520), (775, 860)), ((0.840, 0.300, 0.645), (700, 900)),
        ((0.830, 0.300, 0.775), (610, 940)), ((0.770, 0.300, 0.900), (515, 990)),
    ],
    # The other forearm, seen from its front and inner side; mirrored onto this one.
    "far": [
        ((0.420, 0.620, -0.66), (1000, 520)), ((0.620, 0.440, -0.66), (1010, 680)), ((0.350, 0.560, -0.44), (880, 600)),
        ((0.300, 0.560, -0.88), (1125, 640)), ((0.590, 0.360, -0.46), (905, 760)), ((0.560, 0.360, -0.86), (1150, 740)),
        ((0.880, 0.090, -0.520), (960, 900)), ((0.930, 0.090, -0.645), (1038, 890)), ((0.920, 0.090, -0.775), (1120, 885)),
        ((0.860, 0.090, -0.900), (1182, 870)), ((0.800, 0.300, -0.520), (965, 790)), ((0.840, 0.300, -0.645), (1030, 790)),
        ((0.830, 0.300, -0.775), (1105, 790)), ((0.770, 0.300, -0.900), (1160, 800)), ((0.660, 0.090, -0.420), (892, 880)),
    ],
    "leg": [
        ((-0.110, 0.050, 0.495), (120, 985)), ((-0.080, 0.050, 0.460), (160, 995)), ((-0.070, 0.050, 0.400), (207, 998)),
        ((-0.075, 0.050, 0.340), (255, 992)), ((-0.100, 0.050, 0.265), (314, 975)), ((-0.420, 0.250, 0.490), (145, 870)),
        ((-0.300, 0.440, 0.540), (150, 760)), ((-0.380, 0.700, 0.460), (150, 660)), ((-0.200, 0.440, 0.330), (260, 780)),
        ((-0.330, 0.240, 0.280), (300, 880)),
    ],
}

# The healthy gorilla: its picture paints the head, its limbs only place the camera.
CALM_MARKS = {
    "head": [
        ((0.655, 1.366, 0.092), (673, 441)), ((0.655, 1.366, -0.092), (803, 434)), ((0.690, 1.445, 0.105), (668, 392)),
        ((0.722, 1.405, 0.0), (764, 412)), ((0.690, 1.445, -0.105), (812, 385)), ((0.752, 1.302, 0.046), (745, 498)),
        ((0.752, 1.302, -0.046), (803, 494)), ((0.765, 1.330, 0.0), (778, 472)), ((0.752, 1.200, 0.0), (792, 580)),
        ((0.660, 1.240, 0.150), (643, 543)), ((0.665, 1.080, 0.0), (752, 648)), ((0.600, 1.080, 0.105), (660, 632)),
        ((0.375, 1.385, 0.262), (487, 398)), ((0.420, 1.120, 0.200), (505, 575)), ((0.570, 1.640, 0.0), (752, 250)),
        ((0.380, 1.850, 0.0), (632, 95)), ((0.220, 1.900, 0.0), (538, 105)), ((0.500, 1.500, 0.225), (585, 345)),
        ((0.690, 1.230, -0.130), (829, 545)),
    ],
    "fore": [
        ((0.930, 0.090, 0.690), (470, 1190)), ((0.900, 0.090, 0.500), (592, 1140)), ((0.840, 0.090, 0.900), (345, 1200)),
        ((0.930, 0.090, -0.690), (930, 1115)), ((0.900, 0.090, -0.900), (1060, 1105)),
        ((-0.080, 0.050, 0.460), (125, 1090)), ((-0.075, 0.050, 0.340), (205, 1100)),
    ],
}


def look(params, p):
    """Pixel and depth of points for a camera (yaw, pitch, roll, position, focal length)."""
    yaw, pitch, roll, x, y, z, focal = params
    cy, sy, cp, sp, cr, sr = np.cos(yaw), np.sin(yaw), np.cos(pitch), np.sin(pitch), np.cos(roll), np.sin(roll)
    right, forward = np.array([sy, 0, -cy]), np.array([-cy * cp, -sp, -sy * cp])
    up = np.cross(right, forward)
    right, up = right * cr + up * sr, up * cr - right * sr
    q = np.asarray(p) - [x, y, z]
    depth = np.maximum(q @ forward, 0.2)
    return np.column_stack([CENTRE[0] + focal * (q @ right) / depth, CENTRE[1] - focal * (q @ up) / depth]), depth


class Target:
    def __init__(self, enlarged, healthy=False):
        self.calm, marks = healthy, CALM_MARKS if healthy else MARKS
        CENTRE[:] = (590, 667) if healthy else (647, 607)
        self.points = {k: np.array([enlarged(np.array(p), "head") if k == "head" else p for p, _ in rows], float) for k, rows in marks.items()}
        self.pixels = {k: np.array([q for _, q in rows], float) for k, rows in marks.items()}
        points, pixels = np.concatenate(list(self.points.values())), np.concatenate(list(self.pixels.values()))
        aim = lambda c: (look(c, points)[0] - pixels).ravel() / 30
        yaw = 0.75
        start = [yaw, 0.15, 0.0, 0.3 + 4 * np.cos(yaw), 1.4, 4 * np.sin(yaw), 2100]
        low, high = [0, -0.2, -0.3, -9, 0, -9, 1200], [1.6, 0.7, 0.3, 9, 5, 9, 2600]
        fit = least_squares(aim, start, bounds=(low, high), loss="soft_l1", x_scale=[0.1, 0.1, 0.1, 1, 1, 1, 500])
        self.camera = fit.x
        print("target camera", fit.x.round(3), "median gap px", np.median(np.linalg.norm(look(fit.x, points)[0] - pixels, axis=1)).round(1))
        self.warp = {}
        for k in marks:
            at = look(self.camera, self.points[k])[0]
            self.warp[k] = RBFInterpolator(at, self.pixels[k] - at, kernel="thin_plate_spline", smoothing=60, degree=1)
        rgb = np.asarray(Image.open(CALM if healthy else PICTURE).convert("RGB").filter(ImageFilter.UnsharpMask(9, 90, 0))).astype(np.float64)
        # The backdrop is slate blue; everything on the animal is warmer. Carry the coat a little past its outline.
        figure = binary_erosion(rgb[..., 0] > rgb[..., 2] - 4, iterations=4)
        near = distance_transform_edt(~figure, return_distances=False, return_indices=True)
        self.outside = distance_transform_edt(~figure)
        rgb = rgb[tuple(near)]
        # The orange backlight belongs to the picture's own lamp: keep its hair, cool its colour.
        r, g, b = rgb[..., 0], rgb[..., 1], rgb[..., 2]
        lamp = np.clip((r - 125) / 90, 0, 1) * np.clip((g - b * 1.12) / 24, 0, 1)
        bone = np.zeros_like(lamp)
        if healthy:
            bone[360:660, 450:835] = 1  # its bare face
        else:
            bone[470:600, 670:835] = 1
        lamp = gaussian_filter(lamp * (1 - bone), 1.0)[..., None]
        light = rgb @ [0.3, 0.55, 0.15]
        self.rgb = rgb * (1 - lamp) + lamp * (np.array([1.12, 0.72, 0.66]) * (46 + 0.42 * light[..., None]))
        # Broad tones without the hair of the picture: on limbs its hair would smear, so there it only tints the drawn coat.
        self.broad = np.stack([gaussian_filter(self.rgb[..., i], 11) for i in range(3)], -1)
        self.tile = self.fur()

    def sample(self, part, p):
        """Colour of points of one part, its broad tone, and how far off the animal the picture would be read (0 when on it)."""
        at = self.pixel(part, p)
        grid = [at[:, 1].clip(0, self.rgb.shape[0] - 1), at[:, 0].clip(0, self.rgb.shape[1] - 1)]
        read = lambda image: np.stack([map_coordinates(image[..., i], grid, order=1) for i in range(3)], 1)
        return read(self.rgb), read(self.broad), map_coordinates(self.outside, grid, order=1)

    def pixel(self, part, p):
        at = look(self.camera, p)[0]
        at = at + self.warp[part](at)
        if part == "head" and not self.calm:
            # The near half of the face paints both: its bridge must not reach the far eye.
            low, high = np.clip((at[:, 1] - 345) / 10, 0, 1), np.clip((398 - at[:, 1]) / 8, 0, 1)
            over = np.maximum(at[:, 0] - 772, 0) * np.minimum(low, high)
            at[:, 0] -= over * 0.85
        return at

    def away(self, p):
        """Unit vectors from points to the camera."""
        d = self.camera[3:6] - p
        return d / np.linalg.norm(d, axis=1, keepdims=True)

    def fur(self):
        """A seamless coat of overlapping tapered locks, dark at the root and frayed at the tip, in the picture's fur tones."""
        rng = np.random.default_rng(11)
        light = np.full((TILE_LONG, TILE_WIDE), 0.24)
        starts = np.sort(rng.uniform(0, TILE_LONG, 1500))[::-1]  # hair from above lies over the roots below it
        for top in starts:
            length, half = rng.uniform(62, 120), rng.uniform(8, 17)
            left, bend, gain = rng.uniform(0, TILE_WIDE), rng.uniform(-22, 22), rng.uniform(0.78, 1.18)
            rows, cols = np.arange(int(length)), np.arange(-int(half + abs(bend)) - 2, int(half + abs(bend)) + 3)
            along, across = np.meshgrid(rows / length, cols, indexing="ij")
            width = half * np.minimum(1, 0.55 + along * 2.4) * np.clip(1 - along, 0, 1) ** 0.62
            t = (across - bend * along**2) / np.maximum(width, 0.6)
            strand = np.interp(t * 0.5 + 0.5, np.linspace(0, 1, 15), gaussian_filter(rng.uniform(0, 1, 15), 0.45))
            tone = gain * (0.24 + 0.80 * along**0.75) * (0.52 + 0.95 * strand) * (1 - 0.30 * np.abs(t) ** 2)
            cover = np.clip((1.0 - np.abs(t)) * width / 1.6, 0, 1) * np.clip((1.06 - along - 0.45 * strand * along) * 14, 0, 1)
            at = np.ix_((rows + int(top)) % TILE_LONG, (cols + int(left)) % TILE_WIDE)
            light[at] += (tone - light[at]) * cover
        patch = np.concatenate([self.rgb[y0:y1, x0:x1].reshape(-1, 3) for x0, y0, x1, y1 in (((290, 480, 430, 600), (260, 640, 430, 740)) if self.calm else ((300, 470, 440, 610), (505, 420, 600, 560)))])
        order = patch @ [0.30, 0.59, 0.11]
        steps = np.linspace(3, 97, 24)
        levels = np.percentile(order, steps)
        tones = np.stack([patch[np.abs(order - level) < 4].mean(0) for level in levels])
        rank = np.searchsorted(np.sort(light[::4, ::4].ravel()), light.ravel()) / light[::4, ::4].size * 100
        return np.stack([np.interp(rank, steps, tones[:, i]) for i in range(3)], 1).reshape(*light.shape, 3)

    def coat(self, u, w):
        """Fur at metres `u` across and `w` along the hair."""
        grid = [w * TILE_SCALE % TILE_LONG, u * TILE_SCALE % TILE_WIDE]
        return np.stack([map_coordinates(self.tile[..., i], grid, order=1, mode="grid-wrap") for i in range(3)], 1)
