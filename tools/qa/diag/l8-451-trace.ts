/** L8-06 high: follow one infected (ID) on the canonical complete route (seed 1, L8-default): position, state, path,
 * gorilla-arena phase/armed and the gorilla entry gate per l8GateClosed. Usage: <tier> <id> [from] [to] */
import { runLevel } from '../../sim-runner/levels';
import { preset } from '../../../src/sim/progression/Campaign';
import { l8GateClosed } from '../../../src/levels/L8/data/bosses';
import { PathProbe } from '../threat/observer';
const [tierArg, idArg, fromArg, toArg] = process.argv.slice(2);
const tier = tierArg === 'high' ? 'high' : 'low', id = Number(idArg), from = Number(fromArg ?? 0), to = Number(toArg ?? 1e9);
const campaign = preset('L8-default'); campaign.settings.quality = tier;
let born = 0;
try {
  await runLevel('L8', 'complete', 1, undefined, 'auto', campaign, undefined, 0, { quality: tier, stopWhen: w => w.tick > to, beforeBegin: w => {
    const paths = new PathProbe();
    w.events.on('sim.tick', () => {
      const e = w.entities.get(id);
      if (e && !born) { born = w.tick; console.log('first seen', w.tick, e.archetype, e.transform.x.toFixed(1), e.transform.z.toFixed(1), e.infected?.state); }
      if (!e || w.tick < from || w.tick % 60) return;
      const zoo = w.missions!.l8!, arenas = zoo.state.arenas, g = arenas.find(a => a.id === 'gorilla')!, p = w.entities.get(1)!.transform;
      const ctx = { arenas, sealed: !!zoo.state.sealedAt, followers: zoo.followers().map(f => f.transform) };
      const path = paths.distance(w.infected!.infectedNav, e, p);
      console.log(JSON.stringify({ t: w.tick, x: +e.transform.x.toFixed(1), z: +e.transform.z.toFixed(1), st: e.infected?.state, hp: e.health.current, goal: e.infected?.goal, plen: e.infected?.path.length,
        px: +p.x.toFixed(1), pz: +p.z.toFixed(1), gPhase: g.phase, armed: g.armed, entryClosed: l8GateClosed('gorilla.entry', ctx), zebraExit: l8GateClosed('zebra.exit', ctx),
        path: Number.isFinite(path) ? +path.toFixed(0) : null, pHp: w.entities.get(1)!.health.current | 0 }));
    }, 9);
  } });
} catch (error) { if (!String(error).includes('stopped')) throw error; }
process.exit(0);
