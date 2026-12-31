import { afterEach, expect, test, vi } from 'vitest';
import { loadMission } from '../../../tools/sim-runner/load';
import { barOut, DaylightFilm } from '../../../src/levels/L5/views/daylightFilm';
import { filmHost, watch } from '../../helpers/filmWatch';

afterEach(() => vi.unstubAllGlobals());

async function out(skipAt?: number) {
  const { world, mission } = await loadMission('L5', 1);
  try {
    const s = mission.state.l5!;
    mission.completeObjective('emerge');
    for (let i = 0; !s.emergedAt; i++) {
      if (i > 600) throw new Error('She stays in the cellar');
      world.update();
    }
    const host = filmHost(world),
      scene = new DaylightFilm(Object.assign(host, { presentCourierStage() {} })),
      result = watch(host, scene, () => s.searchAt > 0, skipAt);
    scene.dispose();
    return result;
  } finally {
    world.dispose();
  }
}

test('the film before the cellar is over before the search begins, and skipping it leaves the same game', async () => {
  const watched = await out(),
    skipped = await out(100);
  expect(watched.filmed).toBeGreaterThan(60 * 7.5);
  expect(watched.filmed).toBeLessThan(60 * 9.5);
  expect(watched.film).toBe(false);
  expect(skipped.filmed).toBeLessThan(102);
  expect(skipped.hash).toBe(watched.hash);
}, 180_000);

test('the film begins under her hands at the bar, which is up when the picture goes dark, and stops if she steps away', async () => {
  const { world, mission } = await loadMission('L5', 1);
  try {
    const her = world.entities.get(1)!.transform,
      { emerge } = mission.state.steps,
      scene = new DaylightFilm(Object.assign(filmHost(world), { presentCourierStage() {} })),
      { view } = scene['host'],
      go = (over: () => boolean) => {
        for (let i = 0; !over(); i++) {
          if (i > 600) throw new Error('It does not come to that');
          world.update();
          scene.update();
          view.update(her, 1 / 60);
        }
      };
    const start = { x: her.x, z: her.z };
    go(() => world.tick > 5);
    expect(view.showingFilm).toBe(false);
    expect(barOut(world)).toBe(0);
    Object.assign(her, { x: 74.66, z: -1.77 });
    go(() => emerge.interaction > 10);
    expect(view.showingFilm).toBe(true);
    Object.assign(her, start);
    go(() => !emerge.interaction);
    expect(view.showingFilm).toBe(false);
    expect(barOut(world)).toBe(0);
    Object.assign(her, { x: 74.66, z: -1.77 });
    go(() => emerge.status === 'completed');
    expect(view.showingFilm).toBe(true);
    expect(barOut(world)).toBe(1);
    go(() => !!mission.state.l5!.emergedAt);
    expect(barOut(world)).toBeUndefined();
    scene.dispose();
  } finally {
    world.dispose();
  }
}, 180_000);
