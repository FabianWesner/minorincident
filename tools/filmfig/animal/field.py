"""Rounded bodies that melt into one skin. A body is a list of rows; no modelling, no base mesh.
Row: {"n": name, "e": [x, f, u, rx, rf, ru]} an ellipsoid (`turn`: degrees nose up), or {"c": [x, f, u, r, x, f, u, r]} a cone with round ends;
"m": 1 also on the other side, "k": how softly it melts into what stands before it (cm), "b": joints that may move it, "comb": way of the fur, "len": length of the fur.
Everything in cm: x to the animal's left, f forward, u up."""
import numpy as np


def unit(a): return a / np.maximum(np.linalg.norm(a, axis=-1, keepdims=True), 1e-9)
def sm(t): t = np.clip(t, 0, 1); return t * t * (3 - 2 * t)
def smin(a, b, k): h = np.maximum(k - np.abs(a - b), 0) / max(k, 1e-6); return np.minimum(a, b) - h * h * k / 4
def smax(a, b, k): return -smin(-a, -b, k)


def ellipsoid(P, e, turn=0.):
    q = P - np.asarray(e[:3], P.dtype)
    if turn: a = np.radians(turn); c, s = np.cos(a), np.sin(a); q = np.stack([q[:, 0], q[:, 1] * c + q[:, 2] * s, -q[:, 1] * s + q[:, 2] * c], 1)
    r = np.asarray(e[3:6], P.dtype); a = np.linalg.norm(q / r, axis=1); b = np.linalg.norm(q / (r * r), axis=1); return np.where(b > 1e-6, a * (a - 1) / np.maximum(b, 1e-6), -r.min())


def along(P, a, b):
    d = np.asarray(b, float) - a; return np.clip((P - a) @ d / max(d @ d, 1e-9), 0, 1)


def cone(P, c):
    a, b = np.asarray(c[:3], float), np.asarray(c[4:7], float); t = along(P, a, b); return np.linalg.norm(P - (a + t[:, None] * (b - a)), axis=1) - (c[3] + (c[7] - c[3]) * t)


def both(rows):
    """mirrored rows written out, joints with L and R"""
    out = []
    for r in rows:
        if not r.get('m'): out.append(r); continue
        for s, S in ((1, 'L'), (-1, 'R')):
            q = dict(r); q['n'] = r['n'] + S; q['b'] = [b.replace('*', S) for b in r.get('b', [])]
            if 'e' in r: q['e'] = [r['e'][0] * s, *r['e'][1:]]
            if 'c' in r: c = r['c']; q['c'] = [c[0] * s, *c[1:4], c[4] * s, *c[5:]]
            if 'comb' in r: q['comb'] = [r['comb'][0] * s, *r['comb'][1:]]
            out.append(q)
    return out


def one(r, P): return ellipsoid(P, r['e'], r.get('turn', 0.)) if 'e' in r else cone(P, r['c'])


def melt(rows, P, start=None):
    d = start
    for r in rows: x = one(r, P); d = x if d is None else smin(d, x, r.get('k', 2.))
    return d


def shares(rows, P, soft=1.2):
    """how much every row owns a place near the skin: points x rows"""
    D = np.stack([one(r, P) for r in rows], 1); D -= D.min(1, keepdims=True); W = np.exp(-(D / soft) ** 1); return W / W.sum(1, keepdims=True)


CORNERS = np.array([[i, j, k] for i in (0, 1) for j in (0, 1) for k in (0, 1)])
EDGES = [(a, b) for a in range(8) for b in range(a + 1, 8) if np.abs(CORNERS[a] - CORNERS[b]).sum() == 1]


def skin(f, lo, hi, h, block=8):
    """surface nets: f(points) below 0 inside -> verts, quads. Only the blocks near the skin are asked"""
    lo = np.asarray(lo, float); n = (np.ceil((np.asarray(hi) - lo) / h / block).astype(int)) * block; nb = n // block; G = np.full(n + 1, 9., np.float32)
    I = np.stack(np.meshgrid(*[np.arange(k) for k in nb], indexing='ij'), -1).reshape(-1, 3); c = lo + (I + .5) * block * h; d = f(c); near = np.abs(d) < block * h * 1.8; ins = d < 0
    for i in I[~near & ins] * block: G[i[0]:i[0] + block + 1, i[1]:i[1] + block + 1, i[2]:i[2] + block + 1] = -9.
    o = np.stack(np.meshgrid(*[np.arange(block + 1)] * 3, indexing='ij'), -1).reshape(-1, 3); B = I[near] * block
    for s in range(0, len(B), 400):
        b = B[s:s + 400]; q = (b[:, None] + o[None]).reshape(-1, 3); G[q[:, 0], q[:, 1], q[:, 2]] = f(lo + q * h)
    S = G < 0; cnt = sum(S[a[0]:n[0] + a[0], a[1]:n[1] + a[1], a[2]:n[2] + a[2]].astype(np.int8) for a in CORNERS); C = np.argwhere((cnt > 0) & (cnt < 8)); idx = np.full(n, -1, np.int64); idx[C[:, 0], C[:, 1], C[:, 2]] = np.arange(len(C))
    v = np.stack([G[C[:, 0] + a[0], C[:, 1] + a[1], C[:, 2] + a[2]] for a in CORNERS], 1).astype(float); A = np.zeros((len(C), 3)); m = np.zeros(len(C))
    for a, b in EDGES:
        on = (v[:, a] < 0) != (v[:, b] < 0); t = np.where(on, v[:, a] / np.where(on, v[:, a] - v[:, b], 1), 0); A += np.where(on[:, None], CORNERS[a] + t[:, None] * (CORNERS[b] - CORNERS[a]), 0); m += on
    V = lo + (C + A / m[:, None]) * h; F = []
    for ax in range(3):
        u, w = [(1, 2), (2, 0), (0, 1)][ax]; e = np.eye(3, dtype=int); a = S[tuple(slice(0, n[k]) if k != ax else slice(0, n[k]) for k in range(3))]; b = S[tuple(slice(1, n[k] + 1) if k == ax else slice(0, n[k]) for k in range(3))]
        E = np.argwhere(a != b); E = E[(E[:, u] > 0) & (E[:, w] > 0)]; q = np.stack([idx[tuple((E - e[u] * p - e[w] * r).T)] for p, r in ((0, 0), (1, 0), (1, 1), (0, 1))], 1); flip = ~a[tuple(E.T)]; q[flip] = q[flip][:, ::-1]; F.append(q)
    F = np.concatenate(F); return V, F[(F >= 0).all(1)]


def grad(f, P, e=.05): return unit(np.stack([f(P + d) - f(P - d) for d in np.eye(3) * e], 1))


def settle(f, V, times=3):
    """points exactly onto the skin"""
    for _ in range(times): V = V - grad(f, V) * np.clip(f(V), -.2, .2)[:, None]
    return V


def edges(F):
    F = np.asarray(F); m = F.shape[1]; E = np.concatenate([np.stack([F[:, i], F[:, (i + 1) % m]], 1) for i in range(m)]); return np.unique(np.sort(E, 1), axis=0)


def spread(E, n, X, times, lock=None):
    """evens a field out over the mesh"""
    deg = np.maximum(np.bincount(E.ravel(), minlength=n), 1).astype(float); X = np.array(X, float); one_ = X.ndim == 1; X = X[:, None] if one_ else X; X0 = X.copy()
    for _ in range(times):
        S = np.zeros_like(X)
        for j in range(X.shape[1]): S[:, j] = np.bincount(E[:, 0], X[E[:, 1], j], n) + np.bincount(E[:, 1], X[E[:, 0], j], n)
        X = .5 * X + .5 * S / deg[:, None]
        if lock is not None: X[lock] = X0[lock]
    return X[:, 0] if one_ else X
