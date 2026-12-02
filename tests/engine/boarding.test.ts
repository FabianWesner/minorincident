import { expect, test } from 'vitest';
import { migrateDeparture } from '../../src/levels/L7/LevelSevenDeparture';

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
    tick: 600,
    state: {
      boarded: [31, 32],
      entering: { 33: 590 },
      from: { 33: { x: 4, z: 5 } },
      assisting: [34],
      lastEnterAt: 590,
      spots: {},
      progress: { 35: { stall, repathed: true } },
    },
  });
  // A current checkpoint passes through unchanged.
  expect(migrateDeparture(record)).toBe(record);
});
