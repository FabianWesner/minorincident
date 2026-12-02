/** Authored regional spawn quotas count resident and serialized actors together.
 * Separate lifetime and recoverable caps express finite encounter stock and repeatable waves as numeric data. */
import type { SimWorld } from '../root/SimWorld';
import type { InfectedSpawn } from '../ai/types';
import type { EntitySnapshot } from '../world/types';

export function spawnAdmission(
  world: SimWorld,
  archetype: string,
  options: InfectedSpawn,
  stage: 'request' | 'queue' | 'make',
): 'ok' | 'defer' {
  const quotas = world.rules.director.spawnQuotas;
  if (!quotas) return 'ok';
  const region = options.encounterRegion;
  const counted = quotas.archetypes.includes(archetype);
  if (stage === 'request') {
    if (counted && !quotas.exemptVariants.includes(options.variant ?? '') && !region)
      throw new RangeError('Spawn requires an authored region');
    if (region && !(region in quotas.regions)) throw new RangeError(`Unknown spawn region: ${region}`);
    return 'ok';
  }
  if (!counted || (stage === 'make' && quotas.exemptVariants.includes(options.variant ?? ''))) return 'ok';
  if (!region) {
    if (stage === 'make') throw new RangeError('Spawn requires an authored region');
    return 'ok';
  }
  const cap = quotas.regions[region];
  if (!cap) throw new RangeError(`Unknown spawn region: ${region}`);
  let total = 0,
    recovering = 0;
  const count = (e: EntitySnapshot) => {
    if (
      !quotas.archetypes.includes(e.archetype) ||
      e.infected?.pursuit ||
      quotas.exemptVariants.includes(e.infected?.variant ?? '') ||
      e.infected?.encounterRegion !== region
    )
      return;
    total++;
    if (e.health.current > 0 || (e.infected?.recoverAt ?? -1) >= 0) recovering++;
  };
  for (const e of world.entities.iterate()) count(e);
  for (const e of world.systems.chunks?.inactiveEntities() ?? []) count(e);
  if (total < cap.total && recovering < cap.recovering) return 'ok';
  if (stage === 'queue') return 'defer';
  throw new Error('Authored spawn region cap reached');
}
