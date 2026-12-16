"""Mia in a coral print dress with a mended cardigan."""

from pathlib import Path
import sys

sys.path.insert(0, str(Path(__file__).resolve().parents[2] / "tools/blender/figures"))
from residents import civilian_woman_a

civilian_woman_a(__file__, outfit={"wrap": ("L", 0.435, 0.504, (1, 0.94, 0.79))})
