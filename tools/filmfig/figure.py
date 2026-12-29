"""One figure from its recipe: blender -b --factory-startup --python-exit-code 1 -P figure.py -- NAME [quick]
Use figure.sh, which also runs the steps after Blender."""
import os, sys
sys.path.insert(0, os.path.dirname(os.path.abspath(__file__))); sys.dont_write_bytecode = True
import bpy
A = sys.argv[sys.argv.index('--') + 1:]; bpy.ops.wm.read_factory_settings(use_empty=True)
from kit import forge, recipe
R = recipe.load(A[0])
from kit.parts import Parts
bpy.ops.wm.read_factory_settings(use_empty=True)
forge.build(Parts(R), R, f'{os.environ.get("FIGURES") or os.environ.get("MI_PIXAR", "/Users/wesner/Workspace/mi-pixar") + "/figures"}/{R["name"]}/', 'quick' in A)
