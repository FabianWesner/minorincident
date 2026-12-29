"""Commits single entries of the shared tables, and whole files of your own, without the unfinished lines of others:

    sh figure.sh --commit "MESSAGE" vest/knit hair/receding figures/clerk.json

A part KIND/NAME is taken out of its table as it lies here and put into the table of the last commit. Nothing else goes along, the files here stay as they are."""
import json, os, re, subprocess, sys, tempfile
from pathlib import Path
sys.dont_write_bytecode = True; sys.path.insert(0, str(Path(__file__).resolve().parents[1]))
from kit import uses

HERE = Path(__file__).resolve().parents[1]; HOME = Path(os.environ.get('KIT_HOME') or HERE)


def git(*a, put=None, env=None): return subprocess.run(['git', *a], cwd=HOME, input=put, env={**os.environ, **(env or {})}, text=True, capture_output=True, check=True).stdout


def entries(t, at=0):
    """name -> (start, end) of every entry of the object that begins at `at`, and where it closes"""
    d = json.JSONDecoder(); i = t.index('{', at) + 1; out = {}
    while True:
        m = re.compile(r'[\s,]*').match(t, i); i = m.end()
        if t[i] == '}': return out, i
        a = i; k, i = d.raw_decode(t, i); i = re.compile(r'\s*:\s*').match(t, i).end(); _, i = d.raw_decode(t, i); out[k] = (a, i)


def shelf(t, key):
    if not key: return entries(t)
    a, b = entries(t)[0][key]; return entries(t, t.index(':', a))


def put(old, new, key, name):
    """the entry `name` of the table `new` in the table `old`"""
    S, _ = shelf(new, key)
    if name not in S: raise SystemExit(f'{name}: not in the table')
    line = new[slice(*S[name])]; O, end = shelf(old, key)
    if name in O: a, b = O[name]; return old[:a] + line + old[b:]
    order = list(S); before = [k for k in order[:order.index(name)] if k in O]; b = O[before[-1]][1] if before else max(e for _, e in O.values()); gap = re.search(r'\s*$', new[:S[name][0]]).group() or ' '
    return old[:b] + ',' + gap + line + old[b:]


def main(message, parts):
    root = Path(git('rev-parse', '--show-toplevel').strip()); head = git('rev-parse', 'HEAD').strip(); new = {}
    for p in parts:
        kind, _, name = p.partition('/')
        if kind in uses.SHELF and name and not (HOME / p).exists():
            f, key = uses.SHELF[kind]; q = str((HOME / 'kit' / f).relative_to(root)); new[q] = put(new.get(q) or git('show', f'{head}:{q}'), (HOME / 'kit' / f).read_text(), key, name); json.loads(new[q])
        else:
            f = HOME / p if (HOME / p).exists() else root / p
            if not f.is_file(): raise SystemExit(f'{p}: neither a part (vest/knit) nor a file')
            new[str(f.relative_to(root))] = f.read_text()
    ids = {q: git('hash-object', '-w', '--stdin', put=t).strip() for q, t in new.items()}; info = [x for q, i in ids.items() for x in ('--cacheinfo', f"{(git('ls-tree', head, '--', str(root / q)).split() or ['100644'])[0]},{i},{q}")]
    with tempfile.TemporaryDirectory() as d: E = {'GIT_INDEX_FILE': f'{d}/index'}; git('read-tree', head, env=E); git('update-index', '--add', *info, env=E); tree = git('write-tree', env=E).strip()
    if tree == git('rev-parse', f'{head}^{{tree}}').strip(): raise SystemExit('nothing new in it')
    c = git('commit-tree', tree, '-p', head, put=message + '\n').strip()
    try: git('update-ref', '-m', 'commit: ' + message.splitlines()[0], 'HEAD', c, head)
    except subprocess.CalledProcessError: raise SystemExit('somebody else committed at the same moment: run it again')
    try: git('update-index', '--add', *info)
    except subprocess.CalledProcessError as e: print('the commit stands; the index was locked: run `git reset -- ' + ' '.join(ids) + '` later')
    print(git('show', '--stat', '--format=%h %s', c).strip())


if __name__ == '__main__':
    if len(sys.argv) < 3: raise SystemExit(__doc__)
    main(sys.argv[1], sys.argv[2:])
