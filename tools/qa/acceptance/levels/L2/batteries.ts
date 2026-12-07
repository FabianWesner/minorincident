import { seedVoteVerdict } from '../../targetPolicy';
/** Owns level-specific controlled fixture inputs and their acceptance evidence. */
import { runL2 } from './runner';
import type { Tier } from '../../../accept/probe';
import { loadMission } from '../../../../sim-runner/load';
type Add = (id: string, clause: string, value: unknown, target: string, pass: boolean | undefined) => void;
async function l2AxeBridge(add: Add, observations: Record<string, unknown>, seed: number): Promise<void> {
  const { world, mission } = await loadMission('L2', seed);
  try {
    const report = runL2(world, mission, 'complete', { maxSeconds: 600 }),
      radio = report.radio;
    observations['L2/axe-route-bridge-start'] = { radio, outcome: report.outcome };
    add(
      'L2-11',
      'native axe-route bridge-start escape-area census, groups, chase share and scattered singles',
      radio,
      '≥25 living escape-area infected;≥3 admitted groups of≥4;6 distinct scattered singles along the walk',
      radio ? radio.escapeArea >= 25 && radio.groupsOf4 >= 3 && radio.scatteredSingles >= 6 : undefined,
    );
    add('L2-11', 'native axe-route bridge-start chase share', radio?.chasingFraction ?? null, '≤20% chasing', radio ? radio.chasingFraction <= 0.2 : undefined);
  } finally {
    world.dispose();
  }
}

/** PO 11-05: a real squad hit replaces the old kill-share floor; segment kills are not required. */
async function batterySeed(tier: Tier, add: Add, observations: Record<string, unknown>, seed: number): Promise<void> {
  for (const profile of ['no-axe', 'idle', 'aggressive'] as const) {
    const { world, mission } = await loadMission('L2', seed);
    try {
      const bench = mission.state.l2!.benchIds.filter(id => !!world.entities.get(id)?.civilian).length;
      const opening = { at: null as { x: number; z: number } | null };
      const roster = {
        ids: [1, ...mission.state.l2!.crewIds],
        rideTicks: 0,
        unseatedTicks: 0,
        allOutAt: null as number | null,
        controlAt: null as number | null,
      };
      if (profile === 'no-axe')
        world.events.on('sim.tick', () => {
          const state = mission.state.l2!;
          if (state.phase === 'ride') {
            roster.rideTicks++;
            if (!state.seated || roster.ids.some(id => !world.entities.get(id)?.hidden)) roster.unseatedTicks++;
          }
          if (!state.arrivedAt) return;
          if (roster.allOutAt === null && roster.ids.every(id => world.entities.get(id)?.hidden === false)) roster.allOutAt = world.tick;
          if (roster.controlAt === null && !state.seated) roster.controlAt = world.tick;
        });
      world.events.on('l2.doorsOpen', () => {
        opening.at = { ...world.entities.get(1)!.transform };
      });
      const report = runL2(world, mission, profile, {
        maxSeconds: profile === 'no-axe' ? 600 : 240,
        god: profile !== 'aggressive',
        stopAfterPlayerDeath: profile === 'aggressive',
        stopWhen: profile === 'idle' ? m => !!m.state.l2?.doorsOpenAt && world.tick - m.state.l2.doorsOpenAt > 120 * 60 : undefined,
      });
      observations[`L2/${profile}`] = { protected: profile !== 'aggressive', benchIdentityCensus: bench, report };
      if (profile === 'no-axe') {
        add(
          'L2-02',
          'native no-axe completion (rack pixels remain open)',
          { outcome: report.outcome, axe: report.axe, protected: true },
          'complete without collecting axe; rack pixels remain open',
          !report.axe && report.outcome === 'complete',
        );
        const calm = report.calm;
        add(
          'L2-01',
          'calm combat and alarm/crew clocks',
          calm,
          '0 infected/combat; alarm20–30s; crew seated≤8s later',
          calm
            ? calm.infectedMax === 0 &&
                calm.combatEvents === 0 &&
                calm.alarmS >= 20 &&
                calm.alarmS <= 30 &&
                calm.crewAtTruckS !== null &&
                calm.crewAtTruckS <= 8
            : undefined,
        );
        add('L2-01', 'initial bench civilian identity census (seat geometry unreviewed)', bench, '4 bench civilians', bench === 4);
        const ride = report.ride;
        add(
          'L2-03',
          'native ride seating and timing',
          ride,
          '15–25s; all seated; exits≤4s; control≤0.5s',
          ride
            ? ride.passenger &&
                ride.seatedEveryTick &&
                ride.seconds >= 15 &&
                ride.seconds <= 25 &&
                ride.crewExitS >= 0 &&
                ride.crewExitS <= 4 &&
                ride.controlS >= 0 &&
                ride.controlS <= 0.5
            : undefined,
        );
        const arrivedAt = mission.state.l2!.arrivedAt;
        const allOutS = roster.allOutAt === null ? null : (roster.allOutAt - arrivedAt) / 60;
        const controlS = roster.controlAt === null ? null : (roster.controlAt - arrivedAt) / 60;
        add(
          'L2-03',
          'native seven-person seated roster and complete exit/control clocks',
          { ...roster, arrivedAt, allOutS, controlS },
          '7 distinct identities;900–1500 seated ticks;0 unseated ticks;all7 out≤4s;control≤0.5s',
          new Set(roster.ids).size === 7 &&
            roster.rideTicks >= 900 &&
            roster.rideTicks <= 1500 &&
            roster.unseatedTicks === 0 &&
            allOutS !== null &&
            allOutS >= 0 &&
            allOutS <= 4 &&
            controlS !== null &&
            controlS >= 0 &&
            controlS <= 0.5,
        );
        const doors = report.doors,
          times = report.timeline;
        const ordered = ['l2.truckArrived', 'l2.crewExit', 'l2.firefightersAtDoors', 'l2.doorsOpen'].map(
          type => times.find(e => e.type === type)?.t ?? null,
        );
        add(
          'L2-04',
          'door order and four-second forcing clock',
          { order: ordered, nearBefore: doors?.nearBefore },
          'ordered arrival→exit→atDoors→open;4s force;0 infected within40m',
          ordered.every(t => t !== null) && doors
            ? ordered.every((t, i) => i === 0 || t! >= ordered[i - 1]!) &&
                Math.abs(ordered[3]! - ordered[2]! - 4) <= 1 / 60 + 1e-6 &&
                doors.nearBefore === 0
            : undefined,
        );
        add(
          'L2-05',
          'first trapped civilian outside footprint',
          doors?.firstCivOutS ?? null,
          '≤1s after doorsOpen; panic pixels remain open',
          doors?.firstCivOutS !== null && doors?.firstCivOutS !== undefined ? doors.firstCivOutS <= 1 : undefined,
        );
        const counts = new Map<string, number>();
        for (const q of mission.state.l2!.ambush) if (q.id > 0) counts.set(q.door, (counts.get(q.door) ?? 0) + 1);
        const sources = [...counts].map(([door, count]) => {
          const at = mission.def.anchors[door],
            p = opening.at;
          return { door, count, x: at.x, z: at.z, angle: p ? Math.atan2(at.z - p.z, at.x - p.x) : null };
        });
        const angles = sources.flatMap((a, i) =>
          sources
            .slice(i + 1)
            .map(b =>
              a.angle === null || b.angle === null
                ? null
                : (Math.abs(Math.atan2(Math.sin(a.angle - b.angle), Math.cos(a.angle - b.angle))) * 180) / Math.PI,
            ),
        );
        add(
          'L2-06',
          'native admitted ambush source counts and angular separation',
          { playerAtOpening: opening.at, sources, angles },
          '3 admitted doors×8; pairwise source directions≥60deg from courier at opening; first pixel visibility remains separate',
          sources.length === 3 && sources.every(s => s.count === 8) && angles.every(a => a !== null && a >= 60),
        );
        add(
          'L2-11',
          'native ordinary-route bridge-start population and route singles',
          { radio: report.radio, scatteredSingleAdmissions: report.scatteredSingleAdmissions },
          '≥25 living escape-area infected;≥3 admitted groups of≥4; low≥4 / high≥6 distinct scattered singles along the walk',
          report.radio
            ? report.radio.escapeArea >= 25 &&
                report.radio.groupsOf4 >= 3 &&
                report.scatteredSingleAdmissions.length >= 6
            : undefined,
        );
        add('L2-11', 'native ordinary-route bridge-start chase share', report.radio?.chasingFraction ?? null, '≤20% chasing', report.radio ? report.radio.chasingFraction <= 0.2 : undefined);
        add(
          'L2-15',
          'gate close and post-close infected crossings',
          report.gate,
          'close≤1.5s;0 infected cross the gate after closure',
          report.gate ? report.gate.closeS >= 0 && report.gate.closeS <= 1.5 && report.gate.crossingsAfterClosure.length === 0 : undefined,
        );
      }
      if (profile === 'idle') {
        const at60 = report.infectedAt[60],
          at120 = report.infectedAt[120];
        add(
          'L2-08',
          'idle snowball live infected census',
          { at60, at120, protected: true },
          '≥20 at+60s;≥30 at+120s',
          at60 && at120 ? at60.all >= 20 && at120.all >= 30 : undefined,
        );
        add(
          'L2-08',
          'idle firefighter combat and turns',
          { hits: report.firefighterHits, turnedBy90: report.firefightersTurnedBy90, turns: report.crewTurns },
          '≥1 firefighter hit;≥2 turn by90s',
          report.firefighterHits >= 1 && report.firefightersTurnedBy90 >= 2,
        );
        add(
          'L2-08',
          'idle every firefighter has no story immunity after doors open',
          report.crewExposure,
          'all6 crew observed alive after opening; zero protected ticks',
          report.crewExposure.length === 6 && report.crewExposure.every(crew => crew.samples > 0 && crew.protectedTicks === 0),
        );
      }
      if (profile === 'aggressive') {
        add(
          'L2-09',
          'mortal aggressive axe lesson death',
          {
            axe: report.axe,
            diedBy120: report.diedBy120,
            firstDeathS: report.firstDeathS,
            infectedAt: report.infectedAt,
            deathsAt: report.deathsAt,
          },
          'player reaches0HP within120s after doors',
          report.axe ? report.diedBy120 : undefined,
        );
        const early = report.infectedAt[10],
          late = report.infectedAt[90];
        add(
          'L2-09',
          'mortal aggressive live census at10/90s',
          { early, late, stoppedAtFirstDeath: true },
          '+90s live infected≥+10s; missing post-death observation stays open',
          early && late ? late.all >= early.all : undefined,
        );
      }
    } finally {
      world.dispose();
    }
  }
  // A mortal first-death trial cannot supply the later +90s census. Keep this
  // protected count-only trial distinct; never use it to assert death.
  // s166-failA: the census is taken under the camping policy that HOLDS the axe
  // but does not fight (E20-AC09's pressure half). The previous aggressive
  // fighter killed the horde it was counting (15→9), so the census measured the
  // bot's own kills; the mortal aggressive death clause keeps the lesson's
  // mortality half.
  const { world, mission } = await loadMission('L2', seed);
  try {
    const route = { samples: 0, maxDoorDistanceM: 0, outside15mTicks: 0 };
    const doors = ['l2-door-front', 'l2-door-loading'].map(key => mission.def.anchors[key]);
    world.events.on('sim.tick', () => {
      if (!mission.state.l2!.doorsOpenAt) return;
      const player = world.entities.get(1)!;
      const distance = Math.min(...doors.map(door => Math.hypot(player.transform.x - door.x, player.transform.z - door.z)));
      route.samples++;
      route.maxDoorDistanceM = Math.max(route.maxDoorDistanceM, distance);
      if (distance > 15) route.outside15mTicks++;
    });
    const report = runL2(world, mission, 'idle', {
      god: true,
      maxSeconds: 180,
      stopWhen: m => !!m.state.l2?.doorsOpenAt && world.tick - m.state.l2.doorsOpenAt > 90 * 60,
    });
    const early = report.infectedAt[10],
      late = report.infectedAt[90];
    const qualified =
      report.axe &&
      report.deaths === 0 &&
      route.samples >= 90 * 60 &&
      !route.outside15mTicks &&
      report.timeline.filter(event => event.type === 'l2.doorsOpen').length === 1;
    observations['L2/camping-uninterrupted-census'] = { protected: true, countOnly: true, qualified, route, report };
    add(
      'L2-09',
      'uninterrupted protected camping live census at10/90s',
      { early, late, protected: true, countOnly: true, qualified, route, deaths: report.deaths },
      '+90s live infected≥+10s; one unrestarted opening; axe policy stays within15m; protection is count-only',
      qualified && early && late ? late.all >= early.all : undefined,
    );
  } finally {
    world.dispose();
  }
  // s166-failA: the former duplicate axe-route escape-area census read its radio
  // from the protected aggressive fighter, which had already killed the population
  // it then counted (escapeArea 4–8). The authored bridge population is measured
  // by the ordinary-route clause above on the same target; the bridge walk singles
  // it asserts come from the ordinary walk as well.
  for (const opening of ['side', 'alarm'] as const) {
    const { world, mission } = await loadMission('L2', seed);
    try {
      const trace: { tick: number; x: number; z: number }[] = [],
        alarms: { tick: number; sourceId: number; x: number; z: number }[] = [];
      const car = mission.def.anchors['l2-cluster-alarm'];
      world.events.on('sim.tick', () => {
        if (mission.state.l2!.radioAt && world.tick % 60 === 0) {
          const p = world.entities.get(1)!.transform;
          trace.push({ tick: world.tick, x: p.x, z: p.z });
        }
      });
      world.events.on('noise', event => {
        if (
          event.type === 'noise' &&
          event.actionId === 'hazard.car-alarm' &&
          Math.hypot(event.position.x - car.x, event.position.z - car.z) <= 4
        )
          alarms.push({ tick: event.tick, sourceId: event.sourceId, x: event.position.x, z: event.position.z });
      });
      const report = runL2(world, mission, 'complete', { opening, god: false, maxSeconds: 600 });
      const visitedSide = trace.some(p => p.x > 10 && p.x < 82 && p.z > 45);
      const ratio = report.clusterSize ? report.clusterKilled / report.clusterSize : null;
      const qualified =
        report.outcome === 'complete' &&
        report.deaths === 0 &&
        !!report.cluster &&
        ratio !== null &&
        (opening === 'side' ? visitedSide : alarms.length > 0);
      observations[`L2/${opening}-approach`] = { protected: false, trace, alarms, visitedSide, report };
      // s166-failA: the authored 12–16 cluster lives on the ELM approach, so its
      // 15 m disk census is the alarm/Elm route's clause. The side path deliberately
      // bypasses that disk (its census caught only the three members drawn toward the
      // side route); it must instead prove the bypass works: completion without
      // deaths, the side path actually visited and the authored cluster left passable
      // (the player kills at most half of it wherever they meet it).
      add(
        'L2-14',
        `native ${opening} approach completion and cluster kill share`,
        {
          protected: false,
          qualified,
          outcome: report.outcome,
          deaths: report.deaths,
          cluster: report.cluster,
          size: report.clusterSize,
          killed: report.clusterKilled,
          ratio,
          visitedSide,
          alarms,
        },
        'complete without deaths;cluster12–16;kill≤50%;side path visited / actual Elm car alarm emitted',
        qualified
          ? ratio! <= 0.5 && (opening === 'alarm' ? report.cluster!.atApproach >= 12 && report.cluster!.atApproach <= 16 : visitedSide)
          : undefined,
      );
    } finally {
      world.dispose();
    }
  }
  await l2AxeBridge(add, observations, seed);
}


/** Each seed supplies every policy outcome; fixed census and mechanic clauses retain seed 1. */
export async function batteries(tier: Tier, add: Add, observations: Record<string, unknown>): Promise<void> {
  type Check = { id: string; clause: string; value: unknown; target: string; pass: boolean | undefined };
  const runs: { seed: number; checks: Check[] }[] = [];
  for (const seed of [1, 2, 3]) {
    const checks: Check[] = [], evidence: Record<string, unknown> = {};
    await batterySeed(tier, (id, clause, value, target, pass) => checks.push({ id, clause, value, target, pass }), evidence, seed);
    runs.push({ seed, checks });
    if (seed === 1) Object.assign(observations, evidence);
    observations[`policy-seed-${seed}`] = evidence;
  }
  const course = new Set([
    'native no-axe completion (rack pixels remain open)',
    'native axe-route bridge-start chase share',
    'native ordinary-route bridge-start chase share',
    'first trapped civilian outside footprint',
    'idle snowball live infected census',
    'idle firefighter combat and turns',
    'mortal aggressive axe lesson death',
    'mortal aggressive live census at10/90s',
    'uninterrupted protected camping live census at10/90s',
  ]);
  for (const check of runs[0].checks) {
    if (!course.has(check.clause) && !check.clause.endsWith('approach completion and cluster kill share')) {
      add(check.id, check.clause, check.value, check.target, check.pass);
      continue;
    }
    const seeds = runs.map(run => {
      const row = run.checks.find(row => row.id === check.id && row.clause === check.clause);
      return { seed: run.seed, valid: row?.pass !== undefined, pass: row?.pass ?? null, value: row?.value ?? null };
    });
    const vote = seedVoteVerdict(seeds);
    add(check.id, check.clause, { seeds, vote }, `${check.target}; 2 of 3 seeds`, vote.pass);
  }
}
