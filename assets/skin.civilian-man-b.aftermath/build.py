"""The bearded man in the hoodie after the outbreak: run figure.py first, then this in Blender."""

from pathlib import Path
import sys

sys.path.insert(0, str(Path(__file__).resolve().parents[2] / "tools/blender/figures"))
from authored_build import deliver

deliver(__file__, "civilian-man-b.aftermath", height=1.4014, neck=0.7402, face_band=(0.7487, 0.9144), tilt=0.5, triangles=6500)
