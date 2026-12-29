import { arenaBoss } from '../../../../../src/levels/L8/actorState';
/** Receipt for the L8-06 roof-climb sample: prints one infected (ID, default 413 = roof monkey slot 2) every 20 ticks FROM..TO of the native complete run. */
import { runLevel } from '../../../../sim-runner/levels';
import { l8Of } from '../../../../../src/levels/L8/access';
const idArg = process.env.ID ?? '413',
  from = Number(process.env.FROM ?? 7200),
  to = Number(process.env.TO ?? 7400),
  seed = Number(process.env.SEED ?? 1);
try {
  await runLevel('L8', 'complete', seed, 1500, 'auto', undefined, undefined, 0, {
    quality: (process.env.TIER ?? 'high') as 'high',
    stopWhen: w => w.tick > to,
    onTick: w => {
      if (w.tick < from || w.tick % Number(process.env.EVERY ?? 20)) return;
      const id = idArg === 'elephant' ? l8Of(w.systems.missions!)!.state.animals[2] : Number(idArg),
        e = w.entities.get(id),
        p = w.entities.get(1)!;
      const b = arenaBoss(e);
      console.log(
        w.tick,
        e?.archetype,
        e ? `${e.transform.x.toFixed(1)},${e.transform.y.toFixed(1)},${e.transform.z.toFixed(1)} hp ${e.health.current | 0}` : '-',
        b
          ? `slot ${b.slot} roof ${b.roof} trav ${!!b.traversal} perched ${e!.infected!.perched} special ${e!.infected!.specialAttack?.move}/${e!.infected!.specialAttack?.stage}`
          : `state ${e?.infected?.state}`,
        `p ${p.transform.x.toFixed(1)},${p.transform.z.toFixed(1)}`,
      );
    },
  });
} catch (error) {
  if (!String(error).includes('stopped')) throw error;
}
process.exit(0);
