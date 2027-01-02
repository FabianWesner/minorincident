import { afterEach, expect, test, vi } from 'vitest';
import { l6Of } from '../../../src/levels/L6/access';
import { levelSixPresentation } from '../../../src/levels/L6/presentation';
import { NightView } from '../../../src/levels/L6/views/NightView';
import { NightScene } from '../../../src/levels/L6/views/nightScene';
import { emptyInput } from '../../../src/core/InputFrame';
import { filmStage } from '../../../src/render/filmStage';
import { stateHash } from '../../../src/sim/world/stateHash';
import { loadLevel } from '../../../tools/sim-runner/load';
import { filmHost } from '../../helpers/filmScene';

afterEach(() => vi.unstubAllGlobals());

test('the count points at survivors, even when only one came out with Marcus', () => {
  const scene = new NightScene({ her: 1, counts: 2, others: [3] }, { x: 270, z: 15 }, 3.9);
  for (const t of [5.2, 5.6, 6, 6.4]) {
    const roles = new Map(scene.roles(t, 0));
    expect(roles.get(2)?.watch).toBe(3);
    expect(roles.get(1)?.watch).toBe(3);
  }
});

/** Everybody has come up into the street; the story shot of the night begins. */
async function night(film: boolean, { skipAt = Infinity, alone = false } = {}) {
  const w = await loadLevel('L6', 1),
    mission = w.systems.missions!,
    state = l6Of(mission)!.s;
  w.systems.combat!.damage.god = true;
  for (const id of ['shelter', 'stop', 'retreat']) mission.completeObjective(id);
  state.phase = 'exit';
  const put = (id: number, x: number, z: number) => w.solids.relocate(w.entities.get(id)!, { x, z, y: w.systems.districts!.groundHeight(x, z) + 0.7 }, 'fixture.night', 3, false);
  for (const [n, row] of state.survivors.entries()) {
    if (alone) {
      w.entities.get(row.id)!.health.current = 0;
      row.status = 'dead';
    } else {
      row.status = 'out';
      put(row.id, 270 + Math.floor(n / 6) * 1.2, 12 + (n % 6) * 1.2);
    }
  }
  const objective = levelSixPresentation.objective!;
  if (alone) {
    state.strayed = true;
    for (const phase of ['retreat', 'exit'] as const) {
      state.phase = phase;
      expect(objective.text!(mission, 'Cover the retreat')).toBe('Reach the street');
    }
    state.strayed = false;
  }
  put(1, 266, 16);
  const step = () => {
    w.applyInput(emptyInput(), 'keyboard');
    w.update();
  };
  for (let i = 0; i < 300 && !mission.state.cinematic; i++) step();
  expect(mission.state.cinematic?.id).toBe('night');
  const began = w.tick,
    { host, view, press, waiting } = filmHost(w),
    scene = new NightView(host),
    seen: string[] = [];
  let ticks = 0,
    counted = 0;
  for (; mission.state.cinematic && ticks < 2000; ticks++) {
    if (film) {
      scene.camera();
      const size = (view.filmShot as unknown as { current: { size: string } } | undefined)?.current.size ?? 'game';
      if (seen.at(-1) !== size) seen.push(size);
      counted = Math.max(counted, filmStage(w).roles.size);
      if (ticks === skipAt) press();
    }
    step();
  }
  expect(w.tick, 'the simulation stands still meanwhile').toBe(began);
  if (film) scene.camera();
  expect(view.showingFilm).toBe(false);
  expect(waiting()).toBe(0);
  expect(filmStage(w).roles.size).toBe(0);
  expect(objective.resultCard!(mission)?.detail.includes('group')).toBe(!alone);
  const result = { ticks, seen, counted, phase: mission.state.phase, hash: stateHash(w.getState()) };
  scene.dispose();
  w.dispose();
  return result;
}

test('watching, skipping or never having the night film leaves the same group in the street', async () => {
  const watched = await night(true),
    skipped = await night(true, { skipAt: 60 }),
    plain = await night(false);
  expect(watched.seen).toEqual(['wide', 'close', 'two', 'close']);
  expect(watched.counted, 'she, Marcus and four others').toBe(6);
  expect(watched.ticks / 60).toBeCloseTo(8.2, 1);
  expect(skipped.ticks).toBeLessThan(70);
  expect(skipped.hash).toEqual(watched.hash);
  expect(plain.hash).toEqual(watched.hash);
});

test('nobody else left: she comes up alone', async () => {
  const { seen, counted } = await night(true, { alone: true });
  expect(seen).toEqual(['wide', 'close']);
  expect(counted).toBe(1);
});
