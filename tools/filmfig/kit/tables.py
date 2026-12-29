"""The tables of the garments (one file per kind). An entry may start from another one of its file: {"field": {"from": "cargo", "hem": .2}}.
What is inside an entry (`sweater`, `collar`, ..) is changed number by number, a list is replaced whole, null takes a part off."""
import json
from pathlib import Path


def over(a, b):
    out = dict(a)
    for k, v in b.items():
        if v is None and isinstance(a.get(k), dict): out.pop(k)
        else: out[k] = over(a[k], v) if isinstance(v, dict) and isinstance(a.get(k), dict) else v
    return out


def grown(T, where='', seen=()):
    """a whole table with every `from` worked in. A skirt has a number called `from`: that one is a height"""
    def one(n, seen=()):
        up = T[n].get('from') if isinstance(T[n], dict) else None
        if not isinstance(up, str): return T[n]
        if up not in T or up in (*seen, n): raise SystemExit(f'{where}: {n} starts from {up}. Known: {sorted(set(T) - {n})}')
        return over(one(up, (*seen, n)), {k: v for k, v in T[n].items() if k != 'from'})
    return {n: one(n) for n in T}


def load(file): return json.loads(json.dumps(grown(json.loads(Path(file).read_text()), Path(file).stem)))          # a copy: the tailor takes things out of it
