/** Rebake the delivered crowd clips of the named skinned models after a clip or preparation change.
 * Usage: npx tsx tools/assets/rebake-skinned-crowd.ts inf.zebra amb.zebra ... (replaced bake files are removed). */
import { existsSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { skinCrowdBakes } from './skin-crowd-bakes';
import type { AssetDef } from '../../src/assets/types';

const ids = process.argv.slice(2);
const manifest = JSON.parse(readFileSync('src/assets/manifest.json', 'utf8')) as AssetDef[];
const path = 'src/assets/civilianBakes.json',
  bakes = JSON.parse(readFileSync(path, 'utf8')) as Record<string, string>;
for (const id of ids) {
  const def = manifest.find(d => d.id === id);
  if (!def?.crowdSkin) throw new Error(`${id} is not a skinned crowd model`);
  for (const [key, file] of Object.entries(await skinCrowdBakes(def))) {
    const old = bakes[key];
    if (old && old !== file && existsSync(`public${old}`) && !Object.entries(bakes).some(([k, f]) => k !== key && f === old))
      rmSync(`public${old}`);
    bakes[key] = file;
  }
  console.log(`rebaked ${id}`);
}
writeFileSync(path, JSON.stringify(bakes, null, 2) + '\n');
