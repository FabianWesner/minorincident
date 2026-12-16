"""Emergency shelter, lying."""

from pathlib import Path
import sys

sys.path.insert(0, str(Path(__file__).resolve().parents[2] / "tools/blender/figures"))
from residents import civilian_man_a

civilian_man_a(__file__, outfit={"wrap": ("L", 0.454, 0.518, (1, 0.94, 0.79))})
