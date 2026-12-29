"""Shared canopy monkey: the scan on the primate rig, its coat, tail and paint from monkey_paint.py."""

from pathlib import Path


def canopy(script, *, infected):
    from reconstruction import reconstructed

    reconstructed(
        script,
        input_folder="infected" if infected else "",
        bitten=infected,
        distant_eye_sides=4,
        paint=str(Path(__file__).with_name("monkey_paint.py")),
        source="live-monkey",
        triangles=6000,
        height=1.18,
        spine=-0.047,
        arm=((0.661, 0.15), (0.51, 0.276), (0.404, 0.382)),
        leg=((0.39, 0.085), (0.215, 0.146), (0.083, 0.167)),
        neck=0.709,
        tilt=0.25,
        sleeve=((0.26, 0.30), (0.45, 0.222), (0.55, 0.14), (0.61, 0.125)),
        eye_sides=12,
        eyes=[(0.372, 0.882, 0.05, 0.0215)] if infected else [],
    )
