/** Owns the level's acceptance browser entry, admission budget and saved-session rules. */
import { ordinaryBrowserPolicy } from '../browserPolicy';
export const browserPolicy = {
  ...ordinaryBrowserPolicy,
  batchCount: 8,
  admissionSeconds: '1800',
  levelMinutes: 9,
  resumable: true,
  canResume: (save: import('../../../../../src/sim/progression/Campaign').CampaignSave) => !!save.levelResume,
};
