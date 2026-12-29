"""The library as a picture catalogue, driven by the tables alone: a new entry in bodies, faces, hair, materials or a garment file gets its picture at the next run.
Use ../library.sh. A part that a finished figure (mi-pixar/figures, or the folders in LOOK=a:b) or a person built here already wears is photographed there; only for what nobody
wears one Blender run dresses plain people in the parts whose table entry is new or changed (several parts on one of them, when no picture shows two), the lab takes the
pictures (filmlab/library.mts), and every kind becomes one sheet with the names a recipe uses.
  python3 kit/library.py plan DIR [KIND | KIND/NAME ..] [fresh]     blender .. -P kit/library.py -- DIR JOB ..     python3 kit/library.py sheets DIR [KIND ..]"""
import hashlib, json, os, subprocess, sys
from pathlib import Path
HERE = Path(__file__).resolve().parent; sys.path.insert(0, str(HERE.parent)); sys.dont_write_bytecode = True
from kit import tables          # noqa: E402
table = lambda f: json.loads((HERE / f).read_text())

# ------------------------------------------------ the plain people and what each kind shows
PLAIN = dict(
    man=dict(body=dict(base='man-square', head=29, eye=8), face=dict(base='man', skin='tan-1', eyes='brown', teeth='even'), hair=dict(style='tousled', tones='brown-dark', brows='plain')),
    woman=dict(body=dict(base='woman-slim', head=28, eye=8.4), face=dict(base='woman', skin='tan-1', eyes='brown', teeth='even'), hair=dict(style='bob', tones='brown-dark', brows='plain')))
DRESS = dict(top=dict(cut='tee', color='#a9a59d'), trousers=dict(cut='slacks', color='#4c505a'), shoes=dict(cut='sneaker')); SHORTS = dict(trousers=dict(cut='shorts'))
ORDER = ['jacket', 'vest', 'sweater', 'top', 'neckwear', 'trousers', 'skirt', 'belt', 'socks', 'shoes', 'bag', 'hat', 'glasses', 'watch', 'plaster', 'gloves', 'bands', 'kneepads', 'bandage', 'apron']
CAPPED = {'short-under-cap', 'short-full'}          # hair made for a hat: no locks on top
HEAD = {'hair', 'brows', 'eyes', 'mouth', 'skin', 'ears'}; UP, LOW = {'neck', 'torso'}, {'legs', 'feet'}
spot = lambda joint, dy, tall, *az, el=5, **k: [dict(joint=joint, dy=dy, tall=tall, az=a, el=el, **k) for a in az]          # metres and degrees; az: 0 = from the front, 90 = from his left
FACE = spot('head', .13, .56, 32); BUST = spot('head', .12, .60, 32, 145); TORSO = spot('chest', -.10, .86, 32, 148); WHOLE = spot(None, 1.27, 2.85, 32, el=8); LEGS = spot(None, .40, 1.02, 32, 148)
# kind -> (what the part covers, what its picture shows, pictures)
KIND = dict(
    gloves=({'arms'}, {'arms', 'hips'}, spot('handL', -.05, .34, 75, 215)),
    kneepads=({'legs'}, {'legs'}, spot('shinL', 0, .50, 40, 145)), bandage=({'arms'}, {'arms', 'hips'}, spot('foreArmL', -.10, .42, 60, 150)),
    bands=(None, None, WHOLE),
    body=(None, None, WHOLE), face=(None, None, FACE), people=(None, None, FACE),
    skin=({'skin'}, HEAD | UP, FACE), eyes=(set(), {'eyes', 'brows', 'skin'}, spot('eyeL', 0, .17, 22)), teeth=({'mouth'}, {'mouth', 'skin'}, spot('eyeL', -.10, .20, 14, morph={'smile': 1, 'open': .45})),
    hair=({'hair'}, HEAD | UP, BUST), tones=({'hair', 'brows'}, HEAD | UP, spot('head', .13, .56, 70)), beard=({'mouth'}, HEAD | UP, FACE), brows=({'brows'}, {'brows', 'eyes', 'skin'}, spot('eyeL', .035, .20, 22)),
    apron=(UP | {'hips', 'legs'}, UP | {'hips', 'arms', 'legs'}, spot('chest', .22, 1.35, 30, 155)), top=(UP, UP | {'hips', 'arms'}, TORSO), sweater=(UP | {'arms', 'hips'}, UP | {'hips', 'arms'}, TORSO), vest=(UP | {'hips'}, UP | {'hips', 'arms'}, TORSO), jacket=(UP | {'hips'}, UP | {'hips', 'arms'}, spot('chest', -.20, 1.1, 32, 148)), neckwear=({'neck'}, UP | {'hips', 'arms'}, spot('chest', -.02, .62, 10, 40)), bag=(UP | {'hips'}, UP | {'hips', 'arms'}, spot('chest', -.12, .95, 35, 145)),
    trousers=({'legs'}, LOW | {'hips'}, LEGS), skirt=({'legs'}, LOW | {'hips'}, LEGS), shoes=(LOW, LOW, spot('footL', .02, .47, 40, 140, el=16, side=0)), socks=(LOW, LOW, spot('footL', .10, .46, 40, 140, el=10, side=0)),
    belt=({'hips'}, {'hips'}, spot('hip', .04, .46, 25, 155)), hat=({'hair'}, HEAD | UP, BUST), glasses=({'eyes'}, HEAD | UP, FACE), watch=({'arms'}, {'arms', 'hips'}, spot('handL', .06, .24, 75, side=1)), plaster=({'legs'}, {'legs'}, spot('shinL', .03, .34, 40, side=1)))
OTHER = (None, None, spot(None, .80, 1.75, 32, 148))                       # a garment that is not known here yet: the whole person
WOMAN = {'skirt'}; ALONE = {'face/heroine': 'heroine only'}
BOARD = 'cloth-board'                                                      # all materials on balls of one size, one colour, one file


def recipes(): from kit import recipe; return [(p.stem, recipe.merge(recipe.DEFAULT, recipe.raw(p.stem))) for p in sorted(recipe.FOLDER.glob('*.json'))]


def items():
    """(kind, name) -> what a recipe says to get it, the plain person who wears it, and what the table says about it"""
    B, F, H = table('bodies.json'), table('faces.json'), table('hair.json'); R = recipes(); out = {}
    he = lambda R_: 'woman' if 'woman' in R_['body']['base'] else 'man'
    user = lambda f: next((r for _, r in R if f(r)), None)
    def add(kind, name, frag, entry, who=None): out[f'{kind}/{name}'] = dict(frag=frag, entry=entry, who=who or 'man')
    def owner(r, base=None, face=None): b = {k: v for k, v in (r['body'] if r else {}).items() if k in ('head', 'eye', 'shoe')}; return dict(body=dict(base=base or r['body']['base'], **b), face={k: v for k, v in dict(r['face'], base=face or r['face']['base']).items() if k != 'set'})
    seen = {}
    for n, e in B.items():
        r = user(lambda q: q['body']['base'] == n and f'face/{q["face"]["base"]}' not in ALONE) or user(lambda q: q['body']['base'] == n); w = 'woman' if 'woman' in n else 'man'
        f = owner(r) if r else dict(body=dict(base=n)); seen[n] = r and r['face']['base']; add('body', n, f, e, w)
    for n, e in F['bases'].items():
        r = user(lambda q: q['face']['base'] == n and seen.get(q['body']['base']) == n) or user(lambda q: q['face']['base'] == n); f = owner(r) if r else dict(face=dict(base=n)); add('face', n, f, e, he(r) if r else 'woman' if n in ('grandma',) else 'man')
    for n, e in F['people'].items(): add('people', n, dict(body=e['body'], face=e['face'], hair=e['hair'], outfit=dict(top=dict(DRESS['top'], color=e.get('shirt', '#5f7f8c')))), e)
    for n, e in F['skins'].items(): add('skin', n, dict(face=dict(skin=n)), e)
    for n, e in F['eyes'].items(): add('eyes', n, {}, e)
    for n, e in F['teeth'].items(): add('teeth', n, dict(face=dict(teeth=n)), e)
    for n, e in H['styles'].items():
        r = user(lambda q: q['hair'].get('style') == n) or next((q for q in F['people'].values() if q['hair']['style'] == n), None); add('hair', n, dict(hair=dict(style=n)), e, he(r) if r else 'woman')
    for n, e in H['tones'].items(): add('tones', n, dict(hair=dict(tones=n)), e, 'woman')
    for n, e in H['beards'].items(): add('beard', n, dict(hair=dict(beard=n)), e)
    for n, e in H['brows'].items(): add('brows', n, dict(hair=dict(brows=n)), e)
    for f in sorted((HERE / 'wardrobe').glob('*.json')):
        if f.stem in ('cloths', 'budget'): continue
        for cut, e in tables.load(f).items():
            k = f.stem; o = {k: dict(cut=cut)}
            if k == 'sweater' and 'placket' not in e: o['top'] = None          # a buttoned one shows what is worn under it
            if k == 'skirt': o['trousers'] = None
            if k == 'neckwear': o['top'] = dict(cut='shirt', color='#c9ccd0')
            if k in ('shoes', 'socks', 'plaster'): o.update(SHORTS)
            if k == 'belt': o['top'] = dict(DRESS['top'], tuck=True)
            r = user(lambda q: any(p == k and t.get('cut') == cut for p, t in q['outfit'])); w = 'woman' if k in WOMAN else he(r) if r else 'man'; add(k, cut, dict(outfit=o, hair=dict(style=(dict(man='tousled', woman='ponytail') if e.get('open') else dict(man='short-under-cap', woman='low-bun'))[w])) if k == 'hat' else dict(outfit=o), e, w)          # hair made for a hat; under a band or a visor one sees it all
    for n, e in table('materials.json').items():
        if e['class'] != 'eye': out[f'cloth/{n}'] = dict(frag=None, entry=e, who=None)
    return out


mark = lambda q: hashlib.sha1(json.dumps([q['frag'], q['entry'], q['who'], PLAIN.get(q['who']), DRESS], sort_keys=True).encode()).hexdigest()[:12]
def views(kind, entry=None):
    V = spot('ball', 0, .27, 20, el=14) if kind == 'cloth' else (KIND.get(kind) or OTHER)[2]
    if kind in ('watch', 'plaster') and isinstance(entry, dict) and '"side": -1' in json.dumps(entry): V = [dict(v, joint=v['joint'][:-1] + 'R', az=-v['az']) for v in V]          # worn on the right
    return V


def recipe_of(job, all_):
    """the plain person with everything the parts of this job ask for"""
    from kit import recipe
    R = recipe.merge(recipe.DEFAULT, PLAIN[job['who']]); W = dict(DRESS)
    for i in job['items']: f = all_[i]['frag']; W.update(f.get('outfit', {})); R = recipe.merge(R, {k: v for k, v in f.items() if k != 'outfit'})
    R['outfit'] = [[p, t] for p, t in sorted(W.items(), key=lambda q: ORDER.index(q[0]) if q[0] in ORDER else 99) if t]; R['motion'] = dict(sheet='person', persona='warm'); return R


def fits(job, i, all_):
    if job['who'] != all_[i]['who']: return False
    k = KIND.get(i.split('/')[0], OTHER)
    for j in job['items']:
        if all_[j]['frag'] == all_[i]['frag']: continue
        q = KIND.get(j.split('/')[0], OTHER)
        if None in (k[0], q[0]) or k[0] & (q[1] | q[0]) or q[0] & k[1]: return False
        a, b = all_[i]['frag'].get('outfit', {}), all_[j]['frag'].get('outfit', {})
        if any(a[p] != b[p] for p in a.keys() & b.keys()) or any(('top' in x) != ('top' in y) and {'neck'} & ((KIND.get(z.split('/')[0], OTHER)[1]) or set()) for x, y, z in ((a, b, j), (b, a, i)) if 'top' in x): return False
    return True


def wears(i, R):
    """does this recipe show the part? Hair does not count under a hat, nor its colour if that can be avoided"""
    k, n = i.split('/'); f, h, O = R['face'], R['hair'], R['outfit']; hat = any(p == 'hat' for p, _ in O)
    if k == 'people': return False
    if k == 'body': return R['body']['base'] == n
    if k == 'face': return f['base'] == n
    if k in ('skin', 'teeth'): return f.get(k) == n
    if k == 'hair': return h.get('style') == n and hat == (n in CAPPED)
    if k in ('tones', 'beard', 'brows'): return h.get(k) == n and (k != 'tones' or 1 + (not hat))
    if k == 'belt' and any(p == 'vest' for p, _ in O) or n == 'trunks' and any(t.get('cut') == 'robe' for _, t in O): return False          # worn, but nobody sees it
    if k == 'eyes': return f['base'] == 'woman'                              # the lab gives her the colours of each entry
    return any(p == k and t.get('cut') == n for p, t in O)


def finished(D, S, have):
    """(file, recipe) of everybody who stands ready, the figures first"""
    R = dict(recipes()); out = []
    for d in [*filter(None, os.environ.get('LOOK', '').split(':')), D.parent / 'figures']:
        out += [(str(f), r) for n, r in R.items() if (f := Path(d) / n / f'{n}.glb').exists() and f not in [q[0] for q in out]]
    when = lambda j: (p := D / f'build/{j}/made.json').exists() and p.stat().st_mtime
    return out, [(str(D / f'build/{j}/{j}.glb'), q['recipe']) for j, q in sorted(S['jobs'].items(), key=lambda q: -when(q[0])) if j != BOARD and have(j)]          # the newest build of a part first


def plan(D, ask, fresh):
    f = D / 'build/index.json'; f.parent.mkdir(parents=True, exist_ok=True); S = json.loads(f.read_text()) if f.exists() else dict(items={}, jobs={}); all_ = items(); asked = lambda i: not ask or i in ask or i.split('/')[0] in ask
    odd = [a for a in ask if not any(a in (i, i.split('/')[0]) for i in all_)]
    if odd: raise SystemExit(f'library: no {odd}. Kinds: {sorted({i.split("/")[0] for i in all_})}')
    have = lambda j: j in S['jobs'] and (D / f'build/{j}/made.json').exists() and json.loads((D / f'build/{j}/made.json').read_text()) == S['jobs'][j]
    S['items'] = {i: q for i, q in S['items'].items() if i in all_ and ('file' in q or i in S['jobs'].get(q['job'], {}).get('items', ()) or any(wears(i, r) for r in [S['jobs'].get(q['job'], {}).get('recipe')] if r))}
    todo = [i for i in all_ if asked(i) and (fresh or 'file' in S['items'].get(i, {}) or S['items'].get(i, {}).get('mark') != mark(all_[i]) or not (Path(S['items'][i]['file']).exists() if 'file' in S['items'][i] else have(S['items'][i]['job'])))]; board = [i for i in todo if i.startswith('cloth/')]
    for i in todo: S['items'].pop(i, None)
    ready, built = finished(D, S, have); taken = {}
    for i in [] if fresh else [i for i in todo if i not in board]:
        w = [(int(k) + ('infected' not in Path(f).stem) * 2, f, r) for f, r in (built if i.startswith('eyes/') else ready + built) if (k := wears(i, r))]
        if w: _, file, r = max(w, key=lambda q: q[0]); taken[i] = (file, 1.45 if r['body']['base'] == 'giant' and not i.startswith('body/') else 1)
    todo = [i for i in todo if i not in taken]; used = {j for j in S['jobs'] if have(j)}; new = []
    for i in sorted((i for i in todo if i not in board), key=lambda i: KIND.get(i.split('/')[0], OTHER)[0] is not None):
        j = next((j for j in new if fits(j, i, all_)), None)
        if j is None: j = dict(who=all_[i]['who'], items=[], id=next(n for n in (f'lib-{k:02d}' for k in range(1, 999)) if n not in used)); used.add(j['id']); new.append(j)
        j['items'].append(i)
    for j in new:
        S['jobs'][j['id']] = dict(items=j['items'], recipe=dict(recipe_of(j, all_), name=j['id']))
        for i in j['items']: S['items'][i] = dict(mark=mark(all_[i]), job=j['id'])
    for i, (file, k) in taken.items(): S['items'][i] = dict(mark=mark(all_[i]), job=Path(file).stem, file=file, grow=k)
    if board:
        for i in all_:
            if i.startswith('cloth/'): S['items'][i] = dict(mark=mark(all_[i]), job=BOARD)
        S['jobs'][BOARD] = dict(items=[i for i in all_ if i.startswith('cloth/')])
    for i, q in S['items'].items(): q['views'] = [dict(v, dy=v['dy'] * q.get('grow', 1), tall=v['tall'] * q.get('grow', 1)) for v in views(i.split('/')[0], all_[i]['entry'])]; q['eyes'] = all_[i]['entry'] if i.startswith('eyes/') else None
    for j in [*(j['id'] for j in new), *([BOARD] if board else [])]: (D / f'build/{j}').mkdir(exist_ok=True); (D / f'build/{j}/made.json').write_text('null')          # until its build has ended well
    S['order'] = list(all_); f.write_text(json.dumps(S, indent=1)); print(*[j['id'] for j in new], *([BOARD] if board else []))


# ------------------------------------------------ in Blender
def balls(out):
    """every material on a ball of 22 cm, baked and exported like the clothes of a figure"""
    import bpy, numpy as np
    from kit import bake as K, base, forge, stuff
    T = {n: e for n, e in table('materials.json').items() if e['class'] != 'eye'}; stuff.WEAR = {}; game, film = [], {}
    def ball(n, m):                                            # poles left and right, where the camera does not look
        k = 2 * m; P = [(np.cos(a), np.sin(a) * np.cos(b), np.sin(a) * np.sin(b)) for a in np.linspace(0, np.pi, m + 1)[1:-1] for b in np.arange(k) * 2 * np.pi / k]; V = np.array([*P, (1, 0, 0), (-1, 0, 0)]) * .11; r = m - 1
        F = [(i * k + j, i * k + (j + 1) % k, (i + 1) * k + (j + 1) % k, (i + 1) * k + j) for i in range(r - 1) for j in range(k)] + [(r * k, (j + 1) % k, j) for j in range(k)] + [(r * k + 1, (r - 1) * k + j, (r - 1) * k + (j + 1) % k) for j in range(k)]; return base.make_object(n, V, F)
    for n, e in T.items():
        m = stuff.make('main', {'main': {'cloth': n, **({} if 'color' in e else {'color': '#c98a66' if e['class'] == 'skin' else '#56748a'})}}, n)
        for w, o in (('G', ball('G_' + n, 20)), ('F', ball('F_' + n, 80))):
            forge.outward(o); o.data.materials.append(m); forge.M.tint(o, np.ones((len(o.data.vertices), 3)) * forge.M.srgb('#a89b78' if e['how'] == 'hide' else '#ffffff')); [p.__setattr__('use_smooth', True) for p in o.data.polygons]
            game.append(o) if w == 'G' else film.update({n: [o]})
    forge.atlas(game, lambda n: 1., 2048); maps = forge.bake(game, film, [], 2048, False, 1.); arm = bpy.data.objects.new('board', None); forge.link(arm)
    for o in game:
        o.data.materials[0] = m = forge.classed(o.data.materials[0], maps, {}); m.name = f'{m.name.removeprefix("film_").split(".")[0]}_{o.name[2:]}'          # the renderer reads the class from the front of the name
        [o.data.color_attributes.remove(x) for x in list(o.data.color_attributes)]; o.parent = arm; o.name = o.name[2:]
    [bpy.data.objects.remove(o) for L in film.values() for o in L]; forge.glb(f'{out}{BOARD}.glb', arm)


def build(D, jobs):
    import bpy
    S = json.loads((D / 'build/index.json').read_text()); bad = []
    for j in jobs:
        bpy.ops.wm.read_factory_settings(use_empty=True); out = D / 'build' / j; out.mkdir(exist_ok=True)
        from kit import forge, parts
        plan_ = json.dumps(S['jobs'][j]); made = lambda: (out / 'made.json').write_text(plan_)          # as planned: the build adds to the recipe
        if j == BOARD: balls(f'{out}/'); made(); continue
        R = S['jobs'][j]['recipe']
        try: forge.build(parts.Parts(R), R, f'{out}/'); subprocess.run(['python3', str(HERE / 'finish.py'), str(out), j, '--shared-strands'], check=True); made(); print('LIBRARY', j, *S['jobs'][j]['items'], flush=True)
        except Exception: import traceback; traceback.print_exc(); bad.append(j)          # the others go on
    if bad: raise SystemExit(f'not built: {bad}')


# ------------------------------------------------ the sheets
def sheets(D, ask):
    from PIL import Image, ImageDraw, ImageFont
    S = json.loads((D / 'build/index.json').read_text()); kinds = list(dict.fromkeys(i.split('/')[0] for i in S['order'])); font = ImageFont.truetype('/System/Library/Fonts/Supplemental/Arial.ttf', 24); C, T = 400, 38
    for k in kinds:
        if ask and k not in {a.split('/')[0] for a in ask}: continue
        L = [i for i in S['order'] if i.split('/')[0] == k and i in S['items']]; n = len(views(k)); cols = min(6 // n, len(L)); made = lambda q: 'file' in q or (p := D / f'build/{q["job"]}/made.json').exists() and p.read_text() != 'null'; lack = [i for i in L if not (D / f'build/pictures/{i}-0.png').exists() or not made(S['items'][i])]
        if lack: print(f'{k}: no picture yet of {lack}')
        rows = -(-len(L) // cols); im = Image.new('RGB', (cols * (n * C + 6), rows * (C + T + 6)), '#1d1f22'); d = ImageDraw.Draw(im)
        for q, i in enumerate(L):
            x, y = q % cols * (n * C + 6) + 3, q // cols * (C + T + 6)
            for v in range(n):
                f = D / f'build/pictures/{i}-{v}.png'
                if f.exists() and i not in lack: im.paste(Image.open(f).convert('RGB').resize((C, C), Image.LANCZOS), (x + v * C, y))
            d.text((x + 8, y + C + 5), i + (f'   ({ALONE[i]})' if i in ALONE else ''), '#f2efe9', font)
        im.save(D / f'{k}.jpg', quality=88); print(D / f'{k}.jpg', f'{len(L)} parts')


if __name__ == '__main__':
    A = sys.argv[sys.argv.index('--') + 1:] if '--' in sys.argv else sys.argv[1:]
    if '--' in sys.argv: build(Path(A[0]), A[1:])
    elif A[0] == 'plan': plan(Path(A[1]), [a for a in A[2:] if a != 'fresh'], 'fresh' in A)
    else: sheets(Path(A[1]), A[2:])
