"""Polo and stitched sleeve."""

from pathlib import Path
import sys

sys.path.insert(0, str(Path(__file__).resolve().parents[2] / "tools/blender/figures"))
from residents import civilian_man_a

civilian_man_a(__file__, outfit={"wrap": ("R", 0.569, 0.632, (1, 0.94, 0.79))})
