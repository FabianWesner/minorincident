/** Native QA routes own input policies and level report extras; the driver owns loading, common receipts and disposal. */
import type { SimWorld } from '../../../../src/sim/root/SimWorld';
import type { LevelId } from '../../../../src/sim/level/level';
import type { CampaignSave } from '../../../../src/sim/progression/Campaign';
import type { MissionResult } from '../../../../src/sim/missions/types';
import type { LevelReport } from '../../../sim-runner/levels';
import type { LevelRunHooks } from '../../../sim-runner/load';
import type { BotOptions } from '../../../../src/debug/bot/contract';
export interface NativeContext {
  world: SimWorld;
  report: LevelReport;
  maxSeconds: number;
  street: NonNullable<BotOptions['street']>;
  hooks?: LevelRunHooks;
  onComplete?: (world: SimWorld, result: MissionResult) => void;
}
import type { ProbePolicy } from './probePolicy';
import type { StagePolicy } from './stagePolicy';
import type { KitingPolicy } from './kitingPolicy';
import type { VerdictPolicy } from './verdictPolicy';
import type { FixtureContext, FixtureTasks } from './fixtureContext';
import type { PassivePolicy } from './passivePolicy';
export interface NativePolicy<Id extends LevelId = LevelId> {
  readonly passive: PassivePolicy;
  readonly fixturePlan: readonly string[];
  fixtures(context: FixtureContext): FixtureTasks;
  readonly verdict: VerdictPolicy;
  readonly kiting: KitingPolicy;
  readonly stages: StagePolicy;
  readonly probe: ProbePolicy;
  readonly id: Id;
  readonly maxSeconds: number;
  readonly typical: boolean;
  readonly ownReport: boolean;
  run(context: NativeContext): LevelReport;
  finish?(context: NativeContext): void;
  carry?(context: NativeContext, campaign: CampaignSave): void;
}
