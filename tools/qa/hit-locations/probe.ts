/** Paired finishing contacts against one fresh runner per trial. No bot aim or level composition bias. */
import '../../../src/debug/scenarios';
import { SimWorld } from '../../../src/sim/root/SimWorld';
import { catalog } from '../../../src/data/actions/catalog';
import { comboDefinition, meleeChains } from '../../../src/data/meleeCombos';
import { Rng } from '../../../src/core/Rng';
import type { ResolvedHit } from '../../../src/sim/combat/BodyDamage';
import type { DamageEvent } from '../../../src/sim/combat/Damage';

const world = new SimWorld();
await world.init();
world.loadScenario('horde-arena', 25);
const actor = world.entities.get(world.requireInfected().spawn('infected.runner', { x: 8, z: 0 }))!;
const original = structuredClone(actor);
const shooter = world.entities.get(1)!;
let last: ResolvedHit | undefined;
world.events.on('combat.resolved', ev => {
  if (ev.type === 'combat.resolved') last = ev;
});
const n = 4000;
for (const name of ['handgun', 'assault-rifle', 'shotgun', 'bat', 'fire-axe', 'grenade']) {
  const rng = new Rng(1, 'paired');
  const actionId = 'weapon.' + name,
    base = catalog[actionId];
  const zones = { head: 0, torso: 0, armL: 0, armR: 0, legL: 0, legR: 0 };
  let heads = 0,
    permanent = 0,
    yaw = 0,
    heading = 0,
    backs = 0,
    travel = 0;
  for (let i = 0; i < n; i++) {
    world.tick = i + 1;
    Object.assign(actor, structuredClone(original));
    delete actor.body;
    delete actor.corpse;
    delete actor.knockbackSlide;
    actor.health.current = 1;
    actor.transform.yaw = Math.PI;
    world.spatial.set(actor.id, 8, 0);
    const combo = i % (meleeChains[actionId]?.length ?? 1),
      def = comboDefinition(base, combo);
    const type = name === 'grenade' ? 'explosive' : def.category === 'melee' ? 'melee' : 'bullet';
    const d = type === 'bullet' ? 1 + 7 * rng.next() : type === 'melee' ? 0.8 + rng.next() : 0.5 + 2 * rng.next();
    const offset = (rng.next() - 0.5) * 0.56;
    const origin = { x: 8 - d, z: 0 };
    Object.assign(shooter.transform, origin);
    const hit: DamageEvent & { combo: number } = {
      attackId: i + 1,
      sourceId: 1,
      targetId: actor.id,
      actionId,
      origin,
      type,
      combo,
      direction: { x: 1, z: 0 },
      aim: { x: 1, z: offset / d },
      base: def.damage,
      multiplier: 1,
      knockback: def.knockback,
      stagger: def.stagger,
      radius: def.splash?.radius,
    };
    world.systems.combat!.damage.apply(hit);
    const h = last!;
    if (h?.attackId !== hit.attackId || !h.fall) throw Error(JSON.stringify({ name, i, h }));
    zones[h.zone]++;
    if (h.headLost) heads++;
    if (h.outcome === 'permanent') permanent++;
    yaw += Math.acos(Math.cos(h.landing.yaw - Math.PI));
    heading += Math.abs(Math.atan2(h.fall.direction.z, h.fall.direction.x));
    travel += Math.hypot(h.displacement.x, h.displacement.z);
    if (h.fall.supine) backs++;
  }
  console.log(
    JSON.stringify({
      name,
      n,
      zones,
      heads,
      permanent,
      yaw: (yaw * 180) / Math.PI / n,
      heading: (heading * 180) / Math.PI / n,
      backs,
      travel: travel / n,
    }),
  );
}
world.dispose();
