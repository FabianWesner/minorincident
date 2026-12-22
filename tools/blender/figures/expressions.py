"""Paint the calm and frightened faces into adjacent panels of one skin map."""

import numpy as np


def surface_pixels(texture, triangles, uv, band=None):
    # Project each facial triangle into atlas space. Work in bind coordinates
    # so a line carries across UV seams and follows the original head motion.
    height, width = texture.shape[:2]
    chin, brow = band or (0, 1)
    pixels = uv * [width, -height] + [0, height]
    for tri, tex in zip(triangles, pixels):
        if band and (tri[:, 0].max() < 0.045 or tri[:, 1].min() > brow or tri[:, 1].max() < chin):
            continue
        lo = np.maximum(0, np.floor(tex.min(0)).astype(int))
        hi = np.minimum([width, height], np.ceil(tex.max(0)).astype(int))
        edges = tex[1:] - tex[0]
        if abs(np.linalg.det(edges)) < 1e-6:
            continue
        row, col = np.mgrid[lo[1] : hi[1], lo[0] : hi[0]]
        w = (np.stack([col, row], -1) + 0.5 - tex[0]) @ np.linalg.inv(edges)
        inside = (w.min(-1) >= 0) & (w.sum(-1) <= 1)
        pos = tri[0] + w[inside] @ (tri[1:] - tri[0])
        yield row[inside], col[inside], pos


def expression_map(texture, triangles, uv, band, features=(), skin_tint=None):
    height, width = texture.shape[:2]
    chin, brow = band
    coords = np.zeros((height, width, 2), dtype=np.float32)
    coverage = np.zeros((height, width), dtype=bool)
    for row, col, pos in surface_pixels(texture, triangles, uv, band):
        x, y, z = pos.T
        keep = (x > 0.048) & (abs(z) < 0.075) & (y > chin) & (y < brow)
        ix = row[keep], col[keep]
        coords[ix] = np.stack([z[keep], (y[keep] - chin) / (brow - chin)], -1)
        coverage[ix] = True
    if not coverage.any():
        raise ValueError("No visible face in the chosen band")
    rows, cols = coverage.nonzero()
    z, y = coords[coverage].T
    u = abs(z) / 0.075
    light = texture[coverage].mean(-1)
    fade = np.clip(np.minimum.reduce([1 - u, y, 1 - y]) * 9, 0, 1)[:, None]
    skin = np.array(skin_tint or (1.0, 0.74, 0.54)) * (0.72 + 0.42 * light[:, None])
    ink = [0.108, 0.047, 0.035]

    def panel(fear):
        # An authored face already carries the calm look; only fear is painted over it.
        if not fear and "painted" in features:
            return texture.copy()
        paint = skin.copy()
        eye = ((u - 0.47) / 0.264) ** 2 + ((y - 0.59) / (0.202 if fear else 0.166)) ** 2
        paint[eye < 1.24] = ink
        paint[eye < 1] = [1, 0.98, 0.91]
        iris = ((u - 0.43) / (0.1 if fear else 0.15)) ** 2 + ((y - 0.6) / 0.15) ** 2
        paint[iris < 1] = ink
        paint[((u - 0.38) / 0.054) ** 2 + ((y - 0.655) / 0.044) ** 2 < 1] = 1
        arc = 0.92 - 0.2 * u if fear else 0.826 - 0.72 * (u - 0.45) ** 2
        paint[(abs(y - arc) < 0.034) & (abs(u - 0.47) < 0.27)] = ink
        if "glasses" in features:
            rim = np.hypot((u - 0.47) / 0.36, (y - 0.59) / 0.22)
            paint[(abs(rim - 1) < 0.105) | ((u < 0.13) & (abs(y - 0.6) < 0.02))] = ink
        if "beard" in features:
            paint[y < 0.12 + 0.37 * u**2] = [0.23, 0.116, 0.061]
        if "moustache" in features or "beard" in features:
            whiskers = (u < 0.52) & (abs(y - 0.353 + 0.31 * u**2) < 0.047)
            paint[whiskers] = [0.96, 0.91, 0.82] if "moustache" in features else ink
        if fear:
            mouth = (u / 0.215) ** 2 + ((y - 0.224) / 0.155) ** 2 < 1
        else:
            mouth = (u < 0.31) & (abs(y - 0.205 - 1.12 * u**2) < 0.037)
        paint[mouth] = [0.25, 0.044, 0.04]
        result = texture.copy()
        result[rows, cols] += fade * (paint - result[rows, cols])
        return np.clip(result, 0, 1)

    return np.concatenate([panel(False), panel(True)], axis=1)
