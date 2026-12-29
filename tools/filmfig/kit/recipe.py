"""figures/<name>.json -> one complete recipe: `from`, `change`, defaults and the infection worked in, unknown names refused."""
import copy, json
from pathlib import Path

FOLDER = Path(__file__).resolve().parents[1] / 'figures'
FIELDS = {'name', 'from', 'change', 'body', 'face', 'hair', 'outfit', 'wear', 'infected', 'motion', 'extra', 'tris', 'bare', 'neckline', 'grown'}
MOTION = {'sheet', 'set', 'habits', 'persona', 'kg', 'voice', 'traits', 'speed', 'fight'}
SHEETS = {'person', 'undead', 'giant', 'child', 'stout', None}    # none: weight and way of moving come from the body (filmmotion/core/nature.ts). All but `person` bring habits of their own
PERSONAS = {'bright', 'nervous', 'drowsy', 'sour', 'firm', 'ill', 'curious', 'warm'}
DEFAULT = dict(hair={'brows': 'plain'}, wear={'dirt': 0, 'worn': 0}, tris=[37000, 6000, 1200])


OWNED = {'heroine': 'heroine'}                    # face base -> the only figure that may wear it: nobody else in the game looks like her


def known(what, have, allowed):
    odd = sorted(set(have) - set(allowed))
    if odd: raise SystemExit(f'recipe: {what} does not know {odd}. Known: {sorted(allowed)}')


def merge(a, b): return {**a, **{k: merge(a[k], v) if isinstance(v, dict) and isinstance(a.get(k), dict) else copy.deepcopy(v) for k, v in b.items()}}


def raw(name, seen=()):
    f = FOLDER / f'{name}.json'
    if not f.exists(): raise SystemExit(f'recipe: no {f.name}. There are: {sorted(p.stem for p in FOLDER.glob("*.json"))}')
    if name in seen: raise SystemExit(f'recipe: {name} starts from itself')
    R = json.loads(f.read_text()); known(name, R, FIELDS)
    if R.get('name') != name: raise SystemExit(f'recipe: {f.name} calls itself {R.get("name")}')
    if 'from' in R: base = raw(R['from'], (*seen, name)); change = R.pop('change', {}); R.pop('from'); R = merge(base, R); R['outfit'] = alter(R['outfit'], change, name)
    return R


def body(name):
    """the row of kit/bodies.json, `from` worked in"""
    T = json.loads(Path(__file__).with_name('bodies.json').read_text())
    if name not in T: raise SystemExit(f'recipe: no body {name}. There are: {sorted(T)}')
    return {**body(T[name]['from']), **T[name]} if 'from' in T[name] else T[name]


def alter(outfit, change, name):
    """changes single garments of an inherited outfit; null takes one off"""
    known(f'{name}, change', change, {p for p, _ in outfit}); return [[p, merge(t, change.get(p) or {})] for p, t in outfit if not (p in change and change[p] is None)]


def load(name):
    R = merge(DEFAULT, raw(name)); lack = [k for k in ('body', 'face', 'outfit', 'motion') if k not in R]
    if lack: raise SystemExit(f'recipe: {name} lacks {lack}')
    T = body(R['body'].get('base')); R['body'] = {**{k: T[k] for k in ('hand', 'shoe') if k in T}, **R['body']}          # sizes in cm that belong to the body; a recipe names only what differs
    if 'hand' in T and 'hand' not in raw(name).get('body', {}): R['body']['hand'] = round(T['hand'] * (R['body'].get('shape') or {}).get('hands', 1.), 2)          # `shape.hands` is a share, the size check counts in cm
    face = R['face'].get('base')
    if OWNED.get(face, name) != name: raise SystemExit(f'recipe: the face {face} belongs to the figure {OWNED[face]} alone. Take another base for {name}')
    M = R['motion']; known(f'{name}, motion', M, MOTION); known(f'{name}, persona', {M.get('persona')}, PERSONAS)
    known(f'{name}, motion sheet', {M.get('sheet')}, SHEETS)
    if R['body'].get('base') == 'child' and M.get('sheet') != 'child': raise SystemExit(f'recipe: {name} has the body of a child, so its motion needs "sheet": "child": nobody may hurt it')
    if M.get('sheet') == 'person' and len(M.get('habits', [])) < 2: raise SystemExit(f'recipe: {name} needs at least two habits, or it has no character')
    if not 0 <= R.get('grown', 0) <= 1: raise SystemExit(f'recipe: {name}, grown is a number from 0 to 1')          # kit/grown.py does it, as the last step on the finished file
    if 'infected' in R: from . import infect; R = infect.infect(R)
    O = R['outfit']; i = next((i if p == 'skirt' else i + 1 for i, (p, k) in enumerate(O) if p == 'skirt' or (p == 'top' and str(k.get('cut')).endswith('dress'))), None)          # under every skirt and dress there are short trousers: in a fall one looks up into it
    if i is not None and not any(p == 'trousers' for p, _ in O): R['outfit'] = [*O[:i], ['trousers', {'cut': 'under-skirt'}], *O[i:]]
    return R
