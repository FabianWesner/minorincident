"""Build the two game tiers directly from authored colour and scan-space landmarks.
Run with the pipeline Python from the repository root. Full source WebPs stay untouched.
"""

import json
import runpy
import sys
import types
from pathlib import Path
import numpy as np
from PIL import Image
from scipy.ndimage import distance_transform_edt
import trimesh

sys.path.insert(0, "tools/blender/figures")
from expressions import surface_pixels
from portrait_regions import regions, native_person

ARCHIVE = Path.home() / "Workspace/trellis-highs"


def landmarks(name):
    # Evaluate the same figure recipes without starting Blender.
    config = {}
    module = types.ModuleType("reconstruction")
    module.reconstructed = lambda script, **kwargs: config.update(kwargs)
    sys.modules["reconstruction"] = module
    sys.modules.pop("residents", None)
    runpy.run_path(f"assets/{name}/build.py")
    return config


def matched(name, config):
    source = config.get("source", name.removeprefix("skin.inf."))
    return (
        ARCHIVE
        / ("astra-" + source)
        / config.get("input_folder", "")
        / "downstream/fal-trellis-2/matched"
    )


def bare_skin(name, lod, config, size):
    """An authored body says which texels are skin; its tan cloth never turns."""
    path = matched(name, config) / f"{lod}.skin.png"
    if path.exists():
        return np.asarray(Image.open(path).resize((size, size), Image.Resampling.NEAREST)) > 127


def scan(name, lod, config, size):
    folder = matched(name, config)
    path = folder / (
        "near.glb" if lod == "lod0" and config["triangles"] < 5980 else lod + ".glb"
    )
    mesh = trimesh.load(path, force="mesh", process=False)
    pts = mesh.vertices[:, [2, 1, 0]].copy()
    pts[:, 2] *= -1
    pts[:, 1] -= pts[:, 1].min()
    pts /= pts[:, 1].max()
    pts[:, 0] -= config["spine"]
    xyz = np.zeros((size, size, 3), np.float32)
    for r, c, pos in surface_pixels(xyz, pts[mesh.faces], mesh.visual.uv[mesh.faces]):
        xyz[r, c] = pos
    # Bleed into gutters before minification to avoid flesh seams.
    nearest = distance_transform_edt(
        xyz[:, :, 1] == 0, return_distances=False, return_indices=True
    )
    return xyz[tuple(nearest)].transpose(2, 0, 1)


def infected(rgb, xyz, config, seed, bare=None):
    x, y, z = xyz
    chin, brow = config["face_band"]
    h, u = (y - chin) / (brow - chin), abs(z) / 0.075
    face = (x > 0.043) & (u < 1.03) & (h > -0.03) & (h < 1.03)
    if not face.any():
        raise ValueError("missing face")
    r, g, b = rgb.transpose(2, 0, 1)
    skin = (
        (r > g * 1.07)
        & (g > b * 1.04)
        & (r > 80)
        & (
            ((y > chin - 0.035) & (y < brow) & (x > -0.03))
            | ((abs(z) > 0.14) & (y < 0.56))
        )
    )
    if bare is not None:
        skin = bare
    out = rgb * [0.88, 0.84, 0.79]
    noise = np.sin(z * 140 + y * 90 + seed) * np.cos(x * 104 - y * 43)
    light = rgb.mean(-1)
    out[skin] = (light[skin, None] * 0.7 + 34) * [0.84, 1, 0.82]
    # Frayed diagonal rents, dark undercloth, dried blood and satellite flecks.
    rng = np.random.default_rng(seed)
    for side in (-1, 1):
        for centre, height in zip(
            rng.uniform(-0.085, 0.085, 4), [0.37, 0.48, 0.59, 0.65]
        ):
            a = (z - centre) * side
            d = y - height + 0.6 * a
            patch = (x * side > 0.025) & (abs(a) < 0.058) & (abs(d) < 0.065)
            rag = abs(d + 0.005 * noise)
            stain = patch & (rag < 0.029 + 0.014 * noise - abs(a) * 0.33)
            out[stain] = out[stain] * 0.2 + [104, 4, 13]
            out[patch & (rag < 0.007 - abs(a) * 0.115)] = [36, 14, 21]
            out[patch & (abs(d - 0.009) < 0.003) & (abs(a) < 0.025)] = [213, 137, 97]
            for _ in range(10):
                fleck = patch & (
                    (a - rng.uniform(-0.052, 0.052)) ** 2
                    + (d - rng.uniform(-0.06, 0.06)) ** 2
                    < rng.uniform(0.002, 0.009) ** 2
                )
                out[fleck] = [137, 9, 16]
    out[face] = (180 + noise[face, None] * 16 - u[face, None] * 28) * [0.88, 1, 0.82]
    out[face & (abs(z + 0.048 + 0.019 * (h - 0.55)) < 0.003) & (h > 0.34)] = [
        110,
        19,
        24,
    ]
    eye = np.hypot((u - 0.46) / 0.32, (h - 0.615 - 0.22 * (u - 0.46)) / 0.18)
    out[face & (eye < 1.38)] = [81, 49, 53]
    out[face & (eye < 1.09)] = [29, 12, 23]
    out[
        face & (abs(h - 0.79 - 0.34 * (u - 0.46)) < 0.046) & (u < 0.84) & (u > 0.09)
    ] = [39, 21, 24]
    # Height above the middle of the snarl, on a face that has the usual room between nose and chin.
    bite = (h - 0.24 + 0.12 * u * u) * 0.24 / config.get("snarl", 0.24)
    mouth = np.hypot(u / 0.56, bite / 0.24)
    out[
        face & ((mouth < 1.34 + 0.16 * noise) | ((h < 0.2) & (abs(u - 0.42) < 0.09)))
    ] = [148, 7, 21]
    out[face & (mouth < 1)] = [32, 5, 17]
    teeth = (
        (mouth < 0.96)
        & (abs(bite + 0.015) > 0.095 + 0.03 * np.cos(z * 760))
        & (np.cos(z * 760) > -0.86)
    )
    out[face & teeth] = [255, 238, 197]
    out[face & (eye < 0.74)] = [255, 12, 6]
    out[face & (eye < 0.34)] = [255, 142, 67]
    return np.clip(out, 0, 255).astype("uint8"), face & (eye < 0.8)


def filtered(src, size):
    # Alpha stores labels, not transparency. Premultiplying would darken
    # pale hair and let the shirt colour bleed into faces at coarse LODs.
    rgb = src.convert("RGB").resize(size, Image.Resampling.LANCZOS)
    rgb.putalpha(src.getchannel("A").resize(size, Image.Resampling.NEAREST))
    return rgb


def head_detail(name, rgb, xyz):
    """Scan coordinates keep locks and seams continuous across UV cuts."""
    x,y,z = xyz
    out = rgb.astype(np.float32)
    if name == "skin.mrs-alvarez":
        # Lay swept silver locks over the nape, preserving the bun shadow.
        hair = (x < -0.012) & (y > 0.695) & (np.abs(z) < 0.14)
        strand = 180*z + 12*np.sin(9*y) + 35*x
        value = 0.64*out.mean(axis=2).clip(115,210) + 62 + 12*np.cos(strand) + 5*np.sin(strand*3)
        out[hair] = value[hair,None] * [1.01,0.965,0.95]
    elif name == "skin.inf.skater":
        cap = y > 0.894
        seam = 9*np.cos(6*np.arctan2(z,x))
        shade = 0.64*out[:,:,0].clip(85,240) + 50 + seam
        out[cap] = shade[cap,None] * [1,0.255,0.22]
    return np.clip(out,0,255).astype(np.uint8)


def build(row):
    name = row["id"]
    config = landmarks(name)
    for lod, path in row["skinAlbedo"].items():
        image = Image.open(path).convert("RGB")
        w, h = image.size
        xyz = scan(name, lod, config, h)
        if name in ("skin.mrs-alvarez", "skin.inf.skater"):
            image = Image.fromarray(head_detail(name, np.asarray(image), xyz))
        base = np.asarray(image)[:, :h].astype(np.float32)
        if native_person(name):
            painted = image.convert("RGBA")
            painted.putalpha(Image.fromarray(regions(name, base, xyz, config)))
            for tier, factor in [("mid", 2), ("low", 4)]:
                filtered(painted, (w // factor, h // factor)).save(
                    Path(path).with_suffix("." + tier + ".webp"), quality=85, method=6
                )
            continue
        bare = bare_skin(name, lod, config, h)
        officer = name == "skin.police-officer"
        # His eyes and mouth sit low under the cap: the turned face goes over the living one.
        # His farthest body stands without soles, so its head measures a little higher.
        lift = 0.0205 if lod == "lod2" else 0
        band = {"face_band": (0.7452 + lift, 0.8985 + lift), "snarl": 0.15} if officer else {}
        fireman = name == "skin.firefighter-alive"
        if fireman:
            # The turned eyes and mouth go exactly over the painted ones.
            band = {"face_band": (0.769, 0.873)}
        sick, eyes = infected(base, xyz, config | band, sum(map(ord, name)), bare)
        if officer:
            # Cap, badge, peak and fringe cross the face window: only his skin rots.
            gear = (xyz[1] > config["neck"] - 0.03) & (abs(xyz[2]) < 0.14) & ~bare
            sick[gear] = base[gear] * [0.88, 0.84, 0.79]
            # The drawn eye covers the painted one down to here; below it a red rim would show.
            rim = eyes & (xyz[1] < config["neck"] + 0.063 + lift)
            sick[rim & bare] = [29, 12, 23]
            eyes &= bare & ~rim
        if fireman:
            # Helmet, brim, fringe and collar cross the face window: only his skin rots.
            gear = (xyz[1] > config["neck"] - 0.08) & (abs(xyz[2]) < 0.16) & ~bare
            sick[gear] = base[gear] * [0.88, 0.84, 0.79]
            eyes &= bare
        if name == "skin.paramedic":
            # Her fringe hangs through the face window: hair does not rot.
            locks = (xyz[1] > config["face_band"][0]) & (abs(xyz[2]) < 0.09) & ~bare
            sick[locks] = base[locks] * [0.88, 0.84, 0.79]
            eyes &= ~locks
        if name == "skin.helicopter-pilot":
            # His goggle frame, mic boom and padding cross the face window: hard gear does not rot.
            gear = (base.max(axis=2) < 96) & (np.ptp(base, axis=2) < 26)
            sick[gear] = base[gear]
            eyes &= ~gear
        living = image.convert("RGBA")
        masks = [
            regions(name, np.asarray(image)[:, left : left + h], xyz, config)
            for left in range(0, w, h)
        ]
        if bare is not None:
            # Labels read by CivilianMaterial.ts: skin that may turn, cloth that never does.
            masks = [np.where(bare, 122, 126).astype(np.uint8)] * len(masks)
        living.putalpha(Image.fromarray(np.concatenate(masks, axis=1)))
        turned = Image.fromarray(sick)
        mask = regions(name, sick, xyz, config, True)
        if officer or fireman:
            mask = np.where(bare, 82, 126).astype(np.uint8)
        mask[eyes] = 255
        turned.putalpha(Image.fromarray(mask))
        for tier, factor in [("mid", 2), ("low", 4)]:
            panel = (w // factor, h // (2 * factor))
            atlas = Image.new("RGBA", (panel[0], panel[1] * 2))
            for i, src in enumerate([living, turned]):
                # Paired living atlases have U in [0,.5]. Repeat the turned
                # panel so both layouts use identical UVs for every state.
                width = panel[0] // 2 if i and row.get("panicPanel") else panel[0]
                small = filtered(src, (width, panel[1]))
                for left in range(0, panel[0], width):
                    atlas.paste(small, (left, i * panel[1]))
            atlas.save(
                Path(path).with_suffix("." + tier + ".webp"), quality=85, method=6
            )
    print(name, flush=True)


def face_bands(manifest):
    """Rigid head transform and normalised portrait band used by the facial shader."""
    bands = {}
    for row in manifest:
        name = row["id"]
        if not name.startswith("skin.") or not row.get("skinAlbedo"):
            continue
        native = native_person(name)
        model = name[5:] if native else "npc." + name[5:]
        if not any(r["id"] == model for r in manifest):
            continue
        config = landmarks(name)
        if native:
            # Use the same lower face window as portrait_regions for scans
            # whose snarl is already painted into the source texture.
            chin, brow = config["neck"], 0.891
        elif "face_band" in config:
            chin, brow = config["face_band"]
        else:
            continue
        bands[model] = [
            config["height"] * config.get("head_scale", 1),
            config.get("tilt", 0.38),
            round(chin - config["neck"], 5),
            round(brow - chin, 5),
        ]
    lines = [f'  "{key}": {json.dumps(value)}' for key, value in sorted(bands.items())]
    Path("src/render/characters/faceBands.json").write_text("{\n" + ",\n".join(lines) + "\n}\n")


if __name__ == "__main__":
    manifest = json.loads(Path("src/assets/manifest.json").read_text())
    face_bands(manifest)
    if sys.argv[1:] == ["--bands"]:
        sys.exit(0)
    bakes = json.loads(Path("src/assets/civilianBakes.json").read_text())
    for row in manifest:
        name = row["id"]
        if (
            name.startswith("skin.")
            and row.get("skinAlbedo")
            and ("npc." + name[5:] + ":lod0:infected" in bakes or native_person(name))
        ):
            if len(sys.argv) == 1 or name in sys.argv[1:]:
                build(row)
