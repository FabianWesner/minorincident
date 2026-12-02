import { expect, test } from 'vitest';
import { migrateDeparture } from '../../src/levels/L7/LevelSevenDeparture';
import { boardingTicks } from '../../src/sim/vehicles/Boarding';
import { rebaseTicks } from '../../src/core/ticks';

test('L7: a mid-boarding departure checkpoint from before the boarding service restores into the boarding state', () => {
  const stall = { x: 1, z: 2, d: 3, at: 400, strikes: 0 };
  const legacy = {
    state: {
      phase: 'boarding' as const,
      busId: 18,
      boarded: [31, 32],
      entering: { 33: 590 },
      assisting: [34],
      lastEnterAt: 590,
      startedAt: 0,
      readyAt: null,
    },
    from: [[33, { x: 4, z: 5 }]] as [number, { x: number; z: number }][],
    progress: [[35, { stall, repathed: true }]] as [number, { stall?: typeof stall; repathed?: boolean }][],
    clearingGuards: [],
    evacuatedGuards: [],
    handedOver: false,
    tick: 600,
  };
  const record = migrateDeparture(legacy);
  expect(record.state).toEqual({ phase: 'boarding', busId: 18, startedAt: 0, readyAt: null });
  expect(record.boarding).toEqual({
    boarded: [31, 32],
    entering: { 33: 590 },
    from: { 33: { x: 4, z: 5 } },
    assisting: [34],
    lastEnterAt: 590,
    spots: {},
    progress: { 35: { stall, repathed: true } },
  });
  // The seam migrates before its rebase: the moved stamps shift with the boarding descriptor.
  const moved = structuredClone(record.boarding);
  rebaseTicks(moved, boardingTicks, 100);
  expect([moved.entering[33], moved.lastEnterAt, moved.progress[35].stall?.at]).toEqual([690, 690, 500]);
  // A current checkpoint passes through unchanged.
  expect(migrateDeparture(record)).toBe(record);
});
