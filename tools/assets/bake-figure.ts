// Rebake single infected after changing their skin: npx tsx tools/assets/bake-figure.ts inf.alpha-hoodie ...
import { existsSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import manifest from '../../src/assets/manifest.json' with { type: 'json' };
import { animalInfected } from '../../src/data/infected';
import type { AssetDef } from '../../src/assets/types';
import { declareSoles, drawnSoles } from './drawn-contact';
import { skinCrowdBakes } from './skin-crowd-bakes';
import { outfitRigs } from '../../src/render/crowdModels';

const index = 'src/assets/civilianBakes.json';
const files: Record<string, string> = JSON.parse(readFileSync(index, 'utf8'));
for (const id of process.argv.slice(2)) {
  const def = (manifest as AssetDef[]).find(row => row.id === (outfitRigs[id] ?? id) && row.crowdSkin);
  if (!def) throw new Error(`${id} has no crowd bake`);
  let written: Record<string, string>;
  if (outfitRigs[id]) {
    // An outfit borrows the rig as it is, soles included.
    written = await skinCrowdBakes(def, undefined, undefined, id);
  } else {
    // The donor rig can declare another body's shoes. Measure the drawn pair first.
    let soles: number[][] | undefined;
    const probe = await skinCrowdBakes(def, ['lod0'], (_, baked) => (soles = drawnSoles(baked.clip, baked.geometry)));
    for (const lod of [def.glb, ...Object.values(def.lods ?? {})])
      for (const path of [lod, lod.replace('.glb', '.low.glb')]) if (existsSync(path)) declareSoles(path, soles!, !animalInfected.some(row => row.asset === id || id === 'inf.' + row.id.split('.')[1]));
    written = await skinCrowdBakes(def);
    for (const path of Object.values(probe)) if (!Object.values(written).includes(path)) rmSync('public' + path);
  }
  for (const [key, path] of Object.entries(written)) {
    const old = files[key];
    files[key] = path;
    if (old && old !== path && !Object.values(files).includes(old) && existsSync('public' + old)) rmSync('public' + old);
    console.log(key, path);
  }
}
writeFileSync(index, JSON.stringify(files, null, 2) + '\n');
