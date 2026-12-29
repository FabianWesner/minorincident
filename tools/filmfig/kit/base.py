"""The CC0 stylised body of Blender Studio as plain numpy data, with its face sets, loops and named landmarks.

Face sets of GEO-body_*_stylized are the same for the female and the male mesh, so everything here works for both.
"""
import os
import bpy, bmesh
import numpy as np

BUNDLE = os.environ.get('MI_PIXAR', '/Users/wesner/Workspace/mi-pixar') + '/base/bundle/human-base-meshes-bundle-v1.4.1/human_base_meshes_bundle.blend'

# face sets by meaning
FS = dict(neck=[6], socket=[27], lid=[28], eyebag=[37], ear=[29], skull=[44], nose=[45], jaw=[46],
          mouthbag=[47, 48, 49], thigh=[256], shin=[257], belly=[258], chest=[259], shoulder=[260],
          forearm=[262], upperarm=[263], palm=[273, 359], ankle=[288], foot=[316, 317, 318, 319, 320, 321, 322],
          thumb=[285, 284], index=[278, 283, 282], middle=[277, 279, 272], ring=[280, 274, 275], little=[281, 286, 276])
HEAD = ['socket', 'lid', 'eyebag', 'ear', 'skull', 'nose', 'jaw', 'mouthbag']
HAND = ['palm', 'thumb', 'index', 'middle', 'ring', 'little']


class Body:
    """co: (n,3) positions; faces: list of tuples; fs: face set per face; uv: per loop."""

    def __init__(self, name='GEO-body_female_stylized'):
        with bpy.data.libraries.load(BUNDLE) as (s, d):
            d.objects = [name]
        me = d.objects[0].data; bpy.data.objects.remove(d.objects[0])
        n = len(me.vertices)
        self.co = np.zeros(n * 3); me.vertices.foreach_get('co', self.co); self.co = self.co.reshape(-1, 3)
        self.src = self.co.copy()
        self.faces = [tuple(p.vertices) for p in me.polygons]
        self.fs = np.zeros(len(self.faces), int)
        me.attributes['.sculpt_face_set'].data.foreach_get('value', self.fs)
        self.uv = np.zeros(len(me.loops) * 2); me.uv_layers[0].data.foreach_get('uv', self.uv)
        self.uv = self.uv.reshape(-1, 2)
        self.edges = np.zeros(len(me.edges) * 2, int); me.edges.foreach_get('vertices', self.edges)
        self.edges = self.edges.reshape(-1, 2)
        self.vsets = [set() for _ in range(n)]
        for p, k in zip(self.faces, self.fs):
            for v in p: self.vsets[v].add(int(k))
        self.nb = [[] for _ in range(n)]
        for a, b in self.edges: self.nb[a].append(int(b)); self.nb[b].append(int(a))
        self.vf = [[] for _ in range(n)]
        for i, p in enumerate(self.faces):
            for v in p: self.vf[v].append(i)
        # mirror map
        key = {tuple(np.round(c, 4)): i for i, c in enumerate(self.co)}
        self.mir = np.zeros(n, int)
        for i, c in enumerate(self.co):
            j = key.get((round(-c[0], 4) + 0.0, round(c[1], 4), round(c[2], 4)))
            if j is None: j = int(np.argmin(((self.co - c * [-1, 1, 1]) ** 2).sum(1)))
            self.mir[i] = j

    def verts(self, *names, only=False):
        """Vertex ids touching (or only touching) the named regions."""
        ids = set(k for n in names for k in FS[n])
        if only: return np.array([i for i, s in enumerate(self.vsets) if s <= ids])
        return np.array([i for i, s in enumerate(self.vsets) if s & ids])

    def border(self, a, b, left=True):
        A, B = set(FS.get(a, [a])), set(FS.get(b, [b]))
        return [i for i, s in enumerate(self.vsets) if s & A and s & B and (not left or self.src[i, 0] > 1e-5)]

    def straight(self, a, b, n):
        """Walk n vertices along the edge flow, starting with the edge a-b (needs 4-valent vertices)."""
        out = [a, b]
        while len(out) < n:
            p, c = out[-2], out[-1]
            fp = [f for f in self.vf[c] if p in self.faces[f]]
            bad = set(v for f in fp for v in self.faces[f])
            nx = [v for v in self.nb[c] if v not in bad]
            if len(nx) != 1: break
            out.append(nx[0])
        return out

    def midline(self):
        """Ordered loop of the centre plane, from the crown over the face down and up the back."""
        S = set(np.flatnonzero(np.abs(self.src[:, 0]) < 1e-5))
        st = max(S, key=lambda i: self.src[i, 2])
        path = [st, min([j for j in self.nb[st] if j in S], key=lambda i: self.src[i, 1])]
        while True:
            c = [j for j in self.nb[path[-1]] if j in S and j not in path]
            if not c: return path
            path.append(c[0])

    def symmetrize(self):
        self.co = (self.co + self.co[self.mir] * [-1, 1, 1]) / 2

    def smooth_field(self, w, it=10, lock=None):
        """Diffuse a per-vertex field over the mesh."""
        a, b = self.edges.T
        deg = np.bincount(np.r_[a, b], minlength=len(self.co)).astype(float)
        w = w.astype(float).copy(); w0 = w.copy()
        for _ in range(it):
            s = np.zeros_like(w); np.add.at(s, a, w[b]); np.add.at(s, b, w[a])
            w = .5 * w + .5 * (s.T / deg).T
            if lock is not None: w[lock] = w0[lock]
        return w

    def normals(self, co=None):
        co = self.co if co is None else co
        q = np.array([f if len(f) == 4 else f + (f[2],) for f in self.faces])
        nr = np.cross(co[q[:, 2]] - co[q[:, 0]], co[q[:, 3]] - co[q[:, 1]])
        out = np.zeros_like(co)
        for k in range(4): np.add.at(out, q[:, k], nr)
        return out / np.maximum(np.linalg.norm(out, axis=1, keepdims=True), 1e-12)


def make_object(name, co, faces, uv=None, col=None, smooth=True):
    me = bpy.data.meshes.new(name)
    me.from_pydata([tuple(map(float, c)) for c in co], [], [tuple(int(i) for i in f) for f in faces])
    if uv is not None:
        l = me.uv_layers.new(name='UVMap'); l.data.foreach_set('uv', np.asarray(uv, float).ravel())
    if smooth: me.polygons.foreach_set('use_smooth', [True] * len(me.polygons))
    me.update()
    o = bpy.data.objects.new(name, me)
    (col or bpy.context.scene.collection).objects.link(o)
    return o
