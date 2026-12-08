import type { StageReceipt } from '../stageReceipt';
import { retreatTarget } from './targets';
import { tenRunMean, type TenRunValue } from '../../../accept/tenRunMean';

export const stageReceipt: StageReceipt = async (base, context) => {
  const rows = Array.from({ length: 10 }, (_, i) => {
    const seed = i + 1, source = context.acceptance(seed) ?? (seed === 1 ? base : undefined), phase = source?.threat?.phases.find(row => row.key === 'step/retreat');
    const valid = !!source?.run?.completed && !source.error;
    return { seed, valid, damage: valid ? source!.observation?.l6RetreatDamage ?? null : null, followerRate: valid ? phase?.groupAttacksPerMinute ?? null : null };
  });
  base.l6RetreatTenRun = {
    damage: rows.map(row => ({ seed: row.seed, valid: row.valid, value: row.damage })),
    measurementTier: 'high',
    followers: rows.map(row => ({ seed: row.seed, valid: row.valid, value: row.followerRate })),
    damageMean: tenRunMean(rows.map(row => ({ seed: row.seed, valid: row.valid, value: row.damage })), retreatTarget.damageHp),
    followerMean: tenRunMean(rows.map(row => ({ seed: row.seed, valid: row.valid, value: row.followerRate })), retreatTarget.followerPerMinute),
  };
  base.tenRunQuality = 'high';
  if (!base.seedReceipts) base.seedReceipts = [2, 3].map(seed => context.acceptance(seed)).filter((row): row is NonNullable<typeof row> => !!row);
  return base;
};

import type { TenRunMean } from '../../../accept/tenRunMean';
declare module '../../../accept/probe' {
  interface NativeReceipt {
    l6RetreatTenRun?: {
      measurementTier: 'high';
      damage: TenRunValue[]; followers: TenRunValue[];
      damageMean: TenRunMean; followerMean: TenRunMean;
    };
  }
}
