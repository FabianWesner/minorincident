// A courier who runs straight at an infected is struck like one who stands: the aim ahead of her must not fall behind his back.
import { afterEach, expect, test } from 'vitest';
import { SimWorld } from '../../src/sim/root/SimWorld';

const worlds: SimWorld[] = [];
afterEach(() => {
  for (const w of worlds.splice(0)) w.dispose();
});

async function hitsIn(seconds: number, moveX: number): Promise<number> {
  const w = new SimWorld();
  worlds.push(w);
  await w.init();
  w.loadScenario('horde-arena', 1);
  const ai = w.systems.infected!,
    her = w.entities.get(1)!;
  for (const e of [...ai.active]) ai.release(e);
  const id = ai.spawn('infected.runner', { x: her.transform.x + 1.2, z: her.transform.z }, { state: 'chase' });
  const him = w.entities.get(id)!;
  let hits = 0;
  w.events.on('combat.hit', event => {
    if (event.type === 'combat.hit' && event.sourceId === id && event.targetId === 1) hits++;
  });
  const post = { ...her.transform };
  for (let tick = 0; tick < seconds * 60; tick++) {
    w.setInput({ move: { x: moveX, z: 0 } });
    w.update();
    her.health.current = her.health.max;
    // He bars a narrow stair: neither gives way, she keeps running at him.
    her.transform.x = post.x;
    her.transform.z = post.z;
    him.transform.x = post.x + 0.7;
    him.transform.z = post.z;
  }
  return hits;
}

test('running against the infected who bars the way is no shelter from him', async () => {
  const standing = await hitsIn(12, 0),
    pressing = await hitsIn(12, 1);
  expect(standing).toBeGreaterThan(2);
  expect(pressing).toBeGreaterThan(2);
});
