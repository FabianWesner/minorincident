/** PO 2026-12-16: "In level 8, you close the door when I enter the arena. That's not needed, just keep the door open and even
 * the soldiers can join and help me fighting these four animals." The entry stays open through an armed fight, and soldier
 * rounds count like hers on arena animals (were cut to 20 %; other sources keep the cut); animal health is unchanged. */
import { describe, expect, it } from 'vitest';
import { l8GateClosed } from '../../../src/levels/L8/data/bosses';
import { level8Hooks } from '../../../src/levels/L8/hooks';
import type { SimWorld } from '../../../src/sim/root/SimWorld';
import type { EntitySnapshot } from '../../../src/sim/world/types';

describe('L8 open arenas', () => {
  it("keeps an armed fight's entry gate open (it only waits for the earlier pens)", () => {
    const arenas = [
      { id: 'flamingo' as const, phase: 3 },
      { id: 'lion' as const, phase: 1, armed: true },
    ];
    expect(l8GateClosed('lion.entry', { arenas, sealed: true, followers: [] })).toBe(false);
    expect(l8GateClosed('lion.entry', { arenas: [{ id: 'flamingo', phase: 1 }, arenas[1]], sealed: true, followers: [] })).toBe(true);
  });
  it("counts soldier rounds like the courier's on an arena animal", () => {
    const target = { levelActor: { l8Arena: { encounter: { arena: 'lion', slot: 0, engaged: true, exposedUntil: 0, readyAt: 0 } } } };
    const soldier = { civilian: { ally: { role: 'soldier', gun: { damage: 18 } } } };
    const world = { tick: 10, entities: { get: (id: number) => (id === 40 ? soldier : undefined) } } as unknown as SimWorld;
    const scale = (sourceId: number) =>
      level8Hooks.damageScale!(world, target as unknown as EntitySnapshot, { sourceId } as never) as number;
    expect(scale(1)).toBeCloseTo(0.6);
    expect(scale(40), 'an armed soldier').toBeCloseTo(scale(1));
    expect(scale(41), 'any other source keeps the 20 % cut').toBeCloseTo(scale(1) * 0.2);
  });
});
