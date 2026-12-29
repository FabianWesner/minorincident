"""Reflective bands (bands.json) for any clothes: rings round trousers, sleeves and trunk, a shining strip on a coloured one. They are sewn onto the garment they lie on,
so they swing, tear and are cut off with it.
`legs` = heights on the base man, `arms` = shares of the way from the armhole to the cuff, `trunk` = shares of the way from neck to hem; `width` in chest widths, `stripe` = its share of the width.
`cross` = a round patch with a cross on both sleeves: `at` = share of the way down the sleeve, `turn` = angle round it. White on GREEN, the first-aid sign: a red cross on white and a white one on red are protected signs, never use them"""
import numpy as np
from .. import garment as G, wear as W
from .sweater import follow, gap, TAU


def ring(t, S, P, N, D, w, rule, pair, closed=True):
    if closed:                                           # over the edge of a fold the band turns gently, or its shining strip dives into it
        for _ in range(6): N = N + .5 * (np.roll(N, 1, 0) + np.roll(N, -1, 0))
        N = N / np.linalg.norm(N, axis=1, keepdims=True)
    put = t.pair if pair else t.add; m = D['mats']; band = G.tape(S, P, N, w, 1.2, 6, D.get('up', .9), closed); put(f'reflect_{rule}', *band, m['mat'], rule=rule)
    if t.film and m.get('stripe'): put(f'reflect_{rule}_stripe', *G.tape(W.Surface(band[0], [tuple(f) for f in band[1]]), P, N, w * D.get('stripe', .44), 1., 6, .1, closed), m['stripe'], host=f'reflect_{rule}', rule=rule)          # clings to the band, not to the cloth: over a fold it would dive into the band


def sewn_on(s, n, line):
    """the bands belong to this garment from now on, its recipe paints them too"""
    for q in s.pieces[n:]: q.line = line


def cross(t, S, p, n, D, host, rule, pair):
    """round patch with a cross on it, painted onto the cloth below; `size` in chest widths"""
    if not t.film: return
    r = D['size'] * t.M.wide; m = D['mats']; put = t.pair if pair else t.add; e = np.linspace(0, TAU, 25)[:-1]; put('patch', *W.decal(S, p, np.stack([r * np.cos(e), r * np.sin(e)], 1), 1., .2, 5, n=64), m['field'], host=host, rule=rule)
    for a, b in ((.62, .21), (.21, .62)): put('patch', *W.patch(S, p, (a * r, b * r), .04 * r, 1., 1.3, n=(12, 12)), m['cross'], host=host, rule=rule)


def make(s, D):
    s = s.tailor; M = s.M; w = D['width'] * M.wide; a = np.linspace(0, TAU, 90, endpoint=False); worn = getattr(s, 'tops', None) or []
    if D.get('legs') and hasattr(s, 'legs'):
        L = s.legs; n = len(s.pieces); line = next(q.line for q in s.pieces if q.rule == 'leg' and q.name.startswith('leg'))
        for u in D['legs']:
            t = float(L.t(float(M.leg(u)[0])))
            if t < .97: ring(s, s.on['leg'], *follow(L.at, a, np.full(90, t), 1.6), D, w, 'leg', True)
        sewn_on(s, n, line)
    if D.get('bag'):                                     # the same patch on the lid of the bag
        q = next((q for q in s.pieces if q.name == 'bag_flap'), None)
        if q is not None and s.film: S = W.Surface(q.V, [tuple(f) for f in q.F]); c = q.V.mean(0); n = len(s.pieces); h = S.cast(c + [9 * M.wide, 0, 0], (-1, 0, 0)); cross(s, S, h[0], h[1], D['bag'], 'bag_flap', q.rule, False); sewn_on(s, n, q.line)
    g = next((o for o in worn if 'sleeved' in o.__dict__), None)
    if D.get('arms') and g is not None:
        n = len(s.pieces); line = next(q.line for q in s.pieces if getattr(q, 'layer', None) is g and q.rule == 'sleeve')
        for q in D['arms']: ring(g, g.sleeved, *follow(g.L.at, a, np.full(90, g.L.cut + (1 - g.L.cut) * q), 1.6), D, w, 'sleeve', True)
        if D.get('cross'): C = D['cross']; p, k = follow(g.L.at, np.array([C.get('turn', np.pi / 2)]), np.array([g.L.cut + (1 - g.L.cut) * C['at']]), 1.); cross(g, g.sleeved, p[0], k[0], C, 'sleeve', 'sleeve', True)
        sewn_on(s, n, line)
    if D.get('trunk') and worn:
        g = worn[0]; n = len(s.pieces); line = next(q.line for q in s.pieces if getattr(q, 'layer', None) is g)
        for q in D['trunk']:
            b = a if not g.T.open else np.linspace(float(gap(g.D)(q)) + .02, TAU - float(gap(g.D)(q)) - .02, 90); ring(g, g.on['trunk'], *follow(g.T.at, b, np.full(90, q), 1.6), D, w, 'trunk', False, not g.T.open)
        sewn_on(s, n, line)


from . import extras        # noqa: E402
bands = extras.family('bands.json', make)
