import { readFileSync, writeFileSync } from 'node:fs';
import manifest from '../../src/assets/manifest.json' with { type: 'json' };
import { coreCivilianModels } from '../../src/data/npcs';
import '../../src/levels/install';
import { levelPackages } from '../../src/sim/level/levelRegistry';
import { levelConfig } from '../../src/presentation/levelPresentation';
import { skinCrowdBakes } from './skin-crowd-bakes';
import type { AssetDef } from '../../src/assets/types';

// Run after changing figure sources, palette, clips or preparation code.
// The companion uses its hero rig instead of crowd bakes.
// Pass figure ids to rebake only those: a full bake drops the portrait charts of every other figure.
const lod2Only = process.argv.includes('--lod2');
const only = process.argv.slice(2).filter(arg => !arg.startsWith('--'));
const files: Record<string, string> = lod2Only || only.length ? JSON.parse(readFileSync('src/assets/civilianBakes.json', 'utf8')) : {};
const castModels = levelPackages().flatMap(pkg => {
  const models = levelConfig(pkg).crowd.civilianModels;
  return Array.isArray(models) ? models : [];
});
for (const id of [...new Set([...coreCivilianModels, ...castModels])]) {
  if (!manifest.find(def => def.id === id)?.crowdSkin) throw new Error(`${id} must use the v2 crowd contract`);
}
for (const def of manifest.filter(def => def.id !== 'char.corgi' && def.crowdSkin && (!only.length || only.includes(def.id))).sort((a, b) => a.id.localeCompare(b.id))) {
  Object.assign(files, await skinCrowdBakes(def as AssetDef, lod2Only ? ['lod2'] : undefined));
}
writeFileSync('src/assets/civilianBakes.json', JSON.stringify(files, null, 2) + '\n');
console.log(`${Object.keys(files).length} skinned crowd bakes`);
