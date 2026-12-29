"""writes hair.json in a form one can read: one field per line, one mass or row per line. python3 kit/hair_json.py [IN] (default: hair.json itself)"""
import json, os, sys
OUT = os.path.join(os.path.dirname(os.path.abspath(__file__)), 'hair.json'); J = json.load(open(sys.argv[1] if len(sys.argv) > 1 else OUT)); one = lambda v: json.dumps(v, ensure_ascii=False)


def table(D, pad):
    L = []
    for k, v in D.items(): L.append(f'{pad}{one(k)}: ' + ('[\n' + ',\n'.join(pad + '  ' + one(q) for q in v) + ']' if isinstance(v, list) and v and isinstance(v[0], dict) else one(v)))
    return '{\n' + ',\n'.join(L) + '}'


open(OUT, 'w').write('{\n' + ',\n'.join(f'"{shelf}": {{\n' + ',\n'.join(f'  {one(n)}: ' + (table(D, '    ') if isinstance(D, dict) and len(one(D)) > 160 else one(D)) for n, D in T.items()) + '}' for shelf, T in J.items()) + '}\n')
