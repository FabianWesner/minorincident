"""Resident in gold hoodie and baseball cap."""

from pathlib import Path
import sys

sys.path.insert(0, str(Path(__file__).resolve().parents[2] / "tools/blender/figures"))
from residents import civilian_man_b

civilian_man_b(__file__)
