"""Resident in the olive polo: run figure.py first, then this in Blender (tools/blender/figures/reuse/stage-man.sh runs both).

The rig and the GLB export are the shared ones of tools/blender/figures/atelier.py.
"""

from pathlib import Path
import sys

sys.path.insert(0, str(Path(__file__).resolve().parents[2] / "tools/blender/figures"))
from authored_build import deliver

deliver(__file__, "civilian-man-a", height=1.40, neck=0.8093, face_band=(0.8225, 0.9652), tilt=0.5, triangles=6500)
