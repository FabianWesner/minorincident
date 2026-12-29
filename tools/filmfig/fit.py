"""Clothes on a body as clay pictures, without Blender (see fit.sh): stands in for the few Blender classes the kit needs to sew, and reads the base meshes from the .blend file itself."""
import io, os, pickle, re, struct, sys, tempfile, time, types
from pathlib import Path
import numpy as np

HERE = Path(os.environ.get('KIT') or Path(__file__).parent).resolve(); sys.path.insert(0, str(HERE))


# ---- what the kit takes from Blender ----
class BVHTree:
    """brute force with a coarse grid of triangle boxes; same answers as Blender's, slower"""
    @classmethod
    def FromPolygons(c, V, F, **k):
        s = c(); V = np.array(V, float); T, I = [], []
        for i, f in enumerate(F):
            for q in range(1, len(f) - 1): T.append((f[0], f[q], f[q + 1])); I.append(i)
        T = np.array(T); s.I = np.array(I); s.a = V[T[:, 0]]; s.e1 = V[T[:, 1]] - s.a; s.e2 = V[T[:, 2]] - s.a; s.n = np.cross(s.e1, s.e2); l = np.linalg.norm(s.n, axis=1, keepdims=True); s.n = s.n / np.maximum(l, 1e-12)
        P = np.stack([s.a, s.a + s.e1, s.a + s.e2]); s.c = P.mean(0); s.r = np.linalg.norm(P - s.c, axis=2).max(0); return s
    def ray_cast(s, o, d, far=1e30):
        o, d = np.array(o, float), np.array(d, float); d = d / np.linalg.norm(d); w = s.c - o; q = w - np.outer(w @ d, d); j = np.flatnonzero((q * q).sum(1) <= (s.r + 1e-6) ** 2)
        if not len(j): return None, None, None, None
        e1, e2 = s.e1[j], s.e2[j]; p = np.cross(d, e2); det = (e1 * p).sum(1); ok = np.abs(det) > 1e-14; inv = 1 / np.where(ok, det, 1); t = o - s.a[j]; u = (t * p).sum(1) * inv; qv = np.cross(t, e1); v = (qv @ d) * inv; z = (e2 * qv).sum(1) * inv; ok &= (u >= -1e-7) & (v >= -1e-7) & (u + v <= 1 + 1e-7) & (z > 1e-7) & (z < far)
        if not ok.any(): return None, None, None, None
        z = np.where(ok, z, np.inf); k = int(np.argmin(z)); return tuple(o + d * z[k]), tuple(s.n[j[k]]), int(s.I[j[k]]), float(z[k])
    def find_nearest(s, p, far=1e30):
        p = np.array(p, float); d = np.linalg.norm(s.c - p, axis=1); j = np.flatnonzero(d - s.r <= (d + s.r).min() + 1e-9); a, e1, e2 = s.a[j], s.e1[j], s.e2[j]; w = p - a; d1, d2 = (e1 * w).sum(1), (e2 * w).sum(1); a11, a12, a22 = (e1 * e1).sum(1), (e1 * e2).sum(1), (e2 * e2).sum(1); D = np.maximum(a11 * a22 - a12 ** 2, 1e-18); u, v = (a22 * d1 - a12 * d2) / D, (a11 * d2 - a12 * d1) / D; inn = (u >= 0) & (v >= 0) & (u + v <= 1)
        C = [a + e1 * np.clip(d1 / np.maximum(a11, 1e-18), 0, 1)[:, None], a + e2 * np.clip(d2 / np.maximum(a22, 1e-18), 0, 1)[:, None]]; e3 = e2 - e1; C.append(a + e1 + e3 * np.clip(((w - e1) * e3).sum(1) / np.maximum((e3 * e3).sum(1), 1e-18), 0, 1)[:, None]); C.append(np.where(inn[:, None], a + e1 * u[:, None] + e2 * v[:, None], 1e9)); C = np.array(C); L = np.linalg.norm(C - p, axis=2); i, k = np.unravel_index(L.argmin(), L.shape); return tuple(C[i, k]), tuple(s.n[j[k]]), int(s.I[j[k]]), float(L[i, k])


class KDTree:
    """nearest points, brute force"""
    def __init__(s, n): s.p, s.i = [], []
    def insert(s, p, i): s.p.append(tuple(p)); s.i.append(i)
    def balance(s): s.P = np.array(s.p, float)
    def find_n(s, p, n): d = np.linalg.norm(s.P - np.array(p, float), axis=1); k = np.argsort(d)[:n]; return [(tuple(s.P[j]), s.i[j], float(d[j])) for j in k]
    def find(s, p): return s.find_n(p, 1)[0]
    def find_range(s, p, r): d = np.linalg.norm(s.P - np.array(p, float), axis=1); return [(tuple(s.P[j]), s.i[j], float(d[j])) for j in np.flatnonzero(d <= r)]


class Vector(tuple):
    def __new__(cls, v): return super().__new__(cls, (float(x) for x in v))


class Any:
    """anything else of Blender: may be named and called while modules load, does nothing"""
    def __getattr__(self, k): return Any()
    def __call__(self, *a, **k): return Any()


def module(name, **k): m = sys.modules[name] = types.ModuleType(name); m.__dict__.update(k); return m


module('mathutils', Vector=Vector, Matrix=Any, Quaternion=Any, Euler=Any).__path__ = []; module('mathutils.bvhtree', BVHTree=BVHTree); module('mathutils.kdtree', KDTree=KDTree)
module('bpy', data=Any(), ops=Any(), context=Any(), app=Any()).__path__ = []; module('bpy.types'); module('bpy.props'); module('bmesh')
from kit import base, body, recipe, wear as W          # noqa: E402


# ---- the base meshes ----
def meshes(path):
    """the bodies in a .blend file as {name: mesh}: file blocks, then the table of its structs (DNA1), then the layers of each mesh"""
    f = open(path, 'rb').read()
    if f[:4] == b'\x28\xb5\x2f\xfd': import zstandard; f = zstandard.ZstdDecompressor().stream_reader(io.BytesIO(f), read_across_frames=True).read()
    p, B, dna = 12, [], None
    while p < len(f):
        code, ln, old, _, _ = struct.unpack_from('<4sIQII', f, p); p += 24; B.append((code.rstrip(b'\0'), ln, old, p)); dna = f[p:p + ln] if code == b'DNA1' else dna; p += ln
        if code == b'ENDB': break
    q = 8; n = struct.unpack_from('<I', dna, q)[0]; q += 4; names = []
    for _ in range(n): e = dna.index(b'\0', q); names.append(dna[q:e].decode()); q = e + 1
    q = (q + 3) & ~3; q += 4; n = struct.unpack_from('<I', dna, q)[0]; q += 4; types_ = []
    for _ in range(n): e = dna.index(b'\0', q); types_.append(dna[q:e].decode()); q = e + 1
    q = (q + 3) & ~3; q += 4; size = struct.unpack_from(f'<{n}H', dna, q); q += 2 * n; q = (q + 3) & ~3; q += 4; n = struct.unpack_from('<I', dna, q)[0]; q += 4; ST = {}
    for _ in range(n):
        t, k = struct.unpack_from('<HH', dna, q); q += 4; o = 0; L = {}
        for _ in range(k):
            a, b = struct.unpack_from('<HH', dna, q); q += 4; nm = names[b]; mul = int(np.prod([int(x) for x in re.findall(r'\[(\d+)\]', nm)] or [1])); sz = 8 if nm[0] in '*(' else size[a]; L[nm.split('[')[0].strip('*()')] = (o,); o += sz * mul
        ST[types_[t]] = L
    at = {b[2]: b for b in B}; M = ST['Mesh']; get = lambda o, s, k, t: struct.unpack_from('<' + t, f, o + ST[s][k][0])[0]; name_ = lambda o, n: f[o:o + n].split(b'\0')[0].decode(); step = size[types_.index('CustomDataLayer')]; out = {}
    for code, _, _, o in B:
        name = name_(o + M['id'][0] + ST['ID']['name'][0] + 2, 60) if code == b'ME' else ''
        if not re.fullmatch(r'GEO-body_.*_stylized', name): continue
        layer = {}
        for cd in ('vdata', 'edata', 'pdata', 'ldata'):
            c = o + M[cd][0]; lb = at.get(get(c, 'CustomData', 'layers', 'Q'))
            for i in range(get(c, 'CustomData', 'totlayer', 'i') if lb else 0): x = lb[3] + i * step; d = at.get(get(x, 'CustomDataLayer', 'data', 'Q')); layer[name_(x + ST['CustomDataLayer']['name'][0], 68)] = (get(x, 'CustomDataLayer', 'type', 'i'), d)
        arr = lambda k, t: np.frombuffer(f, t, layer[k][1][1] // np.dtype(t).itemsize, layer[k][1][3]); n = get(o, 'Mesh', 'totpoly', 'i'); off = np.frombuffer(f, '<i4', n + 1, at[get(o, 'Mesh', 'poly_offset_indices', 'Q')][3]); cv = arr('.corner_vert', '<i4').tolist()
        uv = next(k for k, (t, d) in layer.items() if t == 49 and d and k[0] != '.'); out[name] = dict(co=arr('position', '<f4').reshape(-1, 3).astype(float), faces=[tuple(cv[off[i]:off[i + 1]]) for i in range(n)], fs=arr('.sculpt_face_set', '<i4').astype(int), uv=arr(uv, '<f4').reshape(-1, 2).astype(float), edges=arr('.edge_verts', '<i4').reshape(-1, 2).astype(int))
    return out


def load(self, name='GEO-body_female_stylized'):
    """in the place of base.Body.__init__"""
    keep = Path(tempfile.gettempdir()) / f'filmfig-fit-{os.getuid()}.pickle'
    if not keep.exists() or keep.stat().st_mtime < max(Path(base.BUNDLE).stat().st_mtime, Path(__file__).stat().st_mtime): new = keep.with_suffix(f'.{os.getpid()}'); new.write_bytes(pickle.dumps(meshes(base.BUNDLE))); new.replace(keep)
    D = pickle.loads(keep.read_bytes())[name]; self.__dict__.update(D); n = len(self.co); self.src = self.co.copy(); self.vsets = [set() for _ in range(n)]; self.nb = [[] for _ in range(n)]; self.vf = [[] for _ in range(n)]
    for i, (p, k) in enumerate(zip(self.faces, self.fs)):
        for v in p: self.vsets[v].add(int(k)); self.vf[v].append(i)
    for a, b in self.edges: self.nb[a].append(int(b)); self.nb[b].append(int(a))
    key = {tuple(np.round(c, 4)): i for i, c in enumerate(self.co)}; self.mir = np.zeros(n, int)
    for i, c in enumerate(self.co): j = key.get((round(-c[0], 4) + 0.0, round(c[1], 4), round(c[2], 4))); self.mir[i] = j if j is not None else int(np.argmin(((self.co - c * [-1, 1, 1]) ** 2).sum(1)))


base.Body.__init__ = load


# ---- drawing ----
def col(h): return np.array([int(h[i:i + 2], 16) for i in (1, 3, 5)]) / 255


def draw(meshes, mid, tall, view, size=700):
    """meshes = [(V metres, F, rgb)]; view = direction from which one looks"""
    d = np.array(view, float); d /= np.linalg.norm(d); r = np.cross([0, 0, 1.], d); r /= np.linalg.norm(r); u = np.cross(d, r); img = np.ones((size, size, 3)) * .32; zb = np.full((size, size), -1e9); sc = size / tall; sun = (d * .55 + u * .65 - r * .5); sun /= np.linalg.norm(sun)
    for V, F, c in meshes:
        V = np.asarray(V, float); N = W.normals(V, F); T = W.tri(F); P = np.stack([(V - mid) @ r * sc + size / 2, size / 2 - (V - mid) @ u * sc, (V - mid) @ d], 1); lum = .28 + .72 * np.clip(N @ sun, 0, 1) ; back = N @ d
        A, B, C = P[T[:, 0]], P[T[:, 1]], P[T[:, 2]]; lo = np.floor(np.minimum(np.minimum(A, B), C)[:, :2]).astype(int); hi = np.ceil(np.maximum(np.maximum(A, B), C)[:, :2]).astype(int); ar = (B[:, 0] - A[:, 0]) * (C[:, 1] - A[:, 1]) - (B[:, 1] - A[:, 1]) * (C[:, 0] - A[:, 0]); on = (hi[:, 0] >= 0) & (hi[:, 1] >= 0) & (lo[:, 0] < size) & (lo[:, 1] < size) & (np.abs(ar) > 1e-9)
        for t in np.flatnonzero(on):
            x0, y0 = max(lo[t, 0], 0), max(lo[t, 1], 0); x1, y1 = min(hi[t, 0], size - 1), min(hi[t, 1], size - 1)
            if x1 < x0 or y1 < y0: continue
            X, Y = np.meshgrid(np.arange(x0, x1 + 1) + .5, np.arange(y0, y1 + 1) + .5); a, b, q = A[t], B[t], C[t]; w1 = ((b[0] - X) * (q[1] - Y) - (b[1] - Y) * (q[0] - X)) / ar[t]; w2 = ((q[0] - X) * (a[1] - Y) - (q[1] - Y) * (a[0] - X)) / ar[t]; w3 = 1 - w1 - w2; m = (w1 >= -1e-6) & (w2 >= -1e-6) & (w3 >= -1e-6)
            if not m.any(): continue
            z = w1 * a[2] + w2 * b[2] + w3 * q[2]; Z = zb[y0:y1 + 1, x0:x1 + 1]; m &= z > Z; Z[m] = z[m]; i, j, k = T[t]; l = w1 * lum[i] + w2 * lum[j] + w3 * lum[k]; f = back[[i, j, k]].mean() > 0; img[y0:y1 + 1, x0:x1 + 1][m] = (c * l[m][:, None]) if f else np.array([.75, .1, .6]) * .6          # inside of a sheet = pink
    return np.clip(img, 0, 1)


def finer(V, F, n):
    for _ in range(n):
        V = np.asarray(V, float); m = len(V); fp = np.array([V[list(f)].mean(0) for f in F]); E = {}; cnt = {}; ends = []
        for i, f in enumerate(F):
            for a, b in zip(f, tuple(f[1:]) + (f[0],)): k = (min(a, b), max(a, b)); E.setdefault(k, []).append(i)
        ix = {k: m + len(F) + j for j, k in enumerate(E)}; ep = np.array([(V[a] + V[b]) / 2 if len(L) != 2 else (V[a] + V[b] + fp[L[0]] + fp[L[1]]) / 4 for (a, b), L in E.items()]); val = np.zeros(m); R = np.zeros((m, 3)); Q = np.zeros((m, 3)); q = np.zeros(m); bd = np.zeros(m); bs = np.zeros((m, 3))
        for i, f in enumerate(F):
            for a in f: Q[a] += fp[i]; q[a] += 1
        for (a, b), L in E.items():
            c = (V[a] + V[b]) / 2
            for v in (a, b): R[v] += c; val[v] += 1; 
            if len(L) != 2: bs[a] += c; bs[b] += c; bd[a] += 1; bd[b] += 1
        g = np.maximum(val, 1)[:, None]; N = (Q / np.maximum(q, 1)[:, None] + 2 * R / g + (g - 3) * V) / g; N = np.where((bd >= 2)[:, None], (bs / np.maximum(bd, 1)[:, None] + V) / 2, np.where((q == 0)[:, None], V, N)); G = []
        for i, f in enumerate(F):
            k = len(f); G += [(f[j], ix[tuple(sorted((f[j], f[(j + 1) % k])))], m + i, ix[tuple(sorted((f[j - 1], f[j])))]) for j in range(k)]
        V = np.vstack([N, fp, ep]); F = G
    return V, F


def png(path, a):
    import OpenImageIO as o; h, w = a.shape[:2]; f = o.ImageOutput.create(path); f.open(path, o.ImageSpec(w, h, 3, 'uint8')); f.write_image((a ** .8 * 255).astype(np.uint8)); f.close()


def outward(V, F):
    """a closed body whose faces look inwards is turned (Blender does that on its own)"""
    T = W.tri(F); E = np.sort(np.concatenate([T[:, [0, 1]], T[:, [1, 2]], T[:, [2, 0]]]), 1); _, n = np.unique(E, axis=0, return_counts=True); V = np.asarray(V, float) - np.mean(V, 0); return [tuple(f)[::-1] for f in F] if (n == 2).mean() > .9 and np.einsum('ij,ij', V[T[:, 0]], np.cross(V[T[:, 1]], V[T[:, 2]])) < 0 else F


def sew(R, film):
    from kit import wardrobe; from kit.parts import Parts
    p = Parts(R); b = p.body(film); M = body.Measure(b); s = wardrobe.Tailor(M, film, R['outfit']); out = [(n, wardrobe.make(n, D, s)) for n, D in R['outfit']]; owner = {}; twice = sorted({f'{n} and {owner[q.name]}: {q.name}' for n, r in out for q in r.pieces if owner.setdefault(q.name, n) != n and not q.host}); print('BAD  the build stops here, two parts have a piece of one name;', *twice) if twice else None; hid, under = np.zeros(len(b.co), bool), np.zeros(len(b.co)); from kit.wardrobe.outfit import CLOTHS
    for _, r in out: hid = hid | (r.hides if r.hides is not None else False); under = np.maximum(under, r.under if r.under is not None else 0)
    b.co = b.co - b.normals() * (under * (1 - getattr(b, 'unshod', 0)))[:, None]; L = [(b.co, [f for f in b.faces if not all(hid[i] for i in f)], np.array([.85, .62, .5]))]
    for _, r in out:
        for q in r.pieces:
            c = r.mats[q.mat].get('color', '#999999'); c = c if c[0] == '#' else r.mats.get(c, CLOTHS.get(c, {})).get('color', '#999999'); V, F = finer(q.V, list(q.F), q.sub) if film else (q.V, list(q.F)); V = q.press(V, W.normals(V, F)) if film and getattr(q, 'press', None) is not None else V; L.append((V, outward(V, F), col(c) * .8 + .15))
    return b, M, out, L


VIEW = dict(front=(0, -1, .05), back=(0, 1, .05), side=(1, 0, .05), f34=(.7, -1, .25), b34=(.7, 1, .25), low=(.6, -1, -.5), top=(.3, -1, 1.2), inner=(-1, -.3, .1))


if __name__ == '__main__':
    A = sys.argv[1:]; opt = dict(a.split('=', 1) for a in A if '=' in a); film = 'film' in A; t = time.time(); R = recipe.load(A[1]); only = opt.get('only', '').split(','); R['outfit'] = [q for q in R['outfit'] if only == [''] or q[0] in only]
    if 'body' in opt: R['body'] = {'base': opt['body']}
    b, M, out, L = sew(R, film)
    for p, r in out: print(p, {q.name + ('*' if q.host else ''): sum(len(f) - 2 for f in q.F) for q in r.pieces})
    k = M.k * np.array([1, -1, -1]); high = b.co[:, 2].max(); at = opt.get('at'); mid = np.array([0, 0, high / 2]) if not at else M.J[at] * k if at in M.J else M.J[at[:-1] + 'L'] * k * [-1, 1, 1]; views = opt.get('views', 'f34,b34,side').split(',')
    png(A[0], np.concatenate([draw(L, mid + [0, 0, float(opt.get('dz', 0))], float(opt.get('tall', high * 1.08)), VIEW[v], int(opt.get('size', 600))) for v in views], 1)); print(f'{A[0]}: {time.time() - t:.0f} s')
