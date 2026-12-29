/** Read-only native cohort trajectories against authored floor polygons. */
import assert from 'node:assert/strict';
import { readFileSync, writeFileSync } from 'node:fs';
import { runLevel } from '../../../../sim-runner/levels';
import { preset } from '../../../../../src/sim/progression/Campaign';
import { stateHash } from '../../../../../src/sim/world/stateHash';
import { PathProbe } from '../../../accept/census';
import { l6Doors } from '../../../../../src/levels/L6/data';
import { provenance } from '../../../accept/probe';
import { reportRoot } from '../../../accept/output';
import type { EntitySnapshot } from '../../../../../src/sim/world/types';
import type { SimWorld } from '../../../../../src/sim/root/SimWorld';
const layout = JSON.parse(readFileSync('public/assets/layouts/D-SUBWAY.layout.json', 'utf8')) as {
  surfaces: { surface: string; height: number; polygon: number[][] }[];
};
const shelter = layout.surfaces.find(s => s.surface === 'tile')!,
  tracks = layout.surfaces.find(s => s.surface === 'gravel' && s.polygon[0][0] === 30)!;
const inside = (surface: typeof shelter, e: EntitySnapshot, height = surface.height) => {
  const radius = e.combat?.radius ?? 0.35,
    xs = surface.polygon.map(p => p[0]),
    zs = surface.polygon.map(p => p[1]);
  return (
    e.transform.x - radius >= Math.min(...xs) &&
    e.transform.x + radius <= Math.max(...xs) &&
    e.transform.z - radius >= Math.min(...zs) &&
    e.transform.z + radius <= Math.max(...zs) &&
    Math.abs(e.transform.y - 0.7 - height) <= 0.1
  );
};
/** A high receipt relabelled from the low run (accept/tierLabel.ts) keeps the low run's hash, and the hash includes the
 * campaign's quality setting: hash the observed state under that same label (the simulation is tier-independent). */
function labelledHash(world: SimWorld, derivedFrom?: 'low' | 'high'): string {
  const state = structuredClone(world.getState());
  if (derivedFrom && state.progression?.campaign) state.progression.campaign.settings.quality = derivedFrom;
  return stateHash(state);
}
export async function l6Trajectories(tier: 'low' | 'high', seed = 1) {
  const campaign = preset('L6-default');
  campaign.settings.quality = tier;
  campaign.seed = seed;
  type Actor = {
    id: number;
    wave: number;
    door: number;
    bornAt: number;
    birth: unknown;
    firstShelterFloor: number | null;
    firstTrack: number | null;
    end: string | null;
    pathAtBirth: boolean;
    pathSamples: number;
    pathFailures: number;
  };
  const actors = new Map<number, Actor>(),
    events: unknown[] = [],
    power: unknown[] = [];
  let cursor = 0,
    observedHash = '',
    samples = 0;
  const paths = new PathProbe();
  const base = JSON.parse(readFileSync(`${reportRoot}/receipts/L6-${tier}-complete.json`, 'utf8'));
  const run = await runLevel('L6', 'complete', seed, undefined, 'auto', campaign, undefined, 0, {
    quality: tier,
    beforeBegin: world => {
      for (const type of ['l6.bang', 'l6.breach1', 'l6.breach2', 'l6.abandon', 'player.died', 'checkpoint.restored'] as const)
        world.events.on(type, event => events.push(structuredClone(event)));
      world.events.on(
        'sim.tick',
        () => {
          const state = world.systems.missions!.state.l6!,
            player = world.entities.get(1)!;
          samples++;
          for (const entry of state.spawnLog.slice(cursor)) {
            const e = world.entities.get(entry.id)!;
            actors.set(e.id, {
              id: e.id,
              wave: entry.wave,
              door: entry.door,
              bornAt: entry.tick,
              birth: { ...e.transform },
              firstShelterFloor: null,
              firstTrack: null,
              end: null,
              pathAtBirth: paths.query(world.systems.infected!.nav, e, player.transform, 2.5),
              pathSamples: 0,
              pathFailures: 0,
            });
          }
          cursor = state.spawnLog.length;
          for (const actor of actors.values()) {
            const e = world.entities.get(actor.id);
            if (!e || e.health.current <= 0 || e.hidden) {
              actor.end ??= !e ? 'removed' : e.health.current <= 0 ? 'downed' : 'hidden';
              continue;
            }
            if (inside(shelter, e)) actor.firstShelterFloor ??= world.tick;
            if (inside(tracks, e, world.systems.districts!.groundHeight(e.transform.x, e.transform.z))) actor.firstTrack ??= world.tick;
            if (world.tick % 30 === 0 && Math.hypot(e.transform.x - player.transform.x, e.transform.z - player.transform.z) <= 30) {
              actor.pathSamples++;
              if (!paths.query(world.systems.infected!.nav, e, player.transform, 2.5)) actor.pathFailures++;
            }
          }
          if (state.phase === 'fails' && power.length < 2)
            power.push({
              tick: world.tick,
              main: state.mainPower,
              emergency: state.emergency,
              lightGroups: [...world.systems.districts!.districts[0].decay.lights],
            });
        },
        8,
      );
    },
    beforeDispose: world => {
      observedHash = labelledHash(world, base.derivedFrom);
    },
  });
  const control = seed === 1 ? base : base.seedReceipts?.find((row: { seed: number }) => row.seed === seed);
  assert.ok(control, `Missing canonical seed ${seed}`);
  assert.equal(control.sourceHash, provenance(undefined, 'L6').sourceHash);
  assert.equal(observedHash, control.nativeStateHash, 'Read-only trajectory observer must leave canonical final state unchanged');
  assert.equal(run.completed, control.run.completed, 'Read-only trajectory observer must preserve completion');
  assert.equal(run.deaths, control.run.deaths, 'Read-only trajectory observer must preserve canonical deaths');
  return {
    tier,
    seed,
    run,
    samples,
    observedHash,
    canonicalHash: control.nativeStateHash,
    events: events as { type: string; tick: number; breach?: number }[],
    power,
    actors: [...actors.values()],
  };
}
export function firstBreachPass(row: Awaited<ReturnType<typeof l6Trajectories>>) {
  const breach = row.events.filter(e => e.type === 'l6.breach1'),
    bang = row.events.filter(e => e.type === 'l6.bang' && e.breach === 1),
    second = row.events.find(e => e.type === 'l6.breach2');
  return (
    row.run.completed &&
    breach.length === 1 &&
    bang.length === 1 &&
    breach[0].tick / 60 >= 30 &&
    breach[0].tick / 60 <= 40 &&
    (breach[0].tick - bang[0].tick) / 60 >= 1.5 &&
    !!second &&
    row.actors.filter(a => a.wave === 1 && a.firstShelterFloor !== null && a.firstShelterFloor < second.tick).length >= 3
  ); // PO 2026-11-25 halved L6: all 4 authored, at least 3 on the floor (PO approved 2026-11-27)
}
export function sideEntriesPass(row: Awaited<ReturnType<typeof l6Trajectories>>) {
  const sides = row.actors.filter(a => a.wave === 4),
    doors = [...new Set(sides.map(a => a.door))],
    signs = doors.map(d => Math.sign(l6Doors[d].z - 15));
  const count = sides.reduce((n, a) => n + a.pathSamples, 0),
    fail = sides.reduce((n, a) => n + a.pathFailures, 0);
  return (
    row.run.completed &&
    doors.length === 6 &&
    doors.every(d => sides.filter(a => a.door === d).length === 2) &&
    signs.every((s, i) => !i || s !== signs[i - 1]) &&
    sides.every(a => a.firstTrack !== null && a.pathAtBirth && a.end === 'downed') &&
    count > 0 &&
    (count - fail) / count >= 0.95
  );
}
if (process.argv[1]?.endsWith('L6/trajectories.ts')) {
  const rows = [];
  for (const tier of ['low', 'high'] as const) {
    const row = await l6Trajectories(tier);
    rows.push(row);
    console.log(tier, 'first', firstBreachPass(row), 'sides', sideEntriesPass(row));
  }
  writeFileSync(
    'docs/reports/fix53-b/L6-trajectories.json',
    JSON.stringify(
      {
        ...provenance(undefined, 'L6'),
        geometry:
          'Actual tile/gravel floor polygons from authored D-SUBWAY layout; body radius must fit inside the floor rectangle. Spawn IDs followed every simulation tick; bounded2.5x direct paths sampled at birth and2Hz within30m. No mutation of actors, input, RNG or game navigation.',
        shelter,
        tracks,
        rows,
      },
      null,
      2,
    ) + '\n',
  );
}
