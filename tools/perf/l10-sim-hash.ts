/** Native L10 seed-1 state hash after N ticks (idle and bot-driven) plus load time: proof that deferred sim work is gameplay-identical.
 * Usage: node --import tsx tools/perf/l10-sim-hash.ts [ticks=600] [tier=high] */
import { loadLevel, runLevel } from '../sim-runner/levels';
import { preset } from '../../src/sim/progression/Campaign';
import { stateHash } from '../../src/sim/world/stateHash';
const ticks = Number(process.argv[2] ?? 600), tier = (process.argv[3] ?? 'high') as 'low' | 'high';
const save = preset('L10-default'); save.seed = 1; save.settings.quality = tier;
const t0 = performance.now();
const world = await loadLevel('L10', 1, save, 0, { quality: tier });
const loadMs = performance.now() - t0;
for (let i = 0; i < ticks; i++) world.update();
const idle = stateHash(world.getState());
const save2 = preset('L10-default'); save2.seed = 1; save2.settings.quality = tier;
let botHash = '';
try { await runLevel('L10', 'complete', 1, undefined, 'auto', save2, undefined, 0, { quality: tier, stopWhen: w => { if (w.tick < ticks) return false; botHash = `${w.tick}:${stateHash(w.getState())}`; return true; } }); } catch (e) { if (!String(e).includes('LevelRunStopped')) throw e; }
console.log(JSON.stringify({ tier, ticks, loadMs: Math.round(loadMs), idle, botHash }));
