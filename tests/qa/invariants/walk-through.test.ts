// Walk-through ratchet (PO 12-15, L6: "I can walk through the wall"). tools/qa/collision-audit.ts samples every drawn
// placement's body-height wall faces and asks the simulation whether a courier could stand centred on them. The known
// offenders (render models rebuilt after their collision GLB, benches without collision, ...) live in
// tests/fixtures/collision-audit/baseline.json; a new offender or a grown one fails. Fixing one: re-record with
// `npx tsx tools/qa/collision-audit.ts --levels <L> --write-baseline` and commit the smaller baseline.
import { readFileSync } from 'node:fs';
import { describe, expect, test } from 'vitest';
import { auditLevel, baselineOf, baselinePath, type WalkThroughBaseline } from '../../../tools/qa/collision-audit';
import type { LevelId } from '../../../src/sim/level/level';

const baseline = JSON.parse(readFileSync(baselinePath, 'utf8')) as WalkThroughBaseline;
const levels = ['L1', 'L2', 'L3', 'L4', 'L5', 'L6', 'L7', 'L8', 'L9', 'L10'] as LevelId[];

describe('no new drawn wall the courier walks through', () => {
  test.each(levels)(
    '%s',
    async level => {
      const now = baselineOf(await auditLevel(level)),
        known = baseline[level] ?? {};
      const regressions = Object.entries(now)
        .filter(([id, o]) => !known[id] || o.freeArea > known[id].freeArea + 0.5)
        .map(([id, o]) => `${id} (${o.assetId}): ${o.freeArea} m² free wall${known[id] ? ` (baseline ${known[id].freeArea})` : ' (new)'}`);
      expect(regressions).toEqual([]);
    },
    120_000,
  );
});
