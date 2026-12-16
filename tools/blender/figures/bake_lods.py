"""Reproject a matched scan onto the game's triangle budgets with the pipeline Python.

Pass the matched lod0.glb, the pipeline's v2/bake.py and triangle targets for
the surface alone. The regular exporter adds the eyes and joint sections.
"""

import argparse
from pathlib import Path
import subprocess

import fast_simplification
import numpy as np
import trimesh


def leg_scale(points):
    """Increase simplification cost for thin legs below the wing line."""
    height = points[:, 1]
    y = (height - height.min()) / np.ptp(height)
    return 1 + 3 * np.clip((0.55 - y) / 0.20, 0, 1)


def bake_lods(source, baker, targets, preserve_legs=False):
    scan = trimesh.load(source, force="mesh", process=False)
    points, inverse = np.unique(scan.vertices, axis=0, return_inverse=True)
    faces = inverse.ravel()[scan.faces]
    for lod, limit in enumerate(targets):
        if not lod and len(faces) <= limit:
            continue
        working = points.copy()
        if preserve_legs and lod:
            working[:, (0, 2)] *= leg_scale(points)[:, None]
        vertices, triangles = fast_simplification.simplify(
            working, faces, target_count=limit
        )
        if preserve_legs and lod:
            vertices[:, (0, 2)] /= leg_scale(vertices)[:, None]
        reduced = source.with_name(f"lod{lod}.ply")
        trimesh.Trimesh(vertices, triangles, process=False).export(reduced)
        # A reduced near surface must never overwrite the colour-match input.
        output = source.with_name(f"lod{lod}.glb" if lod else "near.glb")
        subprocess.run(
            [
                "blender",
                "-b",
                "-t",
                "4",
                "--python-exit-code",
                "1",
                "-P",
                baker,
                "--",
                source,
                reduced,
                output,
                str(1024 >> lod),
            ],
            check=True,
        )


if __name__ == "__main__":
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("source", type=Path)
    parser.add_argument("baker", type=Path)
    parser.add_argument("targets", type=int, nargs=3)
    parser.add_argument("--preserve-legs", action="store_true")
    args = parser.parse_args()
    bake_lods(args.source, args.baker, args.targets, args.preserve_legs)
