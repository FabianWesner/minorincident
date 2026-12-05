import { cureEncounters, cureEncounterSlots } from '../../../../../src/levels/L10/encounters';

/** Count authored actor slots for the shared renderer identity census. */
export function authoredEncounterAssetSlots(): Record<string, number> {
  const slots: Record<string, number> = {};
  for (const encounter of cureEncounters)
    for (const slot of cureEncounterSlots(encounter)) slots[slot.archetype] = (slots[slot.archetype] ?? 0) + 1;
  return slots;
}
