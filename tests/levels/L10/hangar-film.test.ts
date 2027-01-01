import { afterEach, expect, test, vi } from 'vitest';
import { emptyInput } from '../../../src/core/InputFrame';
import { cureHangar, cureHangarConversation } from '../../../src/levels/L10/data/story';
import { HangarScene } from '../../../src/levels/L10/views/hangarScene';
import { HangarView } from '../../../src/levels/L10/views/HangarView';
import { filmStage } from '../../../src/render/filmStage';
import { stateHash } from '../../../src/sim/world/stateHash';
import { loadLevel } from '../../../tools/sim-runner/load';
import { filmHost } from '../../helpers/filmScene';

afterEach(() => vi.unstubAllGlobals());

const talkTicks = cureHangarConversation.reduce((sum, [, ticks]) => sum + ticks, 0);

test('every hangar shot has time on screen within the recorded conversation', () => {
  const { cuts } = new HangarScene({ her: 1, voss: 2, sam: 3, ruiz: 4 }, { sam: { x: 2, z: 0 }, ruiz: { x: 4, z: 0 } }, 0);
  for (const cut of cuts) expect(cut.seconds).toBeGreaterThan(0);
  expect(cuts.reduce((sum, cut) => sum + cut.seconds, 0)).toBeCloseTo(talkTicks / 60);
});

async function listening() {
  const w = await loadLevel('L10', 1),
    { state } = w.systems.missions!;
  w.systems.combat!.damage.god = true;
  for (const [id, step] of Object.entries(state.steps)) if (id !== 'research') step.status = step.status === 'active' ? 'completed' : step.status;
  state.steps.research.status = 'active';
  expect(w.solids.relocate(w.entities.get(1)!, { x: cureHangar.entrance.x, z: cureHangar.entrance.z + 3, y: 0.7 }, 'fixture.hangar', 3, false)).toBe(true);
  return { w, state };
}

async function talk(film: 'watched' | 'skipped' | 'none', samGone = false) {
  const { w, state } = await listening();
  const { host, view, press, waiting } = filmHost(w),
    scene = new HangarView(host),
    seen: string[] = [];
  let lost = 0,
    films = 0;
  for (let i = 0; i < 3200; i++) {
    w.applyInput(emptyInput(), 'keyboard');
    w.update();
    if (samGone && state.actors['hangar-sam']) w.entities.get(state.actors['hangar-sam'])!.health.current = 0;
    if (film === 'none') continue;
    scene.camera();
    if (view.showingFilm) {
      films++;
      if (!view.filmShot) lost++;
      const { size } = (view.filmShot as unknown as { current?: { size: string } })?.current ?? { size: '-' };
      if (seen.at(-1) !== size) seen.push(size);
    }
    if (film === 'skipped' && films === 200) press();
  }
  expect(state.states['hangar-dialogue-done']).toBe(true);
  expect(view.showingFilm).toBe(false);
  expect(waiting()).toBe(0);
  expect(filmStage(w).roles.size).toBe(0);
  const result = { hash: stateHash(w.getState()), films, lost, seen };
  scene.dispose();
  w.dispose();
  return result;
}

test('the hangar goes on the same whether its film is watched, skipped or never shown', async () => {
  const watched = await talk('watched'),
    skipped = await talk('skipped'),
    none = await talk('none');
  expect(watched.films).toBeGreaterThan(talkTicks - 22);
  expect(watched.lost, 'every shot finds a free place').toBe(0);
  expect(skipped.films).toBeLessThan(203);
  expect(skipped.hash).toBe(none.hash);
  expect(watched.hash).toBe(none.hash);
});

test('without Sam the film still has a picture for every line', async () => {
  const { films, lost } = await talk('watched', true);
  expect(films).toBeGreaterThan(talkTicks - 22);
  expect(lost).toBe(0);
});

test('she stands while Voss talks to her, a key held since before changes nothing, and a press ends the talk', async () => {
  const { w, state } = await listening(),
    { transform } = w.entities.get(1)!,
    hold = (x: number, n: number) => {
      const from = { ...transform };
      for (let i = 0; i < n; i++) {
        w.applyInput({ ...emptyInput(), move: { x, z: 0 } }, 'keyboard');
        w.update();
      }
      return Math.hypot(transform.x - from.x, transform.z - from.z);
    };
  hold(0.6, 10);
  expect(w.storyLock).not.toBeNull();
  hold(0.6, 30);
  expect(hold(0.6, 60), 'a held key neither walks nor skips').toBeLessThan(0.1);
  expect(state.states['hangar-dialogue-done']).toBeFalsy();
  hold(0, 5);
  hold(1, 3);
  expect(state.states['hangar-dialogue-done']).toBe(true);
  expect(w.storyLock).toBeNull();
  expect(Math.max(hold(1, 40), hold(-1, 60))).toBeGreaterThan(0.5);
  w.dispose();
});
