"""After npm run assets:bake-civilians run python tools/assets/portrait_atlas.py --shipped
with numpy, opencv-python, numba, Pillow and xatlas, or pass individual costume ids.
Refresh resident_panels before this step if the original paint changed.
Preserve the original UVs on loose GLBs and fallback bakes. The packed geometry
selects its matching atlas through userData, including on frozen pages.
"""
import gzip
import hashlib
import json
from pathlib import Path
import sys

import cv2
import numpy as np
from numba import njit
from PIL import Image
import xatlas

from resident_panels import filtered, head_detail, infected, landmarks, regions, scan

INDEX = Path("src/assets/civilianBakes.json")
SIZE = 2048
# Their paint already sits on an atlas with a larger share for the face. Only the tint masks are new.
PACKED = {"inf.common-worker", "inf.nurse", "inf.cashier", "inf.firefighter", "inf.butcher", "inf.bbq-dad", "inf.brute", "inf.bathrobe-neighbor", "inf.riot-cop", "inf.armored-football", "inf.suburban-mom", "inf.teen-skater", "inf.college-student", "inf.screamer", "inf.crawler", "inf.hazmat"}


@njit(cache=True)
def rasterize(destination, source, size):
    coords = np.full((size, size, 2), -1, np.float32)
    for i, triangle in enumerate(destination * size - 0.5):
        a, b, c = triangle
        u, v = b - a, c - a
        det = u[0]*v[1] - u[1]*v[0]
        if abs(det) < 1e-6:
            continue
        for y in range(max(0, int(min(a[1],b[1],c[1]))), min(size, int(max(a[1],b[1],c[1]))+1)):
            for x in range(max(0, int(min(a[0],b[0],c[0]))), min(size, int(max(a[0],b[0],c[0]))+1)):
                s = ((x-a[0])*v[1] - (y-a[1])*v[0])/det
                t = (u[0]*(y-a[1]) - u[1]*(x-a[0]))/det
                if min(s,t,1-s-t) >= -1e-5:
                    for k in range(2):
                        coords[y,x,k] = (1-s-t)*source[i,0,k]+s*source[i,1,k]+t*source[i,2,k]
    return coords


def unwrap(vertices, faces):
    pos, inverse = np.unique(vertices, axis=0, return_inverse=True)
    triangles = inverse.reshape(-1)[faces].astype(np.uint32)
    atlas = xatlas.Atlas()
    atlas.add_mesh(pos, triangles)
    charts = xatlas.ChartOptions()
    charts.max_iterations = 2
    charts.max_cost = 7
    pack = xatlas.PackOptions()
    pack.resolution = SIZE
    pack.padding = 12
    atlas.generate(chart_options=charts, pack_options=pack)
    mapping, indices, uv = atlas[0]
    assert np.array_equal(mapping[indices], triangles)
    return uv[indices], atlas.chart_count


def guard_chart_edges(uv, side):
    # The source maps are compressed independently of the face labels.
    # A bilinear footprint at the old chart edge can include the next
    # island. Extend the interior by one source pixel before reprojection.
    inside = (rasterize(uv, uv, side)[:,:,0] >= 0).astype(np.uint8)
    core = cv2.erode(inside, cv2.getStructuringElement(cv2.MORPH_CROSS, (3,3)))
    distance, ids = cv2.distanceTransformWithLabels(1-core, cv2.DIST_L2, 5, labelType=cv2.DIST_LABEL_PIXEL)
    y, x = np.where(core)
    # Keep narrow islands which have no interior of their own.
    return np.where(distance <= 1.5, (y*side+x)[ids-1], np.arange(side*side).reshape(side,side))


def repaint(path, src, dest, panels):
    # Extend the closest actual surface texel across each gutter before mip filtering.
    side = SIZE // panels
    coords = rasterize(dest, src, side)
    outside = (coords[:,:,0] < 0).astype(np.uint8)
    _, ids = cv2.distanceTransformWithLabels(outside, cv2.DIST_L2, 5, labelType=cv2.DIST_LABEL_PIXEL)
    coords = coords[outside == 0][ids - 1]
    raw = Image.open(path).convert("RGB")
    # Regenerate masks on the full surface, before reducing or compressing
    # either panel. A mid-map resident has only 256 rows per expression.
    name = path.name.removesuffix(".lod0.webp")
    config = landmarks(name)
    n = raw.height
    xyz = scan(name, "lod0", config, n)
    if name in ("skin.inf.skater", "skin.mrs-alvarez"):
        raw = Image.fromarray(head_detail(name, np.asarray(raw), xyz))
    mid = Image.open(path.with_suffix(".mid.webp"))
    guard = guard_chart_edges(src, n)
    out = Image.new("RGBA", (SIZE, SIZE))
    if panels == 2:
        turned, eyes = infected(np.asarray(raw)[:,:n].astype(np.float32), xyz, config, sum(map(ord, name)))
    for y in range(panels):
        for x in range(panels):
            pixels = turned if y else np.asarray(raw)[:,x*n:(x+1)*n]
            mask = regions(name, pixels, xyz, config, bool(y))
            if y:
                mask[eyes] = 255
            colour = pixels.reshape(-1,3)[guard]
            rgb = cv2.remap(colour[:,:,:3], coords*len(colour)-.5, None, cv2.INTER_LINEAR, borderMode=cv2.BORDER_REPLICATE)
            # Remove isolated classification speckles while retaining eye
            # emission, freckles and the helmet number stencil.
            alpha = mask.ravel()[guard]
            median = cv2.medianBlur(alpha, 3)
            alpha = np.where((alpha >= 38) & (alpha <= 162), median, alpha)
            labels = cv2.remap(alpha, coords*n-.5, None, cv2.INTER_NEAREST, borderMode=cv2.BORDER_REPLICATE)
            rgb = cv2.bilateralFilter(rgb, 7, 24, 2)
            if config.get("source") == "live-civilian-man-b":
                # Follow the yellow hood around the neck and under the arm.
                # A height cut alone leaves a strip of undyed fleece here.
                r, g, b = rgb.astype(np.float32).transpose(2, 0, 1)
                fleece = (g > b*1.8) & (r > g*1.05) & (r < g*1.8)
                near = cv2.dilate((labels == 60).astype(np.uint8), np.ones((59,59),np.uint8))
                labels[fleece & (near != 0) & (labels != 255)] = 60
            if panels == 2:
                # Regularise the projected contour before the tier reductions.
                labels = cv2.medianBlur(labels, 5)
            tile = Image.fromarray(rgb)
            tile.putalpha(Image.fromarray(labels))
            out.paste(tile, (x*side,y*side))
    for suffix, size in [("",out.size),(".mid",mid.size),(".low",tuple(n//2 for n in mid.size))]:
        file = path.with_suffix(".portrait"+suffix+".webp")
        # A detailed atlas gives up some quality to keep the mid tier within its budget.
        for quality in range(89, 70, -3):
            filtered(out,size).save(file,quality=quality,method=3)
            if suffix != ".mid" or file.stat().st_size <= 150000:
                break


def read(path):
    data = gzip.decompress(path.read_bytes())
    length = int.from_bytes(data[:4],"little")
    header = json.loads(data[4:4+length])
    offset = (length+7)//4*4
    arrays = {}
    for item in header["arrays"]:
        assert "stride" not in item
        arr = np.frombuffer(data,"<u4" if item.get("uint") else "<f4",item["length"],offset)
        arrays[item["name"]] = arr.reshape(-1,item["size"])
        offset += arr.nbytes
    return header, arrays


def write(path, header, arrays):
    for item in header["arrays"]:
        item["length"] = arrays[item["name"]].size
    header["userData"]["portraitAtlas"] = True
    payload = json.dumps(header,separators=(",",":")).encode()
    data = len(payload).to_bytes(4,"little") + payload + bytes(-len(payload)%4)
    packed = gzip.compress(data + b"".join(v.tobytes() for v in arrays.values()),mtime=0)
    target = path.with_name(path.name.rsplit(".",3)[0]+"."+hashlib.sha256(packed).hexdigest()[:16]+".bin.gz")
    target.write_bytes(packed)
    return "/"+str(target.relative_to("public"))


def build(name, files):
    skin = "skin."+name.removeprefix("npc.")
    path = Path("public/assets/models/skinned")/(skin+".lod0.webp")
    if not path.exists():
        return
    with Image.open(path) as source:
        panels = 1 if name.startswith("inf.") else 2
        if source.width != panels * source.height:
            raise ValueError(f"{name} needs {panels} source panels")
    key = name+":lod0"
    charts = None
    for entry in (key,key+":infected"):
        if entry not in files:
            continue
        old = Path("public"+files[entry])
        h, a = read(old)
        if h["userData"].get("portraitAtlas"):
            continue
        faces = a["index"].reshape(-1,3)
        source = a["uv"][faces]
        if charts is None:
            charts, count = (source.copy(), "kept") if name in PACKED else unwrap(a["position"],faces)
            original = source
            repaint(path,source*[panels,1],charts,panels)
            print(name,count,"charts",flush=True)
        assert np.allclose(source,original)
        # Preserve joint, normal and colour discontinuities, splitting only new seams.
        pairs = np.column_stack((faces.ravel(),charts.reshape(-1,2)))
        unique, indices = np.unique(pairs,axis=0,return_inverse=True)
        for k in a.keys()-{"index","poses","binds","grip","uv"}:
            a[k] = a[k][unique[:,0].astype(int)]
        a["uv"] = (unique[:,1:]/[panels,1]).astype("<f4")
        a["index"] = indices.astype("<u4")
        files[entry] = write(old,h,a)
        INDEX.write_text(json.dumps(files,indent=2)+"\n")
        if "/"+str(old.relative_to("public")) not in files.values():
            old.unlink()


if __name__ == "__main__":
    files = json.loads(INDEX.read_text())
    names = sys.argv[1:]
    if names == ["--shipped"]:
        maps = Path("public/assets/models/skinned").glob("skin.*.lod0.portrait.webp")
        ids = [p.name.removeprefix("skin.").removesuffix(".lod0.portrait.webp") for p in sorted(maps)]
        names = [i if i.startswith("inf.") else "npc." + i for i in ids]
    for name in names:
        build(name, files)
