"""Pilot in flight suit and headset."""

from pathlib import Path
import sys

sys.path.insert(0, str(Path(__file__).resolve().parents[2] / "tools/blender/figures"))
from reconstruction import reconstructed

reconstructed(
    __file__,
    source="live-helicopter-pilot",
    triangles=6000,
    height=1.48,
    spine=-0.008,
    neck=0.69,
    face_band=(0.745, 0.88),
    arm=[(0.64, 0.11), (0.523, 0.177), (0.407, 0.226)],
    leg=[(0.405, 0.068), (0.260, 0.096), (0.082, 0.119)],
    tilt=0.5,
    eyes=[],
    sleeve=[(0.37, 0.154), (0.48, 0.154), (0.6, 0.104), (0.69, 0.095), (0.75, 0.219)],
)
