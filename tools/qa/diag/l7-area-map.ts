/* eslint-disable @typescript-eslint/no-explicit-any -- L7-05 lane diagnostic, not shipped */
/** L7-05: ASCII body-clear map (runner radius) of an area at a tick on the accept complete route, with living infected
 * (r runner, A alpha, other letters by archetype initial) and the courier (@).
 * Usage: node --import tsx/esm tools/qa/diag/l7-area-map.ts low 6300 15 90 20 62 [step] */
import { runLevel } from '../../sim-runner/levels';
import { preset } from '../../../src/sim/progression/Campaign';
import { ThreatObserver, PathProbe } from '../threat/observer';
const [tierArg, tickArg, x0a, x1a, z0a, z1a, stepArg] = process.argv.slice(2);
const tier = (tierArg ?? 'low') as 'low' | 'high', at = Number(tickArg), x0 = Number(x0a), x1 = Number(x1a), z0 = Number(z0a), z1 = Number(z1a), step = Number(stepArg ?? .5);
const campaign = preset('L7-default'); campaign.settings.quality = tier;
await runLevel('L7', 'complete', 1, undefined, 'auto', campaign, undefined, 0, {
  quality: tier, beforeBegin: (world: any) => { new ThreatObserver(world, 'L7'); },
  stopWhen: (w: any) => w.tick > at,
  onTick: (w: any) => {
    if (w.tick !== at) return;
    const p = w.entities.get(1).transform, nav = w.infected.navigation, src = nav.grid(p), body = new PathProbe().bodyGrid(src, .35);
    const from = body.nearestCell(p.x, p.z, .35), reach = from >= 0 ? body.reachableFrom(from) : undefined;
    const actors = w.infected.active.filter((e: any) => e.health.current > 0 && !e.corpse);
    let out = '';
    for (let z = z0; z <= z1; z += step) {
      let row = '';
      for (let x = x0; x <= x1; x += step) {
        const c = body.cell(x, z), hit = (q: any) => Math.abs(x - q.x) < step / 2 && Math.abs(z - q.z) < step / 2;
        const a = actors.find((e: any) => hit(e.transform));
        row += hit(p) ? '@' : a ? (a.archetype === 'infected.alpha' ? 'A' : a.archetype === 'infected.runner' ? 'r' : a.archetype.slice(9, 10).toUpperCase())
          : !w.solids.clear({ x, y: .7, z, yaw: 0 }, .2, 0, false, .02) ? '#' : c < 0 || body.blocked[c] ? '+' : reach?.[c] ? '.' : 'o';
      }
      out += `${z.toFixed(1).padStart(6)} ${row}\n`;
    }
    console.log(`tick ${w.tick} courier ${p.x.toFixed(1)},${p.z.toFixed(1)}; x ${x0}..${x1} step ${step}; # solid, + not body-clear, . reachable from courier, o clear but unreachable`);
    console.log(out);
  },
} as any).catch(() => undefined);
process.exit(0);
