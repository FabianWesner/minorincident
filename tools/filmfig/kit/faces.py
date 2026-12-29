"""The face library: one call per step of the build (figures/SCHEMA.md, row "face"), for every base in kit/faces.json on every body.

    T = faces.load(recipe)          recipe = the whole figure (reads face, body.head, body.eye); a plain {"base": "kid"} works too
    faces.fit(b, T)                 puts the face on the body b (kit/body.py), in place
    faces.make(b, T, film)          eyes, lashes, teeth, tongue as kit.part.Result; the game pass brings their share of all 18 shapes
    faces.skin(b, T)                colour of the whole body per vertex;  faces.dress(o, b, T, film) sockets, nose, film skin on the finished object
    faces.weights(b, W)  faces.protect(b, T)  faces.shapes(b, T)  faces.carry(b, T, o)
    faces.brow_line(b, T)  faces.brow_moves(b, T)  faces.marks(b, T)          for hair, beard and brows
    faces.check(glb)                teeth inside the mouth in every mood, or the build stops

A base is a table in head measure (kit/face_table.py says what each number is, kit/README.md what it does). `set` changes it by name (kit/face_set.py)."""
import copy, json
import numpy as np
from pathlib import Path
from types import SimpleNamespace as NS
from . import body, eyes, face_parts, face_sculpt, face_set, face_shapes as FS, face_table, mat as M, wear
from .part import Piece, Result, Moving

FILE = Path(__file__).with_name('faces.json'); SHAPES = FS.NAMES + FS.SHUT_MOUTHS
LAYOUT = dict(closed=('woman', 'face'), free=('man', 'person'))          # which base head the layout solver was written for
LIB = lambda: json.loads(FILE.read_text())


def known(): return {k: list(v) for k, v in LIB().items()}


def pick(D, kind, n):
    if n not in D[kind]: raise ValueError(f'face: unknown {kind[:-1]} "{n}"; known: {" ".join(D[kind])}')
    return D[kind][n]


# ---------------------------------------------------------------- the table of one figure
def load(recipe):
    R = recipe.get('face', recipe); D = LIB(); bad = set(R) - {'base', 'skin', 'eyes', 'teeth', 'set'}
    if bad: raise ValueError(f'face: unknown fields {sorted(bad)}; known: base skin eyes teeth set')
    B = pick(D, 'bases', R['base']); T = face_set.apply(B['table'], R.get('set', {})); teeth = pick(D, 'teeth', R['teeth']) if 'teeth' in R else {}
    if 'teeth' in B: teeth = {**B['teeth'], **teeth}
    if 'arc' in T['teeth']: T['teeth'].update({k: v for k, v in teeth.items() if k in ('wide', 'holes', 'worn')})          # pegs are a design of their own
    F = NS(base=R['base'], layout=B['layout'], grain=B['grain'], wide=B.get('wide'), light=B.get('highlight'), seat=B.get('seat', 100.), size=recipe.get('body', {}) if isinstance(recipe.get('body'), dict) else {}, head=T, colors={**B['colors'], **(pick(D, 'skins', R['skin']) if 'skin' in R else {})}, eyes=pick(D, 'eyes', R.get('eyes', B['eyes'])), teeth_color=teeth.get('color', '#efe6d6'))
    F.colors.setdefault('blush', F.colors.get('nose', F.colors['lip'])); F.colors.setdefault('ear', F.colors['blush']); F.colors.setdefault('fold', F.colors.get('lid', F.colors['blush'])); F.FACE = None
    F.half0, F.eye0 = B['table']['mouth']['half'], B['table']['eye']['r']
    if 'shine' in T: F.colors['rough'] = float(np.clip(F.colors.get('rough', .53) - .16 * T['shine'], .3, .95))
    return F


EYES_OUT = 2.2          # head measure: further out than on the base, the corner of the eye runs into the edge of the temple and a pale seam shows beside it
def apart(F, E):
    B = pick(LIB(), 'bases', F.base)['table']['eye']; d = E['x'] + E['upper'][-1][0] - B['x'] - B['upper'][-1][0]
    if d > EYES_OUT: raise SystemExit(f'face: the eyes reach {d:.1f} further out than on the base {F.base}, at most {EYES_OUT}. Lower set.eyes or body.eye')


def place(F, b):
    """size and place on this body: metres per unit, crown and middle of the head. From here on F.FACE is the table in working units"""
    half, front, back, chin, crown = (v * .01 for v in b.table['head']); g = F.grain; head, eye = F.size.get('head'), F.size.get('eye')
    F.K = head * .01 / (F.wide * g / 100) if head and F.wide else (crown - chin) / (F.seat * g / 100)
    F.top, F.mid = chin + F.seat * g / 100 * F.K, -(front + back) / 2; H = face_set.json_copy(F.head)
    if eye:                                                                                   # a bigger or smaller ball: lids and folds grow with it, its front stays where it was
        E = H['eye']; r = eye * .005 / F.K * 100 / g; k = r / E['r']; E['d'] -= (r - E['r']) * .9; E['r'] = r; H['iris'] *= k
        for q in ('upper', 'lower', 'upper_off', 'lower_off'): E[q] = [[v * k for v in p] for p in E[q]]
        for q in ('up', 'width'): H['fold'][q] *= k
    apart(F, H['eye'])
    T = face_table.to_work(H, g); J = T['jaw_limit']; T['jaw_limit'] = (lambda q, a=J['at'], y=J['y']: np.interp(q, a, y)) if F.layout == 'closed' else (J['at'], J['y']); T['px'] = F.K; T['mouth']['move'] = min(1., 1.02 * H['mouth']['half'] / F.half0 / (H['eye']['r'] / F.eye0)); F.FACE = T; F.BROW = T['brow']; return F


def to_m(F, P): P = np.asarray(P, float); return np.stack([P[..., 0] * F.K, F.mid - P[..., 1] * F.K, F.top - P[..., 2] * F.K], -1)
def to_px(F, P): P = np.asarray(P, float); return np.stack([P[..., 0] / F.K, (F.mid - P[..., 1]) / F.K, (F.top - P[..., 2]) / F.K], -1)
def turn(F, d): return np.asarray(d, float) * np.array([F.K, -F.K, -F.K])


def lop(F, P, back=False):
    """a one-sided mouth (table `lopsided`): applied to the skin and to all that lies in the mouth"""
    L = F.FACE.get('lopsided'); P = np.array(P, float)
    if not L: return P
    def go(P): x, d, y = P.T; w = np.exp(-(np.abs(x) / L['reach'][0]) ** 4 - ((y - L['y']) / L['reach'][1]) ** 4) * np.clip((d - L['from_']) / 30, 0, 1); Q = P.copy(); Q[:, 2] += L['drop'] * x * w; Q[:, 0] += L['shift'] * F.grain / 100 * w; return Q
    if not back: return go(P)
    Q = P.copy()
    for _ in range(8): Q = P - (go(Q) - Q)
    return Q


# ---------------------------------------------------------------- the skin
def solve(F, b, T=None, straight=False):
    """a copy of the rough body with the face of table T"""
    c = copy.copy(b); mesh, layout = LAYOUT[F.layout]; c.co = b.rough.copy(); keep = c.src; c.src = body.fresh(mesh).src
    face_sculpt.build_head(c, T or F.FACE, lambda P: to_m(F, P), lambda P: to_px(F, P), layout); c.src = keep
    if F.FACE.get('nape'):                                                                    # the skull's edge at the back of the neck: evened out, or a step runs from ear to ear below short hair
        neck, ring = {int(v) for v in b.verts('neck')}, {int(v) for v in b.border('neck', 'skull', left=False)}
        for _ in range(6): ring |= {j for v in ring for j in b.nb[v]}
        q = to_px(F, c.co); u = c.surf.u; ids = np.array(sorted(v for v in ring if not b.vsets[v] & {29, 46})); w = np.clip((6 * u - q[ids, 1]) / (12 * u), 0, 1)[:, None]
        for _ in range(int(F.FACE['nape'])): q[ids] += .6 * w * (np.array([q[b.nb[v]].mean(0) for v in ids]) - q[ids])
        c.co = to_m(F, q); c.symmetrize()
    if F.FACE.get('back'):
        B, g, q = F.FACE['back'], F.grain / 100, to_px(F, c.co); q[:, 1] -= B['by'] * g * np.exp(-((q[:, 2] / g - B['y']) / B['reach']) ** 2) * np.clip(-q[:, 1] / (30 * g), 0, 1) * np.isin(np.arange(len(q)), b.verts('skull', 'neck')); c.co = to_m(F, q)
    if F.FACE.get('lopsided') and not straight: c.co = to_m(F, lop(F, to_px(F, c.co)))
    return c


def fit(b, F):
    if not hasattr(b, 'rough'): b.rough = b.co.copy()
    place(F, b); c = solve(F, b); b.co, b.surf, b.pw, b.head = c.co, c.surf, c.pw, c.head; [setattr(b, k, getattr(c, k)) for k in ('lips', 'lip_out', 'lip_at') if hasattr(c, k)]; F.moved = None; return b


def skin(b, F):
    """pure colour, no light. Spots, lips and lids are painted on the fine skin in dress()"""
    C = F.colors; n = len(b.co); part = lambda *k: (lambda w: (w.__setitem__(b.verts(*k, only=True), 1.), w)[1])(np.zeros(n)); t = np.ones((n, 3)) * M.srgb(C['skin']); t = M.mix(t, C['ear'], b.smooth_field(part('ear'), 2) * .40)
    t = M.mix(t, C['blush'], b.smooth_field(part('thumb', 'index', 'middle', 'ring', 'little'), 14) * .30); t = M.mix(t, C['mouth'], part('mouthbag')); return dict(tint=t, dirt=np.zeros(n), stubble=np.zeros(n), streak=np.zeros(n), **({'mat': dict(rough=C['rough'])} if 'rough' in C else {}))          # dark skin shines more at the same roughness


def dress(o, b, F, film, levels=2):
    """on the finished skin object of either pass. Needs the point attribute 'bid' (vertex of the body)"""
    n = len(o.data.vertices); idx = np.zeros(n, int); o.data.attributes['bid'].data.foreach_get('value', idx)
    if 'pw' not in o.data.attributes: o.data.attributes.new('pw', 'FLOAT', 'POINT').data.foreach_set('value', b.pw[idx])
    face_parts.open_sockets(o, b); face_parts.weld_nose(o, b, F.K)
    if film: face_parts.refine(o, b, lambda P: to_m(F, lop(F, P)), lambda P: lop(F, to_px(F, P), True), F.colors, levels)


def weights(b, W): return face_sculpt.head_weights(b, W)


def protect(b, F):
    """1 = the reduction leaves this skin alone: lids and lips are two skins, closer together than a coarse triangle is flat"""
    w = np.zeros(len(b.co)); keep = {int(v) for part in ('jaw', 'skull') for v in b.border(part, 'mouthbag', left=False)} | {int(v) for v in b.verts('lid')}
    for _ in range(4): keep |= {j for v in list(keep) for j in b.nb[v]}
    w[list(keep)] = 1; return np.clip(b.smooth_field(w, 3) * 1.2, 0, 1)


# ---------------------------------------------------------------- eyes, lashes, teeth, tongue
def rows(F, T, low):
    """a row above that belongs to the skull, a row below that goes with the jaw"""
    D = T['teeth']; k = T['mouth'].get('open', 0) - F.FACE['mouth'].get('open', 0)
    if T.get('jaw_stays'): k = -T['mouth'].get('hangs', 0)          # the jaw of the infected hangs at rest and bites when the lips part or press
    if 'pegs' not in D:
        (U, G), _ = face_parts.teeth(T, low); r, w, b = D['lower']; d, bend = D['arc']; back = D.get('back', 3.5 * T['eye']['r'] / 24); _, (V, H) = face_parts.teeth(dict(T, teeth=dict(D, lower=(r + k, w, b + k), arc=(d - back - .22 * max(k, 0), bend))), low); return dict(teethU=(U, G), teethD=(V, H))
    P = D['pegs']; m = T['mouth']; s = NS(T=T); rim = lambda key, x: face_sculpt.Surface.rim(s, key, np.array(np.arcsin(min(abs(x) / m['half'], 1))))[0][1]; m0 = F.FACE['mouth']; s0 = NS(T=F.FACE); rest = lambda x: face_sculpt.Surface.rim(s0, 0, np.array(np.arcsin(min(abs(x) / m0['half'], 1))))[0][1]; out = {}; shut = T.get('shape') in ('closed', 'press', 'frown')
    for key, name in ((0, 'teethU'), (1, 'teethD')):
        d0, bend = P['arcs'][key]; L = []
        for x, w, tall, lean in P[('upper', 'lower')[key]]:
            a, q = np.radians(lean), np.radians(x * P['turn']); R = np.array([[np.cos(a), 0, -np.sin(a)], [0, 1, 0], [np.sin(a), 0, np.cos(a)]]) @ np.array([[np.cos(q), np.sin(q), 0], [-np.sin(q), np.cos(q), 0], [0, 0, 1]])
            y = rim(1, x) if key else rest(x) - P['sneer'] * (T.get('shape') == 'sneer')          # the upper teeth belong to the skull
            L.append(wear.rbox((x, d0 - bend * x * x - (.22 * k + P['shut'][1] * (m['open'] < 2) if key else P['shut'][0] * shut), y + P['sink'][key]), (w / 2, P['thick'], tall / 2), 1.9, 1 if low else 4, None, R))
        out[name] = eyes.merge(L)
    return out


def tongue(F, T, low):
    """lies in the lower jaw, behind the teeth and a little below their edge, and moves with it: thick and grooved, round at the tip, higher at the throat"""
    G = F.FACE['tongue']; h = G['half']; u = F.FACE['eye']['r'] / 20; k = -T['mouth'].get('hangs', 0) if T.get('jaw_stays') else T['mouth'].get('open', 0) - F.FACE['mouth'].get('open', 0); D = F.FACE['teeth']
    if 'pegs' in D: return tongue_box(F, T, low)
    tip = D['arc'][0] - D.get('back', 3.5 * F.FACE['eye']['r'] / 24) - 3. * u; n, m = (9, 12) if low else (14, 20); s = np.sin(np.linspace(0, np.pi / 2, n)) * .995; a = np.linspace(0, 2 * np.pi, m, endpoint=False)
    e = np.sqrt(1 - np.clip((s - .5) / .5, 0, 1) ** 2.4); w = h[0] * 1.05 * e; up = h[2] * (.35 + .65 * e); x = np.cos(a) * w[:, None]; z = np.sin(a) * np.where(np.sin(a) > 0, 1.15, .8) * up[:, None]
    z -= G.get('groove', 0) * np.exp(-(x / (.22 * h[0])) ** 2) * (np.sin(a) > 0) * e[:, None]; y = D['lower'][2] + 2.2 * u + h[2] - .5 * G.get('curl', 0) * (1 - s) ** 1.3 + k; d = tip - 2.2 * h[1] * (1 - s) - .22 * max(k, 0)
    V = np.stack([x, np.repeat(d[:, None], m, 1), y[:, None] - z], -1).reshape(-1, 3); return V, [(i * m + j, i * m + (j + 1) % m, (i + 1) * m + (j + 1) % m, (i + 1) * m + j) for i in range(n - 1) for j in range(m)] + [tuple(range(m - 1, -1, -1)), tuple((n - 1) * m + j for j in range(m))]


def tongue_tint(F, V):
    """darker towards the throat, or it seems to float in the mouth"""
    d = V[:, 1]; t = np.clip((d - d.min()) / np.ptp(d), 0, 1)[:, None] ** 1.3; a, b = (np.array(M.srgb(c)) for c in (F.FACE['tongue'].get('deep', '#3f1518'), F.FACE['tongue'].get('color', '#ad5049'))); return a + (b - a) * t


def tongue_box(F, T, low):
    G = F.FACE['tongue']; k = T['mouth'].get('open', 0) - F.FACE['mouth'].get('open', 0); k = -T['mouth'].get('hangs', 0) if T.get('jaw_stays') else k; u0 = G['half'][0]; h = np.array(G['half'])
    def shape(u, V): V = V.copy(); V[:, 2] += G.get('curl', 0) * np.clip(-u[:, 1], -.2, 1) + G.get('groove', 0) * np.exp(-(u[:, 0] / .16) ** 2) * (u[:, 2] < 0); V[:, 0] *= 1 - .2 * np.clip(u[:, 1], 0, 1) ** 2; return V
    keep, wear.LOW = wear.LOW, False; V, Q = wear.rbox((0, 0, 0), h, h[2] * .92, 2 if low else 4, shape); wear.LOW = keep; flat = 1 if k > -.5 * F.FACE['mouth'].get('open', 0) - 1 or not F.FACE['mouth'].get('open', 0) else .5
    V = V * [1, 1, flat] + [0, G['d'] - (.8 * T['mouth'].get('hangs', 0) if T.get('jaw_stays') else 0), G['y'] + (.85 if k > 0 else .5) * k]; return V, Q          # teeth that meet leave the tongue behind them


def pieces(F, T, low):
    """name -> (points, faces) in working units; the left lash is mirrored by make()"""
    out = {k: (lop(F, v), f) for k, (v, f) in dict(rows(F, T, low), tongue=tongue(F, T, low)).items()}; out['lash'] = face_parts.lashes(T, low); return out


def make(b, F, film=False):
    low = not film; T = F.FACE; k, w = wear.LOW, None; P = pieces(F, T, low); r = Result(); S = {} if film else moved(b, F)[1]; C = F.colors; look = F.eyes
    eyed = dict(cloth='eye', color=look['colors'][1], colors=look['colors'], iris=T['iris'] / T['eye']['r'], pupil=look.get('pupil', T['pupil']), splay=T['eye'].get('splay', 0), white=look.get('white', '#f3efec'), **({'glow': look['glow']} if 'glow' in look else {}))
    r.mats = dict(eye=eyed, lash=dict(cloth='hairs', color=C.get('lash', '#1a0f0c')), teeth=dict(cloth='teeth', color=F.teeth_color), tongue=dict(cloth='tongue')); r.notes['eyes'] = {}; E = T['eye']; eyed.update({'highlight': F.light} if F.light else {})
    for s, side in ((1, 'L'), (-1, 'R')):
        V, Q, uv = face_parts.eyeball(T, T['iris'], s, low); G = wear.Faces(Q); G.uv = np.array(uv); G.keep = True; r.pieces.append(Piece('eye' + side, to_m(F, V), G, 'eye', weigh='eye' + side, strip=True)); r.notes['eyes']['eye' + side] = (to_m(F, np.array([E['x'] * s, E['d'], E['y']])), E['r'] * F.K)
        V, Q = P['lash']; r.pieces.append(Piece('lash' + side, to_m(F, V * [s, 1, 1]), Q if s > 0 else [f[::-1] for f in Q], 'lash', weigh='head', strip=True, moves=S.get('lash' + side)))
    tone = dict(zip(('teethU', 'teethD'), face_parts.tooth_tint(T, low, F.teeth_color))) if 'pegs' not in T['teeth'] else {}
    if 'pegs' not in T['teeth']: tone['tongue'] = tongue_tint(F, P['tongue'][0])
    for n in ('teethU', 'teethD', 'tongue'): V, Q = P[n]; r.pieces.append(Piece(n, to_m(F, V), Q, 'tongue' if n == 'tongue' else 'teeth', weigh='head', strip=True, sub=int(film and n == 'tongue' and n not in tone), moves=S.get(n), tint=tone.get(n)))
    u = E['r'] / 20; at = b.surf.front(np.array([[E['x'] + 4 * u, 0, (E['y'] + T['mouth']['y']) / 2 + 5 * u]]))[0]
    for s, side in ((1, 'L'), (-1, 'R')): r.moving.append(Moving('blob', 'cheek', 'cheek' + side, 'head', more=dict(at=to_m(F, at * [s, 1, 1] - [0, 6 * u, 0]).tolist(), size=[18 * u * F.K] * 3, most=.75)))
    return r


# ---------------------------------------------------------------- shapes
def moved(b, F):
    """every shape once: moves of the skin per body vertex, of the pieces per point, and of the brow line, in metres"""
    if getattr(F, 'moved', None): return F.moved
    skin_, piece = {}, {}; line = {}; soft = 7 * F.K * F.FACE['eye']['r'] / 20; names = []
    def parts(c, T, W): return {**{n: v for n, (v, _) in pieces(F, T, True).items()}, 'brow': brow_points(c.surf, W), 'browR': brow_points(c.surf, dict(W, pts=W.get('pts_r', W['pts'])))}
    for n, full, d, T in FS.move(F.FACE, F.BROW, lambda T: solve(F, b, T), parts, SHAPES):
        skew = F.FACE.get('skew', {}).get(n, 0); uneven = lambda x: 1 + skew * np.tanh(x / (6 * F.K * F.FACE['eye']['r'] / 20))          # a crooked smile: one side goes further
        skin_[n] = full * (FS.one_side(n, b.co[:, 0], soft) * uneven(b.co[:, 0]))[:, None]
        for q, v in d.items():
            if q in ('brow', 'browR'):
                if not FS.is_blink(n): line.setdefault(q, {})[n] = turn(F, v) * (1 + skew * (1 if q == 'brow' else -1))
            elif q == 'lash':
                for s, side in ((1, 'L'), (-1, 'R')): piece.setdefault('lash' + side, {})[n] = turn(F, v * [s, 1, 1]) * (0 if FS.is_blink(n) and n[-1] != side else 1 + skew * s)
            elif not FS.is_blink(n): piece.setdefault(q, {})[n] = turn(F, v)
    F.moved = skin_, piece, line; return F.moved


def shapes(b, F): return moved(b, F)[0]


def carry(b, F, o):
    """field per body vertex -> field per point of the game mesh o, without mixing the two skins of a lip or a lid"""
    u = F.K * F.grain / 100; go = FS.carry(b.co, b.faces, o, 9 * u * 100 / 214); P = np.array([v.co for v in o.data.vertices]); k = FS.hold_cut(P, [tuple(p.vertices) for p in o.data.polygons], 9 * u)[:, None]; return lambda m: go(m) * k          # the edge at the neck stays with the body, or a jaw that shuts opens a slit under the chin


# ---------------------------------------------------------------- what hair, beard and brows hang on
def brow_points(surf, W, n=16):
    P = face_parts.catmull(np.array(W['pts'], float), np.linspace(0, 1, n)); p = np.stack([P[:, 0], np.full(n, surf.c[1] + 23. * surf.u), P[:, 1]], 1); return surf(surf.front(p), False)


def brow_line(b, F, side='L'):
    P = to_m(F, brow_points(b.surf, F.BROW if side == 'L' or 'pts_r' not in F.BROW else dict(F.BROW, pts=F.BROW['pts_r']))); return P if side == 'L' else P * [-1, 1, 1]


def brow_moves(b, F):
    """P (n, 3) metres -> {shape: (n, 3) metres}: a brow has its own movement, the skin below hardly moves"""
    line = moved(b, F)[2]; L, R = brow_line(b, F), brow_line(b, F, 'R') * [-1, 1, 1]
    def go(P):
        P = np.asarray(P, float); out = {}
        s = np.where(P[:, 0] < 0, -1, 1); t = np.zeros(len(P)); Q = P * np.stack([s, s * 0 + 1, s * 0 + 1], 1)
        for on, A in ((s > 0, L), (s < 0, R)): x = A[:, 0]; t[on] = np.interp(Q[on, 0], x, np.arange(len(x)))
        i = np.minimum(t.astype(int), len(L) - 2); f = (t - i)[:, None]
        for n in line['brow']: D = np.where((s > 0)[:, None], line['brow'][n][i] * (1 - f) + line['brow'][n][i + 1] * f, line['browR'][n][i] * (1 - f) + line['browR'][n][i + 1] * f); out[n] = D * np.stack([s, s * 0 + 1, s * 0 + 1], 1)
        return out
    return go


def marks(b, F, n=24):
    """landmarks of the face at rest, metres. lip_up, lip_low: outer edge of the red, right corner to left corner"""
    T, s = F.FACE, b.surf; m = T['mouth']; u = s.u; lay = lambda x, y: s(s.front(np.stack([np.asarray(x, float), np.full(len(x), s.c[1] + 23 * u), np.asarray(y, float)], 1)), False); out = {}
    if 'corner' in m:
        a = np.linspace(-np.pi / 2, np.pi / 2, n)
        for key, name in ((0, 'lip_up'), (1, 'lip_low')): P, N = s.rim(key, np.abs(a)); q = P + N * (s.lip_width(key, np.abs(a)) * 1.3)[:, None]; out[name] = lay(q[:, 0] * np.sign(a), q[:, 1])
    else:
        x = np.linspace(-m['half'], m['half'], n); full = np.maximum(1 - (x / m['half']) ** 2, 0) ** .8; e, l = s.edges(x); out['lip_up'], out['lip_low'] = lay(x, e - m['up'] * full), lay(x, l + m['low'] * full)
    N = T['nose_form']; y = max(p[0] for p in N['prof']) if 'ball' not in N else N['ball'][1] + N['ball'][4]; out['nose_base'] = lay([0.], [y])[0]; c = np.array(T['chin'], float)[:6]; i = int(np.argmin(np.abs(c[:, 1] - 97.5 * F.grain / 100))); px = to_px(F, b.co)
    mid = np.flatnonzero((np.abs(b.co[:, 0]) < 1e-5) & (np.abs(px[:, 2] - c[i, 1]) < 5 * u)); out['chin'] = np.array([0, *px[mid[np.argmax(px[mid, 1])], 1:]]) if len(mid) else np.array([0, *c[i]]); A = T['ear']; e = px[b.verts('ear')]; e = e[(e[:, 0] > 0) & (np.abs(e[:, 2] - T['eye']['y']) < 6 * u)]; out['ear_front'] = e[np.argmax(e[:, 1])] if len(e) else np.array([A['x0'], A['front'], T['eye']['y']]); return {k: to_m(F, lop(F, np.atleast_2d(v))).reshape(np.shape(v)) for k, v in out.items()}


def check(glb):
    """plays every mood and pair of mouth shapes on the finished file (kit/face_check.py, a Blender of its own). A fault stops the build"""
    import bpy, subprocess
    r = subprocess.run([bpy.app.binary_path, '-b', '--factory-startup', '--python-exit-code', '1', '-P', str(Path(__file__).with_name('face_check.py')), '--', str(glb)], capture_output=True, text=True); say = [l for l in r.stdout.splitlines() if l.startswith(('TEETH', 'SKIN', 'SMILE'))]
    if r.returncode: raise ValueError('face: teeth outside the mouth, a fold beside it, a smile in anger, pain or fear, or the check broke: ' + (' '.join(say) or (r.stderr or r.stdout)[-600:]))
    return say
