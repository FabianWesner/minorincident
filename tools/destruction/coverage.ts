import '../../src/levels/install';
import { probe, weapons } from './probe';
import { readFileSync } from 'node:fs';
import { compositions } from '../../src/content/compositions';
import { levelIds } from '../../src/sim/level/level';
import { preparePresetLayouts } from '../../src/sim/level/prepareLevelLayouts';
import { DistrictWorld } from '../../src/sim/world/DistrictWorld';
import { solidObject } from '../../src/data/objectCollision';

for (const level of levelIds) {
  const composition = compositions[level];
  const layouts = composition.districts.map(({ id }) => JSON.parse(readFileSync(`public/assets/layouts/${id}.layout.json`, 'utf8')));
  const world = new DistrictWorld(composition, preparePresetLayouts(level, layouts), 1);
  const solids = world.districts.flatMap(d => {
    const blocking = new Set(d.decay.colliders.filter(c => !c.walkable).map(c => c.id.split('/')[0]));
    return d.decay.placements.filter(p => solidObject(p.assetId) || blocking.has(p.id) || p.destruction);
  });
  const targets = solids.filter(p => p.destruction && !p.destruction.indestructible);
  const counts = weapons.map(() => 0);
  for (const p of solids) {
    const hits = await probe(p.assetId);
    hits.forEach((v, i) => {
      if (v) counts[i]++;
    });
  }
  console.log(level, solids.length, targets.length, ...counts);
  if (process.argv.includes('--assets')) console.log([...new Set(solids.map(p => p.assetId))].sort().join(' '));
}
