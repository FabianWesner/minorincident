/** Authored damage exemptions for protected actors. */
import type { SimWorld } from '../root/SimWorld';
import type { EntitySnapshot } from '../world/types';
import type { ActionDef } from '../../data/actions/schema';

/** @levelStrategy A behavior contract for a shared concept; the architecture guard counts each method separately. */
export interface DamageStrategy {
  /** Supply a level-owned base damage for an authored hit. */
  base?(hit: { type: string; base: number }, source: EntitySnapshot, melee: ActionDef['courierMelee']): number | undefined;
  /** This hit does nothing at all (protected followers, safe rooms). */
  immune?(world: SimWorld, hit: { actionId: string; type: string }, source: EntitySnapshot, target: EntitySnapshot): boolean;
}
