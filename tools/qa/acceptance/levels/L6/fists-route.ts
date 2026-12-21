/** Mortal, ordinary-input unarmed diagnostic: shelter orbit then existing evade route,
 * with local steering away from visible pursuers. No health, actor or clock writes. */
import { writeFileSync } from 'node:fs';
import { loadLevel } from '../../../../sim-runner/load';
import { preset } from '../../../../../src/sim/progression/Campaign';
import { LevelSixBot } from '../../../../../src/debug/bot/levels/L6/bot';
import { l6 } from '../../../../../src/levels/L6/data';
import { Walker } from '../../../../../src/sim/bot/Walker';
import { followFrustum } from '../../frustum';
import { emptyInput, type InputFrame } from '../../../../../src/core/InputFrame';
import type { EntitySnapshot } from '../../../../../src/sim/world/types';
import type { SimWorld } from '../../../../../src/sim/root/SimWorld';
import { provenance, type Tier } from '../../../accept/probe';
import { stateHash } from '../../../../../src/sim/world/stateHash';
export function fistsCompletionPass(result: { completed: boolean; offered: string[]; attacks: string[] }): boolean {
  return (
    result.completed &&
    result.offered.length > 0 &&
    [...result.offered, ...result.attacks].every(id => id === 'weapon.fists' || id === 'weapon.kick')
  );
}
/** Step away from visible pursuers (best of 16 headings) and punch the closest one inside 1.8 m. */
function evadeAndPunch(world: SimWorld, p: EntitySnapshot, enemies: EntitySnapshot[], f: InputFrame): void {
  const intended = { ...f.move },
    length = Math.hypot(intended.x, intended.z) || 1,
    clearanceWeight = world.systems.missions!.state.l6!.phase === 'retreat' ? 0.75 : 2;
  let best = -Infinity;
  for (let k = 0; k < 16; k++) {
    const x = Math.cos((k * Math.PI) / 8),
      z = Math.sin((k * Math.PI) / 8),
      at = { x: p.transform.x + x, z: p.transform.z + z };
    if (
      !world.systems.infected!.nav.visible(p.transform, at, 0.35) ||
      !world.systems.infected!.nav.clear(at.x, at.z, 0.35) ||
      (world.systems.player!.locomotion.movementMask && !world.systems.player!.locomotion.movementMask(at.x, at.z))
    )
      continue;
    const separation = Math.min(...enemies.map(e => Math.hypot(at.x - e.transform.x, at.z - e.transform.z)));
    // Beyond melee range, keep the route bearing. Maximising an already
    // safe gap sent the courier back into the shelter on every retry.
    const score = Math.min(2.5, separation) * clearanceWeight + (x * intended.x + z * intended.z) / length;
    if (score > best) {
      best = score;
      f.move = { x, z };
    }
  }
  const close = enemies.sort(
    (a, b) =>
      Math.hypot(a.transform.x - p.transform.x, a.transform.z - p.transform.z) -
      Math.hypot(b.transform.x - p.transform.x, b.transform.z - p.transform.z),
  )[0];
  if (Math.hypot(close.transform.x - p.transform.x, close.transform.z - p.transform.z) < 1.8) {
    const dx = close.transform.x - p.transform.x,
      dz = close.transform.z - p.transform.z,
      d = Math.hypot(dx, dz) || 1;
    f.aimSource = 'keyboard';
    f.aim = { x: dx / d, z: dz / d };
    f.left = { down: false, held: true, up: false };
  }
}

export async function fistsOnlyRoute(tier: Tier) {
  const campaign = preset('L6-default');
  campaign.settings.quality = tier;
  campaign.racks = { LEFT: ['weapon.fists'], RIGHT: ['weapon.kick'] };
  campaign.ownedActions = ['weapon.fists', 'weapon.kick'];
  const world = await loadLevel('L6', 1, campaign, 0, { quality: tier });
  try {
    const bot = new LevelSixBot(world, 'evade-only'),
      walker = new Walker(),
      offered = new Set<string>(),
      attacks = new Set<string>();
    const events: unknown[] = [],
      samples: unknown[] = [];
    let orbit = 0;
    const points = [
      { x: 18, z: 6 },
      { x: 18, z: -8 },
      { x: -7, z: -8 },
      { x: -7, z: 7 },
    ];
    for (const type of [
      'l6.breach1',
      'l6.breach2',
      'l6.abandon',
      'l6.exit',
      'player.died',
      'checkpoint.restored',
      'level.completed',
    ] as const)
      world.events.on(type, e => events.push(structuredClone(e)));
    world.events.on('combat.attack', e => {
      if (e.type === 'combat.attack' && e.sourceId === 1) attacks.add(e.actionId);
    });
    for (let i = 0; i < 900 * 60 && !bot.finished; i++) {
      followFrustum(world, 1.5);
      let f = bot.sample();
      const p = world.entities.get(1)!,
        s = world.systems.missions!.state.l6!;
      for (const side of ['LEFT', 'RIGHT'] as const)
        for (const slot of world.systems.combat!.runner.loadout.state[side].rack) offered.add(slot.id);
      if (p.health.current > 0 && world.systems.missions!.state.phase === 'playing') {
        if (['shelter', 'first', 'fails'].includes(s.phase)) {
          if (Math.hypot(p.transform.x - points[orbit].x, p.transform.z - points[orbit].z) < 1.2) {
            orbit = (orbit + 1) % points.length;
            walker.reset();
          }
          const move = walker.step(world, points[orbit], 0.8, `orbit-${orbit}`);
          f = { ...emptyInput(), move: move ?? { x: 0, z: 0 } };
        } else if (s.phase === 'retreat' && s.leaderX < l6.tunnel.end - 6) {
          // Take the inside bend, pass the first pressure point and cover the
          // front of the column. Leave the platform approach to the exit route.
          const turning = p.transform.z < 11 && p.transform.x < 24;
          const target = { x: turning ? 10 : Math.max(62, s.leaderX + 6), z: l6.tunnel.z };
          f.move = walker.step(world, target, 0.5, 'front') ?? { x: 0, z: 0 };
        }
        const enemies = world.systems.infected!.active.filter(
          e =>
            e.health.current > 0 &&
            !e.hidden &&
            !e.pendingAdmission &&
            world.systems.infected!.nav.visible(p.transform, e.transform, 0) &&
            Math.hypot(e.transform.x - p.transform.x, e.transform.z - p.transform.z) < 7,
        );
        if (enemies.length) evadeAndPunch(world, p, enemies, f);
      }
      world.applyInput(f, 'keyboard');
      world.update();
      if (world.tick % 120 === 0)
        samples.push({
          tick: world.tick,
          phase: world.systems.missions!.state.l6?.phase,
          hp: p.health.current,
          at: { ...p.transform },
          leader: [s.leaderX, s.leaderZ],
          alive: s.survivors.filter(r => r.status === 'shelter' || r.status === 'following').length,
        });
    }
    const m = world.systems.missions!,
      result = {
        ...provenance(undefined, 'L6'),
        tier,
        setup:
          'Only unarmed campaign racks at load; mortal courier; ordinary move/aim/fist inputs; no actor/health/clock changes or objective skips.',
        completed: ['result', 'progression'].includes(m.state.phase),
        phase: m.state.phase,
        stats: m.state.stats,
        result: m.state.result,
        offered: [...offered],
        attacks: [...attacks],
        events,
        samples,
      };
    return { ...result, nativeStateHash: stateHash(world.getState()) };
  } finally {
    world.dispose();
  }
}
if (process.argv[1]?.endsWith('L6/fists-route.ts')) {
  const tier = process.argv[2] === 'high' ? 'high' : 'low';
  const result = await fistsOnlyRoute(tier);
  writeFileSync(`docs/reports/fix53-b/L6-13-${tier}-diagnostic.json`, JSON.stringify(result, null, 2) + '\n');
  console.log(
    JSON.stringify({
      tier,
      completed: result.completed,
      phase: result.phase,
      stats: result.stats,
      offered: result.offered,
      attacks: result.attacks,
      nativeStateHash: result.nativeStateHash,
    }),
  );
}
