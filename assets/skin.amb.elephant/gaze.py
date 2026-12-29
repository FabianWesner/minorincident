"""Larger, softer eyes than the infected elephant's: import before anything reads shape.EYE or shape.BALL.

Apart from calm.py because Blender's Python, which runs build.py, has no SciPy."""

import shape

shape.EYE = shape.EYE - 0.012 * shape.GAZE
shape.BALL = 0.104
