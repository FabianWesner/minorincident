"""The bare trunk of a figure under its clothes, from the builder's own table: rows of height, right, left, front, back in centimetres.   python3 tools/filmmotion/trunk.py NAME"""
import json, sys, types
from pathlib import Path
root = Path.cwd(); sys.path.insert(0, str(root))
for name in ('bpy', 'bmesh'): sys.modules[name] = types.ModuleType(name)  # only the table is read, nothing is built
from tools.filmfig.kit import body
recipe = lambda name: json.loads((root / f'tools/filmfig/figures/{name}.json').read_text())
own = recipe(sys.argv[1])
while 'body' not in own: own = recipe(own['from'])  # an infected twin has the body of the healthy one
own = own['body']; own = {'base': own} if isinstance(own, str) else own
all_ = json.loads(body.BODIES.read_text()); T = all_[own['base']]; T = {**all_[T['from']], **T} if 'from' in T else T
print(json.dumps(body.shaped(T, {**T.get('shape', {}), **own.get('shape', {})})['torso']))
