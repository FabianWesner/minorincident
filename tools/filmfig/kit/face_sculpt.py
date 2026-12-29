"""Head from a face table: a layout solver says which vertex is where on the lids, lips and nose; face_surface.py then says how deep they lie.
Layouts: kit/face.py (heroine's base body, closed mouth) and kit/face_layout.py (male base, free mouth line)."""
import numpy as np
from types import SimpleNamespace
from . import face as K, face_layout, unfold
from .face_surface import Surface, ss
from .shape import catmull, relax


def weights(b):
    """1 = the vertex lies on the smooth surface, 0 = it stays where the layout put it (lid edges, ears, neck, inside of the mouth)"""
    w = np.zeros(len(b.co))
    for v in b.verts('skull', 'jaw', 'nose', 'socket', 'lid'):
        if not b.vsets[v] & {6, 37, 29}: w[v] = 1.
    w[b.verts('mouthbag', only=True)] = 0
    for cols in K.lid_columns(b):
        for c in cols:
            for v in c[:2]: w[v] = w[b.mir[v]] = 0
    return w


def region(P, surf):
    """fades out towards the ears, the crown and the neck"""
    q = P - surf.C0; u = q / np.maximum(np.linalg.norm(q, axis=1), 1e-6)[:, None]; y = P[:, 2] - surf.c[2]; return ss(-.02, .22, u[:, 1]) * ss(*surf.T.get('down', (.94, .80)), u[:, 2]) * ss(-73.5 * surf.u, -57.5 * surf.u, y)


def project(P, w, surf, fine):
    k = w * region(P, surf); on = k > 1e-4; out = P.copy(); q = surf(P[on], fine); out[on] = P[on] + (q - P[on]) * k[on][:, None]; return out


def flat_nose(b, px, at, half):
    """lays the nose patch out flat inside an ellipse, without folds (Tutte): nothing of the base's nostrils and wings survives"""
    nv = b.verts('nose'); ring = set(b.border('nose', 'skull', left=False)); path = [K.MID['nose'][3]]; src = b.src
    while len(path) < len(ring): path.append(max((j for j in b.nb[path[-1]] if j in ring and j not in path), key=lambda j: src[j, 0] if len(path) == 1 else 0))
    p = np.vstack([src[path], src[path[:1]]]); s = np.r_[0, np.cumsum(np.linalg.norm(np.diff(p, axis=0), axis=1))]; s = s[:-1] / s[-1] * 2 * np.pi; Q = {v: (half[0] * np.sin(a), at - half[1] * np.cos(a)) for v, a in zip(path, s)}; ins = [v for v in nv if v not in ring]; ix = {v: i for i, v in enumerate(ins)}; A = np.zeros((len(ins),) * 2); B = np.zeros((len(ins), 2))
    for v, i in ix.items():
        A[i, i] = len(b.nb[v])
        for j in b.nb[v]:
            if j in ix: A[i, ix[j]] = -1
            else: B[i] += Q[j]
    Q.update(zip(ins, np.linalg.solve(A, B)))
    for v, (x, y) in Q.items(): px[v, 0], px[v, 2] = (x if abs(src[v, 0]) > 1e-5 else 0), y
    return px


def closed_lid(b, px, E):
    """a closed upper lid is spread evenly from the seam to where the open lid ends: nothing above it moves in a blink"""
    up, _ = K.lid_columns(b); R = E['r']; c = np.array([E['x'], E['d'], E['y']], float); n = len(E['upper_off']); p = b.src[[k[0] for k in up]]; s = np.r_[0, np.cumsum(np.linalg.norm(np.diff(p, axis=0), axis=1))]; s /= s[-1]
    def edge(C, far): C = catmull(C, s); a = np.stack(K.eye_dir(C[:, 0], C[:, 1], R), 1); t = np.gradient(a, axis=0); t /= np.linalg.norm(t, axis=1, keepdims=True); o = np.stack([-t[:, 1], t[:, 0]], 1); o[0], o[-1] = (-1, 0), (1, 0); return a + o * far / R
    A, O = edge(E['upper'], E['upper_off'][0][0]), edge(E['closed'][0], E['closed'][1][1][0] + .55 * R / 20 * n); v = np.array([k[:n] for k in up]); f = np.linspace(0, 1, n)[None, :, None]; g = A[:, None] * (1 - f) + O[:, None] * f; P = K.on_ball(c, g[..., 0], g[..., 1], R + np.array([q[1] for q in E['upper_off']])[None]); px[v] = P; px[b.mir[v]] = P * [-1, 1, 1]; return v


def in_order(px, cols, mid, gap, first=2):
    """no row of a lid may slip over the row inside it (seen from the front, measured from the middle of the opening)"""
    for r in range(first, cols.shape[1]):
        a, q = px[cols[:, r - 1]][:, [0, 2]] - mid, px[cols[:, r]][:, [0, 2]] - mid; need = np.linalg.norm(a, axis=1) + gap; have = np.linalg.norm(q, axis=1); q *= np.maximum(need / np.maximum(have, 1e-6), 1)[:, None]; px[cols[:, r], 0], px[cols[:, r], 2] = q[:, 0] + mid[0], q[:, 1] + mid[1]


def lip_rows(b, px, surf):
    """the lip columns follow the edges the surface knows"""
    for part, k, own in (('skull', 0, 44), ('jaw', 1, 46)):
        for v in b.border(part, 'mouthbag'):
            nx = [j for j in b.nb[v] if own in b.vsets[j] and not b.vsets[j] & {47, 48}]
            if nx: c = b.straight(v, nx[0], 5); dy = surf.edges(px[[v], 0])[k][0] - px[v, 2]; px[c, 2] += dy; m = b.mir[c]; px[m[m != c], 2] = px[np.array(c)[m != c], 2]
    return px


def round_mouth(b, px, surf):
    """open mouth: the lip columns stand on its edge and point away from the opening"""
    corner = [v for v in b.border('jaw', 'mouthbag') if 44 in b.vsets[v]][0]; M = surf.T['mouth']; step = np.array(M.get('rows', (0, .2, .5, .95, 1.6, 2.4)))
    def spread(key, s, M): fine = np.linspace(0, np.pi / 2, 400); C, _ = type(surf).rim(SimpleNamespace(T=dict(mouth=M)), key, fine); l = np.r_[0, np.cumsum(np.linalg.norm(np.diff(C, axis=0), axis=1))]; return np.interp(s, l / l[-1], fine)
    b.lips = set(); b.lip_out = set()
    for part, key, own in (('skull', 0, 44), ('jaw', 1, 46)):
        ring = set(b.border(part, 'mouthbag', left=False)); path = [corner]                                # from the corner to the middle, spread evenly over the length of the edge
        seen = {corner: None}
        for v in path:
            for j in b.nb[v]:
                if j in ring and j not in seen and b.src[j, 0] > -1e-6: seen[j] = v; path.append(j)
        v = max((v for v in seen if b.src[v, 0] < 1e-5), key=lambda v: (own in b.vsets[v], -b.src[v, 1])); path = [v]
        while v != corner: v = seen[v]; path.append(v)
        s = np.r_[0, np.cumsum(np.linalg.norm(np.diff(b.src[path], axis=0), axis=1))]; s /= s[-1]; A = spread(key, s, M); R = surf.T.get('mouth_at_rest')
        if R: k = .5 if M['open'] < 1 else 1.; A = A * (1 - k) + k * spread(key, s, R)          # a point of the lip keeps its place in every shape, so shapes add up; a shut mouth needs some of them in its middle
        for v, a in zip(path[:-1], A):
            nx = [j for j in b.nb[v] if own in b.vsets[j] and not b.vsets[j] & {47, 48}]
            if not nx: P, _ = surf.rim(key, a); px[v, 0], px[v, 2] = P; px[b.mir[v], 0], px[b.mir[v], 2] = -P[0], P[1]; continue
            P, N = surf.rim(key, a); w = surf.lip_width(key, a); c = np.array(b.straight(v, nx[0], len(step))); q = P + np.outer(step[:len(c)] * w, N)
            if b.src[v, 0] < 1e-5: q[:, 0] = 0
            px[c, 0], px[c, 2] = q.T; m = b.mir[c]; b.lips |= {*c.tolist(), *m.tolist()}; b.lip_out |= {int(c[-1]), int(m[-1])} if M.get('soft_edge', True) else set(); px[m, 0], px[m, 2] = np.where(m == c, q[:, 0], -q[:, 0]), q[:, 1]
    for v, s in ((corner, 1), (b.mir[corner], -1)): px[v, 0], px[v, 2] = s * M['half'], M['corner']
    edge = set(b.border('skull', 'mouthbag', left=False)) | set(b.border('jaw', 'mouthbag', left=False)); w = surf.lip_width(0, np.pi / 2)
    for nx in b.nb[corner]:                                                                  # the row along the seam of upper and lower lip leaves the corner itself
        if nx in edge or nx in b.lips or b.vsets[nx] & {47, 48}: continue              # a row that runs along the lip has its place already
        a = 0. if 44 in b.vsets[nx] else .3; c = np.array(b.straight(corner, nx, len(step))); px[c, 0] = M['half'] + step[:len(c)] * w * np.cos(a); px[c, 2] = M['corner'] + step[:len(c)] * w * np.sin(a); m = b.mir[c]; b.lips |= {*c.tolist(), *m.tolist()}; b.lip_out |= {int(c[-1]), int(m[-1])} if M.get('soft_edge', True) else set(); px[m, 0], px[m, 2] = -px[c, 0], px[c, 2]
    b.lip_at = {v: px[v, [0, 2]].copy() for v in (b.lips | {int(v) for v in edge}) - b.lip_out}; return px


def round_open_mouth(b, px, surf, reach=16, hold=.004, needed=False):
    """the skin round an open mouth, laid out again without folds. The base mesh has a slit for a mouth: pulled round a tall opening its corners fold over.
    Seen from the middle of the head the face is a flat map (stereographic), and what does not overlap there does not overlap on the face. The edge of the
    mouth stays exact, the rows of the lips are goals, everything else spreads evenly as far as `reach` rows out. hold = how firmly points keep their place; needed: a face without a fold comes back as it is"""
    def to_map(P): q = P - surf.C0; q /= np.maximum(np.linalg.norm(q, axis=1), 1e-9)[:, None]; return q[:, [0, 2]] / np.maximum(1 + q[:, 1], .05)[:, None]
    def to_skin(c): k = (c * c).sum(1); q = np.stack([2 * c[:, 0], 1 - k, 2 * c[:, 1]], 1) / (1 + k)[:, None]; return surf(surf.C0 + q * surf.radius(q)[:, None], False)
    bag = set(b.verts('mouthbag', only=True)); edge = set(b.border('skull', 'mouthbag', left=False)) | set(b.border('jaw', 'mouthbag', left=False)); at = {int(v): 0 for v in edge}; new = list(at)
    for v in new:
        for j in b.nb[v]:
            if at[v] < reach and int(j) not in at and j not in bag: at[int(j)] = at[v] + 1; new.append(int(j))
    soft = {int(v) for v in b.border('nose', 'skull', left=False)}; nose = set(map(int, b.verts('nose', only=True)))
    for _ in range(2): soft |= {int(j) for v in soft for j in b.nb[v]}          # the nose gives way in its outer rows; its nostrils are folded on purpose
    fixed = {int(v) for cols in K.lid_columns(b) for c in cols for v in c[:5]}; fixed |= {int(b.mir[v]) for v in fixed} | (nose - soft) | set(map(int, b.verts('socket', 'neck', 'ear'))) | edge; on = region(px, surf) > .5
    move = np.array(sorted(v for v, k in at.items() if k < reach and v not in fixed and b.pw[v] > 0 and on[v])); near = set(move.tolist()); F = [f for f in b.faces if any(int(i) in near for i in f) and not any(i in bag and i not in edge for i in f)]; P = px.copy(); held = np.array(sorted(b.lip_at))
    ends = np.array([b.lip_at[v] for v in held]); P[held, 0], P[held, 2] = ends.T; P[held] = surf.front(P[held]); C = to_map(P); T = unfold.corners_of(F); a = unfold.areas(C, T); T = T if np.median(a) > 0 else T[:, [0, 2, 1]]
    sign = np.sign(np.median(a)); folded = int((a * sign < .02 * np.median(np.abs(a))).sum())
    if needed and not folded: return px
    a = np.abs(a); grain = np.bincount(T.ravel(), np.repeat(a, 3), len(px)) / np.maximum(np.bincount(T.ravel(), minlength=len(px)), 1); part = np.array(sorted(set(T.ravel().tolist())))
    for _ in range(12): grain[part] = [.5 * grain[v] + .5 * np.mean([grain[j] for j in b.nb[v] if grain[j] > 0]) for v in part]          # how big the faces are hereabouts
    pull = np.full(len(px), hold); pull[b.verts('nose')] = .5; pull[held] = 8. if needed else 1.5; C, left = unfold.flat(C, T, grain[T[:, 0]], move, C.copy(), pull)
    if needed: print('T lip folds laid out again:', surf.T.get('shape', 'rest'), folded, '->', left)
    elif left: print('    faces round the mouth still folded:', left, surf.T.get('shape', 'rest'))
    mid = np.abs(b.src[:, 0]) < 1e-5; C[mid, 0] = 0; use = np.r_[move, sorted(edge)]; px = px.copy(); px[use] = to_skin(C[use]); return px


def cave(b, px, surf):
    """the inside of an open mouth: a bag that goes straight back from the edge, widens behind the lips and closes at the throat. Its points are laid out on a disc first (edge = rim), so no layer folds over another in any shape.
    mouth['cave'] = dict(deep, half width, up, down) in px, seen from the middle of the opening"""
    M = surf.T['mouth']; g = M['cave']; own = b.verts('mouthbag', only=True); rim = set(b.border('skull', 'mouthbag', left=False)) | set(b.border('jaw', 'mouthbag', left=False)); bag = np.array(sorted(set(own) - rim))
    corner = [v for v in b.border('jaw', 'mouthbag') if 44 in b.vsets[v]][0]; loop = [corner]; seen = {corner}
    while True:                                                                              # once round the edge
        nx = [j for j in b.nb[loop[-1]] if j in rim and j not in seen]
        if not nx: break
        loop.append(nx[0]); seen.add(nx[0])
    L = b.src[loop]; s = np.r_[0, np.cumsum(np.linalg.norm(np.diff(np.vstack([L, L[:1]]), axis=0), axis=1))]; ang = s[:-1] / s[-1] * 2 * np.pi; n = len(bag); at = {v: k for k, v in enumerate(bag)}; A = np.eye(n); B = np.zeros((n, 2)); C = {v: (np.cos(a), np.sin(a)) for v, a in zip(loop, ang)}
    for k, v in enumerate(bag):
        q = [j for j in b.nb[v] if j in at or j in C]
        for j in q:
            if j in at: A[k, at[j]] -= 1 / len(q)
            else: B[k] += np.array(C[j]) / len(q)
    D = np.linalg.solve(A, B); r = np.minimum(np.linalg.norm(D, axis=1), 1); a = np.arctan2(D[:, 1], D[:, 0]) % (2 * np.pi); o = np.argsort(ang); E = np.stack([np.interp(a, np.r_[ang[o], ang[o][0] + 2 * np.pi], np.r_[px[loop][o, i], px[loop][o[0], i]]) for i in range(3)], 1)
    t = 1 - r; t = t / t.max(); y = M['y'] + M['open'] * .5; c = np.array([0, y]); q = E[:, [0, 2]] - c; w = np.stack([E[:, 0] / M['half'], (E[:, 2] - y) / np.maximum(M['open'] / 2, 1)], 1); w /= np.maximum(np.linalg.norm(w, axis=1), 1e-6)[:, None]
    wall = np.stack([w[:, 0] * g['wide'], np.where(w[:, 1] < 0, w[:, 1] * g['up'], w[:, 1] * g['down'])], 1) * np.array([1, np.clip(M['open'] / g.get('at', M['open']), .45, 1.2)]); k = ss(0, .4, t)[:, None]; shut = np.sqrt(np.maximum(1 - np.clip((t - .4) / .6, 0, 1) ** 2, 0))[:, None]
    p = c + (q * (1 - k) + wall * k) * shut; px[bag] = np.stack([p[:, 0], E[:, 1] - 1.2 * surf.u - g['deep'] * t ** .8, p[:, 1]], 1); return px


def head_weights(b, W):
    """the whole face, jaw and mouth hang on the head joint alone, or the teeth come through the chin when the head nods. The neck lets go loop by loop"""
    ring = {int(v): 0 for v in b.verts('skull', 'jaw', 'socket', 'ear', 'nose', 'mouthbag', 'lid', 'eyebag')}; edge = list(ring); fall = (1, .96, .84, .66, .42, .22, .09, .02, 0)
    for d in range(1, 9): edge = [int(j) for v in edge for j in b.nb[v] if int(j) not in ring and (ring.setdefault(int(j), d) or True)]
    n = len(b.co); on = np.array([v in ring for v in range(n)]); h = np.array([fall[ring.get(v, 8)] for v in range(n)]); rest = sum(W[k] for k in W if k != 'head'); q = np.where(rest > 1e-6, (1 - h) / np.maximum(rest, 1e-6), 0)
    for k in W: W[k] = np.where(on, h if k == 'head' else W[k] * q + (k == 'neck') * (rest <= 1e-6) * (1 - h), W[k])
    return W


def under_chin(b, px, back, front, rings, sag=0., jaw=0):
    """the base mesh keeps the old throat line, which leaves a slot behind a chin that hangs lower. The skin between jaw edge and throat is stretched
    again in one soft line; fades out between the depths front and back, where the jaw runs up to the ear. sag: how far it hangs in the middle, px.
    jaw: so many rows of the jaw's underside give way too; 0 keeps them, which can leave a step at the seam"""
    neck = {v for v in range(len(px)) if 6 in b.vsets[v]}
    edge = {v for v in neck if 46 in b.vsets[v]}; seen, ring = set(edge), set(edge)
    for _ in range(rings): ring = {int(j) for v in ring for j in b.nb[v]} & neck - seen; seen |= ring
    ring = edge; under = {v for v in range(len(px)) if 46 in b.vsets[v]} - neck
    for _ in range(int(jaw)): ring = {int(j) for v in ring for j in b.nb[v]} & under - seen; seen |= ring
    free = np.array(sorted(seen)); at = {v: i for i, v in enumerate(free)}; A = np.zeros((len(free), len(free))); R = np.zeros((len(free), 3))
    for v, i in at.items():
        A[i, i] = len(b.nb[v])
        for j in b.nb[v]:
            if int(j) in at: A[i, at[int(j)]] -= 1
            else: R[i] += px[j]
    w = ss(back, front, px[free, 1])[:, None]; px = px.copy(); G = np.linalg.solve(A, np.c_[R, w[:, 0]]); G[:, 2] += sag * G[:, 3] / G[:, 3].max(); px[free] += w * (G[:, :3] - px[free]); return px


def person_table(T):
    """the shared mouth numbers in the words of kit/face_layout.py"""
    M = T['mouth']; h, y, s, o, u = M['half'], M['y'], M['smile'], M.get('open', 0), T['eye']['r'] / 20; d = np.interp(y, [q[1] for q in T['line']], [q[0] for q in T['line']]); up, lo = M['up'], M['low']
    if 'corner' in M: return dict(T, nose=dict(root=(d - 3, T['nose_patch']['at'] - T['nose_patch']['half'][1]), base=(d, T['nose_patch']['at'] + T['nose_patch']['half'][1]), out=300, wide=400), brush=[], socket_smooth=0, cheek_smooth=0, mouth=dict(up=(h, y, M['corner'], d, M['corner_d'], M['power'][0]), lo=(h, y + o, M['corner'], np.interp(y + o, [q[1] for q in T['line']], [q[0] for q in T['line']]), M['corner_d'], M['power'][1]), lip_up=[(q * up, 0) for q in (0, .2, .5, .95, 1.6)], lip_lo=[(q * lo, 0) for q in (0, .2, .5, .95, 1.6)]))
    n = T['nose_patch']; return dict(T, nose=dict(root=(d - 3, n['at'] - n['half'][1]), base=(d, n['at'] + n['half'][1]), out=300, wide=400), mouth=dict(up=(h, y, y - s, d, d - .5 * h, 2.), lo=(h, y + o, y - s, d - 1, d - .5 * h, 2 * M.get('arc', .55)), lip_up=[(0, -2), (.17 * up, 0), (.45 * up, .5), (.85 * up, .3), (1.6 * up, 0)], lip_lo=[(0, -2), (.2 * lo, .4), (.5 * lo, .8), (.9 * lo, .4), (1.28 * lo, -.2)], spread=M.get('spread', 1.), round=.85), brush=[], socket_smooth=0, cheek_smooth=0)


def build_head(b, T, to_m, to_px, layout='face'):
    """b.co holds the rough body in metres. Afterwards: b.co, b.surf, b.pw (share of the surface per vertex)"""
    if layout == 'person': b.head = face_layout.head(b, person_table(T), to_m, to_px)
    else: b.head = K.build_head(b, T, to_m, to_px)
    b.surf = surf = Surface(T); b.pw = weights(b); px = to_px(b.co); u = surf.u
    if layout == 'person': N = T['nose_patch']; px = flat_nose(b, px, N['at'], N['half']); px = lip_rows(b, px, surf) if 'corner' not in T['mouth'] else px
    if 'corner' in T['mouth']: px = round_mouth(b, px, surf)
    E = T['eye']; shut_rows = closed_lid(b, px, E) if E.get('closed') else None
    px = project(px, b.pw, surf, False); held = b.pw < 1; up, lo = K.lid_columns(b)          # the points between the features spread evenly, so no row folds over the next
    for cols in (up, lo):
        for c in cols: held[c[:2]] = held[b.mir[c[:2]]] = True
    lips = b.lips | set(b.border('skull', 'mouthbag', left=False)) | set(b.border('jaw', 'mouthbag', left=False)) if 'corner' in T['mouth'] else set(); held[list(lips)] = True
    for part in ('skull', 'jaw'):
        for v in b.border(part, 'mouthbag', left=False):
            nx = [j for j in b.nb[v] if (44 if part == 'skull' else 46) in b.vsets[j] and not b.vsets[j] & {47, 48}]
            if nx and 'corner' not in T['mouth']: held[b.straight(v, nx[0], 5)] = True
    free = np.flatnonzero(~held & (region(px, surf) > T.get('free', .9))); m = max(len(b.nb[v]) for v in free); L = np.array([[*b.nb[v], *[-1] * (m - len(b.nb[v]))] for v in free]); ok = (L >= 0)[..., None]; num = ok.sum(1)
    both = np.array([c[:7] for c in [*up, *lo[1:-1]]]); rim = E.get('rim', (E['upper'], E['lower'])); own = np.array([E['x'] + (rim[0][0][0] + rim[0][-1][0]) / 2, E['y'] - (max(y for _, y in rim[0]) + min(y for _, y in rim[1])) / 2]); lids = [(both, 2)]
    if shut_rows is not None: lids = [(np.array([c[:7] for c in lo[1:-1]]), 2), (np.array([c[:7] for c in up]), len(shut_rows[0]))]; free = np.setdiff1d(free, np.r_[shut_rows.ravel(), b.mir[shut_rows].ravel()]); L = L[np.isin(np.flatnonzero(~held & (region(px, surf) > T.get('free', .9))), free)]; ok = (L >= 0)[..., None]; num = ok.sum(1)
    for i in range(T.get('spread_points', 40)): px[free] += .5 * ((px[L] * ok).sum(1) / num - px[free]); [(in_order(px, c, own, T.get('lid_gap', .5) * u, r), in_order(px, b.mir[c], own * [-1, 1], T.get('lid_gap', .5) * u, r)) for c, r in lids]
    if 'corner' in T['mouth']:                                                               # the ends of the lid rows were pushed past their neighbours: they settle, the lids stay
        near = {int(v) for c in (*up, *lo) for v in c[:5]}; near |= {int(b.mir[v]) for v in near}; w = np.array([v not in near for v in free])[:, None]
        for i in range(120):
            px[free] += .5 * w * ((px[L] * ok).sum(1) / num - px[free])
            if T.get('settle_on') and i % 10 == 9: px = project(px, b.pw, surf, False)               # points that sink under the skin would be thrown far by the rays
        px = round_open_mouth(b, project(px, b.pw, surf, False), surf)
    else:
        px = project(px, b.pw, surf, False)
        if layout == 'person':                                               # the rows of a lip slide over the skin beside its corner, at rest and more so when it travels far. The same rule for every shape, so what does not move stays put
            rows = {int(v) for part, own in (('skull', 44), ('jaw', 46)) for q in b.border(part, 'mouthbag') for j in b.nb[q] if own in b.vsets[j] and not b.vsets[j] & {47, 48} for v in b.straight(q, j, 4)}; rows |= {int(b.mir[v]) for v in rows}
            b.lip_at = {v: px[v, [0, 2]].copy() for v in rows}; px = round_open_mouth(b, px, surf, 7, .12, True)
    corner = [v for v in b.border('jaw', 'mouthbag') if 44 in b.vsets[v]][0]; shut = T['mouth'].get('open', 0) < 1      # the inner rows of closed lips cross a little, so there is no slit; more on a line that is bent a lot, the thinned skin cuts its curve short
    bow = .07 * abs(T['mouth'].get('smile', 0)) * (layout == 'person' and 'corner' not in T['mouth'])
    for part, sg in (('skull', 1), ('jaw', -1)):
        for v in b.border(part, 'mouthbag', left=False):
            t = abs(px[v, 0]) / T['mouth']['half']
            if v not in (corner, b.mir[corner]): px[v, 2] += sg * (.55 * u + bow) * max(1 - t ** 2, 0) ** .5 * shut; px[v, 1] -= 1.2 * u * max(1 - t ** 4, .2)
            b.pw[v] = 0
    if 'corner' in T['mouth']: px = cave(b, px, surf)
    if 'throat' in T: px = under_chin(b, px, *T['throat'])
    ear = b.verts('ear', only=True)                                                         # ear_soft: rounds the base's sharp folds
    for i in range(T.get('ear_soft', 0)): px[ear] = .5 * px[ear] + .5 * np.array([px[b.nb[v]].mean(0) for v in ear])
    b.co = to_m(px); b.symmetrize(); return surf
