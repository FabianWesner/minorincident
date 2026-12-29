/** Resolve serialized civilian routine tags from the active world's district, with neutral campaign defaults. */
import { civilianRoutineLabels } from '../../data/npcs';
import type { SimWorld } from '../root/SimWorld';
import type { DistrictGameplay } from '../../content/districts/types';

export type CivilianRoutine = keyof typeof civilianRoutineLabels;

export function districtRoutineLabels(gameplay: DistrictGameplay | undefined): Record<CivilianRoutine, string> {
  return { ...civilianRoutineLabels, ...gameplay?.populationRoutines };
}

export function routineLabel(gameplay: DistrictGameplay | undefined, routine: CivilianRoutine): string {
  return gameplay?.populationRoutines?.[routine] ?? civilianRoutineLabels[routine];
}

export function worldRoutineLabel(world: SimWorld, routine: CivilianRoutine): string {
  const gameplay = world.systems.districts?.districts.find(district => district.gameplay.morningTown)?.gameplay;
  return routineLabel(gameplay, routine);
}
