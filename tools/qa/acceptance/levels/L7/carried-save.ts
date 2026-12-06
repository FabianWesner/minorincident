import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import { readFileSync, writeFileSync } from 'node:fs';
import { gzipSync } from 'node:zlib';
import { runLevel } from '../../../../sim-runner/levels';
import { campaignHandedOverSurvivors, handedOverFrom } from '../../../../../src/sim/progression/Campaign';
import { completeCampaignLevel } from '../../../../../src/sim/progression/carryover';
import { validateSave } from '../../../../../src/sim/progression/Save';
import { provenance } from '../../../accept/probe';
import { atomicJson } from '../../../accept/output';
import { precedingCampaignLevel } from '../../campaignOrder';

const target = 'L7' as const,
  sourceLevel = precedingCampaignLevel(target),
  predecessor = precedingCampaignLevel(sourceLevel),
  identity = provenance(undefined, target),
  rows = [];
for (const tier of ['low', 'high'] as const) {
  const save = handedOverFrom(predecessor);
  save.settings.quality = tier;
  const runs = [];
  for (const level of [predecessor, sourceLevel]) {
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
  const carried = campaignHandedOverSurvivors(save);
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
    .update(readFileSync(new URL(import.meta.url)))
    .digest('hex'),
  method:
    'Start from handedOverFrom(the immediate predecessor), complete the source level and its immediate predecessor with ordinary native policies, and call production completeCampaignLevel on each actual result. No invented roster or actor relocation. This is a native-generated predecessor save, not a physical full-campaign claim.',
  rows,
});
