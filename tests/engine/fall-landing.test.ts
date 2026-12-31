import { afterEach, expect, test } from 'vitest';
import { SimWorld } from '../../src/sim/root/SimWorld';

let w: SimWorld;
afterEach(() => w.dispose());

test('somebody who fell towards a place another body holds walks away once he is up', async () => {
  w = new SimWorld();
  await w.init();
  w.loadScenario('horde-arena', 1);
  w.systems.combat!.damage.god = true;
  const id = w.systems.npcs!.civilians.spawn('cashier', { x: 8, z: 0 }),
    e = w.entities.get(id)!;
  // The residual of a planned fall: the last step to its landing, which the commit takes back every tick.
  const landing = { x: 8.1, z: 0 };
  e.transform.x = 7.95;
  e.civilian!.knockedUntil = w.tick + 30;
  e.knockbackSlide = { x: 0, z: 0, ticks: 1, to: landing };
  w.knockback.slide(e);
  expect(e.knockbackSlide, 'lying, he still settles').toBeDefined();
  e.civilian!.knockedUntil = w.tick;
  e.transform.x = 7.95;
  e.knockbackSlide!.x = e.knockbackSlide!.z = 0;
  e.knockbackSlide!.ticks = 1;
  w.knockback.slide(e);
  expect(e.knockbackSlide, 'up, he is free').toBeUndefined();
});
