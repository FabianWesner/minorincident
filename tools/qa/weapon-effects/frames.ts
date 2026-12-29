/** Paused L10 render workload, no AI/level advance or DoT changing the cohort. */
import { writeFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { SceneSession, stopServer } from '../../scenelab/session';

const level = process.env.QA_LEVEL;
if (!level) throw Error('Supply the campaign id in QA_LEVEL');
const out = resolve('test-results/effects', 'frames-' + process.argv[2] + '.json');
if (process.argv[3]) process.chdir(process.argv[3]);
const session = new SceneSession({ tier: 'high', backend: 'webgpu', seed: 1, viewport: { width: 1280, height: 720 } });
try {
  await session.open();
  const result = await session.page.evaluate(async level => {
    const { game } = window.__SCENE__!;
    await game.loadLevel(level, { seed: 1 });
    window.__SS__!.pause();
    const w = game.world,
      view = game.view,
      renderer = view.renderer;
    view.unfreeze();
    w.systems.missions?.begin();
    game.ui.show(null);
    const tier = window.__SS__!.getState().render.quality;
    if (renderer.selectedBackend !== 'webgpu' || tier !== 'high') throw Error('renderer mismatch');
    const api = '/src/sim/body/bodyState.ts',
      burns = '/src/sim/status/Status.ts',
      poses = '/src/render/characters/combat/CombatMotion.ts';
    const { cut } = await import(/* @vite-ignore */ api);
    const { groundBurn } = await import(/* @vite-ignore */ burns);
    const { combatMotion } = await import(/* @vite-ignore */ poses);
    const ai = w.requireInfected(),
      p = w.entities.get(1)!.transform;
    const ids = new Set<number>();
    for (let i = 0; i < 60; i++) {
      const row = (Math.floor(i / 10) - 2.5) * 1.22;
      const col = ((i % 10) - 4.5) * 1.14;
      const x = p.x + (row + col) * Math.SQRT1_2,
        z = p.z + (row - col) * Math.SQRT1_2;
      const e = w.entities.get(ai.spawn('infected.runner', { x, z }, { state: 'chase', yaw: -Math.PI / 4 }))!;
      Object.assign(e.transform, { x, z, y: p.y });
      w.spatial.set(e.id, x, z);
      ids.add(e.id);
      if (i % 2) w.requireCombat().status.apply(e, groundBurn, 1, 'weapon.flamethrower');
      else cut(e, i % 4 ? 'armL' : 'armR');
    }
    await game.step(0);
    await view.ready();
    const queue = (renderer.backend as unknown as { device: { queue: { onSubmittedWorkDone(): Promise<void> } } }).device.queue;
    const samples: number[] = [],
      cpu: number[] = [],
      motion: number[] = [];
    for (let frame = 0; frame < 160; frame++) {
      const t = performance.now();
      w.tick++;
      renderer.nextNodeFrame();
      view.frame(1 / 60);
      await game.step(0);
      const submitted = performance.now();
      await queue.onSubmittedWorkDone();
      if (frame >= 40) {
        samples.push(performance.now() - t);
        cpu.push(submitted - t);
        motion.push(combatMotion.get(w).cpuMs);
      }
    }
    const drawn = view
      .diagnostics()
      .figures()
      .filter(f => f.drawn && ids.has(f.id)).length;
    return { tier, backend: renderer.selectedBackend, actors: ids.size, drawn, samples, cpu, motion };
  }, level);
  writeFileSync(out, JSON.stringify(result));
  console.log(result.backend, result.tier, result.actors, result.drawn, result.samples.sort((a, b) => a - b)[60]);
  await session.page.screenshot({ path: out + '.jpg', type: 'jpeg' });
  if (session.errors.length) throw Error(session.errors.join('\n'));
} finally {
  await session.close();
  stopServer();
}
