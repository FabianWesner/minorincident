/* eslint-disable @typescript-eslint/no-explicit-any -- c1-l8 diagnostic, not shipped */
/** c1-l8: follow given infected ids on the accept complete policy: courier-region reachability and view state. Usage: tier from to every ids... */
import { runLevel } from '../../sim-runner/levels';
import { preset } from '../../../src/sim/progression/Campaign';
const [tier, from, to, every] = [process.argv[2] as 'low' | 'high', Number(process.argv[3]), Number(process.argv[4]), Number(process.argv[5])];
const ids = process.argv.slice(6).map(Number);
const campaign = preset('L8-default'); campaign.settings.quality = tier;
await runLevel('L8', 'complete', 1, undefined, 'auto', campaign, undefined, 0, {
  quality: tier, stopWhen: (w: any) => w.tick > to,
  onTick: (w: any) => {
    if (w.tick < from || w.tick % every) return;
    const ai = w.infected, p = w.entities.get(1).transform, grid = ai.navigation.grid(p), reach = grid.reachableFrom(grid.nearestCell(p.x, p.z));
    const zoo = w.missions.l8.state;
    const rows = ids.map(id => {
      const e = w.entities.get(id); if (!e?.infected) return `${id}:-`;
      const cell = grid.nearestCell(e.transform.x, e.transform.z, e.combat?.radius ?? .35);
      return `${id}@${e.transform.x.toFixed(1)},${e.transform.z.toFixed(1)} ${e.infected.state} reach${cell >= 0 ? reach[cell] : 'x'} off${+ai.director.offscreen(e.transform, e.transform.y - .7)} scr${e.infected.scripted ? 1 : 0} hid${e.hidden ? 1 : 0} pend${e.pendingAdmission ? 1 : 0} hp${e.health.current | 0}`;
    });
    console.log(`t${w.tick} sealed${zoo.sealedAt} P${p.x.toFixed(1)},${p.z.toFixed(1)} | ${rows.join(' | ')}`);
  },
} as any).catch(() => undefined);
process.exit(0);
