// Tier unification (docs/process/tier-inventory.md): every sim, level and bot read of the quality tier goes through
// `gameplayTier` / `gameplayTierOf` (src/sim/ai/SpawnDirector.ts), so flip F3 changes one function. The raw
// `director.tier` may only appear where the quality input is stored (writes) or handed on unchanged (Outbreak's
// `tier` option), and in views. A new raw read fails here: route it through the accessor instead.
import { expect, test } from 'vitest';
import { readdirSync, readFileSync } from 'node:fs';

function files(dir: string): string[] {
  return readdirSync(dir, { withFileTypes: true }).flatMap(entry =>
    entry.isDirectory() ? files(`${dir}/${entry.name}`) : entry.name.endsWith('.ts') ? [`${dir}/${entry.name}`] : [],
  );
}

/** Raw `director.tier` occurrences allowed per file (input plumbing only). */
const plumbing: Record<string, number> = {
  'src/sim/ai/SpawnDirector.ts': 1, // gameplayTier itself
  'src/sim/npc/Npcs.ts': 2, // configure / setQuality store the tier
  'src/sim/outbreak/Outbreak.ts': 1, // options.tier store
  'src/sim/outbreak/install.ts': 1, // Outbreak option
  'src/levels/L2/LevelTwoRescue.ts': 1, // Outbreak option
  'src/levels/L3/LevelThreeCollapse.ts': 1, // Outbreak option
  'src/levels/L4/LevelFourWar.ts': 1, // Outbreak option
  'src/levels/L5/LevelFiveAftermath.ts': 1, // Outbreak option
  'src/levels/L6/LevelSixSubway.ts': 1, // Outbreak option
  'src/levels/L7/LevelSevenEncounters.ts': 1, // Outbreak option
  'src/levels/L8/LevelEightZoo.ts': 1, // Outbreak option
  'src/levels/L9/LevelNineDriving.ts': 1, // Outbreak option
};
/** Views and audio read the quality tier directly; QA observers label their receipts with it. */
const viewOrLabel = /^src\/(render|audio)\/|^src\/levels\/L\d+\/views\/|^tools\/qa\/threat\/(l3SharedSeeds|l4-hold)\.ts$/;

test('sim, level and bot code read the quality tier only through gameplayTier', () => {
  const raw: Record<string, number> = {};
  for (const file of [...files('src'), ...files('tools/qa/threat')]) {
    if (viewOrLabel.test(file)) continue;
    const n = readFileSync(file, 'utf8').match(/director\??\.tier\b/g)?.length ?? 0;
    if (n) raw[file] = n;
  }
  expect(raw).toEqual(plumbing);
});
