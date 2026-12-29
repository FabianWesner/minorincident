/** Replay identical living impacts, varying only contact and weapon profile. */
import { writeFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { SceneSession, stopServer } from '../../scenelab/session';
import { infectedDef } from '../../../src/data/infected';

const session = new SceneSession({ tier: 'high', backend: 'webgpu', seed: 25, viewport: { width: 1280, height: 720 } });
const name = process.argv[2] ?? 'after';
const out = resolve('test-results/hitloc', 'flinch-' + name + '.json');
if (process.argv[3]) process.chdir(process.argv[3]);
try {
  await session.open();
  await session.load({
    name: 'Living reactions',
    ground: 'sidewalk',
    time: 'midday',
    dof: false,
    camera: { mode: 'game', target: [0, 0.65, 0], zoom: 1 },
    actors: Array.from({ length: 6 }, (_, i) => ({
      id: 'target' + i,
      kind: 'infected',
      archetype: 'infected.runner',
      look: { model: infectedDef('infected.runner').asset },
      yaw: -45,
      at: [(i - 2.5) * 1.4, (2.5 - i) * 1.4],
    })),
  });
  await session.ready();
  const data = await session.page.evaluate(async () => {
    const { game } = window.__SCENE__!,
      w = game.world;
    if (game.view.renderer.selectedBackend !== 'webgpu') throw Error('GPU fallback');
    const mod = '/src/render/characters/combat/CombatMotion.ts';
    const { combatMotion } = await import(/* @vite-ignore */ mod);
    const motion = combatMotion.get(w);
    w.debug.inspectionGhost = true;
    const poses: Record<string, unknown> = {},
      times: number[] = [],
      cpu: number[] = [];
    const zones = ['head', 'torso', 'armL', 'armR', 'legL', 'legR'];
    for (const weapon of ['warmup', 'handgun', 'assault-rifle', 'shotgun', 'bat', 'fire-axe', 'grenade']) {
      const damageType = weapon === 'grenade' ? 'explosive' : ['bat', 'fire-axe'].includes(weapon) ? 'melee' : 'bullet';
      for (let k = 0; k < 32; k++) {
        w.tick++;
        for (const [i, e] of w.requireInfected().active.entries()) {
          e.transform.yaw = -Math.PI / 4;
          if (k || weapon === 'warmup') continue;
          const zone = zones[i],
            side = i < 2 ? 'C' : i % 2 ? 'R' : 'L';
          const heightM = [1.65, 1.1, 1.3, 1.3, 0.52, 0.52][i];
          const moment = [0, 0, 0.24, -0.24, 0.12, -0.12][i],
            u = Math.SQRT1_2;
          const point = { x: e.transform.x + u * moment, y: heightM, z: e.transform.z - u * moment };
          const hit = {
            tick: w.tick,
            actionId: 'weapon.' + weapon,
            attackId: w.tick,
            sourceId: 1,
            targetId: e.id,
            damageType,
            amount: 1,
            direction: { x: -u, y: 0, z: -u },
            position: { ...point, yaw: e.transform.yaw },
          };
          motion.receive({ ...hit, type: 'combat.hit' });
          motion.receive({
            ...hit,
            type: 'combat.resolved',
            zone,
            side,
            heightM,
            point,
            moment,
            landing: e.transform,
            outcome: 'hurt',
            distanceM: 2,
            strength: 'medium',
          });
        }
        const t = performance.now();
        game.view.renderer.nextNodeFrame();
        game.view.frame(1 / 60);
        await game.step(0);
        if (weapon !== 'warmup') {
          times.push(performance.now() - t);
          cpu.push(motion.cpuMs);
          if (k === 4 || k === 9 || k === 31) {
            const figures = game.view
              .diagnostics()
              .figures()
              .filter(f => f.drawn && f.id !== 1)
              .sort((a, b) => a.id - b.id);
            if (figures.length !== 6) throw Error('Incomplete grid');
            poses[weapon + '-' + k] = figures.map(f => f.joints);
          }
        }
      }
    }
    return { poses, times, cpu };
  });
  writeFileSync(out, JSON.stringify(data));
  console.log(out, data.times.length);
  if (session.errors.length) throw Error(session.errors.join('\n'));
} finally {
  await session.close();
  stopServer();
}
