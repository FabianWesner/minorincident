import { writeGeneratedTable } from './write-generated-table';
import { createHash } from 'node:crypto';
import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import sources from '../../assets/collision/catalogue.json' with { type: 'json' };
import manifest from '../../src/assets/manifest.json' with { type: 'json' };
import { staticCollision } from '../../src/content/assets/staticCollision';
import type { PhysicsAsset } from '../../src/data/pushableProps';

/** Bake GLB extras at layout build time so Node and browser use identical authored data. */
export function physicsMetadata(): Record<string, PhysicsAsset> {
  const result: Record<string, PhysicsAsset> = {};
  for (const [id, source] of Object.entries(sources.physics)) {
    const asset = manifest.find(entry => entry.id === id);
    if (!asset) throw new Error('Missing physics asset ' + id);
    const bytes = readFileSync(source);
    const json = JSON.parse(bytes.subarray(20, 20 + bytes.readUInt32LE(12)).toString());
    const nodes = json.nodes as { name?: string; translation?: number[]; extras?: Record<string, unknown> }[];
    const raw = nodes.find(n => n.extras?.ss_physics)?.extras?.ss_physics;
    if (!raw) throw new Error('Missing ss_physics in ' + source);
    const physics = typeof raw === 'string' ? JSON.parse(raw) : raw;
    // JSON.stringify writes -0 as 0; canonicalize authored centres before freshness comparisons.
    if (Array.isArray(physics.centerOfMass)) physics.centerOfMass = physics.centerOfMass.map((v: number) => (v === 0 ? 0 : v));
    const boxes = staticCollision[asset.id]?.boxes ?? [];
    // Older collider extras use Blender XYZ sizes, newer ones game XYZ. Resolve that export
    // convention against delivered geometry; translations are always GLTF Y-up.
    const authored = nodes
      .filter(n => n.name?.startsWith('col:') && Array.isArray(n.extras?.size))
      .map(n => {
        const size = n.extras!.size as number[],
          p = n.translation ?? [0, 0, 0];
        const geometry = boxes.length
          ? [0, 1, 2].map(a => Math.max(...boxes.map(b => b.max[a])) - Math.min(...boxes.map(b => b.min[a])))
          : [asset.dimensions.x, asset.dimensions.y, asset.dimensions.z];
        const score = (s: number[]) => s.reduce((sum, v, a) => sum + Math.abs(Math.log(v / Math.max(0.01, geometry[a]))), 0);
        const swapped = [size[0], size[2], size[1]],
          s = n.extras!.space === 'gltf' ? size : score(swapped) < score(size) ? swapped : size;
        return { min: p.map((v, a) => v - s[a] / 2), max: p.map((v, a) => v + s[a] / 2) };
      });
    result[asset.id] = {
      ...physics,
      boxes: authored.length ? authored : boxes,
      source,
      hash: createHash('sha256').update(bytes).digest('hex'),
    };
  }
  return result;
}
export async function writePhysicsMetadata(check = false): Promise<void> {
  await writeGeneratedTable(
    'src/data/physicsAssets.ts',
    '// Generated from collision catalogue GLB ss_physics by tools/assets/physics-metadata.ts.',
    "import type { PhysicsAsset } from './pushableProps';",
    'Record<string, PhysicsAsset>',
    'export default',
    physicsMetadata(),
    false,
    check,
  );
}
if (process.argv[1] && resolve(process.argv[1]) === fileURLToPath(import.meta.url))
  await writePhysicsMetadata(process.argv.includes('--check'));
