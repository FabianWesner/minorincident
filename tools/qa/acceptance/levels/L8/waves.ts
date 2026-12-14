import { l8Of } from '../../../../../src/levels/L8/access';
import type { LevelWaveHook, WaveHookContext } from '../../../threat/waveHooks';
import type { WaveReceipt } from '../../../threat/waves';

/** L8 wave hooks follow the breach timestamp and each authored outlet admission. */
export const l8WaveHooks: LevelWaveHook = {
  beforeTick({ world, wave }: WaveHookContext): void {
    const zoo = l8Of(world.systems.missions!)?.state;
    if (zoo?.breachedAt && world.tick + 1 >= zoo.nextWave)
      wave(`tunnel-reinforcement@${zoo.nextWave}`, zoo.nextWave, 'L8 nextWave clock', zoo.outlets.length * 4);
  },
  afterTick({ world, wave, findWave, add, cursors }: WaveHookContext): void {
    const zoo = l8Of(world.systems.missions!)?.state;
    if (!zoo?.breachedAt) return;
    // A retry restores the checkpoint's arrival log, dropping the rows admitted after it (their bodies are gone too). Resume
    // at the restored end, or every later cohort loses that many members (g-l8-globals round 4, seed 1: an elephant-arena
    // retry dropped 4 rows; the next trumpet cohort of 3 was not seen at all and the one after counted 2 of its 3).
    cursors.l8 = Math.min(cursors.l8 ?? 0, zoo.arrivals.length);
    const perimeterOutlets = zoo.perimeterOutlets ?? [];
    wave('tunnel-breach', zoo.breachedAt, 'L8 breachedAt/story.say', perimeterOutlets.length * 6);
    for (const row of zoo.arrivals.slice(cursors.l8)) {
      const cohort =
        row.tick === zoo.breachedAt
          ? findWave('tunnel-breach')!
          : (findWave(`tunnel-reinforcement@${row.tick}`) ??
            wave(`tunnel-reinforcement@${row.tick}`, row.tick, 'L8 reinforcement clock', zoo.outlets.length * 4));
      cursors.l8++;
      add(cohort, row.id, `${row.tick}:${row.id}`);
    }
  },
  finish({ world }: WaveHookContext, receipt: WaveReceipt, baseFlags: string[]): string[] | undefined {
    if (receipt.key !== 'tunnel-breach') return undefined;
    const zoo = l8Of(world.systems.missions!)?.state;
    if (!zoo) return baseFlags;
    const outlets = zoo.perimeterOutlets ?? [];
    receipt.outletCohorts = outlets.map((_, outlet) => ({
      outlet,
      spawned: zoo.arrivals.filter(row => row.tick === zoo.breachedAt && row.outlet === outlet).length,
    }));
    const flags: string[] = [];
    const minimum = 6;
    if (receipt.outletCohorts.filter(row => row.spawned >= minimum).length < 3)
      flags.push(`BREACH_FEWER_THAN_THREE_OUTLETS_WITH_${minimum}`);
    for (let i = 0; i < outlets.length; i++)
      for (let j = i + 1; j < outlets.length; j++)
        if (Math.hypot(outlets[i].x - outlets[j].x, outlets[i].z - outlets[j].z) < 20) flags.push('BREACH_OUTLETS_LESS_THAN_20M_APART');
    return [...baseFlags, ...flags];
  },
};

import type { WavePolicy } from '../../../threat/waveHooks';
export const wavePolicy: WavePolicy = { hooks: l8WaveHooks, shared: false, acceptance: [{ prefix: 'tunnel-breach', exact: false }] };
