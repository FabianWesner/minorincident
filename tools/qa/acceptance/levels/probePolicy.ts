/** Acceptance run policy: the level owns stationary timing, input stopping and additional observation setup. */
import type { SimWorld } from '../../../../src/sim/root/SimWorld';
import type { NativeReceipt, Tier } from '../../accept/probe';
export interface ProbePolicy {
  enrich(receipt: NativeReceipt, replay: (seed: number) => Promise<NativeReceipt>): Promise<void>;
  readonly stationarySeconds: number | undefined;
  readonly passiveHoldSeconds: number | undefined;
  stationary(world: SimWorld): void;
  prepare(world: SimWorld, policy: NativeReceipt['policy'], tier: Tier): void;
  observe(world: SimWorld, policy: NativeReceipt['policy'], tier: Tier): (receipt: NativeReceipt) => void;
}
