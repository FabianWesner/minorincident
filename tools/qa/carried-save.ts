import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import { readFileSync, writeFileSync } from 'node:fs';
import { gzipSync } from 'node:zlib';
import { runLevel } from '../sim-runner/levels';
import { arrivingSurvivors, handedOverFrom } from '../../src/sim/progression/Campaign';
import { completeCampaignLevel } from '../../src/sim/progression/carryover';
import { validateSave } from '../../src/sim/progression/Save';
import { provenance } from './accept/probe';
import { atomicJson } from './accept/output';
import { isLevelId } from '../../src/sim/level/levelRegistry';
import { previousLevel } from '../../src/sim/level/level';
import { carriedSaveProducerTool } from './acceptance/carriedSaveArtifact';

const [consumer] = process.argv.slice(2);
if (process.argv.slice(2).length !== 1 || !isLevelId(consumer)) throw new Error('Usage: carried-save.ts <consumer-level>');
const target = previousLevel(consumer);
const sourceLevel = target && previousLevel(target);
if (!target || !sourceLevel) throw new Error(`${consumer} has no carried-save predecessor chain`);

const identity = provenance(undefined, consumer), rows = [];
for (const tier of ['low', 'high'] as const) {
  const save = handedOverFrom(sourceLevel);
  save.settings.quality = tier;
  const runs = [];
  for (const level of [sourceLevel, target]) {
    const run = await runLevel(
      level,
      'complete',
      1,
      undefined,
      'auto',
      save,
      (world, result) => completeCampaignLevel(save, level, result, world),
      0,
      { quality: tier },
    );
    assert(run.completed, `${tier}/${level} must complete through ordinary mortal input`);
    runs.push(run);
  }
  assert(validateSave(save));
  const carried = arrivingSurvivors(save);
  assert(carried?.length);
  const path = `docs/reports/fix51-r10c/${target}-${tier}-carried-save.json.gz`;
  const raw = JSON.stringify(save),
    bytes = gzipSync(raw);
  writeFileSync(path, bytes);
  rows.push({
    tier,
    runs,
    path,
    saveSha256: createHash('sha256').update(raw).digest('hex'),
    archiveSha256: createHash('sha256').update(bytes).digest('hex'),
    roster: carried.map(actor => ({ id: actor.id, hp: actor.health.current, max: actor.health.max })),
    racks: save.racks,
    selectedAction: save.selectedAction,
  });
  console.log(tier, { roster: carried.length, racks: save.racks });
}
atomicJson(`docs/reports/fix51-r10c/${target}-carried-save-provenance.json`, {
  ...identity,
  toolSha256: createHash('sha256')
    .update(readFileSync(carriedSaveProducerTool))
    .digest('hex'),
  method:
    `Starts from the ${sourceLevel} hand-over preset and completes ${sourceLevel} and ${target} with ordinary native policies and production completeCampaignLevel. ${consumer} consumes the resulting artifact; no invented roster or actor relocation.`,
  rows,
});
