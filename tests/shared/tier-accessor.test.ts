// Tier unification (docs/process/tier-inventory.md, flip F3, decision D0): the simulation has no quality tier; LOW only
// renders less. Views read GameView's quality (LevelViewHost.quality, NpcView/CivilianCrowd constructor). The sim stores
// no tier: SpawnDirector, ChunkResidency (and its snapshot), Npcs and the Outbreak options have no tier field, and no
// sim, level or QA tool reads one.
import { expect, test } from 'vitest';
import { readdirSync, readFileSync } from 'node:fs';
import { SimWorld } from '../../src/sim/root/SimWorld';

function files(dir: string): string[] {
  return readdirSync(dir, { withFileTypes: true }).flatMap(entry =>
    entry.isDirectory() ? files(`${dir}/${entry.name}`) : entry.name.endsWith('.ts') ? [`${dir}/${entry.name}`] : [],
  );
}

test('no code reads or writes a sim quality tier', () => {
  const raw: Record<string, number> = {};
  for (const file of [...files('src'), ...files('tools'), ...files('tests')]) {
    if (file === 'tests/shared/tier-accessor.test.ts') continue;
    const n =
      readFileSync(file, 'utf8').match(/director\??\.(tier|setTier)\b|chunks\??\.setQuality\b|world\.npcs!?\??\.setQuality\b/g)?.length ??
      0;
    if (n) raw[file] = n;
  }
  expect(raw).toEqual({});
});

test('the sim stores no tier field', async () => {
  const world = new SimWorld();
  await world.init();
  try {
    world.loadScenario('horde-arena', 1);
    const director = world.systems.infected!.director as unknown as Record<string, unknown>;
    expect('tier' in director).toBe(false);
    expect('setTier' in director).toBe(false);
    expect('setQuality' in Object.getPrototypeOf(world.systems.npcs ?? {})).toBe(false);
  } finally {
    world.dispose();
  }
  const residency = readFileSync('src/sim/world/ChunkResidency.ts', 'utf8');
  expect(residency).not.toMatch(/\btier\b|QualityTier|setQuality/);
});
