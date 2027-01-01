import { afterEach, expect, test, vi } from 'vitest';
import { l7DepartureOf, l7EncountersOf } from '../../../src/levels/L7/services';
import { DepartureView } from '../../../src/levels/L7/views/DepartureView';
import { emptyInput } from '../../../src/core/InputFrame';
import { stateHash } from '../../../src/sim/world/stateHash';
import { loadMission } from '../../../tools/sim-runner/load';
import { filmHost } from '../../helpers/filmScene';

afterEach(() => vi.unstubAllGlobals());

/** Everybody sits in the bus and it drives away. Gives what was seen and the state at the end of the level. */
async function departure(film: boolean, { skipAt = Infinity, alone = false } = {}) {
  const { world: w, mission } = await loadMission('L7', 1);
  mission.loadCheckpoint('corridor');
  const bus = l7DepartureOf(w)!,
    step = () => {
      w.applyInput(emptyInput(), 'keyboard');
      w.update();
    };
  for (const row of l7EncountersOf(w)!.state.roster) {
    const e = w.entities.get(row.id);
    if (!e || row.status !== 'following') continue;
    if (alone) row.status = 'dead';
    else {
      e.hidden = true;
      e.passengerOf = bus.state.busId;
      w.spatial.delete(e.id);
      bus.boarding.state.boarded.push(e.id);
    }
  }
  bus.state.phase = 'boarding';
  (bus as unknown as { depart(): void }).depart();
  const { host, view, press, waiting } = filmHost(w),
    scene = new DepartureView(host),
    seen: string[] = [];
  for (let i = 0; i < 630; i++) {
    if (film) {
      scene.camera();
      const size = (view.filmShot as unknown as { current: { size: string } } | undefined)?.current.size ?? 'game';
      if (i === 0) expect(view.filmShot?.clearPath?.length).toBeGreaterThan(2);
      if (size === 'close') expect(view.filmShot?.clearPath).toBeUndefined();
      if (seen.at(-1) !== size) seen.push(size);
      if (i === skipAt) press();
    }
    if (w.systems.missions!.state.phase === 'playing') step();
  }
  scene.dispose();
  expect(view.showingFilm).toBe(false);
  expect(waiting()).toBe(0);
  const result = { seen, phase: bus.state.phase, hash: stateHash(w.getState()) };
  w.dispose();
  return result;
}

test('watching, skipping or never having the film of the bus leaves the same end of the level', async () => {
  const watched = await departure(true),
    skipped = await departure(true, { skipAt: 100 }),
    plain = await departure(false);
  expect(watched.seen).toEqual(['wide', 'close', 'wide']);
  expect(watched.phase).toBe('done');
  expect(skipped.seen).toEqual(['wide', 'game']);
  expect(skipped.hash).toEqual(watched.hash);
  expect(plain.hash).toEqual(watched.hash);
});

test('she is seen climbing in and at the window also when nobody else came through', async () => {
  expect((await departure(true, { alone: true })).seen).toEqual(['wide', 'close', 'wide']);
});
