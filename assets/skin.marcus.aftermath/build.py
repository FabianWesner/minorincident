"""Marcus in teal with a saffron dressing and olive chinos."""

from pathlib import Path
import sys

sys.path.insert(0, str(Path(__file__).resolve().parents[2] / "tools/blender/figures"))
from residents import civilian_man_a

civilian_man_a(__file__, outfit={"wrap": ("L", 0.565, 0.632, (1, 0.73, 0.19)), "polo": (0.18, 0.52, 0.62), "trousers": (0.39, 0.4, 0.21)})
