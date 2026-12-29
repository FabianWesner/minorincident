"""Garments on free section surfaces: a trunk or a sleeve is a grid measured on the sheet, pieces are cut from it along any curve,
and tapes, bindings, collars and stitches lie on the result. All coordinates in sheet pixels (x, depth, y-down)."""
import numpy as np
from . import wear as W
from .shape import catmull, smooth_lerp


def grid(at, us, vs, closed=True):
    """at(u, v) -> point; rows v, columns u"""
    n = len(us); V = np.array([at(u, v) for v in vs for u in us]); F = [(j * n + i, j * n + (i + 1) % n, (j + 1) * n + (i + 1) % n, (j + 1) * n + i) for j in range(len(vs) - 1) for i in range(n if closed else n - 1)]; return V, F


def outward(V, F, centre):
    n = W.normals(V, F); return F if (n * (V - np.asarray(centre, float))).sum() > 0 else [f[::-1] for f in F]


def trim(V, F, *fields, fair=3):
    """keeps where field(P) <= 0; the nearest vertices slide onto the zero line, then the new border is faired along itself"""
    V = V.copy()
    for f in fields:
        d = f(V); E = {tuple(sorted((q[k], q[(k + 1) % len(q)]))) for q in F for k in range(len(q))}; snap = {}
        for i, j in E:
            if d[i] * d[j] < 0:
                v, o = (i, j) if abs(d[i]) < abs(d[j]) else (j, i); t = d[v] / (d[v] - d[o])
                if v not in snap or t < snap[v][0]: snap[v] = (t, V[v] + (V[o] - V[v]) * t)
        for v, (t, p) in snap.items(): V[v] = p; d[v] = 0
        G = []
        for q in F:
            s = d[list(q)]
            if (s <= 1e-9).all(): G.append(q); continue
            r = [i for i in q if d[i] <= 1e-9]
            if len(r) == 3 and not (s >= -1e-9).all(): G.append(tuple(r))
        F = G
    use = sorted({i for q in F for i in q}); ix = {v: i for i, v in enumerate(use)}; V, F = V[use], [tuple(ix[i] for i in q) for q in F]
    for L in loops(F):
        if fair and len(L) > 8:
            for _ in range(fair): V[L] = V[L] * .5 + (V[np.roll(L, 1)] + V[np.roll(L, -1)]) * .25
    return V, F


def loops(F):
    nx = {a: b for a, b in W.border_edges(F)}; out = []
    while nx:
        a, b = next(iter(nx.items())); L = [a]; nx.pop(a)
        while b in nx and b != L[0]: L.append(b); b = nx.pop(b)
        out.append(np.array(L))
    return out


def edge(V, F, k, inset=0., n=None):
    """border loop k (longest first) as closed curve with surface normals; inset moves it into the cloth"""
    L = sorted(loops(F), key=len)[::-1][k]; N = W.normals(V, F)[L]; P = V[L]; T = np.roll(P, -1, 0) - np.roll(P, 1, 0); T /= np.maximum(np.linalg.norm(T, axis=1, keepdims=True), 1e-9); I = np.cross(N, T)
    P = P + I * inset; n = n or max(24, int(np.linalg.norm(np.diff(P, axis=0), axis=1).sum() / 6)); q = np.linspace(0, len(P), n, endpoint=False); w = lambda A: np.stack([np.interp(q, np.arange(len(P) + 1), np.r_[A[:, c], A[:1, c]]) for c in range(3)], 1)
    P, N = w(P), w(N); N /= np.linalg.norm(N, axis=1, keepdims=True); return P, N


def on(S, pts, off=0., n=40, smooth=2):
    """guide points pulled onto surface S -> evenly spaced curve and normals"""
    C = catmull(np.array(pts, float), n); H = [S.near(p) for p in C]; P = np.array([h[0] for h in H]); N = np.array([h[1] for h in H])
    for _ in range(smooth):
        N[1:-1] = N[1:-1] * .5 + (N[2:] + N[:-2]) * .25; P[1:-1] = P[1:-1] * .5 + (P[2:] + P[:-2]) * .25
    s = np.r_[0, np.cumsum(np.linalg.norm(np.diff(P, axis=0), axis=1))]; k = np.r_[True, np.diff(s) > 1e-3]; q = np.linspace(0, s[-1], n)      # neighbours may land on the same spot of the surface
    P, N = (np.stack([np.interp(q, s[k], A[k, c]) for c in range(3)], 1) for A in (P, N)); N /= np.linalg.norm(N, axis=1, keepdims=True); return P + N * off, N


def tape(S, P, N, width, th=1.2, m=6, off=.6, closed=False):
    """flat band that follows the surface across its width too"""
    if W.LOW: k = np.arange(0, len(P), 2) if closed else np.unique(np.linspace(0, len(P) - 1, max(3, len(P) // 2)).round().astype(int)); P, N, m, off = P[k], N[k], 3, off + .9
    n = len(P); T = (np.roll(P, -1, 0) - np.roll(P, 1, 0)) if closed else np.gradient(P, axis=0); T /= np.linalg.norm(T, axis=1, keepdims=True); B = np.cross(T, N); B /= np.linalg.norm(B, axis=1, keepdims=True); V, M = [], []
    for i in range(n):
        for s in np.linspace(-.5, .5, m + 1):
            q = P[i] + B[i] * s * width; h = S.cast(q + N[i] * 14, -N[i]); a, b = h if h and np.linalg.norm(h[0] - q) < 16 else (q, N[i]); V.append(a); M.append(b)
    V, M = np.array(V), np.array(M); k = m + 1; F = [(i * k + j, i * k + j + 1, ((i + 1) % n) * k + j + 1, ((i + 1) % n) * k + j) for i in range(n if closed else n - 1) for j in range(m)]
    if (W.normals(V, F) * M).sum() < 0: F = [f[::-1] for f in F]
    e = [(a, b) for a, b in W.border_edges(F)]; o = len(V); G = W.Faces(list(F) + [(b, a, a + o, b + o) for a, b in e]); V = np.vstack([V + M * (off + th), V + M * -.4]); return V, G


def tube_grid(path, ru, rw, axis_u=(0, 1, 0), n=32, rows=12, ends=None, dirs=None):
    """sleeve: elliptic rings along a curve; ru along axis_u, rw across. returns V, F and the frame function"""
    t = np.linspace(0, 1, rows); C = catmull(np.array(path, float), t); T = np.gradient(C, axis=0) if dirs is None else catmull(np.array(dirs, float), t); T /= np.linalg.norm(T, axis=1, keepdims=True); U = np.asarray(axis_u, float) - (T @ np.asarray(axis_u, float))[:, None] * T; U /= np.linalg.norm(U, axis=1, keepdims=True); Q = np.cross(T, U)
    k = np.linspace(0, 1, len(ru)); a = np.linspace(0, 2 * np.pi, n, endpoint=False); ru, rw = smooth_lerp(t, k, np.array(ru, float)), smooth_lerp(t, k, np.array(rw, float))
    V = np.array([C[i] + U[i] * ru[i] * np.cos(b) + Q[i] * rw[i] * np.sin(b) for i in range(rows) for b in a]); F = [(i * n + j, i * n + (j + 1) % n, (i + 1) * n + (j + 1) % n, (i + 1) * n + j) for i in range(rows - 1) for j in range(n)]; return V, F, (C, T, U, Q)


def collar(fold, outer, S, stand=12., n=33, m=7, lift=5., off=5., th=2.6):
    """turned-down shirt collar. fold, outer: guide points of one side from the middle of the back to the front; outer is laid on surface S"""
    if W.LOW: n, m = 23, 4
    mir = lambda A: np.vstack([np.array(A, float)[::-1] * [-1, 1, 1], np.array(A, float)[1:]]); a = catmull(mir(fold), n); b = catmull(mir(outer), n); b = np.array([(lambda h: h[0] + h[1] * off)(S.near(p)) for p in b]); c = a.mean(0); V = []
    inn = a - c; inn[:, 2] = 0; inn /= np.linalg.norm(inn, axis=1, keepdims=True)
    rows = [a - inn * 7 + [0, 0, stand], a - inn * 4.5 + [0, 0, stand * .35], a]
    for k in range(1, m + 1):
        s = k / m; up = np.cross(np.gradient(a, axis=0), b - a); up /= np.linalg.norm(up, axis=1, keepdims=True); up *= np.sign((up * (a - c)).sum(1) + 1e-9)[:, None] if False else np.where((up @ np.array([0, 0, -1.]))[:, None] > 0, 1, -1); rows.append(a + (b - a) * s + up * (lift * np.sin(np.pi * s ** .75))[..., None])
    V = np.vstack(rows); F = [(j * n + i, j * n + i + 1, (j + 1) * n + i + 1, (j + 1) * n + i) for j in range(len(rows) - 1) for i in range(n - 1)]; f3 = [f for f in F if f[0] >= 2 * n]
    if (W.normals(V, f3)[2 * n:] @ np.array([0, 0, -1.])).sum() < 0: F = [f[::-1] for f in F]
    return W.thicken(V, F, 0, th), (V[-n:], W.normals(V, F)[-n:], V.reshape(len(rows), n, 3))


def button(p, n, r=3.6, up=(0, 0, -1)):
    """disc with a raised rim and two thread bars"""
    n = np.asarray(n, float); n = n / np.linalg.norm(n); u = np.array(up, float) - (np.array(up, float) @ n) * n; u /= np.linalg.norm(u); w = np.cross(n, u); prof = [(0, .9), (.55, .9), (.72, 1.5), (.92, 1.5), (1, .9), (1, -.6)] if not W.LOW else [(0, 1.2), (.75, 1.5), (1, .9), (1, -.6)]; s = 10 if W.LOW else 20; V = [p + n * prof[0][1]]; F = []
    for q, h in prof[1:]: V += [p + n * h * r / 3.6 + (u * np.cos(a) + w * np.sin(a)) * q * r for a in np.linspace(0, 2 * np.pi, s, endpoint=False)]
    F = [(0, 1 + i, 1 + (i + 1) % s) for i in range(s)] + [(1 + k * s + i, 1 + (k + 1) * s + i, 1 + (k + 1) * s + (i + 1) % s, 1 + k * s + (i + 1) % s) for k in range(len(prof) - 2) for i in range(s)]; return np.array(V), F


def ruffle(table, cap=None):
    """folds as displacement (P, N) -> P. rows: (points, height, width): broad round ridge with a tighter valley on either side"""
    C = [(catmull(np.array(p, float), 28), h, w) for p, h, w in table]; env = np.sin(np.linspace(0, np.pi, 28)) ** .55
    def f(P, N):
        d = np.zeros(len(P))
        for c, h, w in C:
            m = np.flatnonzero(((P > c.min(0) - 3.2 * w) & (P < c.max(0) + 3.2 * w)).all(1))
            if not len(m): continue
            r = np.linalg.norm(P[m][:, None] - c[None], axis=2); k = r.argmin(1); r = r.min(1); d[m] += h * env[k] * (np.exp(-(r / w) ** 2) - .5 * np.exp(-((r - 1.55 * w) / (.6 * w)) ** 2))
        return P + N * (d if cap is None else np.maximum(d, -cap))[:, None]
    return f
