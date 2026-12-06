import type { LevelId } from '../../../src/sim/level/level';
import { precedingCampaignLevel } from './campaignOrder';
export const carriedSaveProducerTool = 'tools/qa/carried-save.ts';

/** Artifact paths produced by the immediate predecessor's QA package for a campaign entry. */
export function carriedSaveArtifactFor(entry: LevelId) {
  const producer = precedingCampaignLevel(entry),
    root = `docs/reports/fix51-r10c/${producer}-`;
  return {
    provenance: `${root}carried-save-provenance.json`,
    producerTool: carriedSaveProducerTool,
    archive: (tier: 'low' | 'high') => `${root}${tier}-carried-save.json.gz`,
  };
}
