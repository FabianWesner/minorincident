"""Shared scan landmarks for residents and their campaign outfits."""

from reconstruction import reconstructed


def civilian_man_a(script, **outfit):
    reconstructed(
        script,
        source="live-civilian-man-a",
        triangles=6000,
        height=1.48,
        spine=-0.008,
        neck=0.738,
        expressions=True,
        face_band=(0.745, 0.88),
        arm=[(0.675, 0.122), (0.56, 0.172), (0.47, 0.22)],
        leg=[(0.405, 0.068), (0.260, 0.096), (0.082, 0.119)],
        tilt=0.5,
        eyes=[],
        sleeve=[(0.37, 0.154), (0.48, 0.154), (0.6, 0.104), (0.69, 0.095), (0.75, 0.219)],
        **outfit,
    )


def civilian_woman_a(script, **outfit):
    reconstructed(
        script,
        source="live-civilian-woman-a",
        triangles=6000,
        height=1.48,
        spine=-0.008,
        neck=0.726,
        expressions=True,
        face_band=(0.73, 0.88),
        arm=[(0.675, 0.097), (0.56, 0.142), (0.47, 0.187)],
        leg=[(0.405, 0.068), (0.260, 0.096), (0.082, 0.085)],
        tilt=0.5,
        eyes=[],
        sleeve=[(0.37, 0.166), (0.48, 0.144), (0.6, 0.097), (0.69, 0.095), (0.75, 0.219)],
        **outfit,
    )


def civilian_elderly(script, **outfit):
    reconstructed(
        script,
        source="live-civilian-elderly",
        triangles=6000,
        height=1.48,
        spine=-0.008,
        neck=0.72,
        features=("moustache",),
        expressions=True,
        face_band=(0.752, 0.891),
        arm=[(0.666, 0.138), (0.55, 0.192), (0.46, 0.244)],
        leg=[(0.405, 0.068), (0.260, 0.096), (0.082, 0.119)],
        tilt=0.5,
        eyes=[],
        sleeve=[(0.37, 0.154), (0.48, 0.154), (0.6, 0.117), (0.69, 0.095), (0.75, 0.219)],
        **outfit,
    )


def paramedic(script, **outfit):
    reconstructed(
        script,
        source="live-paramedic",
        triangles=6000,
        height=1.48,
        spine=-0.008,
        neck=0.765,
        expressions=True,
        face_band=(0.776, 0.88),
        arm=[(0.713, 0.106), (0.607, 0.154), (0.505, 0.204)],
        leg=[(0.411, 0.068), (0.260, 0.096), (0.082, 0.119)],
        tilt=0.44,
        eyes=[],
        sleeve=[(0.37, 0.154), (0.48, 0.154), (0.6, 0.11), (0.69, 0.139), (0.75, 0.219)],
        **outfit,
    )


def civilian_man_b(script, **outfit):
    reconstructed(
        script,
        source="live-civilian-man-b",
        triangles=6000,
        height=1.48,
        spine=-0.008,
        neck=0.735,
        features=("beard",),
        expressions=True,
        face_band=(0.745, 0.88),
        arm=[(0.675, 0.122), (0.58, 0.165), (0.505, 0.217)],
        leg=[(0.405, 0.068), (0.260, 0.096), (0.082, 0.119)],
        tilt=0.5,
        eyes=[],
        sleeve=[(0.37, 0.154), (0.48, 0.154), (0.6, 0.117), (0.69, 0.095), (0.75, 0.219)],
        **outfit,
    )


def civilian_woman_b(script, **outfit):
    reconstructed(
        script,
        source="live-civilian-woman-b",
        triangles=6000,
        height=1.48,
        spine=-0.008,
        neck=0.72,
        features=("glasses",),
        expressions=True,
        face_band=(0.73, 0.88),
        arm=[(0.662, 0.115), (0.555, 0.148), (0.47, 0.187)],
        leg=[(0.405, 0.068), (0.260, 0.096), (0.082, 0.098)],
        tilt=0.41,
        eyes=[],
        sleeve=[(0.37, 0.166), (0.48, 0.114), (0.6, 0.082), (0.69, 0.095), (0.75, 0.219)],
        **outfit,
    )
