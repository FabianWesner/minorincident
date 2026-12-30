"""The garment calls of figures/SCHEMA.md: make(piece, table, tailor) -> Result, known(). The tailor gets the whole outfit when he is made and
sews it in the order the layers need (trousers must know the pullover that hangs over them), whatever the order in the recipe."""
import json
from pathlib import Path
import numpy as np
from ..part import Moving, Piece, Result
from .. import areas, tables
from . import bands, extras, gloves, guards, jackets, lower, neckwear, sweater, tops, trousers, shoes, torn, usage, apron, bare, prints, dress

HERE = Path(__file__).parent; CLOTHS = json.loads((HERE / 'cloths.json').read_text()); BUDGET = json.loads((HERE / 'budget.json').read_text())
PIECES = dict(jacket=jackets, vest=tops.vest_, sweater=sweater, top=tops.top, trousers=trousers, neckwear=neckwear, skirt=lower, belt=extras.belts, socks=extras.sock, shoes=shoes, bag=extras.bags, hat=extras.hats, glasses=extras.specs, watch=extras.watches, plaster=extras.plasters, gloves=gloves.gloves, bands=bands.bands, kneepads=guards.kneepads, bandage=guards.bandages, apron=apron)      # in the order they are sewn: the outer garment first, a tucked shirt after the trousers


def known(): return {k: list(tables.load(m.FILE)) for k, m in PIECES.items()}


def open_hats(outfit): """only headgear that leaves the hair free: a band, a visor, goggles"""; H = [tables.load(HERE / 'hat.json')[D.get('cut', 'cap')] for p, D in outfit if p == 'hat']; return bool(H) and all(D.get('open') for D in H)


def budget(name):
    if name == 'vest_binding': return 1., BUDGET['binding'][1]
    name = name.removeprefix('top_').removeprefix('vest_').removeprefix('apron_').removeprefix('jacket_'); return next((BUDGET[k] for k in sorted(BUDGET, key=len, reverse=True) if name.startswith(k)), (1., 1.))


def sew(s):
    """every line of the outfit once"""
    s.lines = {}; rags = {}
    def tuck(k, D): return k in ('top', 'sweater') and D.get('tuck', tables.load(PIECES[k].FILE)[D.get('cut', known()[k][0])].get('sweater', {}).get('tuck')) and any(q[0] in ('trousers', 'skirt') for q in s.outfit)
    order = [k for k in PIECES if k != 'skirt']; order.insert(order.index('trousers'), 'skirt')          # the trousers must know the skirt that hangs over them
    for i, (k, D) in sorted(enumerate(s.outfit), key=lambda q: (order.index(q[1][0]) if not tuck(*q[1]) else order.index('trousers') + .5) if q[1][0] in PIECES else 99):
            if k not in PIECES: raise SystemExit(f'no garment {k}. Known: {known()}')
            m = PIECES[k]; D = dict(D); cut = D.pop('cut', known()[k][0])
            if cut not in known()[k]: raise SystemExit(f'{k}: no cut {cut}. Known: {known()[k]}')
            if k == 'trousers': hang(s, rags)
            n = [len(q) for q in (s.hides, s.back)]; s.now = i; rags[i] = (float(D.pop('torn', 0)), int(D.pop('seed', 1)) + 101 * i, D.pop('ripped', None)); paint = {a: D.pop(a) for a in ('color', 'cloth', 'mats', 'parts') if a in D}; D.update({'skirt': {'gore': [1., 1.45], **D.get('skirt', {})}} if 'gore' in paint.get('parts', {}) else {}); g = m.wear(s, cut, **D); g.rag = rags[i][0]; part(s, i, paint); s.lines[i] = dict(module=m, sewn=g, cut=cut, paint=paint, hides=s.hides[n[0]:], back=s.back[n[1]:], moving=getattr(m, 'moving', lambda s: [])(g), more=getattr(m, 'more', lambda s: {})(g))

    jackets.finish(s)
    for i, (a, seed, sign) in rags.items(): getattr(s.lines[i]['module'], 'tear', torn.tear)(s, i, a, seed, sign)          # when all layers lie as they should
    jackets.settle(s); apron.settle(s); dress.settle(s)
    s.bare &= ~s.clad


def hang(s, rags):
    """Only the lowest untucked top shapes the trousers. Its notches are cut after sewing."""
    for i, line in s.lines.items():
        g = line['sewn']; amount, seed, _ = rags[i]
        if amount > 0 and g in (getattr(s, 'tops', None) or ()) and g.T is getattr(s, 'T', None) and not g.on.get('skirt'):
            if hasattr(g, 'edge') and any(k in ('top', 'sweater') for k, _ in s.outfit): continue  # shirt below a vest
            g.T.torn = torn.edge(s, g, amount, seed)


def part(s, i, paint):
    """parts: {'sleeve': colour or numbers of the cloth} gives one part of a garment (sleeve, cuff, gore, collar ...) a cloth of its own"""
    for k, v in paint.pop('parts', {}).items():
        Q = [q for q in s.pieces if q.line == i and q.name.split('_')[-1].rstrip('LR') == k and not q.host]
        if not Q: raise SystemExit(f'no part {k} here. Parts: ' + ', '.join(sorted({q.name.split("_")[-1].rstrip("LR") for q in s.pieces if q.line == i and not q.host})))
        for q in Q: paint.setdefault('mats', {})[f'{q.mat}_{k}'] = {'color': v} if isinstance(v, str) else v; q.mat = f'{q.mat}_{k}'


def cloth(k): return CLOTHS[k] if k in CLOTHS else CLOTHS[k.rsplit('_', 1)[0]]


def pale(q, color):
    """the light fibre keeps its distance to the dyed one when a recipe changes the colour"""
    rgb = lambda c: [int(c[i:i + 2], 16) for i in (1, 3, 5)]
    return dict(light='#' + ''.join('%02x' % min(max(c + round(1.5 * (l - o)), 0), 255) for c, l, o in zip(rgb(color), rgb(q['light']), rgb(q['color'])))) if 'light' in q and color[0] == '#' else {}


def paint(used, main, D):
    """material roles of one line. color: one colour for the main cloth, or a list for the roles in the order they were sewn; cloth: another material for the main cloth"""
    out = {k: dict(cloth(k)) for k in used}; c = D.get('color')
    for k, v in zip([main] if isinstance(c, str) else [k for k in dict.fromkeys([main, *used]) if k in CLOTHS and CLOTHS[k]['cloth'] not in ('thread', 'metal')], [c] if isinstance(c, str) else c or []): out[k].update(color=v, **pale(CLOTHS[k], v))
    if D.get('cloth'): out[main] = dict(cloth=D['cloth'], color=out[main]['color'])
    for k, v in D.get('mats', {}).items(): out.setdefault(k, {}).update({**(pale(cloth(k), v['color']) if k not in CLOTHS and 'color' in v else {}), **v})
    for k in list(out):                                  # a colour named after a role that this line does not use
        q = out[k].get('color')
        if q in CLOTHS and q not in out: out[k]['color'] = CLOTHS[q]['color']
    return out


def make(piece, table, tailor):
    s = tailor
    if not hasattr(s, 'lines'): sew(s)
    left = [i for i, (k, D) in enumerate(s.outfit) if k == piece and D == table and i not in s.given]
    if not left: raise SystemExit(f'the tailor was not told about {piece} {table}: Tailor(M, film, outfit)')
    i = left[0]; s.given.add(i); L = s.lines[i]; M = s.M; Q = [q for q in s.pieces if q.line == i]; k = M.k * np.array([1., -1, -1])
    if not Q: return Result(pieces=[], mats={}, skin=lambda W: L['module'].skin(L['sewn'], W), outline='' if piece == 'bands' else L['cut'])          # bare feet; bands went to the garment they lie on
    def weigh(q): return (lambda P, near: q.hold(np.asarray(P, float) / k, near)) if hasattr(q, 'hold') else lambda P, near: getattr(q, 'weigh', sweater.weights)(s, q, near, np.asarray(P, float) / k)
    P = [Piece(q.name, M.m(q.V), q.F, q.mat, weigh=weigh(q), host=q.host, sub=q.sub, reduce=1. if q.host else budget(q.name)[0], density=budget(q.name)[1], attrs=usage.of(s, q) if s.film else {}, moves='skin' if getattr(q, 'jaw', False) else None, press=getattr(q, 'press', None)) for q in Q]
    for q, part_ in zip(Q, P):
        if hasattr(q, 'seam'): part_.attrs['_SEAM'] = q.seam
    for m in L['moving']:                                # hem, edges, threads and loose ends swing with the skirt they are sewn to; the waistband stays at the belt
        if m.kind == 'ring': m.more['stiff'] = [q.name for q in s.pieces if q.rule == '@hip' and q.name.startswith('bag_')]          # a bag beside it rides on it as one stiff piece
        if m.kind == 'ring': m.on = (*m.on, *dict.fromkeys(q.name for q in Q if q.rule == 'skirt' and not q.host and not q.name.endswith('band') and q.name not in m.on))
        if m.kind == 'ring': m.on = (*m.on, *dict.fromkeys(q.name for q in Q if q.name.endswith('frayhem') and q.name[:-7] + 'trunk' in m.on and q.name not in m.on))          # torn threads swing with the jacket's hem they hang from: left to the rig, a third of them stayed at the hip
        if m.kind == 'ring':
            # The trousers are a separate line, even under a dress. Keep their button and loops with their band.
            belt = [q.name for q in s.pieces if q.name in ('band', 'button_waist', 'loop') and q.rule == 'leg']
            fixed = [q.name for q in Q if not q.host and q.name not in m.on and (q.name.endswith('band') or q.rule == 'trunk')]
            m.more['apart'] = list(dict.fromkeys([*m.more.get('apart', ()), *fixed, *belt]))
    any_ = lambda A: np.any(A, 0) if A else None; shown = lambda h: h if h is None else h & ~s.bare
    full = 1 - sweater.step((M.b.smooth_field(s.bare.astype(float), 4) - .5) / .4)          # what a tear shows does not step back: without the sleeve over it the arm had a dent at the elbow
    main = next((q.mat for q in Q if q.name.endswith('trunk') and not q.host or q.name == 'bag_body'), Q[0].mat); mats = paint(list(dict.fromkeys(q.mat for q in Q)), main, L['paint'])
    if 'rag' in mats: mats['rag']['color'] = mats[main]['color']                    # loose threads have the colour of their cloth
    area = areas.lines([(k, D.get('cut', known()[k][0])) for k, D in s.outfit])[i]; hue = lambda m: mats.get(mats[m].get('color'), mats[m]).get('color'); own = next((p.mat for k in ('upper', 'dome') for p in P if piece == 'shoes' and k in p.name), main)
    from .. import stuff
    for q, p in zip(Q, P):
        c = s.film and p.mat in mats and mats[p.mat].get('check', stuff.TABLE.get(mats[p.mat].get('cloth'), {}).get('check'))
        if c: p.attrs = {**p.attrs, **usage.check(s, q, **c)}
    for p in P: p.area = areas.of(area, p.name, hue(p.mat), hue(own)) if hue(own) and mats[p.mat].get('cloth') not in ('metal', 'brass') else 0
    return Result(pieces=P, mats=mats, hides=shown(any_(L['hides'])), under=np.max(L['back'], 0) * full * M.k if L['back'] else None, skin=lambda W: L['module'].skin(L['sewn'], W), moving=L['moving'], tears=[t for l, t in getattr(s, 'tears', []) if l == i], outline='' if piece in ('socks', 'belt', 'watch', 'glasses', 'gloves', 'bands', 'kneepads', 'bandage') else L['cut'], **L['more'])
