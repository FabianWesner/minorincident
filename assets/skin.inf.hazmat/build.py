"""Fitted landmarks for hazmat."""

from pathlib import Path
import sys

sys.path.insert(
    0, str(Path(__file__).resolve().parents[2] / "tools" / "blender" / "figures")
)
from reconstruction import reconstructed

reconstructed(
    __file__,
    height=1.573,
    triangles=6000,
    spine=0.07,
    neck=0.697,
    arm=[[0.65, 0.194], [0.46, 0.314], [0.4, 0.352]],
    leg=[[0.4, 0.072], [0.23, 0.093], [0.076, 0.151]],
    tilt=0.39,
    eyes=[[0.109, 1.377, 0.056, 0.024]],
    sleeve=[[0.4, 0.23], [0.46, 0.226], [0.54, 0.184], [0.697, 0.27]],
    profile_axis=True,
)
