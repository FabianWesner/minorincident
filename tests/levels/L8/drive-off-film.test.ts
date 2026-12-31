import { afterEach, expect, test, vi } from 'vitest';
import { l8Of } from '../../../src/levels/L8/access';
import { DriveOffView } from '../../../src/levels/L8/views/DriveOffView';
import { emptyInput } from '../../../src/core/InputFrame';
import { stateHash } from '../../../src/sim/world/stateHash';
import { loadLevel } from '../../../tools/sim-runner/load';
import { filmHost } from '../../helpers/filmScene';

afterEach(() => vi.unstubAllGlobals());

/** Everybody sits in the armoured car and she is at the wheel. Gives what was seen and the state at the end of the level. */
async function driveOff(film: boolean, skipAt = Infinity) {
  const w = await loadLevel('L8', 1),
    mission = w.systems.missions!,
    zoo = l8Of(mission)!,
    vehicles = w.systems.vehicles!;
  w.systems.combat!.damage.god = true;
  zoo.advance();
  zoo.state.nextWave = Number.MAX_SAFE_INTEGER;
  for (const arena of zoo.state.arenas) arena.phase = 3;
  mission.state.steps.sanctuary.status = mission.state.steps.escape.status = 'completed';
  mission.state.steps.depart.status = 'active';
  const car = vehicles.cars.get(zoo.state.carId)!;
  car.entity.vehicle!.passengers = zoo
    .passengers()
    .map((id, seat) => ({
      id,
      seat: seat % car.physics.def.transport!.seats.length,
      phase: 'seated' as const,
      started: 0,
      pauseUntil: 0,
      from: { ...w.entities.get(id)!.transform },
    }));
  for (const id of zoo.passengers()) Object.assign(w.entities.get(id)!, { hidden: true, passengerOf: car.entity.id });
  (vehicles as unknown as { enter(c: typeof car): void }).enter(car);
  const step = () => {
    w.applyInput(emptyInput(), 'keyboard');
    w.update();
  };
  for (let i = 0; i < 300 && !zoo.state.departureFrom; i++) step();
  expect(zoo.state.departureFrom).toBeTruthy();
  const { host, view, press, waiting } = filmHost(w),
    scene = new DriveOffView(host),
    seen: string[] = [];
  for (let i = 0; i < 470; i++) {
    if (film) {
      scene.camera();
      const size = (view.filmShot as unknown as { current: { size: string } } | undefined)?.current.size ?? 'game';
      if (seen.at(-1) !== size) seen.push(size);
      if (i === skipAt) press();
    }
    step();
  }
  scene.dispose();
  expect(view.showingFilm).toBe(false);
  expect(waiting()).toBe(0);
  const result = { seen, hash: stateHash(w.getState()) };
  w.dispose();
  return result;
}

test('watching, skipping or never having the drive out of the zoo leaves the same end of the level', async () => {
  const watched = await driveOff(true),
    skipped = await driveOff(true, 90),
    plain = await driveOff(false);
  expect(watched.seen).toEqual(['wide', 'detail', 'close', 'wide']);
  expect(skipped.seen).toEqual(['wide', 'game']);
  expect(skipped.hash).toEqual(watched.hash);
  expect(plain.hash).toEqual(watched.hash);
});
