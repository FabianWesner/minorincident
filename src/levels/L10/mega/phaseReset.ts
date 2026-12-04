/** Reset the shared Mega actor state at a scripted phase boundary. */
import type { SimWorld } from '../../../sim/root/SimWorld';

export function resetMegaPhase(world: SimWorld, actorId: number, phase: 1 | 2 | 3): void {
  const e = world.entities.get(actorId),
    b = e?.infected;
  if (!e || !b) return;
  b.hidden = false;
  b.megaPhase = phase;
  b.specialAttack = undefined;
  b.state = 'chase';
  b.until = 0;
  if (e.combat) e.combat.attacking = false;
  b.specialCooldowns ??= {};
  b.specialCooldowns['alpha.grab-throw'] = world.tick;
  b.specialRecoveryUntil = 0;
  b.cooldown = world.tick;
  b.alphaSpecialStarted = world.tick - 180;
  if (e.combat) {
    e.combat.attacking = false;
    e.combat.staggerUntil = world.tick;
    e.combat.statuses.length = 0;
  }
}
