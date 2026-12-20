/** Scene Lab. Select ordinary contact seeds for six controlled rays, then let Damage and the view run. */
import { mkdirSync, writeFileSync } from 'node:fs';
import { SceneSession, stopServer } from '../../scenelab/session';
import { catalog } from '../../../src/data/actions/catalog';
import { infectedDef } from '../../../src/data/infected';

const session = new SceneSession({ tier: 'high', backend: 'webgpu', seed: 25, viewport: { width: 1600, height: 900 } });
const out = 'test-results/hitloc/' + (process.argv[2] ?? 'after');
const zones = ['head', 'torso', 'armL', 'armR', 'legL', 'legR'];
const pilot = process.argv.includes('--pilot');
async function snapshot(folder: string, i: number, label: string) {
  const dir = out + '/' + folder;
  mkdirSync(dir, { recursive: true });
  const data = await session.page.evaluate(text => {
    const bar = document.getElementById('qa-title') ?? document.body.appendChild(document.createElement('div'));
    bar.id = 'qa-title';
    bar.style.cssText =
      'position:fixed;left:25px;top:20px;padding:12px 20px;color:#ffedc5;background:#16212bef;font:bold 24px system-ui;z-index:9999';
    bar.textContent = text;
    const lab = window.__SCENE__!;
    return lab.game.view
      .diagnostics()
      .figures()
      .filter(f => f.drawn)
      .map(f => ({ id: f.id, joints: f.joints, clip: f.clip, phase: f.phase, forward: f.forward }));
  }, label);
  const name = dir + '/' + String(i).padStart(4, '0');
  writeFileSync(name + '.json', JSON.stringify(data));
  await session.page.screenshot({ path: name + '.jpg', type: 'jpeg', quality: 92 });
}
async function gallery(weapon: string, zoom: number) {
  const folder = weapon + '-' + zoom;
  await session.load({
    name: folder,
    ground: 'sidewalk',
    time: 'midday',
    dof: false,
    camera: { mode: 'game', target: [0, 0.65, 0], zoom },
    actors: Array.from({ length: 12 }, (_, i) => {
      const across = ((i % 6) - 2.5) * 2.03 * zoom,
        depth = (i < 6 ? -2.36 : 2.36) * zoom + 0.43;
      return {
        id: 'victim' + i,
        kind: 'infected',
        archetype: 'infected.runner',
        look: { model: infectedDef('infected.runner').asset },
        yaw: -45,
        at: [(depth + across) / Math.SQRT2, (depth - across) / Math.SQRT2],
      };
    }),
  });
  await session.ready();
  const result = await session.page.evaluate(
    async ({ zones, weapon, def }) => {
      const lab = window.__SCENE__!,
        game = lab.game,
        world = game.world;
      if (game.view.renderer.selectedBackend !== 'webgpu') throw Error('GPU fallback');
      const mod = '/src/sim/combat/hitZone.ts';
      const { hitZone } = await import(/* @vite-ignore */ mod);
      world.debug.inspectionGhost = true;
      const people = world.requireInfected().active.slice();
      const u = Math.SQRT1_2;
      const labels = document.getElementById('qa-labels') ?? document.body.appendChild(document.createElement('div'));
      labels.id = 'qa-labels';
      labels.innerHTML = '';
      for (let k = 0; k < 12; k++) {
        world.tick++;
        for (const [i, e] of people.entries()) {
          const v = i < 6 ? 0 : 1.15;
          e.transform.yaw = -Math.PI / 4;
          e.motion = { velocity: { x: v * u, z: v * u }, moving: v > 0, speed: v, distance: (k * v) / 60 };
          e.transform.x += (v * u) / 60;
          e.transform.z += (v * u) / 60;
          world.spatial.set(e.id, e.transform.x, e.transform.z);
        }
        game.view.renderer.nextNodeFrame();
        game.view.frame(1 / 60);
      }
      const records: unknown[] = [];
      world.events.on('combat.resolved', ev => {
        if (ev.type === 'combat.resolved') records.push(ev);
      });
      for (const [i, e] of people.entries()) {
        const zone = zones[i % 6],
          t = e.transform;
        const side = zone.endsWith('L') ? -1 : zone.endsWith('R') ? 1 : 0;
        const offset = side * (zone.startsWith('arm') ? 0.27 : 0.13);
        const origin = { x: t.x + (3 - offset) * u, z: t.z + (3 + offset) * u };
        const aim = { x: -u, z: -u, y: zone === 'head' ? 0.15 : zone.startsWith('leg') ? -0.19 : 0 };
        const hit = {
          attackId: 1,
          sourceId: 1,
          targetId: e.id,
          actionId: 'weapon.' + weapon,
          origin,
          direction: { x: -u, z: -u },
          aim,
          type: 'bullet' as const,
          knockback: def.knockback,
          stagger: def.stagger,
          base: def.damage,
          multiplier: 1,
        };
        while (hitZone(world.seed, world.tick, hit, e, world.entities.get(1)).zone !== zone) if (++hit.attackId > 500) throw Error(zone);
        const pt = lab.project([t.x, 0, t.z]);
        if (i < 6) {
          const label = labels.appendChild(document.createElement('div'));
          label.style.cssText =
            'position:fixed;left:' +
            pt.x +
            'px;top:' +
            90 +
            'px;transform:translateX(-50%);padding:4px 10px;color:white;background:#16212bdd;font:600 19px system-ui;z-index:9999';
          label.textContent = zone;
        }
        e.health.current = 1;
        world.systems.combat!.damage.apply(hit);
      }
      game.view.renderer.nextNodeFrame();
      game.view.frame(1 / 60);
      await game.step(0);
      return records;
    },
    { zones, weapon, def: catalog['weapon.' + weapon] },
  );
  console.log(folder, result.length);
  for (let i = 0; i < 16; i++) {
    if (i)
      await session.page.evaluate(async () => {
        await window.__SCENE__!.step(3);
      });
    if (!pilot || [1, 6, 14].includes(i))
      await snapshot(
        folder,
        i,
        (weapon === 'handgun' ? 'Pistol' : 'Shotgun') +
          '    /    ×' +
          zoom +
          '    ·    Standing above, walking below    /    +' +
          i * 3 +
          ' ticks',
      );
  }
  writeFileSync(out + '/' + folder + '/events.json', JSON.stringify(result));
  await session.page.evaluate(() => document.getElementById('qa-labels')?.remove());
}
try {
  await session.open();
  for (const zoom of [1, 1.5]) for (const weapon of ['handgun', 'shotgun']) await gallery(weapon, zoom);
  if (session.errors.length) throw Error(session.errors.join('\n'));
} finally {
  await session.close();
  stopServer();
}
