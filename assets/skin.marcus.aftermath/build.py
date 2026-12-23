"""Marcus: run figure.py first, then this in Blender (tools/blender/figures/reuse/stage-man.sh runs both).

The rig and the GLB export are the shared ones of tools/blender/figures/atelier.py.
"""

from pathlib import Path
import sys

sys.path.insert(0, str(Path(__file__).resolve().parents[2] / "tools/blender/figures"))
from authored_build import deliver

deliver(__file__, "marcus.aftermath", height=1.395, neck=0.8061, face_band=(0.8193, 0.9620), tilt=0.5, triangles=6500)
