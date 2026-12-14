import { l6 } from '../../../../../src/levels/L6/data';
import { resumeCursor, type LevelWaveHook, type WaveHookContext } from '../../../threat/waveHooks';
import type { WaveReceipt } from '../../../threat/waves';
import assert from 'node:assert/strict';

export function l6EntryFlags(wave: Pick<WaveReceipt, 'expected' | 'spawned'>): string[] {
  return wave.expected === 1 && wave.spawned === 1 ? [] : ['L6_ENTRY_COUNT_MISMATCH'];
}
export function l6HatchReopenFlags(wave: Pick<WaveReceipt, 'expected' | 'spawned'>): string[] {
  return wave.expected === 1 && wave.spawned === 1 ? [] : ['L6_HATCH_REOPEN_COUNT_MISMATCH'];
}
export function verifyFixtures(): void {
  assert.deepEqual(l6EntryFlags({ expected: 1, spawned: 1 }), []);
  assert.deepEqual(l6EntryFlags({ expected: 2, spawned: 1 }), ['L6_ENTRY_COUNT_MISMATCH']);
  assert.deepEqual(l6EntryFlags({ expected: 3, spawned: 3 }), ['L6_ENTRY_COUNT_MISMATCH']);
  assert.deepEqual(l6HatchReopenFlags({ expected: 1, spawned: 1 }), []);
  assert.deepEqual(l6HatchReopenFlags({ expected: 1, spawned: 0 }), ['L6_HATCH_REOPEN_COUNT_MISMATCH']);
}

/** L6 wave hooks align tunnel entry receipts with the authored breach and hatch events. */
export const l6WaveHooks: LevelWaveHook = {
  bind({ world, wave }: WaveHookContext): void {
    for (const type of ['l6.breach1', 'l6.breach2'] as const)
      world.events.on(type, event => {
        if (event.type === type) wave(type, event.tick, type, type === 'l6.breach1' ? l6.breach.firstCount : l6.breach.secondCount);
      });
    world.events.on('l6.hatch-broken', event => {
      if (event.type !== 'l6.hatch-broken') return;
      const entry = world.systems.missions!.state.l6?.entries?.find(row => row.door === event.door);
      if (entry?.reopenRemaining) wave(`hatch-reopen-${event.door}@${event.tick}`, event.tick, 'L6 hatch break after original arrivals', 1);
    });
  },
  afterTick({ world, wave: ensureWave, findWave, add, cursors }: WaveHookContext): void {
    const subway = world.systems.missions!.state.l6;
    if (!subway) return;
    // A retry restores the checkpoint's spawn log (L6 restores its world on a death).
    resumeCursor(cursors, 'l6', subway.spawnLog.length);
    for (const entry of subway.entries ?? [])
      if (entry.warnedAt && entry.remaining > 0)
        ensureWave(`entry-${entry.door}@${entry.warnedAt}`, entry.warnedAt, 'L6 maintenance entry.warnedAt', entry.remaining);
    for (const row of subway.spawnLog.slice(cursors.l6)) {
      let cohort;
      if (row.wave <= 2) cohort = findWave(`l6.breach${row.wave}`);
      if (row.wave === 4) {
        const entry = subway.entries?.find(entry => entry.door === row.door && entry.warnedAt);
        if (entry) cohort = findWave(`entry-${row.door}@${entry.warnedAt}`);
      }
      if (row.wave === 5) {
        const entry = subway.entries?.find(entry => entry.door === row.door && entry.brokenAt);
        if (entry) cohort = findWave(`hatch-reopen-${row.door}@${entry.brokenAt}`);
      }
      if (cohort) add(cohort, row.id, `${cursors.l6}/${row.tick}`);
      cursors.l6++;
    }
  },
  finish({ world }: WaveHookContext, receipt: WaveReceipt): string[] | undefined {
    const cancelled =
      receipt.key.startsWith('entry-') &&
      (world.systems.missions!.state.l6?.entries ?? []).some(
        entry => receipt.key.startsWith(`entry-${entry.door}@`) && !!entry.closedAt && receipt.spawned < (receipt.expected ?? 0),
      );
    if (receipt.key.startsWith('entry-')) return cancelled ? [] : l6EntryFlags(receipt);
    if (receipt.key.startsWith('hatch-reopen-')) return l6HatchReopenFlags(receipt);
    return undefined;
  },
};

import type { WavePolicy } from '../../../threat/waveHooks';
export const wavePolicy: WavePolicy = { hooks: l6WaveHooks, shared: false, acceptance: [{ prefix: 'l6.breach', exact: false }], verifyFixtures };
