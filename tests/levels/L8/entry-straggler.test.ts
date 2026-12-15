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
    expect(
      l8GateClosed('monkey.entry', {
        arenas,
        sealed: true,
        followers: [
          { x: 45, z: 32 },
          { x: -23, z: 21 },
        ],
      }),
    ).toBe(false);
  });
  it('ignores members already inside the pen', () => {
    expect(l8GateClosed('monkey.entry', { arenas, sealed: true, followers: [{ x: -12, z: 21 }] })).toBe(true);
  });
  it('keeps the exit open with the entry while a member is behind, so they can walk through', () => {
    // Review P1: the last follower inside walks out past the exit while three still wait in the antechamber.
    const ctx = {
      arenas,
      sealed: true,
      followers: [
        { x: 12, z: 20 },
        { x: -23, z: 21 },
        { x: -23, z: 19 },
        { x: -24, z: 22 },
      ],
    };
    expect(l8GateClosed('monkey.entry', ctx)).toBe(false);
    expect(l8GateClosed('monkey.exit', ctx)).toBe(false);
  });
  it('latches the entry with the exit once nobody is behind (a later visitor does not reopen it)', () => {
    // Review P2b: once the exit has shut (`shut`), a follower near the entry later must not reopen the cleared pen.
    const latched = arenas.map(a => (a.id === 'monkey' ? { ...a, shut: true } : a));
    const ctx = { arenas: latched, sealed: true, followers: [{ x: -23, z: 21 }] };
    expect(l8GateClosed('monkey.exit', ctx)).toBe(true);
    expect(l8GateClosed('monkey.entry', ctx)).toBe(true);
  });
});
