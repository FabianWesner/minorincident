"""Who wears what: every part of the library by name, and the figures made of it.

    python3 kit/uses.py                      # all figures with their parts
    python3 kit/uses.py hair/mop             # the figures that wear it, one per line. Also `mop` if there is only one, `shoes` for every pair of shoes
    python3 kit/uses.py guard NAME [fix]     # before a build: a part that others wear is not what the last commit says. Stops, unless it is meant as a correction (`fix`)
    python3 kit/uses.py record NAME DIR COMMIT   # after a build: which parts in which state, into DIR/NAME.json
    python3 kit/uses.py open PART            # the table of this part, if it has changes that are not committed
    python3 kit/uses.py since NAME DIR       # what has changed since the finished file was built

A part is KIND/NAME: body face skin eyes teeth hair tones beard brows cloth, and the garments (trousers/slacks)."""
import hashlib, json, os, subprocess, sys
from pathlib import Path
if __package__ in (None, ''): sys.dont_write_bytecode = True; sys.path.insert(0, str(Path(__file__).resolve().parents[1]))
from kit import recipe, tables

KIT = Path(__file__).resolve().parent; HOME = Path(os.environ.get('FIGURES') or os.environ.get('MI_PIXAR', '/Users/wesner/Workspace/mi-pixar') + '/figures')
SHELF = dict(body=('bodies.json', None), face=('faces.json', 'bases'), skin=('faces.json', 'skins'), eyes=('faces.json', 'eyes'), teeth=('faces.json', 'teeth'), hair=('hair.json', 'styles'), tones=('hair.json', 'tones'), beard=('hair.json', 'beards'), brows=('hair.json', 'brows'), cloth=('materials.json', None))
GARMENTS = 'jacket vest sweater top neckwear trousers skirt belt socks shoes bag hat glasses watch plaster gloves bands kneepads bandage apron'.split(); SHELF.update({g: (f'wardrobe/{g}.json', None) for g in GARMENTS})


def shelves(read=lambda f: (KIT / f).read_text()):
    """KIND/NAME -> what the library says about it, `from` worked in"""
    T, out = {}, {}
    for kind, (f, key) in SHELF.items():
        try: T[f] = T.get(f) or json.loads(read(f))
        except (FileNotFoundError, subprocess.CalledProcessError): continue          # a garment without a table
        S = T[f][key] if key else T[f]
        def full(n): D = S[n]; return {**full(D['from']), **{k: v for k, v in D.items() if k != 'from'}} if isinstance(D, dict) and D.get('from') in S else D
        out.update({f'{kind}/{n}': D for n, D in (tables.grown(S, kind) if kind in GARMENTS else {n: full(n) for n in S}).items()})
    return out


def parents(part, read=lambda f: (KIT / f).read_text()):
    """a style that starts from another one is a user of that one too"""
    kind, n = part.split('/', 1); f, key = SHELF[kind]; S = json.loads(read(f)); S = S[key] if key else S; D = S.get(n); up = D.get('from') if isinstance(D, dict) else None
    return [part, *parents(f'{kind}/{up}')] if up in S else [part]


def words(D): return [D] if isinstance(D, str) else [w for v in (D.values() if isinstance(D, dict) else D) for w in words(v)] if isinstance(D, (dict, list)) else []


def cloths(name, R, S):
    """the materials: as the build noted them, or as the tables name them if the file is older than this note"""
    f = HOME / name / f'{name}.json'; made = json.loads(f.read_text()).get('made', {}) if f.exists() else {}
    if made.get('cloth') and made.get('outfit') == R['outfit']: return made['cloth']
    C = json.loads((KIT / 'wardrobe/cloths.json').read_text()); out = {'nail', 'eye', 'teeth', 'tongue', 'hairs', 'skin', 'lining'}
    for p, D in R['outfit']: out |= {C[w]['cloth'] if w in C else w for q in (D, S.get(f'{p}/{D.get("cut")}')) for w in words(q)}
    return sorted(c for c in out if f'cloth/{c}' in S)


def parts(name, S=None):
    S = S or shelves(); R = recipe.load(name); r = recipe.merge(recipe.DEFAULT, recipe.raw(name)); F, H = R['face'], R['hair']; B = S[f'face/{F["base"]}']; first = {g: next(k for k in S if k.startswith(g + '/')) for g in GARMENTS if any(k.startswith(g + '/') for k in S)}
    L = [f'body/{R["body"]["base"]}', f'face/{F["base"]}', f'skin/{F.get("skin")}', f'eyes/{F.get("eyes", B["eyes"])}', f'teeth/{F.get("teeth")}', f'hair/{H.get("style")}', f'beard/{H.get("beard")}', f'brows/{H.get("brows", "plain")}']
    L += [f'tones/{h[k]}' for h in (H, r['hair']) for k in ('tones', 'beard_tones', 'brow_tones') if isinstance(h.get(k), str)] + (['tones/dusty'] if 'infected' in R else []) + ([] if 'tones' in r['hair'] else ['tones/brown-dark'])
    L += [f'{p}/{D["cut"]}' if 'cut' in D else first[p] for p, D in R['outfit']] + [f'cloth/{c}' for c in cloths(name, R, S)]
    return [q for q in dict.fromkeys(x for p in L if p in S for x in parents(p)) if q in S]


def figures(): return sorted(f.stem for f in recipe.FOLDER.glob('*.json') if json.loads(f.read_text()).get('name') == f.stem)
def bare(D): return {k: bare(v) for k, v in D.items() if not (isinstance(v, (int, float)) and (k == 'neckline' or k == 'hand' and 'joints' in D))} if isinstance(D, dict) else D          # without the numbers that only the checks read
def state(D): return hashlib.sha1(json.dumps(bare(D), sort_keys=True).encode()).hexdigest()[:8]


def find(word, S):
    """a part, a kind, or a name that only one kind knows"""
    if word in S: return [word]
    if word in SHELF: return [p for p in S if p.startswith(word + '/')]
    L = [p for p in S if p.split('/', 1)[1] == word]
    if len(L) == 1: return L
    sys.exit(f'{word} is {" or ".join(L)}: say which' if L else f'no part {word}. In the library: ' + ', '.join(p for p in S if not p.startswith('cloth/')))


def users(word): S = shelves(); P = set(find(word, S)); return [n for n in figures() if P & set(parts(n, S))]


def git(*a): return subprocess.run(['git', '-C', os.environ.get('KIT_HOME', str(KIT.parent)), *a], capture_output=True, text=True, check=True).stdout


def guard(name, fix):
    S = shelves(); old = shelves(lambda f: git('show', f'{os.environ.get("AT") or "HEAD"}:./kit/{f}')); bad = {p: [n for n in figures() if n != name and p in parts(n, S)] for p in S if p in old and state(S[p]) != state(old[p])}; bad.update({p: ['(taken out)'] for p in old if p not in S})
    for p, who in bad.items():
        if who: print(f'{p} is not what it was, and others wear it: {", ".join(who)}')
    mine = parts(name, S); late = {}
    for f in HOME.glob('*/*.json'):
        if f.stem == f.parent.name != name and f.stem in figures(): made = json.loads(f.read_text()).get('made', {}).get('parts', {}); [late.setdefault(p, []).append(f.stem) for p in mine if p in made and made[p] != state(S[p])]
    for p, who in late.items(): print(f'{p} has changed since {", ".join(who)} was built; figure.sh --rebuild {p} brings it there too')
    if any(bad.values()) and not fix: sys.exit('Stopped. A new style: give it a name of its own. A correction for everybody: figure.sh --rebuild PART. To look at it on this figure alone: add the word fix')


def record(name, folder, commit):
    f = Path(folder) / f'{name}.json'; S = shelves(); J = json.loads(f.read_text()); J['made'] = {**J.get('made', {}), 'commit': commit, 'outfit': recipe.load(name)['outfit']}; f.write_text(json.dumps(J)); J['made']['parts'] = {p: state(S[p]) for p in parts(name, S)}; f.write_text(json.dumps(J))


def since(name, folder):
    f = Path(folder) / f'{name}.json'
    if not f.exists(): return
    made = json.loads(f.read_text()).get('made')
    if not made: return print(f'{name}: older than the notes, nobody can say what changed since')
    S = shelves(); now = parts(name, S); old = made['parts']; L = [p for p in now if p in old and old[p] != state(S[p])] + [f'{p} new' for p in now if p not in old] + [f'{p} gone' for p in old if p not in now]
    code = git('log', '--format=%h %s', f'{made["commit"].split()[0]}..{os.environ.get("AT") or "HEAD"}', '--', 'kit', f'figures/{name}.json').strip().splitlines()
    print(f'{name}: since its last build', 'nothing changed' if not L and not code else f'parts: {", ".join(L) or "none"}; {len(code)} commits in the kit' + ''.join(f'\n    {c[:150]}' for c in code[:12]))


if __name__ == '__main__':
    A = sys.argv[1:]
    if not A: S = shelves(); [print(n + ':', ' '.join(parts(n, S))) for n in figures()]
    elif A[0] == 'guard': guard(A[1], 'fix' in A)
    elif A[0] == 'record': record(*A[1:4])
    elif A[0] == 'since': since(*A[1:3])
    elif A[0] == 'open': print(*[f for f in sorted({'kit/' + SHELF[p.split('/')[0]][0] for p in find(A[1], shelves())}) if git('status', '--porcelain', '--', f).strip()])
    else: print('\n'.join(users(A[0])))
