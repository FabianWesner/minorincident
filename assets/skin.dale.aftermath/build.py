"""Dale in red plaid, denim and a two-tone cap."""

from pathlib import Path
import sys

sys.path.insert(0, str(Path(__file__).resolve().parents[2] / "tools/blender/figures"))
from reconstruction import reconstructed

reconstructed(
    __file__,
    source="live-dale",
    input_folder="plaid",
    triangles=6000,
    height=1.48,
    spine=-0.008,
    neck=0.765,
    face_band=(0.776, 0.88),
    arm=[(0.713, 0.116), (0.607, 0.154), (0.505, 0.219)],
    leg=[(0.411, 0.068), (0.260, 0.096), (0.082, 0.119)],
    tilt=0.5,
    eyes=[],
    sleeve=[(0.37, 0.178), (0.48, 0.154), (0.6, 0.11), (0.69, 0.139), (0.75, 0.219)],
)
