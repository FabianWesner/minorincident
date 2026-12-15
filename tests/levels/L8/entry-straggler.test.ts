import { describe, expect, it } from 'vitest';
import { l8GateClosed, type L8GateContext } from '../../../src/levels/L8/data/bosses';

/** g-l8-campaign: the zebra gate armed while survivors still stood at the primate door, and the cleared primate pen's entry
 * shut on them for the rest of the level. A group member outside a cleared pen's entry keeps it open. */
const arenas: L8GateContext['arenas'] = [
  { id: 'flamingo', phase: 3 },
  { id: 'lion', phase: 3 },
  { id: 'monkey', phase: 3 },
  { id: 'zebra', phase: 1, armed: true },
  { id: 'gorilla', phase: 0 },
  { id: 'elephant', phase: 0 },
];

describe('L8 cleared pen entry and stragglers', () => {
  it('seals once the whole group is through', () => {
    expect(l8GateClosed('monkey.entry', { arenas, sealed: true, followers: [{ x: 45, z: 32 }] })).toBe(true);
  });
  it('stays open for a member still waiting outside it', () => {
    expect(l8GateClosed('monkey.entry', { arenas, sealed: true, followers: [{ x: 45, z: 32 }, { x: -23, z: 21 }] })).toBe(false);
  });
  it('ignores members already inside the pen', () => {
    expect(l8GateClosed('monkey.entry', { arenas, sealed: true, followers: [{ x: -12, z: 21 }] })).toBe(true);
  });
});
