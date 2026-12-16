"""Living lab-tech-b on the existing crowd skeleton."""

from pathlib import Path
import sys

sys.path.insert(0, str(Path(__file__).resolve().parents[2] / "tools/blender/figures"))
from reconstruction import reconstructed

reconstructed(
    __file__,
    source="live-lab-tech-b",
    triangles=6000,
    height=1.48,
    spine=-0.008,
    neck=0.723, arm_inset=0.078,
    face_band=(0.776, 0.88),
    arm=[(0.676, 0.092), (0.565, 0.149), (0.488, 0.206)],
    leg=[(0.411, 0.068), (0.260, 0.096), (0.082, 0.119)],
    tilt=0.44,
    eyes=[],
    sleeve=[(0.37, 0.154), (0.48, 0.154), (0.6, 0.11), (0.663, 0.090), (0.722, 0.219)],
)
