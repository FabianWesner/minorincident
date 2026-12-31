/** What she runs into: a crate is heavy and does not travel at her side, a bin or a cone is knocked over and stays behind. */
import { beforeAll, describe, expect, it } from 'vitest';
import '../../src/debug/scenarios';
import { barricadeScenarios } from '../../src/debug/scenarios/barricades';
import { emptyInput } from '../../src/core/InputFrame';
import { survivor } from '../../src/data/survivor';
import { SimWorld } from '../../src/sim/root/SimWorld';

/** Ten seconds straight on past `asset`, `off` metres beside its middle. */
async function run(assetId: string, off: number, yaw = 0) {
  const yard = barricadeScenarios['prop-yard'] as { physicsProps?: object[] },
    were = yard.physicsProps;
  yard.physicsProps = [{ assetId, x: 0, z: 0, yaw }];
  const w = new SimWorld();
  await w.init();
  w.loadScenario('prop-yard');
  yard.physicsProps = were;
  const { transform } = w.entities.get(1)!,
    item = w.systems.props!.items[0];
  w.physics.playerBody!.setTranslation({ x: -3, y: 0.705, z: off }, true);
  Object.assign(transform, { x: -3, z: off });
  let leans = 0,
    slowest = Infinity;
  for (let t = 0; t < 600; t++) {
    const input = emptyInput(),
      x = transform.x;
    input.move.x = 1;
    w.setInput(input);
    w.update();
    if (!w.systems.props!.pushed) continue;
    leans++;
    if (leans > 30) slowest = Math.min(slowest, (transform.x - x) * 60);
  }
  const { p, q } = item.pose,
    went = { moved: Math.hypot(p[0], p[2]), her: transform.x, leans, slowest, upright: 1 - 2 * (q[0] ** 2 + q[2] ** 2) };
  w.dispose();
  return went;
}

describe('what she runs into', () => {
  let crate: Awaited<ReturnType<typeof run>>;
  beforeAll(async () => {
    crate = await run('prop.crates', 0);
  });
  it('a big crate goes at a crawl, with her weight behind it', () => {
    expect(crate.leans).toBeGreaterThan(300);
    expect(crate.slowest).toBeLessThan(survivor.speed / 2);
    expect(crate.moved).toBeLessThan(18);
    expect(crate.moved).toBeGreaterThan(5);
  });
  it('past its corner, she runs on and it stays', async () => {
    const past = await run('prop.crates', 0.8);
    expect(past.moved).toBeLessThan(1);
    expect(past.her).toBeGreaterThan(35);
  });
  it('off its middle it turns away instead of going along', async () => {
    const beside = await run('prop.crates', 0.4);
    expect(beside.moved).toBeLessThan(5);
    expect(beside.her - beside.moved).toBeGreaterThan(10);
  });
  it.each(['prop.trash-bin', 'prop.traffic-cone'])('%s is knocked over and left behind', async asset => {
    for (const off of [0.05, 0.25]) {
      const light = await run(asset, off);
      expect(light.moved).toBeGreaterThan(0.3);
      expect(light.moved).toBeLessThan(4);
      expect(light.her).toBeGreaterThan(35);
      expect(light.leans).toBe(0);
    }
  });
  it('a bin lies there afterwards', async () => {
    expect((await run('prop.trash-bin', 0.1)).upright).toBeLessThan(0.7);
  });
});
