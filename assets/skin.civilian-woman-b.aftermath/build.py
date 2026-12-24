"""Woman with the round glasses after the outbreak: run figure.py first, then this in Blender (tools/blender/figures/reuse/stage.sh runs both).

The rig and the GLB export are the shared ones of tools/blender/figures/atelier.py.
"""

from pathlib import Path
import sys

sys.path.insert(0, str(Path(__file__).resolve().parents[2] / "tools/blender/figures"))
from authored_build import deliver

deliver(__file__, "civilian-woman-b.aftermath", height=1.48, neck=0.7316, face_band=(0.7502, 0.8892), tilt=0.45, triangles=6500)
