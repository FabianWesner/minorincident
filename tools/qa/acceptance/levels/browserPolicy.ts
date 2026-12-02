/** Defines acceptance browser defaults that level packages specialize for entry, admission and resume. */
import type { CampaignSave } from '../../../../src/sim/progression/Campaign';
export const ordinaryBrowserPolicy = {
  batchCount: 1,
  admissionSeconds: '120',
  levelMinutes: 6,
  entry: 'debug' as 'debug' | 'new',
  resumable: false,
  canResume: (() => false) as (save: CampaignSave) => boolean,
};
