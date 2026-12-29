/** Functional guard. Run through tools/e2e-lock.sh, one headless browser at a time.
 * SCENE_PORT=4869 E2E_UNITS=1 sh tools/e2e-lock.sh node --import tsx tools/qa/acceptance/levels/L4/scenery-hit.ts webgpu
 * Optional second argument extends the same live input route through the late fight (seconds of simulation). */
import { strict as assert } from 'node:assert';
import type { Object3D } from 'three/webgpu';
import { SceneSession, stopServer } from '../../../../scenelab/session';

const backend = process.argv[2] ?? 'webgpu';
if (backend !== 'webgpu' && backend !== 'webgl2') throw Error('Expected webgpu or webgl2');
const seconds = Number(process.argv[3] ?? 20);
const session = new SceneSession({ backend, tier: 'high', seed: 1 });
try {
  await session.open();
  await session.page.evaluate('window.__name = fn => fn');
  const points = [
    [-15.75, 4.25],
    [-15.75, 15.25],
    [-12.25, 15.25],
    [-12.25, 19.65],
    [-17.85, 19.75],
    [-17.87, 50.68],
  ];
  await session.page.evaluate(async () => {
    const api = window.__SS__!;
    await api.loadLevel('L4', { seed: 1, checkpoint: 'line-break' });
    api.missions.begin();
    api.pause();
    api.camera.follow();
    api.camera.zoom(1);
    api.cheats.god(true);
  });
  await session.page.evaluate(points => {
    const game = window.__SCENE__!.game;
    const world = game.world;
    const start = world.tick;
    let step = 0;
    game.driver = {
      finished: false,
      sample() {
        const i = world.tick - start,
          pos = world.entities.get(1)!.transform;
        let move = { x: 0, z: 0 };
        if (step < points.length) {
          const [x, z] = points[step],
            d = Math.hypot(x - pos.x, z - pos.z);
          if (d < 0.32) step++;
          else move = { x: (x - pos.x) / d, z: (z - pos.z) / d };
        }
        let aim = { x: Math.cos(i * 0.003), z: Math.sin(i * 0.003) },
          min = 22;
        for (const e of world.entities.iterate()) {
          if (!e.infected || e.health.current <= 0) continue;
          const x = e.transform.x - pos.x,
            z = e.transform.z - pos.z,
            d = Math.hypot(x, z);
          if (d > 0 && d < min) {
            aim = { x: x / d, z: z / d };
            min = d;
          }
        }
        const t = i % 1200,
          axe = t >= 1030,
          pistol = t >= 820 && !axe;
        if (min > 4 && t < 320) aim = { x: -1, z: 0.05 * Math.sin(i * 0.018) };
        const held = !pistol || i % 20 < 12;
        return {
          move,
          aim,
          aimSource: 'pointer',
          strafe: true,
          activeAttack: true,
          left: { down: i % 20 === 0, held, up: !held && i % 20 === 12 },
          right: { down: false, held: false, up: false },
          selector: 0,
          interact: false,
          pause: false,
          selectedSlot: { side: axe ? 'LEFT' : 'RIGHT', index: pistol ? 1 : 0 },
        };
      },
    };
  }, points);
  const result = await session.page.evaluate(async seconds => {
    const api = window.__SS__!,
      game = window.__SCENE__!.game;
    const world = game.world,
      renderer = game.view.renderer;
    const district = game.view.labControls().staging.districts!;
    const roots = new Map<Object3D, string>([
      [district.facades, 'replacement'],
      [district.scenery, 'marks'],
      [district.cutaway, 'foundation'],
      [game.view.vfx!.motion.parts.mesh, 'fragment'],
    ]);
    // Identify draws by scene ownership. Characters and streamed vehicles can compile concurrently.
    type Draw = { object: Object3D; material: { name: string; type: string } };
    const seen = new Set<string>(),
      cold: string[] = [];
    function record(draw: Draw, kind: string) {
      for (let node: Object3D | null = draw.object; node; node = node.parent) {
        const owner = roots.get(node);
        if (!owner) continue;
        if (kind === 'draw') {
          seen.add(owner);
        } else cold.push([world.tick, owner, kind, draw.material.name || draw.material.type, draw.object.name].join(' '));
        break;
      }
    }
    const driver = renderer.backend as unknown as {
      createRenderPipeline(draw: Draw, promises: unknown): void;
      draw(draw: Draw, info: unknown): void;
    };
    const debug = renderer.debug as unknown as { onNodeBuilderCreated(builder: unknown, draw: Draw): void };
    const create = driver.createRenderPipeline,
      submit = driver.draw,
      build = debug.onNodeBuilderCreated;
    driver.createRenderPipeline = (draw, promises) => {
      record(draw, 'pipeline');
      return create.call(driver, draw, promises);
    };
    debug.onNodeBuilderCreated = (builder, draw) => {
      record(draw, 'material');
      return build.call(debug, builder, draw);
    };
    driver.draw = (draw, info) => {
      if (seen.size < roots.size) record(draw, 'draw');
      return submit.call(driver, draw, info);
    };
    const start = world.tick;
    api.resume();
    const deadline = performance.now() + seconds * 3000 + 30000;
    while (world.tick - start < seconds * 60) {
      if (performance.now() > deadline) throw Error('L4 fight stopped advancing');
      await new Promise(requestAnimationFrame);
    }
    api.pause();
    const downed = [...world.entities.iterate()].filter(e => e.infected && e.health.current <= 0 && e.infected.recoverAt >= 0 && !e.corpse);
    return {
      tick: world.tick,
      downed: downed.length,
      backend: renderer.selectedBackend,
      drawn: [...seen].sort(),
      cold,
      marks: district.scenery.sequence,
    };
  }, seconds);
  console.log(result);
  assert.deepEqual(session.errors, []);
  assert.equal(result.backend, backend === 'webgpu' ? 'webgpu' : 'webgl');
  assert.ok(result.marks > 0);
  for (const layer of ['foundation', 'marks', 'replacement']) assert.ok(result.drawn.includes(layer), layer);
  if (seconds >= 130) assert.ok(result.drawn.includes('fragment'), 'a visible loose piece');
  assert.deepEqual(result.cold, [], 'No scenery or detached-part graph or pipeline creation during combat');
} finally {
  await session.close();
  stopServer();
}
