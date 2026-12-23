"""Reuse authored pedestrian meshes in self-contained figurebench packs.

This experimental backend consumes the production bake, preserving its rig,
expressions, cuts, stumps, burn flags and all LODs. It never uses scan geometry.
"""
import argparse
import base64
import gzip
import io
import json
from pathlib import Path
import struct
import numpy as np
from PIL import Image

ROOT = Path(__file__).resolve().parents[4]
BUDGET = (6500, 600, 300)


def read_pack(path):
    text = path.read_text()
    return json.loads(text[text.index(',') + 1:-2])


def decode(payload):
    raw = gzip.decompress(base64.b64decode(payload))
    n = struct.unpack_from('<I', raw)[0]
    h = json.loads(raw[4:4+n])
    offset = 4 + (n + 3) // 4 * 4
    arrays = {}
    for row in h['arrays']:
        length = row['length'] * 4
        arrays[row['name']] = np.frombuffer(raw, '<u4' if row.get('uint') else '<f4', row['length'], offset).copy().reshape(-1, row['size'])
        offset += length
    return h, arrays


def encode(h, arrays):
    for row in h['arrays']:
        row['length'] = arrays[row['name']].size
    head = json.dumps(h, separators=(',', ':')).encode()
    raw = struct.pack('<I', len(head)) + head + bytes((-len(head)) % 4)
    raw += b''.join(arrays[row['name']].astype('<u4' if row.get('uint') else '<f4').tobytes() for row in h['arrays'])
    return base64.b64encode(gzip.compress(raw, mtime=0)).decode()


def palette(payload, changes):
    if not changes:
        return payload
    image = Image.open(io.BytesIO(base64.b64decode(payload))).convert('RGBA')
    p = np.array(image)
    # Alpha values are semantic region IDs. Never blend or recolor these.
    for rule in changes:
        mask = np.isin(p[:, :, 3], rule['labels'])
        gain = np.array(rule['gain'])
        p[:, :, :3][mask] = np.clip(p[:, :, :3][mask] * gain, 0, 255).astype('uint8')
    for quality in (68, 54, 40, 28):
        stream = io.BytesIO()
        Image.fromarray(p).save(stream, format='WEBP', quality=quality, method=6, exact=True)
        if len(stream.getvalue()) <= 150 * 1024:
            return base64.b64encode(stream.getvalue()).decode()
    raise ValueError('mid map exceeds 150 KB')


def reduce_hair(data, head, budget):
    """Reduce only rigid hair; keep facial topology, wounds and all body slots."""
    import fast_simplification
    from scipy.spatial import cKDTree
    index = data['index'].reshape(-1, 3)
    flags = data['_parts']
    hair = np.all((flags[index, 0] == head) & (flags[index, 1] == -7), axis=1)
    if hair.sum() <= budget:
        return
    used, remap = np.unique(index[hair], return_inverse=True)
    vertices, faces = fast_simplification.simplify(data['position'][used].astype(float), remap.reshape(-1, 3).astype('int32'), target_count=int(budget))
    nearest = used[cKDTree(data['position'][used]).query(vertices)[1]]
    smooth = np.zeros_like(vertices)
    triangles = vertices[faces]
    cross = np.cross(triangles[:, 1] - triangles[:, 0], triangles[:, 2] - triangles[:, 0])
    for corner in range(3):
        np.add.at(smooth, faces[:, corner], cross)
    smooth /= np.maximum(np.linalg.norm(smooth, axis=1, keepdims=True), 1e-8)
    offset = len(data['position'])
    for attr in list(data):
        if attr in ('index', 'binds', 'poses', 'grip'):
            continue
        values = data[attr][nearest].copy()
        if attr in ('position', '_gripPosition'):
            values = vertices
        if attr == 'normal':
            values = smooth
        data[attr] = np.concatenate([data[attr], values])
    data['index'] = np.concatenate([index[~hair].ravel(), faces.ravel() + offset]).astype('<u4').reshape(-1, 1)


def replace_slot(h, a, donor_h, donor, slot):
    """Transfer an existing semantic mesh slot through its named bind frame."""
    name = slot['joint']
    j, dj = h['clip']['parts'].index(name), donor_h['clip']['parts'].index(name)
    def selected(data, joint):
        flags = data['_parts']
        mask = flags[:, 0] == joint
        if 'roles' in slot:
            mask &= np.isin(flags[:, 1], slot['roles'])
        return np.all(mask[data['index'].reshape(-1, 3)], axis=1)
    keep = a['index'].reshape(-1, 3)[~selected(a, j)].ravel()
    take = donor['index'].reshape(-1, 3)[selected(donor, dj)].ravel()
    old_count = len(a['position'])
    used, remap = np.unique(take, return_inverse=True)
    db = donor['binds'][dj].reshape(4, 4).T
    b = a['binds'][j].reshape(4, 4).T
    transform = np.linalg.inv(b) @ db
    for row in h['arrays']:
        attr = row['name']
        if attr in ('index', 'binds', 'poses', 'grip'):
            continue
        values = donor[attr][used].copy()
        if attr in ('position', '_gripPosition'):
            values = (np.c_[values, np.ones(len(values))] @ transform.T)[:, :3]
        if attr == 'normal':
            values = values @ np.linalg.inv(transform[:3, :3])
            values /= np.maximum(np.linalg.norm(values, axis=1, keepdims=True), 1e-8)
        if attr == '_parts':
            values[:, 0] = j
        if attr == 'uv':
            # Two donor maps share a single texture and retain every alpha ID.
            a[attr][:, 0] *= 0.5
            values[:, 0] = values[:, 0] * 0.5 + 0.25
        a[attr] = np.concatenate([a[attr], values])
    a['index'] = np.concatenate([keep, remap + old_count]).astype('<u4').reshape(-1, 1)


def join_maps(left, right):
    images = [Image.open(io.BytesIO(base64.b64decode(x))).convert('RGBA') for x in (left, right)]
    height = min(i.height for i in images)
    width = max(i.width for i in images)
    sheet = Image.new('RGBA', (width, height))
    # The shader adds 0.5 for panic: pack donors *inside* each face panel.
    for panel in range(2):
        for i, image in enumerate(images):
            crop = image.crop((panel * image.width // 2, 0, (panel + 1) * image.width // 2, image.height))
            sheet.paste(crop.resize((width // 4, height), Image.Resampling.NEAREST), (panel * width // 2 + i * width // 4, 0))
    stream = io.BytesIO()
    sheet.save(stream, format='WEBP', quality=48, method=6, exact=True)
    return base64.b64encode(stream.getvalue()).decode()


def build(config, source, output):
    if len(config.get('slots', [])) > 1:
        raise ValueError('Experimental atlas supports one replacement slot')
    parts = read_pack(source / (config['base'] + '.js'))
    report = []
    for lod in range(3):
        h, a = decode(parts[lod * 3])
        for slot in config.get('slots', []):
            donor_parts = read_pack(source / (slot['base'] + '.js'))
            donor_h, donor = decode(donor_parts[lod * 3])
            if slot.get('fitHairBudget'):
                joint = h['clip']['parts'].index(slot['joint'])
                dj = donor_h['clip']['parts'].index(slot['joint'])
                old = a['index'].reshape(-1, 3)
                base_body = np.count_nonzero(~np.all(a['_parts'][old, 0] == joint, axis=1))
                di = donor['index'].reshape(-1, 3)
                face = np.count_nonzero(np.all(donor['_parts'][di, 0] == dj, axis=1) & ~np.all(donor['_parts'][di, 1] == -7, axis=1))
                reduce_hair(donor, dj, BUDGET[lod] - base_body - face)
            replace_slot(h, a, donor_h, donor, slot)
            parts[lod * 3 + 1] = join_maps(parts[lod * 3 + 1], donor_parts[lod * 3 + 1])
        # Proportion adjustments operate in each joint's local frame, preserving
        # bind matrices and clip timings. Every alternate position gets the same map.
        for rule in config.get('proportions', []):
            if len(rule['scale']) != 3 or min(rule['scale']) <= 0:
                raise ValueError('Proportion scale must contain three positive values')
            joints = [h['clip']['parts'].index(n) for n in rule['joints']]
            for joint in joints:
                bind = a['binds'][joint].reshape(4, 4).T
                inverse = np.linalg.inv(bind)
                mask = a['_parts'][:, 0] == joint
                for attr in ('position', '_gripPosition'):
                    p = a[attr][mask]
                    local = np.c_[p, np.ones(len(p))] @ bind.T
                    local[:, :3] *= rule['scale']
                    a[attr][mask] = (local @ inverse.T)[:, :3]
                n = a['normal'][mask] / np.array(rule['scale'])
                a['normal'][mask] = n / np.maximum(np.linalg.norm(n, axis=1, keepdims=True), 1e-8)
        used, remap = np.unique(a['index'], return_inverse=True)
        for row in h['arrays']:
            if row['name'] not in ('index', 'binds', 'poses', 'grip'):
                a[row['name']] = a[row['name']][used]
        a['index'] = remap.astype('<u4').reshape(-1, 1)
        if config.get('faceModel'):
            extras = json.loads(base64.b64decode(parts[lod * 3 + 2]))
            extras['figureKitFaceModel'] = config['faceModel']
            parts[lod * 3 + 2] = base64.b64encode(json.dumps(extras).encode()).decode()
        triangles = a['index'].size // 3
        assert triangles <= BUDGET[lod], (lod, triangles)
        assert np.isfinite(a['position']).all()
        assert set(np.unique(a['_parts'][:, 0])).issubset(range(len(h['clip']['parts'])))
        parts[lod * 3] = encode(h, a)
        parts[lod * 3 + 1] = palette(parts[lod * 3 + 1], config.get('palette', []))
        size = len(base64.b64decode(parts[lod * 3 + 1]))
        assert size <= 150 * 1024
        report.append({'lod': lod, 'triangles': triangles, 'mid_bytes': size, 'joints': len(h['clip']['parts']), 'frames': h['clip']['frames']})
    output.mkdir(parents=True, exist_ok=True)
    (output / (config['id'] + '.js')).write_text('window.figureData(' + json.dumps(config['id']) + ',' + json.dumps(parts, separators=(',', ':')) + ');')
    (output / (config['id'] + '.metrics.json')).write_text(json.dumps(report, indent=2) + '\n')
    return report


if __name__ == '__main__':
    p = argparse.ArgumentParser(description=__doc__)
    p.add_argument('config', type=Path)
    p.add_argument('--source', type=Path, default=ROOT / 'tools/figurebench/dist')
    p.add_argument('--out', type=Path, required=True)
    args = p.parse_args()
    print(json.dumps(build(json.loads(args.config.read_text()), args.source, args.out), indent=2))
