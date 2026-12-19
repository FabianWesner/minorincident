/** Debug aid of the figure-ai probe: dump one entity's AI component at chosen ticks of a native complete-bot run.
 * Usage: node --import tsx/esm tools/qa/figure-ai/watch.ts --level L1 --ids 26,112 --ticks 4842,5442 */
import { parseArgs } from 'node:util';
import { runLevel, runnerLevels } from '../../sim-runner/levels';
import { LevelRunStopped } from '../../sim-runner/load';
const { values } = parseArgs({
  options: { level: { type: 'string' }, ids: { type: 'string' }, ticks: { type: 'string' }, seed: { type: 'string', default: '1' } },
});
const ids = values.ids!.split(',').map(Number),
  at = values.ticks!.split(',').map(Number),
  end = Math.max(...at);
try {
  const level = runnerLevels.find(id => id === values.level);
  if (!level) throw new RangeError('--level must be a campaign level');
  await runLevel(level, 'complete', Number(values.seed), undefined, 'auto', undefined, undefined, 0, {
    stopWhen: world => world.tick > end,
    onTick: world => {
      if (!at.includes(world.tick)) return;
      const p = world.entities.get(1)!.transform;
      for (const id of ids) {
        const e = world.entities.get(id);
        console.log(
          JSON.stringify(
            {
              tick: world.tick,
              id,
              player: [+p.x.toFixed(1), +p.z.toFixed(1)],
              archetype: e?.archetype,
              transform: e?.transform,
              hidden: e?.hidden,
              ai: e?.infected ?? e?.civilian ?? e?.companion ?? e?.escort,
            },
            (k, v) => (k === 'path' && Array.isArray(v) ? `[${v.length}]` : typeof v === 'number' ? +v.toFixed(2) : v),
          ),
        );
      }
    },
  });
} catch (error) {
  if (!(error instanceof LevelRunStopped)) throw error;
}
process.exit(0);
