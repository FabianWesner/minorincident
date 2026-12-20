/** Run one tier through tools/e2e-lock.sh. Matrix poses are staged. Pack decisions run live. */
import { mkdirSync, writeFileSync } from 'node:fs';
import { SceneSession, stopServer } from '../../scenelab/session';
import { humanInfected } from '../../../src/data/infected';
import { infectedStrikes, type InfectedStrike } from '../../../src/data/motionTimings';

const tier = process.argv[2] === 'low' ? 'low' : 'high';
const pilot = process.argv.includes('--pilot');
const backend = process.argv.includes('--webgpu') ? 'webgpu' : 'webgl2';
const session = new SceneSession({ tier, backend, seed: 1, viewport: { width: 1280, height: 720 } });
const types = humanInfected.filter(t => !t.alpha);
const moves: InfectedStrike[] = ['reach', 'rake', 'cleave', 'shove', 'bite', 'stumble', 'flail'];
const out = backend === 'webgpu' ? 'test-results/astra/webgpu-reel' : 'test-results/astra/reel';
const fps = 12;
async function frame(folder: string, index: number) {
  mkdirSync(folder, { recursive: true });
  await session.page.screenshot({ type: 'jpeg', quality: 90, path: `${folder}/${String(index).padStart(4, '0')}.jpg` });
}
async function title(label: string) {
  await session.page.evaluate(text => {
    const bar = document.getElementById('qa-title') ?? document.body.appendChild(document.createElement('div'));
    bar.id = 'qa-title';
    bar.style.cssText =
      'position:fixed;left:24px;top:21px;padding:10px 16px;color:#ffedc5;background:#16212bef;font:bold 20px system-ui;z-index:9999';
    bar.textContent = text;
  }, label);
}
async function matrix(zoom: number) {
  const folder = `${out}/${tier}-z${zoom}/poses`;
  await session.load({
    name: 'Infected strike gallery',
    ground: 'sidewalk',
    time: 'midday',
    dof: false,
    camera: { mode: 'game', target: [0, 0.9, 0], zoom },
    actors: types.map(({ id, asset }, i) => {
      const across = ((i % 6) - 2.5) * (zoom > 1 ? 1.59 : 2.08),
        depth = (i < 6 ? -1 : 1) * (zoom > 1 ? 1.65 : 2);
      return {
        kind: 'infected',
        archetype: id,
        allowRigid: true,
        look: { model: asset },
        id,
        at: [(depth + across) / Math.SQRT2, (depth - across) / Math.SQRT2],
        yaw: -4,
      };
    }),
  });
  await session.ready();
  const order = await session.page.evaluate(() => {
    const lab = window.__SCENE__!,
      world = lab.game.world;
    world.debug.inspectionGhost = true;
    return world.requireInfected().active.map(e => e.archetype);
  });
  if (order.join() !== types.map(t => t.id).join()) throw new Error('Unexpected spawn order ' + order);
  for (const [i, move] of moves.entries()) {
    const catalog = types.map(def => {
      const action = def.special === 'grab' ? (i % 2 ? 'snap' : 'ankle') : def.special === 'scream' ? (i % 2 ? 'shriek' : 'howl') : move;
      const timing = infectedStrikes[action];
      return { action, windup: Math.max(timing.windup, Math.ceil(def.windup * 60)), recovery: Math.min(42, timing.recovery) };
    });
    await title(
      `${tier.toUpperCase()}   /   ×${zoom}     ${move.toUpperCase()}     ·     Crawler   ${catalog[1].action}     /     Screamer   ${catalog[3].action}`,
    );
    for (let j = 0; j < 20; j++) {
      if (pilot && ![3, 5, 8].includes(j)) continue;
      const joints = await session.page.evaluate(
        async ({ catalog, elapsed }) => {
          const lab = window.__SCENE__!,
            game = lab.game,
            world = game.world;
          // A paused pose strip, no combat results are taken from this fixture.
          world.tick += 5;
          world.requireInfected().active.forEach((e, n) => {
            const b = e.infected!,
              { action, windup, recovery } = catalog[n];
            b.until = world.tick - elapsed + windup;
            b.state = elapsed < windup ? 'attack' : 'chase';
            b.strike = { move: action, side: 1, windup, count: 1, endedAt: elapsed < windup ? undefined : b.until };
            if (elapsed >= windup + recovery) delete b.strike;
          });
          game.view.renderer.nextNodeFrame();
          game.view.frame(1 / 60);
          await game.step(0);
          document.getElementById('qa-labels')?.remove();
          const labels = document.body.appendChild(document.createElement('div'));
          labels.id = 'qa-labels';
          for (const e of world.requireInfected().active) {
            const pt = lab.project([e.transform.x, 0, e.transform.z]);
            const label = labels.appendChild(document.createElement('div'));
            label.style.cssText = `position:fixed;left:${pt.x}px;top:${pt.y + 13}px;transform:translateX(-50%);padding:3px 8px;color:white;background:#16212bdd;font:600 16px system-ui;z-index:9999`;
            label.textContent = e.archetype.slice(9);
          }
          return game.view
            .diagnostics()
            .figures()
            .filter(f => f.drawn)
            .map(f => ({
              id: f.id,
              hand: f.joints?.handR,
              head: f.joints?.head,
              soles: f.soles,
            }));
        },
        { catalog, elapsed: j * 5 },
      );
      await frame(folder, 20 * i + j);
      writeFileSync(folder + '/' + (20 * i + j) + '.json', JSON.stringify(joints));
    }
    console.log(tier, zoom, move);
  }
  await session.page.evaluate(() => document.getElementById('qa-labels')?.remove());
}
async function pack(zoom: number) {
  const folder = `${out}/${tier}-z${zoom}/pack`;
  await session.load({
    name: 'Six pursuers',
    ground: 'sidewalk',
    time: 'midday',
    dof: false,
    actors: [
      { kind: 'courier', id: 'courier', at: [0, 0], god: true },
      { kind: 'infected', id: 'runner', count: 6, spread: 4, at: [0, 0], state: 'chase' },
    ],
    camera: { mode: 'game', target: [0, 0.75, 0], zoom },
  });
  await session.ready();
  const actual = await session.page.evaluate(() => window.__SCENE__!.game.view.renderer.selectedBackend);
  console.log(tier, zoom, 'live backend', actual);
  if (actual !== (backend === 'webgpu' ? 'webgpu' : 'webgl')) throw new Error('Backend fallback');
  await title(`${backend.toUpperCase()}   ${tier.toUpperCase()}   ×${zoom}     Six runners    ·    30 seconds`);
  await session.page.evaluate(() => {
    for (const e of window.__SCENE__!.game.world.requireInfected().active) {
      const b = e.infected!;
      if (!b.human) throw new Error('Pack needs the vision brain');
      Object.assign(b.human, { mode: 'chase', targetId: 1, looking: false, pauseUntil: 0 });
      b.state = 'chase';
    }
  });
  const history: unknown[] = [];
  const poses: unknown[] = [];
  for (let i = 0; i < (pilot ? 10 : 30 * fps); i++) {
    if (backend === 'webgpu') {
      poses.push(
        ...(await session.page.evaluate(async steps => {
          const lab = window.__SCENE__!,
            samples = [];
          for (let tick = 0; tick < steps; tick++) {
            await lab.step(1);
            samples.push(
              lab.game.view
                .diagnostics()
                .figures()
                .filter(f => f.drawn)
                .map(f => {
                  const e = lab.game.world.entities.get(f.id)!;
                  return {
                    id: f.id,
                    soles: f.soles,
                    hip: f.joints?.hip,
                    hands: [f.joints?.handL, f.joints?.handR],
                    state: e.infected?.state,
                    move: e.infected?.strike?.move,
                    speed: e.motion?.speed,
                  };
                }),
            );
          }
          return samples;
        }, 60 / fps)),
      );
    } else await session.step(60 / fps);
    history.push(
      await session.page.evaluate(() =>
        window.__SCENE__!.game.world.requireInfected().active.map(e => {
          const b = e.infected!;
          return [e.id, b.state, b.attackId, b.strike?.move, b.tactic?.kind, e.transform.x, e.transform.z];
        }),
      ),
    );
    await frame(folder, i);
  }
  writeFileSync(folder + '.json', JSON.stringify(history));
  if (poses.length) writeFileSync(folder + '-poses.json', JSON.stringify(poses));
  console.log(tier, zoom, 'pack');
}
try {
  await session.open();
  for (const zoom of pilot || process.argv.includes('--z1') ? [1] : [1, 1.5]) {
    if (!process.argv.includes('--pack')) await matrix(zoom);
    if (!process.argv.includes('--matrix')) await pack(zoom);
    if (session.errors.length) throw new Error(session.errors.join('\n'));
  }
} finally {
  await session.close();
  stopServer();
}
