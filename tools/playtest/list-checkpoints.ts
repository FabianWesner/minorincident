import { isLevelId } from '../../src/sim/level/levelRegistry';
import { runLevel } from '../sim-runner/levels';
import { levelIds } from '../../src/sim/level/level';

/** Mission checkpoint ids per level (native, no browser). `probe` also tries the game's graph-walk restore (Mission.loadCheckpoint, what
 * `--checkpoint` uses) for each id: ids it cannot reach (L8 arena and cleared ids only exist once the arena was engaged) are listed as `unreachable`.
 * node --import tsx/esm tools/playtest/list-checkpoints.ts [--probe] [L8 ...] */
export interface CheckpointList {
  ids: string[];
  unreachable?: string[];
}
export async function listCheckpoints(
  levels: readonly string[] | typeof levelIds = levelIds,
  probe = false,
): Promise<Record<string, CheckpointList>> {
  const out: Record<string, CheckpointList> = {};
  for (const level of levels) {
    if (!isLevelId(level)) throw new Error(`Unknown checkpoint level: ${level}`);
    const ids: string[] = [];
    await runLevel(level, 'complete', 1, 1, 'auto', undefined, undefined, 0, {
      quality: 'low',
      beforeBegin: w => {
        ids.push(...w.systems.missions!.def.checkpoints);
      },
    });
    out[level] = { ids };
    if (!probe) continue;
    const unreachable: string[] = [];
    for (const id of ids) {
      await runLevel(level, 'complete', 1, 1, 'auto', undefined, undefined, 0, {
        quality: 'low',
        beforeBegin: w => {
          try {
            w.systems.missions!.loadCheckpoint(id);
          } catch {
            unreachable.push(id);
          }
        },
      });
    }
    out[level].unreachable = unreachable;
  }
  return out;
}
if (import.meta.url === `file://${process.argv[1]}`) {
  const args = process.argv.slice(2),
    probe = args.includes('--probe'),
    levels = args.filter(a => /^L\d+$/.test(a));
  console.log(JSON.stringify(await listCheckpoints(levels.length ? levels : undefined, probe), null, 1));
}
