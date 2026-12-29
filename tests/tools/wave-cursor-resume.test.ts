import { describe, expect, it } from 'vitest';
import { resumeCursor, type Wave, type WaveHookContext } from '../../tools/qa/threat/waveHooks';
import { l6WaveHooks } from '../../tools/qa/acceptance/levels/L6/waves';
import { observeWaves } from '../../tools/qa/acceptance/levels/L4/waves';
import type { L4State } from '../../src/levels/L4/state';

/** g-l8-globals round 5: the L4 and L6 wave hooks read append-only admission logs with the same cursor pattern that
 * miscounted L8's G-22 cohorts after a retry. A retry restores the log to its checkpoint copy; the next rows must count. */
function fakeContext(world: unknown) {
  const waves = new Map<string, Wave>();
  const context = {
    world,
    cursors: {},
    edgeQueues: new Map(),
    identity: (e: { id: number }) => String(e.id),
    findWave: (key: string) => waves.get(key),
    wave: (key: string, start: number) => {
      if (!waves.has(key)) waves.set(key, { key, start, members: new Map() } as unknown as Wave);
      return waves.get(key)!;
    },
    add: (wave: Wave, id: number) => (wave.members.set(String(id), id), true),
  } as unknown as WaveHookContext;
  return { context, members: (key: string) => waves.get(key)?.members.size ?? 0 };
}

describe('wave hook cursors after a checkpoint retry', () => {
  it('resumeCursor clamps to the restored log and never moves forward', () => {
    const cursors: Record<string, number> = {};
    expect(resumeCursor(cursors, 'a', 5)).toBe(0);
    cursors.a = 7;
    expect(resumeCursor(cursors, 'a', 4)).toBe(4);
    expect(resumeCursor(cursors, 'a', 9)).toBe(4);
  });

  it('L6 counts breach rows spawned after a retry restored the spawn log', () => {
    const subway = { entries: [], spawnLog: [] as { id: number; door: number; x: number; z: number; tick: number; wave: number; offscreen: boolean }[] };
    const world = { tick: 0, systems: { missions: { state: { l6: subway } } } };
    const { context, members } = fakeContext(world);
    context.wave('l6.breach2', 100, 'l6.breach2', 8);
    const spawn = (tick: number, ids: number[]) => {
      world.tick = tick;
      for (const id of ids) subway.spawnLog.push({ id, door: 0, x: 0, z: 0, tick, wave: 2, offscreen: false });
      l6WaveHooks.afterTick!(context);
    };
    spawn(100, [1, 2, 3]); // checkpoint after this
    const restored = subway.spawnLog.length;
    spawn(200, [4, 5, 6]);
    subway.spawnLog.length = restored; // death: the retry restores the checkpoint's log
    world.tick = 250;
    l6WaveHooks.afterTick!(context);
    spawn(300, [7, 8]);
    // Old hook: the cursor stayed at 6, so rows 7 and 8 (indices 3, 4) were never read: 6 members.
    expect(members('l6.breach2')).toBe(8);
  });

  it('L4 counts emergences admitted after its emergence log was restored', () => {
    const war = { breaches: {}, emergedIds: [] as number[], origin: {} as Record<number, number> } as unknown as L4State;
    const world = { tick: 0, systems: { infected: { active: [] } } };
    const { context } = fakeContext(world);
    const seen: number[] = [];
    const queue = { wave: context.wave('war-0@1', 1, 'l4.wave', 99), remaining: 99 };
    context.edgeQueues.set(undefined as unknown as number, [queue]);
    const emerge = (ids: number[]) => {
      war.emergedIds.push(...ids);
      observeWaves(context, war, ++world.tick);
      seen.push(...[...queue.wave.members.values()].filter(id => !seen.includes(id)));
    };
    emerge([1, 2]);
    const restored = war.emergedIds.length;
    emerge([3, 4]);
    war.emergedIds.length = restored;
    observeWaves(context, war, ++world.tick);
    emerge([5]);
    expect(seen).toEqual([1, 2, 3, 4, 5]);
  });
});
