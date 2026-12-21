import { describe, expect, it, vi } from 'vitest';
import { arenaBoss, bossDetails, setArenaBoss } from '../../../src/levels/L8/actorState';
import { l8BossArenas, monkeyLeaderRoof, monkeyLeaderWall, monkeyRoofDrop } from '../../../src/levels/L8/data/bosses';
import { controlEngaged, controlLaneAndRoof } from '../../../src/levels/L8/arenas/control';
import type { L8ArenaState, BossTick, L8BossArenas } from '../../../src/levels/L8/L8BossArenas';
import type { EntitySnapshot } from '../../../src/sim/world/types';

/** g-l8-campaign (nightly campaign, seed 1): the monkey leader left the pen for its house through the open entry gate,
 * the gate armed behind the courier, and at phase two it could not walk back in (12 min beside the waiting group, the
 * courier unable to reach it). A leader outside its pen climbs the primate house and drops in instead. */
const def = l8BossArenas.find(a => a.id === 'monkey')!;

function leaderAt(x: number, z: number, roof = false) {
  const e = {
    id: 382,
    transform: { x, y: roof ? 4.8 : 0.7, z, yaw: 0 },
    combat: { radius: 0.42, attacking: false },
    health: { current: 400, max: 520 },
    infected: { grabUntil: 0, specialAttack: null },
  } as unknown as EntitySnapshot;
  setArenaBoss(e, { arena: 'monkey', slot: def.count - 1, engaged: true, exposedUntil: 0, readyAt: 0, roof });
  const arena = { id: 'monkey', phase: 2 } as L8ArenaState;
  const cancelSpecial = vi.fn();
  const visible = vi.fn(() => false);
  const arenas = { w: { tick: 1000, systems: { infected: { cancelSpecial }, combat: { query: { visible } } } } } as unknown as L8BossArenas;
  const c = {
    boss: arenaBoss(e)!,
    w: arenas.w,
    arena,
    def,
    p: { transform: { x: -8, y: 0.7, z: 13 } },
    b: e.infected!,
    roofHarasser: false,
  } as unknown as BossTick;
  return { e, arenas, c, cancelSpecial, visible };
}

describe('L8 monkey leader entry at phase two', () => {
  it('climbs the antechamber wall, then leaps onto the primate house, when it stands outside its pen', () => {
    const { e, arenas, c } = leaderAt(-21.9, 13.5);
    expect(controlEngaged(arenas, e, c)).toBe(true);
    expect(arenaBoss(e)!.traversal).toMatchObject({ to: monkeyLeaderWall, roof: true });
    const top = leaderAt(monkeyLeaderWall.x, monkeyLeaderWall.z, true);
    top.e.transform.y = monkeyLeaderWall.y;
    expect(controlEngaged(top.arenas, top.e, top.c)).toBe(true);
    expect(arenaBoss(top.e)!.traversal).toMatchObject({ to: monkeyLeaderRoof, roof: true });
    expect(bossDetails(e).leaderEntered).toBeFalsy();
  });

  it('drops from the roof into the pen and counts as entered', () => {
    const { e, arenas, c, cancelSpecial } = leaderAt(monkeyLeaderRoof.x, monkeyLeaderRoof.z, true);
    expect(controlEngaged(arenas, e, c)).toBe(true);
    // Review P2a: no move started on the roof carries into the drop.
    expect(cancelSpecial).toHaveBeenCalledWith(382);
    expect(arenaBoss(e)!.traversal).toMatchObject({ to: monkeyRoofDrop, roof: false });
    expect(bossDetails(e).leaderEntered).toBe(true);
  });
  it('starts no landing grab when its climb ends on the roof above her', () => {
    const { e, c } = leaderAt(-21.9, 13.5);
    const w = { tick: 1090, solids: { wrote: () => {} }, spatial: { set: () => {} }, systems: { infected: { cancelSpecial: () => {} } } };
    const arenas = { w } as unknown as L8BossArenas;
    arenaBoss(e)!.traversal = { start: 1000, from: { x: -21.9, y: 0.7, z: 13.5 }, to: { ...monkeyLeaderRoof }, roof: true };
    expect(controlLaneAndRoof(arenas, e, { ...c, w } as unknown as BossTick)).toBe(true);
    expect(arenaBoss(e)!.roof).toBe(true);
    expect(e.infected!.specialAttack).toBeNull();
  });
});

describe('L8 stray pack members behind the primate house', () => {
  it.each([0, 4])('returns blocked slot %i via the roof only after it stalls out of sight', slot => {
    const { e, arenas, c, visible } = leaderAt(-19.31, 14.54);
    c.boss.slot = slot;
    expect(controlEngaged(arenas, e, c)).toBeUndefined();
    c.w.tick += 120;
    visible.mockReturnValueOnce(true);
    expect(controlEngaged(arenas, e, c)).toBeUndefined();
    expect(controlEngaged(arenas, e, c)).toBe(true);
    expect(c.boss.traversal).toMatchObject({ to: { x: -19.31, z: 14.54, y: monkeyLeaderWall.y }, roof: true });

    const top = leaderAt(monkeyLeaderRoof.x, monkeyLeaderRoof.z, true);
    top.c.boss.slot = slot;
    expect(controlEngaged(top.arenas, top.e, top.c)).toBe(true);
    expect(top.c.boss.traversal).toMatchObject({ to: monkeyRoofDrop, roof: false });
    expect(bossDetails(top.e).leaderEntered).toBeUndefined();
  });
});
