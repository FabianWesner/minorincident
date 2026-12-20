/** Real input in Scene Lab, including the mounted gun. Capture one page at a time. */
import { mkdirSync, writeFileSync } from 'node:fs';
import { SceneSession, stopServer } from '../../scenelab/session';
import { action } from '../../../src/data/actions/catalog';
import type { SceneSpec } from '../../../src/debug/scenelab/spec';

const out = 'test-results/effects/frames';
const session = new SceneSession({ tier: 'high', backend: 'webgpu', seed: 25, viewport: { width: 1280, height: 720 } });
const playlist = [
  'fists',
  'kick',
  'bat',
  'fire-axe',
  'machete',
  'handgun',
  'army-mg',
  'assault-rifle',
  'hunting-rifle',
  'shotgun',
  'nail-gun',
  'pipe-bomb',
  'rocket-launcher',
  'rotary-minigun',
  'molotov',
  'flamethrower',
  'burning-horde',
  'shotgun-fight',
  'blood',
];
function stage(name: string, weapon: string, melee: boolean): SceneSpec {
  const mounted = name === 'rotary-minigun',
    large = name === 'burning-horde' || name === 'shotgun-fight';
  const boom = name === 'rocket-launcher' || name === 'pipe-bomb';
  const group = large
    ? 13
    : boom || mounted
      ? 6
      : ['molotov', 'army-mg', 'hunting-rifle', 'flamethrower'].includes(name)
        ? 3
        : name === 'kick'
          ? 2
          : 1;
  const start = mounted ? 0 : name === 'rocket-launcher' ? -5.3 : weapon === 'flamethrower' ? -5.2 : boom ? -3.2 : melee ? -1 : -2;
  const range = melee ? 1.64 : mounted ? 6 : boom ? 9 : large ? 4.2 : name === 'molotov' ? 5 : 3.9;
  const point = (across: number, depth = 0): [number, number] =>
    name === 'nail-cover' ? [depth, -across] : [(depth + across) * Math.SQRT1_2, (depth - across) * Math.SQRT1_2];
  return {
    name,
    ...(name === 'nail-cover' ? { props: [{ id: 'cover', asset: 'prop.cure-garden-wall', yaw: 0, at: point(2.67) }] } : {}),
    ground: 'sidewalk',
    time: 'midday',
    dof: false,
    camera: { mode: 'game', target: point(mounted ? 2 : 0), zoom: name === 'blood' ? 1.5 : 1 },
    ...(mounted
      ? {
          minigun: { at: [0, 0] as [number, number], yaw: Math.PI / 4 },
          script: [{ frame: 0, actor: 'hero', do: { mountGun: true as const } }],
        }
      : {}),
    actors: [
      {
        kind: 'courier',
        id: 'hero',
        at: point(mounted ? -0.75 : start),
        god: true,
        loadout: [mounted ? 'weapon.fists' : 'weapon.' + weapon, 'weapon.fists'],
      },
      ...Array.from({ length: group }, (_, i) => {
        const row = large || boom || mounted ? Math.floor(i / 3) : i;
        const depth = large || boom || mounted ? [0, -1, 1][i % 3] : 0;
        return {
          id: 'runner' + i,
          kind: 'infected' as const,
          state: 'chase' as const,
          yaw: -135,
          archetype: 'infected.runner',
          at: point(start + range + row * 1.09, depth * (large ? 0.86 : 1.08)),
        };
      }),
    ],
  };
}
async function clip(name: string) {
  const dir = out + '/' + name;
  mkdirSync(dir, { recursive: true });
  const weapon =
    name === 'nail-cover'
      ? 'nail-gun'
      : name === 'burning-horde'
        ? 'flamethrower'
        : name === 'shotgun-fight'
          ? 'shotgun'
          : name === 'blood'
            ? 'bat'
            : name;
  const def = action('weapon.' + weapon);
  const melee = def.category === 'melee';
  await session.load(stage(name, weapon, melee));
  await session.ready();
  await session.page.evaluate(() => {
    const { game } = window.__SCENE__!,
      w = game.world;
    if (game.view.renderer.selectedBackend !== 'webgpu') throw Error('GPU fallback');
    const events: unknown[] = [];
    document.body.dataset.events = '[]';
    w.events.on('combat.resolved', ev => {
      if (ev.type === 'combat.resolved' && ev.targetId !== 1) {
        events.push([ev.tick, ev.actionId, ev.zone, ev.outcome, ev.severed?.length ?? 0, ev.charred, ev.targetId]);
        document.body.dataset.events = JSON.stringify(events);
      }
    });
    for (const e of w.requireInfected().active) {
      if (e.infected?.human) Object.assign(e.infected.human, { mode: 'chase', targetId: 1, looking: false, pauseUntil: 0 });
    }
  });
  if (name === 'rotary-minigun') await session.step(1);
  const seconds = weapon === 'nail-gun' || name === 'burning-horde' || name === 'shotgun-fight' ? 6 : name === 'blood' ? 2 : 4;
  const stats: unknown[] = [];
  for (let frame = 0; frame < seconds * 10; frame++) {
    stats.push(
      await session.page.evaluate(
        async ({ frame, name, melee, weapon }) => {
          const lab = window.__SCENE__!,
            game = lab.game,
            w = game.world;
          const p = w.entities.get(1)!.transform,
            ai = w.requireInfected();
          const mounted = w.systems.mountedGun;
          if (name === 'rotary-minigun' && !mounted?.mounted) throw Error('gun not mounted');
          for (let i = frame * 6; i < (frame + 1) * 6; i++) {
            const start = mounted?.placement ?? p;
            const alive = ai.active.filter(e => e.health.current > 0);
            const t = alive.sort(
              (a, b) =>
                Math.hypot(a.transform.x - start.x, a.transform.z - start.z) - Math.hypot(b.transform.x - start.x, b.transform.z - start.z),
            )[0]?.transform;
            const dx = (t?.x ?? start.x + 1) - start.x,
              dz = (t?.z ?? start.z) - start.z;
            const d = Math.hypot(dx, dz) || 1;
            const aim = { x: dx / d, z: dz / d };
            const single = ['nail-gun', 'pipe-bomb', 'rocket-launcher', 'molotov', 'hunting-rifle', 'flamethrower'].includes(weapon);
            const shoot = !!t && (name === 'burning-horde' ? i % 15 === 0 && i < 80 : single ? i === 0 : mounted ? true : i % 3 !== 2);
            const input = {
              aim,
              strafe: true,
              aimSource: 'pointer' as const,
              aimPoint: name === 'pipe-bomb' ? { x: 0, z: 0 } : t ? { x: t.x, z: t.z } : undefined,
              move: t && melee && d > 1.24 ? aim : { x: 0, z: 0 },
              left: { down: shoot && i % 3 === 0, held: shoot, up: !shoot },
            };
            w.setInput(input);
            game.input.inject(input);
            game.view.renderer.nextNodeFrame();
            game.view.frame(1 / 60);
            await game.step(1);
          }
          return {
            tick: w.tick,
            actors: ai.active.map(e => ({
              id: e.id,
              hp: e.health.current,
              pos: lab.project([e.transform.x, e.transform.y, e.transform.z]),
              pin: e.body?.lodged?.pin,
              fire:
                e.combat?.statuses.find(s => s.kind === 'burning')?.caughtFrom ??
                (e.combat?.statuses.some(s => s.kind === 'burning') ? -1 : 0),
              missing: e.body?.missing,
            })),
          };
        },
        { frame, name, melee, weapon },
      ),
    );
    await session.page.screenshot({ path: dir + '/' + String(frame).padStart(3, '0') + '.jpg', type: 'jpeg', quality: 92 });
  }
  const events = JSON.parse(await session.page.evaluate(() => document.body.dataset.events ?? '[]'));
  writeFileSync(dir + '/data.json', JSON.stringify({ stats, events }));
  console.log(name, events.length, events[0], events.at(-1));
}
try {
  await session.open();
  const names = process.argv.slice(2);
  for (const name of names.length ? names : playlist) await clip(name);
  if (session.errors.length) throw Error(session.errors.join('\n'));
} finally {
  await session.close();
  stopServer();
}
