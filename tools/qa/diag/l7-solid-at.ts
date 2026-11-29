/* eslint-disable @typescript-eslint/no-explicit-any -- L7-05 lane diagnostic, not shipped */
/** L7-05: at a tick on the accept complete route, list the static solids at points for human nav vs infected nav.
 * Usage: node --import tsx/esm tools/qa/diag/l7-solid-at.ts low 7440 323 -29.5,43.5 -29.9,41.6 */
import { runLevel } from '../../sim-runner/levels';
import { preset } from '../../../src/sim/progression/Campaign';
import { ThreatObserver } from '../threat/observer';
const tier = (process.argv[2] ?? 'low') as 'low' | 'high', at = Number(process.argv[3]), id = Number(process.argv[4]);
const points = process.argv.slice(5).map(s => s.split(',').map(Number));
const campaign = preset('L7-default'); campaign.settings.quality = tier;
await runLevel('L7', 'complete', 1, undefined, 'auto', campaign, undefined, 0, {
  quality: tier, beforeBegin: (world: any) => { new ThreatObserver(world, 'L7'); },
  stopWhen: (w: any) => w.tick > at,
  onTick: (w: any) => {
    if (w.tick !== at) return;
    for (const [x, z] of points) {
      const p = { x, y: .83, z, yaw: 0 };
      const boxes = (nav: any) => { const out: any[] = []; nav?.visitSolids(x, z, .55, (b: any, bid: any) => out.push({ bid, x: +b.x.toFixed(2), z: +b.z.toFixed(2), hx: +b.halfX.toFixed(2), hz: +b.halfZ.toFixed(2), y: +b.y.toFixed(2), hy: +b.halfY.toFixed(2), navOnly: !!b.navOnly, fp: b.navFootprint ?? null })); return out; };
      console.log('point', x, z, 'humanClear', w.solids.clear(p, .35, 0, false, .02), 'infClear', w.solids.clear(p, .35, id, false, .02),
        '\n human', JSON.stringify(boxes(w.infected.nav)), '\n infected', JSON.stringify(boxes(w.infected.infectedNav)),
        '\n contacts(id)', JSON.stringify(w.solids.staticContacts(p, .55, id)), 'contacts(0)', JSON.stringify(w.solids.staticContacts(p, .55, 0)));
    }
    for (const [x, z] of points) for (const c of w.solids.staticContacts({ x, y: .83, z, yaw: 0 }, .55, 0)) {
      const m = /^blocker:(\d+)$/.exec(String(c.id)), ent = m ? w.entities.get(Number(m[1])) : undefined;
      console.log('owner', c.id, ent ? JSON.stringify({ id: ent.id, kind: ent.kind, archetype: ent.archetype, at: ent.transform, hidden: ent.hidden, vehicle: !!ent.vehicle, prop: ent.prop ?? null }).slice(0, 600) : 'no entity');
    }
  },
} as any).catch(() => undefined);
process.exit(0);
