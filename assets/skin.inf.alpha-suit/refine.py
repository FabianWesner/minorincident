"""The scan fuses his chin to the collar. Cut that bridge and set a neck behind it."""

import numpy as np

SIDES = 8


def grow(points, faces, uv, rgb, config):
    """A short neck column inside the collar, coloured from the cheek."""
    if len(faces) < 2000:
        return points, faces, uv, rgb
    turn = np.arange(SIDES) * 2 * np.pi / SIDES
    rings = [
        np.column_stack([x + radius * np.cos(turn), np.full(SIDES, h), radius * np.sin(turn)])
        for x, h, radius in ((0.025, 0.53, 0.08), (0.035, 0.625, 0.068), (0.05, 0.71, 0.072))
    ]
    red, green, blue = rgb.T
    skin = np.flatnonzero((red > 0.45) & (red > green * 1.15) & (green > blue) & (green > 0.3))
    cheek = skin[np.argmin(np.linalg.norm(points[skin] - (0.15, 0.71, 0.07), axis=1))]
    loop = np.flatnonzero((faces == cheek).any(axis=1))[0]
    # One cheek triangle, repeated round the neck, keeps its mottling.
    swatch = uv[loop]
    base = len(points)
    new = []
    for j in range(len(rings) - 1):
        for i in range(SIDES):
            a, b = base + j * SIDES + i, base + j * SIDES + (i + 1) % SIDES
            # Checked in the workbench: this order faces outward.
            new += [(a, b, b + SIDES), (a, b + SIDES, a + SIDES)]
    return (
        np.vstack([points, *rings]),
        np.vstack([faces, new]),
        np.vstack([uv, np.tile(swatch, (len(new), 1, 1))]),
        np.vstack([rgb, np.tile(rgb[cheek] * 0.7, (len(rings) * SIDES, 1))]),
    )


def weld(nearest, weights, names, points, faces, config):
    """True for faces to drop: in front of the neck, one corner on the head and another on the chest."""
    if len(faces) < 2000:
        return np.zeros(len(faces), bool)
    share = (weights * np.array([n == "head" for n in names])[nearest]).sum(1)
    corner = share[faces]
    centre = points[faces].mean(1)
    front = (centre[:, 0] > 0.08) & (centre[:, 1] < config["neck"] + 0.02) & (np.abs(centre[:, 2]) < 0.06)
    return front & (corner.max(1) > 0.6) & (corner.min(1) < 0.4)
