import { afterEach, expect, test, vi } from 'vitest';
import { loadMission } from '../../../tools/sim-runner/load';
import { StationFilm } from '../../../src/levels/L2/views/stationFilm';
import { filmHost, watch } from '../../helpers/filmWatch';

afterEach(() => vi.unstubAllGlobals());

/** From the start of the level until the captain has long said his line. `walks`: she does not stop for him. */
async function listen({ skip = false, walks = false } = {}) {
  const { world, mission } = await loadMission('L2', 1);
  try {
    const stages: unknown[] = [],
      host = Object.assign(filmHost(world), { presentCourierStage: (stage: unknown) => stages.push(stage) }),
      film = new StationFilm(host),
      her = world.entities.get(1)!.transform,
      { x } = her;
    let step = 0;
    const scene = {
      update() {
        if (walks) her.x = x + 0.1 * (++step % 2);
        film.update();
      },
    };
    const says = mission.state.steps.axe.started + 60 * 8;
    const result = watch(host, scene, () => world.tick > says + 60 * 7, skip ? says + 60 : undefined);
    film.dispose();
    return { ...result, silenced: host.view.filmLine.silent, stages, captains: film['film'].stage.roles.size };
  } finally {
    world.dispose();
  }
}

test('whoever stands and listens to the captain sees him, then her; whoever walks on is left alone, and the game stays the same', async () => {
  const watched = await listen(),
    skipped = await listen({ skip: true }),
    walked = await listen({ walks: true });
  expect(watched.filmed).toBeGreaterThan(60 * 4.5);
  expect(watched.filmed).toBeLessThan(60 * 5.5);
  expect(watched.film).toBe(false);
  expect(watched.stages.at(-1)).toBeUndefined();
  expect(watched.captains).toBe(0);
  expect(skipped.filmed).toBeLessThan(65);
  // Only the picture ends with the key: the game was never held, so the captain finishes his sentence.
  expect(skipped.silenced).toBeUndefined();
  expect(skipped.hash).toBe(watched.hash);
  expect(walked.filmed).toBe(0);
}, 180_000);
