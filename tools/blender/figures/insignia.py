"""Repaint cloth patches in model space before encoding each crowd atlas."""

import numpy as np
from expressions import surface_pixels

# Block embroidery stays legible at the coarse mip levels.
GLYPHS = {
    "G": (14, 17, 16, 23, 17, 17, 14),
    "R": (30, 17, 17, 30, 20, 18, 17),
    "I": (31, 4, 4, 4, 4, 4, 31),
    "L": (16, 16, 16, 16, 16, 16, 31),
    "M": (17, 27, 31, 21, 17, 17, 17),
    "E": (31, 16, 16, 30, 16, 16, 31),
    "A": (14, 17, 17, 31, 17, 17, 17),
    "T": (31, 4, 4, 4, 4, 4, 4),
    "8": (14, 17, 17, 14, 17, 17, 14),
    "6": (14, 16, 16, 30, 17, 17, 14),
    "2": (14, 17, 1, 2, 4, 8, 31),
    "3": (30, 1, 1, 14, 1, 1, 30),
}


def embroider(
    texture, triangles, uv, word, center, width, height, back=False, min_depth=0.03
):
    side = -1 if back else 1
    glyphs = np.array([GLYPHS[c] for c in word])
    length = len(word) * 6 - 1
    dark = np.array([0.49, 0.045, 0.036])
    light = np.array([1.0, 0.91, 0.78])
    background, thread = (light, dark) if word == "MEAT" else (dark, light)
    if word == "GRILL":
        background = np.array([0.14, 0.1, 0.12])
    for row, col, pos in surface_pixels(texture, triangles, uv):
        depth, y, lateral = pos.T
        u = 0.5 - side * lateral / width
        v = 0.5 + (center - y) / height
        patch = (
            (depth * side > min_depth) & (abs(u - 0.5) < 0.57) & (abs(v - 0.5) < 0.66)
        )
        if not patch.any():
            continue
        if not word:
            texture[row[patch], col[patch]] = background
            continue
        x = np.floor(u[patch] * length).astype(int)
        y = np.floor(v[patch] * 7).astype(int)
        inside = (x >= 0) & (x < length) & (y >= 0) & (y < 7)
        stroke = glyphs[(x // 6).clip(0, len(word) - 1), y.clip(0, 6)]
        ink = inside & ((stroke & (16 >> (x % 6))) != 0)
        texture[row[patch], col[patch]] = np.where(ink[:, None], thread, background)
