"""Small painting tools for sculpt.py: texel lookup, value noise and colour mixing."""

import numpy as np
from numba import njit


@njit(cache=True)
def raster(tri, size):
    """Face and barycentric weights of every texel, with a small bleed over the chart edges."""
    face = np.full((size, size), -1, np.int32)
    bary = np.zeros((size, size, 3))
    for i in range(len(tri)):
        a, b, c = tri[i]
        det = (b[0] - a[0]) * (c[1] - a[1]) - (b[1] - a[1]) * (c[0] - a[0])
        if abs(det) < 1e-12:
            continue
        x0, x1 = max(0, int(min(a[0], b[0], c[0]) - 1)), min(size - 1, int(max(a[0], b[0], c[0]) + 1))
        y0, y1 = max(0, int(min(a[1], b[1], c[1]) - 1)), min(size - 1, int(max(a[1], b[1], c[1]) + 1))
        for y in range(y0, y1 + 1):
            for x in range(x0, x1 + 1):
                px, py = x + 0.5, y + 0.5
                s = ((px - a[0]) * (c[1] - a[1]) - (py - a[1]) * (c[0] - a[0])) / det
                t = ((b[0] - a[0]) * (py - a[1]) - (b[1] - a[1]) * (px - a[0])) / det
                if min(s, t, 1 - s - t) < -0.02:
                    continue
                face[y, x] = i
                bary[y, x, 0], bary[y, x, 1], bary[y, x, 2] = 1 - s - t, s, t
    return face, bary


@njit(cache=True)
def hash3(x, y, z):
    h = (x * 374761393 + y * 668265263 + z * 2147483647) & 0xFFFFFFFF
    h = ((h ^ (h >> 13)) * 1274126177) & 0xFFFFFFFF
    return ((h ^ (h >> 16)) & 0xFFFF) / 65535.0


@njit(cache=True)
def noise(p, freq):
    """Smooth value noise in 0..1."""
    out = np.empty(len(p))
    for i in range(len(p)):
        x, y, z = p[i, 0] * freq + 1000, p[i, 1] * freq + 1000, p[i, 2] * freq + 1000
        ix, iy, iz = int(x), int(y), int(z)
        fx, fy, fz = x - ix, y - iy, z - iz
        fx, fy, fz = fx * fx * (3 - 2 * fx), fy * fy * (3 - 2 * fy), fz * fz * (3 - 2 * fz)
        total = 0.0
        for dx in range(2):
            for dy in range(2):
                for dz in range(2):
                    w = (fx if dx else 1 - fx) * (fy if dy else 1 - fy) * (fz if dz else 1 - fz)
                    total += w * hash3(ix + dx, iy + dy, iz + dz)
        out[i] = total
    return out


def mix(colour, target, amount):
    colour += (np.asarray(target, float) - colour) * np.clip(amount, 0, 1)[:, None]


def smooth(a, b, x):
    t = np.clip((x - a) / (b - a), 0, 1)
    return t * t * (3 - 2 * t)


@njit(cache=True)
def seen_from(tri, size, shown):
    """Adds to `shown` the pixels each triangle shows (x, y in pixels, z towards the viewer; backs are not drawn)."""
    depth, face = np.full((size, size), -1e9), np.full((size, size), -1, np.int32)
    for i in range(len(tri)):
        a, b, c = tri[i]
        det = (b[0] - a[0]) * (c[1] - a[1]) - (b[1] - a[1]) * (c[0] - a[0])
        if det <= 1e-9:
            continue
        for y in range(max(0, int(min(a[1], b[1], c[1]))), min(size - 1, int(max(a[1], b[1], c[1]))) + 1):
            for x in range(max(0, int(min(a[0], b[0], c[0]))), min(size - 1, int(max(a[0], b[0], c[0]))) + 1):
                px, py = x + 0.5, y + 0.5
                s = ((px - a[0]) * (c[1] - a[1]) - (py - a[1]) * (c[0] - a[0])) / det
                t = ((b[0] - a[0]) * (py - a[1]) - (b[1] - a[1]) * (px - a[0])) / det
                if min(s, t, 1 - s - t) < 0:
                    continue
                z = a[2] + s * (b[2] - a[2]) + t * (c[2] - a[2])
                if z > depth[y, x]:
                    depth[y, x], face[y, x] = z, i
    for i in face.ravel():
        if i >= 0:
            shown[i] += 1
