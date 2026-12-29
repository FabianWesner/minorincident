import { infectedTraits } from '../../data/infected';
import type { EntitySnapshot } from '../world/types';
import { Status } from './Status';

/** The lure zone and the brain must agree, including when a status starts mid-lure. */
export function lureProtected(e: EntitySnapshot, tick: number): boolean {
  const b = e.infected;
  if (!b || b.scripted || b.specialAttack || b.recoverAt >= 0 || e.emerging || e.infectionRise) return true;
  if (Status.stunned(e, tick) || (e.combat?.reaction && tick < e.combat.reaction.until)) return true;
  return !!e.combat?.statuses.some(s => s.expires > tick && (s.kind === 'pinned' || s.kind === 'burning'));
}

/** Protected suits and bosses can fight through the burn. The butcher is vulnerable. */
export function fearsFire(e: EntitySnapshot): boolean {
  const role = infectedTraits(e.archetype);
  return !!e.infected && !role?.alpha && !e.infected.alphaType && (role?.fireScale?.factor ?? 1) >= 1;
}

/** A passive burn marker blocks recruitment. Only damaging fire drives escape and flailing. */
export function panicsFromFire(e: EntitySnapshot, tick: number): boolean {
  return !!e.combat?.statuses?.some(s => s.kind === 'burning' && s.expires > tick && s.def.dps > 0) && fearsFire(e);
}
