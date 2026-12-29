"""Materials by name (kit/materials.json): the film material that is baked, and the class the renderer knows."""
import json
from pathlib import Path
from . import fabric, hide, infect, mat, twill, worn

TABLE = json.loads(Path(__file__).with_name('materials.json').read_text()); OWN = {'class', 'how', 'stitch', 'shade', 'cloth', 'woven', 'check'}          # woven: the renderer draws its own weave, never stitches
RENDER = ('irisColor', 'iris', 'pupil', 'splay', 'white', 'glow', 'highlight', 'veins', 'cloud')       # these travel to the renderer, they are not painted


def shaded(c, k): return '#' + ''.join(f'{min(int(int(c.lstrip("#")[i:i + 2], 16) * k + .5), 255):02x}' for i in (0, 2, 4))


USED = set()                                    # materials of this build, noted in the finished file
WEAR = {}                                       # the recipe's `wear`, set once per build


THREADS = dict(jersey='jersey', rib='jersey', knit='jersey', canvas='canvas', denim='denim', slacks='twill', twill='twill', terry='terry')          # filmlab/weave.ts


def fine(results):
    """piece -> weave, for a figure that is seen from near (`"wear": {"fine": true}`): the drawing lays the threads, the picture stays plain"""
    return {p.name: THREADS[n] for _, r in results for p in r.pieces for n in [r.mats.get(p.mat, {}).get('cloth')] if n in THREADS} if WEAR.get('fine') else {}


def make(role, mats, what=''):
    """role of a part -> film material with the custom values `class`, `stitch` (mm) and `render`"""
    D = dict(mats[role]); n = D.get('cloth', 'felt')
    if n not in TABLE: raise SystemExit(f'{what}: no material {n}. Known: {sorted(TABLE)}')
    USED.add(n); T = {**TABLE[n], **D}; c = T.pop('color', None); hop = 0
    while c in mats and hop < 5: c, hop = mats[c].get('color'), hop + 1
    if WEAR.get('fine') and n in THREADS: T.update(melange=0., height=1e-5)
    if c and T.get('shade'): c = shaded(c, T['shade'])
    if 'colors' in T: T['image'] = mat.iris_image(512, T['iris'], T.pop('colors'), T.get('white', '#f3efec'), T['pupil']); T.setdefault('irisColor', c); c = None
    cloth = c or T.get('color')
    kw = {k: tuple(v) if isinstance(v, list) else v for k, v in T.items() if k not in OWN and k not in RENDER}
    m = dict(weave=fabric.weave, worn=worn.worn, plain=mat.make, hide=lambda n, _, **k: hide.hide(n, **k), used=lambda n, c, ground, **k: worn.worn(n, c, on=twill.twill(n, c, **ground), **k))[T['how']](f'{n}_{role}', c, **kw)
    if T.get('check'): mat.check(m, **T['check'])
    m['class'] = T['class']; m['stitch'] = T.get('stitch', 0.); m['woven'] = T.get('woven', 0); m['used'] = int(T['how'] == 'used'); m['render'] = {k: T[k] for k in RENDER if k in T}
    if WEAR and T['how'] != 'used' and T['class'] in ('cloth', 'denim', 'leather', 'rubber'): from .wardrobe import usage; usage.aged(m, WEAR.get('worn', 0.), WEAR.get('dirt', 0.), **({'pale': .1} if WEAR.get('drained') else {}))
    if WEAR.get('drained') and T['class'] in ('cloth', 'denim', 'leather', 'rubber'): mat.drain(m, *infect.fade(cloth, WEAR['drained'])); mat.cover(m, 'mud', infect.soil(cloth), infect.WET); m['muddy'] = 1
    return m          # `used` cloth brings its wear in its own numbers and its dirt with the piece: nothing is laid on twice
