import { installPursuitInterruption } from './interruption';
import { installPursuitHitResponses } from './hitResponses';
import { installPursuitHitAdmission } from './hitAdmission';
import { pursuitDamageAmount } from './damageAmount';
import { dHypot } from '../../../core/deterministicMath';
import type { SimWorld } from '../../../sim/root/SimWorld';
/** The persistent pursuer stays resident and converts a stun application into its authored hit interruption. */
export function installPursuitLifecycle(world: SimWorld): () => void {
  const ai = world.systems.infected!;
  const stopInterruption = installPursuitInterruption(world);
  const stopResponses = installPursuitHitResponses(world);
  const stopAdmission = installPursuitHitAdmission(world);
  const status = ai.events.on('status.applying', event => {
    if (event.type !== 'status.applying' || (event.def.kind !== 'stunned' && event.def.kind !== 'pinned')) return;
    const target = world.entities.get(event.actorId);
    if (!target?.infected?.pursuit) return;
    if (event.def.kind === 'pinned') {
      ai.completeStatusApplication(target.id);
      return;
    }
    world.systems.combat!.damage.apply({
      sourceId: event.sourceId,
      targetId: target.id,
      attackId: event.attackId,
      actionId: event.actionId,
      origin: target.transform,
      direction: { x: 0, z: 0 },
      base: 1,
      multiplier: 1,
      type: 'status',
      knockback: 0,
      stagger: event.def.duration,
    });
    ai.completeStatusApplication(target.id);
  });
  const residency = ai.events.on('residency.considering', event => {
    if (event.type === 'residency.considering' && event.actor.infected?.pursuit) ai.holdResidency(event.actor.id);
  });
  const respawn = ai.events.on('respawn.threat.considering', event => {
    if (event.type !== 'respawn.threat.considering') return;
    if (world.entities.get(event.actorId)?.infected?.pursuit) ai.holdRespawnThreat(event.actorId);
  });
  const repair = ai.events.on('solid.repairing', event => {
    if (event.type !== 'solid.repairing' || !event.actor.infected?.pursuit) return;
    const p = event.actor.transform,
      from = event.proposed,
      dx = p.x - from.x,
      dz = p.z - from.z,
      distance = dHypot(dx, dz);
    if (distance <= 0.3) return;
    p.x = from.x + (dx / distance) * 0.3;
    p.z = from.z + (dz / distance) * 0.3;
    ai.completeSolidRepair(event.actor.id);
  });
  const sequence = world.systems.combat?.observations.on('loadout.sequence.preparing', event => {
    if (event.type !== 'loadout.sequence.preparing') return;
    const ids = event.entities.find(e => e.infected?.pursuit)?.infected?.megaRocketIds ?? [];
    world.systems.combat!.overrideRestoreSequence(Math.max(event.sequence, ...ids));
  });
  const corpse = ai.events.on('corpse.solidity.considering', event => {
    if (event.type !== 'corpse.solidity.considering') return;
    if (event.actor.infected?.megaPhase && event.actor.transform.y > 2) ai.overrideCorpseSolidity(event.actor.id, false);
  });
  const amount = world.systems.combat?.observations.on('damage.amount.preparing', event => {
    if (event.type !== 'damage.amount.preparing') return;
    const target = world.entities.get(event.targetId);
    if (!target?.infected?.pursuit) return;
    world.systems.combat!.overrideDamageAmount(
      target.id,
      pursuitDamageAmount(world, event.hit, target, event.shieldOpen, event.shieldFaceDot, event.hardFullExplosive),
    );
  });
  return () => {
    stopInterruption();
    stopResponses();
    stopAdmission();
    amount?.();
    corpse();
    status();
    residency();
    respawn();
    repair();
    sequence?.();
  };
}
