"""Lays a patch of mesh out flat without any fold: points move until no face is flipped or standing on edge, however the patch arrives.
The mean of the neighbours cannot promise that (a slit mouth pulled round a tall opening folds at its corners); an energy that grows without bound
towards an empty face can. Regularised as in "Foldover-free maps in 50 lines of code" (Garanzha et al. 2021), solved with L-BFGS, numpy only."""
import numpy as np


def corners_of(faces):
    """every corner of every face as (point, next, previous)"""
    return np.array([(f[i], f[(i + 1) % len(f)], f[i - 1]) for f in faces for i in range(len(f))])


def areas(P, T): e, g = P[T[:, 1]] - P[T[:, 0]], P[T[:, 2]] - P[T[:, 0]]; return e[:, 0] * g[:, 1] - e[:, 1] * g[:, 0]


def flat(P, T, size, move, goal, pull, area=.3, rounds=30, steps=40):
    """P (n, 2) start; T corners, counter-clockwise when right; size (corners,) wanted area of a corner's square; move: points that may move;
    goal, pull (n,): every point is drawn to its goal with this strength, in the unit of its faces. -> points, corners still flipped"""
    P = P.copy(); at = np.full(len(P), -1); at[move] = np.arange(len(move)); use = (at[T] >= 0).any(1); T, s = T[use], size[use]
    w = np.bincount(T.ravel(), np.repeat(s, 3), len(P)) / np.maximum(np.bincount(T.ravel(), minlength=len(P)), 1); hold = (pull / np.maximum(w, 1e-12))[move][:, None]; n = len(move)
    def value(x, eps):
        Q = P.copy(); Q[move] = x; a = Q[T[:, 0]]; e, g = Q[T[:, 1]] - a, Q[T[:, 2]] - a; d = (e[:, 0] * g[:, 1] - e[:, 1] * g[:, 0]) / s; t = ((e * e).sum(1) + (g * g).sum(1)) / s; r = np.sqrt(d * d + eps * eps); c = .5 * (d + r); c = np.maximum(c, 1e-14); dc = .5 * (1 + d / r)
        E = (t / 2 + area * (d * d + 1) / 2) / c; kt = 1 / (2 * c * s); kd = (area * d - E * dc) / c / s; ge = 2 * kt[:, None] * e + kd[:, None] * np.stack([g[:, 1], -g[:, 0]], 1); gg = 2 * kt[:, None] * g + kd[:, None] * np.stack([-e[:, 1], e[:, 0]], 1); G = np.zeros_like(P)
        for i in (0, 1): G[:, i] = np.bincount(T[:, 1], ge[:, i], len(P)) + np.bincount(T[:, 2], gg[:, i], len(P)) - np.bincount(T[:, 0], ge[:, i] + gg[:, i], len(P))
        o = x - goal[move]; return E.sum() + (hold * o * o).sum(), G[move] + 2 * hold * o, d.min()
    x = P[move]; low = areas(P, T) / s; eps = np.sqrt(1e-6 + .04 * min(low.min(), 0) ** 2) if low.min() < .02 else 1e-3
    for k in range(rounds):
        E, G, m = value(x, eps); S, Y = [], []; E0 = E
        for _ in range(steps):
            q = G.copy(); A = []
            for u, y in reversed(list(zip(S, Y))): a = (u * q).sum() / (u * y).sum(); A.append(a); q -= a * y
            q *= (S[-1] * Y[-1]).sum() / (Y[-1] ** 2).sum() if S else .1 * np.sqrt(np.median(s)) / max(np.abs(G).max(), 1e-12)
            for (u, y), a in zip(zip(S, Y), reversed(A)): q += u * (a - (y * q).sum() / (u * y).sum())
            if (q * G).sum() <= 0: q = G * 1e-3 * np.sqrt(np.median(s)) / max(np.abs(G).max(), 1e-12); S, Y = [], []
            h = 1.; slope = (q * G).sum()
            while h > 1e-8:
                z = x - h * q; E1, G1, m1 = value(z, eps)
                if E1 < E - 1e-4 * h * slope: break
                h *= .5
            else: break
            u, y = z - x, G1 - G; x, G, m = z, G1, m1; done = E - E1 < 1e-7 * E; E = E1
            if (u * y).sum() > 1e-16: S.append(u); Y.append(y); S, Y = S[-12:], Y[-12:]
            if done: break
        if m > 0 and (E0 - E) < 1e-4 * E: break
        eps = max(eps * .6, 1e-4) if m > 0 else np.sqrt(1e-8 + .04 * m * m) if .2 * abs(m) < eps else eps * .8
    P[move] = x; return P, int((areas(P, T) <= 0).sum())
