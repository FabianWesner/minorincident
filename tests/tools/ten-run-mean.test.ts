import { describe, expect, it } from 'vitest';
import { collectMeanRows, type MeanRow } from '../../tools/qa/accept/tenRunRows';
import { meanRows as searchRows } from '../../tools/qa/acceptance/levels/L5/meanRows';
import { meanRows as retreatRows } from '../../tools/qa/acceptance/levels/L6/meanRows';
import type { NativeReceipt } from '../../tools/qa/accept/probe';
const runs = (value: number, valid = 10): NativeReceipt[] => Array.from({ length: 10 }, (_, i) => ({
  seed: i + 1, run: { completed: i < valid }, error: null,
  observation: { l6RetreatDamage: value },
  threat: { companionIds: [], phases: [{ key: 'step/look', attacksPerMinute: value, groupAttacksPerMinute: 0,
    followerSpeeds: [{ id: 1, samples: 10, median: 0.9, groupMedian: 1 }, { id: 2, samples: 10, median: 1.05, groupMedian: 1 }] }] },
})) as unknown as NativeReceipt[];
const row: MeanRow = { id: 'test', clause: 'damage', target: 3, replaces: [], read: run => ({ value: run.observation?.l6RetreatDamage ?? null }) };
describe('shared ten-run collection', () => {
  it('passes at the target and fails below it', () => {
    expect(collectMeanRows([row], runs(3))[0].pass).toBe(true);
    expect(collectMeanRows([row], runs(2.99))[0].pass).toBe(false);
  });
  it('requires eight completed runs and rejects errors and duplicates', () => {
    expect(collectMeanRows([row], runs(100, 7))[0].pass).toBeUndefined();
    const inputs = runs(3, 8);
    expect(collectMeanRows([row], inputs)[0].pass).toBe(true);
    inputs[0].error = 'failed';
    expect(collectMeanRows([row], inputs)[0].pass).toBeUndefined();
    expect(collectMeanRows([row], [...runs(3, 8), runs(3)[0]])[0].pass).toBeUndefined();
  });
  it('reads the real search phase and retains all individual values', () => {
    const result = collectMeanRows(searchRows, runs(3));
    expect(result[0].pass).toBe(true);
    expect(result[0].values.value.seeds).toHaveLength(10);
    expect(result[1].values['step/look/1'].pass).toBe(false);
    expect(result[1].values['step/look/2'].pass).toBe(true);
    expect(result[1].pass).toBe(false);
    expect(result[2].pass).toBe(false);
  });
  it('includes companions in the verdict without adding them to the human group', () => {
    const inputs = runs(3);
    inputs.forEach(input => { input.threat!.companionIds = [1]; });
    const result = collectMeanRows(searchRows, inputs)[2];
    expect(result.values['step/look/1'].pass).toBe(false);
    expect(result.pass).toBe(false);
  });
  it('leaves out a stretch where the companion walks without a group', () => {
    const inputs = runs(3);
    inputs.forEach(input => {
      input.threat!.companionIds = [9];
      const [look] = input.threat!.phases;
      look.followerSpeeds = [{ id: 2, samples: 10, median: 1, groupMedian: 1 }];
      input.threat!.phases.unshift({ ...look, key: 'step/emerge', followerSpeeds: [{ id: 9, samples: 10, median: 1, groupMedian: null }] });
    });
    expect(collectMeanRows(searchRows, inputs)[1].pass).toBe(true);
  });
  it('averages a follower only over valid runs where measured', () => {
    const inputs = runs(3);
    inputs[0].threat!.phases[0].followerSpeeds.shift();
    const result = collectMeanRows(searchRows, inputs)[1];
    expect(result.values['step/look/1'].seeds.filter(seed => seed.value !== null)).toHaveLength(9);
    expect(result.values['step/look/1'].mean).toBeCloseTo(0.9);
  });
  it('reads retreat health loss rather than whole-run damage', () => {
    const inputs = runs(5);
    inputs.forEach(input => { input.run!.damageTaken = 99; });
    expect(collectMeanRows(retreatRows, inputs)[0].values.value.mean).toBe(5);
  });
});
