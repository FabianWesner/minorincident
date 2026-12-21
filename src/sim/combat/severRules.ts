/**
 * Which landed hits sever which part (src/data/bodyDamage.ts `severRules`). Uniform for every eligible infected:
 * the humanoid infected roster, including Alphas. Animals have no matching rig.
 * One private draw stream per contact keyed by (seed, tick, attack, source, victim); no shared stream advances.
 */
import { actionTraits } from '../../data/actions/catalog';
import { blastParts, severClassOf, severRules, type BodyPart, type SeverClass } from '../../data/bodyDamage';
import { humanInfected, infectedTraits } from '../../data/infected';
import { Rng } from '../../core/Rng';
import { keyed } from '../world/AgentKeys';
import type { EntitySnapshot } from '../world/types';
import type { DamageEvent } from './Damage';
import type { ZoneResult } from './hitZone';
import { isMissing } from '../body/bodyState';

const eligibleArchetypes = new Set(humanInfected.map(d => d.id));
/** Bodies whose parts can be cut: humanoid infected (alive, downed or turning back up). */
export const severable = (e: EntitySnapshot): boolean => !!e.infected && eligibleArchetypes.has(e.archetype) && !e.corpse;

export function severClass(hit: DamageEvent): SeverClass | undefined {
  if (hit.protectParts === 'all' || hit.type === 'status' || hit.fire) return undefined;
  if (hit.type === 'explosive') return actionTraits(hit.actionId)?.effect?.kind === 'fire' ? undefined : 'blast';
  return severClassOf[hit.actionId];
}

/**
 * Reopening the same Alpha wound can break a part even when no individual blow could
 * clear the threshold. Count wound contacts, never rays. Credit at most the current
 * blow per matching wound and never more than the health actually missing. A blast
 * tests the whole body. Range, class and the lethal head gate still apply to this hit.
 */
function enoughDamage(target: EntitySnapshot, cls: SeverClass, zone: ZoneResult, fraction: number): boolean {
  const minimum = severRules[cls].minFraction;
  if (fraction >= minimum) return true;
  if (!infectedTraits(target.archetype)?.alpha || !target.body || target.health.max <= 0) return false;
  if ((target.health.max - target.health.current) / target.health.max < minimum) return false;
  const type = cls === 'blast' ? 'blunt' : cls === 'shotgun' || cls === 'rifle' ? 'bullet' : 'cut';
  let contacts = 0;
  for (const w of target.body.wounds)
    if (w.type === type && (cls === 'blast' || w.zone === zone.zone)) contacts += w.count;
  return contacts * fraction >= minimum;
}

/**
 * The cut roots of one contact. `fraction` is the post-mitigation damage of the contact before the health cap divided
 * by max health; `kills` is true when this contact leaves the body at 0 HP (only such a hit can take the head).
 */
export function severFor(
  seed: number,
  tick: number,
  hit: DamageEvent,
  target: EntitySnapshot,
  zone: ZoneResult,
  fraction: number,
  kills: boolean,
  /** Stable agent key of the source (locality: never the raw entity id). */
  sourceKey: number = hit.sourceId,
): BodyPart[] {
  const cls = severClass(hit);
  if (!cls || !severable(target)) return [];
  const rule = severRules[cls];
  if (!enoughDamage(target, cls, zone, fraction)) return [];
  if (rule.maxRangeM !== undefined) {
    const reach = cls === 'blast' ? rule.maxRangeM * (hit.radius ?? 3) : rule.maxRangeM;
    if (zone.distanceM > reach) return [];
  }
  const rng = new Rng(seed, `sever:${tick}:${hit.attackId}:${sourceKey}:${keyed(target).key}`);
  const cuts: BodyPart[] = [];
  const add = (part: BodyPart | undefined) => {
    if (part && !isMissing(target.body, part) && !cuts.includes(part)) cuts.push(part);
  };
  if (cls === 'blast') {
    const limbs = ['armL', 'armR', 'legL', 'legR'] as const;
    for (let i = 0; i < blastParts; i++) {
      const limb = limbs[Math.floor(rng.next() * 4)];
      if (rng.next() < (limb.startsWith('arm') ? rule.arm.chance : rule.leg.chance)) add(level(cls, limb, rng.next()));
    }
  } else if (zone.zone !== 'torso' && zone.zone !== 'head') {
    const arm = zone.zone.startsWith('arm');
    if (rng.next() < (arm ? rule.arm.chance : rule.leg.chance)) add(level(cls, zone.zone, rng.next()));
  }
  // Head loss is a permanent death, so only a killing head-zone hit (any zone for a blast) can take it.
  if (kills && !hit.protectParts && (zone.zone === 'head' || cls === 'blast') && rng.next() < rule.head) add('head');
  return cuts;
}

/** Cut level within the zone's limb by the class weights. */
function level(cls: SeverClass, zone: 'armL' | 'armR' | 'legL' | 'legR', u: number): BodyPart {
  const side = zone.endsWith('L') ? 'L' : 'R',
    rule = severRules[cls];
  if (zone.startsWith('arm')) {
    const { hand, foreArm } = rule.arm;
    return `${u < hand ? 'hand' : u < hand + foreArm ? 'foreArm' : 'arm'}${side}` as BodyPart;
  }
  return `${u < rule.leg.shin ? 'shin' : 'leg'}${side}` as BodyPart;
}
