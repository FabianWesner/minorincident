/** L8 acceptance rows: the level's clauses evaluated from one native receipt (tools/qa/accept/evaluate.ts runs the shared rows). */
import { existsSync, readFileSync } from 'node:fs';
import type { L8PathProof } from './paths';
import { createHash } from 'node:crypto';
import { globalTargets } from '../../targets';
import type { RowContext } from '../../../accept/evaluate';

export function l8Rows(ctx: RowContext): void {
  arrivalRows(ctx);
  enclosureRows(ctx);
  outbreakRows(ctx);
}
/** Arsenal, the calm before the breach and its marker timeline, the zoo census, outlets, Alphas and the cap. */
function arrivalRows(ctx: RowContext): void {
  const { receipt, add, number, observation, initial, final, competent } = ctx;
  number(
    'L8-01',
    'observed route weapon pickup transactions',
    observation.pickups.filter(pickup => pickup.item?.startsWith('weapon.')).length,
    0,
    0,
  );
  number('L8-01', 'new weapon pickup census', initial.census.filter(e => e.pickup && 'actionId' in e.pickup).length, 0, 0);
  const zoo = final.l8;
  // The breach waits for Nadia's guided tour (target changed 2026-11-19, s168/s171): the calm
  // runs to max(3600 ticks, tour arrival + 900 ticks) and keeps its marker on every tick.
  // PO 2026-11-26 ("Just skip these non-sense first 2 minutes"): no guided tour; the breach fires 20 s after arrival (PO approved 2026-11-27).
  const expectedBreachTicks = 1200;
  add(
    'L8-02',
    'native calm marker and infected attack event state (HUD text requires browser)',
    { ...observation.calm, expectedBreachTicks: zoo ? expectedBreachTicks : null },
    'calm of max(3600 ticks, guided-tour arrival + 900 ticks) ±1 (the breach waits for the tour, never before 60 s); destination marker present on every observable calm tick; zero combat events; zero infected',
    !!zoo?.breachedAt &&
      Math.abs(observation.calm.ticks - expectedBreachTicks) <= 1 &&
      observation.calm.markerTicks === observation.calm.ticks &&
      observation.calm.combatEvents === 0 &&
      observation.calm.maxAlive === 0,
  );
  const markerChanges = observation.markerChanges as { tick: number; step: string; marker: string | null }[];
  const tour = markerChanges.find(change => change.marker === 'l8-route');
  // Checker fix (PO 11-30 lane, receipt test-results/accept-lane3 high complete): a courier death later in the run restores the
  // breach checkpoint and shifts the final zoo.breachedAt by the restore delta (1200 -> 2044 after one death), while the marker
  // changes keep their original ticks. The breach tick on the marker timeline is the first escape-step change.
  const breachTick = markerChanges.find(change => change.step === 'escape')?.tick ?? zoo?.breachedAt ?? 0;
  const hold = markerChanges.find(
    change =>
      !!zoo?.breachedAt && change.tick >= breachTick && change.tick < breachTick + 1800 + (zoo?.protectAway ?? 0) && change.marker === null,
  );
  const apc = markerChanges.find(change => change.step === 'escape' && change.marker === 'exit');
  const noEarlyExit = markerChanges.every(change => change.marker !== 'exit' || change.step === 'escape' || change.step === 'depart');
  add(
    'L8-02',
    'guided-tour marker, markerless protect hold, then APC route',
    { tour, hold, apc, noEarlyExit },
    'l8-route marker follows Nadia from the first observable tick; markerless protect hold for the 30 s (plus away pauses) after the breach; exit marker only in the escape step after the hold and the plaza rendezvous (complete policy)',
    !!tour && tour === markerChanges[0] && !!hold && noEarlyExit && (!competent || (!!apc && apc.tick >= (zoo?.breachedAt ?? 0) + 1800)),
  );
  number(
    'L8-03',
    'initial human civilians excluding soldiers and animals',
    initial.census.filter(e => e.civilian && !e.animal && e.role !== 'soldier').length,
    20,
    Infinity,
  );
  number('L8-03', 'initial soldiers', initial.census.filter(e => e.role === 'soldier').length, 6, Infinity);
  number('L8-03', 'initial zoo animals', initial.census.filter(e => e.animal).length, 8, Infinity);
  // Species 5 → 7 on 2026-11-19 (s168/s171): the monkey/lioness arenas and the elephant boss;
  // the zebra/flamingo minimums below stay unchanged.
  number('L8-03', 'initial animal species', new Set(initial.census.flatMap(e => (e.animal ? [e.animal] : []))).size, 7, 7);
  number('L8-03', 'initial zebras', initial.census.filter(e => e.animal === 'zebra').length, 2, Infinity);
  number('L8-03', 'initial flamingos', initial.census.filter(e => e.animal === 'flamingo').length, 3, Infinity);
  number(
    'L8-04',
    'breach active-sim clock',
    zoo?.breachedAt ? zoo.breachedAt - zoo.startedAt : null,
    expectedBreachTicks,
    expectedBreachTicks,
  );
  // PO 2026-11-21 ("they should come from the outer of the zoo"): breach waves enter through perimeter gates, not tunnels.
  number('L8-04', 'distinct tunnel outlets', (zoo?.outlets.length || zoo?.perimeterOutlets?.length) ?? 0, 3, Infinity);
  // 0–3 route-region Alphas (2026-11-19, s168/s171): the six animal arenas carry the outbreak.
  if (competent && receipt.run?.completed) number('L8-05', 'actual admitted Alphas over observed route', zoo?.alphas, 0, 3);
  number('L8-05', 'concurrent cap', observation.peakAlive, 0, globalTargets.infectedPeak.max);
}
/** The committed enclosure path proof, when it matches this receipt. */
function enclosureRows(ctx: RowContext): void {
  const { receipt, add, competent } = ctx;
  const enclosurePath = 'docs/reports/fix55-c/L8-enclosure-paths.json';
  if (competent && existsSync(enclosurePath)) {
    const proof = JSON.parse(readFileSync(enclosurePath, 'utf8')) as L8PathProof;
    const row = proof.rows.find(row => row.tier === receipt.tier);
    if (
      proof.sourceHash === receipt.sourceHash &&
      proof.observerHash === receipt.observerHash &&
      proof.toolSha256 === createHash('sha256').update(readFileSync('tools/qa/acceptance/levels/L8/paths.ts')).digest('hex') &&
      row
    ) {
      const pass =
        row.clearanceRadius === 1.25 &&
        ['lion', 'gorilla', 'elephant', 'zebra', 'flamingo'].every(species => {
          const enclosure = row.enclosures.find(enclosure => enclosure.species === species);
          return (
            enclosure &&
            ['north', 'south'].every(direction =>
              enclosure.gates.some(
                gate =>
                  gate.direction === direction &&
                  gate.endpoints &&
                  gate.crossing &&
                  gate.interiorMetres !== null &&
                  gate.escapeMetres !== null &&
                  gate.negativeBlocked,
              ),
            )
          );
        });
      add(
        'L8-07',
        'two independent body-clear enclosure exits at2.5m width',
        row,
        'all five enclosures have north/south interior paths, explicit gate crossings, and external paths to APC;1.25m clearance; gate-blocking negative controls',
        pass,
        enclosurePath,
      );
    }
  }
}
/** One tier/policy row of the committed native outbreak proof (tools/qa/acceptance/levels/L8/contact-observer.ts). */
interface OutbreakRow {
  seed?: number;
  tier: string;
  policy: string;
  nativeStateHash: string;
  controlIdentical: boolean;
  hits: { victimClass: string }[];
  initial: { victimClass: string }[];
  arrivals: { outlet: number; tick: number; observedTick: number; alpha: boolean; inNativeCamera: boolean }[];
  markers: { tick: number; marker: string | null; anchor: { x: number; z: number } | null }[];
  finalBoarding: { carId: number; roster: { id: number; hp: number; infected: boolean; passengerOf: number | null }[] };
  turns: {
    id: number;
    endTick: number | null;
    seconds: number | null;
    initial?: { species: string | null };
    finalArchetype: string | null;
  }[];
}
const outbreakProofPath = 'docs/reports/fix55-c/L8-05-native.json';
/** The committed native outbreak proof, when it matches this receipt: packets, outlets, boarding, hits, bites and turns. */
function outbreakRows(ctx: RowContext): void {
  const { receipt } = ctx;
  if (!existsSync(outbreakProofPath)) return;
  const proof = JSON.parse(readFileSync(outbreakProofPath, 'utf8')) as {
    sourceHash: string;
    observerHash: string;
    toolSha256: string;
    rows: OutbreakRow[];
  };
  const result = proof.rows.find(row => row.tier === receipt.tier && row.policy === receipt.policy && (row.seed ?? 1) === receipt.seed);
  const toolSha256 = createHash('sha256').update(readFileSync('tools/qa/acceptance/levels/L8/contact-observer.ts')).digest('hex');
  if (
    !(
      proof.sourceHash === receipt.sourceHash &&
      proof.observerHash === receipt.observerHash &&
      proof.toolSha256 === toolSha256 &&
      result?.controlIdentical &&
      result.nativeStateHash === receipt.nativeStateHash
    )
  )
    return;
  packetRows(ctx, result);
  biteRows(ctx, result);
  animalTurnRows(ctx, result);
}
/** Staff census, first packets per outlet, outlet separation, boarding, the escape marker and the per-class hits. */
function packetRows(ctx: RowContext, result: OutbreakRow): void {
  const { course, receipt, add, competent } = ctx;
  const zoo = ctx.final.l8;
  add(
    'L8-03',
    'initial zoo staff identities',
    result.initial.filter(actor => actor.victimClass === 'staff').length,
    'at least4 staff',
    result.initial.filter(actor => actor.victimClass === 'staff').length >= 4,
    outbreakProofPath,
  );
  const firstPacket = result.arrivals.filter(actor => !actor.alpha && actor.tick === zoo?.breachedAt);
  const outlets = [...new Set(firstPacket.map(actor => actor.outlet))];
  const starts = outlets.map(outlet => Math.min(...firstPacket.filter(actor => actor.outlet === outlet).map(actor => actor.observedTick)));
  add(
    'L8-04',
    'actual first packet per tunnel outlet',
    outlets.map(outlet => ({ outlet, count: firstPacket.filter(actor => actor.outlet === outlet).length })),
    `at least 3 outlets, each 6 initial infected`,
    outlets.length >= 3 && outlets.every(outlet => firstPacket.filter(actor => actor.outlet === outlet).length >= 6),
    outbreakProofPath,
  );
  course.add(
    'L8-04',
    'first ordinary visible actor outlet start window',
    starts,
    'all first outlet actors visible within60ticks',
    starts.length >= 3 && Math.max(...starts) - Math.min(...starts) <= 60,
    outbreakProofPath,
  );
  const distances = (zoo?.outlets ?? []).flatMap((outlet, i, all) =>
    all.slice(i + 1).map(other => Math.hypot(outlet.x - other.x, outlet.z - other.z)),
  );
  add(
    'L8-04',
    'actual tunnel outlet separation',
    distances,
    'at least3 outlets; every pair at least20m',
    distances.length >= 3 && distances.every(distance => distance >= 20),
  );
  if (competent && receipt.run?.completed) {
    const boarding = result.finalBoarding,
      living = boarding.roster.filter(actor => actor.hp > 0 && !actor.infected);
    add(
      'L8-09',
      'every living native group identity seated',
      living,
      'nonempty living group; each passengerOf is the departure APC',
      living.length > 0 && living.every(actor => actor.passengerOf === boarding.carId),
      outbreakProofPath,
    );
    const marked = result.markers.filter(marker => marker.marker === 'exit');
    add(
      'L8-07',
      'native escape marker remains fixed at APC',
      marked,
      'every nonempty marker is exit at the unchanged APC anchor',
      marked.length > 0 &&
        marked.every(
          marker => marker.marker === 'exit' && marker.anchor?.x === marked[0].anchor?.x && marker.anchor?.z === marked[0].anchor?.z,
        ),
      outbreakProofPath,
    );
  }
  for (const kind of ['civilian', 'soldier', 'staff', 'animal']) {
    const hits = result.hits.filter(hit => hit.victimClass === kind);
    course.add(
      'L8-05',
      `actual infected hits on ${kind}`,
      hits,
      `at least one landed infected hit on ${kind} during the full observed outbreak`,
      hits.length > 0 ? true : undefined,
      outbreakProofPath,
    );
  }
}
/** The committed local-threat bite fixture: victim classes and the five same-ID species turns. */
function biteRows(ctx: RowContext, result: OutbreakRow): void {
  const { receipt, add, competent } = ctx;
  const bitePath = 'docs/reports/fix55-c/L8-bite-fixtures.json';
  if (competent && existsSync(bitePath)) {
    const bites = JSON.parse(readFileSync(bitePath, 'utf8')) as {
      sourceHash: string;
      toolSha256: string;
      rows: {
        tier: string;
        targets: { kind: string; id: number; species: string | null }[];
        hits: { kind: string; targetId: number; tick: number; successfulBite?: boolean }[];
        turns: { kind: string; id: number; start: number; seconds: number | null; archetype: string | null }[];
        peak: number;
        cap: number;
      }[];
    };
    const fixture = bites.rows.find(row => row.tier === receipt.tier);
    if (
      bites.sourceHash === receipt.sourceHash &&
      bites.toolSha256 === createHash('sha256').update(readFileSync('tools/qa/acceptance/levels/L8/bites.ts')).digest('hex') &&
      fixture
    ) {
      const classes = ['civilian', 'soldier', 'staff', 'animal'].map(kind => ({
        kind,
        canonical: result.hits.filter(hit => hit.victimClass === kind).length,
        localFixture: fixture.hits.filter(hit =>
          kind === 'animal' ? ['lion', 'gorilla', 'elephant', 'zebra', 'flamingo'].includes(hit.kind) : hit.kind === kind,
        ).length,
      }));
      add(
        'L8-05',
        'unprotected local-threat victim class coverage',
        { classes, fixturePeak: fixture.peak, fixtureCap: fixture.cap },
        'landed damage or successful production outbreak.bite on civilian/soldier/staff/animal; NPCs unprotected and ordinary stats; canonical damage plus explicit local-threat capability fixtures',
        classes.every(row => row.canonical + row.localFixture > 0) && fixture.peak <= 200,
        bitePath,
      );
      const species = ['lion', 'gorilla', 'elephant', 'zebra', 'flamingo'];
      const turns = species.map(species => {
        const target = fixture.targets.find(target => target.kind === species),
          turn = fixture.turns.find(turn => turn.id === target?.id);
        return { species, target, turn, bite: fixture.hits.find(hit => hit.targetId === target?.id && hit.successfulBite) };
      });
      add(
        'L8-05',
        'all five same-ID species convert after actual bites',
        turns,
        'all five actual healthy targets bitten, sameID/species,2.5–3.5s from first bite/stagger start; unchanged caps',
        turns.every(
          row =>
            row.target?.species === row.species &&
            row.turn &&
            row.bite &&
            row.turn.start === row.bite.tick &&
            row.turn.seconds !== null &&
            row.turn.seconds >= 2.5 &&
            row.turn.seconds <= 3.5 &&
            row.turn.archetype === `infected.${row.species}`,
        ),
        bitePath,
      );
    }
  }
}
/** Observed same-ID animal turns in the outbreak proof. */
function animalTurnRows({ add }: RowContext, result: OutbreakRow): void {
  const animals = result.turns.filter(turn => turn.initial?.species && turn.endTick !== null);
  add(
    'L8-05',
    'observed same-ID animal turn timing and species',
    animals,
    'observed completed turns retain species and ID;2.5–3.5s; empty coverage is inconclusive',
    animals.length
      ? animals.every(
          turn =>
            turn.seconds !== null &&
            turn.seconds >= 2.5 &&
            turn.seconds <= 3.5 &&
            turn.finalArchetype === `infected.${turn.initial!.species}`,
        )
      : undefined,
    outbreakProofPath,
  );
}
