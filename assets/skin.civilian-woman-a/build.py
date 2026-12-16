"""Resident in floral dress with shoulder tote."""

from pathlib import Path
import sys

sys.path.insert(0, str(Path(__file__).resolve().parents[2] / "tools/blender/figures"))
from residents import civilian_woman_a

civilian_woman_a(__file__)
