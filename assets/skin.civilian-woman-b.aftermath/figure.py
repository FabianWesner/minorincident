"""The woman with the round glasses after the outbreak: the same source, worn by look.py, her left forearm dressed, on this rig."""

import os
from pathlib import Path
import runpy

os.environ["FIGURE"] = "civilian-woman-b.aftermath"
runpy.run_path(str(Path(__file__).resolve().parents[1] / "skin.civilian-woman-b/figure.py"), run_name="__main__")
