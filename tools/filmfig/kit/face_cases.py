"""Faces that were wrong once and passed the check then: every one of them must be refused. blender -b --factory-startup --python-exit-code 1 -P kit/face_cases.py [-- FOLDER with the kept files]"""
import os, sys
from pathlib import Path
from types import SimpleNamespace
sys.path.insert(0, str(Path(__file__).resolve().parents[1])); sys.dont_write_bytecode = True
from kit import face_check, faces

FOLDER = Path(sys.argv[sys.argv.index('--') + 1] if '--' in sys.argv else os.environ.get('MI_PIXAR', '/Users/wesner/Workspace/mi-pixar') + '/face-opus/mustfail'); BODY = SimpleNamespace(table={'head': [9.713, 11.22, -11.89, 109.304, 134.658]})
SMALL = {'jaw': -.3, 'cheeks': .9, 'chin': -1, 'nose': -1, 'lids': .9, 'tilt': -.6, 'mouth': -.5, 'worried': .35}


def eyes(apart):
    try: faces.place(faces.load(dict(face=dict(base='woman', set={**SMALL, 'eyes': apart}), body=dict(head=28, eye=8.9))), BODY); return False
    except SystemExit as e: print('  ', e); return True


sys.argv.append('--mouth')
cases = {'eyes too far apart is refused': eyes(1.1), 'the same face with its eyes closer passes': not eyes(.5), 'smiles in anger and pain is refused': bool(face_check.check(str(FOLDER / 'smiles-in-anger.glb')))}
for n, ok in cases.items(): print('CASE', 'ok  ' if ok else 'FAIL', n)
sys.exit(0 if all(cases.values()) else 1)
