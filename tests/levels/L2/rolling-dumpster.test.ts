import { expect, test } from 'vitest';
import { emptyInput } from '../../../src/core/InputFrame';
import { loadMission } from '../../../tools/sim-runner/load';
import type { EntitySnapshot } from '../../../src/sim/world/types';
import type { SimWorld } from '../../../src/sim/root/SimWorld';

function teleport(w: SimWorld, x: number, z: number): void {
  const p = w.entities.get(1)!;
  Object.assign(p.transform, { x, y: (w.systems.districts?.groundHeight(x, z) ?? 0) + 0.7, z });
  w.physics.playerBody!.setTranslation(p.transform, true);
}

/** Half of its short side: closer to its middle along the rail she would stand in it. */
const halfM = 0.6;

// Review 2027-01-02: the bin has no collider while it rolls, and she ran straight through it.
test.each([
  ['runs after it', -1.9, 1],
  ['stands in its way', 1.9, 0],
])('she is never inside the rolling dumpster when she %s, and it is solid at its end', async (_, beside, run) => {
  const { world } = await loadMission('L2', 1);
  try {
    world.debug.god = true;
    // The one with the shortest way is the slowest: that one she overtakes.
    const rail = (e: EntitySnapshot) => Math.abs(e.toy!.to.x - e.toy!.from.x),
      bin = [...world.entities.iterate()].filter(e => e.toy?.kind === 'dumpster' && rail(e) > 1).sort((a, b) => rail(a) - rail(b))[0],
      toy = bin.toy!,
      length = toy.to.x - toy.from.x,
      way = Math.sign(length),
      her = world.entities.get(1)!.transform;
    teleport(world, toy.from.x + beside * way, toy.from.z);
    const step = (x: number) => {
      world.applyInput({ ...emptyInput(), move: { x, z: 0 } }, 'keyboard');
      world.update();
    };
    step(0);
    (world.systems.interactables as unknown as { complete(id: number): void }).complete(bin.id);
    expect(toy.pushing).toBe(true);
    let nearest = Infinity;
    for (let i = 0; i < 400 && toy.pushing; i++) {
      // Who stood in its way lets it pass after a while.
      if (!run && i === 120) teleport(world, toy.from.x - 1.9 * way, toy.from.z);
      step(run * way);
      if (Math.abs(her.z - toy.from.z) < 1) nearest = Math.min(nearest, Math.abs(her.x - bin.transform.x));
    }
    expect(nearest).toBeGreaterThan(halfM);
    expect(toy.pushing).toBe(false);
    expect(bin.transform.x).toBeCloseTo(toy.to.x);
    for (let i = 0; i < 60; i++) step(way);
    if (Math.abs(her.z - toy.from.z) < 1) expect((bin.transform.x - her.x) * way).toBeGreaterThan(halfM);
  } finally {
    world.dispose();
  }
});
