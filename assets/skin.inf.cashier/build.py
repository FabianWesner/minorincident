"""Fitted landmarks for cashier."""

from pathlib import Path
import sys

sys.path.insert(
    0, str(Path(__file__).resolve().parents[2] / "tools" / "blender" / "figures")
)
from reconstruction import reconstructed

reconstructed(
    __file__,
    height=1.368,
    depth=(1.0, 1.1),
    triangles=5282,
    atlas_size=1024,
    atlas_quality=86,
    paint=str(Path(__file__).with_name("paint.py")),
    spine=0.068,
    neck=0.677,
    arm=[[0.63, 0.116], [0.43, 0.247], [0.36, 0.288]],
    leg=[[0.389, 0.092], [0.23, 0.12], [0.076, 0.157]],
    tilt=0.39,
    distant_eye_sides=4,
    eyes=[[0.105, 1.144, 0.056, 0.023]],
    sleeve=[[0.36, 0.179], [0.43, 0.174], [0.51, 0.106], [0.677, 0.192]],
)
