import { verdictPolicy as l5Verdict } from '../../tools/qa/acceptance/levels/L5/verdictPolicy';
import type { StageResult } from '../../tools/qa/threat/stageJobs';
import { describe, expect, it } from 'vitest';
import { tenRunMean } from '../../tools/qa/accept/tenRunMean';
import { followerPaceVerdict, type FollowerPaceSeed } from '../../tools/qa/threat/followerPace';
import { stageReceipt as l6StageReceipt } from '../../tools/qa/acceptance/levels/L6/stageReceipt';
import type { NativeReceipt } from '../../tools/qa/accept/probe';

describe('ten-run acceptance mean', () => {
  it('passes and fails at the mean target', () => {
    expect(tenRunMean(Array.from({ length: 10 }, (_, i) => ({ seed: i + 1, valid: true, value: 3 })), 3).pass).toBe(true);
    expect(tenRunMean(Array.from({ length: 10 }, (_, i) => ({ seed: i + 1, valid: true, value: 2.9 })), 3).pass).toBe(false);
  });
  it('does not pass with fewer than eight valid runs', () => {
    expect(tenRunMean(Array.from({ length: 7 }, (_, i) => ({ seed: i + 1, valid: true, value: 100 })), 3).pass).toBeUndefined();
  });
  it('lets one slow follower fail its own mean despite passing peers', () => {
    const seeds: FollowerPaceSeed[] = Array.from({ length: 10 }, (_, i) => ({
      seed: i + 1, valid: true, companions: [], phases: [{ key: 'step/look', followerSpeeds: [
        { id: 1, samples: 10, median: 0.9, groupMedian: 1 },
        { id: 2, samples: 10, median: 1.05, groupMedian: 1 },
      ], followerMedian: 1 }],
    }));
    const verdict = followerPaceVerdict(seeds, { runCount: 10, mean: true });
    expect(verdict.rows.find(row => row.id === 1)?.pass).toBe(false);
    expect(verdict.rows.find(row => row.id === 2)?.pass).toBe(true);
  });
  it('reads the L5 step/look phase in the threat view', () => {
    const result = l5Verdict.tenRun(id => ({
      native: { run: { completed: true }, observation: { phases: [
        { key: 'step/look', attacksPerMinute: 1, groupAttacksPerMinute: 2 },
      ] } }, job: { seed: Number(id.split('/').at(-1)) },
    }) as unknown as StageResult);
    expect(result.flags).toEqual([]);
    expect(result.evidence).toMatchObject({ mean: { mean: 3, valid: 10, pass: true } });
  });
  it('keeps follower pace unchecked with only seven completed runs', () => {
    const seeds: FollowerPaceSeed[] = Array.from({ length: 10 }, (_, i) => ({
      seed: i + 1, valid: i < 7, companions: [], phases: [{ key: 'step/look',
        followerSpeeds: [{ id: 1, samples: 10, median: 1, groupMedian: 1 }], followerMedian: 1 }],
    }));
    expect(followerPaceVerdict(seeds, { runCount: 10, mean: true }).pass).toBeUndefined();
  });
  it('uses the same high-tier ten-run evidence for a low-tier receipt', async () => {
    const base = { seed: 1, run: { completed: true }, error: null, observation: { l6RetreatDamage: 99 },
      threat: { phases: [{ key: 'step/retreat', groupAttacksPerMinute: 99 }] } } as unknown as NativeReceipt;
    const acceptance = (seed: number) => ({
      seed, run: { completed: true, damageTaken: 99 }, error: null,
      observation: { l6RetreatDamage: seed === 1 ? 10 : 5 },
      threat: { phases: [{ key: 'step/retreat', groupAttacksPerMinute: 2.5 }] },
    }) as unknown as NativeReceipt;
    await l6StageReceipt(base, { stage: () => undefined, acceptance });
    expect(base.l6RetreatTenRun?.measurementTier).toBe('high');
    expect(base.l6RetreatTenRun?.damageMean.mean).toBe(5.5);
    expect(base.l6RetreatTenRun?.followerMean.mean).toBe(2.5);
  });
});
