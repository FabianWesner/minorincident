"""Living lab-guard on the existing crowd skeleton."""

from pathlib import Path
import sys

sys.path.insert(0, str(Path(__file__).resolve().parents[2] / "tools/blender/figures"))
from reconstruction import reconstructed

reconstructed(
    __file__,
    source="live-lab-guard",
    triangles=6000,
    height=1.48,
    spine=-0.008,
    neck=0.765,
    face_band=(0.776, 0.88),
    arm_inset=0.135,
    arm=[(0.705, 0.112), (0.58, 0.179), (0.478, 0.234)],
    leg=[(0.411, 0.068), (0.260, 0.096), (0.082, 0.119)],
    tilt=0.44,
    eyes=[],
    sleeve=[(0.35, 0.18), (0.48, 0.18), (0.54, 0.155), (0.60, 0.117), (0.69, 0.139), (0.75, 0.219)],
)
