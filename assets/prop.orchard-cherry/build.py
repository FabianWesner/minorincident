import sys
from pathlib import Path
sys.path.insert(0,str(Path(__file__).resolve().parents[2]/'tools/blender'))
from sslib.garden import run, cherry

run('prop.orchard-cherry', cherry)
