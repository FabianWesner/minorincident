import type { NativeReceipt } from './probe';
import { l3SeedVerdict } from '../acceptance/levels/L3/seedVote';
import type { PhaseReceipt } from './census';
import { combatTargets } from '../acceptance/targets';
import type { RunnerLevel } from '../../sim-runner/levels';
import { levelRows } from '../acceptance/levels/registry';
import { evaluateSharedRows } from './sharedRows';

export type Verdict = 'PASS' | 'FAIL' | 'NOT CHECKED';
type Observation = NonNullable<NativeReceipt['observation']>;
type Snapshot = NonNullable<Observation['final']>;
/** What evaluate.ts lends a level's row module (tools/qa/acceptance/levels/LN/rows.ts): the receipt, the clause writers and
 *  the shared reads of the observation. */
export interface RowContext {
  readonly receipt: NativeReceipt;
  /** Adds one clause; `pass` undefined = NOT CHECKED. */
  add(id: string, clause: string, value: unknown, target: string, pass: boolean | undefined, evidencePath?: string): void;
  /** Adds a range clause (`min ≤ value ≤ max`); a missing value is NOT CHECKED. */
  number(id: string, clause: string, value: number | null | undefined, min: number, max: number): void;
  readonly observation: Observation & { initial: NonNullable<Observation['initial']>; final: Snapshot };
  readonly threat: NativeReceipt['threat'];
  readonly initial: NonNullable<Observation['initial']>;
  readonly final: Snapshot;
  readonly state: Snapshot['mission'];
  /** The complete (skilled) policy, else the stationary one. */
  readonly competent: boolean;
  phase(key: string): PhaseReceipt | undefined;
  /** Firearms in the opening racks (fists and kick excluded). */
  readonly offered: readonly string[];
  /** The level's combat target (undefined for L9). */
  readonly attack: (typeof combatTargets)[RunnerLevel];
  /** Pickups collected by the courier or in reach of it. */
  readonly distances: Observation['pickups'];
}
export interface Clause {
  id: string;
  clause: string;
  tier: string;
  policy: string;
  status: Verdict;
  level?: string;
  value: unknown;
  target: string;
  receipt: string;
}

/** Each clause states its limited scope. Passing a subset never closes a compound source row. */
export function evaluate(receipt: NativeReceipt, path: string): Clause[] {
  const base = evaluateSeed(receipt, path);
  if (receipt.level !== 'L5' || !receipt.seedReceipts?.length) return base;
  // PO 2026-11-29 ("Yes, 2-of-3 seeds"): the L5 combat, route-density, follower-formation and rescue clauses keep their unchanged
  // targets and pass when 2 of 3 valid seeds (1 = this receipt, 2 and 3 = seedReceipts) meet them. A seed is valid when the clause was measured.
  const extras = receipt.seedReceipts.map(extra => ({
    seed: extra.seed,
    checks: evaluateSeed({ ...extra, seedReceipts: undefined }, path),
  }));
  const voted = (check: Clause) =>
    check.id === 'L5-05' ||
    check.id === 'L5-09' ||
    (check.id === 'L5-08' && /^(non-combat follower share|calm straight-walk)/.test(check.clause));
  return base.map(check => {
    if (!voted(check)) return check;
    const rows = [
      { seed: receipt.seed, check },
      ...extras.map(extra => ({
        seed: extra.seed,
        check: extra.checks.find(other => other.id === check.id && other.clause === check.clause),
      })),
    ];
    const vote = l3SeedVerdict(
      rows.map(row => ({
        seed: row.seed,
        valid: !!row.check && row.check.status !== 'NOT CHECKED',
        pass: !row.check || row.check.status === 'NOT CHECKED' ? null : row.check.status === 'PASS',
      })),
    );
    return {
      ...check,
      status: vote.pass === undefined ? 'NOT CHECKED' : vote.pass ? 'PASS' : 'FAIL',
      value: {
        vote: `${vote.within}/${vote.measured}`,
        seeds: rows.map(row => ({ seed: row.seed, status: row.check?.status ?? 'NOT CHECKED', value: row.check?.value ?? null })),
      },
      target: `${check.target}; 3 seeds, 2 of 3 valid seeds pass (PO 2026-11-29)`,
    } as Clause;
  });
}
function evaluateSeed(receipt: NativeReceipt, path: string): Clause[] {
  const checks: Clause[] = [];
  const add = (id: string, clause: string, value: unknown, target: string, pass: boolean | undefined, evidencePath = path) => {
    checks.push({
      id,
      clause,
      level: receipt.level,
      tier: receipt.tier,
      policy: receipt.policy,
      status: pass === undefined ? 'NOT CHECKED' : pass ? 'PASS' : 'FAIL',
      value,
      target,
      receipt: evidencePath,
    });
  };
  const number = (id: string, clause: string, value: number | null | undefined, min: number, max: number) =>
    add(id, clause, value ?? null, `${min} ≤ value ≤ ${max}`, value == null ? undefined : value >= min && value <= max);
  const observation = receipt.observation,
    threat = receipt.threat;
  if (!observation?.initial || !observation.final || receipt.error) {
    add(
      'G-25',
      'native probe execution (not browser console coverage)',
      receipt.error ?? receipt.run?.outcome ?? 'missing observation',
      'complete probe receipt',
      undefined,
    );
    return checks;
  }
  const { initial, final } = observation,
    state = final.mission,
    competent = receipt.policy === 'complete';
  const phase = (key: string): PhaseReceipt | undefined => threat?.phases.find(p => p.key === key);

  const { offered, attack, distances } = evaluateSharedRows({
    receipt,
    observation: observation as RowContext['observation'],
    threat,
    initial,
    final,
    state,
    competent,
    phase,
    add,
    number,
  });
  levelRows[receipt.level as RunnerLevel]({
    receipt,
    add,
    number,
    observation: observation as RowContext['observation'],
    threat,
    initial,
    final,
    state,
    competent,
    phase,
    offered,
    attack,
    distances,
  });
  return checks;
}

/** Only these rows have all clauses covered by the current native checks at both qualities. */
export const completeNativeRows = new Map<string, { clause: string; policy: string; level?: string }[]>([
  [
    'L10-14',
    [
      'continuous physical epilogue control and final camera pullback',
      'actual cure front recovery immunity and all species fixture',
      'reviewed actual mist title credits and menu sequence',
    ].map(clause => ({ clause, policy: 'physical-epilogue' })),
  ],
  ['G-10', [{ clause: 'moving approach collection for every pickup class', policy: 'controlled-fixture', level: 'L6' }]],
  [
    'G-11',
    [
      ...Array.from({ length: 10 }, (_, i) => ({
        clause: 'duplicate pickup transactions since the last restore',
        policy: 'complete',
        level: `L${i + 1}`,
      })),
      { clause: 'pickup remains removed for 120 ticks after transaction', policy: 'controlled-fixture', level: 'L1' },
    ],
  ],
  ['G-12', [{ clause: '35-follower production eligibility and cap', policy: 'controlled-fixture', level: 'L7' }]],
  ['G-24', [{ clause: 'production enemy-bar eligibility at interaction boundaries', policy: 'controlled-fixture', level: 'L8' }]],
  [
    'G-16',
    Array.from({ length: 10 }, (_, i) => ({
      clause: 'weapons offered in the ordinary initial racks',
      policy: 'complete',
      level: `L${i + 1}`,
    })),
  ],
  [
    'G-25',
    Array.from({ length: 10 }, (_, i) => ({
      clause: 'physical WASD/mouse full-level browser console',
      policy: 'real-input-webgl2',
      level: `L${i + 1}`,
    })),
  ],
  ['L1-01', ['native mission graph completion', 'mission deadline and initial weapons'].map(clause => ({ clause, policy: 'complete' }))],
  ['L1-02', ['initial civilian entity census', 'morning infected/combat census'].map(clause => ({ clause, policy: 'complete' }))], // Exact-clause review supplies the sixty-second facing observation.
  ['L1-03', []], // Entire criterion is an objective visual sequence; exact-clause review is mandatory.
  ['L1-04', []], // Entire criterion requires an exact-clause visual comparison with PROD in both qualities.
  ['L1-06', [{ clause: 'observed front-door crossing order and departure headings', policy: 'controlled-fixture' }]],
  [
    'L1-07',
    [
      'remote idle initial five infected',
      'remote idle living infected at120s',
      'remote idle living infected at240s',
      'remote idle every additional turn follows a bite',
      'remote observer remains undisturbed',
    ].map(clause => ({ clause, policy: 'controlled-fixture' })),
  ],
  [
    'L1-08',
    [
      ...['complete', 'stationary'].flatMap(policy =>
        [
          'combat hard rule on actual player windups',
          'real player/group windups per minute',
          'minimum bounded-path reachable share within30m (path≤2.5×direct)',
        ].map(clause => ({ clause, policy })),
      ),
      ...['stationary first real player attack (phase clock)'].map(clause => ({ clause, policy: 'stationary' })),
    ],
  ],
  [
    'L1-09',
    ['production L1 tier run-speed bounds', 'equal-tier spawn share faster than4.5m/s'].map(clause => ({
      clause,
      policy: 'controlled-fixture',
    })),
  ],
  ['L1-12', []], // Exact-clause review supplies the physical alley passage and fence pixels.
  ['L1-11', []], // Exact-clause review supplies actual physical motion and same-side fence/wall proof.
  ['L1-10', []], // Exact-clause review supplies the scoped natural first-encounter same-ID warning proof.
  [
    'L1-13',
    [
      'weapon.fists hits to incapacitate native regular',
      'weapon.bat hits to incapacitate native regular',
      'ordinary first bat acquisition at garage',
    ].map(clause => ({ clause, policy: 'controlled-fixture' })),
  ],
  ['L1-15', []], // Exact-clause review supplies physical final entry and actual gate/corgi/live-AI proof.
  ['L1-14', [{ clause: 'admitted garage refuge residents', policy: 'complete' }]], // Exact-clause observation also requires emergence and actual forecourt positions.
  [
    'L2-01',
    ['calm combat and alarm/crew clocks', 'initial bench civilian identity census (seat geometry unreviewed)'].map(clause => ({
      clause,
      policy: 'controlled-fixture',
    })),
  ],
  ['L2-02', [{ clause: 'native no-axe completion (rack pixels remain open)', policy: 'controlled-fixture' }]],
  [
    'L2-03',
    ['native ride seating and timing', 'native seven-person seated roster and complete exit/control clocks'].map(clause => ({
      clause,
      policy: 'controlled-fixture',
    })),
  ],
  [
    'L2-04',
    ['arrival/exit/doors event order', 'door forcing duration', 'nearest living infected before doors open'].map(clause => ({
      clause,
      policy: 'complete',
    })),
  ],
  ['L2-05', ['prepared trapped civilian identities', 'first release after doors open'].map(clause => ({ clause, policy: 'complete' }))],
  [
    'L2-06',
    [
      { clause: 'native admitted ambush source counts and angular separation', policy: 'controlled-fixture' },
      ...['complete', 'stationary'].map(policy => ({ clause: 'maximum admitted ambush identity ledger before retry thinning', policy })),
    ],
  ],
  [
    'L2-07',
    [
      ...['complete', 'stationary'].flatMap(policy =>
        [
          'combat hard rule on actual player windups',
          'real player/group windups per minute',
          'minimum bounded-path reachable share within30m (path≤2.5×direct)',
        ].map(clause => ({ clause, policy })),
      ),
      ...['stationary first real player attack (phase clock)'].map(clause => ({ clause, policy: 'stationary' })),
    ],
  ],
  [
    'L2-09',
    ['mortal aggressive axe lesson death', 'uninterrupted protected aggressive live census at10/90s'].map(clause => ({
      clause,
      policy: 'controlled-fixture',
    })),
  ],
  [
    'L2-10',
    ['axe single/roundhouse target selection', 'axe measured roundhouse displacement'].map(clause => ({
      clause,
      policy: 'controlled-fixture',
    })),
  ],
  [
    'L2-11',
    [
      'native ordinary-route bridge-start population and route singles',
      'native axe-route bridge-start escape-area census, groups, chase share and scattered singles',
    ].map(clause => ({ clause, policy: 'controlled-fixture' })),
  ],
  ['L2-13', [{ clause: 'native visible runner-to-calm pedestrian propagation', policy: 'controlled-fixture' }]],
  [
    'L2-08',
    [
      'idle snowball live infected census',
      'idle firefighter combat and turns',
      'idle every firefighter has no story immunity after doors open',
    ].map(clause => ({ clause, policy: 'controlled-fixture' })),
  ],
  [
    'L2-12',
    ['competent bridge player attack rate', 'visible infected encountered per30m of actual bridge route'].map(clause => ({
      clause,
      policy: 'complete',
    })),
  ],
  [
    'L3-01',
    [
      { clause: 'actual handgun pickup clock', policy: 'complete' },
      ...['actual first handgun acquisition clock', 'handgun hits versus40 HP specimen'].map(clause => ({
        clause,
        policy: 'controlled-fixture',
      })),
    ],
  ], // Exact-clause review additionally supplies armory location and actual600-shot/full-HUD proof.
  ['L2-14', [{ clause: 'maximum admitted Elm cluster identities before retry thinning', policy: 'complete' }]],
  [
    'L2-15',
    [
      { clause: 'prepared checkpoint officers', policy: 'complete' },
      { clause: 'prepared checkpoint civilians', policy: 'complete' },
      { clause: 'gate close and post-close infected crossings', policy: 'controlled-fixture' },
    ],
  ],
  ['L3-05', []], // Exact-clause review covers the actual camera scale and fight framing.
  ['L3-14', [{ clause: 'actual army soldier identities', policy: 'complete' }]], // Exact-clause review supplies buses, vehicles, rest, ring and evacuation.
  ['L3-15', []], // Exact-clause review requires the actual80-infected rendered horde.
  [
    'L3-03',
    [
      ...['complete', 'stationary'].flatMap(policy =>
        [
          'combat hard rule on actual player windups',
          'real player/group windups per minute',
          'minimum bounded-path reachable share within30m (path≤2.5×direct)',
        ].map(clause => ({ clause, policy })),
      ),
      ...['stationary first real player attack (phase clock)'].map(clause => ({ clause, policy: 'stationary' })),
    ],
  ],
  [
    'L3-04',
    [
      'exact first-of fallback boundary and cause',
      'idle fallback deadline and officer identity/uniform',
      'controlled first-of fallback boundaries',
    ].map(clause => ({ clause, policy: 'controlled-fixture' })),
  ],
  ['L3-07', [{ clause: 'mortal segment1 officers land hits and player damage', policy: 'controlled-fixture' }]],
  [
    'L3-08',
    ['authored segment populations before admission/death relief', 'median live within30m by traversed segment and concurrent cap'].map(
      clause => ({ clause, policy: 'controlled-fixture' }),
    ),
  ],
  ['L3-09', [{ clause: 'native admitted sprinter fraction', policy: 'controlled-fixture' }]],
  [
    'L3-10',
    [
      'native idle pressure schedule and offscreen source band',
      'native idle pressure actual admissions per full ten-second window',
      'native pressure queued admissions stop on advance',
    ].map(clause => ({ clause, policy: 'controlled-fixture' })),
  ], // Exact-clause review must cover the remaining progress lines.
  [
    'L3-11',
    [
      { clause: 'competent player attack rate on checkpoint route', policy: 'complete' },
      ...['initial authored medkit entities by street', 'mortal newbie time below20percent HP'].map(clause => ({
        clause,
        policy: 'controlled-fixture',
      })),
    ],
  ],
  [
    'L4-01',
    [
      ...['convoy vehicle identities', 'convoy duration'].map(clause => ({ clause, policy: 'complete' })),
      ...['courier control restored after actual convoy stop', 'full passenger bus parks inside the military perimeter'].map(clause => ({
        clause,
        policy: 'controlled-fixture',
      })),
    ],
  ],
  ['L4-15', [{ clause: 'actual military-wall capsule solidity and bounded isometric camera family', policy: 'controlled-fixture' }]],
  ['L4-14', [{ clause: 'actual cellar-entry live damage and renderer scorch census', policy: 'controlled-fixture' }]],
  ['L4-18', [{ clause: 'reviewed clean living plaza and readable battle courier', policy: 'real-input-webgl2' }]],
  [
    'L4-16',
    [
      { clause: 'uninterrupted standing bar interaction with E continuously false', policy: 'controlled-fixture' },
      ...[
        'actual cellar entrant roster',
        'decoded low-pass battle audible after barring',
        'actual same-basement L5 handover',
        'reviewed visible companion in cellar',
      ].map(clause => ({ clause, policy: 'real-input-webgl2' })),
    ],
  ],
  ['L5-02', [{ clause: 'actual opening objective silence allied-fire and moving-vehicle clocks', policy: 'controlled-fixture' }]],
  ['L5-03', [{ clause: 'actual initial infected positions accepted cohorts and all street bands', policy: 'controlled-fixture' }]],
  [
    'L5-14',
    [
      { clause: 'sun intensity state multiplier at metro/end', policy: 'complete' },
      { clause: 'reviewed four exact matched L4 L5 camera pairs', policy: 'controlled-fixture' },
    ],
  ],
  ['L5-13', [{ clause: 'zero-survivor ordinary route and rescued result', policy: 'controlled-fixture' }]],
  ['L5-11', [{ clause: 'reviewed heroine colour in fog and bus hiding-place readability', policy: 'real-input-webgl2' }]],
  [
    'L5-05',
    [
      ...['complete', 'stationary'].flatMap(policy =>
        [
          'combat hard rule on actual player windups',
          'real player/group windups per minute',
          'minimum bounded-path reachable share within30m (path≤2.5×direct)',
        ].map(clause => ({ clause, policy })),
      ),
      { clause: 'stationary first real player attack (Mia-found clock)', policy: 'stationary' },
      { clause: 'competent route visible infected encounters per40m', policy: 'complete' },
    ],
  ],
  [
    'L5-01',
    [
      'authored shotgun start distance and moving approach pickup',
      'one close shotgun shell incapacitates60HP regular',
      'two close shotgun shells incapacitate300HP Alpha within0.6s',
    ].map(clause => ({ clause, policy: 'controlled-fixture' })),
  ],
  ['L5-04', [{ clause: 'living Alphas have body-clear routes after actual cellar exit', policy: 'controlled-fixture' }]],
  [
    'L6-01',
    [
      ...['initial shelter occupant identities', 'initial shelter roster full health'].map(clause => ({ clause, policy: 'complete' })),
      { clause: 'actual carried shelter identities routines and stowed guns', policy: 'controlled-fixture' },
    ],
  ],
  ['L6-06', [{ clause: 'six alternating entries and all admitted bodies on reachable tracks', policy: 'controlled-fixture' }]],
  ['L6-11', [{ clause: 'ordinary complete and evade-only rescue outcome', policy: 'controlled-fixture' }]],
  [
    'L6-12',
    [
      { clause: 'result roster accounting', policy: 'complete' },
      { clause: 'drawn and solid Northgate caption framing and exact counts', policy: 'controlled-fixture' },
    ],
  ],
  ['L6-14', [{ clause: 'measured underground contrast and brightest infected eyes matrix', policy: 'controlled-fixture' }]],
  ['L6-02', [{ clause: 'actual headlamp approach persistence head-following beam and no new weapons', policy: 'controlled-fixture' }]],
  ['L6-03', [{ clause: 'actual first breach bang clock and six shelter-floor arrivals', policy: 'controlled-fixture' }]],
  [
    'L6-04',
    [
      ...['second breach delay', 'second-wave admitted identities', 'second-wave source accesses'].map(clause => ({
        clause,
        policy: 'complete',
      })),
      { clause: 'actual second breach arrivals power and abandon condition', policy: 'controlled-fixture' },
    ],
  ],
  [
    'L4-06',
    ['first physical breach level clock', 'living infected at first breach', 'sustained plaza living minimum after +45 s'].map(clause => ({
      clause,
      policy: 'stationary',
    })),
  ],
  ['L4-08', [{ clause: 'actual Alpha admission directions and line hits', policy: 'controlled-fixture' }]],
  ['L4-03', [{ clause: 'actual MG pickup klaxon and attack start share simulation tick', policy: 'real-input-webgl2' }]],
  ['L4-02', [{ clause: 'pre-pickup reception census routines separation and reviewed calm visuals', policy: 'real-input-webgl2' }]],
  [
    'L4-04',
    ['complete', 'stationary'].flatMap(policy =>
      [
        'soldiers at turn',
        'civilian census at turn excluding soldiers',
        'actual armed civilian share at turn',
        'every war tick observed from turn through line break',
        'war living infected plus reserved slots and pending turns',
        'war living character identity census',
      ].map(clause => ({ clause, policy })),
    ),
  ],
  [
    'L4-09',
    [
      ...[
        'line1 actual beat after first turn',
        'nests actual beat after first turn',
        'armor actual beat after first turn',
        'fallback after third line break',
      ].map(clause => ({ clause, policy: 'complete' })),
      { clause: 'opening-fight has no gameplay camera takeover', policy: 'controlled-fixture' },
    ],
  ],
  [
    'L6-05',
    [
      ...['complete', 'stationary'].flatMap(policy =>
        [
          'combat hard rule on actual player windups',
          'real player/group windups per minute',
          'minimum bounded-path reachable share within30m (path≤2.5×direct)',
        ].map(clause => ({ clause, policy })),
      ),
      ...['l6.breach1', 'l6.breach2'].map(name => ({ clause: `stationary first attack after ${name}`, policy: 'stationary' })),
    ],
  ],
  [
    'L6-07',
    [
      'ordinary retreat route completion',
      'retreat player/group windups per minute',
      'actual HP lost during retreat',
      'retreat concurrent infected cap',
    ].map(clause => ({ clause, policy: 'complete' })),
  ],
  [
    'L7-01',
    [
      { clause: 'native launcher horizontal distance from night-exit checkpoint', policy: 'complete' },
      ...['physical launcher approach pickup and first rocket frame gate', 'reviewed actual launcher first-rocket captures'].map(
        clause => ({ clause, policy: 'physical-pickup' }),
      ),
    ],
  ],
  [
    'L7-05',
    [
      ...['complete', 'stationary'].flatMap(policy =>
        [
          'combat hard rule on actual player windups',
          'real player/group windups per minute',
          'minimum bounded-path reachable share within30m (path≤2.5×direct)',
        ].map(clause => ({ clause, policy })),
      ),
      { clause: 'stationary first real player attack (phase clock)', policy: 'stationary' },
      { clause: 'three road-connected arrival directions within five seconds per street fight', policy: 'direction-trace' },
    ],
  ],
  [
    'L7-08',
    [
      'initial admitted final horde census with canonical control',
      'physical rocket-cleared disc used by living carried human',
      'reviewed physical corridor strips',
    ].map(clause => ({ clause, policy: 'physical-corridor' })),
  ],
  [
    'L10-08',
    [
      'physical five-region road framing matrix',
      'production road and finale maximal zoom clamp',
      'reviewed night road verges clothing and natural ground-slam telegraph',
    ].map(clause => ({ clause, policy: 'physical-framing' })),
  ],
  [
    'L7-06',
    ['physical Harbor and Lakeshore corridor routes with current bounds sweep', 'screenshot-only wrong-turn and route-clarity review'].map(
      clause => ({ clause, policy: 'physical-routes' }),
    ),
  ],
  [
    'L7-11',
    ['continuous physical departure duration and bus displacement', 'reviewed complete cinematic visual strip'].map(clause => ({
      clause,
      policy: 'physical-departure',
    })),
  ],
  [
    'L7-12',
    ['physical rocket and horde player contrast matrix', 'reviewed ruined-city and Alpha motion frames'].map(clause => ({
      clause,
      policy: 'physical-readability',
    })),
  ],
  [
    'L7-03',
    [
      'physical rocket cadence and overlapping flight',
      'clicked empty-ground impact',
      'one physical rocket kills24-body three-metre cohort',
      'three-metre movement gap in controlled cohort',
      'reviewed night rockets blood and pointblank impact peak',
      'physical rocket first-hit detonation',
      'physical rocket catalog max-range detonation',
    ].map(clause => ({ clause, policy: 'real-input-webgl2' })),
  ],
  [
    'L7-04',
    ['actual resident and later regular admissions', 'actual resident and later Alpha admissions', 'concurrent cap'].map(clause => ({
      clause,
      policy: 'complete',
    })),
  ],
  ['L6-13', [{ clause: 'ordinary fists-only route completion', policy: 'controlled-fixture' }]],
  ['L6-10', [{ clause: 'native fixed-gate/platform marker trajectory', policy: 'controlled-fixture' }]],
  [
    'L6-08',
    [
      { clause: 'observed human follower pace versus phase group median', policy: 'complete' },
      { clause: 'all original follower settled speed and per-ID visible bars', policy: 'controlled-fixture' },
    ],
  ],
  ['L6-09', [{ clause: 'actual gates width collision endurance refusal and persistent prompt', policy: 'controlled-fixture' }]],
  [
    'L9-06',
    [
      'six authored physical routes remain driveable',
      'three physical offroad stall and reverse recoveries',
      'reviewed world arrow absence and exact durability HUD',
    ].map(clause => ({ clause, policy: 'physical-wedge' })),
  ],
  [
    'L9-09',
    [
      'actual terrain GLB shared-edge heights',
      ...['road', 'countryside', 'dry-shortcut'].map(r => `${r} physical streaming residency and continuous input`),
    ].map(clause => ({ clause, policy: 'streaming-physical' })),
  ],
  ['L9-01', [{ clause: 'physical carried start control and reviewed occupants', policy: 'real-input-webgl2' }]],
  ['L9-08', [{ clause: 'actual crossing transaction into L10', policy: 'controlled-fixture' }]],
  [
    'L9-02',
    [
      { clause: 'actual admitted route group census and driven detour clearance', policy: 'controlled-physical' },
      ...['road', 'countryside', 'dry-shortcut'].map(route => ({
        clause: `${route} actual WASD detour around every group`,
        policy: 'real-input-detour',
      })),
    ],
  ],
  [
    'L9-04',
    [
      ...['shortcut durability billing per unique contact onset', 'stopped-surround attacks deal10 damage after at least0.6s windup'].map(
        clause => ({ clause, policy: 'controlled-fixture' }),
      ),
      ...['physical matched safe route retains more durability than shortcut', 'physical route contact and attack billing'].map(clause => ({
        clause,
        policy: 'real-input-webgl2',
      })),
    ],
  ],
  [
    'L10-10',
    [
      { clause: 'actual eligible charge ticks and increments', policy: 'complete' },
      ...[
        'charge inside/outside/dead/resume boundary and pause instruction',
        'minigun rounds and heat per full-speed second',
        'minigun overheat lock',
        'minigun unlock threshold',
      ].map(clause => ({ clause, policy: 'controlled-fixture' })),
    ],
  ],
  [
    'L10-13',
    [
      { clause: 'release transaction observed prerequisites', policy: 'complete' },
      { clause: 'release predicate missing-prerequisite matrix', policy: 'controlled-fixture' },
    ],
  ],
  // PO 2026-11-08: these compound rows retain explicit visual/controlled
  // clauses. Native route observations alone cannot close them.
  [
    'L10-01',
    [
      ...['first-minute regular infected peak', 'first-minute dog peak', 'first-minute ordinary Alpha peak'].map(clause => ({
        clause,
        policy: 'complete',
      })),
      { clause: 'reviewed wreck corn farms and livestock', policy: 'real-input-webgl2' },
    ],
  ],
  [
    'L10-02',
    [
      ...['Mega first widest-frame sighting', 'distinct route sections with close Mega encounters'].map(clause => ({
        clause,
        policy: 'complete',
      })),
      { clause: 'physical gap escape and pre-finale immunity', policy: 'controlled-fixture' },
      { clause: 'Mega world bar hidden before cure installation', policy: 'controlled-fixture' },
      { clause: 'reviewed Mega health bar hidden before cure installation', policy: 'real-input-webgl2' },
    ],
  ],
  [
    'L10-03',
    [
      ...['native story route reaches credits', 'route duration near fifteen-minute target'].map(clause => ({
        clause,
        policy: 'complete',
      })),
      { clause: 'reviewed ordered place-specific story regions', policy: 'real-input-webgl2' },
    ],
  ],
  [
    'L10-04',
    [
      ...[
        'ordinary route concurrent bound',
        'infected move before first widest-frame entry',
        'longest gap between encounters on the complete route',
      ].map(clause => ({ clause, policy: 'complete' })),
      { clause: 'observed quiet stretches and authored scare cadence', policy: 'complete' },
    ],
  ],
  [
    'L10-05',
    [
      'crash-site machete is a visible, walkable one-time pickup within ~6 m of the unarmed start',
      'inventory alone does not release enemies at the crash start',
      'inventory alone does not change admissions at pickup locations',
      'five retained approach pickups and story-only objectives',
      'inventory alone cannot release enemies',
    ].map(clause => ({ clause, policy: 'controlled-fixture' })),
  ],
  [
    'L10-06',
    [
      ...[
        'native dog speed ratio',
        'actual dog hit damage/reach',
        'actual dog telegraph duration',
        'dog cooldown between hit and next windup',
      ].map(clause => ({ clause, policy: 'controlled-fixture' })),
      ...[0.5, 1.5].map(zoom => ({
        clause: `reviewed living infected dog distinct from corgi at zoom${zoom}`,
        policy: 'real-input-webgl2',
      })),
    ],
  ],
  [
    'L10-07',
    [
      { clause: 'continuous Mega maximum step', policy: 'complete' },
      { clause: 'body clearance and longer gap detours', policy: 'controlled-fixture' },
      ...['reviewed real-position pulsing red Mega dot', 'actual paired audio gains increase at closer distance'].map(clause => ({
        clause,
        policy: 'real-input-webgl2',
      })),
    ],
  ],
  [
    'L10-09',
    [
      { clause: 'safe indoor cast and exact continuity dialogue', policy: 'controlled-fixture' },
      { clause: 'reviewed hangar enclosure cast and props', policy: 'real-input-webgl2' },
      { clause: 'natural hangar handoff restores full selectable arsenal', policy: 'complete' },
      { clause: 'canister slot movement and checkpoint restoration', policy: 'controlled-fixture' },
    ],
  ],
  [
    'L10-11',
    [
      ...['hold player windups per minute', 'hold bounded-path reachable share'].map(clause => ({ clause, policy: 'complete' })),
      { clause: 'bounded final assault crowd peak', policy: 'stationary' },
      { clause: 'reinforcements continue after charging', policy: 'controlled-fixture' },
    ],
  ],
  [
    'L10-12',
    [
      { clause: 'Mega world bar shown after cure installation', policy: 'controlled-fixture' },
      { clause: 'reviewed Mega health bar shown after cure installation', policy: 'real-input-webgl2' },
    ],
  ],
  [
    'L10-15',
    [
      'cure-crash',
      'cure-residential',
      'cure-industrial',
      'cure-military',
      'cure-research-entry',
      'cure-research',
      'cure-corridor',
      'cure-complex',
      'cure-disperse-ready',
    ].flatMap(checkpoint => [
      { clause: `mortal regional checkpoint ${checkpoint} (cure/boss comparison still partial)`, policy: 'checkpoint-death-fixture' },
      { clause: `cure and boss HP/death snapshot at ${checkpoint}`, policy: 'checkpoint-death-fixture' },
    ]),
  ],
  [
    'L7-10',
    [
      { clause: 'every living roster identity boarded', policy: 'complete' },
      ...[
        'actual passenger door-entry spacing',
        'living infected remaining when boarding has finished',
        'offscreen stalled boarding recovery after20s',
      ].map(clause => ({ clause, policy: 'controlled-fixture' })),
    ],
  ],
  [
    'L8-04',
    [
      ...[
        'breach active-sim clock',
        'distinct tunnel outlets',
        'actual first packet per tunnel outlet',
        'first ordinary visible actor outlet start window',
        'actual tunnel outlet separation',
      ].map(clause => ({ clause, policy: 'complete' })),
      ...[0, 1, 2, 3].map(n => ({ clause: `tunnel${n} physical timed emergence and reviewed strip`, policy: 'physical-breach' })),
    ],
  ],
  [
    'L8-03',
    [
      { clause: 'actual calm local census and purposeful routines', policy: 'calm-population' },
      { clause: 'outside wall pursuit cannot cross or damage occupants', policy: 'calm-population' },
      { clause: 'reviewed physical calm activity clips', policy: 'real-input-calm' },
    ],
  ],
  [
    'L8-05',
    [
      'actual admitted Alphas over observed route',
      'concurrent cap',
      'unprotected local-threat victim class coverage',
      'all five same-ID species convert after actual bites',
    ].map(clause => ({ clause, policy: 'complete' })),
  ],
  [
    'L8-10',
    ['production L8 to L9 handover first frame within6s', 'actual physical departure APC identity durability and seats retained'].map(
      clause => ({ clause, policy: 'production-handover' }),
    ),
  ],
  [
    'L8-09',
    [
      { clause: 'every living native group identity seated', policy: 'complete' },
      ...[
        'actual complete passenger identity boarding and wait gate',
        'every outside waiting healthy survivor has production radar guidance',
        'actual departure APC is unarmed',
      ].map(clause => ({ clause, policy: 'boarding-sweep' })),
    ],
  ],
  [
    'L8-08',
    [
      ...['lion', 'gorilla', 'elephant', 'zebra', 'flamingo'].map(
        species => `reviewed original ${species} conversion and moving paired views`,
      ),
      'reviewed physical canopy night readability',
      'reviewed physical postbreach-canopy night readability',
    ].map(clause => ({ clause, policy: 'physical-animal' })),
  ],
  [
    'L8-07',
    ['native escape marker remains fixed at APC', 'two independent body-clear enclosure exits at2.5m width'].map(clause => ({
      clause,
      policy: 'complete',
    })),
  ],
  [
    'L8-06',
    [
      ...['complete', 'stationary'].flatMap(policy =>
        [
          'combat hard rule on actual player windups',
          'real player/group windups per minute',
          'minimum bounded-path reachable share within30m (path≤2.5×direct)',
        ].map(clause => ({ clause, policy })),
      ),
      { clause: 'stationary first real player attack (phase clock)', policy: 'stationary' },
    ],
  ],
  [
    'L7-07',
    ['corridor marker identity changes', 'every corridor HUD counter matches independent live roster census'].map(clause => ({
      clause,
      policy: 'complete',
    })),
  ],
  [
    'L8-01',
    [
      ...['new weapon pickup census', 'observed route weapon pickup transactions'].map(clause => ({ clause, policy: 'complete' })),
      { clause: 'actual carried L7 roster full health racks and selected weapon', policy: 'real-input-webgl2' },
    ],
  ],
  [
    'L8-02',
    [
      { clause: 'native calm marker and infected attack event state (HUD text requires browser)', policy: 'complete' },
      { clause: 'carried real-input 60-second opening objective and marker audit', policy: 'real-input-webgl2' },
    ],
  ],
  [
    'L9-03',
    ['road', 'countryside', 'dry-shortcut'].map(route => ({
      clause: `${route} full driving camera visibility`,
      policy: 'real-input-webgl2',
    })),
  ],
  ['L9-05', [{ clause: 'physical zero-HP speed smoke and continued driving', policy: 'controlled-physical' }]],
  [
    'L9-07',
    [
      ...['canonical', 'zero'].map(mode => ({ clause: `${mode} crash once and wreck objective ordering`, policy: 'controlled-fixture' })),
      { clause: 'physical full and zero whole-body crash and objective ordering', policy: 'controlled-physical' },
    ],
  ],
  [
    'L7-02',
    ['selectable story weapons after native launcher pickup', 'actual L6 carried identities full-health formation and arsenal'].map(
      clause => ({ clause, policy: 'complete' }),
    ),
  ],
]);
