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
      const across = (((i % 6) - 2.5) * 1.94 + (i % 6 === 5 ? 0.75 : -0.23)) * zoom,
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
  const result = await applyRays(weapon);
  console.log(folder, result.length);
  for (let i = 0; i < 16; i++) {
    if (i) await session.step(3);
    if (!pilot || [1, 6, 14].includes(i)) {
      const title = weapon === 'handgun' ? 'Pistol' : 'Shotgun';
      await snapshot(folder, i, `${title}    /    ×${zoom}    ·    Standing above, walking below    /    +${i * 3} ticks`);
    }
  }
  writeFileSync(out + '/' + folder + '/events.json', JSON.stringify(result));
  await session.page.evaluate(() => document.getElementById('qa-labels')?.remove());
}
async function applyRays(weapon: string) {
  return session.page.evaluate(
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
}
const blows = ['High cut left', 'Overhead split', 'Cut right', 'Low sweep'];
async function axe(combo: number, zoom: number) {
  const folder = 'axe-' + combo + '-' + zoom;
  const start = 12 + combo * 30;
  await session.load({
    name: folder,
    ground: 'sidewalk',
    time: 'midday',
    dof: false,
    camera: { mode: 'game', target: [0, 0.65, 0], zoom },
    actors: [
      { kind: 'courier', id: 'hero', at: [-0.46, 0.46], yaw: 45, loadout: ['weapon.fire-axe', 'weapon.handgun'], god: true },
      {
        kind: 'infected',
        id: 'victim',
        at: [3, -3],
        yaw: -135,
        state: 'idle',
        archetype: 'infected.runner',
        look: { model: infectedDef('infected.runner').asset },
      },
    ],
    script: [{ frame: 12, actor: 'hero', do: { attack: 'victim', seconds: combo * 0.5 + 0.22 } }],
  });
  await session.ready();
  const initial = await stageContact(start, combo);
  const track = [];
  for (let i = 0; i < 27; i++) {
    const pose = await session.page.evaluate(
      async n => {
        const lab = window.__SCENE__!,
          game = lab.game,
          w = game.world;
        await lab.step(n);
        const tips: number[][] = [];
        game.view.scene.traverseVisible(node => {
          if (node.name === 'tip') tips.push(node.getWorldPosition(node.position.clone()).toArray());
        });
        const hero = w.entities.get(1)!;
        return { tick: w.tick, tips, combo: hero.survivor?.attack?.combo, hits: JSON.parse(document.body.dataset.hits ?? '[]') };
      },
      i === 0 ? 1 : 2,
    );
    track.push(pose);
    if (!pilot || [1, 3, 4, 6, 12, 24].includes(i))
      await snapshot(folder, i, blows[combo] + '    /    ×' + zoom + (pose.hits[0] ? '    ·    ' + pose.hits[0].zone : ''));
  }
  console.log(folder, initial, track[3], track[4].tips, JSON.stringify(track.at(-1)?.hits));
  writeFileSync(out + '/' + folder + '/track.json', JSON.stringify(track));
}
async function stageContact(start: number, combo: number) {
  return session.page.evaluate(
    async ({ start, combo }) => {
      const lab = window.__SCENE__!,
        game = lab.game,
        w = game.world;
      const combat = w.systems.combat!,
        e = w.requireInfected().active[0],
        player = w.entities.get(1)!;
      if (game.view.renderer.selectedBackend !== 'webgpu') throw Error('GPU fallback');
      const logs: { tick: number; zone: string; cut: string[]; point: number[] }[] = [];
      w.events.on('combat.resolved', h => {
        if (h.type === 'combat.resolved' && h.actionId === 'weapon.fire-axe') {
          logs.push({
            tick: h.tick,
            zone: h.zone,
            cut: [...(e.body?.missing ?? [])],
            point: [h.point.x, h.point.y - h.heightM * (1 - 1.454 / 1.8), h.point.z],
          });
          document.body.dataset.hits = JSON.stringify(logs);
        }
      });
      delete document.body.dataset.hits;
      const path = '/src/sim/combat/';
      const { hitZone } = await import(/* @vite-ignore */ path + 'hitZone.ts');
      const { severFor } = await import(/* @vite-ignore */ path + 'severRules.ts');
      const keys = '/src/sim/world/AgentKeys.ts';
      const { keyed } = await import(/* @vite-ignore */ keys);
      const at = w.tick + start + 7;
      const t = { ...e.transform, x: 0.46, z: -0.46, yaw: -Math.PI * 0.75 };
      const aim = { x: Math.SQRT1_2, z: -Math.SQRT1_2 };
      const wanted = ['armL', 'head', 'armR', 'leg'][combo];
      let seq = 0;
      for (; seq < 500; seq++) {
        const h = {
          attackId: seq + combo + 1,
          sourceId: 1,
          targetId: e.id,
          combo,
          actionId: 'weapon.fire-axe',
          origin: player.transform,
          type: 'melee',
          aim,
          direction: aim,
        };
        const zone = hitZone(w.seed, at, h, { ...e, transform: t }, player, false);
        if (zone.zone.startsWith(wanted) && severFor(w.seed, at, h, e, zone, 1, true, keyed(player).key).length) break;
      }
      if (seq === 500) throw Error('No matching contact');
      combat.setLoadout(['weapon.fire-axe'], ['weapon.handgun'], seq);
      e.combat!.staggerUntil = at + 1;
      await lab.step(start);
      Object.assign(e.transform, t);
      w.spatial.set(e.id, t.x, t.z);
      e.health.current = 1;
      return { at, seq, start: w.tick, yaw: player.transform.yaw };
    },
    { combo, start },
  );
}
async function fight() {
  const dir = out + '/fight';
  mkdirSync(dir, { recursive: true });
  await session.load({
    name: 'Street fight',
    ground: 'sidewalk',
    time: 'midday',
    dof: false,
    camera: { mode: 'game', target: [0, 0.65, 0], zoom: 1 },
    actors: [
      {
        kind: 'courier',
        id: 'hero',
        at: [0, 0],
        god: true,
        loadout: [
          ['weapon.fire-axe', 'weapon.bat'],
          ['weapon.handgun', 'weapon.shotgun', 'weapon.assault-rifle'],
        ],
      },
      { kind: 'infected', id: 'runner', count: 5, spread: 4.7, at: [0, 0], state: 'chase' },
    ],
  });
  await session.ready();
  await session.page.evaluate(() => {
    const game = window.__SCENE__!.game,
      w = game.world;
    if (game.view.renderer.selectedBackend !== 'webgpu') throw Error('GPU fallback');
    const log: unknown[] = [];
    w.events.on('combat.resolved', h => {
      if (h.type === 'combat.resolved' && h.sourceId === 1) {
        log.push([h.tick, h.actionId, h.zone, h.outcome]);
        document.body.dataset.hits = JSON.stringify(log);
      }
    });
    for (const e of w.requireInfected().active)
      if (e.infected?.human) Object.assign(e.infected.human, { mode: 'chase', targetId: 1, looking: false, pauseUntil: 0 });
  });
  const labels = ['Pistol', 'Fire axe', 'Shotgun', 'Bat', 'Rifle', 'Fire axe'];
  for (let i = 0; i < 360; i++) {
    const segment = Math.floor(i / 60);
    const stats = await session.page.evaluate(
      async ({ i, segment, label }) => {
        const game = window.__SCENE__!.game,
          w = game.world,
          ai = w.requireInfected();
        const l = w.systems.combat!.runner.loadout.state;
        const side = segment % 2 ? 'LEFT' : 'RIGHT';
        l.selectedSide = side;
        l[side].index = [0, 0, 1, 1, 2, 0][segment];
        const p = w.entities.get(1)!.transform;
        const alive = ai.active.filter(e => e.health.current > 0);
        if ((i % 24 === 0 && alive.length < 5) || !alive.length) {
          const theta = i * 2.4;
          const e = w.entities.get(
            ai.spawn('infected.runner', { x: p.x + 4.3 * Math.cos(theta), z: p.z + 4.3 * Math.sin(theta) }, { state: 'chase' }),
          )!;
          if (e.infected?.human) Object.assign(e.infected.human, { mode: 'chase', targetId: 1, looking: false, pauseUntil: 0 });
          alive.push(e);
        }
        const t = alive.sort(
          (a, b) => Math.hypot(a.transform.x - p.x, a.transform.z - p.z) - Math.hypot(b.transform.x - p.x, b.transform.z - p.z),
        )[0].transform;
        const d = Math.hypot(t.x - p.x, t.z - p.z) || 1;
        const aim = { x: (t.x - p.x) / d, z: (t.z - p.z) / d };
        const move = side === 'LEFT' && d > 1.55 ? aim : { x: 0, z: 0 };
        const frame = {
          aim,
          move,
          aimSource: 'pointer' as const,
          aimPoint: { x: t.x, z: t.z },
          strafe: true,
          left: { held: side === 'LEFT', down: side === 'LEFT' && i % 60 === 0, up: side !== 'LEFT' },
          right: { held: side === 'RIGHT', down: side === 'RIGHT' && i % 60 === 0, up: side !== 'RIGHT' },
        };
        for (let k = 0; k < 5; k++) {
          w.setInput(frame);
          game.input.inject(frame);
          game.view.renderer.nextNodeFrame();
          game.view.frame(1 / 60);
          await game.step(1);
          frame.left.down = frame.right.down = false;
        }
        const bar = document.getElementById('qa-title') ?? document.body.appendChild(document.createElement('div'));
        bar.id = 'qa-title';
        bar.style.cssText =
          'position:fixed;left:25px;top:20px;padding:12px 20px;color:#ffedc5;background:#16212bef;font:bold 24px system-ui;z-index:9999';
        bar.textContent = 'Live fight   /   ' + label + '     ·     ' + (i / 12).toFixed(1) + ' s';
        return { tick: w.tick, active: alive.length, player: [p.x, p.z], hits: JSON.parse(document.body.dataset.hits ?? '[]').length };
      },
      { i, segment, label: labels[segment] },
    );
    if (i % 30 === 0) console.log(i, stats);
    await session.page.screenshot({ path: dir + '/' + String(i).padStart(4, '0') + '.jpg', type: 'jpeg', quality: 90 });
  }
  const log = await session.page.evaluate(() => document.body.dataset.hits);
  writeFileSync(dir + '/events.json', log ?? '[]');
}
try {
  await session.open();
  if (process.argv.includes('--fight')) await fight();
  else if (process.argv.includes('--axe')) {
    for (const zoom of pilot ? [1] : [1, 1.5]) for (let i = 0; i < 4; i++) await axe(i, zoom);
  } else for (const zoom of [1, 1.5]) for (const weapon of ['handgun', 'shotgun']) await gallery(weapon, zoom);
  if (session.errors.length) throw Error(session.errors.join('\n'));
} finally {
  await session.close();
  stopServer();
}
