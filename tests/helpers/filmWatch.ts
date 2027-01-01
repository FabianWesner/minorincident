import { vi } from 'vitest';
import { viewProbes } from '../../src/presentation/ViewQa';
import { View } from '../../src/render/View';
import { unloadedCast } from './unloadedCast';
import type { LevelViewHost } from '../../src/render/levelView';
import type { SimWorld } from '../../src/sim/root/SimWorld';
import { stateHash } from '../../src/sim/world/stateHash';

/** What a film scene needs of the page and of GameView, around a world without either. */
export function filmHost(world: SimWorld): LevelViewHost {
  viewProbes.figures ??= {} as NonNullable<typeof viewProbes.figures>;
  const page = new EventTarget();
  vi.stubGlobal('window', page);
  vi.stubGlobal('KeyboardEvent', class extends Event {});
  const view = new View();
  view.reset(world.entities.get(1)!.transform);
  unloadedCast(world, view);
  return { world, view, districts: () => undefined, npcs: () => null, vfx: () => null, postEffect() {}, presentCourierStage() {}, character: () => null } as unknown as LevelViewHost;
}

/** Plays on until `over`, as the game does: a step of the story, then the scene's camera. With `skipAt` a key is pressed after so many steps. */
export function watch(host: LevelViewHost, scene: { update(): void }, over: () => boolean, skipAt = Infinity) {
  const { world, view } = host;
  let filmed = 0,
    steps = 0,
    unseen = 0;
  const step = () => {
    world.update();
    scene.update();
    view.update(world.entities.get(1)!.transform, 1 / 60);
    steps++;
  };
  scene.update();
  while (!over()) {
    if (steps > 60 * 60) throw new Error('The scene does not end');
    if (steps === skipAt) window.dispatchEvent(new Event('keydown'));
    if (view.hurry) {
      const from = steps;
      // One step at a time, so that it can stop where the watched run stops.
      view.runUnseen(step, 0);
      if (steps === from) step();
      unseen++;
    } else step();
    if (view.filmShot) filmed++;
  }
  return { filmed, unseen, steps, hash: stateHash(world.getState()), film: view.showingFilm };
}
