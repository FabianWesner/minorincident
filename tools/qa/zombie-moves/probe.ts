/** A minute of uninterrupted close combat, same six bodies on both revisions. */
import { SimWorld } from '../../../src/sim/root/SimWorld';
import '../../../src/debug/scenarios';

const world = new SimWorld();
await world.init();
world.loadScenario('horde-arena', 1);
world.systems.combat!.damage.god = true;
const ai = world.systems.infected!;
ai.configureHumanBrain();
const rows = new Map<number, { tick: number; move: string; windup: number }[]>();
for (let i = 0; i < 6; i++) {
  const angle = (i * Math.PI) / 3;
  const id = ai.spawn('infected.runner', { x: 4 * Math.cos(angle), z: 4 * Math.sin(angle) }, { state: 'chase' });
  const b = world.entities.get(id)!.infected!;
  Object.assign(b.human!, { mode: 'chase', targetId: 1, looking: false, pauseUntil: 0 });
  b.state = 'chase';
  rows.set(id, []);
}
world.events.on('telegraph', event => {
  if (event.type !== 'telegraph' || !event.sourceId || !rows.has(event.sourceId)) return;
  const b = world.entities.get(event.sourceId)!.infected!;
  rows.get(event.sourceId)!.push({ tick: event.tick, move: b.strike?.move ?? b.special, windup: b.until - event.tick });
});
for (let i = 0; i < 3600; i++) world.update();
world.dispose();
const runs = [...rows.values()];
const all = runs.flat();
const intervals = runs.flatMap(run => run.slice(1).map((a, i) => a.tick - run[i].tick));
function stats(values: number[]) {
  const mean = values.reduce((a, b) => a + b, 0) / values.length;
  const variance = values.reduce((a, b) => a + (b - mean) ** 2, 0) / values.length;
  return { mean, variance, sd: Math.sqrt(variance) };
}
console.log(
  JSON.stringify(
    {
      attempts: all.length,
      moves: [...new Set(all.map(a => a.move))],
      perActor: runs.map(run => new Set(run.map(a => a.move)).size),
      repeats: runs.reduce((n, run) => n + run.filter((a, i) => a.move === run[i - 1]?.move).length, 0),
      windupTicks: stats(all.map(a => a.windup)),
      intervalTicks: stats(intervals),
    },
    null,
    2,
  ),
);
