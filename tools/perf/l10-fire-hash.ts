import { loadLevel } from '../sim-runner/levels';
import { preset } from '../../src/sim/progression/Campaign';
import { stateHash } from '../../src/sim/world/stateHash';
const save = preset('L10-default'); save.seed = 1; save.settings.quality = 'high';
const world = await loadLevel('L10', 1, save, 0, { quality: 'high' });
const ff = world.hazards!.fieldFire!;
const cells = ff.cells;
const seeds = [cells[0], cells[Math.floor(cells.length / 2)], cells[cells.length - 1]];
for (const c of seeds) world.hazards!.igniteFlammables({ x: c.x, z: c.z }, 6);
let peak = 0;
for (let i = 0; i < 1500; i++) { world.update(); peak = Math.max(peak, ff.cells.filter(c => c.state === 'burning').length); }
console.log(JSON.stringify({ cells: cells.length, peak, burning: ff.cells.filter(c => c.state === 'burning').length, scorched: ff.cells.filter(c => c.state === 'scorched').length, hash: stateHash(world.getState()), snap: JSON.stringify(ff.snapshot()).length }));
