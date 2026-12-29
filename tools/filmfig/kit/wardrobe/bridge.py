"""a strap round the trunk goes on over a gap in the clothes, as between shirt and sleeve on top of the shoulder, instead of falling in and coming back"""
import numpy as np


def bridge(P, N, c, ax, reach=5, deep=.9):
    """closed ring of points P with normals N in a plane (normal ax) round c: a point that lies further in than `deep` of the straight line between two others within `reach` steps fell into a gap; it and its neighbours, which were smoothed with it, are laid on the line between the good ones on both sides"""
    n = len(P); ax = np.asarray(ax, float) / np.linalg.norm(ax); u = np.cross(ax, (0, 1, 0)); u /= np.linalg.norm(u); w = np.cross(ax, u); q = np.stack([(P - c) @ u, (P - c) @ w], 1); r = np.linalg.norm(q, axis=1); bad = np.zeros(n, bool)
    for i in range(n):
        d = q[i] / max(r[i], 1e-9)
        for a in range(1, reach + 1):
            for b in range(1, reach + 1):
                A, B = q[(i - a) % n], q[(i + b) % n]; e = B - A; k = d[0] * e[1] - d[1] * e[0]
                if abs(k) > 1e-9 and r[i] < deep * (A[0] * e[1] - A[1] * e[0]) / k: bad[i] = True
    if not bad.any(): return P, N
    bad = bad | np.roll(bad, 1) | np.roll(bad, -1); good = np.flatnonzero(~bad)
    if len(good) < n // 2: return P, N
    t = np.arange(n); g = np.r_[good - n, good, good + n]; f = lambda X: np.stack([np.interp(t, g, np.tile(X[good, k], 3)) for k in range(3)], 1); N = f(N); return f(P), N / np.linalg.norm(N, axis=1, keepdims=True)
