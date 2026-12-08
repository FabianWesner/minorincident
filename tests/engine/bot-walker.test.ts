import { expect, test } from 'vitest';
import { emptyInput } from '../../src/core/InputFrame';
import { Walker } from '../../src/sim/bot/Walker';
import { SimWorld } from '../../src/sim/root/SimWorld';
import { actorRadius } from '../../src/sim/world/SolidRegistry';

test('shared corpse-aware walker reaches a vehicle approach beyond a solid elephant corpse', async () => {
  const world = new SimWorld();
  try {
    await world.init();
    world.loadScenario('horde-arena');
    const player = world.entities.get(1)!;
    Object.assign(player.transform, { x: -8, z: 0 });
    world.physics.playerBody!.setTranslation({ x: -8, y: player.transform.y, z: 0 }, true);
    const id = world.systems.infected!.spawn('infected.elephant', { x: 0, z: 0 });
    const body = world.entities.get(id)!;
    body.health.current = 0;
    body.corpse = true;
    const walker = new Walker();
    const target = { x: 8, z: 0 };
    let side = 0;
    for (let tick = 0; tick < 900 && Math.hypot(player.transform.x - target.x, player.transform.z) > 0.5; tick++) {
      const input = emptyInput();
      input.move = walker.step(world, target, 0.35, 'vehicle-door', true) ?? input.move;
      world.applyInput(input, 'keyboard');
      world.update();
      side = Math.max(side, Math.abs(player.transform.z));
      expect(Math.hypot(player.transform.x - body.transform.x, player.transform.z - body.transform.z)).toBeGreaterThanOrEqual(
        actorRadius(body) + actorRadius(player) - 0.05,
      );
    }
    expect(side).toBeGreaterThan(actorRadius(body));
    expect(Math.hypot(player.transform.x - target.x, player.transform.z)).toBeLessThan(0.5);
  } finally {
    world.dispose();
  }
});
