"""The boot shaft follows the shin, so a bent ankle never pulls it out of the trouser leg."""

import numpy as np


def reweight(nearest, weights, names, points, faces, rgb, config):
    height = points[:, 1]
    for side in "LR":
        foot, shin = names.index("foot" + side), names.index("shin" + side)
        rows = np.flatnonzero((nearest[:, 0] == foot) & (height > 0.066))
        share = np.clip((height[rows] - 0.066) / 0.036, 0, 1)
        nearest[rows] = [foot, shin, shin]
        weights[rows] = np.column_stack([1 - share, share, np.zeros(len(rows))])
    return nearest, weights
