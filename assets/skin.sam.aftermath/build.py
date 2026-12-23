"""Sam the hunter: run figure.py first, then this in Blender (tools/blender/figures/reuse/stage.sh runs both).

The rig and the GLB export are the shared ones of tools/blender/figures/atelier.py.
"""

from pathlib import Path
import sys

sys.path.insert(0, str(Path(__file__).resolve().parents[2] / "tools/blender/figures"))
from authored_build import deliver

deliver(__file__, "sam.aftermath", height=1.4267, neck=0.7398, face_band=(0.7475, 0.8921), tilt=0.5, triangles=6500)
