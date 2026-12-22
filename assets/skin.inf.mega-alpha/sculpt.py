"""Shaping shared by the three Mega bodies: round shoulder caps, an even vest hem and sleeves that rise without a flap."""

import numpy as np
from scipy.sparse import coo_matrix


def neighbours(count, faces):
    edges = np.concatenate([faces[:, [0, 1]], faces[:, [1, 2]], faces[:, [2, 0]]])
    edges = np.concatenate([edges, edges[:, ::-1]])
    graph = coo_matrix((np.ones(len(edges)), edges.T), shape=(count, count)).tocsr()
    graph.data[:] = 1
    return graph, np.maximum(1, np.asarray(graph.sum(axis=1)))


def step(value, low, high):
    t = ((value - low) / (high - low)).clip(0, 1)
    return t * t * (3 - 2 * t)


def distant(points):
    """The far silhouette has no vertices to spare for either pass."""
    return len(points) < 250


def passes(points, count):
    """A coarse mesh reaches as far across the body in fewer steps."""
    return max(1, round(count * min(1, (len(points) / 3000) ** 0.5)))


def reshape(points, faces, rgb, config):
    if distant(points):
        return points
    graph, degree = neighbours(len(points), faces)
    x, y, side = points[:, 0], points[:, 1], np.abs(points[:, 2])
    cap = step(side, 0.17, 0.22) * step(y, 0.56, 0.61) * step(y, 0.8, 0.77)
    hem = step(x, 0.02, 0.06) * step(side, 0.07, 0.09) * step(side, 0.27, 0.24)
    hem = hem * step(y, 0.415, 0.43) * step(y, 0.5, 0.48)
    for share, rounds in ((cap, 8), (hem, 5)):
        for turn in range(passes(points, rounds)):
            # Shrink, then swell by a little more: rounds the facets and keeps the bulk.
            for pull in (0.5, -0.52):
                points = points + (graph @ points / degree - points) * pull * share[:, None]
    return points


def reweight(nearest, weights, names, points, faces, rgb, config):
    if distant(points):
        return nearest, weights
    rows = np.arange(len(points))[:, None]
    full = np.zeros((len(points), len(names)))
    full[rows, nearest] = weights
    red, green, blue = rgb.T
    # The vest is cut away at the armholes: most of it stays on the ribs when an arm rises.
    vest = (red > 0.45) & (red > green * 1.35) & (green > blue * 1.2) & (red - blue > 0.3)
    limb = [i for i, n in enumerate(names) if n.startswith(("arm", "foreArm"))]
    kept = full.sum(axis=1)
    y = points[:, 1]
    full[np.ix_(vest, limb)] *= 0.45
    # Its hem hangs beside the forearms but never follows them, nor the shins.
    trunk = full[:, [names.index("torso"), names.index("hip")]].sum(axis=1)
    hem = (vest | (trunk > 0.25)) & (y > 0.4)
    full[np.ix_(hem, limb)] *= step(y[hem], 0.46, 0.53)[:, None]
    full[np.ix_(hem, [names.index("shinL"), names.index("shinR")])] = 0
    full[:, names.index("torso")] += kept - full.sum(axis=1)
    graph, degree = neighbours(len(points), faces)
    rigid = full[:, [i for i, n in enumerate(names) if n.startswith(("hand", "head", "foot"))]].sum(axis=1)
    share = 0.7 * step(y, 0.44, 0.49) * step(y, 0.84, 0.76) * (1 - step(rigid, 0.2, 0.5))
    for turn in range(passes(points, 30)):
        full += (graph @ full / degree - full) * share[:, None]
    nearest = np.argsort(-full, axis=1)[:, :3]
    weights = full[rows, nearest]
    weights[weights < 0.025] = 0
    return nearest, weights / weights.sum(axis=1, keepdims=True)

