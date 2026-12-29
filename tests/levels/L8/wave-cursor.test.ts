import { describe, expect, it } from 'vitest';
import { l8WaveHooks } from '../../../tools/qa/acceptance/levels/L8/waves';
import type { Wave, WaveHookContext } from '../../../tools/qa/threat/waveHooks';

/** g-l8-globals round 4 (G-22 seed 1): a retry restores the zoo's arrival log to the checkpoint, dropping later rows. The
 * wave hook must count every cohort admitted after the restore in full. */
describe('L8 wave hook after a checkpoint restore', () => {
  it('counts a cohort admitted after a retry shortened the arrival log', () => {
    const state = { breachedAt: 100, nextWave: 1e9, outlets: [], perimeterOutlets: [], arrivals: [] as { id: number; outlet: number; tick: number }[] };
    const world = { tick: 0, systems: { missions: { controller: { id: 'L8', level: { state } } } } };
    const waves = new Map<string, Wave>();
    const members = (key: string) => waves.get(key)?.members.size ?? 0;
    const context = {
      world,
      cursors: {},
      findWave: (key: string) => waves.get(key),
      wave: (key: string, start: number) => {
        if (!waves.has(key)) waves.set(key, { key, start, members: new Map() } as unknown as Wave);
        return waves.get(key)!;
      },
      add: (wave: Wave, id: number) => (wave.members.set(String(id), id), true),
    } as unknown as WaveHookContext;
    const admit = (tick: number, ids: number[]) => {
      world.tick = tick;
      for (const id of ids) state.arrivals.push({ id, outlet: 3, tick });
      l8WaveHooks.afterTick!(context);
    };
    admit(200, [1, 2, 3, 4]); // checkpoint after this
    const restored = state.arrivals.length;
    admit(300, [5, 6, 7, 8]); // admitted after the checkpoint
    state.arrivals.length = restored; // death: the retry restores the checkpoint's log
    world.tick = 350;
    l8WaveHooks.afterTick!(context);
    admit(400, [9, 10, 11]);
    admit(500, [12, 13, 14]);
    expect([members('tunnel-reinforcement@200'), members('tunnel-reinforcement@300')]).toEqual([4, 4]);
    expect([members('tunnel-reinforcement@400'), members('tunnel-reinforcement@500')]).toEqual([3, 3]);
  });
});
