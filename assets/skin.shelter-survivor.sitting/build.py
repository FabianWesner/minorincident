"""Emergency shelter, sitting."""

from pathlib import Path
import sys

sys.path.insert(0, str(Path(__file__).resolve().parents[2] / "tools/blender/figures"))
from residents import civilian_man_a

civilian_man_a(__file__, outfit={"polo": (0.95, 0.62, 0.16)})
