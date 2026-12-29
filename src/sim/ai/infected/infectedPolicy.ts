import type { EntitySnapshot } from '../../world/types';
import type { InfectedSpecialMove } from '../../../data/infected';

/** Synchronous level policy requests grouped by their declared concern hooks. */
export type InfectedPolicyEvent =
  { type: 'special.starting'; tick: number; actorId: number; move: InfectedSpecialMove;
        target: import('./specials').SpecialTarget; area: import('./specials').SpecialArea; follower: boolean }
  | { type: 'corpse.solidity.considering'; tick: number; actor: EntitySnapshot }
  | { type: 'solid.repairing'; tick: number; actor: EntitySnapshot; proposed: EntitySnapshot['transform'] }
  | { type: 'respawn.threat.considering'; tick: number; actorId: number }
  | { type: 'status.applying'; tick: number; actorId: number; def: import('../../../data/actions/schema').StatusDef; sourceId: number; actionId: string; attackId: number }
  | { type: 'residency.considering'; tick: number; actor: EntitySnapshot }
  | { type: 'projectile.launching'; tick: number; actorId: number; attack: import('../types').InfectedSpecialAttack; distance: number }
  | { type: 'projectile.hitting'; tick: number; actorId: number; attack: import('../types').InfectedSpecialAttack; hit: import('../../combat/Damage').DamageEvent }
  | { type: 'projectile.contact.considering'; tick: number; actorId: number; targetId: number; height: number }
  | { type: 'projectile.pickup.considering'; tick: number; actorId: number; move: InfectedSpecialMove }
  | { type: 'projectile.impacted'; tick: number; actorId: number; position: { x: number; z: number } }
  | { type: 'projectile.settling'; tick: number; actorId: number; targetId: number; attack: import('../types').InfectedSpecialAttack }
  | { type: 'alpha.special.considering'; tick: number; actorId: number; targetId: number }
  | { type: 'targeting.considering'; tick: number; actorId: number; reason: 'hit' | 'notice' | 'outrun' | 'smoke' | 'throwable' | 'cover' }
  | { type: 'separation.pose.considering'; tick: number; actorId: number }
  | { type: 'separation.shift.considering'; tick: number; actorId: number; shift: number }
  | { type: 'support.considering'; tick: number; actorId: number; targetId: number }
  | { type: 'special.recovering'; tick: number; actorId: number; cancelled: boolean }
  | { type: 'special.updating'; tick: number; actorId: number };
export interface InfectedPolicyReply {
  claim?: true;
  result?: boolean;
  shift?: number;
  pickup?: { id: number; corpse: boolean; living: boolean };
}
export type InfectedPolicyHook = (event: InfectedPolicyEvent) => InfectedPolicyReply | undefined;
