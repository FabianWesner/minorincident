import { writeGeneratedTable } from './write-generated-table';
import { authoredColliders, glbJson, resolveConvention } from './collider-axes';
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
    const json = glbJson(bytes);
    const nodes = json.nodes;
    const raw = nodes.find(n => n.extras?.ss_physics)?.extras?.ss_physics;
    if (!raw) throw new Error('Missing ss_physics in ' + source);
    const physics = typeof raw === 'string' ? JSON.parse(raw) : raw;
    // JSON.stringify writes -0 as 0; canonicalize authored centres before freshness comparisons.
    if (Array.isArray(physics.centerOfMass)) physics.centerOfMass = physics.centerOfMass.map((v: number) => (v === 0 ? 0 : v));
    const boxes = staticCollision[asset.id]?.boxes ?? [];
    // Collider empties resolve their size convention and transforms against the delivered mesh (collider-axes.ts).
    const authored = authoredColliders(json);
    const { warning } = resolveConvention(json);
    if (warning) console.warn(`[physics-metadata] ${asset.id}: ${warning}; check the boxes against the model`);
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
