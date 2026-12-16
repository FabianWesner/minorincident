"""Hoodie and wrapped wrist."""

from pathlib import Path
import sys

sys.path.insert(0, str(Path(__file__).resolve().parents[2] / "tools/blender/figures"))
from residents import civilian_man_b

civilian_man_b(__file__, outfit={"wrap": ("L", 0.48, 0.535, (1, 0.94, 0.79))})
