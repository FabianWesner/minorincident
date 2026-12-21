import { afterEach, expect, test } from 'vitest';
import { action } from '../../src/data/actions/catalog';
import { comboDefinition } from '../../src/data/meleeCombos';
import { SimWorld } from '../../src/sim/root/SimWorld';
import { installInfectedJumpProbe } from '../../tools/qa/infected-jump-probe';

const worlds: SimWorld[] = [];
afterEach(() => {
  for (const w of worlds.splice(0)) w.dispose();
});

async function axeBlow(world: SimWorld, archetype: string, combo: number, fragile: boolean) {
  world.loadScenario('horde-arena', 25);
  const ai = world.systems.infected!;
  for (const enemy of [...ai.active]) ai.release(enemy);
  const player = world.entities.get(1)!;
  Object.assign(player.transform, { x: 10, y: 0.705, z: 0 });
  world.physics.playerBody!.setTranslation(player.transform, true);
  world.spatial.set(1, 10, 0);
  player.combat!.staggerUntil = 1_000_000_000;
  world.systems.combat!.damage.god = true;
  const id = ai.spawn(archetype, { x: 12, z: 0 }, { state: 'idle', yaw: Math.PI });
  const target = world.entities.get(id)!;
  if (fragile) target.health.current = target.health.max = 10;
  target.infected!.speed = 0;
  target.infected!.cooldown = 1_000_000;
  target.combat!.staggerUntil = 1_000_000_000;
  world.update();
  const probe = installInfectedJumpProbe(world, id);
  probe.markStart();
  const beat = comboDefinition(action('weapon.fire-axe'), combo);
  let fired = false;
  const off = world.events.on(
    'sim.tick',
    () => {
      if (fired) return;
      fired = true;
      world.systems.combat!.damage.apply({
        attackId: world.tick + 1,
        actionId: 'weapon.fire-axe',
        sourceId: 1,
        targetId: id,
        origin: { x: 10, z: 0 },
        direction: { x: 1, z: 0 },
        combo,
        aim: { x: 1, z: 0 },
        base: beat.damage,
        multiplier: 1,
        type: 'melee',
        knockback: beat.knockback,
        ...(beat.knockbackTicks === undefined ? {} : { knockbackTicks: beat.knockbackTicks }),
        stagger: beat.stagger,
        ...(beat.knockdown ? { knockdown: true } : {}),
      });
    },
    4.25,
  );
  for (let tick = 0; tick < 50; tick++) world.update();
  off();
  const result = {
    authored: beat.knockback,
    net: probe.netSinceMark(),
    maxStep: probe.maxSingleTick,
    snapTicks: probe.ticks.filter(row => row.flags.snap).length,
    bigTicks: probe.ticks.filter(row => row.flags.singleTick),
    causes: probe.causes(),
  };
  probe.dispose();
  return result;
}

test('axe blows on runner, brute and armored (football) infected stay continuous and travel the authored distance', async () => {
  const world = new SimWorld();
  worlds.push(world);
  await world.init();
  for (const archetype of ['infected.runner', 'infected.brute', 'infected.armored'] as const)
    for (const combo of [0, 1, 2, 3])
      for (const fragile of archetype === 'infected.runner' ? [false, true] : [false]) {
        const row = await axeBlow(world, archetype, combo, fragile);
        const label = `${archetype} blow ${combo}${fragile ? ' lethal' : ''}`;
        expect(row.maxStep, `${label}: no tick above the 0.15 m contact limit`).toBeLessThanOrEqual(0.15 + 1e-9);
        expect(row.bigTicks, label).toEqual([]);
        expect(row.snapTicks, `${label}: no unexplained snap`).toBe(0);
        expect(row.net, `${label}: total travel within ±10% of authored knockback`).toBeGreaterThanOrEqual(row.authored * 0.9);
        expect(row.net, `${label}: total travel within ±10% of authored knockback`).toBeLessThanOrEqual(row.authored * 1.1);
        expect(
          (row.causes.knockback ?? 0) + (row.causes['knockdown-fall'] ?? 0),
          `${label}: the motion is authored knockback/fall`,
        ).toBeGreaterThan(row.authored * 0.9);
      }
}, 60_000);
