"""Resting shelter survivor: run paint.py first (it runs sculpt.py), then this in Blender.

The rig and the GLB export are the shared ones of tools/blender/figures/atelier.py.
"""

from pathlib import Path
import sys

sys.path.insert(0, str(Path(__file__).resolve().parents[2] / "tools/blender/figures"))
from authored_build import deliver

deliver(__file__, "shelter-survivor.lying", height=1.40, neck=0.8093, face_band=(0.8225, 0.9652), tilt=0.5, triangles=6500)
