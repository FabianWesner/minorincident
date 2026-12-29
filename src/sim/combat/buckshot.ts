import { Rng } from '../../core/Rng';
import { actionTraits } from '../../data/actions/catalog';
import { severRules, type BodyPart } from '../../data/bodyDamage';
import { infectedTraits } from '../../data/infected';
import { keyed } from '../world/AgentKeys';
import type { EntitySnapshot } from '../world/types';
import type { BodyContact } from './BodyDamage';
import { hitZone, type ZoneResult } from './hitZone';
import { severable, severFor } from './severRules';

/** One health contact, independent pellet heights. The tissue threshold belongs to
 * the shell. Pattern density drops with distance even for a fully connected shot. */
export function shellCuts(seed: number, tick: number, contact: BodyContact, target: EntitySnapshot, source?: EntitySnapshot) {
  const { hit, zone, fraction } = contact;
  const rule = severRules.shotgun;
  const cuts: { root: BodyPart; zone: ZoneResult }[] = [];
  if (zone.distanceM > rule.maxRangeM! || !severable(target)) return cuts;
  if (fraction < rule.minFraction && !infectedTraits(target.archetype)?.alpha) return cuts;
  const shooter = source ? keyed(source).key : hit.sourceId;
  const rng = new Rng(seed, `pattern:${tick}:${hit.attackId}:${shooter}:${keyed(target).key}`);
  const count = hit.pelletRays?.length ?? actionTraits(hit.actionId)?.pellets ?? 1;
  const density = Math.min(1, (rule.maxRangeM! - zone.distanceM) / 5);
  for (let i = 0; i < count; i++) {
    if (rng.next() > density * density) continue;
    const ray = hit.pelletRays?.[i] ?? hit.aim ?? hit.direction;
    const pitch = (hit.aim?.y ?? 0) + (2 * rng.next() - 1) * (0.07 + 0.21 / Math.max(1, zone.distanceM));
    const pellet = { ...hit, attackId: Math.floor(rng.next() * 0x7fffffff), aim: { ...ray, y: pitch } };
    const entry = hitZone(seed, tick, pellet, target, source, zone.prone);
    if (entry.zone === 'torso' || cuts.some(c => c.zone.zone === entry.zone)) continue;
    const [root] = severFor(seed, tick, pellet, target, entry, fraction, target.health.current <= 0, shooter);
    if (!root) continue;
    if (root === 'head') cuts.unshift({ root, zone: entry });
    else cuts.push({ root, zone: entry });
  }
  return cuts.slice(0, 2);
}
