import { seedVoteVerdict } from '../../targetPolicy';
/** Owns controlled fixture cases and their stable receipt clauses. */
import { loadLevel } from '../../../../sim-runner/load';
import { runL1 } from './runner';
import { l1SpreadProbe, l1SpreadChecks } from './spread';
import { type FixtureContext, type FixtureTasks, arena } from '../fixtureContext';
import { nativeWeapons } from '../nativeWeapons';
export function fixtureTasks(context: FixtureContext): FixtureTasks {
  return {
    'spread-census': spreadCensusTask(context),
    'bat-acquisition': batAcquisitionTask(context),
    'tier-run-speed': tierRunSpeedTask(context),
    'native-weapons': nativeWeaponsTask(context),
  };
}

function spreadCensusTask(context: FixtureContext): FixtureTasks[string] {
  const { tier, result, add, fixture } = context;
  return async () => {
    await fixture('L1 remote spread census', async () => {
      const spread = await l1SpreadProbe(tier),
        checks = l1SpreadChecks(spread);
      const seeds = [spread];
      for (const seed of [2, 3]) seeds.push(await l1SpreadProbe(tier, seed));
      const vote = (key: 'at120' | 'at240' | 'observerSafe') => seedVoteVerdict(seeds.map(row => ({
        seed: row.seed, valid: row.releasedAt > 0 && (key === 'observerSafe' || row.report.infectedAfterExit[key === 'at120' ? 120 : 240] !== undefined), pass: l1SpreadChecks(row)[key],
      })));
      const counts = spread.report.infectedAfterExit;
      add('L1-07', 'remote idle initial five infected', counts[0], 'exactly5 at release', checks.initialFive);
      add('L1-07', 'remote idle living infected at120s', vote('at120'), '≥15 at+120s; 2 of 3 seeds', vote('at120').pass);
      add('L1-07', 'remote idle living infected at240s', vote('at240'), '≥25 at+240s; 2 of 3 seeds', vote('at240').pass);
      add(
        'L1-07',
        'remote idle every additional turn follows a bite',
        { turns: spread.spreadTurns, directSpawns: spread.directSpawns },
        'every new turn has a preceding bite on the same ID; no direct additions',
        checks.bitesOnly,
      );
      add(
        'L1-07',
        'remote observer remains undisturbed',
        { deaths: spread.report.deaths, damage: spread.report.damage, knockdowns: spread.report.knockdowns, kills: spread.report.kills },
        'zero deaths, damage and player knockdowns/kills',
        vote('observerSafe').pass,
      );
      add(
        'L1-05',
        'native accident event order and sequence clock',
        checks.accidentSequence,
        'flicker→blast→ringing→smoke→screams within8s',
        checks.accidentSequencePass,
      );
      result.observations = { ...result.observations, spread, spreadSeeds: seeds };
    });
  };
}

function batAcquisitionTask(context: FixtureContext): FixtureTasks[string] {
  const { tier, result, add, fixture } = context;
  return async () => {
    await fixture('L1 ordinary bat acquisition', async () => {
      const world = await loadLevel('L1', 1, undefined, 0, { quality: tier });
      try {
        const mission = world.systems.missions!,
          garage = mission.def.anchors['garage-bat'];
        const ownsBat = () => world.entities.get(1)!.weapons?.LEFT.rack.some(slot => slot.id === 'weapon.bat') ?? false;
        const initialBat = ownsBat(),
          trace: { first: { tick: number; x: number; z: number; distance: number; step: string } | null } = { first: null };
        const exits = new Map<
          number,
          {
            id: number;
            start: { x: number; z: number; tick: number };
            end: { x: number; z: number; tick: number; headingDeg: number } | null;
          }
        >();
        const report = runL1(world, mission, 'complete', {
          maxSeconds: 360,
          onTick: () => {
            const l1 = mission.state.l1!,
              door = l1.labExit;
            if (door)
              for (const id of l1.exitIds) {
                const e = world.entities.get(id);
                if (!e || e.health.current <= 0 || e.hidden || e.pendingAdmission) continue;
                const p = e.transform;
                // Observe crossing the front-door plane, then the first four metres
                // of actual departure. Authored headings do not prove AI motion.
                if ((p.x - door.x) * door.nx + (p.z - door.z) * door.nz < 1) continue;
                const exit = exits.get(id);
                if (!exit) exits.set(id, { id, start: { x: p.x, z: p.z, tick: world.tick }, end: null });
                else if (!exit.end && Math.hypot(p.x - exit.start.x, p.z - exit.start.z) >= 4)
                  exit.end = {
                    x: p.x,
                    z: p.z,
                    tick: world.tick,
                    headingDeg: (Math.atan2(p.z - exit.start.z, p.x - exit.start.x) * 180) / Math.PI,
                  };
              }
            if (!trace.first && ownsBat()) {
              const p = world.entities.get(1)!.transform;
              trace.first = {
                tick: world.tick,
                x: p.x,
                z: p.z,
                distance: Math.hypot(p.x - garage.x, p.z - garage.z),
                step: mission.state.steps.weapon.status,
              };
            }
          },
        });
        const value = { initialBat, first: trace.first, garage, outcome: report.outcome, deaths: report.deaths };
        add(
          'L1-13',
          'ordinary first bat acquisition at garage',
          value,
          'no initial bat; first ownership inside the garage interaction radius after its objective',
          !initialBat &&
            report.outcome === 'complete' &&
            !!trace.first &&
            trace.first.distance <= garage.radius &&
            trace.first.step === 'completed',
        );
        const crossings = [...exits.values()],
          headings = crossings.flatMap(exit => (exit.end ? [exit.end.headingDeg] : []));
        const gap = (a: number, b: number) =>
          (Math.abs(Math.atan2(Math.sin(((a - b) * Math.PI) / 180), Math.cos(((a - b) * Math.PI) / 180))) * 180) / Math.PI;
        const separated = headings.some((a, i) =>
          headings.slice(i + 1).some((b, j) => headings.slice(i + j + 2).some(c => Math.min(gap(a, b), gap(a, c), gap(b, c)) >= 60)),
        );
        add(
          'L1-06',
          'observed front-door crossing order and departure headings',
          { technicianId: mission.state.l1!.techId, crossings, separated },
          '5 front-door crossings; technician physically first;≥3 actual departure headings separated by≥60 degrees',
          crossings.length === 5 && crossings[0].id === mission.state.l1!.techId && headings.length === 5 && separated,
        );
        result.observations = { ...result.observations, batAcquisition: { ...value, report } };
      } finally {
        world.dispose();
      }
    });
  };
}

function tierRunSpeedTask(context: FixtureContext): FixtureTasks[string] {
  const { tier, add, fixture } = context;
  return async () => {
    await fixture('L1 tier run speeds', async () => {
      const world = await arena(tier);
      try {
        world.scenario = 'L1';
        world.systems.infected!.configureHumanBrain();
        const cells: { id: number; tier: string; speed: number; upper: number }[] = [];
        // Absolute E19/acceptance bounds, independent of the production tuning.
        for (const [speedTier, base] of [
          ['frail', 4.7],
          ['average', 5.3],
          ['athletic', 5.6],
        ] as const) {
          for (let i = 0; i < 100; i++) {
            const id = world.systems.infected!.spawn('infected.runner', { x: 10, z: 0 }, { tier: speedTier });
            const entity = world.entities.get(id)!;
            cells.push({ id, tier: speedTier, speed: entity.infected!.human!.runSpeed, upper: base * 1.04 });
            world.systems.infected!.release(entity);
          }
        }
        add(
          'L1-09',
          'production L1 tier run-speed bounds',
          cells,
          'every speed≥4.4 m/s and≤its tier base×1.04 (4.7/5.3/5.6 m/s)',
          cells.length === 300 && cells.every(cell => cell.speed >= 4.4 - 1e-9 && cell.speed <= cell.upper + 1e-9),
        );
        const faster = cells.filter(cell => cell.speed > 4.5).length;
        add(
          'L1-09',
          'equal-tier spawn share faster than4.5m/s',
          { perTier: 100, total: cells.length, faster, percent: (faster * 100) / cells.length },
          '≥85% of an equal tier mix faster than the4.5 m/s player',
          faster / cells.length >= 0.85,
        );
      } finally {
        world.dispose();
      }
    });
  };
}

function nativeWeaponsTask(context: FixtureContext): FixtureTasks[string] {
  const {} = context;
  return () =>
    nativeWeapons(context, {
      weapons: ['weapon.fists', 'weapon.bat'],
      flanks: [false],
      specimen: 'infected.runner',
      report({ weapon, value, dead, hits }, add) {
        add(
          'L1-13',
          `${weapon} hits to incapacitate native regular`,
          value,
          weapon === 'weapon.fists' ? '6–7 hits' : '2 hits',
          dead && (weapon === 'weapon.fists' ? hits >= 6 && hits <= 7 : hits === 2),
        );
      },
    });
}
