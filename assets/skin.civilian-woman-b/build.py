"""Resident in office clothes with glasses and lanyard."""

from pathlib import Path
import sys

sys.path.insert(0, str(Path(__file__).resolve().parents[2] / "tools/blender/figures"))
from residents import civilian_woman_b

civilian_woman_b(__file__)
