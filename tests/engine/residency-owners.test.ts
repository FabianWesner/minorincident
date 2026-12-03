/** Residency owners refresh derived rosters for save/load as well as ordinary streaming ticks. */
import { expect, test } from 'vitest';
import { loadLevel } from '../../tools/sim-runner/load';

test('current ownership is applied before saving and both phases of loading streamed actors', async () => {
  const world = await loadLevel('L10', 1);
  try {
    const chunks = world.systems.chunks!;
    const id = world.systems.props!.items.find(item => (world.entities.get(item.entityId)?.health.current ?? 0) > 0)!.entityId;
    let held = true;
    let prepared = 0;
    chunks.events.on('preparing', () => {
      prepared++;
      if (held) chunks.heldActors.add(id);
      else chunks.heldActors.delete(id);
    });
    const owned = chunks.save();
    expect(owned.entities.some(e => e.id === id)).toBe(false);
    expect(owned.props.some(([entityId]) => entityId === id)).toBe(false);
    held = false;
    const ordinary = chunks.save();
    expect(ordinary.entities.some(e => e.id === id)).toBe(true);
    expect(ordinary.props.some(([entityId]) => entityId === id)).toBe(true);
    expect(prepared).toBe(2);
    chunks.load(ordinary);
    expect(prepared).toBe(4);
    expect(world.entities.get(id)?.kind).toBe('physics-prop');
  } finally {
    world.dispose();
  }
});
