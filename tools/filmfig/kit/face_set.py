"""Small changes to a face base through named settings: recipe `face.set`, e.g. {"jaw": 0.3, "age": 0.6}. 0 = the base as it is, -1 to 1 is the
range in which every face stays clean. All numbers are in head measure (kit/face_table.py). A new setting = one function and one line in KNOWN."""
import copy
import numpy as np

ss = lambda a, b, x: (lambda t: t * t * (3 - 2 * t))(np.clip((np.asarray(x, float) - a) / (b - a), 0, 1))
bump = lambda x, c, r: np.exp(-((np.asarray(x, float) - c) / r) ** 2)
ROWS = (('skull', 0), ('chin', 1), ('line', 1), ('points', 2), ('zmap', 1), ('zmap_side', 1))


def rows(T, f):
    """moves every row of head, jaw and cheeks: y -> f(y)"""
    for k, c in ROWS:
        for r in T.get(k, ()): r[c] = float(f(r[c]))
    T['jaw_limit']['y'] = [float(f(y)) for y in T['jaw_limit']['y']]


def wide(T, f):
    """f(y) = factor of the width. Points of the cheek near the mouth stay: pulled inwards they would tear a hole into its corner as soon as it smiles"""
    h = T['mouth']['half']
    for r in T['skull']: r[1] *= float(f(r[0]))
    for r in T['points']: r[0] *= 1 + (float(f(r[2])) - 1) * float(ss(h, 2 * h, r[0]) if r[2] > T['eye']['y'] + 8 else 1)


def fore(T, f):
    """f(x, y) = how far the skin comes forward"""
    for r in T['points']: r[1] += float(f(r[0], r[2]))
    for r in T['line']: r[0] += float(f(0, r[1]))


def rows_of_teeth(T, k):
    """a smaller mouth or jaw needs narrower rows of teeth, or they come through the cheek; a bigger one keeps them"""
    for q in ('upper', 'lower'):
        t = T['teeth'].get(q)
        if t: t[1] *= min(k, 1.)


def jaw(T, v): E, M = T['eye']['y'], low(T); wide(T, lambda y: 1 + .16 * v * ss(E + 6, M + 4, y)); rows_of_teeth(T, 1 + .08 * v)
def low(T): return T['mouth']['y'] + T['mouth'].get('open', 0)


def chin(T, v):
    M = low(T) + 1.5; f = lambda y: y + 3.6 * v * ss(M, 100, y) if y <= 100 else y + 3.6 * v; rows(T, f)
    for k in ('lower',):
        t = T['teeth'].get(k)
        if t: t[0] = max(t[0] + (1. if v > 0 else 2.6) * v, t[2] + 1.2)          # a short chin has no room for long roots


def cheeks(T, v):
    """+ round, - hollow: a hollow sits higher and further out, clear of the corner of the mouth"""
    c = (T['eye']['y'] + T['mouth']['y']) / 2 + (5 if v > 0 else 2); h = T['mouth']['half']; wide(T, lambda y: 1 + .055 * v * bump(y, c, 10)); fore(T, (lambda x, y: 2. * v * bump(y, c, 9) * ss(6, 14, x)) if v > 0 else (lambda x, y: 2.6 * v * bump(y, c, 7) * ss(h, h + 7, x)))


def nose(T, v, high=1.):
    N = T['nose_form']; k = 1 + (.28 if v > 0 else .22) * v; h = 1 + (.36 if v > 0 else .24) * v * high
    for r in N['prof']: r[1] *= h
    for r in N['width']: r[1] *= k
    if 'ball' in N: B = N['ball']; B[0] += (h - 1) * B[3] * .5; B[2] *= k; B[3] *= h; B[4] *= 1 + .12 * v * high
    if 'wings' in N: W = N['wings']; W[0] *= k; W[3] *= k; W[4] *= h
    if 'nose_patch' in T: T['nose_patch']['half'] = [a * (1 + .8 * (k - 1)) for a in T['nose_patch']['half']]
    for q in ('hole', 'dent', 'wing'):
        if q in N: N[q][0 if q != 'wing' else 0] *= k


def nosewide(T, v): nose(T, v, 0.)
def eyes(T, v):
    """+ far apart, - close together. How big they are is body.eye of the recipe"""
    T['eye']['x'] += 1.8 * v


def deep(T, v):
    """+ eyes lie deep under the bone of the brow, - they stand out"""
    T['eye']['d'] -= 1.3 * v; ridge(T, .8 * v)


def hood(T, v):
    """0 to 1: heavy skin hangs over the lid, most on the outside"""
    E = T['eye']; k = E['r'] / 20; a, c = E['upper'][0][0], E['upper'][-1][0]; F = T['fold']; F['up'] *= 1 - .4 * v; F['depth'] += .45 * v
    for r in E['upper']: t = (r[0] - a) / (c - a); r[1] -= 4.2 * k * v * 4 * t * (1 - t) * (.6 + .5 * t)


def lids(T, v):
    """+ wide awake, - sleepy: the upper lid opens or hangs, the lower one follows a little"""
    E = T['eye']; k = E['r'] / 20; a, c = E['upper'][0][0], E['upper'][-1][0]; mid = lambda x: max(1 - (2 * (x - (a + c) / 2) / (c - a) / 1.02) ** 2, 0)
    for r in E['upper']: r[1] += 4.4 * k * v * mid(r[0])
    for r in E['lower']: r[1] -= 1.2 * k * v * mid(r[0])


def tilt(T, v):
    """+ outer corners up, - down"""
    for q in ('upper', 'lower'):
        for r in T['eye'][q]: r[1] += .16 * v * r[0]


def mouth(T, v): T['mouth']['half'] *= 1 + .14 * v; rows_of_teeth(T, 1 + .34 * v); T['teeth']['arc'][0] += 2.2 * min(v, 0)


def lips(T, v):
    M = T['mouth']; M['up'] *= 1 + .4 * v; M['low'] *= 1 + .32 * v; M['puff'] = [p * (1 + .4 * v) for p in M['puff']]


def red(T, v):
    """+ more colour in the lips, - paler; their own colour stays that of the skin"""
    T['red'] = [min(r * (1 + .5 * v), 1.) for r in T.get('red', (.62, .55))]


def smile(T, v): M = T['mouth']; M['corner' if 'corner' in M else 'smile'] += 2. * v * (-1 if 'corner' in M else 1)


def brow(T, v):
    """+ higher"""
    for q in ('pts', 'pts_r'):
        for r in T['brow'].get(q, ()): r[1] -= 2.4 * v


def ridge(T, v): y0 = T['eye']['y'] - 14; fore(T, lambda x, y: 1.5 * v * bump(y, y0, 5) * ss(27, 18, x))
def ears(T, v):
    A = T['ear']; c, d = (A['top'] + A['low']) / 2, (A['front'] + A['back']) / 2; k = 1 + .25 * v; A['top'], A['low'] = c + (A['top'] - c) * k, c + (A['low'] - c) * k; A['back'] = A['front'] + (A['back'] - A['front']) * k; A['x1'] = A['x0'] + (A['x1'] - A['x0']) * k


def age(T, v):
    """0 to 1: laugh lines, soft bags, crow's feet, one line on the forehead; the lids hang, lips get thinner. The places come from the face itself. Below 0: nothing but fuller lips"""
    lips(T, -.45 * v)
    if v <= 0: return
    E, M, N = T['eye'], T['mouth'], T['nose_form']; x, y, k = E['x'], E['y'], E['r'] / 10.5; lids(T, -.35 * v); h = M['half']; cy = M.get('corner', M['y'] - M['smile']); wx, wy = (N['wings'][0] + N['wings'][3], N['wings'][2]) if 'wings' in N else (N['ball'][2], N['ball'][1] + 2) if 'ball' in N else (6., 73.); ox = E['upper'][-1][0]; oy = E['upper'][-1][1]
    down = min(q[1] for q in E['lower']); mid = (h + wx) / 2 + 1.5; C = [dict(pts=[(wx + 1.2, wy - .5), (mid, wy + 2.6), (h + 1.8, cy - 2.6), (h + 3.6, cy + 1), (h + 3.8, cy + 4)], depth=.52, width=1.05, bulge=.8, ends=(.4, .6)), dict(pts=[(h + 2.4, cy + 2.6), (h + 3.4, cy + 6), (h + 3., cy + 9.6)], depth=.34, width=.95, bulge=.5, ends=(.4, .5)),
        dict(pts=[(x - 6.6 * k, y - down + .8), (x - 3.2 * k, y - down + 3.2), (x + 1.2 * k, y - down + 4.2), (x + 6 * k, y - down + 3.)], depth=.40, width=.72, bulge=-.35, ends=(.3, .45)), dict(pts=[(x + ox + 1.5, y - oy - 2.4), (x + ox + 3.3, y - oy - 4), (x + ox + 4.9, y - oy - 4.9)], depth=.26, width=.42, bulge=.4, ends=(.35, .4)),
        dict(pts=[(x + ox + 1.6, y - oy + .4), (x + ox + 3.7, y - oy + .4), (x + ox + 5.3, y - oy + .9)], depth=.26, width=.42, bulge=.4, ends=(.35, .4)), dict(pts=[(1.9, y - 24.6), (8.4, y - 25.7), (15.9, y - 24.8)], depth=.26, width=.56, bulge=.4, ends=(.05, .5))]
    T['creases'] = T.get('creases', []) + [dict(c, depth=c['depth'] * 1.7 * v, width=c['width'] * 1.2) for c in C]; T['pigment'] = max(T.get('pigment', 0), .22 * min(v, 1.)); T.setdefault('paint', []).extend([['lid', .3 * v, x, y + 8 * k, 7.5 * k, 2.2 * k], ['lid', .16 * v, mid, wy + 5, 2.4, 5.]])          # deeper, and a little darker: seen from the game's distance


def crown(T, v):
    """+ higher, - lower and rounder: everything above the brows; ears, eyes, jaw and the size of the rest stay"""
    y0 = T['eye']['y'] - 13; rows(T, lambda y: y0 - (y0 - y) * (1 + .16 * v * ss(0, 8, y0 - y)) if y < y0 else y); top = T['skull'][0][0]; c = (T['skull'][6][2] + T['skull'][6][4]) / 2
    if v >= 0: return
    i = next(i for i, r in enumerate(T['skull']) if r[0] > y0 - 6); y1, *R = T['skull'][i]          # low, but an even arch from the forehead over the top to the back, not a lid with four corners
    for r in T['skull'][1:i]:
        s = float(1 - ((y1 - r[0]) / (y1 - top)) ** 2) ** .5; k = min(-v, 1)
        for q, m in ((1, 0), (2, c), (4, c)): r[q] += k * (m + (R[q - 1] - m) * s - r[q])


def back(T, v):
    """+ a fuller back of the head between ear and nape (faces.solve does it, after the nape is evened out)"""
    T['back'] = dict(y=T['eye']['y'] + 6, reach=17., by=8. * v)


def furrows(T, v):
    """0 to 1: two soft folds right across the forehead, below and above the line that `age` draws; most seen where no hair covers it"""
    y = T['eye']['y']; T['creases'] = T.get('creases', []) + [dict(pts=[(0., y - s + .6), (5.5, y - s - .4), (11.5, y - s - .3), (w, y - s + 1.3)], depth=d * v, width=1.25, bulge=.5, ends=(.001, .5)) for s, w, d in ((19.6, 16., .62), (30.6, 13., .5))]


def shine(T, v):
    """+ skin shines more, - it is duller, all over the body (faces.load gives it to the material)"""
    T['shine'] = v


def stubble(T, v): T['stubble'] = max(v, 0.)          # 0 to 1: the shadow of a shaven beard, only painted


def _brows(T, inner, outer):
    """rows: + up"""
    for q in ('pts', 'pts_r'):
        P = T['brow'].get(q, ()); lo, hi = (min(r[0] for r in P), max(r[0] for r in P)) if P else (0, 1)
        for r in P: t = (r[0] - lo) / (hi - lo); r[1] -= inner * (1 - t) ** 1.5 + outer * t ** 1.5


# ------------------------------------------------ how a face rests, 0 to 1. The shapes play on top of it
def grumpy(T, v): smile(T, -1.7 * v); _brows(T, -2.8 * v, .9 * v); lids(T, -.22 * v)
def tusks(T, v):
    """+ bigger lower teeth; only for a mouth with single teeth (`pegs`)"""
    for r in T['teeth'].get('pegs', {}).get('lower', ()): r[1] *= 1 + .12 * v; r[2] *= 1 + .3 * v


def gape(T, v):
    """- the mouth opens less far, 1 = 40 % of its opening. For a small head on a thick neck: opened wide and bent, the chin went through the throat (mega)"""
    from kit import face_shapes; O = T.setdefault('shapes', {}).setdefault('open', {}); O['jaw'] = O.get('jaw', face_shapes.AMOUNT['open']['jaw']) * (1 + .4 * v)


def agape(T, v):
    """+ the mouth stands further open at rest, 1 = twice as far, the lower lip and its teeth go down with it. For a face whose mouth is open anyway (alpha): a hole that reads from above"""
    T['mouth']['open'] *= 1 + v


def scowl(T, v): _brows(T, -11. * v, 6. * v)          # the brows alone: down to the root of the nose, up outside. For a face whose own brows hang outwards (the giant)
def worried(T, v): smile(T, -.95 * v); _brows(T, 2.6 * v, -1.5 * v); lids(T, .2 * v)
def dreamy(T, v): lids(T, -.62 * v); _brows(T, 1.5 * v, .5 * v); smile(T, .25 * v)
def tired(T, v):
    """0 to 1: days without sleep. Bags and shadows under the eyes, brows that hang outside, the mouth sinks; the eyes stay open, or from the camera of the game she sleeps"""
    smile(T, -.7 * v); _brows(T, 1.2 * v, -1.6 * v); lids(T, -.12 * v)
    E = T['eye']; k = E['r'] / 10.5; x, y = E['x'], E['y'] - min(q[1] for q in E['lower'])
    T['creases'] = T.get('creases', []) + [dict(pts=[(x - 7.4 * k, y + 1.4 * k), (x - 3.4 * k, y + 5. * k), (x + 1.6 * k, y + 6.2 * k), (x + 6.6 * k, y + 4.4 * k)], depth=.8 * v, width=1.0, bulge=-.5, ends=(.3, .4))]
    T.setdefault('paint', []).extend([['lid', .5 * v, x - .4 * k, y + 2.8 * k, 8. * k, 3.4 * k, 1.6], ['lid', .3 * v, x - 6.5 * k, y + .5 * k, 3. * k, 4. * k]])


def cheerful(T, v):
    smile(T, .8 * v); cheeks(T, .4 * v); _brows(T, .4 * v, .9 * v)


def stare(T, v):
    """0 to 1: the eyes torn open at rest; on an infected face, whose lids else hang, the mouth stands open in a cry as well"""
    T['stare'] = v; lids(T, .9 * v); _brows(T, 3. * v, 5. * v); U = T['teeth']['upper']; T['teeth']['upper'] = [U[0] + 1.6 * v, U[1], U[2] + 1.6 * v]          # knit brows; the upper teeth show


def turned(T, v):
    """0 to 1: infected. Nothing friendly is left at rest: the mouth hangs a little open, its corners sink, one side lower, the lids are heavy however big the eye is; in rage the brows meet in a V. Works on every base; the infection sets it"""
    from kit import face_shapes
    M, E = T['mouth'], T['eye']; k = E['r'] / 10.5; o = M.get('open', 0); cry = T.get('stare', 0); S = T.setdefault('shapes', {}); q = lambda n: S.setdefault(n, {})
    if 'corner' not in M:
        T['teeth'].setdefault('rise', M['smile']); M['smile'] += (-3.2 * k - M['smile']) * v; more = max((4.6 + 7. * cry) * k - o, 0) * v
        if more:
            keep = q('open'); S['open'] = dict(jaw=more * 20 / E['r'], wide=0, smile=0); J = T['jaw_limit']; D = face_shapes.variant(dict(T, jaw_limit=(J['at'], J['y']), settled=None), 'open'); D['settled'] = T.get('settled'); D['jaw_limit'] = dict(at=J['at'], y=[float(y) for y in D['jaw_limit'][1]]); D['shapes']['open'] = keep; [D.pop(n) for n in ('shape', 'mouth_at_rest')]; D['eye'].pop('rim'); T.clear(); T.update(D); L = T['teeth']['lower']; T['teeth']['lower'] = [L[0] + more, L[1], L[2] + more]; S = T['shapes']
            D = T['teeth']; T['mouth']['hangs'] = max(more, D['lower'][2] - D['upper'][2] - .3 * k); S.setdefault('bare', {})['gap'] = 9 + 3.5 * v          # so far the jaw rises until the rows of teeth meet
            for n in ('open', 'slack'): S.setdefault(n, {}); S[n]['jaw'] = S[n].get('jaw', face_shapes.AMOUNT[n]['jaw']) - more * 20 / E['r']; S[n]['jaw'] = max(S[n]['jaw'], .5)          # the jaw hangs already: it opens as far as that of a healthy face, not further
    M, E = T['mouth'], T['eye']; m = (E['upper'][0][0] + E['upper'][-1][0]) / 2; at = lambda R: float(np.interp(m, [p[0] for p in R], [p[1] for p in R])); gap = at(E['upper']) - at(E['lower']); f = 1 - v * (1 - min(.31 * 2 * E['r'] / gap, 1)); f += (1.12 - f) * cry; X, Y = zip(*sorted(E['lower']))
    for r in E['upper'][1:-1]: y = float(np.interp(r[0], X, Y)); r[1] = y + (r[1] - y) * f
    F = q('fear'); F['smile'] = F.get('smile', -6.3) * (1 - .4 * v)          # the corners hang already; twice as far they fold over
    B = q('bare'); [B.update({n: B[n] + (face_shapes.AMOUNT['bare'].get(n, 0) - B[n]) * v}) for n in ('droop', 'low') if n in B]          # and hang once is enough for the teeth to show under a moustache
    N = q('sneer'); N['smile'] = N.get('smile', -4.7) * (1 - .4 * v); N['rise'] = N.get('rise', .9) + 2 * v          # the lip goes up over the teeth when they strike
    if cry: O, K = q('open'), q('slack'); F['smile'] *= 1 - .7 * cry; O['smile'] = O.get('smile', face_shapes.AMOUNT['open'].get('smile', 0)) * (1 - cry); K['smile'] = K.get('smile', face_shapes.AMOUNT['slack'].get('smile', 0)) * (1 - .8 * cry); O['jaw'] *= 1 - .4 * cry          # a mouth in a cry has little skin left to pull
    if 'hangs' in M:
        # A narrow mouth with thin lips runs out of skin at the corner first. Count the
        # drop already present at rest when two sad shapes pull on the same lip.
        span = max(M['half'], 2.5 * (M['up'] + M['low']))
        pull = 1 - .6 * ss(.26, .29, -M['smile'] / span)
        if pull < 1:
            # Fear also stretches and thins the lip. A smile played backwards
            # pulls that thin edge through the lining. Keep the eye movement.
            F.update(face_shapes.lessen(face_shapes.AMOUNT['fear'] | F, pull))
            K, G = q('slack'), q('frown')
            K['smile'] = K.get('smile', face_shapes.AMOUNT['slack']['smile']) * pull
            G['droop'] = G.get('droop', face_shapes.AMOUNT['frown']['droop']) * pull
    F['up'] = F.get('up', 1.5) + .75 * gap * max(1 - f, 0) * 20 / E['r']          # afraid, the heavy lids go all the way up
    L = T.setdefault('lopsided', dict(y=M['y'], reach=[M['half'] * 1.45, 10.], from_=20., drop=0., shift=0.)); L['drop'] = -max(abs(L['drop']), .15 * v)
    q('blink')['even'] = True
    A = q('browDown'); p = T['brow']['pts'][0]; low = max(6. * k, .62 * (E['y'] - max(r[1] for r in E['upper']) - p[1]))          # a brow that sits high above the eye has a longer way
    A['v'] = [round((1 - v) * a + v * b, 3) for a, b in zip(A.get('v') or [3.4, 2.4, 1.3, .2, -.8], (low, .73 * low, .23 * low, -2.2 * k, -4.8 * k))]; A['up'] = A.get('up', -.7) - .8 * v; A['tilt'] = max(A.get('tilt', 0), 1.3 * v)


def proud(T, v):
    """brows up, lids low, one corner of the mouth higher"""
    lids(T, -.42 * v); _brows(T, .5 * v, 1.9 * v); smile(T, -.3 * v); M = T['mouth']
    if 'lopsided' not in T: T['lopsided'] = dict(y=M['y'], reach=[M['half'] * 1.45, 10.], from_=20., drop=-.075 * v, shift=0.)


def lashes(T, v):
    """+ longer, - shorter; at -1 only the dark line of the lid is left, so that every base can be a man or a woman"""
    L = T['lash']; L['band'] = [[a, h * (1 + .35 * v)] for a, h in L['band']]; L['hairs'] = [[a, n * (1 + .6 * v), *r] for a, n, *r in L['hairs']] if v > -.95 else []


KNOWN = dict(jaw=jaw, chin=chin, cheeks=cheeks, nose=nose, nosewide=nosewide, eyes=eyes, lids=lids, tilt=tilt, mouth=mouth, lips=lips, red=red, smile=smile, brow=brow, ridge=ridge, ears=ears, age=age, deep=deep, lashes=lashes, stubble=stubble, stare=stare, hood=hood, crown=crown, back=back, furrows=furrows, shine=shine, grumpy=grumpy, scowl=scowl, tusks=tusks, gape=gape, agape=agape, worried=worried, dreamy=dreamy, tired=tired, cheerful=cheerful, proud=proud, turned=turned)


def lies(T):
    """how high the corners of the mouth lie; the middle of the open upper lid, in parts of the eyeball; half the mouth's width; the skin below the mouth, half the width of the face beside it, the lips"""
    M, U = T['mouth'], T['eye']['upper']; m = (U[0][0] + U[-1][0]) / 2; K = sorted((r[0], r[1]) for r in T['skull'])
    return -M['corner'] if 'corner' in M else M['smile'], float(np.interp(m, [p[0] for p in U], [p[1] for p in U])) / T['eye']['r'], M['half'], max(y for _, y in T['line']) - M['y'], float(np.interp(M['y'], *zip(*K))), M['up'] + M['low']


def apply(T, S):
    bad = set(S) - set(KNOWN)
    if bad: raise ValueError(f'face.set: unknown {sorted(bad)}; known: {" ".join(KNOWN)}')
    T = json_copy(T); was = lies(T)
    for k, v in sorted(S.items(), key=lambda q: q[0] == 'turned'):                 # the infection comes last: it takes the character out of a face
        if not -1.5 <= v <= 1.5: raise ValueError(f'face.set.{k} = {v}: the range is -1 to 1')
        if k == 'turned': corners(T, was[0]); awake(T, was[1])
        if k == 'turned': T['settled'] = settled(T, was, 1 - v)
        KNOWN[k](T, float(v))
    if 'settled' not in T: corners(T, was[0]); awake(T, was[1]); T['settled'] = settled(T, was)
    return T


def corners(T, was, free=2.5, most=4.5):
    """settings that pull the corners of the mouth the same way add up only so far (head measure): beyond that the skin beside them folds"""
    M = T['mouth']; k, way = ('corner', -1) if 'corner' in M else ('smile', 1); d = way * M[k] - was; a = abs(d)
    if a > free: M[k] = way * (was + np.sign(d) * (free + (most - free) * np.tanh((a - free) / (most - free))))


AWAKE = 21.          # degrees above the middle of the eyeball
def awake(T, own):
    """the camera of the game looks down on the face: an upper lid that rests lower than this hides the eye there, and the figure sleeps while it walks. So settings lower it no further, unless the base itself lies lower"""
    low = min(np.sin(np.radians(AWAKE)), own); lid = lies(T)[1]
    if lid < low - 1e-6: lids(T, (low - lid) * T['eye']['r'] / (4.4 * T['eye']['r'] / 20)); print(f'T face: the settings rest the upper lid at {np.degrees(np.arcsin(lid)):.0f} degrees; raised to {np.degrees(np.arcsin(low)):.0f}, or the eyes look shut from the camera of the game. For a weary face use `tired`')


def settled(T, was, k=1.):
    """what the settings did to the rest of mouth and lids, and how much of the skin round the mouth they left: strong moods take it back (face_shapes.give_way)"""
    now = lies(T); return dict(smile=(now[0] - was[0]) * k, lid=(now[1] - was[1]) * k, half=max(now[2] - was[2], 0.), room=min(now[3] / was[3], 1.) * min(now[4] / was[4], 1.) * min(was[2] / now[2], 1.) ** 2 * min(now[5] / was[5], 1.) ** .5)


def json_copy(T): return {k: json_copy(v) for k, v in T.items()} if isinstance(T, dict) else [json_copy(v) for v in T] if isinstance(T, (list, tuple)) else copy.copy(T)
