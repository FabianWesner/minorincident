"""The cream hound and its neckerchief."""
from pathlib import Path
import sys
sys.path.insert(0,str(Path(__file__).resolve().parents[2] / 'tools' / 'blender' / 'figures'))
from atelier import export, scarf

def design(f):
    scarf(f,'167477','fff1c8')

export(__file__,design)
