import { expect, test } from 'vitest';
import { loadLevel } from '../../../tools/sim-runner/load';
import { preset } from '../../../src/sim/progression/Campaign';
import { l9Of } from '../../../src/levels/L9/access';
import { storyFrameContains } from '../../../src/levels/L9/storyFrame';
import { dHypot } from '../../../src/core/deterministicMath';

/** PO 2026-12-17 on the bridge crash: "The Mega jumped onto my roof, rode along over the bridge, and now he's gone again.",
 * "when I was already standing, my character suddenly falls down", "Korgi apparently wasn't in the car and is now flying over the bridge". */
for (const dogOutside of [false, true])
  test(`L9 crash ending: one fall, the Mega thrown off and gone only out of frame, the dog beside her${dogOutside ? ' (dog left outside)' : ''}`, async () => {
    const world = await loadLevel('L9', 1, preset('L9-default'), 0, { quality: 'low' });
    try {
      const m = world.systems.missions!,
        l9 = l9Of(m)!;
      m.begin();
      for (let i = 0; i < 5; i++) world.update();
      world.systems.combat!.damage.god = true;
      m.loadCheckpoint('outskirts-approach');
      const dog = [...world.entities.iterate()].find(e => e.companion)!;
      if (dogOutside) {
        const car = world.entities.get(l9.state.carId)!;
        car.vehicle!.passengers = car.vehicle!.passengers!.filter(p => p.id !== dog.id);
        delete dog.passengerOf;
        dog.hidden = false;
        Object.assign(dog.transform, { x: 470, y: 0.3, z: 3 });
      }
      const p = world.entities.get(1)!,
        mega = world.entities.get(l9.driving.state.megaId)!;
      let impactAt: number | undefined, wasVisible = false, leftAt: number | undefined;
      for (let i = 0; i < 1600 && l9.state.phase !== 'done'; i++) {
        world.update();
        const phase = l9.state.phase;
        if (phase === 'approach' || phase === 'fall')
          expect(dog.passengerOf === l9.state.carId || dog.transform.x < 482, 'the dog is aboard or waits at the bridge head, never on the span').toBe(true);
        if (phase === 'impact' && impactAt === undefined) impactAt = world.tick;
        if (['impact', 'dazed'].includes(phase)) expect(p.survivor!.animation, `${phase}: she lies from the impact on`).toBe('knockdown');
        if (impactAt !== undefined && ['impact', 'dazed', 'rise', 'mega-exit', 'mega-roar'].includes(phase)) {
          expect(mega.hidden, `${phase}: the Mega stays in view`).toBe(false);
          expect(dog.hidden || dog.passengerOf !== undefined, 'the dog is out with her').toBe(false);
          expect(dHypot(dog.transform.x - p.transform.x, dog.transform.z - p.transform.z)).toBeLessThan(2);
          expect(dog.transform.y).toBeCloseTo((world.systems.districts!.groundHeight(dog.transform.x, dog.transform.z) ?? 0) + 0.3, 1);
        }
        if (!mega.hidden) wasVisible = true;
        else if (wasVisible && leftAt === undefined && impactAt !== undefined) {
          leftAt = world.tick;
          expect(storyFrameContains(l9.cameraPose()!, { ...mega.transform, y: 0 }, 4), 'removed outside the story shot').toBe(false);
        }
      }
      expect(l9.state.phase).toBe('done');
      expect(impactAt).toBeDefined();
      expect(leftAt, 'the Mega runs off after the roar').toBeGreaterThan(impactAt! + 300);
      expect(mega.transform.x, 'it ran east toward the city').toBeGreaterThan(545);
    } finally {
      world.dispose();
    }
  }, 120_000);
