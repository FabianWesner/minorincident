"""Bake clothing dyes and wound dressings in the unposed scan coordinates."""

import numpy as np
from scipy.ndimage import distance_transform_edt
from expressions import surface_pixels


def dress(texture, triangles, uv, *, wrap=None, polo=None, trousers=None, skin=None):
    points = np.full(texture.shape, np.nan, dtype=np.float32)
    for row, col, position in surface_pixels(texture, triangles, uv):
        points[row, col] = position
    valid = np.isfinite(points[:, :, 0])
    _, y, z = points[valid].T
    rgb = texture[valid]
    r, g, b = rgb.T.copy()
    light = rgb.mean(axis=1)
    if polo:
        cloth = (y > 0.39) & (y < 0.735) & (b > r) & (g > r)
        rgb[cloth] = np.clip(light[cloth, None] * 2.4, 0, 1.15) * polo
    if trousers:
        cloth = (y > 0.105) & (y < 0.415) & (abs(z) < 0.15)
        rgb[cloth] = light[cloth, None] * 1.55 * np.array(trousers)
    if skin:
        exposed = ((y > 0.72) | ((abs(z) > 0.17) & (y < 0.56))) & (r > g * 1.12) & (g > b)
        rgb[exposed] = light[exposed, None] * 1.65 * np.array(skin)
    if wrap:
        side, low, high, tint = wrap
        arm = z * (-1 if side == "L" else 1)
        along = y - 0.42 * (arm - 0.17)
        band = (arm > 0.136) & (along > low) & (along < high)
        seams = np.mod(along[band] * 78, 1) < 0.14
        shading = 0.67 + light[band] * 0.47 - 0.18 * seams
        rgb[band] = shading[:, None] * tint
    result = texture.copy()
    result[valid] = np.clip(rgb, 0, 1)
    nearest = distance_transform_edt(~valid, return_distances=False, return_indices=True)
    return result[tuple(nearest)]
