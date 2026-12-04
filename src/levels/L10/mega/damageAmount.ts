import type { SimWorld } from '../../../sim/root/SimWorld';
import type { EntitySnapshot } from '../../../sim/world/types';
import { baseDamageAmount, type DamageEvent } from '../../../sim/combat/Damage';
import { actionTraits } from '../../../data/actions/catalog';
import { megaAlpha } from '../../../data/megaAlpha';
import { worldFlag } from '../../../sim/level/worldFlags';
/** Pursuit rocket calibration and asymptotic pre-cure health floor, before the finale armour scale. */
export function pursuitDamageAmount(world: SimWorld, hit: DamageEvent, target: EntitySnapshot,
  shieldOpen: boolean, shieldFaceDot: number, hardFullExplosive: boolean): number {
  let amount = baseDamageAmount(hit, target, shieldOpen, shieldFaceDot, hardFullExplosive, true);
  const act = actionTraits(hit.actionId), megaVulnerable = worldFlag(world, 'bossVulnerable');
    if (act?.rocket && hit.type === 'explosive')
      amount = target.health.max * (hit.direct ? megaAlpha.directRocketFraction : megaAlpha.splashRocketFraction);
    if (megaVulnerable) return Math.max(0, amount);
    // PO 2026-11-12/11-20: before the cure every hit hurts but less the lower it is (headroom² above the floor),
    // so the Mega can never be brought down; MegaPursuit regenerates it.
    const floor = target.health.max * megaAlpha.conventionalFloor,
      headroom = Math.max(0, Math.min(1, (target.health.current - floor) / Math.max(1e-6, target.health.max - floor)));
    return Math.min(Math.max(0, amount) * headroom * headroom, Math.max(0, target.health.current - floor));
}
