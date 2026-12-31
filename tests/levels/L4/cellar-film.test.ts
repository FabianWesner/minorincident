import { afterEach, expect, test, vi } from 'vitest';
import { loadMission } from '../../../tools/sim-runner/load';
import { CellarFilm } from '../../../src/levels/L4/views/cellarFilm';
import { bar, descend } from '../../../src/levels/L4/war/collapse';
import { l4Of } from '../../../src/levels/L4/access';
import { filmHost, watch } from '../../helpers/filmWatch';

afterEach(() => vi.unstubAllGlobals());

async function cellar(skipAt?: number) {
  const { world, mission } = await loadMission('L4', 1);
  try {
    const war = l4Of(mission)!;
    descend(war);
    bar(war);
    const host = filmHost(world),
      stages: unknown[] = [],
      scene = new CellarFilm(Object.assign(host, { presentHeroStages() {}, presentCourierStage: (stage: unknown) => stages.push(stage) }));
    const result = watch(host, scene, () => war.s.doneAt > 0, skipAt);
    const last = stages.at(-1);
    scene.dispose();
    return { ...result, last, cleared: stages.at(-1) === undefined };
  } finally {
    world.dispose();
  }
}

test('the film in the cellar lasts until the level is won, and skipping it leaves the same game', async () => {
  const watched = await cellar(),
    skipped = await cellar(100);
  expect(watched.filmed).toBeGreaterThan(60 * 6.5);
  expect(watched.last).toHaveProperty('seat');
  expect(watched.cleared).toBe(true);
  expect(skipped.filmed).toBeLessThan(102);
  expect(skipped.last).toBeUndefined();
  expect(skipped.hash).toBe(watched.hash);
}, 180_000);
