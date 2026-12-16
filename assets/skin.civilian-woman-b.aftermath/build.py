"""Jogger in patched knit."""

from pathlib import Path
import sys

sys.path.insert(0, str(Path(__file__).resolve().parents[2] / "tools/blender/figures"))
from residents import civilian_woman_b

civilian_woman_b(__file__, outfit={"wrap": ("L", 0.448, 0.513, (1, 0.94, 0.79))})
