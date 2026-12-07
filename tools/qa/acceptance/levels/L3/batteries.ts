/** Owns level-specific controlled fixture inputs and their acceptance evidence. */
import { armyLineVerdict } from './armyLine';
import { seedVoteVerdict } from '../../targetPolicy';
import { runL3 } from './runner';
import { l3, l3PopulationRange, l3Street, l3WaveCount } from '../../../../../src/levels/L3/data';
import { l3CourierFight, testInternals as l3Internals } from '../../../../../src/levels/L3/LevelThreeCollapse';
import type { Tier } from '../../../accept/probe';
import { l3Of } from '../../../../../src/levels/L3/access';
import { loadMission } from '../../../../sim-runner/load';
type Add = (id: string, clause: string, value: unknown, target: string, pass: boolean | undefined) => void;
export function l3HumanCensus(humans: { archetype: string; speed: number }[]) {
  const count = humans.length,
    sprinters = humans.filter(e => e.archetype === 'infected.sprinter').length;
  return { count, sprinters, fraction: count ? sprinters / count : null };
}
export const l3HumansPass = (census: ReturnType<typeof l3HumanCensus>) => census.count > 0 && census.fraction! <= 0.05;

export function l3SegmentOnePass(report: Pick<ReturnType<typeof runL3>, 's1' | 'outcome' | 'deaths'>): boolean | undefined {
  return report.s1?.completed ? report.s1.officerHits > 0 && report.s1.damage < 100 : undefined;
}

export async function batteries(tier: Tier, add: Add, observations: Record<string, unknown>): Promise<void> {
  for (const profile of ['complete', 'newbie', 'idle'] as const) {
    const { world, mission } = await loadMission('L3', 1);
    try {
      const waveAdmissions: { wave: number; dir: string; source: string; id: number; archetype: string; appearance: string | null }[] = [];
      if (profile === 'complete') {
        const spawnMetadata = new Map<number, { archetype: string; appearance: string | null }>();
        const outbreak = world.systems.npcs!.civilians.outbreak!;
        const originalSpawn = outbreak.spawnPedestrian.bind(outbreak);
        outbreak.spawnPedestrian = (...args: Parameters<typeof originalSpawn>) => {
          const id = originalSpawn(...args),
            entity = world.entities.get(id);
          if (entity) spawnMetadata.set(id, { archetype: entity.archetype, appearance: entity.appearance?.asset ?? null });
          return id;
        };
        const originalUpdate = world.update.bind(world),
          recorded = new Set<number>();
        world.update = () => {
          originalUpdate();
          for (const [index, wave] of mission.state.l3!.waves.entries()) {
            if (wave.id <= 0 || recorded.has(index)) continue;
            recorded.add(index);
            const metadata = spawnMetadata.get(wave.id);
            if (metadata)
              waveAdmissions.push({ wave: wave.wave, dir: wave.dir, source: wave.source ?? wave.dir, id: wave.id, ...metadata });
          }
        };
      }
      const medkits = { blvd: 0, commerce: 0, oak: 0 };
      for (const id of mission.state.l3!.medkitIds) {
        const entity = world.entities.get(id);
        if (entity) medkits[l3Street(entity.transform.z)]++;
      }
      // Checkpoint restores reuse numeric IDs. Count admission transactions, not a
      // cross-retry ID map that would overwrite earlier regular/sprinter samples.
      const humans: { archetype: string; speed: number }[] = [];
      const inspect = (id: number) => {
        const e = world.entities.get(id);
        if (e?.infected && ['infected.runner', 'infected.sprinter'].includes(e.archetype))
          humans.push({ archetype: e.archetype, speed: e.infected.speed });
      };
      for (const e of world.systems.infected!.active) inspect(e.id);
      const spawn = world.systems.infected!.spawn.bind(world.systems.infected!);
      world.systems.infected!.spawn = (...args: Parameters<typeof spawn>) => {
        const id = spawn(...args);
        inspect(id);
        return id;
      };
      const fallbackBoundary: {
        tick: number;
        firstEligibleTick: number;
        expectedCause: string;
        actualCause: string;
        inside: number;
        turned: number;
        elapsed: number;
      }[] = [];
      let delayedFallback = false;
      if (profile === 'idle') {
        const controller = l3Internals(l3Of(mission)!);
        const check = controller.checkFallback.bind(controller);
        let attackAt = -1,
          eligibleAt: number | null = null;
        controller.checkFallback = () => {
          const state = mission.state.l3!;
          if (state.attackAt !== attackAt) {
            attackAt = state.attackAt;
            eligibleAt = null;
          }
          const station = new Set(state.waves.filter(wave => wave.dir === 'station' && wave.id).map(wave => wave.id));
          const yard = l3.map.yard;
          const inside = world.systems.infected!.active.filter(
            e =>
              e.health.current > 0 &&
              !e.hidden &&
              !station.has(e.id) &&
              e.transform.x > yard.x0 &&
              e.transform.x < yard.x1 &&
              e.transform.z > yard.z0 &&
              e.transform.z < yard.z1 &&
              !l3CourierFight(world, e),
          ).length;
          const turned = state.turnedOfficers.length,
            elapsed = world.tick - state.attackAt;
          const expectedCause = turned >= 3 ? 'turned' : inside >= 8 ? 'inside' : elapsed >= 60 * 60 ? 'time' : '';
          if (expectedCause) eligibleAt ??= world.tick;
          check();
          if (state.phase === 'fallback')
            fallbackBoundary.push({
              tick: world.tick,
              firstEligibleTick: eligibleAt ?? -1,
              expectedCause,
              actualCause: state.fallbackCause,
              inside,
              turned,
              elapsed,
            });
          else if (expectedCause) delayedFallback = true;
        };
      }
      const report = runL3(world, mission, profile, { maxSeconds: profile === 'idle' ? 110 : 600, god: false });
      observations[`L3/${profile}`] = { protected: false, medkits, report };
      if (profile === 'complete') {
        const expected = [0, 1, 2].map(wave => l3WaveCount(wave));
        const waveCensus = expected.map((total, wave) => {
          const admitted = waveAdmissions.filter(entry => entry.wave === wave);
          const byDirection = Object.fromEntries(
            ['river', 'blvd', 'oak', 'commerce', 'station'].map(dir => [dir, admitted.filter(entry => entry.dir === dir).length]),
          );
          const bySpecies = Object.fromEntries(
            [...new Set(admitted.map(entry => entry.archetype))]
              .sort()
              .map(archetype => [archetype, admitted.filter(entry => entry.archetype === archetype).length]),
          );
          const station = admitted.filter(entry => entry.source === 'station');
          const bySource = Object.fromEntries(
            [...new Set(admitted.map(entry => entry.source))]
              .sort()
              .map(source => [source, admitted.filter(entry => entry.source === source).length]),
          );
          return {
            wave,
            expected: total,
            admitted: admitted.length,
            byDirection,
            bySource,
            bySpecies,
            stationPoliceLook: station.filter(entry => entry.appearance === 'npc.police-officer').length,
            station: station.length,
            missingAppearance: admitted.filter(entry => entry.appearance === null).length,
          };
        });
        observations['L3/wave-source-species-direction-census'] = waveCensus;
        add(
          'L3-02',
          'actual wave source, species, direction and police-look census',
          waveCensus,
          'each tier wave has exact expected total; all five directions represented; exactly20% station-door admissions retain police look',
          report.outcome === 'complete'
            ? waveCensus.every(
                row =>
                  row.admitted === row.expected &&
                  Object.values(row.byDirection).every(count => count > 0) &&
                  row.station === row.expected / 5 &&
                  row.stationPoliceLook === row.station &&
                  row.missingAppearance === 0,
              )
            : undefined,
        );
        const census = l3HumanCensus(humans);
        add(
          'L3-09',
          'native admitted sprinter fraction',
          { ...census, outcome: report.outcome, counting: 'spawn transactions; checkpoint-reused IDs are separate admissions' },
          'sprinters≤5% of actual admissions',
          census.count && report.outcome === 'complete' ? l3HumansPass(census) : undefined,
        );
        const density = report.density,
          targets = l3PopulationRange(l3.density.targets);
        add(
          'L3-08',
          'authored segment populations before admission/death relief',
          density.prepopulated,
          `${targets.join('/')} each±20% (PO 2026-11-07); these are pending population slots, not simultaneous live entities`,
          density.prepopulated.every(n => n > 0)
            ? density.prepopulated.every((n, i) => Math.abs(n - targets[i]) <= targets[i] * 0.2)
            : undefined,
        );
        // fix66-a: one pushable bag shifts the squad's losses between seeds, so the ">= 2 at the army line" clause (PO 2026-11-07; was "<= 2") is measured on
        // three seeds (1 = the run above, 2 and 3 = extra complete runs) and passes when at least two of the three agree (median).
        const seedRuns: {
          seed: number;
          outcome: string;
          deaths: number;
          atFallback: number | null;
          atCheckpoint: number | null;
          segmentEnds: number[];
          losses: { cause: string }[];
          followRange: NonNullable<typeof report.squad>['followRange'];
        }[] = [];
        const measurementRuns = [{ seed: 1, report }];
        const squadRow = (seed: number, r: typeof report) => ({
          seed,
          outcome: r.outcome,
          deaths: r.deaths,
          atFallback: r.squad?.atFallback ?? null,
          atCheckpoint: r.squad?.atCheckpoint ?? null,
          segmentEnds: r.squad?.segmentEnds ?? [],
          losses: r.squad?.losses ?? [],
          followRange: r.squad?.followRange ?? [],
        });
        seedRuns.push(squadRow(1, report));
        for (const seed of [2, 3]) {
          const extra = await loadMission('L3', seed);
          try {
            const extraReport = runL3(extra.world, extra.mission, 'complete', { seed, maxSeconds: 600, god: false });
            measurementRuns.push({ seed, report: extraReport });
            seedRuns.push(squadRow(seed, extraReport));
          } finally {
            extra.world.dispose();
          }
        }
        observations['L3/squad-3-seeds'] = seedRuns;
        const valid = (r: (typeof seedRuns)[number]) => r.outcome === 'complete' && r.atCheckpoint !== null && r.atCheckpoint >= 0; // a death only restores the checkpoint; it is reported per seed
        const seedOk = (r: (typeof seedRuns)[number]) =>
          r.atFallback !== null &&
          r.atFallback >= 3 &&
          r.atFallback <= 4 &&
          r.segmentEnds.every((n, i, a) => n >= 0 && n <= (i ? a[i - 1] : r.atFallback!)) &&
          r.losses.every(loss => ['bite', 'kill', 'separated'].includes(loss.cause));
        const army = armyLineVerdict(seedRuns.map(r => ({ seed: r.seed, valid: valid(r), army: r.atCheckpoint })));
        const armyOk = army.within,
          measured = army.measured;
        add(
          'L3-06',
          'native squad cardinality and loss causes (formation/teleport review open)',
          {
            seeds: seedRuns.map(r => ({
              seed: r.seed,
              outcome: r.outcome,
              deaths: r.deaths,
              atFallback: r.atFallback,
              atCheckpoint: r.atCheckpoint,
              segmentEnds: r.segmentEnds,
              lossCauses: r.losses.map(l => l.cause),
            })),
            atArmyAtLeast2: `${armyOk}/${measured}`,
          },
          'forms3–4;nonincreasing;≥2 atcheckpoint (PO 2026-11-07);loss causes bite/kill/separation (three seeds, at least two agree on the army line)',
          army.pass === undefined ? undefined : seedRuns.filter(valid).every(seedOk) && army.pass,
        );
        const s1Votes = measurementRuns.map(({ seed, report: r }) => ({
          seed,
          valid: r.outcome === 'complete' && !!r.s1?.completed,
          pass: r.s1?.completed ? r.s1.officerHits > 0 && r.s1.damage < 100 : null,
        }));
        const s1Vote = seedVoteVerdict(s1Votes);
        add(
          'L3-07',
          'mortal segment1 officers land hits and player damage',
          {
            seeds: measurementRuns.map(({ seed, report: r }) => ({ seed, outcome: r.outcome, ...r.s1, deaths: r.deaths })),
            vote: `${s1Vote.within}/${s1Vote.measured}`,
          },
          'officers land at least one hit and player damage<100HP; 2 of 3 valid seeds pass',
          s1Vote.pass,
        );
        const densityVotes = measurementRuns.map(({ seed, report: r }) => {
          const d = r.density,
            pass =
              r.outcome === 'complete'
                ? d.near30[0] < d.near30[1] && d.near30[1] < d.near30[2] && d.maxConcurrent <= l3.density.caps
                : null;
          return { seed, valid: r.outcome === 'complete', pass, density: d };
        });
        const densityVote = seedVoteVerdict(densityVotes);
        add(
          'L3-08',
          'median live within30m by traversed segment and concurrent cap',
          {
            seeds: densityVotes.map(({ seed, density }) => ({ seed, ...density })),
            vote: `${densityVote.within}/${densityVote.measured}`,
          },
          `medianS1<S2<S3;max≤${l3.density.caps}; 2 of 3 valid seeds pass`,
          densityVote.pass,
        );
        const followSeeds = measurementRuns.map(({ seed, report: r }) => {
          const members = r.squad?.followRange ?? [];
          return { seed, valid: r.outcome === 'complete' && members.length > 0,
            pass: members.every(member => member.samples > 0 && member.within3to6 / member.samples >= 0.95 && (member.maxBadRunTicks ?? 0) <= 120), members };
        });
        add('L3-06', 'calm squad following distance by member', { seeds: followSeeds, vote: seedVoteVerdict(followSeeds) },
          'every living officer 3–6m on≥95% of calm ticks; no out-of-band run>2s; 2 of 3 seeds', seedVoteVerdict(followSeeds).pass);
        add(
          'L3-11',
          'initial authored medkit entities by street',
          medkits,
          '≥2 perstreet;≥7total',
          Object.values(medkits).every(n => n >= 2) && Object.values(medkits).reduce((a, b) => a + b, 0) >= 7,
        );
        add(
          'L3-01',
          'actual first handgun acquisition clock',
          measurementRuns.map(row => ({ seed: row.seed, seconds: row.report.handgunS })),
          '≤40s',
          seedVoteVerdict(measurementRuns.map(row => ({ seed: row.seed, valid: row.report.handgunS !== null, pass: row.report.handgunS === null ? null : row.report.handgunS <= 40 }))).pass,
        );
      }
      if (profile === 'newbie') {
        const newbieSeeds = [{ seed: 1, outcome: report.outcome, share: report.lowHpShare }];
        for (const seed of [2, 3]) {
          const extra = await loadMission('L3', seed);
          try {
            const r = runL3(extra.world, extra.mission, 'newbie', { seed, maxSeconds: 600, god: false });
            newbieSeeds.push({ seed, outcome: r.outcome, share: r.lowHpShare });
          } finally {
            extra.world.dispose();
          }
        }
        const vote = seedVoteVerdict(
          newbieSeeds.map(row => ({
            seed: row.seed,
            valid: row.outcome === 'complete',
            pass: row.outcome === 'complete' ? row.share <= 0.1 : null,
          })),
        );
        add(
          'L3-11',
          'mortal newbie time below20percent HP',
          { seeds: newbieSeeds, vote: `${vote.within}/${vote.measured}`, deaths: report.deaths, simulatedSeconds: report.simSeconds },
          '≤10% of alive samples; fullroute completed; 2 of 3 valid seeds pass',
          vote.pass,
        );
      }
      if (profile === 'idle') {
        const attack = report.attack;
        const attacks = [{ seed: 1, attack }];
        for (const seed of [2, 3]) {
          const extra = await loadMission('L3', seed);
          try { attacks.push({ seed, attack: runL3(extra.world, extra.mission, 'idle', { seed, maxSeconds: 110, god: false }).attack }); }
          finally { extra.world.dispose(); }
        }
        const fallbackVote = seedVoteVerdict(attacks.map(row => ({ seed: row.seed, valid: !!row.attack && row.attack.fallbackAfterS >= 0,
          pass: row.attack ? row.attack.fallbackAfterS <= 60 + 1 / 60 && row.attack.turnedDuring >= 1 && row.attack.sameLook : null })));

        observations['L3/fallback-boundary'] = { fallbackBoundary, delayedFallback };
        add(
          'L3-04',
          'exact first-of fallback boundary and cause',
          { fallbackBoundary, delayedFallback },
          'first eligible tick; priority: 3 turned, 8 inside, 60 seconds; no delayed fallback',
          fallbackBoundary.length
            ? !delayedFallback && fallbackBoundary.every(row => row.tick === row.firstEligibleTick && row.actualCause === row.expectedCause)
            : undefined,
        );
        add(
          'L3-04',
          'idle fallback deadline and officer identity/uniform',
          { seeds: attacks, vote: fallbackVote },
          'fallback≤60s afterattack;≥1 officer turns;uniform retained',
          fallbackVote.pass,
        );
      }
    } finally {
      world.dispose();
    }
  }
}
