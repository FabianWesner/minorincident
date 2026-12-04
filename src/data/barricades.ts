/** Shared behavior and presentation carried by barricade archetypes. */
export interface BarricadeTraits {
  braceHeightFactor: number;
  lungeRecoveryTicks: number;
  attackCooldownTicks: number;
  hunterTarget: boolean;
  vault: { group: string; maxHeight: number; climbers: readonly string[] } | null;
  render: { asset: string; yScale: number; hinge: string | null; skip: boolean };
}

const ordinary: BarricadeTraits = {
  braceHeightFactor: 0.8,
  lungeRecoveryTicks: 30,
  attackCooldownTicks: 0,
  hunterTarget: false,
  vault: null,
  render: { asset: 'prop.barricade', yScale: 0, hinge: null, skip: false },
};

const registered: Record<string, BarricadeTraits> = { 'device.barricade': ordinary };
const registeredGroups: Record<string, BarricadeTraits> = {};

export function registerBarricadeTraits(entries: Readonly<Record<string, BarricadeTraits>>): void {
  for (const [archetype, traits] of Object.entries(entries)) {
    if (registered[archetype]) throw new Error(`Barricade traits already registered: ${archetype}`);
    registered[archetype] = traits;
  }
}

export function registerBarricadeGroup(groupId: string, traits: BarricadeTraits): void {
  if (registeredGroups[groupId]) throw new Error(`Barricade group traits already registered: ${groupId}`);
  registeredGroups[groupId] = traits;
}

export function barricadeTraitsOf(archetype: string | undefined, groupId?: string): BarricadeTraits {
  return (groupId && registeredGroups[groupId]) || (archetype && registered[archetype]) || ordinary;
}
