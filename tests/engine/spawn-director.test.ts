// Spawn/pressure admission: the director decides where and when every wave, migration, revival and house resident
// appears (offscreen, clear of the courier and colliders, inside the caps). All levels' pressure goes through it.
import { afterEach, expect, test } from 'vitest';
import { Matrix4, Vector3 } from 'three';
import { View } from '../../src/render/View';
import { missionControls } from '../../src/sim/missions/controls';
import { SimWorld } from '../../src/sim/root/SimWorld';
import type { SpawnDirector } from '../../src/sim/ai/SpawnDirector';
import { loadLevel } from '../../tools/sim-runner/load';
import { l8Of } from '../../src/levels/L8/access';

const worlds: SimWorld[] = [];
afterEach(() => {
  for (const w of worlds) w.dispose();
  worlds.length = 0;
});
async function arena() {
  const w = new SimWorld();
  worlds.push(w);
  await w.init();
  w.loadScenario('horde-arena');
  return w;
}
const step = (w: SimWorld, n: number) => {
  for (let i = 0; i < n; i++) w.update();
};
const spawn = (w: SimWorld, role: string, x: number, z = 0, state: 'chase' | 'idle' = 'chase') =>
  w.entities.get(w.systems.infected!.spawn(`infected.${role}`, { x, z }, { state }))!;

test('placement: never inside the courier radius, the expanded camera volume (also at max zoom) or a collider', async () => {
  const w = await arena(),
    d = w.systems.infected!.director;
  expect(d.safe('infected.runner', { x: 0, z: 17.9 })).toBe(false);
  expect(d.visible({ x: 34, z: 0 })).toBe(true);
  d.request('infected.runner', { x: 48, z: 0 });
  d.request('infected.runner', { x: 0, z: 0 });
  d.request('infected.runner', { x: 60, z: 0 });
  step(w, 1);
  expect(w.systems.infected!.active).toHaveLength(1);
  expect(d.queue).toHaveLength(2);
  const e = w.systems.infected!.active[0];
  expect(Math.hypot(e.transform.x, e.transform.z)).toBeGreaterThanOrEqual(18);
  expect(d.visible(e.transform)).toBe(false);
  expect(w.systems.infected!.nav.clear(e.transform.x, e.transform.z, e.combat!.radius)).toBe(true);
  // With a narrow camera, an offscreen clear cell still needs 18 m from the courier.
  const narrow = await arena(),
    nd = narrow.systems.infected!.director;
  nd.camera.halfWidth = 5;
  nd.camera.halfDepth = 5;
  expect(nd.offscreen({ x: 0, z: 12 })).toBe(true);
  expect(nd.safe('infected.runner', { x: 0, z: 12 })).toBe(false);
  expect(nd.safe('infected.runner', { x: 0, z: 19 })).toBe(true);

  const ortho = new Matrix4()
    .makeOrthographic(-20, 20, 20, -20, 0.1, 100)
    .multiply(new Matrix4().makeRotationX(Math.PI / 2))
    .multiply(new Matrix4().makeTranslation(0, -50, 0));
  d.setFrustum(ortho.elements);
  expect(d.visible({ x: 21.9, z: 0 })).toBe(true);
  expect(d.visible({ x: 22.1, z: 0 })).toBe(false);
  expect(d.inPlayerView({ x: 24, z: 0 }, 30, 1)).toBe(false);
  expect(d.inPlayerView({ x: 24, z: 0 }, 30, 1, 5)).toBe(true);
  expect(d.inPlayerView({ x: 26, z: 0 }, 30, 1, 5)).toBe(false);

  const z = await arena(),
    director = z.systems.infected!.director,
    view = new View();
  view.resize(1600, 900);
  view.reset({ x: 0, z: 0 });
  const defaultRadius = view.getState().radius;
  view.zoom(Math.log(0.5), true);
  expect(view.getState().radius).toBeCloseTo(defaultRadius / 2, 8);
  const closePosition = view.camera.position.toArray();
  view.present(0);
  expect(view.camera.position.toArray()).toEqual(closePosition);
  view.zoom(Math.log(2), true);
  expect(view.getState().radius).toBeCloseTo(defaultRadius, 8);
  expect(view.camera.position.distanceTo(new Vector3(...view.getState().focus))).toBeCloseTo(defaultRadius, 8);
  const widePosition = view.camera.position.toArray();
  view.present(0);
  expect(view.camera.position.toArray()).toEqual(widePosition);
  const projection = new Matrix4();
  const sync = () =>
    director.setFrustum(
      projection.multiplyMatrices(view.simCamera.projectionMatrix, view.simCamera.matrixWorldInverse).elements,
      view.simCamera.position,
    );
  const at = { x: -19, z: 0 };
  sync();
  expect(director.offscreen(at)).toBe(true);
  view.zoom(100);
  view.update({ x: 0, z: 0 }, 2);
  sync();
  const screen = new Vector3(at.x, 0.7, at.z).project(view.simCamera);
  expect(Math.abs(screen.x)).toBeLessThan(1);
  director.request('infected.runner', at);
  step(z, 1);
  expect(director.queue).toHaveLength(1);
  expect(z.systems.infected!.active).toHaveLength(0);
  view.zoom(-100);
  view.update({ x: 0, z: 0 }, 2);
  sync();
  step(z, 1);
  expect(director.queue).toHaveLength(0);
  expect(z.systems.infected!.active).toHaveLength(1);
});

/** Queue `count` chasing runners on a 52 m ring around the origin (16 points, outside the default camera envelope). */
function wave(d: SpawnDirector, count: number): void {
  for (let i = 0; i < count; i++)
    d.request(
      'infected.runner',
      { x: Math.cos(((i % 16) * Math.PI) / 8) * 52, z: Math.sin(((i % 16) * Math.PI) / 8) * 52 },
      { state: 'chase' },
    );
}

test('caps: waves queue and resume inside the cap; reserved slots wait for residents; revivals never exceed the cap', async () => {
  {
    const w = await arena(),
      d = w.systems.infected!.director,
      p = w.systems.infected!.population;
    wave(d, 230);
    step(w, 1);
    expect(p.living).toBe(p.cap);
    expect(d.queue.length).toBe(230 - p.cap);
    for (const e of w.systems.infected!.active) e.health.current = 0;
    step(w, 1);
    expect(p.living).toBe(Math.min(p.cap, 230 - p.cap));
  }
  const r = await arena(),
    d = r.systems.infected!.director,
    p = r.systems.infected!.population;
  p.levelCap = 6;
  p.reserve('test', 2);
  wave(d, 6);
  step(r, 1);
  expect(p.cap).toBe(6);
  expect(p.living).toBe(4);
  expect(d.queue).toHaveLength(2);
  p.release('test');
  step(r, 1);
  expect(p.living).toBe(6);
  expect(d.queue).toHaveLength(0);

  const n = await arena(),
    ai = n.systems.infected!,
    runner = spawn(n, 'runner', 2, 0, 'idle');
  runner.health.current = 0;
  ai.down(runner, false);
  const nurse = spawn(n, 'nurse', 1);
  ai.population.levelCap = 1;
  step(n, 25);
  expect(ai.population.living).toBe(1);
  expect(runner.health.current).toBe(0);
  expect(nurse.infected!.reviveUsed).toBe(false);
  ai.population.levelCap = 2;
  step(n, 100);
  expect(ai.population.living).toBe(2);
  expect(runner.health.current).toBe(runner.health.max);

  const zoo = await loadLevel('L8', 1);
  worlds.push(zoo);
  zoo.systems.missions!.begin();
  const zd = zoo.systems.infected!.population,
    outbreak = l8Of(zoo.systems.missions!)!;
  zd.levelCap = 0;
  expect(() => outbreak.advance()).not.toThrow();
  expect(outbreak.state.arrivals).toHaveLength(0);
  zd.levelCap = 200;
  step(zoo, 4);
  expect(outbreak.state.arrivals.length, 'blocked gate cohorts retry when capacity returns').toBeGreaterThan(0);
});

test('pooling: spawn/kill cycles reuse prewarmed records, keep every corpse, and refresh borrowed collision radii', async () => {
  const w = await arena(),
    ai = w.systems.infected!,
    allocated = ai.counters.allocated,
    records = new Set(ai.pool);
  w.systems.combat!.damage.god = true;
  missionControls(w).teleport('player', { x: 40, z: 40 });
  let reused = true;
  for (let tick = 0; tick < 3600; tick++) {
    if (tick % 600 === 0) for (const e of ai.active) e.health.current = 0;
    w.update();
    if (tick % 600 === 0) for (let i = 0; i < 150; i++) spawn(w, 'runner', (i % 15) - 7, 10 + Math.floor(i / 15), 'idle');
    for (const e of ai.active) reused = records.has(e) && reused;
  }
  expect(reused).toBe(true);
  expect(ai.counters.allocated).toBe(allocated);
  expect([...w.entities.iterate()].filter(e => e.corpse)).toHaveLength(750);

  const r = await arena(),
    runner = spawn(r, 'runner', 10, 0, 'idle');
  step(r, 1);
  expect(r.systems.player!.locomotion.crowd[0].radius).toBe(0.35);
  const corpseId = runner.id;
  runner.health.current = 0;
  runner.squashed = true;
  step(r, 2762);
  expect(r.entities.get(corpseId)?.squashed).toBe(true);
  const gorilla = spawn(r, 'gorilla', 10, 0, 'idle');
  expect(gorilla).toBe(runner);
  expect(gorilla.squashed).toBeUndefined();
  step(r, 1);
  expect(r.systems.player!.locomotion.crowd[0].radius).toBe(0.7);
});
