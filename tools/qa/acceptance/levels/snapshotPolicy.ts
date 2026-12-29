/** Defines checkpoint serialization and entry-beat timing for the generic playtest snapshot driver. */
import type { CampaignSave } from '../../../../src/sim/progression/Campaign';
import type { SimWorld } from '../../../../src/sim/root/SimWorld';
import type { Mission } from '../../../../src/sim/missions/Mission';
type MissionResume = ReturnType<Mission['saveResume']>;
export interface SnapshotPolicy {
  maxSeconds: number;
  record(campaign: CampaignSave, resume: MissionResume): { kind: 'campaign-save' | 'mission-resume'; resume?: MissionResume };
  defer(world: SimWorld, id: string): boolean;
  ready(world: SimWorld, id: string): boolean;
}
export const ordinarySnapshot: SnapshotPolicy = {
  maxSeconds: 1500,
  record: (_campaign, resume) => ({ kind: 'mission-resume', resume }),
  defer: () => false,
  ready: () => true,
};
