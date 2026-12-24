"""LOW-tier figure albedos: every manifest `skinAlbedo` map gets a sibling `<name>.low.webp` at a quarter of its width
and height (1/16 of the texels): the LOW crowd budget of main's 512 px atlases (fal-integration 12-16 measured half size at
2.9x main's LOW figure-texture memory on L4).

LOW never downloads or uploads the full maps (src/render/assets/figureAlbedo.ts picks the `.low.webp` path). The
downscale averages in linear light so dark/bright detail (eyes, stripes) keeps its brightness; UVs are relative, so the
same mesh samples the small map unchanged.

  python3 tools/assets/albedo-low.py            # write missing siblings
  python3 tools/assets/albedo-low.py --check    # exit 1 when a sibling is missing or not LOW size
  python3 tools/assets/albedo-low.py --fit [skin id ...]   # bring delivered HIGH maps under the cap (run it last)
"""
import json
import os
import sys

import numpy as np
from PIL import Image

ROOT = os.path.dirname(os.path.dirname(os.path.dirname(os.path.abspath(__file__))))


# Tier suffix -> divisor of width and height. HIGH draws `.mid` (half): the 2048 px LOD0 maps cost 11 MB each with
# mips and the game camera never shows a figure larger than ~200 px (fal-integration 12-16, PROD texture budget).
TIERS = {'mid': 2, 'low': 4}


# Widest HIGH map: figures fill at most ~400 device px at zoom 1.5 on a retina screen, where even half of this looks the
# same; the rest is for close shots. A square atlas holds one body, a wide one the calm, scared and turned panels.
HIGH_WIDTH = 1152
HIGH_SQUARE = 768


def capped(w: int, h: int) -> tuple:
    limit = HIGH_SQUARE if w == h else HIGH_WIDTH
    return (w, h) if w <= limit else (limit, round(h * limit / w / 2) * 2)


def low_size(w: int, h: int, factor: int = 4) -> tuple:
    small = (max(1, w // factor), max(1, h // factor))
    return capped(*small) if factor == TIERS['mid'] else small


def fit(names: list) -> int:
    """Shrink delivered `.mid` maps above the cap. Many are painted by their own tool, so the delivered map is the source.
    Alpha holds labels, which must never blend."""
    saved = 0
    for d in json.load(open(os.path.join(ROOT, 'src/assets/manifest.json'))):
        if names and d['id'] not in names:
            continue
        for rel in (d.get('skinAlbedo') or {}).values():
            for suffix in ('mid', 'portrait.mid'):
                path = os.path.join(ROOT, low_path(rel, suffix))
                if not os.path.exists(path):
                    continue
                im = Image.open(path)
                size = capped(*im.size)
                if size == im.size:
                    continue
                out = im.convert('RGB').resize(size, Image.Resampling.LANCZOS)
                if im.mode == 'RGBA':
                    out.putalpha(im.getchannel('A').resize(size, Image.Resampling.NEAREST))
                out.save(path, 'WEBP', quality=88, method=6)
                saved += (im.width * im.height - size[0] * size[1]) * 16 / 3
                print(os.path.basename(path), im.size, '>', size)
    print(f'{saved / 2**20:.0f} MB of texture memory saved over all figures')
    return 0


def low_path(path: str, suffix: str = 'low') -> str:
    return path[: -len('.webp')] + f'.{suffix}.webp'


def downscale(src: str, dst: str, factor: int) -> None:
    im = Image.open(src)
    mode = im.mode
    im = im.convert('RGBA' if 'A' in mode else 'RGB')
    w, h = im.size
    a = np.asarray(im).astype(np.float32) / 255.0
    channels = [a[..., c] ** 2.2 if c < 3 else a[..., c] for c in range(a.shape[2])]
    size = low_size(w, h, factor)
    small = [np.asarray(Image.fromarray(ch).resize(size, Image.Resampling.BOX)) for ch in channels]
    out = np.stack([ch ** (1 / 2.2) if c < 3 else ch for c, ch in enumerate(small)], axis=2)
    Image.fromarray(np.clip(out * 255 + 0.5, 0, 255).astype(np.uint8)).save(dst, 'WEBP', quality=90, method=6)


def main() -> int:
    if '--fit' in sys.argv:
        return fit([a for a in sys.argv[1:] if a != '--fit'])
    from portrait_regions import native_person
    check = '--check' in sys.argv
    manifest = json.load(open(os.path.join(ROOT, 'src/assets/manifest.json')))
    bakes = json.load(open(os.path.join(ROOT, 'src/assets/civilianBakes.json')))
    residents = {p: d for d in manifest if d['id'].startswith('skin.')
                 and ('npc.' + d['id'][5:] + ':lod0:infected' in bakes or native_person(d['id']))
                 for p in (d.get('skinAlbedo') or {}).values()}
    paths = sorted({p for d in manifest for p in (d.get('skinAlbedo') or {}).values()})
    bad = 0
    for rel in paths:
        src = os.path.join(ROOT, rel)
        w, h = Image.open(src).size
        for suffix, factor in TIERS.items():
            dst = os.path.join(ROOT, low_path(rel, suffix))
            if os.path.exists(dst):
                with Image.open(dst) as sibling:
                    valid = sibling.size == low_size(w, h, factor)
                    if valid and rel in residents:
                        # Plain downscaling loses the entire turned row and eye mask.
                        valid = sibling.mode == 'RGBA'
                        if valid:
                            lo, hi = sibling.getchannel('A').getextrema()
                            valid = lo < 120 if native_person(residents[rel]['id']) else hi > 145
                    if valid:
                        continue
            if check:
                print('missing tier albedo:', low_path(rel, suffix))
                bad += 1
                continue
            if rel in residents:
                from resident_panels import build
                build(residents[rel])
                break
            downscale(src, dst, factor)
            print('wrote', low_path(rel, suffix))
    print(f'{len(paths)} albedo maps, {bad} problems' if check else f'{len(paths)} albedo maps')
    return 1 if bad else 0


if __name__ == '__main__':
    sys.exit(main())
