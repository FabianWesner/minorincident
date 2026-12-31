import { afterEach, expect, test, vi } from 'vitest';
import { ClosingView } from '../../../src/levels/L10/views/ClosingView';
import { ReleaseView } from '../../../src/levels/L10/views/ReleaseView';
import { l10PursuitOf } from '../../../src/levels/L10/services';
import { emptyInput } from '../../../src/core/InputFrame';
import { filmStage } from '../../../src/render/filmStage';
import { decodeSave } from '../../../src/sim/progression/Save';
import { stateHash } from '../../../src/sim/world/stateHash';
import { readFixture } from '../../../tools/qa/fixture-io';
import { loadLevel } from '../../../tools/sim-runner/load';
import { filmHost } from '../../helpers/filmScene';

afterEach(() => vi.unstubAllGlobals());

/** The charge is done and the Mega lies dead in the yard; she releases the cure. Gives the state 13 seconds later. */
async function release(film: boolean, { skipAt = Infinity, head = true } = {}) {
  const decoded = decodeSave(JSON.stringify(readFixture('tests/fixtures/saves/qa/l10-dispersal-console.json.gz').campaign));
  if (decoded.status !== 'ok') throw new Error('fixture');
  const w = await loadLevel('L10', 1, decoded.save),
    mission = w.systems.missions!;
  mission.loadResume(decoded.save.levelResume!);
  w.systems.combat!.damage.god = true;
  const { states, counters } = mission.state;
  states['twist-bravo'] = states['twist-reaction'] = states['legacy-finale'] = false;
  counters['twist-stage'] = 0;
  for (const name of ['charge-active', 'charge-ready', 'finale-beats-ready', 'mega-arrived', 'breaker-1-tripped', 'breaker-2-tripped', 'breaker-1-reset', 'breaker-2-reset'])
    states[name] = true;
  counters['charge-ticks'] = 3600;
  const console = mission.def.anchors['cure-console'],
    mega = l10PursuitOf(w)!.entity()!,
    id = mega.id;
  const put = (e: typeof mega, x: number, z: number) => w.solids.relocate(e, { x: console.x + x, y: e.transform.y, z: console.z + z }, 'fixture.release', 3, false);
  put(w.entities.get(1)!, 0.2, 1.1);
  put(mega, 6, 4);
  mega.hidden = false;
  mega.health.current = 0;
  if (!head) mega.body = { ...mega.body!, missing: ['head'] };
  const step = (interact = false) => {
    w.applyInput({ ...emptyInput(), interact }, 'keyboard');
    w.update();
  };
  for (let i = 0; i < 200 && !mission.state.cureFront; i++) step(i > 30);
  expect(mission.state.cureFront).toBeDefined();
  const { host, view, press, waiting } = filmHost(w),
    scene = new ReleaseView(host),
    cuts: [number, string][] = [],
    lines = new Set<string>();
  let last: unknown;
  for (let i = 0; i < 780; i++) {
    if (film) {
      scene.camera();
      const shot = view.filmShot && (view.filmShot as unknown as { current: { size: string } }).current;
      if (shot !== last) cuts.push([i, shot?.size ?? 'game']);
      last = shot;
      const line = view.filmLine.at(w.tick);
      if (line) lines.add(line);
      if (i === skipAt) press();
    }
    step();
  }
  expect(view.showingFilm).toBe(false);
  expect(waiting(), 'no key is listened to any more').toBe(0);
  expect(filmStage(w).roles.size).toBe(0);
  // On to the steps in the morning: as far as the view going up over the land.
  mission.state.cureFront!.elapsed = 45 * 60 - 1;
  const steps = new ClosingView(host),
    morning: string[] = [];
  for (let i = 0; i < 330; i++) {
    step();
    if (!film) continue;
    steps.camera();
    const size = (view.filmShot as unknown as { current: { size: string } } | undefined)?.current.size ?? 'game';
    if (morning.at(-1) !== size) morning.push(size);
    if (skipAt < Infinity && i === 30) press();
  }
  steps.dispose();
  expect(waiting()).toBe(0);
  const result = { hash: stateHash(w.getState()), morning, cuts, lines: [...lines], woke: mission.state.states['twist-bravo'], him: w.entities.get(id)?.civilian?.model };
  scene.dispose();
  w.dispose();
  return result;
}

test('watching, skipping or never having the release film leaves the same ending; the soldier wakes in it', async () => {
  const watched = await release(true),
    skipped = await release(true, { skipAt: 300 }),
    plain = await release(false);
  expect(watched.woke).toBe(true);
  expect(watched.him).toBe('npc.national-guard');
  expect(watched.cuts.map(([, size]) => size)).toEqual(['detail', 'close', 'wide', 'detail', 'close', 'two', 'game']);
  expect(watched.lines[0]).toMatch(/I was still running/);
  expect(watched.morning).toEqual(['two', 'close', 'game']);
  expect(skipped.cuts.at(-1)![0]).toBeLessThan(303);
  expect(skipped.morning).toEqual(['two', 'game']);
  expect(skipped.hash).toEqual(watched.hash);
  expect(plain.hash).toEqual(watched.hash);
});

test('a Mega without its head stays dead: she stands in the light until the wave goes on', async () => {
  const { cuts, lines, woke } = await release(true, { head: false });
  expect(woke).toBe(false);
  expect(lines).toEqual([]);
  expect(cuts.map(([, size]) => size)).toEqual(['detail', 'close', 'wide', 'game']);
});
