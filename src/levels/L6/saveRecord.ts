import { foldLegacyHandover } from '../../sim/progression/legacyHandover';
import { boundaryOf } from '../../sim/progression/campaignBoundary';

declare module '../../sim/missions/types' {
  interface LevelResults { survivorsIn?: number; survivorsLost?: number }
}

/** Move the legacy L6 exit group out of results and into L6's handover record. */
export function migrateL6SaveRecord(raw: Record<string, unknown>): Record<string, unknown> {
  return foldLegacyHandover(raw, 'L6', 'l6EscapedSurvivors', boundaryOf(raw, 'L6', 'stored') === 'completed');
}

/** L6 owns the carried group and ensures its actors remain valid civilian snapshots. */
export function validL6SaveRecord(save: import('../../sim/progression/Campaign').CampaignSave): boolean {
  const result = save.results?.L6;
  return !result || result.escapedSurvivors === undefined;
}
