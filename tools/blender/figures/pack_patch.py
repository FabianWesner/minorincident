"""Backpack applique in the rest coordinates of the courier scan."""

import numpy as np
from expressions import surface_pixels


def finish(texture, triangles, uv, swatches, trousers):
    for row, col, position in surface_pixels(texture, triangles, uv, None):
        x, y, z = position.T
        color = texture[row, col]
        # Recover warm olive cloth between the jacket and sneakers.
        if trousers and y.size and y.max() > 0.102 and y.min() < 0.47:
            cloth = (y > 0.102) & (y < 0.47) & (abs(z) < 0.165)
            color[cloth] = np.clip(
                color[cloth] * [1.32, 1.32, 1.16] + [0.073, 0.064, 0.04], 0, 1
            )
        u, v = z / 0.044, (y - 0.593) / 0.04
        flap = (x < -0.15) & (abs(u) < 1)
        ears = (abs(u) > 0.27) & (v > 0.16) & (v < 1.36 - 3 * abs(abs(u) - 0.69))
        mask = flap & (ears | (u * u + (v / 0.77) ** 2 < 1))
        color[mask] = [0.98, 0.48, 0.12]
        color[mask & ((v < -0.15) | (abs(u) < 0.13))] = [1, 0.93, 0.81]
        eyes = (abs(u) - 0.43) ** 2 + (v - 0.09) ** 2 < 0.018
        nose = u * u + (v + 0.22) ** 2 < 0.023
        color[mask & (eyes | nose)] = [0.14, 0.075, 0.05]
        texture[row, col] = color
    strip = round(texture.shape[0] / 49)
    paint = np.empty_like(texture[:strip])
    for band, code in zip(np.array_split(paint, len(swatches), axis=1), swatches):
        band[:] = np.array(list(bytes.fromhex(code))) / 255
    uv[:, :, 1] = 0.02 + uv[:, :, 1] * 0.98
    return np.concatenate([texture, paint])


def fit_grip(points, indices, weights, rest):
    """Align the fingertips with the same knuckles that animate the live grasp."""
    bones = list(rest)
    for side in "LR":
        hand = "hand" + side
        rows = np.flatnonzero(indices[:, 0] == bones.index(hand))
        if not len(rows):
            continue
        palm = rest[hand]
        delta = points[rows] - palm
        depth = -delta[:, 1]
        reach = depth.max()
        if reach < 0.06:
            continue
        along = np.clip(depth / reach, 0, 1)
        # Match the authored reach, tapering out before the wrist seam.
        delta[:, 1] += along * (reach - 0.116)
        delta[:, 2] -= along * np.median(delta[along > 0.65, 2])
        delta[:, 0] -= along * np.median(delta[along > 0.65, 0])
        points[rows] = palm + delta
        digits = ["index", "middle", "little"]
        lateral = [rest[name + side][0] for name in digits]
        for row, point in zip(rows, delta):
            bend = np.clip((-point[1] - 0.043) / 0.025, 0, 1)
            if not bend:
                continue
            finger = digits[np.argmin(np.abs(lateral - points[row, 0]))]
            tip = finger + "Tip" + side
            curl = np.clip((palm[1] + point[1] - rest[tip][1]) / 0.026 + 0.5, 0, 1)
            indices[row] = [
                bones.index(hand),
                bones.index(finger + side),
                bones.index(tip),
            ]
            weights[row] = [1 - bend, bend * curl, bend * (1 - curl)]
