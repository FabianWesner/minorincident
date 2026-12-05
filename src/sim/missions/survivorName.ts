import { shelterLead, survivorCast } from '../../data/survivorRoster';
import type { EntitySnapshot } from '../world/types';

/** One identity label across the objective, wait line and minimap, including campaign handovers. */
export function survivorName(entity: EntitySnapshot): string {
  if (entity.companion) return 'Corgi';
  const survivor = entity.civilian?.survivor,
    model = entity.civilian?.model ?? entity.appearance?.asset;
  const known = survivorCast.find(s => s.key === survivor?.key || s.model === model);
  if (known) return known.name;
  if (survivor?.key === shelterLead.key || model === shelterLead.model) return shelterLead.name;
  // Unnamed shelter survivors get one short generic label (never a slot number: Q-252).
  return 'a survivor';
}
