import { surfaceUnder } from '../../content/districts/decorationSurface';
import type { SimWorld } from '../../sim/root/SimWorld';

/** Colours of what breaks out of each kind of ground. The first three are the ground itself, the last its fresh inside. */
const broken = {
  asphalt: ['#826e74', '#75636a', '#917d82', '#a8989a'],
  tile: ['#d9b99a', '#c9a88a', '#e6cbb0', '#b0937d'],
  grass: ['#8a6c4d', '#a9825a', '#7d9a45', '#6c543d'],
  wood: ['#b37337', '#d78441', '#9a6038', '#f0c684'],
  metal: ['#84969e', '#6b7c87', '#a9b7bb', '#566570'],
  gravel: ['#a39a8c', '#8f8174', '#bdb3a2', '#7d736b'],
} as const;

/** What an explosion tears out of the ground at this place. */
export function groundInks(world: SimWorld, x: number, z: number): readonly string[] {
  for (const d of world.systems.districts?.districts ?? []) {
    const surface = surfaceUnder(d.layout, x - d.origin[0], z - d.origin[1]);
    if (surface) return broken[surface as keyof typeof broken] ?? broken.gravel;
  }
  return broken.gravel;
}
