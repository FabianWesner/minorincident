/** Measures native bot A* expansions per simulation tick for the steering performance lane. */
import { parseArgs } from 'node:util';
import { NavGrid } from '../../src/sim/nav/NavGrid';
import { runLevel, type RunnerLevel } from '../sim-runner/levels';

const { values } = parseArgs({ options: { levels: { type: 'string', default: 'L4,L8' }, seconds: { type: 'string', default: '240' } } });
const samples = new Map<number, number>();
const queued = new Map<number, number>();
let activeTick = -1;
const count = (grid: NavGrid, budget: number) => {
  samples.set(activeTick, (samples.get(activeTick) ?? 0) + grid.expansions);
  if (budget <= 500) queued.set(activeTick, (queued.get(activeTick) ?? 0) + grid.expansions);
};
const search = NavGrid.prototype.search,
  path = NavGrid.prototype.path,
  reachPath = NavGrid.prototype.reachPath;
NavGrid.prototype.search = function (...args: Parameters<typeof search>) {
  const result = search.apply(this, args);
  count(this, args[3] ?? Infinity);
  return result;
};
NavGrid.prototype.path = function (...args: Parameters<typeof path>) {
  const result = path.apply(this, args);
  count(this, args[3] ?? Infinity);
  return result;
};
NavGrid.prototype.reachPath = function (...args: Parameters<typeof reachPath>) {
  const result = reachPath.apply(this, args);
  count(this, args[3] ?? Infinity);
  return result;
};

for (const level of values.levels!.split(',') as RunnerLevel[]) {
  samples.clear();
  queued.clear();
  const report = await runLevel(level, 'complete', 1, Number(values.seconds), undefined, undefined, undefined, 0, {
    beforeBegin(world) {
      const update = world.update.bind(world);
      world.update = (...args) => {
        activeTick++;
        samples.set(activeTick, 0);
        return update(...args);
      };
    },
  });
  const stats = (values: Map<number, number>) => {
    const ordered = [...samples.keys()].map(tick => values.get(tick) ?? 0).sort((a, b) => a - b),
      percentile = (fraction: number) => ordered[Math.min(ordered.length - 1, Math.ceil(ordered.length * fraction) - 1)] ?? 0;
    return {
      mean: Math.round(ordered.reduce((sum, value) => sum + value, 0) / Math.max(1, ordered.length)),
      p95: percentile(0.95),
      max: ordered.at(-1) ?? 0,
    };
  };
  console.log(JSON.stringify({ level, outcome: report.outcome, ticks: samples.size, all: stats(samples), queued: stats(queued) }));
}
