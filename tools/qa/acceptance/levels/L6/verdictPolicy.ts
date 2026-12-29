import { meanRows } from './meanRows';
import { retreatTarget } from './targets';
/** Owns this level's threat verdict evidence and exceptions. */
import { ordinaryVerdict, type VerdictPolicy } from '../verdictPolicy';
import { l6Entries } from '../../../../../src/levels/L6/data';
import type { ThreatObservation } from '../../../accept/observer';
import { evaluateCohort } from '../../../accept/cohort';
export const verdictPolicy: VerdictPolicy = {
  ...ordinaryVerdict,
  meanRows,
  // Kiting is judged over seeds 1–3 like the other multi-seed rows (orchestrator 2026-12-17, b242): one 20 s sample flips
  // on which chasers of the survivor crowd are alive when it opens. Floors unchanged.
  kitingSeeds: 3,
  // The breach-2 first attack and the retreat's first player attack are judged as means over seeds 1–3 too (orchestrator 12-17,
  // b242): infected striking survivors first is the PO's fair-targeting rule, so one seed's first strike on the courier flips.
  waveFirstAttackSeeds: { seeds: 3, waves: ['l6.breach2'] },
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
      // One run of the skilled bot: it may shoot a wave before the first attack (G-22 times a standing player), and follower pace
      // needs several runs (G-13). Arrivals, reach and stuck chasers are judged here.
      for (const row of l6EarlyClose?.observation?.phases ?? [])
        passiveFlags.push(...row.flags.filter(flag => !flag.startsWith('SLOW_FOLLOWER')).map(flag => `early-close/${row.key}:${flag}`));
      // A service door sends exactly one infected (L6-06), so an announced group smaller than the G-22 minimum is judged by its own size.
      for (const wave of l6EarlyClose?.observation?.waves ?? [])
        if (evaluateCohort(wave).countPass === false && wave.spawned < (wave.expected ?? Infinity)) passiveFlags.push(`early-close/wave/${wave.key}:WAVE_FEWER_THAN_THREE_COHORT_MEMBERS`);
    }

    return { l6EarlyClose };
  },
  skilled(_observation, _run, passiveFlags, seed) {
    const target = retreatTarget;
    // PO 2026-11-26 "Ship easier L6": the 50 % L6 retreat is gated at first player attack <= 75 s and >= 1.5/min (11/min stays the
    // reported target). The rate is a mean over seeds 1–10 (meanRows.ts), the first attack a mean over seeds 1–3 (orchestrator
    // 2026-12-17); a seed without a player attack in the retreat fails the row.
    const firsts = [1, 2, 3].map(n => seed(n)?.phases.find(row => row.key === target.window)?.firstAttackSeconds ?? null);
    if (firsts.some(s => s === null) || firsts.reduce<number>((a, b) => a + b!, 0) / firsts.length > target.firstAttackSeconds)
      passiveFlags.push('step/retreat:SKILLED_FIRST_PLAYER_ATTACK_OVER_75_SECONDS');
  },

};

import type { LevelReport } from '../../../../sim-runner/levels';
declare module '../../../threat/verdict' {
  interface LevelReceipt {
    l6EarlyClose?: { run: LevelReport | null; observation: ThreatObservation | null };
  }
}
