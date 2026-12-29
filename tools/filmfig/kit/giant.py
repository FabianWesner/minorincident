"""Bodies on the male base with a head and hands of their own size: the male mesh gives torso, legs and arms, the female mesh
(same topology) gives the source the face solver was written for. Fingers and palm follow joint positions read off the sheet."""
import numpy as np
from types import SimpleNamespace
from . import base, body, face
from .shape import sections, chain, smooth_lerp
from .base import HAND

FINGER = dict(index=(278, 283, 282), middle=(277, 279, 272), ring=(280, 274, 275), little=(281, 286, 276), thumb=(None, 285, 284))


def load():
    b = base.Body('GEO-body_male_stylized'); b.head_src = base.Body('GEO-body_female_stylized').src; b.parts = body.part_weights(b); return b


def centre(b, a, c): return b.src[b.border(a, c)].mean(0)


def finger_weights(b, it=2):
    """membership of palm / each finger inside the hand; the palm share runs a little into the root of each finger"""
    W = {}
    for f in ('palm', 'thumb', 'index', 'middle', 'ring', 'little'):
        w = np.zeros(len(b.co)); w[b.verts(f, only=True)] = 1; W[f] = w
    M = np.stack(list(W.values()), 1); none = M.sum(1) == 0; fore = np.zeros(len(b.co), bool); fore[b.verts('forearm', only=True)] = True; M[none | fore, 0] = 1
    ring = np.flatnonzero(none)                                         # border loops belong half to either side
    T = b.smooth_field(M, 7); M = b.smooth_field(M, it); M[:, 1] = T[:, 1]; M[:, 0] = np.where(T[:, 1] > .02, np.maximum(1 - M[:, 1:].sum(1), 0), M[:, 0]); M /= M.sum(1, keepdims=True); return dict(zip(W, M.T))


def hand(b, half, D):
    """half = left-side source points; returns sheet pixels. D: palm = [(source name or point, target px)...], thick; fingers = {name: (joints px, [widths mm->px scale])}"""
    ax = lambda p: np.asarray(p, float) * [1, -1, -1]; p = ax(half); FW = b.fw if hasattr(b, 'fw') else finger_weights(b); b.fw = FW
    # palm: affine through wrist and knuckle row, own thickness
    k = {f: ax(centre(b, 273, FINGER[f][0])) for f in ('index', 'middle', 'ring', 'little')}; w = ax(centre(b, 'forearm', 'palm'))
    T = {f: np.array(D['fingers'][f][0][0], float) for f in k}; tw = np.array(D['wrist'], float)
    v0, v1 = (k['middle'] + k['ring']) / 2 - w, (T['middle'] + T['ring']) / 2 - tw; u0, u1 = k['little'] - k['index'], (T['little'] - T['index']) * D.get('wide', 1.)
    n0 = np.cross(u0, v0); n0 /= np.linalg.norm(n0); n1 = np.cross(u1, v1); n1 /= np.linalg.norm(n1); A = np.stack([u1, v1, n1 * D['thick']], 1) @ np.linalg.inv(np.stack([u0, v0, n0], 1))
    out = FW['palm'][:, None] * ((p - w) @ A.T + tw)
    # the back of the hand is domed: the edge fingers sit lower than the middle ones (comes from the targets themselves)
    for f, (J, R) in D['fingers'].items():
        a, c, d = FINGER[f]; root = ax(centre(b, 359, 285)) if f == 'thumb' else k[f]; j2 = ax(centre(b, 285, 284)) if f == 'thumb' else ax(centre(b, a, c)); tipv = ax(b.src[[i for i in b.verts(f, only=True) if b.src[i, 0] > 0]])
        if f == 'thumb': e = (j2 - root) / np.linalg.norm(j2 - root); js = [root, j2, tipv[np.argmax(tipv @ e)]]
        else: j3 = ax(centre(b, c, d)); e = (j3 - j2) / np.linalg.norm(j3 - j2); t = tipv[np.argmax(tipv @ e)]; js = [root, j2, j3, j3 + e * ((t - j3) @ e)]
        out = out + FW[f][:, None] * bones(p, js, J, R)
    return out


def bones(p, Js, Jt, R, blend=.16):
    """like shape.chain, but every bone (the last too) has its own length and radius: R = scale per joint (px per metre)"""
    Js, Jt = np.array(Js, float), np.array(Jt, float); n = len(Js) - 1; pos, ts = [], []; from .shape import rot_between
    for i in range(n):
        d = Js[i + 1] - Js[i]; L = np.linalg.norm(d); a = d / L; dt = Jt[i + 1] - Jt[i]; at = dt / np.linalg.norm(dt); q = p - Js[i]; t = q @ a / L
        r = np.interp(t, [0, 1], [R[i], R[i + 1]]); pos.append(Jt[i] + np.outer(t, dt) + (q - np.outer(q @ a, a)) @ rot_between(a, at).T * r[:, None]); ts.append(t)
    W = np.zeros((len(p), n)); rest = np.ones(len(p))
    for i in range(n - 1, 0, -1):
        s = np.clip((ts[i] + blend) / (2 * blend), 0, 1); s = s * s * (3 - 2 * s); W[:, i] = rest * s; rest = rest * (1 - s)
    W[:, 0] = rest; return sum(W[:, i:i + 1] * pos[i] for i in range(n))


def positions(b, S, **over):
    """kit.body.positions for the male base. Same tables (TORSO, LEG, ARM); returns (metres, weights, torso map)"""
    S = SimpleNamespace(**{**{k: getattr(S, k) for k in ('TORSO', 'TORSO_Z', 'LEG', 'LEG_Z', 'ARM', 'HANDS', 'FACE', 'to_m')}, 'FORM': getattr(S, 'FORM', None), **over}); src = b.src; m = S.to_m; W = b.parts; pos = {}
    def rows(T):
        T = np.array(T, float); a = m(np.stack([T[:, 1], T[:, 3], T[:, 0]], 1)); c = m(np.stack([T[:, 2], T[:, 4], T[:, 0]], 1)); return np.stack([a[:, 2], a[:, 0], c[:, 0], a[:, 1], c[:, 1]], 1)
    zt = lambda Z: [(z, m(np.array([0, 0, y]))[2]) for z, y in Z]
    tv = b.verts('neck', 'belly', 'chest', only=True); hips = b.verts('thigh'); hips = hips[src[hips, 2] > .79]
    pos['torso'] = sections(src, src[np.r_[tv, hips]], zt(S.TORSO_Z), rows(S.TORSO), symmetric=True)
    L = src[:, 0] >= 0; lv = b.verts('thigh', 'shin', 'ankle', only=True); lv = lv[src[lv, 0] > 0]; sgn = np.where(L, 1, -1)[:, None] * np.array([1, 0, 0]) + [0, 1, 1]; half = src * sgn
    pos['leg'] = sections(half, src[lv], zt(S.LEG_Z), rows(S.LEG)) * sgn
    A = S.ARM; arm = chain(half, A['src'], m(np.array(A['dst'], float)), A['radius'], 1.)
    if not hasattr(b, 'hw'):
        w = np.zeros(len(src)); w[b.verts(*HAND, only=True)] = 1; b.hw = b.smooth_field(w, 12)
    h = hand(b, half, S.HANDS)
    if S.FORM: from . import fleshhand; h = fleshhand.pull(b, h, b.fw, S.FORM)
    pos['arm'] = (arm * (1 - b.hw)[:, None] + m(h) * b.hw[:, None]) * sgn
    F = S.FACE; z0, z1 = 1.331, 1.6132; y0, y1 = F['chin'][5][1], F['skull'][0][0]; q = b.head_src; T = np.array(F['skull']); dmax, dmin = T[:, 2].max(), T[:, 4].min()
    pos['head'] = m(np.stack([q[:, 0] * T[:, 1].max() / .0975, dmax - (q[:, 1] + .1455) * (dmax - dmin) / .2381, y0 - (q[:, 2] - z0) * (y0 - y1) / (z1 - z0)], 1))
    return sum(W[k][:, None] * pos[k] for k in pos), W, pos['torso']


def build(b, S, D=None):
    b.co, b.parts, b.neck = positions(b, S); b.symmetrize(); keep = b.src; b.src = b.head_src        # the face solver reads its landmarks from the female mesh
    b.head = face.build_head(b, D or S.FACE, S.to_m, S.to_px); b.src = keep; skew(b, D or S.FACE, S); zones(b, S, S.ZONES); bumps(b, S, S.BUMPS); return b


def skew(b, D, S):
    """one-sided brushes after the symmetric solve: a face that is lopsided looks alive (x, d, y, radius, vector)"""
    for x, d, y, r, vec in D.get('skew', []):
        px = S.to_px(b.co); f = np.exp(-(((px - [x, d, y]) / [r, r * 1.6, r]) ** 2).sum(1)); b.co = S.to_m(px + f[:, None] * np.array(vec, float))


def zones(b, S, table):
    """smoothing in balls (x, d, y, radius, rounds): takes the crease out of joints where two maps meet"""
    a, c = b.edges.T; n = len(b.co); deg = np.bincount(np.r_[a, c], minlength=n)[:, None]; px = S.to_px(b.co)
    def lap(P): s = np.zeros_like(P); np.add.at(s, a, P[c]); np.add.at(s, c, P[a]); return s / deg - P
    for x, d, y, r, it in table:
        w = sum(np.clip(1.6 - 1.6 * np.linalg.norm((px - [s * x, d, y]) / r, axis=1), 0, 1) for s in (1, -1))[:, None]; w = w * w * (3 - 2 * w)
        for _ in range(it): px = px + .5 * w * lap(px)
    b.co = S.to_m(px)


def bumps(b, S, table):
    """soft swellings along the surface normal: (x, d, y, radius, height)"""
    px = S.to_px(b.co); N = b.normals() * [1, -1, -1]
    for x, d, y, r, h in table:
        if x is None: k = np.flatnonzero(np.linalg.norm(px[:, 1:] - [d, y], axis=1) < 9); x = px[k, 0].max()      # on the outer side of the hand
        for s in (1, -1): px = px + N * (h * np.exp(-(((px - [s * x, d, y]) / r) ** 2).sum(1)))[:, None]
    b.co = S.to_m(px)


def creases(lines, limit=None):
    """displacement (P, N) -> P for the film mesh: fine valleys with raised lips along polylines (points, depth, width[, mirror])"""
    from .shape import catmull
    C = []
    for L in lines:
        p, h, w = np.array(L[0], float), L[1], L[2]
        for s in ((1, -1) if len(L) < 4 or L[3] else (1,)): C.append((catmull(p * [s, 1, 1], 26), h, w))
    env = np.sin(np.linspace(0, np.pi, 26)) ** .5
    def f(P, N):
        d = np.zeros(len(P))
        for c, h, w in C:
            m = np.flatnonzero(((P > c.min(0) - 5 * w) & (P < c.max(0) + 5 * w)).all(1))
            if not len(m): continue
            r = np.linalg.norm(P[m][:, None] - c[None], axis=2); k = r.argmin(1); r = r.min(1); d[m] += -h * env[k] * (np.exp(-(r / w) ** 2) - .55 * np.exp(-((r - 2. * w) / (1.1 * w)) ** 2))
        return P + N * d[:, None]
    return f
