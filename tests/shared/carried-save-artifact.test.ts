import { existsSync } from 'node:fs';
import { test, expect } from 'vitest';
import { firstLevel, levelsAfter } from '../../src/sim/level/level';
import { carriedSaveArtifactFor } from '../../tools/qa/acceptance/carriedSaveArtifact';
import { carriedSaveArrivalResult } from '../../tools/qa/acceptance/levels/L7/carriedSaveProof';

test('every carried-save artifact references the moved shared producer', () => {
  for (const id of levelsAfter(firstLevel())) {
    expect(existsSync(carriedSaveArtifactFor(id).producerTool), `${id} producer tool`).toBe(true);
  }
});

test('a fresh L7 arrival receipt can pass with the shared producer path', () => {
  const ids = [12, 24];
  const receipt = { sourceHash: 'fixture-source', observerHash: 'fixture-observer', tier: 'low' };
  const proof = {
    ...receipt,
    toolSha256: 'arrival-tool',
    rows: [{
      tier: 'low', expectedIds: ids,
      initial: ids.map(id => ({ id, hp: 100, max: 100 })),
      idsMatch: true, allFullHealth: true, formationTicks: 600, samples: 1,
      minimumClearance: 0, storyWeapons: ['a', 'b', 'c', 'd', 'e', 'f'],
      nativeStateHash: 'same', controlHash: 'same', controlIdentical: true,
    }],
  };
  const producer = {
    sourceHash: receipt.sourceHash, toolSha256: 'shared-producer',
    rows: [{ tier: 'low', archiveSha256: 'archive', roster: ids.map(id => ({ id })) }],
  };
  expect(carriedSaveArrivalResult(receipt, proof, producer, 'arrival-tool', 'shared-producer', 'archive')?.pass).toBe(true);
  expect(carriedSaveArrivalResult(receipt, proof, producer, 'arrival-tool', 'old-deleted-producer', 'archive')?.pass).toBeUndefined();
});
