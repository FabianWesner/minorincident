import { environmentalFireIds, actionTraits } from '../../data/actions/catalog';
import { alphaDamageMultiplier, infectedTraits } from '../../data/infected';
import { dCos, dHypot, dSin } from '../../core/deterministicMath';
import type { EntitySnapshot } from '../world/types';
import type { DamageEvent } from './Damage';

/** Directional shields only stop front bullets; splash is radial and ignores shields. */
export function damageAmount(
  hit: DamageEvent,
  target: EntitySnapshot,
  shieldOpen = false,
  shieldFaceDot = 0.5,
  levelDirectScale = false,
): number {
  let amount = baseDamageAmount(hit, target, shieldOpen, shieldFaceDot, levelDirectScale);
  const act = actionTraits(hit.actionId),
    traits = infectedTraits(target.archetype);
  if (traits?.alpha) {
    let multiplier = alphaDamageMultiplier(act?.vsAlpha, hit.type);
    if (target.infected?.alphaType === 'armoured' && hit.type === 'bullet') {
      const dx = hit.origin.x - target.transform.x,
        dz = hit.origin.z - target.transform.z,
        distance = dHypot(dx, dz);
      const front = distance ? (dx * dCos(target.transform.yaw) - dz * dSin(target.transform.yaw)) / distance : 1;
      if (front >= 0.5) multiplier = 0.25;
    }
    if (target.infected?.specialAttack?.stage === 'recovery') multiplier *= 1.5;
    return Math.max(0, amount * multiplier);
  }
  // PO 2026-11-11 ("almost unlimited health"): the armored plate is the armor. Front hits take half damage, flank/rear
  // hits full; the plate no longer stacks with the generic armor factor (it was 25 % × 50 % = 12.5 % from the front).
  if (target.infected?.special === 'armor') {
    if (!act?.fire && hit.type !== 'explosive' && hit.type !== 'status') {
      const dx = hit.origin.x - target.transform.x,
        dz = hit.origin.z - target.transform.z,
        distance = dHypot(dx, dz);
      if (!distance || (dx * dCos(target.transform.yaw) - dz * dSin(target.transform.yaw)) / distance >= 0.5) amount *= 0.5;
    }
    return Math.max(0, amount);
  }
  if (hit.type !== 'status') amount *= 1 - (target.combat?.armor ?? 0);
  return Math.max(0, amount);
}
/** Common base, environmental scaling and directional shield calculation before archetype resistance. */
export function baseDamageAmount(
  hit: DamageEvent,
  target: EntitySnapshot,
  shieldOpen = false,
  shieldFaceDot = 0.5,
  levelDirectScale = false,
): number {
  let amount = hit.base * hit.multiplier;
  const act = actionTraits(hit.actionId),
    traits = infectedTraits(target.archetype);
  // Preserve the old 4.5 direct tick against the campaign Mega and arena bosses.
  if (act?.bossDirectScale !== undefined && hit.type === 'bullet' && levelDirectScale) amount *= act.bossDirectScale;
  const fireScale = traits?.fireScale;
  if (fireScale && (hit.fire || !!act?.fire || (!!fireScale.environmental && environmentalFireIds.has(hit.actionId))))
    amount *= fireScale.factor;
  // E11 environmental blasts retain 30% player damage; E07 enemy bursts keep their authored damage.
  if (
    hit.type === 'explosive' &&
    target.kind === 'player' &&
    (target.id === hit.sourceId || !hit.actionId.startsWith('infected.'))
  )
    amount *= 0.3;
  if (hit.type === 'bullet' && target.combat?.shield && !shieldOpen) {
    const dx = hit.origin.x - target.transform.x,
      dz = hit.origin.z - target.transform.z,
      distance = dHypot(dx, dz);
    const dot = distance ? (dx * dCos(target.transform.yaw) - dz * dSin(target.transform.yaw)) / distance : 1;
    if (dot >= shieldFaceDot - 1e-8) return 0;
  }
  return amount;
}
