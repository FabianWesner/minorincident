import { HookSlot } from './HookSlot';
import type { DamagePolicyHook } from '../../../sim/combat/damagePolicy';
import type { InfectedPolicyHook } from '../../../sim/ai/infected/infectedPolicy';
/** Encounter-lifetime callback state owned entirely by L10. */
export class PursuitConcernHooks {
  readonly hitResponse = new HookSlot<DamagePolicyHook>();
  readonly hitAdmission = new HookSlot<DamagePolicyHook>();
  readonly crowdImpact = new HookSlot<DamagePolicyHook>();
  readonly lifecycle = new HookSlot<InfectedPolicyHook>();
  readonly separation = new HookSlot<InfectedPolicyHook>();
  readonly projectilePolicy = new HookSlot<InfectedPolicyHook>();
  readonly specialPolicy = new HookSlot<InfectedPolicyHook>();
}
