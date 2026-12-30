"""The infected twin of a figure: a function of the finished recipe, before the build. Same body, face, outfit and hair style, so the person stays recognisable.
"infected": {"amount": 0..1, "seed": n, "motion": {...}}. He keeps weight and voice; gait and habits come from the sheet `undead` and from `motion` here. `torn` (default: the amount) goes to every cloth garment, each with its own seed. `lost`: 'left' or 'right', the shoe he no longer has.
`sign`: 'shoe left', 'leg right', 'sleeve left', 'back': the one large tear or loss everybody has, so that not all have the same.
He has lain in the mud (`mud`: one patch on back, seat, one arm and calves, side from the seed) and his clothes are faded towards brown-grey (`fade`), so he is known from behind too.
`born`: true for a figure that was never healthy: face, skin and hair stay as the library has them, only a few veins in the eyes, nails, dirt and rags are added. For those: `flayed` 0..1, large raw red areas on shoulders, forearms and hands; `green` 0..1, skin towards the green of the dead; `sockets` 0..1, dark round the eyes."""
import copy, json, random
from pathlib import Path
import numpy as np
HERE = Path(__file__).parent; KNOWN = {'amount', 'seed', 'motion', 'torn', 'lost', 'sign', 'born', 'veins', 'swollen', 'raw', 'flayed', 'green', 'sockets'}; RAGS = {'jacket', 'sweater', 'top', 'vest', 'trousers', 'skirt', 'apron'}
# the family colour of all infected, one green-grey for face, neck and hands: in the game this tells them from the healthy at a glance. (colour, how far each part goes there at amount 1)
SICK = dict(skin=('#94917a', .86), ear=('#8b7f68', .8), nose=('#9c7c68', .8), lip=('#7d6460', .8), knuckle=('#89806a', .8), mouth=('#6b2422', .8), blush=('#94806c', .8), lid=('#6d5558', .8), nostril=('#4c2420', .6))
SOIL = ('#4f3f2b', '#6d5d47')          # the dusty rim of the mud, on light or coloured cloth and on dark cloth; paler reads as bleached, on the seat even as a hole
WET = '#33281c'                      # the thick middle, on every cloth
DRAINED = (.45, '#3b3026', .40)          # clothes: how much of their colour is gone, and how far they go towards old brown-grey, never towards white, at amount 1


def mix(a, b, k): return '#' + ''.join(f'{round(int(a[i:i + 2], 16) * (1 - k) + int(b[i:i + 2], 16) * k):02x}' for i in (1, 3, 5))


def infect(R):
    I = R['infected']; bad = set(I) - KNOWN
    if bad: raise SystemExit(f'recipe: {R["name"]}, infected does not know {sorted(bad)} yet. Known: {sorted(KNOWN)}')
    a = float(I.get('amount', 1)); dice = random.Random(I.get('seed', 1)); R = copy.deepcopy(R); R = R if I.get('born') else ill(R, a, dice); return rags(R, I, a, dice)


def ill(R, a, dice):
    """face and hair of somebody who was healthy"""
    F = R['face']; S = F.setdefault('set', {})
    for k, v in (('cheeks', -.7), ('age', .35), ('lids', -.8), ('hood', .55), ('brow', -.7)): S[k] = round(max(-1.5, min(1.5, S.get(k, 0) + v * a * dice.uniform(.85, 1.15))), 3)
    S['turned'] = round(.9 * a, 3)          # the mouth hangs open, one side lower: no dice, or the tears of his clothes would change
    if a > .3: F['eyes'] = 'dead-red'
    if a > .5: F['teeth'] = 'worn'
    H = R['hair']; tones = json.loads((HERE / 'hair.json').read_text())['tones']; dust = tones['dusty']
    for k in ('tones', 'beard_tones', 'brow_tones'):
        if k in H or k == 'tones': t = H.get(k, 'brown-dark'); t = tones[t] if isinstance(t, str) else t; H[k] = [mix(x, y, .4 * a) for x, y in zip(t, dust)]
    return R


def dark_shoes(R):
    """a missing shoe is only seen from far away when the other one is dark"""
    D = next((D for p, D in R['outfit'] if p == 'shoes'), {}); c = D.get('color'); c = [c] if isinstance(c, str) else c; return all(sum(int(x.lstrip('#')[i:i + 2], 16) for i in (0, 2, 4)) < 330 for x in c) if c else D.get('cut') in ('boot', 'flat')


def sleeveless(R):
    """his outermost top has no sleeve that could be torn off"""
    D = {p: D for p, D in R['outfit']}; return not {'jacket', 'sweater'} & set(D) and D.get('top', {}).get('cut') == 'tank'


def sign(R, I):
    """the one large thing that tells him from far away, also from behind and at night: 'shoe', 'leg', 'sleeve' with ' left' or ' right', or 'back'. Named by the recipe, else drawn by the seed from what his clothes allow"""
    if 'lost' in I: return ['shoe', I['lost']]
    if 'sign' in I: return I['sign'].split()
    if I.get('born'): return []
    has = {p for p, _ in R['outfit']}; dice = random.Random(f"sign {I.get('seed', 1)}"); can = [k for k, on in (('shoe', {'shoes'} if dark_shoes(R) and 'trousers' in has else {'-'}), ('leg', {'trousers'}), ('sleeve', {'jacket', 'sweater', 'top'}), ('back', {'jacket', 'sweater', 'top'})) if on & has and not (k == 'sleeve' and sleeveless(R)) and not (k in ('sleeve', 'back') and has & {'bag', 'vest'})]
    k = dice.choice(can) if can else ''; return [k] if k in ('', 'back') else [k, dice.choice(['left', 'right'])]


def rags(R, I, a, dice):
    what, where = (*sign(R, I), '', '')[:2]; lost = where if what == 'shoe' else None
    W = R['wear']; born = I.get('born'); W['dirt'] = W['dirt'] if born and 'dirt' in W else max(W.get('dirt', 0), .85 * a); W['worn'] = W['worn'] if born and 'worn' in W else max(W.get('worn', 0), .4 * a); W['grime'] = a; W['drained'] = 0 if born else a; W['seed'] = I.get('seed', 1)
    tops = {'jacket'} if any(p == 'jacket' for p, _ in R['outfit']) else {'sweater', 'top'}          # sleeve and back are torn from what is worn outermost
    over = any(p == 'sweater' for p, _ in R['outfit'])          # a top under it has no sleeves left to tear
    for i, (piece, D) in enumerate(R['outfit']):
        if piece in RAGS and 'torn' not in D: D['torn'] = round(float(I.get('torn', a)) * dice.uniform(.7, 1.), 2); D['seed'] = 10 * int(I.get('seed', 1)) + i
        if piece == 'shoes' and lost: D['lost'] = lost
        if piece == 'socks' and lost: D.setdefault('slip', .8)
        if what == 'leg' and piece == 'trousers' or what == 'sleeve' and piece in tops and not (piece == 'top' and over): D['ripped'] = where
        if lost and piece == 'trousers' and not I.get('born'): D['ripped'] = 'hem ' + lost          # raised, or the hem hides the bare foot
        if what == 'back' and piece in tops: D['ripped'] = 'back'
    if lost: R['infected'] = {**I, 'lost': lost}          # his bare foot has to reach the ground
    M = R['motion']; R['motion'] = {**M, **I.get('motion', {})} if I.get('born') else {'sheet': 'undead', 'persona': 'ill', **{k: M[k] for k in ('kg', 'voice') if k in M}, **I.get('motion', {})}; return R


def fade(color, a):
    """what mat.drain needs for a cloth of this colour at amount `a`: the more vivid it was, the darker and browner it gets, or old red turns pink in the sun"""
    c = [int(color.lstrip('#')[i:i + 2], 16) / 255 for i in (0, 2, 4)] if color else [0.]; g, to, k = DRAINED; return g * a, to, (k + .5 * (max(c) - min(c))) * a


def soil(color):
    """the mud that shows on a cloth of this colour"""
    v = [(lambda c: c / 12.92 if c < .04045 else ((c + .055) / 1.055) ** 2.4)(int(color.lstrip('#')[i:i + 2], 16) / 255) for i in (0, 2, 4)] if color else [.2] * 3; dark = .21 * v[0] + .72 * v[1] + .07 * v[2] < .13 and max(v) < .2; return SOIL[dark]


def cloud(P, size, seed, waves=14):
    """soft blotches of about `size` metres, 0 to 1, the same for every mesh that passes there"""
    r = np.random.default_rng(seed); D = r.normal(size=(waves, 3)); D *= (r.uniform(.6, 1.5, waves) / np.linalg.norm(D, axis=1))[:, None] * 2 * np.pi / size; return np.clip(.5 + np.sin(np.asarray(P, float) @ D.T + r.uniform(0, 7, waves)).sum(1) / waves ** .5 / 2.2, 0, 1)


def step(x, a, b): t = np.clip((x - a) / (b - a), 0, 1); return t * t * (3 - 2 * t)


def grime(P, seed):
    """dirt on a garment that brings no map of its own: big soft patches, more in front and towards the ground"""
    P = np.asarray(P, float); return np.clip(np.clip(step(cloud(P, .16, seed), .45, .8) * .75 + step(cloud(P, .05, seed + 1), .6, .9) * .45, 0, 1) * (.65 + .35 * step(-P[:, 1], -.02, .06)) + step(-P[:, 2], -.17, -.03) * (.45 + .55 * cloud(P, .05, seed + 3)), 0, 1)


def mud(P, seed, tall):
    """he has lain on his back in the mud: one patch where the body touches the ground, thick in the middle, running out downwards in streaks and dust. Shares of the height; which side has more of it comes from the seed"""
    P = np.asarray(P, float) / tall; s = 1 if seed % 2 else -1; wide = np.stack([cloud(P, .11, seed + k) for k in (31, 32)], 1) - .5; Q = P[:, [0, 2]] * [s, 1] + wide * [.05, .06]; g = np.zeros(len(P))
    #               to the side, height, half width, half height, how much
    for x, z, a, c, k in ((.035, .66, .085, .062, 1.), (.02, .55, .055, .085, .8), (.062, .43, .055, .05, .85), (.165, .56, .042, .085, 1.), (.07, .19, .042, .062, 1.), (-.07, .15, .034, .04, .7)):
        g = 1 - (1 - g) * (1 - k * np.exp(-((Q[:, 0] - x) / a) ** 2 - ((Q[:, 1] - z) / c) ** 2))
    run = cloud(P * [1, 1, .16], .022, seed + 33); back = step(P[:, 1], -.022, .018); return np.clip(.95 * step(g + .22 * (run - .5), .16, .92) + .35 * step(g, .06, .5) * step(run, .35, .8), 0, 1) * back          # soft: mat.cover breaks its edge up, finer than there are points


def covered(b):
    """1 on the skin that clothes usually cover, 0 on head, neck, forearms and hands"""
    on = np.zeros(len(b.co)); on[b.verts('forearm', 'palm')] = 1.; top = b.table['joints']['neck'][2] * .01; return (1 - b.smooth_field(on, 8)) * step(top - b.co[:, 2], .0, .07)


def places(b):
    """belly: 1 on its front, fading to 0 at the sides, the ribs and the groin. hands: 1 on the hands, fading out along the forearm"""
    on = np.zeros(len(b.co)); on[b.verts('belly')] = 1.; n = b.normals(); h = np.zeros(len(b.co)); h[b.verts('palm', 'thumb', 'index', 'middle', 'ring', 'little')] = 1.; return dict(belly=b.smooth_field(on, 10) * step(-n[:, 1], -.15, .55), hands=np.clip(1.5 * b.smooth_field(h, 16), 0, 1), sore=sore_hands(b))


def stretched(P, tint, I, belly, lay):
    """`swollen` 0..1: the skin of a belly about to burst. Drum-tight and raw in the middle, green where it is going off, dark veins that branch across it, some open sores"""
    k = float(I.get('swollen', 0)); seed = int(I.get('seed', 1)); w = belly * k; tint = lay(tint, '#a4584e', w * (.55 + .35 * cloud(P, .16, seed + 41))); tint = lay(tint, '#6f7a45', w * .75 * step(cloud(P, .11, seed + 42), .52, .8))
    for size, thin, much in ((.13, .05, .8), (.06, .04, .5)): tint = lay(tint, '#4a2a45', w * much * (1 - step(np.abs(cloud(P, size, seed + 43) - .5), .008, thin)) * step(cloud(P, .2, seed + 44), .3, .6))
    sore = step(cloud(P, .05, seed + 45), .80, .90); tint = lay(tint, '#7e1c1a', w * step(cloud(P, .05, seed + 45), .70, .80)); return lay(tint, '#2e0a0b', w * sore)


def sore_hands(b):
    """0..1: knuckles and fingertips, as `raw` opens them; the rest of the hand keeps the skin of the face. Red all over it read as a healthy pink hand (alpha-screamer)"""
    w = np.zeros(len(b.co))
    for f in ('index', 'middle', 'ring', 'little'):
        for side in (1, -1):
            v = np.array([i for i in b.verts(f) if b.co[i, 0] * side > 0]); p = np.array([i for i in b.verts('palm') if b.co[i, 0] * side > 0]); c = b.co[p].mean(0); d = np.linalg.norm(b.co[v] - c, axis=1); t = (d - d.min()) / max(np.ptp(d), 1e-6); w[v] = np.maximum(1 - step(t, .10, .32), step(t, .72, .9))
    return np.clip(1.3 * b.smooth_field(w, 2), 0, 1)


def paint(P, tint, eyes, I, clad=None, at=None):
    """on the skin: dark red sockets, cold blotches, a few veins at the temples and the backs of the hands. eyes = {name: (centre, radius)}"""
    a = float(I.get('amount', 1)); seed = int(I.get('seed', 1)); lin = lambda h: np.array([(lambda c: c / 12.92 if c < .04045 else ((c + .055) / 1.055) ** 2.4)(int(h[i:i + 2], 16) / 255) for i in (1, 3, 5)])
    def lay(c, w): nonlocal tint; w = np.clip(w * a, 0, 1)[:, None]; tint = tint * (1 - w) + lin(c) * w
    tint = np.asarray(tint, float); lay('#6c7452', .5 * step(cloud(P, .07, seed + 2), .5, .85)); lay('#6d3b48', .24 * step(cloud(P, .035, seed + 3), .62, .9))
    if clad is not None: lay('#646a4f', clad * (.42 + .28 * cloud(P, .09, seed + 21)))          # what clothes covered: in the sun it would look like healthy skin through a tear
    over = lambda t, c, w: t * (1 - np.clip(w, 0, 1)[:, None]) + lin(c) * np.clip(w, 0, 1)[:, None]
    if at and I.get('swollen'): tint = stretched(P, tint, I, at['belly'], over)
    if at and I.get('raw'): r = np.clip(at['sore'] * (.7 + .6 * cloud(P, .03, seed + 51)), 0, 1) * float(I['raw']); tint = over(tint, '#4a2320', .7 * np.clip(3 * r, 0, 1) * (1 - r)); tint = over(over(tint, '#8a3028', .85 * r), '#4a1212', r * step(cloud(P, .03, seed + 52), .55, .8))          # dragged over the road for days
    for c, r in eyes.values(): q = P - np.asarray(c, float); d = np.linalg.norm(q * [1, .8, 1.05] - [0, 0, -.12 * r], axis=1) / r; lay('#3f1f30', .85 * (1 - step(d, 1.0, 1.75))); lay('#7a2622', .55 * (1 - step(d, .9, 1.2)))
    v = cloud(P, .045, seed + 5); lay('#3d3f52', .8 * (1 - step(np.abs(v - .5), .01, .045)) * step(cloud(P, .12, seed + 6), .4, .6)); return tint


def hide(b, s, I, eyes):
    """a body that was never healthy: thick skin with pores, veins on forearm and hand, sparse hair and dirt"""
    n = len(b.co); on = np.zeros(n); on[b.verts('forearm', 'palm')] = 1.; arm = b.smooth_field(on, 8); size = float(np.ptp(b.co[:, 2])) / 1.7; P = b.co / size; vein = (1 - step(np.abs(cloud(P, .09, 11) - .5), .01, .06)) * arm; t = np.asarray(s['tint'], float) * (1 - .32 * vein[:, None])
    lin = lambda h: np.array([(lambda c: c / 12.92 if c < .04045 else ((c + .055) / 1.055) ** 2.4)(int(h[i:i + 2], 16) / 255) for i in (1, 3, 5)]); over = lambda c, w: t * (1 - np.clip(w, 0, 1)[:, None]) + lin(c) * np.clip(w, 0, 1)[:, None]
    if I.get('green'): t = over('#6c7455', float(I['green']) * (.55 + .35 * cloud(P, .2, 61)))
    if I.get('flayed'):                                  # torn off in a few large rags, most at the knuckles and one shoulder: a dark rim, wet red inside, black where it is oldest
        field = lambda *v: (lambda q: (q.__setitem__(b.verts(*v), 1.), b.smooth_field(q, 6))[1])(np.zeros(n)); on = field('chest', 'belly', 'shoulder', 'upperarm', 'forearm', 'palm', 'thumb', 'index', 'middle', 'ring', 'little'); k = float(I['flayed'])
        c = .9 * cloud(P, .30, 62) + .1 * cloud(P, .04, 63) + .20 * field('index', 'middle', 'ring', 'little') + .22 * field('shoulder', 'upperarm') * step(P[:, 0], -.02, .08) + .10 * field('forearm') * step(-P[:, 0], -.02, .08); (q, rad) = max(eyes.values(), key=lambda v: v[0][0]); q = np.asarray(q, float) + [.9 * rad, 0, -1.5 * rad]; cheek = 1 - step(np.linalg.norm((b.co - q) * [1, .5, .8], axis=1) / rad, .8, 2.6); c = np.maximum(c - 1.1 * (1 - on), .55 * cheek + .35 * cloud(P, .05, 66)); e = .66 - .14 * k
        t = over('#2c0b0a', step(c, e - .055, e - .02)); t = over('#74120f', step(c, e + .01, e + .05)); t = over('#350809', .85 * step(cloud(P, .06, 64), .55, .75) * step(c, e, e + .08)); t = over('#a8483a', .4 * step(cloud(P, .04, 65), .74, .86) * step(c, e + .04, e + .09))
    if I.get('sockets'):
        for c, r in eyes.values(): d = np.linalg.norm((b.co - np.asarray(c, float)) * [1, .8, 1.05] - [0, 0, .25 * r], axis=1) / r; t = over('#1f1512', .9 * float(I['sockets']) * (1 - step(d, 1.05, 2.5)))
        r = float(np.mean([r for _, r in eyes.values()])); c = b.co[list(b.border('jaw', 'mouthbag', left=False))].mean(0); t = over('#1f1512', .75 * float(I['sockets']) * (1 - step(np.linalg.norm((b.co - c) * [.75, .6, 1.], axis=1) / r, 1.1, 2.4)))          # and round the mouth: it reads as one dark hole from above
    return dict(s, tint=t, streak=np.clip(.38 * arm * step(cloud(P, .09, 12), .35, .7), 0, 1), dirt=np.clip(.4 * arm * step(cloud(P, .07, 13), .5, .85), 0, 1), mat={'cloth': 'hide', **s.get('mat', {})})


def eye(m, I):
    """a sick eye, not a red toy: iris and pupil drawn in, the red dull, little light of its own, the white yellowed. `veins` and `cloud` (0 to 1) are drawn by the renderer"""
    # big pale irises under open lids are what makes a face cute: somebody who fell ill gets small dark ones
    a = float(I.get('amount', 1))
    if I.get('born'): m['veins'] = I.get('veins', .35 * a); return m      # the library's own bright red with its clear highlight: that is what one sees of him from far away
    small, milk, blood, k = .40, .3, '#4e1610', .5; m['iris'] *= 1 - small * a; m['pupil'] *= 1 - .30 * a; m['veins'] = a; m['cloud'] = milk * a; m['white'] = mix(m.get('white', '#f3efec'), '#d9c49a', .6 * a)
    if 'glow' in m: m['glow'] = round(m['glow'] * (1 - .6 * a), 3); m['color'] = mix(m['color'], blood, .5 * a); m['colors'] = [mix(c, blood, k * a) for c in m['colors']]


def sicken(colors, I):
    """colours of the face table, towards the family colour"""
    a = float(I.get('amount', 1)); return {k: mix(v, SICK[k][0], SICK[k][1] * a) if k in SICK else v for k, v in colors.items()}
