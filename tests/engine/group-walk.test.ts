/**
 * Group walking (lane figure-ai-2): followers trade slot indices instead of walking through the group, and do not
 * chase a place that flips between two spots. Pure rules on plain state.
 */
import { describe, expect, test } from 'vitest';
import { exchangeSlots, slotSwap, type SlotHolder } from '../../src/sim/followers/slotSwap';
import { committedTarget, targetCommit, type CommittedTarget } from '../../src/sim/followers/controller';

/** A column behind a leader at the origin walking +x: slot n stands n + 1 rows of 1.2 m behind. */
const place = (slot: number) => ({ x: -1.2 * (slot + 1), z: 0 });
const walk = (holders: SlotHolder[]) => holders.reduce((sum, h) => sum + Math.hypot(h.at.x - place(h.slot).x, h.at.z - place(h.slot).z), 0);

describe('slot exchange', () => {
  test('a reversed column trades places instead of walking through itself; the set of slots is kept', () => {
    // After a U-turn of the leader the follower next to her owns the last slot and the last one the first.
    const holders: SlotHolder[] = [0, 1, 2, 3, 4, 5].map(i => ({ at: place(5 - i), slot: i }));
    const before = walk(holders);
    expect(exchangeSlots(holders, place)).toBeGreaterThan(0);
    expect(walk(holders)).toBeLessThan(before - 6);
    expect(holders.map(h => h.slot).sort()).toEqual([0, 1, 2, 3, 4, 5]);
    // Everybody now owns the slot it stands on: nobody crosses the group.
    for (const h of holders) expect(Math.hypot(h.at.x - place(h.slot).x, h.at.z - place(h.slot).z)).toBeLessThan(1e-9);
  });

  test('a small gain is not traded, and a second pass right after a trade changes nothing (no flip-flop)', () => {
    const near: SlotHolder[] = [
      { at: { x: -1.5, z: 0.3 }, slot: 1 },
      { at: { x: -2.1, z: -0.3 }, slot: 0 },
    ];
    expect(exchangeSlots(near, place)).toBe(0);
    expect(near.map(h => h.slot)).toEqual([1, 0]);
    const far: SlotHolder[] = [
      { at: place(4), slot: 0 },
      { at: place(0), slot: 4 },
    ];
    expect(exchangeSlots(far, place)).toBe(1);
    expect(exchangeSlots(far, place)).toBe(0);
    expect(slotSwap.gainM).toBeGreaterThanOrEqual(1);
  });

  test('a slot without a place (a trail too short for it) is left with its owner', () => {
    const holders: SlotHolder[] = [
      { at: place(3), slot: 0 },
      { at: place(0), slot: 3 },
    ];
    expect(exchangeSlots(holders, slot => (slot === 3 ? null : place(slot)))).toBe(0);
  });
});

describe('target commitment', () => {
  const state = (): CommittedTarget => ({ x: 0, z: 0, px: 0, pz: 0, since: 0, pending: false, tick: -9 });

  test('a place that moves smoothly is followed at once', () => {
    const c = state();
    for (let tick = 1; tick <= 300; tick++) {
      const target = { x: tick * 0.075, z: 0 };
      expect(committedTarget(c, target, tick)).toEqual(target);
    }
  });

  test('a place that flips between two spots faster than the settle time is never chased: no back-and-forth', () => {
    const c = state(),
      a = { x: -43.2, z: -33.2 },
      b = { x: -37, z: -33.2 };
    const walkedTo = new Set<string>();
    for (let tick = 1; tick <= 600; tick++) {
      // The plan answers A while the courier moves and B while she stands; she stops and starts every 20 ticks.
      const planned = Math.floor(tick / 20) % 2 ? b : a,
        t = committedTarget(c, planned, tick);
      walkedTo.add(`${t.x},${t.z}`);
    }
    expect([...walkedTo]).toEqual([`${a.x},${a.z}`]);
  });

  test('a re-laid place that holds is taken after the settle time, and drifting with the courier does not restart the clock', () => {
    const c = state();
    committedTarget(c, { x: 0, z: 0 }, 1);
    let tick = 2,
      taken = -1;
    for (; tick < 200; tick++) {
      const planned = { x: 10 + tick * 0.05, z: 0 },
        t = committedTarget(c, planned, tick);
      if (t.x === planned.x) {
        taken = tick;
        break;
      }
      expect(t.x).toBe(0);
    }
    expect(taken).toBe(2 + targetCommit.settleTicks);
  });

  test('after a pause (the follower was held, a checkpoint) the place of the plan is taken at once', () => {
    const c = state();
    committedTarget(c, { x: 0, z: 0 }, 1);
    expect(committedTarget(c, { x: 20, z: 5 }, 40)).toEqual({ x: 20, z: 5 });
  });
});
