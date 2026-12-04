import type { DamageEvent } from './Damage';
import type { Vec2 } from '../../core/maths';

/** Synchronous requests grouped by the declared Damage concern hooks. */
export type DamagePolicyEvent =
    | { type: 'damage.interrupting'; tick: number; hit: DamageEvent; targetId: number; protectedWindup: boolean }
    | { type: 'damage.stagger.preparing'; tick: number; hit: DamageEvent; targetId: number; stagger: number }
    | { type: 'damage.reaction.considering' | 'damage.flinch.considering' | 'damage.heavy.considering'; tick: number; hit: DamageEvent; targetId: number }
    | { type: 'damage.floor.considering'; tick: number; hit: DamageEvent; targetId: number }
    | { type: 'damage.flooring'; tick: number; hit: DamageEvent; targetId: number; until: number }
    | { type: 'damage.faction.considering' | 'damage.poise.preparing' | 'damage.knockdown.preparing'; tick: number; hit: DamageEvent; targetId: number; sourceId: number }
    | { type: 'damage.kick.sweeping'; tick: number; hit: DamageEvent; targetId: number; bodyId: number; from: Vec2 }
    | { type: 'damage.screening' | 'damage.admitting'; tick: number; hit: DamageEvent; targetId: number }
;
export interface DamagePolicyReply { hit?: DamageEvent; stagger?: number; claim?: true }
export type DamagePolicyHook = (event: DamagePolicyEvent) => DamagePolicyReply | undefined;
