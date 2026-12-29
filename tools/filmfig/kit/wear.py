"""Clothes and gear. All coordinates in sheet pixels (x, depth, y-down); functions return (verts, faces)."""
import numpy as np
from .shape import catmull


LOW = False     # True while the game model is built: fewer segments, no inside layer


def few(n, k=.42, least=4): return max(least, int(round(n * k))) if LOW else n


class Faces(list):
    """face list that carries its natural UVs (per loop, sheet pixels) from grid-shaped pieces into the atlas"""
    uv = None


def strip(F, V, n, m):
    """UVs of a swept piece: u round the section, v along the path. End caps are laid out flat beside the strip."""
    G = Faces(F); P = V.reshape(n, m, 3); u = np.linalg.norm(np.roll(P, -1, 1) - P, axis=2).mean(0); u = np.r_[0, np.cumsum(u)]; v = np.linalg.norm(np.roll(P, -1, 0) - P, axis=2).mean(1); v = np.r_[0, np.cumsum(v)]; uv = []; far = u[-1] + 5
    for f in F:
        if len(f) == 4 and not (len(set(k // m for k in f)) == 1):
            i, k = f[0] // m, f[0] % m; uv += [(u[k], v[i]), (u[k + 1], v[i]), (u[k + 1], v[i + 1]), (u[k], v[i + 1])]
        else:
            Q = V[list(f)]; c = Q.mean(0); a = Q[0] - Q[len(Q) // 2]; a /= max(np.linalg.norm(a), 1e-9); nn = np.cross(Q[1] - Q[0], Q[len(Q) // 2] - Q[0]); nn /= max(np.linalg.norm(nn), 1e-9); b = np.cross(nn, a); q = np.stack([(Q - c) @ a, (Q - c) @ b], 1); r = np.abs(q).max(); uv += [(far + r + x, r + y) for x, y in q]; far += 2 * r + 5
    G.uv = np.array(uv); return G


def tri(F):
    return np.array([t for f in F for t in ((f[0], f[k], f[k + 1]) for k in range(1, len(f) - 1))])


def normals(V, F):
    T = tri(F); n = np.cross(V[T[:, 1]] - V[T[:, 0]], V[T[:, 2]] - V[T[:, 0]]); N = np.zeros_like(V)
    for k in range(3): np.add.at(N, T[:, k], n)
    return N / np.maximum(np.linalg.norm(N, axis=1, keepdims=True), 1e-12)


class Shell:
    """A garment surface: the body mesh with its own positions, from which pieces are cut."""

    def __init__(self, b, V, body_px, body_n, verts, smooth=6, gap=1.5, lock=None):
        self.b = b; self.V = V.copy(); use = np.zeros(len(V), bool); use[verts] = True; self.use = use
        a, c = b.edges.T; k = use[a] & use[c]; a, c = a[k], c[k]; deg = np.maximum(np.bincount(np.r_[a, c], minlength=len(V)), 1)[:, None]
        def lap(P): s = np.zeros_like(P); np.add.at(s, a, P[c]); np.add.at(s, c, P[a]); return s / deg - P
        for _ in range(smooth):                                       # Taubin: removes body detail, keeps the volume
            L = lap(self.V); self.V[use] += .55 * L[use]; L = lap(self.V); self.V[use] -= .57 * L[use]
        t = ((self.V - body_px) * body_n).sum(1); g = gap if np.isscalar(gap) else np.asarray(gap)
        self.V += (np.maximum(g - t, 0) * use)[:, None] * body_n
        self.F = [f for f in b.faces if all(use[i] for i in f)]

    def piece(self, cuts=(), mask=None, off=0., th=1.5, inner=True, roll=0.):
        """cuts: (point, normal) keep the side opposite to the normal. Border vertices slide onto the plane, so the
        hem is a clean edge loop. Result has an outside, a rim and an inside."""
        F = [f for f in self.F if mask is None or all(mask[i] for i in f)]
        P, F, self.ids = cut(self.V, F, cuts)
        return thicken(P, F, off, th, roll)


def cut(V, F, cuts=()):
    V = V.copy()
    for co, no in cuts:
        no = np.asarray(no, float); no = no / np.linalg.norm(no); d = (V - np.asarray(co, float)) @ no
        E = set(tuple(sorted((f[k], f[(k + 1) % len(f)]))) for f in F for k in range(len(f))); snap = {}
        for i, j in E:
            if d[i] * d[j] < 0:
                v, o = (i, j) if abs(d[i]) < abs(d[j]) else (j, i); t = d[v] / (d[v] - d[o])
                if v not in snap or t < snap[v][0]: snap[v] = (t, V[v] + (V[o] - V[v]) * t)
        for v, (t, p) in snap.items(): V[v] = p; d[v] = 0
        G = []
        for f in F:
            s = d[list(f)]
            if (s <= 1e-9).all(): G.append(f); continue
            if (s >= -1e-9).all(): continue
            r = [i for i in f if d[i] <= 1e-9]                        # one corner outside: keep the triangle
            if len(r) == 3: G.append(tuple(r))
        F = G
    use = sorted(set(i for f in F for i in f)); ix = {v: i for i, v in enumerate(use)}
    return V[use], [tuple(ix[i] for i in f) for f in F], np.array(use)


def border_edges(F):
    C = {}
    for f in F:
        for k in range(len(f)): e = (f[k], f[(k + 1) % len(f)]); C[e] = 1
    return [e for e in C if (e[1], e[0]) not in C]


def thicken(P, F, off, th, roll=0.):
    """outside at off+th, inside at off; roll: extra outward bead at the border"""
    N = normals(P, F); be = border_edges(F); bo = np.zeros(len(P)); bo[[i for e in be for i in e]] = 1
    n = len(P); V = np.vstack([P + N * (off + th + roll * bo)[:, None], P + N * off])
    G = list(F) + ([] if LOW else [tuple(i + n for i in f[::-1]) for f in F]) + [(j, i, i + n, j + n) for i, j in be]
    return V, G


def ribbon(path, normal, width, thick, n=40, prof=None, closed=False, width_prof=None):
    """Strap: rounded rectangle section swept along the path, flat side to `normal`."""
    if LOW:                                                        # path points / normals of a closed loop are resampled too
        k = few(n, .5, 7); prof = simple(prof) if prof is not None else None
        if closed: q = np.linspace(0, len(path), k, endpoint=False); A = np.asarray(path, float); D = np.asarray(normal, float); i = q.astype(int); path, normal = A[i], D[i]
        n = k
    t = np.linspace(0, 1, n, endpoint=not closed); P = catmull(path, n + 1, True)[:-1] if closed else catmull(path, t)
    N = np.asarray(normal, float); N = np.stack([np.interp(t, np.linspace(0, 1, len(N)), N[:, k]) for k in range(3)], 1) if len(N) != n else N
    T = np.roll(P, -1, 0) - np.roll(P, 1, 0) if closed else np.gradient(P, axis=0)
    T /= np.linalg.norm(T, axis=1, keepdims=True); N = N - (N * T).sum(1)[:, None] * T; N /= np.linalg.norm(N, axis=1, keepdims=True); B = np.cross(T, N)
    w, h = width / 2, thick; r = min(h * .45, w * .5)
    S = np.array(prof if prof is not None else [(-w, r), (-w + r, h), *(() if LOW else ((-w * .4, h), (w * .4, h))), (w - r, h), (w, r), (w - r * .5, 0), (-w + r * .5, 0)], float)
    m = len(S); ws = np.ones(n) if width_prof is None else np.interp(t, *np.array(width_prof, float).T)
    V = (P[:, None] + B[:, None] * (S[None, :, 0:1] * ws[:, None, None]) + N[:, None] * S[None, :, 1:2]).reshape(-1, 3)
    F = [(i * m + k, i * m + (k + 1) % m, ((i + 1) % n) * m + (k + 1) % m, ((i + 1) % n) * m + k) for i in range(n if closed else n - 1) for k in range(m)]
    if not closed: F += [tuple(range(m))[::-1], tuple(range((n - 1) * m, n * m))]
    return V, strip(F, V, n, m)


def simple(prof):
    """every second inner point of a section profile"""
    p = list(prof); return p if len(p) < 7 else p[:1] + p[2:-2:2] + p[-2:]


def rbox(c, half, r, seg=4, shape=None, R=None):
    """Box with round edges (all-quad). shape(p in -1..1) may bend it afterwards."""
    if LOW: seg = 1 if r < 7 else 2
    half = np.asarray(half, float); r = min(r, *half); ks = np.r_[-1 + 0 * np.arange(1)]
    g = [np.unique(np.r_[-half[a] + r * (1 - np.cos(np.linspace(0, np.pi / 2, seg + 1))) * 1.0, np.linspace(-half[a] + r, half[a] - r, (2 if shape is None else 5) if LOW else max(2, int(half[a] / max(r, 1e-6)) + 1)),
                         half[a] - r * (1 - np.cos(np.linspace(0, np.pi / 2, seg + 1)))].round(6)) for a in range(3)]
    V, F, ix = [], [], {}
    def vid(p):
        k = tuple(np.round(p, 5))
        if k not in ix: ix[k] = len(V); V.append(p)
        return ix[k]
    for a in range(3):
        u, v = (a + 1) % 3, (a + 2) % 3
        for s in (-1, 1):
            for i in range(len(g[u]) - 1):
                for j in range(len(g[v]) - 1):
                    q = []
                    for du, dv in ((0, 0), (1, 0), (1, 1), (0, 1)):
                        p = np.zeros(3); p[a] = s * half[a]; p[u] = g[u][i + du]; p[v] = g[v][j + dv]; q.append(vid(p))
                    F.append(tuple(q if s > 0 else q[::-1]))
    V = np.array(V); I = np.clip(V, -(half - r), half - r); d = V - I; d /= np.maximum(np.linalg.norm(d, axis=1, keepdims=True), 1e-9)
    V = I + d * r
    if shape is not None: V = shape(V / half, V)
    if R is not None: V = V @ np.asarray(R, float).T
    return V + np.asarray(c, float), F


class Surface:
    """Ray casting on a mesh in sheet pixels: puts patches, straps and stitches on it."""

    def __init__(self, V, F):
        from mathutils.bvhtree import BVHTree
        self.t = BVHTree.FromPolygons([tuple(map(float, p)) for p in V], [tuple(map(int, f)) for f in F]); self.N = normals(V, F); self.V = V; self.F = F

    def cast(self, o, d):
        h = self.t.ray_cast(tuple(o), tuple(d))
        if h[0] is None: h = self.t.ray_cast(tuple(np.asarray(o, float) + [.013, .017, .011]), tuple(d))      # slipped exactly through an edge
        return None if h[0] is None else self._smooth(h)

    def near(self, p):
        return self._smooth(self.t.find_nearest(tuple(p)))

    def _smooth(self, h):
        p = np.array(h[0]); f = list(self.F[h[2]]); w = 1 / (np.linalg.norm(self.V[f] - p, axis=1) + .3) ** 2; n = (self.N[f] * w[:, None]).sum(0)
        return p, n / np.linalg.norm(n)

    def frame(self, p, up=(0, 0, -1)):
        q, n = self.near(p); u = np.array(up, float); u -= (u @ n) * n; u /= np.linalg.norm(u); return q, n, np.cross(u, n), u


def patch(S, p, half, r=2., th=1.5, off=0., n=(10, 10), up=(0, 0, -1), outline=None, dome=0., rot=0.):
    """Rounded patch glued to surface S around p. outline(u, v in -1..1) -> (x, y) scale may replace the rounded rectangle."""
    q, nn, R, U = S.frame(p, up); c, s = np.cos(rot), np.sin(rot); R, U = R * c + U * s, U * c - R * s
    nu, nv = (few(n[0], .7, 4), few(n[1], .7, 4)) if LOW else n; off += .7 if LOW else 0; g = lambda k: np.linspace(-1, 1, k + 1); V, h = [], []
    hw, hh = half
    for v in g(nv):
        for u in g(nu):
            if outline is not None: x, y = outline(u, v)
            else:                                        # square grid -> rounded rectangle
                x, y = u * hw, v * hh; ix, iy = np.clip(x, -(hw - r), hw - r), np.clip(y, -(hh - r), hh - r); dx, dy = x - ix, y - iy
                m = max(abs(dx), abs(dy)); l = np.hypot(dx, dy)
                if l > 1e-9: x, y = ix + dx / l * m, iy + dy / l * m
            o = q + R * x + U * y; hit = S.cast(o + nn * 25, -nn); a, b = hit if hit is not None else (o, nn)
            e = max(abs(u), abs(v)); V.append(a + b * off); h.append(b * (th + dome * (1 - e ** 2)))
    V = np.array(V); h = np.array(h); k = nu + 1; F = [(j * k + i, j * k + i + 1, (j + 1) * k + i + 1, (j + 1) * k + i) for j in range(nv) for i in range(nu)]
    be = border_edges(F); m = len(V); inset = V.reshape(nv + 1, k, 3)
    top = V + h; W = np.vstack([top, V - h * .15]); G = list(F) + [(j, i, i + m, j + m) for i, j in be]
    return W, G


def stitches(P, N, length=2.6, gap=1.5, r=.42, lift=.25):
    """Row of short thread capsules along a polyline (film model only)."""
    P = np.asarray(P, float); s = np.r_[0, np.cumsum(np.linalg.norm(np.diff(P, axis=0), axis=1))]; at = lambda u, A: np.array([np.interp(u, s, A[:, k]) for k in range(3)])
    V, F = [], []; u = gap
    while u + length < s[-1]:
        a, b, n = at(u, P), at(u + length, P), at(u + length / 2, np.asarray(N, float)); t = (b - a) / np.linalg.norm(b - a); n = n / np.linalg.norm(n); c = np.cross(t, n); o = len(V)
        for k, z in enumerate((0, .25, .75, 1)):
            rr = r * (.45 if k in (0, 3) else 1)
            for q in range(6): w = np.pi * 2 * q / 6; V.append(a + (b - a) * z + n * (lift * np.sin(np.pi * z) + rr * np.sin(w)) + c * rr * np.cos(w))
        F += [(o + k * 6 + q, o + k * 6 + (q + 1) % 6, o + (k + 1) * 6 + (q + 1) % 6, o + (k + 1) * 6 + q) for k in range(3) for q in range(6)] + [tuple(range(o, o + 6))[::-1], tuple(range(o + 18, o + 24))]
        u += length + gap
    return np.array(V), F


def loop_on(S, p, half, r, up=(0, 0, -1), rot=0., n=60, off=0.):
    """rounded rectangle line on a surface (for stitching)"""
    q, nn, R, U = S.frame(p, up); c, s = np.cos(rot), np.sin(rot); R, U = R * c + U * s, U * c - R * s; hw, hh = half; P, N = [], []
    for a in np.linspace(0, 2 * np.pi, n):
        d = np.array([np.sign(np.cos(a)) * abs(np.cos(a)) ** .3 * hw, np.sign(np.sin(a)) * abs(np.sin(a)) ** .3 * hh])
        h = S.cast(q + R * d[0] + U * d[1] + nn * 25, -nn)
        if h: P.append(h[0] + h[1] * off); N.append(h[1])
    return np.array(P), np.array(N)


def ring(c, U, W, ax, ru, rw, prof, seg=48):
    """closed band around an elliptic axis; prof = [(out, along)...] closed section"""
    a = np.linspace(0, 2 * np.pi, seg, endpoint=False); m = len(prof); V = []
    for t in a:
        d = np.cos(t) * U * ru + np.sin(t) * W * rw; e = np.cos(t) * U * rw + np.sin(t) * W * ru; e = e / np.linalg.norm(e)
        V += [c + d + e * o + ax * z for o, z in prof]
    return np.array(V), [(i * m + k, i * m + (k + 1) % m, ((i + 1) % seg) * m + (k + 1) % m, ((i + 1) % seg) * m + k) for i in range(seg) for k in range(m)]


def tube(P, r, m=8, closed=False, flat=1., up=(0, 0, -1)):
    P = np.asarray(P, float); n = len(P)
    if LOW:
        m = max(4, m - 3); k = np.unique(np.linspace(0, n - 1, few(n, .5, min(n, 6))).round().astype(int)) if not closed else np.arange(0, n, 2)
        r = np.broadcast_to(r, n)[k]; up = np.asarray(up, float); up = up[k] if up.ndim == 2 else up; P = P[k]; n = len(P)
    T = (np.roll(P, -1, 0) - np.roll(P, 1, 0)) if closed else np.gradient(P, axis=0); T /= np.linalg.norm(T, axis=1, keepdims=True)
    u = np.asarray(up, float); u = np.tile(u, (n, 1)) if u.ndim == 1 else u
    N = u - (u * T).sum(1)[:, None] * T; N /= np.maximum(np.linalg.norm(N, axis=1, keepdims=True), 1e-9); B = np.cross(T, N); r = np.broadcast_to(r, n)
    V = np.array([P[i] + r[i] * (np.cos(a) * B[i] + flat * np.sin(a) * N[i]) for i in range(n) for a in np.linspace(0, 2 * np.pi, m, endpoint=False)])
    F = [(i * m + k, i * m + (k + 1) % m, ((i + 1) % n) * m + (k + 1) % m, ((i + 1) % n) * m + k) for i in range(n if closed else n - 1) for k in range(m)]
    if not closed: F += [tuple(range(m))[::-1], tuple(range((n - 1) * m, n * m))]
    return V, strip(F, V, n, m)


def girdle(S, c, ax, U, offs=lambda a: 0., seg=48, inside=True):
    """Points and normals where the plane through c (normal ax) leaves surface S; offs(angle) shifts along ax."""
    c, ax, U = (np.asarray(k, float) for k in (c, ax, U)); ax = ax / np.linalg.norm(ax); U = U - (U @ ax) * ax; U /= np.linalg.norm(U); W = np.cross(ax, U); P, N = [], []
    for a in np.linspace(0, 2 * np.pi, seg, endpoint=False):
        d = np.cos(a) * U + np.sin(a) * W; o = c + ax * offs(a); h = S.cast(o, d) if inside else S.cast(o + d * 200, -d)
        if h is None: q = S.t.find_nearest(tuple(o + d * 40)); h = (np.array(q[0]), d)
        P.append(h[0]); N.append(h[1] if h[1] @ d > 0 else d)
    P = np.array(P); N = np.array(N); N -= (N @ ax)[:, None] * ax; N /= np.linalg.norm(N, axis=1, keepdims=True)
    for _ in range(2): P = P * .5 + (np.roll(P, 1, 0) + np.roll(P, -1, 0)) * .25; N = N * .5 + (np.roll(N, 1, 0) + np.roll(N, -1, 0)) * .25
    return P, N


def collar(S, c, ax, planes, off=(0, .8, 1., .8, 0), seg=64, th=2.):
    """Smooth rib band between two parallel or tilted planes: planes = [centre point...] from the outer to the inner edge."""
    rows = [girdle(S, p, ax, (0, 1, 0), seg=seg) for p in planes]
    for P, N in rows:
        for _ in range(10): P[:] = (P + (np.roll(P, 1, 0) + np.roll(P, -1, 0)) / 2) / 2; N[:] = (N + (np.roll(N, 1, 0) + np.roll(N, -1, 0)) / 2) / 2
    V = np.vstack([P + N * o for (P, N), o in zip(rows, off)]); m = len(rows)
    F = [(i * seg + k, i * seg + (k + 1) % seg, (i + 1) * seg + (k + 1) % seg, (i + 1) * seg + k) for i in range(m - 1) for k in range(seg)]
    if (normals(V, F)[:seg] * rows[0][1]).sum() < 0: F = [f[::-1] for f in F]
    return thicken(V, F, 0, th)


def decal(S, p, pts, th=.6, off=0., rings=4, center=None, up=(0, 0, -1), n=48, scale=1., dome=0.):
    """Flat applique with a star-shaped outline (closed smooth curve through pts, x right / y down seen from outside)."""
    if LOW: rings, n, off = 5, few(n, .45, 8), off + 1.3
    q, nn, R, U = S.frame(p, up); C = catmull(np.array(pts, float), n + 1, True)[:-1] * scale; c = np.zeros(2) if center is None else np.array(center, float) * scale; V, h = [], []
    for k in [0] + list(range(1, rings + 1)):
        for x, y in (C if k else c[None]):
            z = c + (np.array([x, y]) - c) * (k / rings if not LOW else (0, .28, .54, .78, 1, 1.02)[k]); o = q + R * z[0] - U * z[1]; hit = S.cast(o + nn * 25, -nn); a, b = hit if hit else (o, nn)
            V.append(a + b * off); h.append(b * (th + dome * (1 - (k / rings) ** 2)))
    V = np.array(V); h = np.array(h); F = [(0, 1 + i, 1 + (i + 1) % n) for i in range(n)] + [(1 + (k - 1) * n + i, 1 + k * n + i, 1 + k * n + (i + 1) % n, 1 + (k - 1) * n + (i + 1) % n) for k in range(1, rings) for i in range(n)]
    if LOW:                                                        # one skirted sheet, turned outwards by hand (recalculation guesses wrong on flat shells)
        W = V + h; W[-n:] = (V - h * .6)[-n:]; q3 = W[list(F[0])]; F = [f[::-1] for f in F] if np.cross(q3[1] - q3[0], q3[2] - q3[0]) @ nn < 0 else F; G = Faces(F); G.keep = True; return W, G
    m = len(V); o = 1 + (rings - 1) * n; G = F + [(o + (i + 1) % n, o + i, o + i + m, o + (i + 1) % n + m) for i in range(n)]
    return np.vstack([V + h, V - h * .2]), G
