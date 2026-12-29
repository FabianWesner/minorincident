"""Last steps on the finished files, plain python: python3 kit/finish.py OUTDIR NAME [--shared-strands] | OUTDIR NAME drop | OUTDIR NAME motion
extras `figure`, the strand sheet, a flat normal map on the lids, and the checks the loader asks for."""
import json, os, sys
from pathlib import Path
sys.path.insert(0, str(Path(__file__).resolve().parents[1])); sys.dont_write_bytecode = True
from kit.glbio import Glb
SHEET = Path(os.environ.get('MI_PIXAR', '/Users/wesner/Workspace/mi-pixar')) / 'shared'


def strands(g, own):
    """hair materials: only the name of the sheet, or the pictures themselves for a loader that does not know it"""
    j = g.j; hair = [m for m in j['materials'] if m['name'].startswith('hair')]
    if not hair: return
    tex = {}
    if own:
        name = hair[0]['extras']['sheet']; j.setdefault('samplers', [dict(magFilter=9729, minFilter=9987)]); j.setdefault('images', []); j.setdefault('textures', []); j['extensionsUsed'] = sorted({*j.get('extensionsUsed', []), 'EXT_texture_webp'})
        for k in ('color', 'orm', 'normal'):
            d = (SHEET / f'{name}_{k}.webp').read_bytes(); g.bin = g.bin + b'\0' * (-len(g.bin) % 4); j['bufferViews'].append(dict(buffer=0, byteOffset=len(g.bin), byteLength=len(d))); g.bin = g.bin + d; j['images'].append(dict(bufferView=len(j['bufferViews']) - 1, mimeType='image/webp', name=f'{name}_{k}'))
            j['textures'].append(dict(sampler=0, extensions=dict(EXT_texture_webp=dict(source=len(j['images']) - 1)))); tex[k] = dict(index=len(j['textures']) - 1)
    for m in hair:
        m['doubleSided'] = True; m['pbrMetallicRoughness'] = {}
        if own: m['pbrMetallicRoughness'] = dict(baseColorTexture=tex['color'], metallicRoughnessTexture=tex['orm']); m['normalTexture'] = tex['normal']; m['occlusionTexture'] = tex['orm']
        if m['name'].startswith('hair_rim'): m['alphaMode'] = 'MASK'


def look(g, near):
    """what a file needs that the pictures no longer show"""
    bad = []; names = [m['name'] for m in g.j['materials']]
    for m, p, n in g.prims():
        a = p['attributes']; need = {'TEXCOORD_0', 'JOINTS_0', 'WEIGHTS_0', 'NORMAL'} | ({'COLOR_0', '_FLOW', '_SWAY'} if n.startswith('hair') else set()) | ({'_PIECE'} if near else set()); lack = need - set(a)
        if lack: bad.append(f'{m["name"]}/{n} lacks {sorted(lack)}')
    if len(names) != len(set(names)): bad.append(f'materials share a name: {names}')
    if near and not {'weaponSocketL', 'weaponSocketR', 'eyeL', 'eyeR'} <= set(g.names()): bad.append('joints are missing')
    return bad


def drop_piece(f):
    """the life rig has read which vertex belongs to which piece; the game does not need it"""
    g = Glb(str(f)); info = g.j['scenes'][0]['extras']['figure']
    if 'area_of' in info: from kit import areas; info['areas'] = areas.put(g, info.pop('area_of'), info['pieces']); print('areas', info['areas'])
    if info.get('fine'): from kit import areas; info['weaves'] = areas.threads(g, info.pop('fine'), info['pieces']); print('weaves', info['weaves'])
    [p['attributes'].pop('_PIECE', None) for _, p, _ in g.prims()]; use = lambda p: [*p['attributes'].values(), p['indices'], *[i for t in p.get('targets', []) for i in t.values()]]; keep = sorted({i for _, p, _ in g.prims() for i in use(p)} | {s['inverseBindMatrices'] for s in g.j['skins']}); new = {i: k for k, i in enumerate(keep)}
    for _, p, _ in g.prims():
        p['attributes'] = {k: new[i] for k, i in p['attributes'].items()}; p['indices'] = new[p['indices']]
        if 'targets' in p: p['targets'] = [{k: new[i] for k, i in t.items()} for t in p['targets']]
    for s in g.j['skins']: s['inverseBindMatrices'] = new[s['inverseBindMatrices']]
    g.j['accessors'] = [g.j['accessors'][i] for i in keep]; from kit import grown, knee_ring, recipe; print('ring of skin at the knee drawn in', *knee_ring.draw_in(g)); v = recipe.load(f.stem).get('grown', 0) if (recipe.FOLDER / f'{f.stem}.json').exists() else 0; print('grown', v if grown.grow(g, v) else 0); g.save(str(f)); print(f'{f.name}: {f.stat().st_size // 1024} KB, joints {len(g.names())}')


def new_motion(out, name):
    """only the motion of the recipe changed: into the finished files, without a build"""
    from kit import recipe
    M = recipe.load(name)['motion']; info = json.loads((out / f'{name}.json').read_text()); info['motion'] = M; (out / f'{name}.json').write_text(json.dumps(info)); g = Glb(str(out / f'{name}.glb')); g.j['scenes'][0]['extras']['figure']['motion'] = M; g.save(str(out / f'{name}.glb')); print(name, M)


def main():
    if 'motion' in sys.argv: return new_motion(Path(sys.argv[1]), sys.argv[2])
    if 'drop' in sys.argv: return drop_piece(Path(sys.argv[1]) / f'{sys.argv[2]}.glb')
    out, name = Path(sys.argv[1]), sys.argv[2]; own = '--shared-strands' not in sys.argv; info = json.loads((out / f'{name}.json').read_text()); bad = []
    from kit import face_finish
    eye = lambda g: [m for m in g.j['materials'] if m['name'].startswith('eye')]; asked = {m['name'] for m in eye(Glb(str(out / f'{name}.glb'))) if m.get('extras', {}).get('highlight')}
    face_finish.finish(str(out / f'{name}.glb')); g = Glb(str(out / f'{name}.glb')); [m['extras'].pop('highlight', None) for m in eye(g) if m['name'] not in asked]; g.save(str(out / f'{name}.glb'))          # the round light only where the face asks for it (`highlight` of its eye)
    for f in (f'{name}.glb', f'{name}.lod1.glb', f'{name}.lod2.glb'):
        if not (out / f).exists(): continue
        g = Glb(str(out / f)); strands(g, own); near = 'lod' not in f; s = g.j['scenes'][0]; s['extras'] = {**s.get('extras', {}), 'figure': info if near else dict(name=name, version=info['version'])}; bad += [f'{f}: {q}' for q in look(g, near)]; g.save(str(out / f))
        T = sum(g.j['accessors'][p['indices']]['count'] // 3 for _, p, _ in g.prims()); D = sum(1 for _ in g.prims()); print(f'{f}: {T} triangles, {D} draws, {(out / f).stat().st_size // 1024} KB', ', '.join(f"{n} {g.j['accessors'][p['indices']]['count'] // 3}" for _, p, n in g.prims()))
    if bad: sys.exit('\n'.join(['NOT USABLE'] + bad))


if __name__ == '__main__': main()
