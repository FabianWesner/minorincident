/** Defines native save-fixture capture steps and the shared output writer ports. */
import type { CampaignSave } from '../../../../src/sim/progression/Campaign';
import type { runLevel as run } from '../../../sim-runner/levels';
export interface SaveFixtureContext {
  seed: number;
  maxSeconds: number;
  runLevel: (...args: Parameters<typeof run>) => Promise<Awaited<ReturnType<typeof run>> | null>;
  emit(label: string, save: CampaignSave, kind: string, extra?: { tick?: number; checkpoint?: string }): void;
  fixture(label: string, kind: string, level: string, description: string, campaign: CampaignSave, resume?: unknown, extra?: object): void;
}
export interface SaveFixturePolicy {
  id: string;
  campaign: boolean;
  captureCampaign(ctx: SaveFixtureContext): Promise<void>;
  captureQa(ctx: SaveFixtureContext): Promise<void>;
}
