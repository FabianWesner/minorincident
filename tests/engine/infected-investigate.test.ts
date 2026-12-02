import { afterEach, expect, test } from 'vitest';
import { SimWorld } from '../../src/sim/root/SimWorld';

const worlds: SimWorld[] = [];
afterEach(() => {
  for (const w of worlds.splice(0)) w.dispose();
});

test('infected: an archetype that heard a noise walks to the heard point, then idles (never stands attracted)', async () => {
  const w = new SimWorld();
  worlds.push(w);
  await w.init();
  w.loadScenario('horde-arena', 1);
  for (const enemy of [...w.systems.infected!.active]) w.systems.infected!.release(enemy);
  w.systems.combat!.damage.god = true;
  const player = w.entities.get(1)!;
  Object.assign(player.transform, { x: 14, z: -14 });
  w.physics.playerBody!.setTranslation(player.transform, true);
  w.spatial.set(1, 14, -14);
  const riot = w.entities.get(w.systems.infected!.spawn('infected.riot', { x: -6, z: 0 }, { state: 'idle' }))!,
    b = riot.infected!,
    heard = { x: 2, z: 0 };
  // The noise answer of `reactions` (no human brain): investigate the heard point for 6 s.
  Object.assign(b, { state: 'attracted', investigate: { ...heard }, until: w.tick + 360 });
  const start = Math.hypot(riot.transform.x - heard.x, riot.transform.z - heard.z);
  for (let i = 0; i < 240 && b.state === 'attracted'; i++) w.update();
  expect(Math.hypot(riot.transform.x - heard.x, riot.transform.z - heard.z), 'it walked toward the heard point').toBeLessThan(start - 4);
  for (let i = 0; i < 200; i++) w.update();
  expect(b.state, 'the investigation ends').not.toBe('attracted');
}, 60_000);
