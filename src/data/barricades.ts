/** Shared behavior and presentation carried by barricade archetypes. */
export interface BarricadeTraits {
  braceHeightFactor: number;
  attackCooldownTicks: number;
  vault: { maxHeight: number; climbers: readonly string[] } | null;
  render: { asset: string; skip: boolean };
}
export type BarricadeTraitOverrides = Partial<Omit<BarricadeTraits, 'render'>> & { render?: Partial<BarricadeTraits['render']> };

const ordinary: BarricadeTraits = {
  braceHeightFactor: 0.8,
  attackCooldownTicks: 0,
  vault: null,
  render: { asset: 'prop.barricade', skip: false },
};

let registered: Record<string, BarricadeTraits> = { 'device.barricade': ordinary };

export function registerBarricadeTraits(packages: readonly Readonly<Record<string, BarricadeTraitOverrides>>[]): void {
  registered = { 'device.barricade': ordinary };
  for (const entries of packages) {
    for (const [archetype, traits] of Object.entries(entries)) {
      if (registered[archetype]) throw new Error(`Barricade traits already registered: ${archetype}`);
      registered[archetype] = { ...ordinary, ...traits, render: { ...ordinary.render, ...traits.render } };
    }
  }
}

export function barricadeTraitsOf(archetype: string | undefined): BarricadeTraits {
  if (!archetype || !registered[archetype]) throw new Error(`Unknown barricade archetype: ${archetype ?? '(missing)'}`);
  return registered[archetype];
}
