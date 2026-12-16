"""Resident in teal polo and khaki trousers."""

from pathlib import Path
import sys

sys.path.insert(0, str(Path(__file__).resolve().parents[2] / "tools/blender/figures"))
from residents import civilian_man_a

civilian_man_a(__file__)
