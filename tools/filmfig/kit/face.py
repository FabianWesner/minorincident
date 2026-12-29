"""Head sculpt from a design dictionary (all numbers in sheet pixels)."""
import numpy as np
from .shape import smooth_lerp, relax, catmull, lerp

# centre-plane vertices of the base head, crown -> neck (same ids in the female and male mesh)
MID = dict(nose=[792, 791, 800, 1048, 1065, 1049, 785, 784, 788, 789, 787, 786, 1051, 1052, 1050],
           upper_lip=[807, 776, 779, 783, 781, 773, 798, 797],
           lower_lip=[1838, 808, 777, 778, 782, 780, 775],
           chin=[799, 774, 802, 803, 801, 749, 1001, 1012, 201, 205, 204, 210])
EYE_SRC = np.array([.0477, -.0785, 1.4635])


class HeadSurface:
    """Skull and cheeks as horizontal super-ellipses: row = (y, halfwidth, dfront, dside, dback, exponent)."""

    def __init__(self, rows): self.T = np.array(rows, float)

    def row(self, y): return smooth_lerp(y, self.T[:, 0], self.T[:, 1:])

    def at(self, phi, y):
        w, df, ds, db, p = self.row(y).T
        s, c = np.abs(np.sin(phi)), np.abs(np.cos(phi))
        pp = np.where(np.cos(phi) > 0, p, 2.1)
        r = (s ** pp + c ** pp) ** (-1 / pp)
        d = ds + r * np.cos(phi) * np.where(np.cos(phi) > 0, df - ds, ds - db)
        return np.stack([r * np.sin(phi) * w, d, y * np.ones_like(d)], -1)

    def depth(self, x, y):
        """front depth at lateral x"""
        w, df, ds, db, p = self.row(np.asarray(y, float)).T
        return ds + (df - ds) * np.maximum(1 - np.minimum(np.abs(x) / np.maximum(w, 1e-6), 1) ** p, 0) ** (1 / p)


def eye_dir(dx, dy, R):
    """front projection (px) on the ball -> yaw, pitch"""
    p = np.arcsin(np.clip(dy / R, -.97, .97)); return np.arcsin(np.clip(dx / (R * np.cos(p)), -.97, .97)), p


def on_ball(c, yaw, pitch, r):
    """sheet coordinates (x, depth, y) of a direction on the ball"""
    return np.stack([c[0] + r * np.cos(pitch) * np.sin(yaw), c[1] + r * np.cos(pitch) * np.cos(yaw), c[2] - r * np.sin(pitch)], -1)


def lid_columns(b):
    """36 columns [inner rim, mid, outer rim, socket rings...] of the left eye, split into upper and lower lid,
    each ordered from the inner to the outer corner."""
    inner = b.border('lid', 'eyebag'); S = set(inner)
    cols = {}
    for v in inner:
        n = [j for j in b.nb[v] if j not in S and 28 in b.vsets[j]]
        cols[v] = b.straight(v, n[0], 7)
    order = [min(inner, key=lambda i: b.src[i, 0] + .4 * b.src[i, 2])]
    first = sorted([j for j in b.nb[order[0]] if j in S], key=lambda i: -b.src[i, 2])[0]
    order.append(first)
    while True:
        n = [j for j in b.nb[order[-1]] if j in S and j not in order]
        if not n: break
        order.append(n[0])
    k = int(np.argmax([b.src[i, 0] for i in order]))
    up = order[:k + 1]; lo = [order[0]] + order[k:][::-1]
    return [cols[i] for i in up], [cols[i] for i in lo]


def build_head(b, D, to_m, to_px):
    """b.co already holds a rough affine head (metres). Returns the new positions of head vertices in b.co."""
    H = HeadSurface(D['skull'])
    src = b.src
    n = len(src)
    head = b.verts('socket', 'lid', 'ear', 'skull', 'nose', 'jaw', 'mouthbag')
    neck = b.verts('neck')
    ids = np.unique(np.r_[head, neck])
    bag = set(b.verts('eyebag', only=True).tolist())
    ids = np.array([i for i in ids if i not in bag])
    rest = b.co.copy()
    detail = np.full(n, D.get('detail', .25)); hard = {}

    def put(v, x, d, y, w=1.):
        """sheet point for a left/centre vertex, mirrored automatically"""
        m = to_m(np.array([x, d, y], float)); hard[v] = (m, w)
        if b.mir[v] != v: hard[b.mir[v]] = (m * [-1, 1, 1], w)

    zm = np.array(D['zmap'], float)
    ymap = lambda z: smooth_lerp(z, zm[:, 0], zm[:, 1])
    lidskin = set(v for cols in lid_columns(b) for c in cols for v in c[:5])
    # 1 skull, forehead, cheeks and jaw on the section surface
    skin = b.verts('skull', 'jaw', 'socket')
    q = src[skin]; zs = np.linspace(1.331, 1.612, 30); ws, fr, bk = [], [], []
    sk = src[b.verts('skull', 'jaw', only=True)]
    for z in zs:
        s = sk[np.abs(sk[:, 2] - z) < .010]
        ws.append(np.abs(s[:, 0]).max()); fr.append(s[:, 1].min()); bk.append(max(s[:, 1].max(), .02))
    ws, fr, bk = (np.interp(q[:, 2], zs, a) for a in (ws, fr, bk))
    side = -.03
    phi = np.arctan2(q[:, 0] / ws, np.where(q[:, 1] < side, (side - q[:, 1]) / (side - fr), (side - q[:, 1]) / (bk - side)))
    y = ymap(q[:, 2]); T = H.at(phi, y)
    ear = src[b.verts('ear')]
    for v, t, f, yy in zip(skin, T, phi, y):
        if src[v, 0] < -1e-6 or b.vsets[v] & {47, 48, 49, 45, 28, 6}: continue
        front = abs(f) < np.pi / 2
        if yy > D['jaw_limit'](abs(f)): continue
        w = .08 if front else .05
        if v in lidskin: continue
        if front and D['eye']['y'] - 17 < yy < D['eye']['y'] + 11 and t[0] < D['eye']['x'] + 6: continue   # free slope from nose bridge to inner corner
        put(v, *t, w)
    # 2 centre line
    for part in ('nose', 'upper_lip', 'lower_lip', 'chin'):
        for v, (d, yy) in list(zip(MID[part], D[part]))[:3 if part == 'nose' else None]: put(v, 0, d, yy, 4)
    # 3 nose: a soft button. The nose patch (a disc) is laid out flat without folds (Tutte embedding inside an
    #   ellipse), then raised as a height field, so nothing of the base's nostrils and wing creases survives
    nv = b.verts('nose'); ring = set(b.border('nose', 'skull', left=False)); prof = np.array(D['nose'], float); o = np.argsort(prof[:, 1])
    path = [MID['nose'][3]]
    while len(path) < len(ring):
        path.append(max((j for j in b.nb[path[-1]] if j in ring and j not in path), key=lambda j: src[j, 0] if len(path) == 1 else 0))
    p_ = np.vstack([src[path], src[path[:1]]]); s_ = np.r_[0, np.cumsum(np.linalg.norm(np.diff(p_, axis=0), axis=1))]; s_ = s_[:-1] / s_[-1] * 2 * np.pi
    P2 = {v: (D['nose_half'] * np.sin(a), D['nose_mid'][0] - D['nose_mid'][1] * np.cos(a)) for v, a in zip(path, s_)}
    ins = [v for v in nv if v not in ring]; ix = {v: i for i, v in enumerate(ins)}
    A_ = np.zeros((len(ins),) * 2); B_ = np.zeros((len(ins), 2))
    for v, i in ix.items():
        A_[i, i] = len(b.nb[v])
        for j in b.nb[v]:
            if j in ix: A_[i, ix[j]] = -1
            else: B_[i] += P2[j]
    for v, q_ in zip(ins, np.linalg.solve(A_, B_)): P2[v] = q_
    for v, (x, yy) in P2.items():
        detail[v] = 0
        if x < -1e-6: continue
        w = np.interp(yy, *np.array(D['nose_width'], float).T); e = max(np.interp(yy, prof[o, 1], prof[o, 0]) - H.depth(0, yy), 0)
        put(v, x if abs(src[v, 0]) > 1e-5 else 0, H.depth(x, yy) + e * max(1 - (x / w) ** 2, 0) ** 1.5, yy, 2)
    # 4 lips: rows follow the centre line profile, spread along the mouth curve
    M = D['mouth']; corner = [v for v in b.border('jaw', 'mouthbag') if 44 in b.vsets[v]][0]
    xc = src[corner, 0]
    for key, other, keep in (('upper_lip', 44, 5), ('lower_lip', 46, 5)):
        prof = np.array(D[key], float)
        for v in b.border('skull' if other == 44 else 'jaw', 'mouthbag'):
            if v == corner: continue
            nx = [j for j in b.nb[v] if other in b.vsets[j] and not b.vsets[j] & {47, 48}]
            if not nx: continue
            col = b.straight(v, nx[0], keep); t = min(src[v, 0] / xc, 1)
            x = M['half'] * t ** M.get('spread', 1.); lift = M['smile'] * t ** 2.2; full = max(1 - t ** 2, 0) ** M.get('full', .6)
            rim = prof[0, 1] - (M.get('open', 0) * (1 - max(1 - t ** 2, 0) ** .55) if other == 46 else 0)      # an open mouth is an arc, not a box
            drop = H.depth(0, prof[0, 1]) - H.depth(x, prof[0, 1])
            for r, c in enumerate(col):
                d = prof[0, 0] + (prof[r, 0] - prof[0, 0]) * full - drop - M['tuck'] * t ** 3
                put(c, x, d, rim + (prof[r, 1] - prof[0, 1]) * full - lift, 2)
    put(corner, M['half'], H.depth(M['half'], D['upper_lip'][0][1]) - M['tuck'] - 1.5, D['upper_lip'][0][1] - M['smile'], 3)
    # 5 lids on the eyeball
    E = D['eye']; c = np.array([E['x'], E['d'], E['y']]); R = E['r']
    up, lo = lid_columns(b)
    for cols, curve, off in ((up, E['upper'], E['upper_off']), (lo, E['lower'], E['lower_off'])):
        pts = src[[k[0] for k in cols]]
        s = np.r_[0, np.cumsum(np.linalg.norm(np.diff(pts, axis=0), axis=1))]; s /= s[-1]
        C = catmull(curve, s); yaw, pit = eye_dir(C[:, 0], C[:, 1], R)
        a = np.stack([yaw, pit], 1); tg = np.gradient(a, axis=0); tg /= np.linalg.norm(tg, axis=1, keepdims=True)
        nrm = np.stack([-tg[:, 1], tg[:, 0]], 1) * (1 if cols is up else -1)
        for e, col in enumerate(cols):
            if cols is lo and e in (0, len(cols) - 1): continue
            shut = None
            if cols is up and E.get('closed'):         # a closed lid is stretched from the seam to where the open lid ends: nothing above it moves in a blink
                O = catmull(E['closed'][0], s); oy, op = eye_dir(O[:, 0], O[:, 1], R); oa = np.stack([oy, op], 1); ot = np.gradient(oa, axis=0); ot /= np.linalg.norm(ot, axis=1, keepdims=True); far = E['closed'][1][-1][0] / R
                shut = oa[e] + (np.array([-far if e == 0 else far, 0]) if e in (0, len(cols) - 1) else far * np.array([-ot[e, 1], ot[e, 0]]))
            for r_, ((ex, dr), v) in enumerate(zip(off, col)):
                g = a[e] + nrm[e] * ex / R
                if e in (0, len(cols) - 1): g = a[e] + np.array([(-1 if e == 0 else 1) * ex / R, 0])
                if shut is not None: g = a[e] + (shut - a[e]) * r_ / (len(off) - 1)
                put(v, *on_ball(c, g[0], g[1], R + dr), 3)
    # 6 ears: affine piece
    A = D['ear']
    ev = b.verts('ear'); p = src[ev]; lo_, hi_ = p[p[:, 0] > 0].min(0), p[p[:, 0] > 0].max(0)
    for v in ev:
        if src[v, 0] <= 0: continue
        u = (src[v] - lo_) / (hi_ - lo_)          # 0..1: outward, back, up
        d = A['front'] + (A['back'] - A['front']) * u[1]; yy = A['low'] + (A['top'] - A['low']) * u[2]
        x = A['x0'] + (A['x1'] - A['x0']) * u[0] - A.get('low_in', 0) * (1 - u[2])
        inner = 44 in b.vsets[v]
        put(v, x, d, yy, .05 if inner else 1.0); detail[v] = detail[b.mir[v]] = 1
    for v in b.verts('mouthbag', only=True): detail[v] = .9
    for i in neck:                                     # neck comes from the torso sections
        z = src[i, 2]
        if b.vsets[i] & {46, 44, 29}: continue
        rest[i] = b.neck[i]; hard[i] = (b.neck[i], .3)
    b.co[ids] = relax(ids, b.nb, rest, detail, hard)
    b.symmetrize()
    # 6b even out the hollow between lid and brow (a deep socket reads old); the lids themselves stay
    if D.get('socket_smooth'):
        px = to_px(b.co); held = set(v for cols in (up, lo) for c_ in cols for v in c_[:D.get('socket_keep', 3)]); held |= {b.mir[v] for v in held}
        mv = [v for v in ids if v not in held and v not in bag and D.get('socket_in', 8) < abs(px[v, 0]) < 46 and E['y'] - 30 < px[v, 2] < E['y'] + D.get('socket_low', 12) and px[v, 1] > 915]
        for _ in range(D['socket_smooth']):
            q = px.copy()
            for v in mv: q[v, 1] = .4 * px[v, 1] + .6 * np.mean([px[j, 1] for j in b.nb[v]])
            px = q
        b.co[mv] = to_m(px[mv])
    # 7 local brushes: (x, d, y, radius, (dx, dd, dy))
    keep = np.ones(n)                                  # brush_lids=False: brushes leave the lid rims on the eyeball
    if not D.get('brush_lids', True):
        for cols in (up, lo):
            for col in cols:
                for v, k in zip(col, (0, .25, .6)): keep[v] = keep[b.mir[v]] = k
    for (x, d, yy, r, vec) in D.get('brush', []):
        px = to_px(b.co)
        for sgn in ((1,) if x == 0 else (1, -1)):
            f = np.exp(-(((px - [sgn * x, d, yy]) / r) ** 2).sum(1)); f[list(bag)] = 0; f *= keep
            px[ids] += f[ids, None] * np.array(vec) * [sgn, 1, 1]
        b.co[ids] = to_m(px[ids])
    # 8 eye bag behind the ball, skin never inside the ball
    px = to_px(b.co)
    for sgn in (1, -1):
        cc = c * [sgn, 1, 1]
        bg = [i for i in bag if src[i, 0] * sgn > 0]
        v = src[bg] - EYE_SRC * [sgn, 1, 1]; v /= np.linalg.norm(v, axis=1, keepdims=True)
        fwd = np.minimum(-v[:, 1], .55); lat = np.stack([v[:, 0], v[:, 2]], 1)
        lat *= (np.sqrt(1 - fwd ** 2) / np.maximum(np.linalg.norm(lat, axis=1), 1e-9))[:, None]
        px[bg] = cc + np.stack([lat[:, 0], fwd, -lat[:, 1]], 1) * (R + .6)
        so = np.array([i for i in b.verts('socket') if src[i, 0] * sgn > 0])
        r = np.linalg.norm(px[so] - cc, axis=1); push = np.maximum((R + 1.0) / r, 1)
        px[so] = cc + (px[so] - cc) * push[:, None]
    b.co[:] = np.where(np.isin(np.arange(n), np.r_[ids, list(bag)])[:, None], to_m(px), b.co)
    return H
