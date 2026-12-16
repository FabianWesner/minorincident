"""Mr Okafor in favourite argyle and a bandaged sleeve."""

from pathlib import Path
import sys

sys.path.insert(0, str(Path(__file__).resolve().parents[2] / "tools/blender/figures"))
from residents import civilian_elderly

civilian_elderly(__file__, outfit={"wrap": ("R", 0.55, 0.625, (1, 0.94, 0.79)), "skin": (0.61, 0.39, 0.27)})
