/** On the cargo bike nothing loose stops her: crates, bins and carts fly aside and she rides on. */
import { expect, it } from 'vitest';
import '../../src/debug/scenarios';
import { barricadeScenarios } from '../../src/debug/scenarios/barricades';
import { emptyInput } from '../../src/core/InputFrame';
import { SimWorld } from '../../src/sim/root/SimWorld';

/** Rides for five seconds straight at `asset`, `off` metres beside its middle. */
async function ride(assetId: string, off: number) {
  const yard = barricadeScenarios['prop-yard'] as { physicsProps?: object[] },
    were = yard.physicsProps;
  yard.physicsProps = [{ assetId, x: 0, z: 0, yaw: 0 }];
  const w = new SimWorld();
  await w.init();
  w.loadScenario('prop-yard');
  yard.physicsProps = were;
  const { transform } = w.entities.get(1)!,
    bike = w.systems.vehicles!.bicycle,
    item = w.systems.props!.items[0],
    at = { x: -14, y: 0.705, z: off };
  w.physics.playerBody!.setTranslation(at, true);
  Object.assign(transform, { x: at.x, z: at.z });
  bike.spawn({ x: at.x, z: at.z }, 0);
  const press = emptyInput();
  press.interact = true;
  w.setInput(press);
  w.update();
  let slowest = Infinity;
  for (let t = 0; t < 300; t++) {
    const input = emptyInput();
    input.move.x = 1;
    w.setInput(input);
    w.update();
    if (transform.x > -4 && transform.x < 4) slowest = Math.min(slowest, bike.entity!.bicycle!.speed);
  }
  const [x, , z] = item.pose.p,
    went = { riding: bike.riding, her: transform.x, slowest, aside: Math.abs(z - off), moved: Math.hypot(x, z) };
  w.dispose();
  return went;
}

it.each(['prop.crates', 'prop.trash-bin', 'prop.shopping-cart'])('%s is thrown aside', async asset => {
  for (const off of [0, 0.3]) {
    const went = await ride(asset, off);
    expect(went.riding).toBe(true);
    expect(went.slowest).toBeGreaterThan(2);
    expect(went.her).toBeGreaterThan(12);
    expect(went.moved).toBeGreaterThan(0.5);
  }
});
