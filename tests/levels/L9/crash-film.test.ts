import { afterEach, expect, test, vi } from 'vitest';
import { l9Of } from '../../../src/levels/L9/access';
import { CrashView } from '../../../src/levels/L9/views/CrashView';
import { preset } from '../../../src/sim/progression/Campaign';
import { stateHash } from '../../../src/sim/world/stateHash';
import { loadLevel } from '../../../tools/sim-runner/load';
import { filmHost } from '../../helpers/filmScene';

afterEach(() => vi.unstubAllGlobals());

/** From the bridge head to the end of the crash. */
async function crash(film: boolean, skipAt = Infinity) {
  const w = await loadLevel('L9', 1, preset('L9-default')),
    mission = w.systems.missions!,
    crossing = l9Of(mission)!;
  mission.begin();
  for (let i = 0; i < 5; i++) w.update();
  w.systems.combat!.damage.god = true;
  mission.loadCheckpoint('outskirts-approach');
  const { host, view, press, waiting } = filmHost(w),
    scene = new CrashView(host),
    seen: string[] = [];
  let ticks = 0;
  for (; ticks < 1600 && crossing.state.phase !== 'done'; ticks++) {
    w.update();
    if (!film) continue;
    scene.camera();
    const shot = (view.filmShot as unknown as { current: { size: string } } | undefined)?.current.size ?? 'game';
    if (seen.at(-1) !== shot) seen.push(shot);
    // Once the mission has taken it away, no shot looks where it ran.
    if (shot === 'shoulder' && crossing.state.phase === 'mega-leap')
      expect(w.entities.get(crossing.driving.state.megaId)!.hidden).toBe(false);
    if (ticks === skipAt) press();
  }
  expect(crossing.state.phase).toBe('done');
  scene.dispose();
  expect(view.showingFilm).toBe(false);
  expect(waiting()).toBe(0);
  const result = { seen, ticks, hash: stateHash(w.getState()) };
  w.dispose();
  return result;
}

test('watching, skipping or never having the crash as a film leaves the same end of the level', async () => {
  const watched = await crash(true),
    skipped = await crash(true, 200),
    plain = await crash(false);
  expect(watched.seen.filter(s => s !== 'game')).toEqual(['close', 'wide', 'close', 'shoulder', 'close', 'shoulder', 'close']);
  expect(skipped.seen.at(-1)).toBe('game');
  expect(skipped.hash).toEqual(watched.hash);
  expect(plain.hash).toEqual(watched.hash);
});
