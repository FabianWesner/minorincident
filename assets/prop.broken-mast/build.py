"""Felled utility mast, resting on its porcelain rake. Blender Z up."""
import math
from sslib.street_frontages import run
from sslib.street_fixtures import GREEN, IRON, OAK, STEEL, WHITE


def fallen(s):
    pole_length = 11
    axial = (0, math.pi / 2, 0)
    s.tube("pole", (0, 0, 0.21), 0.21, pole_length, OAK, axial)
    for x in (-5.25, -2.57, 3.78, 4.93):
        s.tube("ferrule", (x, 0, 0.21), 0.243, 0.12, IRON, axial)
    s.box("switchgear", (2.96, 0, 0.55), (0.82, 0.59, 0.46), STEEL)
    s.box("bracket", (4.38, 0, 0.44), (0.2, 2.8, 0.23), OAK)
    for side in (-1, 1):
        s.beam("brace", (3.15, 0, 0.3), (4.38, side * 1.17, 0.41), 0.078, IRON)
        for bank in (0.63, 1.22):
            y = side * bank
            s.tube("bushing", (4.38, y, 0.81), 0.118, 0.61, WHITE)
            s.tube("cap", (4.38, y, 1.11), 0.139, 0.16, IRON)
            if s.lod < 2:
                for h in (0.61, 0.72, 0.83, 0.94):
                    s.tube("disc", (4.38, y, h), 0.164, 0.061, GREEN)
            points = [(4.38, y, 1.09), (3.88, y, 0.89), (3.35, y, 0.35),
                      (2.56, y, 0.054), (-1.5, y * 0.81, 0.05), (-5.3, y, 0.044)]
            for a, b in zip(points, points[1:]):
                s.beam("cable", a, b, 0.062, IRON)


run("prop.broken-mast", __file__, recipe=fallen, physics=False)
