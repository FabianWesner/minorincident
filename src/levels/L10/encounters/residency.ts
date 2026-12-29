/** The finale owns which admitted cohorts remain awake and which assault slots survive population trimming.
 * Residency consumes plain actor rosters; the level refreshes them on the public residency lifecycle event. */
import type { SimWorld } from '../../../sim/root/SimWorld';
import type { LevelTenEncounters } from '../LevelTenEncounters';
import { curePaceEncounters, cureEncounterSlots } from '../encounters';

export function publishEncounterResidency(world: SimWorld, encounters: LevelTenEncounters | null): void {
  const chunks = world.systems.chunks;
  if (!chunks) return;
  chunks.heldActors.clear();
  chunks.pinnedActors.clear();
  if (!encounters) return;
  const state = encounters.state;
  for (const group of curePaceEncounters) {
    const gateId = state.roadblockGates?.[group.id];
    if (gateId === undefined || world.entities.get(gateId)?.interactable?.open) continue;
    for (const slot of cureEncounterSlots(group)) {
      const id = state.spawned[`${slot.key}:0`];
      if (id !== undefined) chunks.heldActors.add(id);
    }
  }
  const mission = world.systems.missions?.state;
  if (mission?.states['cure-installed'] && !mission.states['cure-released'])
    for (const [key, id] of Object.entries(state.spawned)) if (key.startsWith('dispersal-assault:')) chunks.pinnedActors.add(id);
}
