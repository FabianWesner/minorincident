import { afterEach, expect, test, vi } from 'vitest';
import { l8Of } from '../../../src/levels/L8/access';
import { FarewellView } from '../../../src/levels/L8/views/FarewellView';
import { emptyInput } from '../../../src/core/InputFrame';
import { filmStage } from '../../../src/render/filmStage';
import { stateHash } from '../../../src/sim/world/stateHash';
import { loadLevel } from '../../../tools/sim-runner/load';
import { filmHost } from '../../helpers/filmScene';

afterEach(() => vi.unstubAllGlobals());

/** She walks up the service lane with Hale behind her, as in play; the elephant turns and breaks out. */
async function charge() {
  const w = await loadLevel('L8', 1),
    mission = w.systems.missions!,
    zoo = l8Of(mission)!;
  w.systems.combat!.damage.god = true;
  zoo.advance();
  zoo.state.nextWave = Number.MAX_SAFE_INTEGER;
  for (const arena of zoo.state.arenas) if (arena.id !== 'elephant') arena.phase = 3;
  mission.state.steps.sanctuary.status = 'completed';
  mission.state.steps.escape.status = 'active';
  zoo.state.sealedAt = 1;
  zoo.state.breachedAt = w.tick - 1800; // The opening hold is over.
  const put = (id: number, z: number) =>
    expect(w.solids.relocate(w.entities.get(id)!, { x: 95.5, z, y: 0.7 }, 'fixture.hale-lane', 3, false)).toBe(true);
  put(zoo.state.haleId, 15.8);
  put(1, 28.2);
  const elephant = w.entities.get(zoo.state.animals[2])!;
  w.solids.relocate(elephant, { x: 93.9, z: 41.4, y: elephant.transform.y }, 'fixture.elephant-yard', 3, false);
  if (!elephant.infected) w.systems.npcs!.civilians.outbreak!.infect(elephant, 1);
  for (let i = 0; i < 900 && mission.state.phase !== 'cinematic'; i++) {
    w.applyInput(emptyInput(), 'keyboard');
    w.update();
  }
  expect(mission.state.cinematic?.id, 'the elephant breaks out while Hale is with her').toBe('l8-hale');
  return { w, mission, zoo };
}

/** Plays the story shot to its end with the film, or without; gives how long it was and the state two seconds later. */
async function farewell(film: boolean, skipAt = Infinity) {
  const { w, mission, zoo } = await charge(),
    began = w.tick,
    { host, view, press, waiting } = filmHost(w),
    scene = new FarewellView(host),
    seen = new Set<string>();
  let ticks = 0;
  for (; mission.state.cinematic && ticks < 2000; ticks++) {
    if (film) {
      scene.camera();
      if (view.filmShot) seen.add((view.filmShot as unknown as { current: { size: string } }).current.size);
      if (ticks === skipAt) press();
    }
    w.applyInput(emptyInput(), 'keyboard');
    w.update();
  }
  expect(w.tick, 'the simulation stands still meanwhile').toBe(began);
  if (film) scene.camera();
  expect(view.showingFilm).toBe(false);
  expect(waiting(), 'no key is listened to any more').toBe(0);
  expect(filmStage(w).roles.size).toBe(0);
  expect(filmStage(w).tick).toBe(w.tick);
  for (let i = 0; i < 150; i++) {
    w.applyInput(emptyInput(), 'keyboard');
    w.update();
  }
  const result = { ticks, seen, hash: stateHash(w.getState()), fallen: w.entities.get(zoo.state.haleId)!.health.current };
  scene.dispose();
  w.dispose();
  return result;
}

test('watching, skipping or never having the farewell leaves the same zoo', async () => {
  const watched = await farewell(true),
    skipped = await farewell(true, 90),
    plain = await farewell(false);
  expect(watched.ticks).toBe(660);
  expect([...watched.seen]).toEqual(['wide', 'two', 'detail', 'close']);
  expect(skipped.ticks).toBeLessThan(100);
  expect(skipped.hash).toEqual(watched.hash);
  expect(plain.hash).toEqual(watched.hash);
  expect(watched.fallen, 'he is dead').toBe(0);
});
