"""Name the clothes, hair and skin of the residents that appear more than once, so the game can dress every person differently.

    ~/.venvs/3dpipeline/bin/python tools/assets/wardrobe_labels.py [civilian-man-b ...]     no names: all of them

Run it after painting one of these figures (stage.sh and stage-man.sh do). Each figure's own paint script runs up to its maps and
says which part of the body every texel belongs to; nothing is guessed from colours. Only the label channel (alpha) of the drawn
maps is replaced: their colours keep every byte. Running it twice changes nothing. wardrobe_labels.json beside this file records what
each map got; tests/shared/render/wardrobe-labels.test.ts compares it with the shipped maps and so notices a repaint without this step.
"""

import hashlib
import importlib.util
import io
import json
import os
from pathlib import Path
import struct
import subprocess
import sys

import numpy as np
from PIL import Image
from scipy.ndimage import distance_transform_edt

ROOT = Path(__file__).resolve().parents[2]
RECORD = Path(__file__).with_suffix(".json")
WEB = ROOT / "public/assets/models/skinned"

# Read by src/render/characters/portrait.ts. Each garment owns sixteen labels, one per step of the paint's own brightness,
# so dark and pale cloth both come out in the person's tone with their folds.
BAND = {"top": 16, "trousers": 32, "cap": 48, "hair": 64}
STEPS, DARKEST, STEP = 16, 0.012, 0.375
# Living skin that takes the person's complexion, and what the paint scripts write: fixed skin, everything that keeps its paint.
COMPLEXION, SKIN, KEPT = 88, 122, 126

POLO = {"top": [("shirt", "sleeve", "pocket", "placket", "collar")], "trousers": [("leg", "seat"), ("cuff",)], "hair": [("hair", "lock")]}
DRESS = {"top": [("shirt", "sleeve"), ("collar",)], "trousers": [("skirt",)], "hair": [("hair", "lock", "bun", "under")]}
HOODIE = {"top": [("shirt", "sleeve", "pocket", "hood")], "trousers": [("leg", "seat")], "cap": [("cap", "peak")], "hair": [("hair", "lock", "under", "nape")]}
# His beard keeps its paint: stubble fades into the skin, and another tone would end in a hard dark rim.
BLOUSE = {"top": [("shirt", "sleeve", "collar", "hem"), ("pouch", "flap")], "trousers": [("leg", "pelvis")], "hair": [("hair", "lock", "knot", "under")]}
# Script, its arguments, and the parts of each garment. Parts in one group share one brightness: no step at their seams.
FIGURES = {
    "civilian-adult-f": ("civilian-adult-f/figure.py", [], DRESS),
    "civilian-adult-m": ("civilian-adult-m/paint.py", [], POLO),
    "civilian-man-a": ("civilian-man-a/figure.py", [], POLO),
    "civilian-man-a.aftermath": ("civilian-man-a/figure.py", ["aftermath"], POLO),
    "civilian-man-b": ("civilian-man-b/paint.py", [], HOODIE),
    "civilian-man-b.aftermath": ("civilian-man-b.aftermath/figure.py", [], HOODIE),
    "civilian-woman-a": ("civilian-woman-a/figure.py", [], DRESS),
    "civilian-woman-b": ("civilian-woman-b/figure.py", [], BLOUSE),
    "civilian-woman-b.aftermath": ("civilian-woman-b/figure.py", [], BLOUSE),
    # His school bag takes the tone a cap has on others.
    "civilian-kid": ("civilian-kid/paint.py", [], {"top": [("shirt", "sleeve", "collar")], "trousers": [("shorts", "seat")], "cap": [("bag",), ("flap", "pocket")], "hair": [("hair", "lock")]}),
    "civilian-elderly": ("civilian-elderly/paint.py", [], {"top": [("vest", "armrib", "neckrib")], "trousers": [("leg", "seat")], "cap": [("beret", "nib")], "hair": [("hair", "lock")]}),
    "shelter-survivor.bandaged": ("shelter-survivor.bandaged/paint.py", [], POLO),
    "shelter-survivor.lying": ("shelter-survivor.lying/paint.py", [], POLO),
    "shelter-survivor.sitting": ("shelter-survivor.sitting/figure.py", [], POLO),
}
DONORS = ["civilian-adult-m", "civilian-man-b", "civilian-woman-a", "depot-clerk", "shelter-survivor.lying"]


def light(rgb):
    c = np.clip(rgb, 0, 1)
    return np.where(c < 0.04045, c / 12.92, ((c + 0.055) / 1.055) ** 2.4) @ [0.2126, 0.7152, 0.0722]


def painted(name):
    """Runs the figure's paint script; for each detail level the texels in use, their body part and calm colour."""
    script, argv, _ = FIGURES[name]
    path = ROOT / "assets" / f"skin.{script}"
    sys.path[:0] = [str(path.parent), str(ROOT / "tools/assets")]
    sys.argv = [str(path), *argv]
    os.environ["FIGURE"] = name
    spec = importlib.util.spec_from_file_location("paint" if path.stem == "paint" else "figure", path)
    figure = importlib.util.module_from_spec(spec)
    sys.modules[spec.name] = figure
    spec.loader.exec_module(figure)
    paint = getattr(figure, "paint", figure)
    seen = {}

    def tiers(path, lod, used, where, kind, calm, *_):
        seen[lod] = used, kind, calm

    paint.tiers = tiers
    # The scripts end by saving shapes and reporting file sizes: this run leaves both alone.
    np.savez = lambda *_, **__: None
    (getattr(figure, "main", None) or paint.main)()
    return seen


def named(garments, used, kind, calm):
    """The label map of one detail level at full size, 0 where nothing is dyed."""
    label = np.zeros(len(kind), np.uint8)
    for garment, groups in garments.items():
        for parts in groups:
            rows = np.isin(kind, parts)
            if rows.any():
                label[rows] = BAND[garment] + step_of(np.median(light(calm[rows])))
    full = np.zeros(used.shape, np.uint8)
    full[used] = label
    near = distance_transform_edt(~used, return_distances=False, return_indices=True)
    return full[tuple(near)]


def chunks(data):
    at = 12
    while at + 8 <= len(data):
        size = struct.unpack("<I", data[at + 4 : at + 8])[0]
        yield data[at : at + 4], data[at + 8 : at + 8 + size]
        at += 8 + size + size % 2


def step_of(linear):
    return int(np.clip(round(np.log2(max(linear, 1e-4) / DARKEST) / STEP), 0, STEPS - 1))


def soaked(calm, sick, dye):
    """Turned cloth to dye, and its labels. Blood and raw flesh are redder than the cloth they lie on and stay red; a garment
    whose paint turns red as a whole keeps the person's colour, and only its worst stains show."""
    red = lambda p: (p[:, :, 0] + 6.0) / (p[:, :, 1] + 6.0)
    shift = red(sick) / red(calm)
    put, dye = dye > 0, dye.copy()
    for band in BAND.values():
        rows = (dye >= band) & (dye < band + STEPS)
        if not rows.any():
            continue
        whole = max(1.0, float(np.median(shift[rows])))
        put[rows & (shift > 1.35 * whole) & (red(sick) > 1.5)] = False
        if whole > 1.35:
            dye[rows] = band + step_of(np.median(light(sick[rows][:, :3] / 255)))
    return put, dye


def relabel(path, full):
    data = path.read_bytes()
    image = np.asarray(Image.open(io.BytesIO(data)).convert("RGBA"))
    h, w = image.shape[0] // 2, image.shape[1] // 2
    rows, cols = ((np.arange(n) + 0.5) * size / n for n, size in zip((h, w), full.shape))
    dye = full[rows.astype(int)][:, cols.astype(int)]
    calm, fear, sick = image[:h, :w], image[:h, w:], image[h:, :w]
    new = []
    for panel in (calm, fear, sick):
        old = panel[:, :, 3]
        out = old.copy()
        cloth = (old == KEPT) | (old < 82)
        put, dye_here = dye > 0, dye
        if panel is sick:
            put, dye_here = soaked(calm, sick, dye)
        out[cloth] = np.where(put, dye_here, KEPT)[cloth]
        if panel is not sick:
            out[old == SKIN] = COMPLEXION
        new.append(out)
    alpha = np.vstack([np.hstack(new[:2]), np.hstack([new[2], new[2]])])
    sheet = io.BytesIO()
    Image.fromarray(np.dstack([image[:, :, :3], alpha])).save(sheet, "WEBP", quality=20, method=4)
    names = dict(chunks(sheet.getvalue()))[b"ALPH"]
    body = b"".join(
        tag + struct.pack("<I", len(part)) + part + b"\0" * (len(part) % 2)
        for tag, part in ((tag, names if tag == b"ALPH" else part) for tag, part in chunks(data))
    )
    done = b"RIFF" + struct.pack("<I", len(body) + 4) + b"WEBP" + body
    check = np.asarray(Image.open(io.BytesIO(done)))
    assert (check[:, :, :3] == image[:, :, :3]).all() and (check[:, :, 3] == alpha).all(), path
    path.write_bytes(done)
    worn = {garment: round(float(np.isin(new[0], range(band, band + STEPS)).mean()), 3) for garment, band in BAND.items()}
    return {"labels": hashlib.sha256(names).hexdigest()[:16], **{g: share for g, share in worn.items() if share}}


def run(name):
    maps = {}
    for lod, (used, kind, calm) in painted(name).items():
        full = named(FIGURES[name][2], used, kind, calm)
        for tier in ("mid", "low"):
            maps[f"lod{lod}.{tier}"] = relabel(WEB / f"skin.{name}.lod{lod}.{tier}.webp", full)
    record = json.loads(RECORD.read_text()) if RECORD.exists() else {}
    record[name] = maps
    RECORD.write_text(json.dumps(dict(sorted(record.items())), indent=2) + "\n")


if __name__ == "__main__":
    if sys.argv[1:2] == ["--one"]:
        run(sys.argv[2])
        sys.exit()
    # The build scripts call this for every figure; named people keep the colours they are painted with.
    names = [n for n in sys.argv[1:] if n in FIGURES] or ([] if sys.argv[1:] else list(FIGURES))
    if not names:
        sys.exit(0)
    subprocess.run(["node", "--import", "tsx", "tools/assets/figure-blueprint.mjs", *dict.fromkeys(DONORS + names)], cwd=ROOT, check=True, stdout=subprocess.DEVNULL)
    # Every figure brings modules named paint and sculpt: one process each.
    for name in names:
        done = subprocess.run([sys.executable, __file__, "--one", name], cwd=ROOT, text=True, capture_output=True)
        if done.returncode:
            sys.exit(done.stderr[-3000:])
        print(name, json.loads(RECORD.read_text())[name]["lod0.mid"], flush=True)
