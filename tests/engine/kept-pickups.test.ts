import { expect, test } from 'vitest';
import { rackSlot } from '../../src/sim/combat/Loadout';
import { keepPickupInCheckpoint } from '../../src/sim/missions/keptPickups';
import type { MissionCheckpoint } from '../../src/sim/missions/types';
import type { EntitySnapshot } from '../../src/sim/world/types';

// PO 2026-12-16: a ground weapon counts as a checkpoint for the loadout, in every level.
test('a collected ground weapon joins the reached checkpoint; swaps and scripted grants keep the plain checkpoint rule', () => {
  const make = (): MissionCheckpoint =>
    ({
      tick: 0,
      state: {},
      entities: [
        { id: 1, weapons: { LEFT: { rack: [rackSlot('weapon.fists')] }, RIGHT: { rack: [rackSlot('weapon.fists')] } } },
        { id: 7, pickup: { actionId: 'weapon.molotov' } },
      ] as unknown as EntitySnapshot[],
      arsenal: { ownedActions: ['weapon.fists'], racks: { LEFT: ['weapon.fists'], RIGHT: ['weapon.fists'] } },
    }) as unknown as MissionCheckpoint;
  const ids = (c: MissionCheckpoint, side: 'LEFT' | 'RIGHT') => c.entities[0].weapons![side].rack.map(s => s.id);

  const kept = make();
  expect(keepPickupInCheckpoint(kept, { pickupId: 7, side: 'RIGHT', actionId: 'weapon.molotov', replaced: null })).toBe(true);
  expect(ids(kept, 'RIGHT')).toEqual(['weapon.fists', 'weapon.molotov']);
  expect(kept.arsenal!.racks.RIGHT, 'the arsenal record matches the saved rack (save validation)').toEqual(ids(kept, 'RIGHT'));
  expect(kept.arsenal!.ownedActions).toContain('weapon.molotov');
  expect(
    kept.entities.map(e => e.id),
    'the collected ground copy leaves the snapshot',
  ).toEqual([1]);
  expect(kept.entities[0].weapons!.RIGHT.rack[1]).toMatchObject({ nextCharge: 0, reloadUntil: 0, readyAt: 0 });
  // Idempotent: a second report adds nothing.
  keepPickupInCheckpoint(kept, { pickupId: 7, side: 'RIGHT', actionId: 'weapon.molotov', replaced: null });
  expect(ids(kept, 'RIGHT')).toHaveLength(2);

  for (const [label, pickup] of [
    ['swap (old weapon dropped)', { pickupId: 7, side: 'RIGHT', actionId: 'weapon.molotov', replaced: 'weapon.pipe-bomb' }],
    ['scripted grant (level state owns it)', { pickupId: 0, side: 'RIGHT', actionId: 'weapon.molotov', replaced: null }],
  ] as const) {
    const plain = make();
    expect(keepPickupInCheckpoint(plain, pickup), label).toBe(false);
    expect(ids(plain, 'RIGHT'), label).toEqual(['weapon.fists']);
    expect(plain.entities).toHaveLength(2);
  }
  expect(keepPickupInCheckpoint(undefined, { pickupId: 7, side: 'RIGHT', actionId: 'weapon.molotov', replaced: null })).toBe(false);
});
