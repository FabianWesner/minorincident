"""The resident in the olive polo after the outbreak: run skin.civilian-man-a/figure.py aftermath first, then this in Blender."""

from pathlib import Path
import sys

sys.path.insert(0, str(Path(__file__).resolve().parents[2] / "tools/blender/figures"))
from authored_build import deliver

deliver(__file__, "civilian-man-a.aftermath", height=1.4012, neck=0.8093, face_band=(0.8225, 0.9652), tilt=0.5, triangles=6500)
