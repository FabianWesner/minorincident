/* eslint-disable @typescript-eslint/no-explicit-any -- one-off diagnostic script (r26-l8follow), not shipped */
// Usage: node --import tsx/esm tools/qa/acceptance/levels/L8/l8carrier.ts [seed] [quiet]
// Per boss arena: seconds between the courier standing inside the arena trigger geometry (entry < 12 m, or inside 0.75 R)
// and the arena starting (phase >= 1) = "dead time". Prints one RESULT line.
import { loadLevel } from '../../../../sim-runner/load';
import { followFrustum } from '../L3/runner';
import { LevelEightBot } from '../../../../../src/levels/L8/debug/LevelEightBot';
import { preset } from '../../../../../src/sim/progression/Campaign';
import { l8Route, inRect } from '../../../../../src/levels/L8/data/bosses';
const seed = Number(process.argv[2] ?? 1),
  quiet = process.argv[3] === 'quiet';
const campaign: any = preset('L8-default' as any);
campaign.seed = seed;
campaign.settings.quality = 'low';
const w: any = await loadLevel('L8', seed, campaign, 0, { quality: 'low' } as any);
const bot: any = new LevelEightBot(w, 'complete');
const zoo = w.missions.controller.level,
  player = w.entities.get(1);
const aliveAtStart: Record<string, number> = {};
const near: Record<string, number> = {},
  start: Record<string, number> = {};
for (let i = 0; i < 1300 * 60 && !bot.finished; i++) {
  followFrustum(w);
  w.applyInput(bot.sample(), 'keyboard');
  w.update();
  for (const a of zoo.state.arenas) {
    // r33-l8route: the courier inside the enclosure zone (the engage trigger), not near an entry point he passes during the calm tour.
    if (a.phase === 0 && near[a.id] === undefined && inRect(player.transform, l8Route.find(r => r.id === a.id)!.zone)) near[a.id] = w.tick;
    if (a.phase >= 1 && start[a.id] === undefined) {
      start[a.id] = w.tick;
      aliveAtStart[a.id] = a.ids.filter((id: number) => (w.entities.get(id)?.health.current ?? 0) > 0).length;
    }
  }
  if (!quiet && i % (10 * 60) === 0) {
    const za = zoo.state.arenas[1],
      c = w.entities.get(za.carrier);
    if (za.phase === 0)
      console.log(
        'Z',
        (i / 60) | 0,
        'player',
        player.transform.x | 0,
        player.transform.z | 0,
        'carrier',
        za.carrier,
        c ? `@${c.transform.x.toFixed(0)},${c.transform.z.toFixed(0)} emerging=${c.emerging}` : 'none',
      );
  }
}
const wait = Object.keys(start)
  .map(id => `${id}:${near[id] !== undefined ? Math.max(0, Math.round((start[id] - near[id]) / 60)) : '?'}s`)
  .join(' ');
console.log(
  'FLOCK',
  seed,
  'aliveAtStart',
  aliveAtStart.flamingo,
  'phase3At',
  zoo.state.arenas[0].endedAt && (zoo.state.arenas[0].endedAt - start.flamingo) / 60,
);
console.log('RESULT seed', seed, 'wait', wait, 'end', bot.finished, (w.tick / 60) | 0);
process.exit(0);
