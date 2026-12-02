/** Defines campaign seeds, authored route inputs and scripted actor selection for the generic A/B tour. */
import type { LevelId } from '../../../../src/sim/level/level';
import type { ProgressionPreset } from '../../../../src/sim/progression/Campaign';
import type { Finding, TourStop } from '../../tour-types';
import type { TourProofFields } from '../../tour-browser-policy';
export interface TourData {
  seedLevel: LevelId;
  earlySave: ProgressionPreset | null;
  findingIds: readonly Finding[];
  routes(stop: TourStop): { driveRoute?: readonly (readonly number[])[]; walkRoute?: number[][] };
  scriptedNpc(proof: TourProofFields): number | undefined;
}
export const ordinaryTourData = (id: LevelId): TourData => ({
  seedLevel: id,
  earlySave: null,
  findingIds: [],
  routes: () => ({}),
  scriptedNpc: () => undefined,
});
