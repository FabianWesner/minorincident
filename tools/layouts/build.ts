import { districtIds } from '../../src/content/districts/types';
import { levelQaPackages } from '../qa/acceptance/levels/registry';
import { layoutSpec } from '../qa/acceptance/levels/layoutBuild';
import { writePhysicsMetadata } from '../assets/physics-metadata';
import { createHash } from 'node:crypto';
import { existsSync, mkdirSync, readFileSync, readdirSync, writeFileSync } from 'node:fs';
import { spawnSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';
import { resolve } from 'node:path';

const specs = new Map(districtIds.map((id, order) => [id as string, layoutSpec(id, order)]));
for (const qa of levelQaPackages()) for (const spec of qa.layoutBuildSpecs) specs.set(spec.id, spec);
export const districts = [...specs.values()].sort((a, b) => a.order - b.order).map(spec => spec.id);
const files = (path: string): string[] =>
  readdirSync(path, { withFileTypes: true }).flatMap(e =>
    e.isDirectory() ? files(`${path}/${e.name}`) : e.name.endsWith('.py') ? [`${path}/${e.name}`] : [],
  );
/** Only authoring inputs and referenced asset bytes enter this key. TS gameplay never does. */
export function layoutSourceHash(id: string): string {
  if (!districts.includes(id)) throw new Error(`Unknown district: ${id}`);
  const hash = createHash('sha256');
  for (const path of [
    'tools/layouts/layer-ground.ts',
    'tools/layouts/ground-layers.ts',
    'tools/layouts/audit-ground.ts',
    'src/render/GroundLayers.ts',
    'tools/layouts/compress.ts',
  ])
    hash.update(readFileSync(path));
  for (const path of [`layouts/${id}/layout.py`, 'tools/blender/build_layout.py', ...files('tools/blender/sslib').sort()])
    hash.update(path).update(readFileSync(path));
  const spec = specs.get(id)!;
  for (const input of spec.hashInputs) hash.update(typeof input === 'string' ? readFileSync(input) : JSON.stringify(input.value));
  // Literal placement references in this district and the shared authoring library.
  const source =
    readFileSync(`layouts/${id}/layout.py`, 'utf8') +
    readFileSync('tools/blender/sslib/layout.py', 'utf8') +
    spec.dressingFiles.map(file => readFileSync(file, 'utf8')).join('');
  const ids = [...new Set([...source.matchAll(/['"]((?:bld|prop|veh)\.[\w-]+)['"]/g)].map(m => m[1]).concat(spec.extraAssets))].sort();
  const manifest = Object.fromEntries(
    JSON.parse(readFileSync('src/assets/manifest.json', 'utf8')).map((asset: { id: string }) => [asset.id, asset]),
  );
  for (const asset of ids) {
    const path = `assets/${asset}/model.glb`;
    hash
      .update(asset)
      .update(JSON.stringify(manifest[asset]))
      .update(existsSync(path) ? readFileSync(path) : 'placeholder');
  }
  return hash.digest('hex');
}
export function buildLayout(id: string, force = false): { rebuilt: boolean; sourceHash: string } {
  const sourceHash = layoutSourceHash(id),
    cache = `.cache/layouts/${id}.json`;
  const outputs = ['layout.json', 'base.glb', 'w1.glb', 'w2.glb', 'w3.glb', 'w4.glb', 'w5.glb'].map(
    suffix => `public/assets/layouts/${id}.${suffix}`,
  );
  const spec = specs.get(id)!;
  const streamed = spec.terrainCommand !== null;
  if (streamed) outputs.push(`public/assets/layouts/${id}.horizon.glb`, `public/assets/layouts/${id}.chunks/manifest.json`);
  if (!force && existsSync(cache) && JSON.parse(readFileSync(cache, 'utf8')).sourceHash === sourceHash && outputs.every(existsSync))
    return { rebuilt: false, sourceHash };
  for (const file of spec.prepareFiles) {
    mkdirSync(resolve(file.path, '..'), { recursive: true });
    writeFileSync(file.path, JSON.stringify(file.value));
  }
  const result = spawnSync('python3', ['tools/blender/run.py', 'tools/blender/build_layout.py', id], {
    encoding: 'utf8',
    env: { ...process.env, PYTHONHASHSEED: '0' },
  });
  if (result.status !== 0 || !outputs.filter(path => !path.endsWith('horizon.glb') && !path.endsWith('manifest.json')).every(existsSync))
    throw new Error(`${result.error ?? ''}\n${result.stdout}\n${result.stderr}`);
  // Blender exports float32 attributes; meshopt + quantization cuts L1 district GLBs ~4x (load lane).
  const groundOutputs = readdirSync('public/assets/layouts')
    .filter(p => p.startsWith(`${id}.`) && /\.(base|w\d+)\.glb$/.test(p))
    .map(p => `public/assets/layouts/${p}`);
  const layered = spawnSync(process.execPath, ['--import', 'tsx', 'tools/layouts/layer-ground.ts', ...groundOutputs], { encoding: 'utf8' });
  if (layered.status !== 0) throw new Error(`ground layering failed\n${layered.stdout}\n${layered.stderr}`);
  const compressed = spawnSync(process.execPath, ['--import', 'tsx', 'tools/layouts/compress.ts', ...groundOutputs], { encoding: 'utf8' });
  if (compressed.status !== 0) throw new Error(`layout GLB compression failed\n${compressed.stdout}\n${compressed.stderr}`);
  if (streamed) {
    const streamed = spawnSync(process.execPath, ['--import', 'tsx', spec.terrainCommand!, id, ...spec.terrainArgs], {
      encoding: 'utf8',
    });
    if (streamed.status !== 0) throw new Error(`terrain split failed\n${streamed.stdout}\n${streamed.stderr}`);
  }
  mkdirSync('.cache/layouts', { recursive: true });
  writeFileSync(cache, JSON.stringify({ sourceHash }) + '\n');
  return { rebuilt: true, sourceHash };
}
if (process.argv[1] && resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  await writePhysicsMetadata();
  const id = process.argv.slice(2).find(arg => !arg.startsWith('--'));
  for (const district of id && id !== '--changed' ? [id] : districts)
    console.log(district, buildLayout(district, process.argv.includes('--force')));
}
