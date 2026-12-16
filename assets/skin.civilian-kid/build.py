"""Resident in rocket tee and cargo shorts."""

from pathlib import Path
import sys

sys.path.insert(0, str(Path(__file__).resolve().parents[2] / "tools/blender/figures"))
from reconstruction import reconstructed

reconstructed(
    __file__,
    source="live-civilian-kid",
    triangles=6000,
    height=1.19,
    spine=-0.008,
    neck=0.69,
    expressions=True,
    face_band=(0.70, 0.88),
    arm=[(0.63, 0.09), (0.54, 0.14), (0.44, 0.182)],
    leg=[(0.389, 0.068), (0.260, 0.096), (0.082, 0.094)],
    tilt=0.5,
    eyes=[],
    sleeve=[(0.37, 0.154), (0.48, 0.154), (0.6, 0.104), (0.69, 0.095), (0.75, 0.219)],
)
