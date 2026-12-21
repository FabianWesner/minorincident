/** Matched game-camera shots. Use the same impact IDs on the original and revised builds. */
import { mkdirSync, writeFileSync } from 'node:fs';
import { SceneSession, stopServer } from '../../scenelab/session';
import { action } from '../../../src/data/actions/catalog';
import type { DamageEvent } from '../../../src/sim/combat/Damage';

const out = 'test-results/alpha/' + process.argv[2];
const tier = process.argv[3] === 'low' ? 'low' : 'high';
const session = new SceneSession({ tier, backend: 'webgpu', seed: 25, viewport: { width: 1120, height: 720 } });
const def = action('weapon.shotgun');
const u = Math.SQRT1_2;
async function capture(part: string) {
  const folder = out + '/' + tier + '-' + part;
  mkdirSync(folder, { recursive: true });
  const distance = part === 'legR' ? 5.2 : 2.45;
  await session.load({
    name: 'Alpha ' + part,
    ground: 'sidewalk',
    time: 'midday',
    dof: false,
    camera: { mode: 'game', target: [0, 0.8, 0], zoom: 1.5 },
    actors: [
      { id: 'hero', kind: 'courier', god: true, at: [-u * distance, u * distance], loadout: [def.id, 'weapon.fists'] },
      {
        id: 'boss',
        kind: 'infected',
        state: 'chase',
        at: [0, 0],
        archetype: 'infected.alpha',
        alphaType: 'brute',
        yaw: -135,
        look: { model: 'inf.alpha' },
      },
    ],
  });
  await session.ready();
  const result = await session.page.evaluate(
    async ({ part, damage, id, u, distance }) => {
      const { game } = window.__SCENE__!;
      if (game.view.renderer.selectedBackend !== 'webgpu') throw Error('GPU fallback');
      const w = game.world,
        e = w.requireInfected().active[0],
        player = w.entities.get(1)!;
      const b = e.infected!;
      // Keep the focus on an ordinary rake rather than a random charge or ground slam.
      b.specialCooldowns = { 'alpha.charge': 600, 'alpha.ground-slam': 600, 'alpha.grab-human': 600 };
      b.state = 'chase';
      if (part === 'head') e.health.current = 100;
      const hp = e.health.current;
      const dir = { x: u, z: -u };
      const offset = part === 'armL' ? 0.45 : part === 'legR' ? -0.24 : 0;
      const hit: DamageEvent = {
        attackId: 1,
        actionId: id,
        sourceId: 1,
        targetId: e.id,
        base: damage,
        multiplier: 1,
        type: 'bullet',
        knockback: 0,
        stagger: 0,
        origin: { x: -u * (distance - offset), z: u * (distance + offset) },
        direction: dir,
        aim: { ...dir, y: (part === 'head' ? 0.65 : part === 'legR' ? -0.75 : 0) / distance },
      };
      const zones = '/src/sim/combat/hitZone.ts',
        shell = '/src/sim/combat/buckshot.ts';
      const { hitZone } = await import(/* @vite-ignore */ zones);
      const { shellCuts } = await import(/* @vite-ignore */ shell);
      // Select an isolated contact with a matching cut on an eligible humanoid.
      // The real victim always passes through the unmodified damage pipeline.
      const reference = { ...e, archetype: 'infected.runner', health: { ...e.health, current: part === 'head' ? 0 : hp } };
      for (; hit.attackId < 5000; hit.attackId++) {
        const zone = hitZone(w.seed, w.tick, hit, e, player);
        const cuts = shellCuts(w.seed, w.tick, { hit, zone, fraction: 1 }, reference, player);
        if (cuts.length === 1 && cuts[0].root === part) break;
      }
      if (hit.attackId === 5000) throw Error('No matching ray ' + part);
      const dealt = w.requireCombat().damage.apply(hit);
      return {
        start: w.tick,
        id: e.id,
        attackId: hit.attackId,
        part,
        hp,
        dealt,
        remaining: e.health.current,
        missing: e.body?.missing,
        up: b.recoverAt,
      };
    },
    { part, damage: def.damage, id: def.id, u, distance },
  );
  console.log(tier, result);
  const frames = await captureFrames(result.id, part, folder);
  writeFileSync(folder + '/data.json', JSON.stringify({ result, frames }));
}

async function captureFrames(id: number, part: string, folder: string) {
  const frames = [];
  for (let i = 1; i <= 38; i++) {
    await session.step(3);
    const data = await session.page.evaluate(id => {
      const lab = window.__SCENE__!,
        w = lab.game.world,
        e = w.entities.get(id)!,
        t = e.transform;
      const pose = lab.game.view
        .diagnostics()
        .figures()
        .find(f => f.id === id);
      return {
        tick: w.tick,
        state: e.infected?.state,
        until: e.infected?.until,
        speed: e.motion?.speed,
        clip: pose?.clip,
        phase: pose?.phase,
        at: lab.project([t.x, t.y, t.z]),
        joints: pose?.joints,
      };
    }, id);
    frames.push(data);
    if (
      i === 1 ||
      (part === 'head' ? [10, 16, 24, 34].includes(i) : part === 'legR' ? i % 3 === 0 : data.clip === 'alpha-strike' || i % 5 === 0)
    )
      await session.page.screenshot({ path: folder + '/' + i + '.jpg', type: 'jpeg', quality: 94 });
  }
  return frames;
}
try {
  await session.open();
  for (const part of ['head', 'armL', 'legR']) await capture(part);
  if (session.errors.length) throw Error(session.errors.join('\n'));
} finally {
  await session.close();
  stopServer();
}
