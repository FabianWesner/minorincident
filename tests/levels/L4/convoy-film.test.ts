import { afterEach, expect, test, vi } from 'vitest';
import { loadMission } from '../../../tools/sim-runner/load';
import { ConvoyFilm } from '../../../src/levels/L4/views/convoyFilm';
import { l4Of } from '../../../src/levels/L4/access';
import { filmHost, watch } from '../../helpers/filmWatch';

afterEach(() => vi.unstubAllGlobals());

async function ride(skipAt?: number) {
  const { world, mission } = await loadMission('L4', 1);
  try {
    const host = filmHost(world),
      scene = new ConvoyFilm(host),
      war = l4Of(mission)!;
    const result = watch(host, scene, () => war.s.arrivedAt > 0 && world.tick >= war.s.arrivedAt + 30, skipAt);
    if (!skipAt) expect(mission.state.subtitle?.id).toBe('L4.welcome');
    scene.dispose();
    return { ...result, hurry: !!host.view.hurry };
  } finally {
    world.dispose();
  }
}

test('the convoy film lasts as long as the ride, and skipping it leaves the same game', async () => {
  const watched = await ride(),
    skipped = await ride(120);
  expect(watched.filmed).toBeGreaterThan(60 * 10);
  expect(watched.filmed).toBeLessThan(60 * 14);
  expect(skipped.filmed).toBeLessThan(122);
  expect(skipped.unseen).toBeGreaterThan(300);
  expect(skipped.hurry).toBe(false);
  expect(skipped.hash).toBe(watched.hash);
}, 180_000);
