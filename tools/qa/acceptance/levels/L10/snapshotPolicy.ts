/** Owns the level's checkpoint storage format and entry-beat timing for playtest segments. */
import { ordinarySnapshot, type SnapshotPolicy } from '../snapshotPolicy';
export const snapshotPolicy: SnapshotPolicy = {
  ...ordinarySnapshot,
  maxSeconds: 1800,
  record(campaign, resume) {
    campaign.cureResume = { ...resume, cameraZoom: 1 } as import('../../../../../src/sim/progression/Campaign').CampaignSave['cureResume'];
    return { kind: 'campaign-save' };
  },
};
