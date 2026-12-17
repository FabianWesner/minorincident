import { districtIds } from '../../src/content/districts/types';
import { levelQaPackages } from '../qa/acceptance/levels/registry';
import { layoutSpec } from '../qa/acceptance/levels/layoutBuild';
import { writePhysicsMetadata } from '../assets/physics-metadata';
import { glbDifference, layoutDifference } from './equivalent';
import { createHash } from 'node:crypto';
import { existsSync, mkdirSync, readFileSync, readdirSync, rmSync, writeFileSync } from 'node:fs';
import { spawnSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';
import { resolve } from 'node:path';

const specs = new Map(districtIds.map((id, order) => [id as string, layoutSpec(id, order)]));
for (const qa of levelQaPackages()) for (const spec of qa.layoutBuildSpecs) specs.set(spec.id, spec);
export const districts = [...specs.values()].sort((a, b) => a.order - b.order).map(spec => spec.id);
const files = (path: string, keep = (name: string) => name.endsWith('.py')): string[] =>
  readdirSync(path, { withFileTypes: true }).flatMap(e =>
    e.isDirectory() ? files(`${path}/${e.name}`, keep) : keep(e.name) ? [`${path}/${e.name}`] : [],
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
    'src/content/districts/canonicalScale.json',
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
    JSON.parse(readFileSync('src/assets/manifest.json', 'utf8')).map((asset: { id: string; sourceGlb?: string }) => [asset.id, asset]),
  );
  // A string such as 'bld.house-' (a prefix test in a dressing file) is not an asset id.
  for (const asset of ids.filter(id => id in manifest)) {
    const path = manifest[asset].sourceGlb ?? `assets/${asset}/model.glb`;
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
/** Every committed output of a district: layout.json, GLBs and terrain chunks. */
function outputFiles(id: string): string[] {
  const root = 'public/assets/layouts';
  return readdirSync(root, { withFileTypes: true })
    .filter(e => e.name.startsWith(`${id}.`))
    .flatMap(e => (e.isDirectory() ? files(`${root}/${e.name}`, () => true) : [`${root}/${e.name}`]))
    .sort();
}
/** One checked-in output that a forced rebuild does not reproduce byte for byte. */
export interface LayoutDrift {
  path: string;
  /** Null: real drift. Otherwise why the bytes differ although the decoded content is the same (tools/layouts/equivalent.ts). */
  equivalent: string | null;
  detail: string;
}
/**
 * Rebuilds a district from its sources and reports every output that differs from the checked-in one, then puts the
 * checked-in outputs back. The committed layout is the truth: a difference means the generator drifted (or an output was
 * hand-edited) and must be fixed at the source. A GLB with the same decoded geometry in another face order or encoding, and a
 * layout.json that differs only in geometryHash, are reported as equivalent (Blender 5.2 primitive face order is not stable
 * across processes; see equivalent.ts), not as drift.
 */
export async function checkLayout(id: string): Promise<LayoutDrift[]> {
  const before = new Map(outputFiles(id).map(path => [path, readFileSync(path)]));
  try {
    buildLayout(id, true);
    const after = outputFiles(id);
    const changed = [...new Set([...before.keys(), ...after])]
      .sort()
      .filter(path => !before.has(path) || !existsSync(path) || !before.get(path)!.equals(readFileSync(path)));
    const drifts: LayoutDrift[] = [];
    for (const path of changed) {
      if (!before.has(path) || !existsSync(path)) {
        drifts.push({ path, equivalent: null, detail: before.has(path) ? 'not rebuilt' : 'new output' });
        continue;
      }
      const committed = before.get(path)!,
        rebuilt = readFileSync(path);
      const detail = path.endsWith('.glb')
        ? await glbDifference(committed, rebuilt)
        : path.endsWith('.layout.json')
          ? layoutDifference(committed, rebuilt)
          : 'bytes differ';
      drifts.push({
        path,
        equivalent: detail === null ? (path.endsWith('.glb') ? 'same decoded geometry' : 'only geometryHash') : null,
        detail: detail ?? '',
      });
    }
    // geometryHash alone is only harmless when every GLB of the district decodes to the same geometry.
    if (drifts.some(d => d.equivalent === null && d.path.endsWith('.glb')))
      for (const d of drifts)
        if (d.path.endsWith('.layout.json') && d.equivalent)
          Object.assign(d, { equivalent: null, detail: 'geometryHash with differing GLB geometry' });
    return drifts;
  } finally {
    for (const path of outputFiles(id)) if (!before.has(path)) rmSync(path);
    for (const [path, bytes] of before) {
      mkdirSync(resolve(path, '..'), { recursive: true });
      writeFileSync(path, bytes);
    }
    rmSync(`.cache/layouts/${id}.json`, { force: true });
  }
}
if (process.argv[1] && resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  await writePhysicsMetadata(process.argv.includes('--check'));
  const id = process.argv.slice(2).find(arg => !arg.startsWith('--'));
  const selected = id && id !== '--changed' ? [id] : districts;
  if (process.argv.includes('--check')) {
    let drifted = 0;
    for (const district of selected) {
      let diffs: LayoutDrift[];
      try {
        diffs = await checkLayout(district);
      } catch (error) {
        diffs = [{ path: 'build failed', equivalent: null, detail: String(error).trim().split('\n').slice(-6).join('\n    ') }];
      }
      const real = diffs.filter(d => d.equivalent === null),
        same = diffs.filter(d => d.equivalent !== null);
      drifted += real.length ? 1 : 0;
      const line = (d: LayoutDrift) => `${d.path}${d.equivalent ? ` (equivalent: ${d.equivalent})` : d.detail ? ` (${d.detail})` : ''}`;
      console.log(
        district,
        real.length
          ? `DRIFT in ${real.length} output(s):\n  ${diffs.map(line).join('\n  ')}`
          : same.length
            ? `reproduces (decoded; ${same.length} output(s) differ only in byte order/encoding):\n  ${same.map(line).join('\n  ')}`
            : 'reproduces',
      );
    }
    process.exitCode = drifted ? 1 : 0;
  } else for (const district of selected) console.log(district, buildLayout(district, process.argv.includes('--force')));
}
