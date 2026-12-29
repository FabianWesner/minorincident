"""The face table in head measure: 1 = one hundredth of the head's height (crown 0, chin 100, y down), x to the person's left, d forward from the
middle of the head. Every number of a base in kit/faces.json is written like this; SPEC says what each one is, so a table can be turned into the
units the sculptor works in and back. The working unit of a base is its own `grain` (units per head height): soft widths in the surface code
are tuned to an eyeball of about 20 units, so the grain keeps the eye there. It never shows outside this file.

letters: l = length, d = depth, y = row, i = 1 / length, . = plain number (share, factor, angle)"""
RAW = '.'
PTS = dict(pts='ly', depth='l', width='l', bulge='.', spread='.', ends='..')
SPEC = dict(
    skull='ylddd.', zmap='.y', zmap_side='.y', jaw_limit=dict(at='.', y='y'), chin='dy', line='dy', points='ldy.', throat='dd.l.', centre='ldy', nose='dy', nose_width='yl', nose_half='l', nose_mid='yl', upper_lip='dy', lower_lip='dy',
    settled=dict(smile='l', half='l'),
    ear=dict(front='d', back='d', low='y', top='y', x0='l', x1='l', low_in='l'), lid_reach='l', nose_patch=dict(at='y', half='ll'), fold=dict(up='l', depth='l', width='l'), creases=PTS, paint='..lyll.', px='l',
    eye=dict(x='l', d='d', y='y', r='l', upper='ll', lower='ll', upper_off='ll', lower_off='ll'),
    mouth=dict(half='l', y='y', smile='l', corner='y', open='l', up='l', low='l', puff='ll', side='ll', tuck='l', dimple='l', corner_d='d', cave=dict(deep='l', wide='l', up='l', down='l', at='l')),
    nose_form=dict(prof='yl', width='yl', wing='lyll', hole='lyll', ball='dyllll', wings='ldyllll', dent='lylll'),
    teeth=dict(upper='yly', lower='yly', arc='di', wide='l', rise='l', back='l', holes='ll', pegs=dict(upper='lll.', lower='lll.', thick='l', arcs='di', sink='ll', shut='ll', sneer='l')),
    tongue=dict(d='d', y='y', half='lll', curl='l', groove='l'), brow=dict(pts='ly', pts_r='ly', width='l', length='l', hair='l', lift='l'), iris='l', lopsided=dict(y='y', reach='ll', from_='d'), freckles=dict(x='l', y='y', size='l'),
)
SHAPES = dict(ridge='ylll', v='l')


def walk(v, s, f):
    """f(value, letter) for every number of v; s = its spec: a letter per column, or a dictionary. Lists of rows and lists of tables work as well"""
    if v is None or isinstance(v, (str, bool)): return v
    if isinstance(v, dict): return {k: walk(q, s.get(k, RAW) if isinstance(s, dict) else RAW, f) for k, q in v.items()}
    if isinstance(v, (list, tuple)):
        if not len(v): return []
        if isinstance(v[0], (list, tuple, dict)): return [walk(q, s, f) for q in v]
        s = s if isinstance(s, str) else RAW; return [walk(q, c, f) for q, c in zip(v, s + s[-1] * (len(v) - len(s)))]
    s = s if isinstance(s, str) else RAW; return v if s == RAW and isinstance(v, int) else f(float(v), s)


def _all(T, f): return {k: {n: walk(A, SHAPES, f) for n, A in v.items()} if k == 'shapes' else walk(v, SPEC.get(k, RAW), f) for k, v in T.items()}


def to_head(T, grain, crown, middle):
    """working units -> head measure (used once, to write faces.json)"""
    g = 100 / grain; return _all(T, lambda v, c: round({'l': v * g, 'd': (v - middle) * g, 'y': (v - crown) * g, 'i': v / g}.get(c, v), 6))


def to_work(T, grain):
    g = grain / 100; return _all(T, lambda v, c: v if c == RAW else v / g if c == 'i' else v * g)
