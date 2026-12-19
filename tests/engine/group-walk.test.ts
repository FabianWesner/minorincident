/**
 * Group walking (lane figure-ai-2): followers trade slot indices instead of walking through the group, and do not
 * chase a place that flips between two spots. Pure rules on plain state.
 */
import { describe, expect, test } from 'vitest';
import { exchangeSlots, slotSwap, type SlotHolder } from '../../src/sim/followers/slotSwap';
import { committedTarget, targetCommit, type CommittedTarget } from '../../src/sim/followers/controller';
import { personalSpace, roomStep } from '../../src/sim/followers/personalSpace';
import { bandRows } from '../../src/sim/followers/band';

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

describe('personal space', () => {
  const courier = { x: 0, z: 0 };

  test('a resting follower steps away from a groupmate at its shoulder, and stays put with a metre of room', () => {
    const me = { x: -3, z: 0 },
      step = roomStep(me, [{ x: -3, z: 0.7 }], courier)!;
    expect(step.z).toBeLessThan(-0.3);
    expect(Math.hypot(step.x - -3, step.z - 0.7)).toBeGreaterThan(personalSpace.nearM);
    expect(roomStep(me, [{ x: -3, z: 1.05 }], courier)).toBeNull();
    expect(roomStep(me, [], courier)).toBeNull();
  });

  test('a clump of five settles into a loose cluster inside the band and then stands still (no shuffle)', () => {
    // Five people who walked up from one side and stopped shoulder to shoulder, 0.7 m apart.
    const group = [-1.4, -0.7, 0, 0.7, 1.4].map(z => ({ x: -3, z }));
    let moved = 0;
    for (let tick = 0; tick < 1200; tick++) {
      moved = 0;
      const next = group.map((me, i) => {
        const step = roomStep(
          me,
          group.filter((_, j) => j !== i),
          courier,
        );
        if (!step) return me;
        moved++;
        const d = Math.hypot(step.x - me.x, step.z - me.z),
          pace = personalSpace.stepMs / 60;
        return { x: me.x + ((step.x - me.x) / d) * pace, z: me.z + ((step.z - me.z) / d) * pace };
      });
      next.forEach((at, i) => (group[i] = at));
    }
    expect(moved).toBe(0);
    for (const a of group) {
      const d = Math.hypot(a.x, a.z);
      expect(d).toBeGreaterThanOrEqual(personalSpace.minM - 0.02);
      expect(d).toBeLessThanOrEqual(personalSpace.maxM + 0.02);
      for (const b of group) if (a !== b) expect(Math.hypot(a.x - b.x, a.z - b.z)).toBeGreaterThanOrEqual(personalSpace.nearM - 0.02);
    }
  });

  test('the walking band keeps a metre between neighbours and two rows inside the 2-5 m band', () => {
    // Places of five followers behind a courier walking +x: front row 1.2 m apart, rear row in its gaps.
    const places = [0, 1, 2, 3, 4].map(slot => {
      const row = Math.floor(slot / 3);
      return { x: -(2.7 + row * bandRows.rowM), z: row ? [-bandRows.rearSideM, bandRows.rearSideM, 0][slot % 3] : ((slot % 3) - 1) * 1.2 };
    });
    for (const a of places) {
      expect(-a.x).toBeGreaterThan(2.3);
      expect(-a.x).toBeLessThan(4.3);
      for (const b of places) if (a !== b) expect(Math.hypot(a.x - b.x, a.z - b.z)).toBeGreaterThanOrEqual(1.05);
    }
  });
});
