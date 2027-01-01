import { afterEach, expect, test, vi } from 'vitest';
import { loadMission } from '../../../tools/sim-runner/load';
import { l2Of } from '../../../src/levels/L2/access';
import { BridgeFilm } from '../../../src/levels/L2/views/bridgeFilm';
import { filmHost, watch } from '../../helpers/filmWatch';

afterEach(() => vi.unstubAllGlobals());

/** She comes in at the police line and the gate shuts behind her. */
async function bridge(skipAt?: number) {
  const { world, mission } = await loadMission('L2', 1);
  try {
    if (!world.tick) world.update();
    const l2 = l2Of(mission)!,
      s = mission.state.l2!;
    l2.completed('doors');
    for (let i = 0; i < 60; i++) world.update();
    Object.assign(world.entities.get(1)!.transform, { x: 79.5, z: 30 });
    world.spatial.set(1, 79.5, 30);
    l2.advance();
    const host = filmHost(world),
      scene = new BridgeFilm(host);
    for (let i = 0; !s.gateClosedAt; i++) {
      if (i > 600) throw new Error('The gate stays open');
      world.update();
    }
    const shut = world.tick,
      result = watch(host, scene, () => !!mission.state.states.crossed, skipAt);
    // The card is up.
    mission.state.phase = 'result';
    scene.update();
    scene.dispose();
    return { ...result, film: host.view.showingFilm, lasted: world.tick - shut };
  } finally {
    world.dispose();
  }
}

test('the gate at the bridge closes in a film until the card comes, and the game is the same if it is skipped', async () => {
  const watched = await bridge(),
    skipped = await bridge(90);
  expect(watched.lasted).toBeGreaterThanOrEqual(60 * 6);
  expect(watched.lasted).toBeLessThan(60 * 12);
  // No picture of her standing about between the film and the card.
  expect(watched.filmed).toBeGreaterThan(watched.lasted - 5);
  expect(watched.film).toBe(false);
  expect(skipped.filmed).toBeLessThan(92);
  expect(skipped.hash).toBe(watched.hash);
}, 180_000);
