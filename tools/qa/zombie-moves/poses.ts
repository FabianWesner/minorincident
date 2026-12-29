import { mkdirSync, writeFileSync } from 'node:fs';
import { PNG } from 'pngjs';
import { captureCrowdMask } from '../../scenelab/look';
import { SceneSession, stopServer } from '../../scenelab/session';
import { infectedDef } from '../../../src/data/infected';
import { infectedStrikes, type InfectedStrike } from '../../../src/data/motionTimings';

const tier = process.argv[2] === 'low' ? 'low' : 'high';
const backend = process.argv[3] === 'webgl2' ? 'webgl2' : 'webgpu';
const out = 'test-results/astra/' + backend + '-' + tier;
const session = new SceneSession({ tier, backend, seed: 1, viewport: { width: 1280, height: 720 } });
const moves: InfectedStrike[] = ['reach', 'rake', 'cleave', 'shove', 'bite', 'stumble', 'flail', 'howl', 'shriek'];
const full = process.argv.includes('--full');
const cut = process.argv.includes('--cut');
const contact = process.argv.includes('--contact');
const dir = out + (contact ? '/contact' : cut ? '/cut' : '/keys');
mkdirSync(dir, { recursive: true });
mkdirSync(out + '/movie', { recursive: true });
async function gallery() {
  const archetype = 'infected.runner';
  await session.load({
    name: 'Standing strikes',
    ground: 'sidewalk',
    time: 'midday',
    dof: false,
    camera: { mode: 'game', target: [0, 0.83, 0], zoom: 1 },
    actors: [
      ...(contact
        ? [{ kind: 'courier' as const, id: 'target', at: [1.08 * Math.SQRT1_2, -1.08 * Math.SQRT1_2] as [number, number], god: true }]
        : []),
      ...[-45, 45, 135].map((yaw, i) => {
        const x = (i - 1) * 2.65;
        return {
          kind: 'infected' as const,
          id: 'actor' + i,
          archetype,
          look: { model: infectedDef(archetype).asset },
          allowRigid: true,
          at: [x, -x] as [number, number],
          yaw,
        };
      }),
    ],
  });
  await session.ready();
  const actual = await session.page.evaluate(
    async ({ cut, contact }) => {
      const game = window.__SCENE__!.game;
      game.world.debug.inspectionGhost = !contact;
      if (contact) {
        const actor = game.world.requireInfected().active[0];
        const { x, z, yaw } = actor.transform;
        game.world.solids.setBarrier('qa-panel', {
          x: x + 0.52 * Math.cos(yaw),
          z: z - 0.52 * Math.sin(yaw),
          yaw,
          y: 1,
          halfY: 1,
          halfX: 0.02,
          halfZ: 1.55,
        });
      }
      if (cut) {
        const path = '/src/sim/body/bodyState.ts';
        const body = await import(/* @vite-ignore */ path);
        for (const actor of game.world.requireInfected().active) {
          const includes = body.cut(actor, 'armL');
          const { x, y, z, yaw } = actor.transform;
          game.world.systems.combat!.damage.body.parts.push({
            id: actor.id,
            owner: actor.id,
            part: 'armL',
            includes,
            attackId: 1,
            actionId: 'weapon.machete',
            tick: game.world.tick - 90,
            x: x - 0.42,
            y: y + 0.38,
            z: z + 0.42,
            yaw,
            vx: -0.45,
            vy: 0,
            vz: 0.45,
          });
        }
      }
      return game.view.renderer.selectedBackend;
    },
    { cut, contact },
  );
  console.log(tier, backend, 'actual', actual);
  if (actual !== (backend === 'webgpu' ? 'webgpu' : 'webgl')) throw new Error('Backend fallback');
  await session.page.evaluate(async () => {
    const game = window.__SCENE__!.game;
    for (let i = 0; i < 24; i++) {
      game.world.tick++;
      game.view.renderer.nextNodeFrame();
      game.view.frame(1 / 60);
      await game.step(0);
    }
  });
  let frame = 0;
  for (const move of moves) {
    if (cut && move === 'shove') continue;
    const timing = infectedStrikes[move];
    const peak = Math.round(timing.windup * 0.56);
    const end = timing.windup + Math.min(42, timing.recovery);
    const poses = [];
    let previous = -1;
    for (let elapsed = 0; elapsed <= end + 8; elapsed++) {
      const key = elapsed === peak ? 'wind' : elapsed === timing.windup ? 'hit' : elapsed === timing.windup + 10 ? 'follow' : undefined;
      const shot = full && (elapsed - timing.windup) % 3 === 0;
      if (!key && !full && !contact && elapsed !== 0) continue;
      const joints = await session.page.evaluate(
        async ({ move, elapsed, windup, end, delta }) => {
          const lab = window.__SCENE__!,
            game = lab.game,
            world = game.world;
          world.tick += delta;
          for (const actor of world.requireInfected().active) {
            const b = actor.infected!;
            b.until = world.tick - elapsed + windup;
            b.state = elapsed < windup ? 'attack' : 'chase';
            if (!b.strike || elapsed === 0) b.strike = { move, side: 1, count: 1, windup };
            if (elapsed >= windup) b.strike.endedAt = b.until;
            if (elapsed >= end) delete b.strike;
          }
          game.view.renderer.nextNodeFrame();
          game.view.frame(delta / 60);
          await game.step(0);
          return game.view
            .diagnostics()
            .figures()
            .filter(f => f.drawn)
            .map(f => ({ id: f.id, joints: f.joints, forward: f.forward, soles: f.soles, scale: f.scale }));
        },
        { move, elapsed, windup: timing.windup, end, delta: elapsed - previous },
      );
      previous = elapsed;
      poses.push({ elapsed, joints });
      if (key) {
        await session.page.screenshot({ path: dir + '/' + move + '-' + key + '.png' });
        if (key !== 'follow' && !cut && !contact) {
          const mask = await captureCrowdMask(session.page);
          writeFileSync(dir + '/' + move + '-' + key + '-mask.png', PNG.sync.write(mask));
        }
      }
      if (shot) {
        await session.page.evaluate(
          label => {
            const tag = document.body.appendChild(document.createElement('div'));
            tag.id = 'qa-title';
            tag.style.cssText =
              'position:fixed;left:205px;top:153px;padding:8px 14px;color:#ffedc5;background:#16212bef;font:700 20px system-ui;z-index:9999';
            tag.textContent = label;
          },
          (move === 'cleave' ? 'Overhead claw' : move[0].toUpperCase() + move.slice(1)) +
            '    /    ' +
            backend.toUpperCase() +
            '   ' +
            tier.toUpperCase() +
            '   ×1',
        );
        await session.page.screenshot({ path: out + '/movie/' + String(frame).padStart(4, '0') + '.jpg', quality: 94 });
        await session.page.evaluate(() => document.getElementById('qa-title')?.remove());
        frame++;
      }
    }
    writeFileSync(dir + '/' + move + '.json', JSON.stringify(poses));
    console.log(move, frame);
  }
}
try {
  await session.open();
  await gallery();
  if (session.errors.length) throw new Error(session.errors.join('\n'));
} finally {
  await session.close();
  stopServer();
}
