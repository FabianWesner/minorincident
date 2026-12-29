"""Reshaping of the base body to a design.

Three tools:
  sections()  a limb or the torso follows measured cross sections of the design sheet exactly
  arm()       two bones plus hand, with radius profile
  relax()     bi-Laplacian solve: few hard points (loops, silhouette) -> a smooth surface through them,
              with a per-vertex share of the original detail
"""
import numpy as np


def lerp(x, xs, ys):
    """np.interp for unsorted-direction tables and vector values."""
    xs, ys = np.asarray(xs, float), np.asarray(ys, float)
    if xs[0] > xs[-1]: xs, ys = xs[::-1], ys[::-1]
    if ys.ndim == 1: return np.interp(x, xs, ys)
    return np.stack([np.interp(x, xs, ys[:, k]) for k in range(ys.shape[1])], -1)


def smooth_lerp(x, xs, ys):
    """Monotone cubic (PCHIP) through the table: no kinks at the measured levels."""
    xs, ys = np.asarray(xs, float), np.asarray(ys, float)
    if xs[0] > xs[-1]: xs, ys = xs[::-1], ys[::-1]
    if ys.ndim == 1: return smooth_lerp(x, xs, ys[:, None])[..., 0]
    h = np.diff(xs)[:, None]; d = np.diff(ys, axis=0) / h
    m = np.zeros_like(ys); m[0], m[-1] = d[0], d[-1]
    if len(xs) > 2:
        w1, w2 = 2 * h[1:] + h[:-1], h[1:] + 2 * h[:-1]
        with np.errstate(divide='ignore', invalid='ignore'):
            mm = (w1 + w2) / (w1 / d[:-1] + w2 / d[1:])
        m[1:-1] = np.where(d[:-1] * d[1:] > 0, mm, 0)
    x = np.clip(np.asarray(x, float), xs[0], xs[-1])
    i = np.clip(np.searchsorted(xs, x) - 1, 0, len(xs) - 2)
    t = ((x - xs[i]) / h[i, 0])[..., None]; H = h[i]
    return ((1 + 2 * t) * (1 - t) ** 2 * ys[i] + t * (1 - t) ** 2 * H * m[i]
            + t * t * (3 - 2 * t) * ys[i + 1] + t * t * (t - 1) * H * m[i + 1])


def measure_sections(p, zs, band):
    """cx, cy, hx, hy of the point cloud p around each height."""
    out = []
    for z in zs:
        b = band
        while True:
            q = p[np.abs(p[:, 2] - z) < b]
            if len(q) > 7: break
            b *= 1.5
        lo, hi = q.min(0), q.max(0)
        out.append([(lo[0] + hi[0]) / 2, (lo[1] + hi[1]) / 2, (hi[0] - lo[0]) / 2, (hi[1] - lo[1]) / 2])
    out = np.array(out)
    for _ in range(3): out[1:-1] = out[1:-1] * .5 + (out[:-2] + out[2:]) * .25     # vertex rows are not level: remove the ripple
    return out


def sections(p, src_pts, zmap, target, band=.012, symmetric=False):
    """Map points p. zmap: [(z_source, z_target)...]; target: rows (z_target, x0, x1, yfront, yback).
    The source sections are measured on src_pts and replaced by the target ones."""
    zs = np.linspace(src_pts[:, 2].min(), src_pts[:, 2].max(), 40)
    S = measure_sections(src_pts, zs, band)
    if symmetric: S[:, 0] = 0
    s = smooth_lerp(p[:, 2], zs, S)
    zm = np.array(zmap, float)
    zt = smooth_lerp(p[:, 2], zm[:, 0], zm[:, 1])
    lo, hi = zm[:, 0].min(), zm[:, 0].max()      # outside the table: continue with the end slope
    for e, a, b in ((lo, *sorted(zm.tolist())[:2]), (hi, *sorted(zm.tolist())[-1:-3:-1])):
        out = p[:, 2] < e if e == lo else p[:, 2] > e
        zt = np.where(out, a[1] + (p[:, 2] - a[0]) * (b[1] - a[1]) / (b[0] - a[0]), zt)
    T = np.array(target, float)
    t = smooth_lerp(zt, T[:, 0], T[:, 1:])
    cx, hx = (t[:, 0] + t[:, 1]) / 2, np.abs(t[:, 1] - t[:, 0]) / 2
    cy, hy = (t[:, 2] + t[:, 3]) / 2, np.abs(t[:, 3] - t[:, 2]) / 2
    return np.stack([cx + (p[:, 0] - s[:, 0]) / s[:, 2] * hx, cy + (p[:, 1] - s[:, 1]) / s[:, 3] * hy, zt], 1)


def rot_between(a, b):
    a, b = a / np.linalg.norm(a), b / np.linalg.norm(b)
    v = np.cross(a, b); c = a @ b
    K = np.array([[0, -v[2], v[1]], [v[2], 0, -v[0]], [-v[1], v[0], 0]])
    return np.eye(3) + K + K @ K / (1 + c)


def chain(p, Js, Jt, radius, hand_scale, blend=.18, twist=0):
    """Limb of straight bones. Js/Jt: source/target joints (shoulder, elbow, wrist, fingertip).
    radius: per bone table [(t, scale)...]; the last bone (hand) is a rigid part with a uniform scale."""
    Js, Jt = np.array(Js, float), np.array(Jt, float)
    n = len(Js) - 1; pos, ts = [], []
    for i in range(n):
        d = Js[i + 1] - Js[i]; L = np.linalg.norm(d); a = d / L
        dt = Jt[i + 1] - Jt[i]; Lt = np.linalg.norm(dt); at = dt / Lt
        R = rot_between(a, at); q = p - Js[i]; t = q @ a / L
        rad = (q - np.outer(q @ a, a)) @ R.T
        if i == n - 1:
            pos.append(Jt[i] + (q @ R.T) * hand_scale)
        else:
            r = np.array(radius[i], float)
            pos.append(Jt[i] + np.outer(t * Lt, at) + rad * smooth_lerp(t, r[:, 0], r[:, 1])[:, None])
        ts.append(t)
    W = np.zeros((len(p), n)); rest = np.ones(len(p))
    for i in range(n - 1, 0, -1):
        s = np.clip((ts[i] * np.linalg.norm(Js[i + 1] - Js[i]) / np.linalg.norm(Js[i] - Js[i - 1]) + blend) / (2 * blend), 0, 1)
        s = s * s * (3 - 2 * s); W[:, i] = rest * s; rest = rest * (1 - s)
    W[:, 0] = rest
    return sum(W[:, i:i + 1] * pos[i] for i in range(n))


def relax(ids, nb, rest, detail, hard, reg=1e-6, order2=True):
    """Solve for the vertices `ids`: |L x - detail * L rest|^2 + sum w (x - t)^2.
    hard: {vertex: (target xyz, weight)}. L uses inverse edge length weights of `rest`. Dense solve, fine up to ~5000."""
    ids = np.asarray(ids); idx = -np.ones(len(rest), int); idx[ids] = np.arange(len(ids)); n = len(ids)
    L = np.zeros((n, n))
    for a, i in enumerate(ids):
        js = [j for j in nb[i] if idx[j] >= 0]
        w = np.array([1 / max(np.linalg.norm(rest[i] - rest[j]), 1e-6) for j in js]); w /= w.sum()
        L[a, a] = 1; L[a, idx[js]] = -w
    # scale: residuals in units of the mean edge length
    d = L @ rest[ids] * np.asarray(detail)[ids][:, None]
    A = L.T @ L; B = L.T @ d
    A[np.arange(n), np.arange(n)] += reg; B += reg * rest[ids]
    for v, (t, w) in hard.items():
        a = idx[v]
        if a >= 0: A[a, a] += w; B[a] += w * np.asarray(t)
    return np.linalg.solve(A, B)


def catmull(P, n, closed=False):
    """Smooth curve through points P, n samples evenly spaced by length."""
    P = np.asarray(P, float)
    Q = np.vstack([P[-1], P, P[:2]]) if closed else np.vstack([2 * P[0] - P[1], P, 2 * P[-1] - P[-2]])
    out = []
    for i in range(1, len(Q) - 2):
        t = np.linspace(0, 1, 24, endpoint=False)[:, None]; a, b, c, d = Q[i - 1:i + 3]
        out.append(.5 * (2 * b + (c - a) * t + (2 * a - 5 * b + 4 * c - d) * t ** 2 + (3 * b - a - 3 * c + d) * t ** 3))
    C = np.vstack(out + [Q[-2][None]])
    s = np.r_[0, np.cumsum(np.linalg.norm(np.diff(C, axis=0), axis=1))]
    if np.isscalar(n):
        u = np.linspace(0, s[-1], n)
    else:
        u = np.asarray(n) * s[-1]
    return np.stack([np.interp(u, s, C[:, k]) for k in range(P.shape[1])], 1)
