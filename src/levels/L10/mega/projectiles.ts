import { l10Services } from '../services';
import { megaAlpha } from './constants';
import { pursuitMovePolicy } from './movePolicy';
import type { SimWorld } from '../../../sim/root/SimWorld';
/** The pursuer emits its impact cue and hurts a living missile when it lands. */
export function installPursuitProjectiles(world: SimWorld): () => void {
  const concern = l10Services(world).concernHooks.projectilePolicy.install(event => {
    if (event.type === 'projectile.impacted') {
      if (!world.entities.get(event.actorId)?.infected?.pursuit) return;
      world.events.emit({ type: 'mega.move-impact', tick: world.tick, sourceId: event.actorId, position: event.position });
    }
    if (event.type === 'projectile.settling') {
      if (!world.entities.get(event.actorId)?.infected?.pursuit) return;
      const e = world.entities.get(event.targetId)!,
        a = event.attack,
        f = a.projectile!;
      world.systems.combat!.damage.apply({
        sourceId: event.actorId,
        targetId: e.id,
        attackId: a.attackId,
        actionId: 'infected.throw-fall',
        thrownFall: true,
        origin: { x: e.transform.x, z: e.transform.z },
        direction: { x: f.dx, z: f.dz },
        base: 15,
        multiplier: 1,
        type: 'projectile',
        knockback: 0,
        stagger: 0.3,
      });
    }
    if (event.type === 'projectile.pickup.considering') {
      const source = world.entities.get(event.actorId);
      if (!source?.infected?.pursuit || !pursuitMovePolicy(event.move).megaRubble) return;
      const index = world.systems.hazards?.debris.spawnRubble(source.transform, source.transform.y + 0.3, world.tick);
      if (index !== undefined) return { pickup: { id: -index - 1, corpse: false, living: false } };
    }
    if (event.type === 'projectile.launching') {
      if (!world.entities.get(event.actorId)?.infected?.pursuit) return;
      const f = event.attack.projectile!;
      f.range = f.living ? Math.max(0.1, Math.min(35, event.distance - 1.8)) : Math.min(35, event.distance);
      f.radius = Math.max(2, f.radius ?? 1);
    }
    if (event.type === 'projectile.contact.considering') {
      if (!world.entities.get(event.actorId)?.infected?.pursuit) return;
      const target = world.entities.get(event.targetId)!;
      if (Math.abs(event.height - target.transform.y) > 1.4) return { result: false };
    }
    if (event.type === 'projectile.hitting') {
      if (!world.entities.get(event.actorId)?.infected?.pursuit) return;
      event.hit.base = event.attack.projectile!.living ? megaAlpha.moves['alpha.living-missile'].damage : 25;
    }
    return undefined;
  });





  return () => {
    concern();
  };
}
