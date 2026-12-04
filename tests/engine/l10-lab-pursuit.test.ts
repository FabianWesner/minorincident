import { expect, test, vi } from 'vitest';
import { emptyInput } from '../../src/core/InputFrame';
import { sampleMega, megaReport, megaReference } from '../../src/levels/L10/labProbes';
import type { LabMegaProbe } from '../../src/sim/level/labFixture';
import { setupFixture } from '../../src/levels/L10/labFixtures';
import { l10PursuitOf } from '../../src/levels/L10/services';
import { SimWorld } from '../../src/sim/root/SimWorld';

test('bare lab pursuit advances through coarse residency into detailed movement', async () => {
  const world = new SimWorld();
  await world.init();
  try {
    world.loadScenario('horde-arena', 10);
    expect(world.level).toBeNull();
    const ai = world.systems.infected!;
    vi.spyOn(ai.director, 'update').mockImplementation(() => {});
    const courier = world.entities.get(1)!;
    Object.assign(courier.transform, { x: 18, z: 0 });
    world.physics.playerBody!.setTranslation(courier.transform, true);
    let probe: LabMegaProbe | null = null;
    setupFixture(
      world,
      {
        megaAlpha: {
          at: [-46, 2],
          resident: [
            [-35, -70],
            [70, 70],
          ],
        },
      },
      {
        vehicles: new Map(),
        teleport: () => {},
        registerActor: () => {},
        frame: () => world.tick,
        setCampaign: () => {},
        setMegaProbe: value => { probe = value; },
        setGunProbe: () => {},
        setCureProbe: () => {},
      },
    );
    const pursuit = l10PursuitOf(world)!,
      actor = pursuit.entity()!;
    expect(pursuit.state.mode).toBe('coarse');
    let detailed = false,
      arrived = false;
    for (let tick = 0; tick < 1500; tick++) {
      world.applyInput(emptyInput(), 'keyboard');
      world.update();
      detailed ||= pursuit.state.mode === 'detailed';
      arrived ||= pursuit.distance() < 12;
    }
    expect(detailed, 'the bare fixture must run its level-owned pursuit movement hook').toBe(true);
    expect(actor.transform.x).toBeGreaterThan(-35);
    expect(arrived, 'the pursuer must reach its ordinary close-range brain').toBe(true);
    sampleMega(world, probe, 1500);
    expect(megaReport(world, probe)?.samples).toHaveLength(1);
    const model = actor.infected!.model, before = structuredClone(pursuit.state);
    const models = new Map<number, string | undefined>();
    megaReference(world, models, true);
    megaReference(world, models, true);
    expect(actor.infected!.model).toBe('inf.alpha');
    megaReference(world, models, false);
    expect(actor.infected!.model).toBe(model);
    expect(models.size).toBe(0);
    expect(pursuit.state).toEqual(before);
  } finally {
    world.dispose();
  }
});

test('Alpha special admission keeps its claim when support admission nests on the same actor', async () => {
  const world = new SimWorld();
  await world.init();
  try {
    world.loadScenario('horde-arena', 10);
    const ai = world.systems.infected!;
    ai.events.on('alpha.special.considering', event => {
      if (event.type !== 'alpha.special.considering') return;
      ai.completeAlphaSpecial(event.actorId, true);
      expect(ai.prepareSupport(event.actorId, event.targetId)).toBe(false);
    });
    ai.events.on('support.considering', event => {
      if (event.type === 'support.considering') ai.completeSupport(event.actorId, false);
    });
    expect(ai.prepareAlphaSpecial(999, 1)).toBe(true);
  } finally { world.dispose(); }
});
