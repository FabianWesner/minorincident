import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import { readFileSync } from 'node:fs';
import { emptyInput } from '../../../../../src/core/InputFrame';
import { preset } from '../../../../../src/sim/progression/Campaign';
import { runLevel } from '../../../../sim-runner/levels';
import { provenance, type NativeReceipt } from '../../../accept/probe';
import { SimObserver } from '../../../accept/observer';
import { atomicJson, reportRoot } from '../../../accept/output';
import { l8Of } from '../../../../../src/levels/L8/access';
import { createContactProbe } from './contact-probe';

// Additional observations, without changing the canonical policies or evaluator.
const identity = provenance(undefined, 'L8'),
  rows = [];
for (const tier of ['low', 'high'] as const)
  for (const policy of ['complete', 'stationary'] as const)
   for (const seed of [1, 2, 3]) {
    const campaign = preset('L8-default');
    campaign.settings.quality = tier;
    campaign.seed = seed;
    const base = JSON.parse(readFileSync(`${reportRoot}/receipts/L8-${tier}-${policy}.json`, 'utf8')) as NativeReceipt;
    const control = seed === 1 ? base : base.seedReceipts?.find(row => row.seed === seed);
    assert.ok(control, `Missing canonical seed ${seed}`);
    assert.equal(control.sourceHash, identity.sourceHash);
    assert.equal(control.observerHash, identity.observerHash);
    let contact!: ReturnType<typeof createContactProbe>;
    const run = await runLevel('L8', 'complete', seed, policy === 'stationary' ? 180 : undefined, 'auto', campaign, undefined, 0, {
      quality: tier,
      passive: policy === 'stationary',
      beforeBegin: world => {
        contact = createContactProbe(world);
        contact.listen();
        if (policy === 'stationary') {
          const apply = world.applyInput.bind(world);
          world.applyInput = (frame, scheme) => apply(l8Of(world.systems.missions!)!.state.breachedAt ? emptyInput() : frame, scheme);
        }
        new SimObserver(world, 'L8', {
          acceptance: false,
          threat: false,
          diagnosticProbe: contact.probe,
        });
      },
      beforeDispose: () => contact.finish(),
    });
    const result = contact.result();
    assert.equal(result.nativeStateHash, control.nativeStateHash, 'additional observer must preserve the canonical final state');
    rows.push({ tier, policy, seed, run, ...result, controlIdentical: true });
    console.log(tier, policy, { ...contact.counts(), controlIdentical: true });
  }
atomicJson(process.env.FIX53_L8_OUT ?? 'docs/reports/fix53-c/L8-native-observation.json', {
  ...identity,
  toolSha256: createHash('sha256')
    .update(readFileSync(new URL(import.meta.url)))
    .digest('hex'),
  method:
    'Both canonical policies/tiers; ordinary native inputs; read-only event and every-tick observation. Same-ID turn clock/species, real victim classes, admitted tunnel actors, fixed markers and actual boarding. Calm translation is not an animation-idle verdict. Native camera membership is not rendered visibility. Final state must equal independent canonical acceptance receipts.',
  rows,
});
