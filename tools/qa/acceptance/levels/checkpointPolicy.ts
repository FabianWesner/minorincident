/** Defines generic checkpoint preservation, dirtiness and receipt steps for the acceptance driver. */
import type { SimWorld } from '../../../../src/sim/root/SimWorld';
import type { Mission } from '../../../../src/sim/missions/Mission';
import type { MissionCheckpoint } from '../../../../src/sim/missions/types';
import type { MegaPursuitState } from '../../../../src/levels/L10/mega/MegaPursuit';
import type { FixtureReceipt } from '../../accept/fixtures';
import type { Tier } from '../../accept/probe';
export interface CheckpointPolicy {
  preservesWorld(mission: Mission): boolean;
  dirty(world: SimWorld, id: string, expected: MissionCheckpoint): void;
  extra(ctx: {
    result: FixtureReceipt;
    id: string;
    tier: Tier;
    restored: { cure: boolean; bossHp: number | null; bossMode: string | null } | null;
    expected: MissionCheckpoint;
    expectedBoss?: MegaPursuitState;
    value: unknown;
    path: string;
  }): void;
}
export const ordinaryCheckpoint: CheckpointPolicy = { preservesWorld: () => false, dirty() {}, extra() {} };
