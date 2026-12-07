import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import { readFileSync } from 'node:fs';
import { runLevel } from '../../../../sim-runner/levels';
import { preset } from '../../../../../src/sim/progression/Campaign';
import { stateHash } from '../../../../../src/sim/world/stateHash';
import { l7Encounters } from '../../../../../src/levels/L7/data';
import { provenance, type NativeReceipt } from '../../../accept/probe';
import { atomicJson, reportRoot } from '../../../accept/output';
import { l7EncountersOf } from '../../../../../src/levels/L7/services';
const identity = provenance(undefined, 'L7'),
  rows = [];
for (const tier of ['low', 'high'] as const)
 for (const seed of [1, 2, 3]) {
  const campaign = preset('L7-default');
  campaign.settings.quality = tier;
  campaign.seed = seed;
  let initial: object[] | undefined,
    finalHash = '';
  const blasts: { tick: number; x: number; z: number; killed: number[] }[] = [],
    crossings: object[] = [],
    seen = new Set<number>(),
    cohort = new Set<number>();
  const run = await runLevel('L7', 'complete', seed, undefined, 'auto', campaign, undefined, 0, {
    quality: tier,
    beforeBegin: world => {
      world.events.on('explosion', event => {
        if (event.type === 'explosion' && event.sourceId === 1 && event.position.x < 0)
          blasts.push({
            tick: event.tick,
            x: event.position.x,
            z: event.position.z,
            killed: [...cohort].filter(id => (world.entities.get(id)?.health.current ?? 0) <= 0),
          });
      });
      const update = world.update.bind(world);
      world.update = () => {
        if (!initial) {
          const actors = world.systems.infected!.active.filter(e => e.infected!.pack === l7Encounters.finalGroup);
          if (actors.length) {
            initial = actors.map(e => ({
              id: e.id,
              archetype: e.archetype,
              hp: e.health.current,
              hidden: e.hidden,
              pending: e.pendingAdmission,
              position: { ...e.transform },
            }));
            for (const e of actors) cohort.add(e.id);
          }
        }
        update();
        for (const entry of l7EncountersOf(world)!.state.roster) {
          const e = world.entities.get(entry.id);
          if (
            !e ||
            seen.has(e.id) ||
            e.hidden ||
            e.health.current <= 0 ||
            e.infected ||
            e.transform.x >= -68 ||
            Math.abs(e.transform.z - 47) > 9
          )
            continue;
          const nearby = blasts.filter(
            blast => world.tick >= blast.tick && Math.hypot(e.transform.x - blast.x, e.transform.z - blast.z) <= 6,
          );
          if (!nearby.length) continue;
          seen.add(e.id);
          crossings.push({
            tick: world.tick,
            id: e.id,
            hp: e.health.current,
            position: { ...e.transform },
            nearbyRocketBlasts: nearby.map(b => b.tick),
            nearestLivingFinalActor: Math.min(
              ...[...cohort].flatMap(id => {
                const actor = world.entities.get(id);
                return actor && actor.health.current > 0 && !actor.hidden
                  ? [Math.hypot(actor.transform.x - e.transform.x, actor.transform.z - e.transform.z)]
                  : [];
              }),
            ),
          });
        }
      };
    },
    beforeDispose: world => {
      finalHash = stateHash(world.getState());
    },
  });
  const base = JSON.parse(readFileSync(`${reportRoot}/receipts/L7-${tier}-complete.json`, 'utf8')) as NativeReceipt;
  const control = seed === 1 ? base : base.seedReceipts?.find(row => row.seed === seed);
  assert.ok(control, `Missing canonical seed ${seed}`);
  assert(run.completed);
  assert.equal(control.sourceHash, identity.sourceHash);
  assert.equal(finalHash, control.nativeStateHash);
  rows.push({ tier, seed, initial, blasts, crossings, run, controlIdentical: true, nativeStateHash: finalHash });
  console.log(tier, initial?.length, blasts.length, crossings.length);
}
atomicJson('docs/reports/fix55-c/L7-corridor.json', {
  ...identity,
  toolSha256: createHash('sha256')
    .update(readFileSync(new URL(import.meta.url)))
    .digest('hex'),
  method:
    'Read-only both canonical competent routes; exact initial final-group actors before first update, real rocket blast events and living unboarded human positions across x=-68 within a prior rocket blast radius. Explicit geometric crossing, not the unused passed flag at x=-76 beyond the bus door. Final state equals independent control. Native physical simulation, not a browser or full blocked-cross-section proof.',
  rows,
});
