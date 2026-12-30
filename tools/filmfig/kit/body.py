"""One body solver and the tape measure.

positions()  base mesh -> body, from a table in centimetres (kit/bodies.json) or from a figure's design module
load(name)   a finished body from bodies.json: woman-slim, man-square, stout, child, giant
Measure      landmarks, rings and arm axis read off the *finished mesh*. Every body has the same topology, so a place on the skin is named by
             its height on the base man (`LAND`) and found again on any body. Garments are cut from this (kit/wardrobe)."""
import json
import numpy as np
from pathlib import Path
from types import SimpleNamespace as NS
from . import base
from .shape import sections, chain, smooth_lerp
from .base import HAND

BODIES = Path(__file__).with_name('bodies.json')
MESH = dict(woman='GEO-body_female_stylized', man='GEO-body_male_stylized')
# head box of the two base meshes: half width, foremost y, depth, height of the chin line and of the crown (metres)
HEAD = dict(woman=(.0975, -.1455, .2381, 1.331, 1.6132), man=(None, None, None, 1.4684, 1.7942))
FINGER = dict(index=(278, 283, 282), middle=(277, 279, 272), ring=(280, 274, 275), little=(281, 286, 276), thumb=(None, 285, 284))


def part_weights(b, it=14):
    """Smooth membership of every vertex in torso / arm / leg / head, from the face sets."""
    n = len(b.co); W = {}
    for name, sets in dict(torso=['neck', 'belly', 'chest'], arm=['shoulder', 'upperarm', 'forearm'] + HAND, leg=['thigh', 'shin', 'ankle', 'foot'],
                           head=['skull', 'jaw', 'nose', 'ear', 'socket', 'lid', 'eyebag', 'mouthbag']).items():
        w = np.zeros(n); w[b.verts(*sets, only=True)] = 1
        W[name] = w
    s = sum(W.values()); left = s == 0
    for k in W: W[k][left] = 0
    M = np.stack([W[k] for k in W], 1); M = b.smooth_field(M, it); M /= M.sum(1, keepdims=True)
    # the forearm, shin and face interior stay pure
    return dict(zip(W, M.T))


# ---------------------------------------------------------------- the table
def table(b, S, **over):
    """Body table in cm: x to the left, depth forward, z up. rows of torso and leg = (z, x0, x1, front, back). A design module (sheet
    pixels, to_m) is translated; `over` replaces single tables, so a tee is the same body with a wider torso."""
    if isinstance(S, dict): return NS(**{**dict(feet=True, hands=None, form=None), **S, **{k.lower(): v for k, v in over.items()}})
    g = lambda k, d=None: over.get(k, getattr(S, k, d)); cm = lambda x, d, y: S.to_m(np.stack(np.broadcast_arrays(*(np.asarray(q, float) for q in (x, d, y))), -1)) * [100, -100, 100]
    def rows(T): T = np.array(T, float); p, q = cm(T[:, 1], T[:, 3], T[:, 0]), cm(T[:, 2], T[:, 4], T[:, 0]); return np.stack([p[:, 2], p[:, 0], q[:, 0], p[:, 1], q[:, 1]], 1)
    zmap = lambda Z: [(z, float(cm(0, 0, y)[2])) for z, y in Z]; pts = lambda P: cm(*np.array(P, float).T); u = float(cm(1, 0, 0)[0]); A, H, F = g('ARM'), g('HANDS'), g('FORM')
    head = over.get('head')
    if head is None: T = np.array(g('FACE')['skull'], float); a, c = cm(T[:, 1].max(), T[:, 2].max(), T[0, 0]), cm(0, T[:, 4].min(), g('FACE')['chin'][5][1]); head = (a[0], a[1], c[1], c[2], a[2])
    hands = H and dict(wrist=pts([H['wrist']])[0], thick=H['thick'] * u, wide=H.get('wide', 1.), fingers={f: (pts(J), [r * u for r in R]) for f, (J, R) in H['fingers'].items()})
    form = F and dict(unit=u, palm=[(*pts([p, q]), r0 * u, r1 * u) for p, q, r0, r1 in F['palm']], fingers={f: dict(D, joints=pts(D['joints']), r=[r * u for r in D['r']], belly=D['belly'] * u, dome={k: (h * u, s * u) for k, (h, s) in D['dome'].items()}) for f, D in F['fingers'].items()})
    return NS(torso=rows(g('TORSO')), torso_z=zmap(g('TORSO_Z')), leg=rows(g('LEG')), leg_z=zmap(g('LEG_Z')), arm=dict(src=A.get('src'), dst=pts(A['dst']), radius=A['radius'], hand=A.get('hand', 1.)), head=head, hands=hands, form=form, feet='src' not in A)


def positions(b, S, **over):
    """All base vertices fitted to a table (see table()). Returns (metres in Blender axes, part weights, torso map)."""
    T = table(b, S, **over); src = b.src; W = b.parts if hasattr(b, 'parts') else part_weights(b); pos = {}; L = src[:, 0] >= 0
    rows = lambda R: np.array(R, float) * [.01, .01, .01, -.01, -.01]; zmap = lambda Z: [(a, z * .01) for a, z in Z]; pt = lambda P: np.array(P, float) * [.01, -.01, .01]
    tv = b.verts('neck', 'belly', 'chest', only=True); hips = b.verts('thigh'); hips = hips[src[hips, 2] > .79]
    pos['torso'] = sections(src, src[np.r_[tv, hips]], zmap(T.torso_z), rows(T.torso), symmetric=True)
    lv = b.verts('thigh', 'shin', 'ankle', *(['foot'] if T.feet else []), only=True); lv = lv[src[lv, 0] > 0]; sgn = np.where(L, 1, -1)[:, None] * np.array([1, 0, 0]) + [0, 1, 1]; half = src * sgn
    pos['leg'] = sections(half, src[lv], zmap(T.leg_z), rows(T.leg)) * sgn
    A = T.arm; arm = chain(half, A.get('src') or arm_joints(b), pt(A['dst']), A['radius'], A.get('hand', 1.))
    if T.hands:
        if not hasattr(b, 'hw'): w = np.zeros(len(src)); w[b.verts(*HAND, only=True)] = 1; b.hw = b.smooth_field(w, 12)
        h = big_hand(b, half, T.hands, T.form); arm = arm * (1 - b.hw)[:, None] + h * b.hw[:, None]
    pos['arm'] = arm * sgn; pos['head'] = rough_head(b, *(np.array(T.head, float) * .01))
    return sum(W[k][:, None] * pos[k] for k in pos), W, pos['torso']


def rough_head(b, half, front, back, chin, crown):
    """the base head stretched into a box; the face solver works from here"""
    q = getattr(b, 'head_src', b.src); w, y0, depth, z0, z1 = HEAD['woman' if q[:, 2].max() < 1.7 else 'man']
    if w is None: k = q[b.verts('skull', only=True)]; w, y0, depth = np.abs(k[:, 0]).max(), k[:, 1].min(), np.ptp(k[:, 1])
    return np.stack([q[:, 0] * half / w, -front + (q[:, 1] - y0) * (front - back) / depth, chin + (q[:, 2] - z0) * (crown - chin) / (z1 - z0)], 1)


def arm_joints(b):
    """shoulder, elbow, wrist and finger tip of the base man"""
    j = lambda a, c: b.src[b.border(a, c)].mean(0); mid = b.src[[i for i in b.verts('middle') if b.src[i, 0] > 0]]
    return [np.array([.222, .015, 1.330]), j('upperarm', 'forearm'), j('forearm', 'palm'), mid[mid[:, 2].argmin()]]


def big_hand(b, half, D, form):
    """hand with its own finger joints (the giant). kit/giant.py holds the fitting until it retires; both work in any unit, `form` in its own"""
    from . import giant, fleshhand
    flip = lambda P, u=1.: np.asarray(P, float) * [1, 1, -1] / u; h = giant.hand(b, half, dict(D, wrist=flip(D['wrist']), fingers={f: (flip(J), R) for f, (J, R) in D['fingers'].items()}))
    if form:
        u = form['unit']; F = dict(palm=[(flip(p, u), flip(q, u), r0 / u, r1 / u) for p, q, r0, r1 in form['palm']], fingers={f: dict(q, joints=flip(q['joints'], u), r=[r / u for r in q['r']], belly=q['belly'] / u, dome={int(k): (h_ / u, s / u) for k, (h_, s) in q['dome'].items()}) for f, q in form['fingers'].items()})
        h = fleshhand.pull(b, h / u, b.fw, F) * u
    return h * [.01, -.01, -.01]


def reshape(b, S):
    b.co, b.parts, b.neck = positions(b, S); b.symmetrize()
    return b


# ---------------------------------------------------------------- finished bodies
def soften(b, rows):
    """smoothing in balls (x, depth, z, radius, rounds): takes the crease out of joints where two maps meet"""
    a, c = b.edges.T; n = len(b.co); deg = np.bincount(np.r_[a, c], minlength=n)[:, None]
    def lap(P): s = np.zeros_like(P); np.add.at(s, a, P[c]); np.add.at(s, c, P[a]); return s / deg - P
    for x, d, z, r, it in rows:
        w = sum(np.clip(1.6 - 1.6 * np.linalg.norm((b.co * 100 - [s * x, -d, z]) / r, axis=1), 0, 1) for s in (1, -1))[:, None]; w = w * w * (3 - 2 * w)
        for _ in range(it): b.co = b.co + .5 * w * lap(b.co)


def swell(b, rows):
    """soft swellings along the normal: (x, depth, z, radius, height); x None = the outer side at this place"""
    P = b.co * 100; N = b.normals()
    for x, d, z, r, h in rows:
        if x is None: x = P[np.linalg.norm(P[:, 1:] - [-d, z], axis=1) < r * .18, 0].max()
        for s in (1, -1): P = P + N * (h * np.exp(-(((P - [s * x, -d, z]) / r) ** 2).sum(1)))[:, None]
    b.co = P / 100


def melt(b, rounds):
    """takes the muscles out of limbs and trunk and keeps their thickness (Taubin); hands, feet and head stay"""
    keep = np.ones(len(b.co)); keep[b.verts('skull', 'jaw', 'nose', 'ear', 'socket', 'lid', 'eyebag', 'mouthbag', 'foot', *HAND)] = 0; w = b.smooth_field(keep, 3)[:, None]; a, c = b.edges.T; deg = np.bincount(np.r_[a, c], minlength=len(w))[:, None]
    for i in range(rounds * 2): s = np.zeros_like(b.co); np.add.at(s, a, b.co[c]); np.add.at(s, c, b.co[a]); b.co = b.co + (.6 if i % 2 == 0 else -.56) * w * (s / deg - b.co)


_MESH = {}


def fresh(mesh, head=None):
    """a new copy of a base mesh; reading, neighbours and part weights happen once per run"""
    import copy
    k = (mesh, head)
    if k not in _MESH:
        b = base.Body(MESH[mesh]); b.parts = part_weights(b); b.man = b.src if mesh == 'man' else fresh('man').src
        if head and head != mesh: b.head_src = fresh(head).src
        _MESH[k] = b
    b = copy.copy(_MESH[k]); b.co = b.src.copy(); return b


def bare_foot(b, side):
    """a foot that is seen: the base bodies have thin ones made to vanish in shoes. It becomes as long as the inside of this figure's shoe, broad at the ball, with short round toes, a thick ankle and a flat sole. side = 1 left, -1 right"""
    w, l = np.array(b.table['shoe']) * .01; J = b.table['joints']; a, t = (np.array(J[k]) * .01 for k in ('footL', 'toeL')); u = (t - a)[:2]; u /= np.linalg.norm(u); v = np.array([u[1], -u[0]]); step = lambda x, p, q: (lambda k: k * k * (3 - 2 * k))(np.clip((x - p) / (q - p), 0, 1))
    P = b.co * [side, -1, 1]; g0 = P[b.verts('foot'), 2].min(); h = a[2] - g0; z = P[:, 2] - g0; on = (P[:, 0] > 0) & (z < 2.6 * h); q = P[:, :2] - a[:2]; s, c = q @ u, q @ v; low = on & (z < .75 * h); s0, s1 = s[low].min(), s[low].max()
    f = (s - s0) / (s1 - s0); T = np.linspace(0, 1, 9); near = [low & (np.abs(f - k) < .11) for k in T]; mid = np.array([(c[m].min() + c[m].max()) / 2 for m in near]); wide = np.array([np.ptp(c[m]) for m in near]); top = np.array([np.quantile(z[m], .97) for m in near]); soft = lambda y: np.convolve(np.r_[y[0], y, y[-1]], [.25, .5, .25], 'valid')
    want = w * np.array([.40, .52, .54, .55, .60, .70, .76, .72, .50]); high = l * np.array([0, 0, 0, 0, 0, .125, .095, .080, .060]); W_ = np.interp(f, T, soft(np.clip(want / wide, 1., 2.6))); H_ = np.interp(f, T, soft(np.maximum(high / top, 1.))); M_ = np.interp(f, T, soft(mid))
    long = np.where(s < 0, s * .21 * l / -s0, s * .63 * l / s1); foot = 1 - step(z, .55 * h, 1.45 * h); r = 1 + .13 * np.exp(-((z - 1.2 * h) / (.7 * h)) ** 2); S = s * r * (1 - foot) + long * foot; C = c * r * (1 - foot) + (M_ + (c - M_) * W_) * foot; Z = g0 + np.where(z < .008, z * .3, z * (1 + (H_ - 1) * foot))
    Q = P.copy(); Q[:, :2] = a[:2] + S[:, None] * u + C[:, None] * v; Q[:, 2] = Z; b.co = np.where(on[:, None], Q, P) * [side, -1, 1]
    # the leg of the base bodies ends over the foot like a cuff: the step is smoothed away
    k = (np.where(P[:, 0] > 0, step(z, .5 * h, 1.05 * h) * (1 - step(z, 2.6 * h, 3.4 * h)), 0) * .6)[:, None]; i, j = b.edges.T; n = np.bincount(np.r_[i, j], minlength=len(k))[:, None]
    for _ in range(40): m = np.zeros_like(b.co); np.add.at(m, i, b.co[j]); np.add.at(m, j, b.co[i]); b.co = b.co + k * (m / np.maximum(n, 1) - b.co)
    b.unshod = np.where(on, 1 - step(z, 1.6 * h, 2.4 * h), 0)          # no shoe, so this skin does not step back below one


def names(): return list(json.loads(BODIES.read_text()))


def sunk(T, by):
    """the same body with a shorter neck: the head sits `by` cm lower, everything between the collar and the chin is squeezed"""
    J = T['joints']; z0 = J['neck'][2] - 2.; k = 1 - by / (T['head'][3] - z0); f = lambda z: z0 + (z - z0) * k if z > z0 else z
    if k < .3: raise SystemExit(f'body: sink {by} cm is more than this neck has')
    return {**T, 'head': [*T['head'][:3], T['head'][3] - by, T['head'][4] - by], 'torso': [[f(r[0]), *r[1:]] for r in T['torso']], 'torso_z': [[a, f(z)] for a, z in T['torso_z']], 'joints': {n: [*p[:2], f(p[2])] if n in ('neck', 'head') else p for n, p in J.items()}}


SHAPE = ('shoulders', 'waist', 'hips', 'hands', 'legs', 'arms', 'along')


def longer(T, k):
    """the same body on longer legs: only what lies between ankle and hip is stretched, everything above moves up. Foot, trunk, arms and head keep their size"""
    J = T['joints']; lo, hi = J['footL'][2], J['hip'][2]; f = lambda z: z if z < lo else lo + (z - lo) * k if z < hi else z + (hi - lo) * (k - 1); up = lambda p: [*p[:2], f(p[2])]
    return {**T, 'head': [*T['head'][:3], f(T['head'][3]), f(T['head'][4])], **{n: [[f(r[0]), *r[1:]] for r in T[n]] for n in ('torso', 'leg')}, **{n: [[a, f(z)] for a, z in T[n]] for n in ('torso_z', 'leg_z')}, 'arm': {**T['arm'], 'dst': [up(p) for p in T['arm']['dst']]}, 'joints': {n: up(p) for n, p in J.items()}}


def reach(T, k):
    """the same body with longer arms: shoulder to elbow to wrist is stretched, the hand keeps its size. Sleeves, joints and movement are measured from these points, so they follow"""
    if T.get('hands'): raise SystemExit('body: the hands of this body lie in a table of their own, `arms` does not move them yet')
    a, e, w, t = (np.array(p, float) for p in T['arm']['dst']); E = a + (e - a) * k; W_ = E + (w - e) * k; return {**T, 'arm': {**T['arm'], 'dst': [[round(float(v), 4) for v in p] for p in (a, E, W_, W_ + t - w)]}}


def handed(T, dx):
    """hands that lie in a table of their own go along when the arm moves out with the shoulder, or the forearm gets a kink"""
    go = lambda p: [p[0] + dx, *p[1:]]; H, F = T['hands'], T.get('form'); out = {'hands': {**H, 'wrist': go(H['wrist']), 'fingers': {f: [[go(p) for p in J], R] for f, (J, R) in H['fingers'].items()}}, **{k: [go(r) for r in T[k]] for k in ('soften', 'swell') if k in T}}
    if F: out['form'] = {**F, 'palm': [[go(p), go(q), *r] for p, q, *r in F['palm']], 'fingers': {f: {**q, 'joints': [go(p) for p in q['joints']]} for f, q in F['fingers'].items()}}
    return {**T, **out}


def shaped(T, S):
    """the same body with another figure: shares of today's width, 1 = as it is. The arms move in or out with the shoulders, the legs' outside goes with the hips; heights stay, unless `legs` makes the legs longer (1.12 = about 5 % taller); `arms` makes the arms longer"""
    if set(S) - set(SHAPE): raise SystemExit(f'body: shape knows {", ".join(SHAPE)}, not {", ".join(set(S) - set(SHAPE))}')
    T = longer(T, S['legs']) if S.get('legs') else T; T = reach(T, S['arms']) if S.get('arms') else T; J, arm = T['joints'], T['arm']; zs, zw, zh = arm['dst'][0][2], J['spine'][2] - .02 * T['head'][4], J['hip'][2]; long = zs - zh; bell = lambda z, m, lo, hi: float(np.exp(-((z - m) / (long * (lo if z < m else hi))) ** 2))
    s, w, h = (S.get(k, 1.) - 1 for k in SHAPE[:3]); side = lambda z: 1 + s * bell(z, zs, .35, .14) + w * bell(z, zw, .30, .30) + h * bell(z, zh, .45, .22); deep = lambda z: 1 + .5 * w * bell(z, zw, .30, .30) + .5 * h * bell(z, zh, .45, .22)
    dx = arm['dst'][0][0] * s; move = lambda p, by: [p[0] + by, *p[1:]]
    if S.get('along') and T.get('hands'): T = handed(T, dx)
    return {**T, 'torso': [[z, a * side(z), b * side(z), f * deep(z), r * deep(z)] for z, a, b, f, r in T['torso']], 'leg': [[z, a, b * (1 + h * bell(z, zh, .45, .22)), f, r * (1 + .5 * h * bell(z, zh, .45, .22))] for z, a, b, f, r in T['leg']],
            'arm': {**arm, 'dst': [move(p, dx) for p in arm['dst']], 'hand': arm.get('hand', 1.) * S.get('hands', 1.)}, 'joints': {n: move(p, p[0] * s) if n == 'clavicleL' else p for n, p in J.items()}}


def load(name, sink=0., shape=None):
    B = json.loads(BODIES.read_text()); T = B[name]; T = {**B[T['from']], **T} if 'from' in T else T; shape = {**T.get('shape', {}), **(shape or {})}; T = shaped(T, shape) if shape else T; T = sunk(T, sink) if sink else T; b = reshape(fresh(T['mesh'], T.get('head_mesh')), T); melt(b, T.get('soft', 0)); soften(b, T.get('soften', ())); swell(b, T.get('swell', ())); b.name, b.table = name, T; return b


# ---------------------------------------------------------------- the tape measure
# heights on the base man (metres): the names a recipe may use for hems
LAND = dict(chin=1.53, neck=1.47, collar=1.44, shoulder=1.38, chest=1.27, waist=1.06, hip=.875, crotch=.80, thigh=.65, knee=.50, calf=.30, ankle=.12)
UNIT, SLIM = 233.66666, 2.988372     # garment units between collar and hip and collar-hip over half a chest, both of man-square: his unit is 1.847 mm. Folds, bands and stitches are drawn in units


CLOTH = .004                     # metres: a thick cloth is as thick on a child as on a giant


class Measure:
    """All results in garment units: x left, d forward, y DOWN (as the cloth functions of the kit want it), origin on the ground.
    k = metres per unit; it grows with the size of the body, so a giant gets big folds and big stitches, not more of them.
        z(u)            height of a place, u = height on the base man
        ring(u)         half width, front, back of the trunk there
        skin(P)         P -> (u, angle, distance from the skin in chest widths);  cloth(q) the way back, on any body
        arm(a)          centre, direction, radii (up, forward) at a = 0 shoulder, 1 elbow, 2 wrist
        leg(u)          height, inner side, outer side, front, back of the left leg at a height of the base man below the crotch
        foot()          place of the shoe: middle (x, d), direction, width, length"""

    def __init__(self, b):
        self.b = b; at = lambda m: (np.abs(b.man[:, 2] - LAND[m]) < .012) & (b.parts['torso'] > .5); high = lambda m: b.co[at(m), 2].mean()
        tall = high('collar') - high('hip'); wide = np.ptp(b.co[at('chest'), 0]) / 2; self.k = float(tall / UNIT * (wide / tall * SLIM) ** .5)
        self.P = b.co * [1, -1, -1] / self.k; self._trunk(); self._arm(); self.wide = float(self.ring(LAND['chest'])[0]); self.girth = float(self.arm(1.)[2].mean())
        self.J = {k: np.array(v) * [.01, .01, -.01] / self.k for k, v in b.table['joints'].items()}; self.J.update({k: np.array(v) * [.01, .01, -.01] / self.k for k, v in zip(('armL', 'foreArmL', 'handL'), b.table['arm']['dst'])})
        self.thick = CLOTH / self.k

    def m(self, P): return np.asarray(P, float) * [1, -1, -1] * self.k

    def _cut(self, f, on, q):
        """section through the mesh where the field f (a place on the base man) has the value q"""
        E = self.b.edges; E = E[on[E].all(1)]; a, c = f[E[:, 0]], f[E[:, 1]]; k = (a - q) * (c - q) < 0; t = ((q - a[k]) / (c[k] - a[k]))[:, None]; return self.P[E[k, 0]] * (1 - t) + self.P[E[k, 1]] * t

    def _trunk(self):
        b = self.b; on = (b.parts['torso'] > .5) | (b.parts['leg'] > .5) & (b.man[:, 2] > .76); U = np.linspace(.80, 1.53, 80) + 1.1e-5; R = []
        for q in U: s = self._cut(b.man[:, 2], on, q); R.append((s[:, 2].mean(), np.abs(s[:, 0]).max(), s[:, 1].max(), s[:, 1].min()))
        R = np.array(R)
        for _ in range(24): R[1:-1] = R[1:-1] * .5 + (R[:-2] + R[2:]) * .25          # a tape measure does not dip into the navel
        self.U, self.R = U, R; assert (np.diff(R[:, 0]) < 0).all(), 'trunk folds over itself'

    def _read(self, u, k):
        u = np.asarray(u, float); q = np.clip(u, self.U[0], self.U[-1]); return smooth_lerp(q, self.U, self.R[:, k]) + ((u - q) * (self.R[-1, 0] - self.R[0, 0]) / (self.U[-1] - self.U[0]) if k == 0 else 0)

    def z(self, u): return self._read(u, 0)
    def ring(self, u): return tuple(self._read(u, k) for k in (1, 2, 3))

    def u(self, y):
        y = np.asarray(y, float); q = np.linspace(.70, 1.70, 1200); return np.interp(y, self.z(q)[::-1], q[::-1])

    def _polar(self, u, a, p=2.2): w, f, b = self.ring(u); c = (f + b) / 2; return c, (np.abs(np.sin(a) / w) ** p + np.abs(np.cos(a) / ((f - b) / 2)) ** p) ** (-1 / p)

    def skin(self, P):
        P = np.asarray(P, float); u = self.u(P[..., 2]); _, f, b = self.ring(u); q = P[..., 1] - (f + b) / 2; a = np.arctan2(P[..., 0], q); return np.stack([u, a, (np.hypot(P[..., 0], q) - self._polar(u, a)[1]) / self.wide], -1)

    def cloth(self, Q):
        Q = np.asarray(Q, float); u, a, g = np.moveaxis(Q, -1, 0); c, r = self._polar(u, a); r = r + g * self.wide; return np.stack([r * np.sin(a), c + r * np.cos(a), self.z(u)], -1)

    def leg(self, u):
        if not hasattr(self, 'Lr'):
            b = self.b; on = (b.parts['leg'] > .5) & (b.man[:, 0] > .004); self.Lu = np.linspace(.785, .10, 60) + 1.3e-5; R = []
            for q in self.Lu: c = self._cut(b.man[:, 2], on, q); R.append((c[:, 2].mean(), max(c[:, 0].min(), 0), c[:, 0].max(), c[:, 1].max(), c[:, 1].min()))
            R = np.array(R)
            for _ in range(10): R[1:-1] = R[1:-1] * .5 + (R[:-2] + R[2:]) * .25
            self.Lr = R
        u = np.asarray(u, float); q = np.clip(u, self.Lu[-1], self.Lu[0]); out = [smooth_lerp(q, self.Lu[::-1], self.Lr[::-1, k]) for k in range(5)]; out[0] = out[0] * np.where(u < q, u / q, 1); return tuple(out)

    def foot(self):
        T = self.b.table; w, l = np.array(T['shoe']) * .01 / self.k; a, t = self.J['footL'], self.J['toeL']; out = .75 * np.arctan2(t[0] - a[0], t[1] - a[1]); return np.array([max(self.leg(.12)[1] + self.leg(.12)[2], w * 1.04) / 2, a[1]]), out, w, l

    def _arm(self):
        b, P = self.b, self.P; J = np.array(arm_joints(b))[:3] if b.src is b.man else np.array(arm_joints(fresh('man')))[:3]; m = b.man; left = (b.parts['arm'] > .9) & (m[:, 0] > 0); left[b.verts(*HAND)] = False; d = [J[1] - J[0], J[2] - J[1]]; t = [((m - J[i]) @ d[i]) / (d[i] @ d[i]) for i in (0, 1)]; s = np.where(t[0] < 1, t[0], 1 + np.maximum(t[1], 0))
        self.A = np.linspace(.35, 1.9, 34); C, R = [], []
        ring = lambda a: self._cut(s, left, a + 1e-5)
        for a in self.A: q = ring(a); C.append((q.max(0) + q.min(0)) / 2 if len(q) > 5 else C[-1]); R.append(q)
        C = np.array(C)
        for _ in range(6): C[1:-1] = C[1:-1] * .5 + (C[:-2] + C[2:]) * .25
        T = np.gradient(C, axis=0); T /= np.linalg.norm(T, axis=1, keepdims=True); up = np.stack([-T[:, 2], 0 * T[:, 0], T[:, 0]], 1); up /= np.linalg.norm(up, axis=1, keepdims=True)
        r = np.array([(np.ptp((q - c) @ n) / 2, np.ptp(q[:, 1]) / 2) for q, c, n in zip(R, C, up)]) * .96
        for _ in range(4): r[1:-1] = r[1:-1] * .5 + (r[:-2] + r[2:]) * .25
        self.C, self.r = C, r

    def arm(self, a):
        a = np.asarray(a, float); q = np.clip(a, self.A[0], self.A[-1]); C = smooth_lerp(q, self.A, self.C); e = 6; d0, d1 = (self.C[e] - self.C[0]) / (self.A[e] - self.A[0]), (self.C[-1] - self.C[-1 - e]) / (self.A[-1] - self.A[-1 - e])
        C = C + np.where((a < self.A[0])[..., None], (a - self.A[0])[..., None] * d0, (a - q)[..., None] * d1); h = .02; T = smooth_lerp(np.clip(q + h, .35, 1.9), self.A, self.C) - smooth_lerp(np.clip(q - h, .35, 1.9), self.A, self.C); return C, T / np.linalg.norm(T, axis=-1, keepdims=True), smooth_lerp(q, self.A, self.r)
