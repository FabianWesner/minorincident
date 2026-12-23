"""Bind a colour-matched fal export with the regular figure exporter."""

from pathlib import Path
import json
import os
import subprocess
from atelier import CACHE, ROOT, Figure, export


def reconstructed(script, *, detail=None, stumps=None, **config):
    def design(f):
        # A fourth value asks for a torn end with a bone; far bodies keep the plain one.
        f.stumps = {k: v[:3] if lod else v for k, v in (stumps or {}).items()}
        home = Path.home()
        archive = Path(
            os.environ.get("TRELLIS_HIGHS", home / "Workspace/trellis-highs")
        )
        python = os.environ.get(
            "PIPELINE_PYTHON", home / ".venvs/3dpipeline/bin/python"
        )
        mesh = (
            archive
            / ("astra-" + config.get("source", f.id.removeprefix("inf.")))
            / config.get("input_folder", "")
            / f"downstream/fal-trellis-2/matched/lod{lod}.glb"
        )
        if not lod and config["triangles"] < 5980:
            mesh = mesh.with_name("near.glb")
        result = CACHE / (f.id + ".surface.json")
        subprocess.run(
            [
                python,
                Path(__file__).with_name("surface_transfer.py"),
                CACHE / (f.id + ".lod0.json"),
                json.dumps(
                    dict(
                        config,
                        atlas=str(
                            ROOT
                            / "public/assets/models/skinned"
                            / f"skin.{f.id}.lod{lod}.webp"
                        ),
                    )
                ),
                mesh,
                result,
            ],
            check=True,
        )
        surface = json.loads(result.read_text())
        f.corner_uv = surface["uv"]
        f.verts = surface["points"]
        # Coarse reductions can flatten the rear silhouette. Keep depth
        # relative to the spine without moving the soles or bind pivots.
        depth = config.get("profile_scale", 1.0)
        if lod and "depth" in config:
            depth *= config["depth"][lod - 1]
        if depth != 1.0:
            for vertex in f.verts:
                vertex[0] *= depth
        f.faces = surface["faces"]
        f.colors = surface["colors"]
        f.owner = [row[0] for row in surface["indices"]]
        f.roles = surface["roles"]
        if detail:
            detail(f, lod)
        for eye in config["eyes"]:
            x, y, z, r = eye
            # A scan with a turned face has one eye further forward.
            ahead, above = config.get("eye_turn", (0, 0))
            for sign in (-1, 1):
                f.oval(
                    "head",
                    "ff2417",
                    (x + sign * ahead, y + sign * above, config.get("eye_center", 0) + sign * z),
                    # An almond is flat and wide, its outer corner raised.
                    (r * 0.75, r * 0.64, r * 1.22) if config.get("eye_slant") else (r * 0.75, r, r),
                    rotation=(-sign * config.get("eye_slant", 0), 0, 0),
                    role=2,
                    sides=config.get("distant_eye_sides", 6) if lod else 6,
                )

        def weights():
            for i, (indices, values) in enumerate(
                zip(surface["indices"], surface["weights"])
            ):
                for index, value in zip(indices, values):
                    if value:
                        yield i, index, value
            for i in range(len(surface["indices"]), len(f.owner)):
                yield i, f.owner[i], 1

        f.influences = weights

    lod = 0
    export(script, design)
    folder = Path(script).parent
    name = folder.name.removeprefix("skin.")
    for lod in (1, 2):
        body = Figure(CACHE / (name + ".lod0.json"))
        design(body)
        body.export(folder / f"model.lod{lod}.glb")
