"""Station responder in warm turnout gear with an integrated helmet."""

from pathlib import Path
import sys

sys.path.insert(0, str(Path(__file__).resolve().parents[2] / "tools/blender/figures"))
from reconstruction import reconstructed

reconstructed(
    __file__,
    source="live-firefighter-alive",
    triangles=6000,
    height=1.52,
    spine=-0.008,
    neck=0.749,
    expressions=True,
    face_band=(0.759, 0.853),
    arm=[(0.697, 0.104), (0.595, 0.158), (0.477, 0.207)],
    leg=[(0.411, 0.068), (0.260, 0.096), (0.082, 0.119)],
    tilt=0.55,
    head_scale=1.14,
    eyes=[],
    sleeve=[(0.37, 0.154), (0.48, 0.154), (0.6, 0.11), (0.69, 0.139), (0.75, 0.219)],
)
