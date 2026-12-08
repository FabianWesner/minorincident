import { retreatTarget } from './targets';
/** Owns this level's threat verdict evidence and exceptions. */
import { ordinaryVerdict, type VerdictPolicy } from '../verdictPolicy';
import { l6Entries } from '../../../../../src/levels/L6/data';
import type { ThreatObservation } from '../../../accept/observer';
import { tenRunMean } from '../../../accept/tenRunMean';
export const verdictPolicy: VerdictPolicy = {
  ...ordinaryVerdict,
  early(stage, observation, passiveFlags) {
    const earlyStage = stage('L6/early-close/1');
    const l6EarlyClose = { run: earlyStage.native?.run ?? null, observation: earlyStage.native?.observation ?? null };
    if (earlyStage?.error || !l6EarlyClose?.run?.completed)
      passiveFlags.push(`L6_EARLY_CLOSE_INCOMPLETE:${earlyStage?.error ?? l6EarlyClose?.run?.outcome ?? 'missing'}`);
    {
      const admissionFlags = (source: ThreatObservation | null, label: string): string[] => {
        const trace = source?.l6Admissions;
        if (!trace) return [`${label}:MISSING_L6_ADMISSION_TRACE`];
        const allowed = new Set(l6Entries.map(entry => entry.door)),
          out: string[] = [];
        for (const spawn of trace.spawns) {
          if (spawn.wave <= 2) {
            if (spawn.door === 0 || spawn.door === 1) continue; // authored shelter breach
            out.push(`${label}:ILLEGAL_L6_BREACH_DOOR_${spawn.door}_WAVE_${spawn.wave}`);
            continue;
          }
          if (!allowed.has(spawn.door)) out.push(`${label}:ILLEGAL_L6_ENTRY_DOOR_${spawn.door}_WAVE_${spawn.wave}`);
          const hatch = trace.hatches.find(entry => entry.door === spawn.door);
          if (hatch?.closedAt && spawn.tick >= hatch.closedAt && (!hatch.brokenAt || spawn.tick < hatch.brokenAt))
            out.push(`${label}:SPAWN_THROUGH_CLOSED_L6_HATCH_${spawn.door}`);
        }
        return out;
      };
      passiveFlags.push(...admissionFlags(observation, 'skilled'));
      passiveFlags.push(...admissionFlags(l6EarlyClose?.observation ?? null, 'early-close'));
      for (const row of l6EarlyClose?.observation?.phases ?? [])
        passiveFlags.push(...row.flags.map(flag => `early-close/${row.key}:${flag}`));
      for (const wave of l6EarlyClose?.observation?.waves ?? [])
        passiveFlags.push(...wave.flags.map(flag => `early-close/wave/${wave.key}:${flag}`));
    }

    return { l6EarlyClose };
  },
  skilled(observation, run, passiveFlags) {
    const target = retreatTarget,
      retreat = observation?.phases.find(row => row.key === target.window);
    // PO 2026-11-26 "Ship easier L6": the 50 % L6 retreat is gated at first player attack <= 75 s and >= 1.5/min (11/min stays the reported target).
    if (!retreat || retreat.firstAttackSeconds === null || retreat.firstAttackSeconds > target.firstAttackSeconds)
      passiveFlags.push('step/retreat:SKILLED_FIRST_PLAYER_ATTACK_OVER_75_SECONDS');
    if (!retreat || retreat.attacksPerMinute < target.playerPerMinute)
      passiveFlags.push('step/retreat:SKILLED_PLAYER_ATTACKS_PER_MINUTE_BELOW_1_5');
  },
  tenRun(stage) {
    const rows = Array.from({ length: 10 }, (_, i) => {
      const seed = i + 1, result = stage(`L6/skilled/${seed}`), run = result.native?.run, phase = result.native?.observation?.phases.find(row => row.key === 'step/retreat');
      const valid = !!run?.completed && !result.error;
      const acceptanceDamage = result.acceptance?.observation?.l6RetreatDamage;
      return { seed, valid, damage: valid ? acceptanceDamage ?? null : null, followers: valid ? phase?.groupAttacksPerMinute ?? null : null };
    });
    const damage = tenRunMean(rows.map(row => ({ seed: row.seed, valid: row.valid, value: row.damage })), retreatTarget.damageHp),
      followers = tenRunMean(rows.map(row => ({ seed: row.seed, valid: row.valid, value: row.followers })), retreatTarget.followerPerMinute);
    return {
      flags: [
        ...(damage.pass === false ? [`L6-07:MEAN_DAMAGE_BELOW_${retreatTarget.damageHp}:${damage.mean}`] : damage.pass === undefined ? ['L6-07:MEAN_DAMAGE_NOT_CHECKED'] : []),
        ...(followers.pass === false ? [`L6-07:MEAN_FOLLOWER_ATTACKS_BELOW_${retreatTarget.followerPerMinute}:${followers.mean}`] : followers.pass === undefined ? ['L6-07:MEAN_FOLLOWER_ATTACKS_NOT_CHECKED'] : []),
      ], evidence: { measurementTier: 'high', rows, damage, followers },
    };
  },
};

import type { LevelReport } from '../../../../sim-runner/levels';
declare module '../../../threat/verdict' {
  interface LevelReceipt {
    l6EarlyClose?: { run: LevelReport | null; observation: ThreatObservation | null };
  }
}
