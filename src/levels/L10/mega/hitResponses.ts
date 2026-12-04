import { pursuitPipeBombRearmTicks } from './constants';
import './damageEvents';
import type { SimWorld } from '../../../sim/root/SimWorld';
/** The pursuer keeps its own poise, protects an existing knockdown, and receives capped crowd-impact hits. */
export function installPursuitHitResponses(world: SimWorld): () => void {
  const damage = world.systems.combat!.damage;
  const faction = damage.observations.on('damage.faction.considering', event => {
    if (event.type !== 'damage.faction.considering') return;
    if (event.hit.thrownFall && world.entities.get(event.sourceId)?.infected?.pursuit && world.entities.get(event.targetId)?.infected)
      damage.allowFactionHit(event.targetId);
  });
  const poise = damage.observations.on('damage.poise.preparing', event => {
    if (event.type === 'damage.poise.preparing' && world.entities.get(event.targetId)?.infected?.pursuit) damage.holdPoise(event.targetId);
  });
  const knockdown = damage.observations.on('damage.knockdown.preparing', event => {
    if (event.type !== 'damage.knockdown.preparing') return;
    const source = world.entities.get(event.sourceId),
      target = world.entities.get(event.targetId);
    if (source?.infected?.pursuit && (target?.survivor?.knockdown?.until ?? 0) > world.tick) damage.holdKnockdown(event.targetId);
  });
  const kick = damage.observations.on('damage.kick.sweeping', event => {
    if (event.type !== 'damage.kick.sweeping' || !world.entities.get(event.targetId)?.infected?.pursuit) return;
    damage.apply({
      ...event.hit,
      sourceId: event.bodyId,
      targetId: event.targetId,
      origin: event.from,
      base: 1,
      multiplier: 1,
      type: 'status',
      knockback: 0.4,
      stagger: 0.5,
      knockdown: false,
      knockdownTicks: 0,
    });
    damage.completeKickSweep(event.targetId);
  });
  const floor = damage.observations.on('damage.floor.considering', event => {
    if (event.type !== 'damage.floor.considering') return;
    const target = world.entities.get(event.targetId);
    if (target?.infected?.pursuit && world.tick < (target.infected.pipeBombReady ?? 0)) damage.holdFlooring(target.id);
  });
  const flooring = damage.observations.on('damage.flooring', event => {
    if (event.type !== 'damage.flooring') return;
    const target = world.entities.get(event.targetId);
    if (target?.infected?.pursuit) target.infected.pipeBombReady = event.until + pursuitPipeBombRearmTicks;
  });
  return () => {
    faction();
    poise();
    knockdown();
    kick();
    floor();
    flooring();
  };
}
