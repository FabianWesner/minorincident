import { l3 as l3Data } from '../../src/levels/L3/data';
import { wreckGroundFailures } from '../../tools/scenelab/session';
// Shared gate tools: browser/runner admission is used by every lane and gate. If it breaks, the Mac overloads
// (WindowServer kills, see docs/process/lessons-learned.md) or remote runs lose their caches.
import { execFile, execFileSync, spawnSync } from 'node:child_process';
import { createHash } from 'node:crypto';
import {
  chmodSync,
  copyFileSync,
  existsSync,
  mkdirSync,
  mkdtempSync,
  readFileSync,
  readdirSync,
  rmSync,
  symlinkSync,
  utimesSync,
  writeFileSync,
} from 'node:fs';
import { tmpdir } from 'node:os';
import { join, resolve } from 'node:path';
import { promisify } from 'node:util';
import { afterEach, expect, test } from 'vitest';
import { backoffAdmission, classifyQuietProcesses } from '../../tools/browser-pool/host';
import {
  evidenceIsArchivedOrMatches,
  loadReviews,
  reviewFreshness,
  reviewSourceDigest,
  validateReview,
  type ReviewDecision,
} from '../../tools/qa/accept/reviews';
import { armyLineVerdict } from '../../tools/qa/acceptance/levels/L3/armyLine';
import { seedVoteVerdict } from '../../tools/qa/acceptance/targetPolicy';
import { followerPaceVerdict } from '../../tools/qa/threat/followerPace';
import { measureFollowerPace } from '../../tools/qa/accept/followerPace';
import { evaluateCohort } from '../../tools/qa/accept/cohort';
import { waveFlags } from '../../tools/qa/threat/waves';
import { evaluateRate } from '../../tools/qa/accept/rateVerdict';
import { evaluateSharedRows } from '../../tools/qa/accept/sharedRows';
import { focusedCriteria } from '../../tools/qa/threat/criteria';
import type { LevelReceipt } from '../../tools/qa/threat-audit';

const exec = promisify(execFile),
  dirs: string[] = [];
afterEach(() => {
  for (const dir of dirs.splice(0)) rmSync(dir, { recursive: true, force: true });
});

test.skipIf(process.platform !== 'darwin')(
  'e2e-lock legacy fallback (E2E_LEGACY=1): units are reserved across concurrent jobs, never exceed two GPU browsers, and invalid reservations are refused',
  async () => {
    const dir = mkdtempSync(`${tmpdir()}/mi-capacity-test-`);
    dirs.push(dir);
    writeFileSync(`${dir}/python3`, '#!/bin/sh\ncase "$1" in *mac-gpu-guard.py) exit 0;; esac\nexec /usr/bin/python3 "$@"\n');
    chmodSync(`${dir}/python3`, 0o755);
    const script = resolve('tools/e2e-lock.sh'),
      log = `${dir}/events`;
    const env = {
      ...process.env,
      E2E_LEGACY: '1',
      PATH: `${dir}:${process.env.PATH}`,
      MI_E2E_LOCK_HELD: '',
      MI_E2E_UNITS_HELD: '',
      E2E_LOCK: `${dir}/lock`,
      E2E_SLOTS: '3',
      E2E_UNITS: '1',
    };
    const code = String.raw`const fs=require('fs');const units=Number(process.env.MI_E2E_UNITS_HELD);fs.appendFileSync(process.argv[1],JSON.stringify({units})+'\n');setTimeout(()=>fs.appendFileSync(process.argv[1],JSON.stringify({units:-units})+'\n'),150)`;
    const completed = await Promise.allSettled(
      [2, 1, 2, 1, 1, 2].map(units =>
        exec('sh', [script, process.execPath, '-e', code, log], { env: { ...env, E2E_UNITS: String(units) }, timeout: 15_000 }),
      ),
    );
    for (const run of completed) expect(run.status, run.status === 'rejected' ? String(run.reason) : undefined).toBe('fulfilled');
    let active = 0,
      peak = 0;
    for (const { units } of readFileSync(log, 'utf8')
      .trim()
      .split('\n')
      .map(line => JSON.parse(line) as { units: number })) {
      active += units;
      peak = Math.max(peak, active);
      expect(active).toBeLessThanOrEqual(2);
    }
    expect(peak).toBe(2);
    expect(active).toBe(0);
    await expect(exec('sh', [script, 'playwright', '--workers=3'], { env: { ...env, E2E_UNITS: '' } })).rejects.toMatchObject({ code: 2 });
    await expect(exec('sh', [script, 'true'], { env: { ...env, E2E_UNITS: '0' } })).rejects.toMatchObject({ code: 2 });
    expect((await exec('sh', [script, 'sh', script, 'printf', 'nested'], { env })).stdout).toBe('nested');
  },
  30_000,
);

test('acceptance and threat use the same shared row verdicts for G-13, G-22, and attack-rate floors', () => {
  expect(evaluateRate(2, 2)).toEqual({ value: 2, pass: true });
  expect(evaluateRate(1.99, 2)).toEqual({ value: 1.99, pass: false });
  const cohort = { spawned: 3, firstAttackSeconds: 21, observedSeconds: 25 };
  expect(evaluateCohort(cohort).flags).toEqual(waveFlags(cohort));
  expect(evaluateCohort(cohort).attackPass).toBe(false);
  const phases = [{
    key: 'step/corridor', followerMedian: 2.2,
    followerSpeeds: [{ id: 60, samples: 12, median: 2 }, { id: 61, samples: 12, median: 1.8 }, { id: 99, samples: 12, median: 3 }],
  }];
  const collectCourse = (id: unknown, clause: unknown, _value: unknown, _target: unknown, pass: unknown) => acceptanceClauses.push({ id: id as string, clause: clause as string, pass: pass as boolean | undefined });
  const acceptanceClauses: { id: string; clause: string; pass: boolean | undefined }[] = [];
  evaluateSharedRows({
    course: { add: collectCourse, number: () => {} },
    receipt: { level: 'L1' },
    observation: {
      peakAlive: 0, markers: [], markerChanges: [], pickups: [], duplicatePickups: [],
      corgi: { ids: [99], samples: 1, minimumHealthFraction: 1, targeted: 0, hit: 0 }, runOut: null,
      initial: { racks: { LEFT: [], RIGHT: [] } }, final: { mission: {} },
    },
    threat: { phases, waves: [], followerWait: { escortTicks: 10, stationaryFarTicks: 0, upperBoundPercent: 0, arenaWaitTicks: 0, followers: [] } },
    initial: { racks: { LEFT: [], RIGHT: [] } }, final: { mission: {} }, state: {}, competent: true,
    phase: () => undefined,
    add: (id: string, clause: string, _value: unknown, _target: string, pass: boolean | undefined) =>
      acceptanceClauses.push({ id, clause, pass }),
    number: () => {},
  } as unknown as Parameters<typeof evaluateSharedRows>[0]);
  const overLimit: { id: string; clause: string; pass: boolean | undefined }[] = [];
  evaluateSharedRows({
    course: { add: (id: string, clause: string, _value: unknown, _target: unknown, pass: boolean | undefined) => overLimit.push({ id, clause, pass }), number: () => {} },
    receipt: { level: 'L1' },
    observation: {
      peakAlive: 0, markers: [], markerChanges: [], pickups: [], duplicatePickups: [],
      corgi: { ids: [99], samples: 1, minimumHealthFraction: 1, targeted: 0, hit: 0 }, runOut: null,
      initial: { racks: { LEFT: [], RIGHT: [] } }, final: { mission: {} },
    },
    threat: { phases, waves: [], followerWait: { escortTicks: 10, stationaryFarTicks: 5, upperBoundPercent: 50, arenaWaitTicks: 0, followers: [] } },
    initial: { racks: { LEFT: [], RIGHT: [] } }, final: { mission: {} }, state: {}, competent: true,
    phase: () => undefined,
    add: (id: string, clause: string, _value: unknown, _target: string, pass: boolean | undefined) =>
      overLimit.push({ id, clause, pass }),
    number: () => {},
  } as unknown as Parameters<typeof evaluateSharedRows>[0]);
  expect(overLimit.find(row => row.clause.includes('upper bound'))?.pass, 'a bound above the limit is inconclusive, not a failure').toBeUndefined();
  const acceptancePace = acceptanceClauses.find(row => row.id === 'G-13' && row.clause.includes('each observed follower'));
  const threatPace = followerPaceVerdict([1, 2, 3].map(n => ({ seed: n, valid: true, companions: [99], phases })), { humanGroup: true });
  expect(acceptancePace?.pass).toBe(threatPace.pass);
  expect(acceptanceClauses.find(row => row.clause.includes('upper bound'))?.pass).toBe(true);
  expect(threatPace.rows.find(row => row.id === 99)?.pass).toBe(true);
});

test('browser pool admission backs off under WindowServer pressure, keeps a one-context floor, recovers only after three cool samples', () => {
  let state = { limit: 4, coolSamples: 0 };
  expect(
    [61, 80, 90, 120].map(cpu => {
      state = backoffAdmission(state, 4, cpu);
      return state.limit;
    }),
  ).toEqual([3, 2, 1, 1]);
  state = { limit: 2, coolSamples: 0 };
  expect(
    [15, 15, 40, 15, 15, 15].map(cpu => {
      state = backoffAdmission(state, 4, cpu);
      return state.limit;
    }),
  ).toEqual([2, 2, 2, 2, 2, 3]);
  for (const cpu of [NaN, Infinity, -1])
    expect(backoffAdmission({ limit: 4, coolSamples: 2 }, 4, cpu)).toEqual({ limit: 1, coolSamples: 0 });
  // The pool and legacy quiet-run share this real ps classifier. Older idle
  // fixtures cannot block forever; active/new work and foreign Chrome still do.
  const now = 100_000_000,
    session = now - 20 * 60_000;
  const classified = classifyQuietProcesses(
    [
      '1 0 05:00:00 0.0 node /tmp/fixture/npx vitest list --json=/tmp/list.json',
      '2 0 05:00:00 1.0 node node_modules/.bin/vitest run tests/engine',
      '3 0 05:00 0.0 node node_modules/.bin/vitest run tests/engine',
      '4 0 15:00 0.0 node node_modules/.bin/vitest run tests/engine',
      '5 0 05:00 2.0 /Applications/Google Chrome.app/Contents/MacOS/Google Chrome --headless',
      '6 5 05:00 2.0 node node_modules/.bin/vitest run',
      '7 0 05:00 0.0 /bin/sh -c "node node_modules/.bin/vitest run"',
      '8 0 00:20 1.0 /usr/bin/node node_modules/typescript/bin/tsc --noEmit',
      '9 0 00:20 99.0 node tools/qa/census.ts',
      '10 0 00:20 0.0 npm exec vitest run',
      '11 0 1-05:00:00 0.0 node /tmp/fixture/npx vitest list',
      '12 0 10:00 0.0 node /tmp/fixture/npx vitest list',
      '13 0 00:20 99.0 node --import tsx tools/qa/acceptance/levels/L8/contact-runner.ts',
      '14 5 00:20 99.0 node --import tsx tools/qa/owned-probe.ts',
      '15 0 00:20 0.0 node --import tsx tools/qa/queued-browser.ts',
    ].join('\n'),
    new Set([5]),
    session,
    now,
  );
  expect(classified.busy.map(p => p.pid)).toEqual([2, 3, 4, 8, 9, 10, 12, 13]);
  expect(classified.ignoredIdle.map(p => p.pid)).toEqual([1, 11]);
  const review = JSON.parse(readFileSync('docs/qa/reviews/L5-11.json', 'utf8')) as ReviewDecision;
  expect(['PASS', 'FAIL', 'P']).toContain(validateReview(review, 'L5-11').status);
  // The live review's verdict changes with each sweep; the remaining checks use a PASS copy of its shape.
  review.status = 'PASS';
  for (const clause of review.clauses) clause.verdict = 'PASS';
  // Remote runners get a synced copy without .git: the freshness checks need a real HEAD, so they run only where git works.
  let currentCommit = '';
  try {
    currentCommit = execFileSync('git', ['rev-parse', 'HEAD'], { encoding: 'utf8', stdio: ['ignore', 'pipe', 'ignore'] }).trim();
  } catch {
    /* no git repo on the runner */
  }
  if (currentCommit) {
    const sourceDigest = reviewSourceDigest('L1');
    const reviewed: ReviewDecision = { ...review, row: 'L1-01', commit: currentCommit, sourceDigest };
    expect(reviewFreshness(reviewed, 'L1')).toBe('FRESH');
    // Without an explicit reviewed digest, freshness falls back to the saved commit; a dirty source tree can be stale.
    expect(reviewFreshness({ ...reviewed, sourceDigest: undefined }, 'L1')).toBe(
      reviewSourceDigest('L1', currentCommit) === sourceDigest ? 'FRESH' : 'STALE',
    );
    expect(reviewFreshness({ ...reviewed, sourceDigest: '1'.repeat(64) }, 'L1')).toBe('STALE');
    expect(reviewFreshness({ ...reviewed, sourceDigest: undefined, commit: 'f'.repeat(40) }, 'L1')).toBe('STALE');
  }
  const missingHash = structuredClone(review);
  missingHash.evidence[0].sha256 = '';
  expect(() => validateReview(missingHash)).toThrow(/evidence/);
  const unknownRow = structuredClone(review);
  unknownRow.row = 'L99-99';
  expect(() => validateReview(unknownRow)).toThrow(/row/);
  const failedClause = structuredClone(review);
  failedClause.clauses[0].verdict = 'FAIL';
  expect(() => validateReview(failedClause)).toThrow(/failing clause/);
  expect(loadReviews('G-11')?.evidence.every(item => item.sha256.length === 64 && item.what.trim().length > 0)).toBe(true);
  const evidenceDir = mkdtempSync(join(tmpdir(), 'mi-review-evidence-'));
  dirs.push(evidenceDir);
  const evidenceFile = join(evidenceDir, 'capture.png'),
    bytes = Buffer.from('reviewed capture');
  const digest = createHash('sha256').update(bytes).digest('hex');
  expect(evidenceIsArchivedOrMatches(evidenceFile, digest)).toBe(true);
  expect(evidenceIsArchivedOrMatches(evidenceFile, '')).toBe(false);
  writeFileSync(evidenceFile, bytes);
  expect(evidenceIsArchivedOrMatches(evidenceFile, digest)).toBe(true);
  writeFileSync(evidenceFile, 'changed capture');
  expect(evidenceIsArchivedOrMatches(evidenceFile, digest)).toBe(false);
  // L3-06 army line (PO 2026-12-08): mean of ten complete runs, with at least eight valid runs.
  const seeds = (...army: (number | null)[]) => army.map((n, i) => ({ seed: i + 1, valid: n !== null, army: n }));
  for (const [label, army, pass] of [
    ['one high result does not lift the mean', [3, 0, 0, 0, 0, 0, 0, 0, 0, 0], false],
    ['ten at target pass', [2, 2, 2, 2, 2, 2, 2, 2, 2, 2], true],
    ['seven valid are not checked', [4, 4, 4, 4, 4, 4, 4, null, null, null], undefined],
    ['eight valid at target pass', [2, 2, 2, 2, 2, 2, 2, 2, null, null], true],
    ['all survive', [4, 4, 2, 2, 2, 2, 2, 2, 2, 2], true],
  ] as const)
    expect(armyLineVerdict(seeds(...army)).pass, label).toBe(pass);
  for (const [votes, expected] of [
    [[true, false, true], true],
    [[true, false, false], false],
    [[true, null, null], undefined],
    [[true, false, null], false],
  ] as const)
    expect(seedVoteVerdict(votes.map((pass, i) => ({ seed: i + 1, valid: true, pass }))).pass).toBe(expected);
  expect(seedVoteVerdict([{ seed: 1, valid: true, pass: true }, { seed: 3, valid: true, pass: false }]).pass).toBe(false);
  expect(
    seedVoteVerdict([
      { seed: 1, valid: true, pass: true },
      { seed: 1, valid: true, pass: false },
      { seed: 2, valid: true, pass: true },
    ]).measured,
  ).toBe(2);
  // G-13/L7-09: vote per follower and phase over seeds 1–3.
  const seed = (n: number, slow: number[] = [], valid = true) => ({
    seed: n,
    valid,
    companions: [],
    phases: [
      {
        key: 'step/corridor',
        followerMedian: 4,
        followerSpeeds: [60, 63, 64].map(id => ({ id, samples: 12, median: slow.includes(id) ? 3.76 : 4 })),
      },
    ],
  });
  const one = seed(1, [60]),
    two = seed(2),
    three = seed(3);
  expect(followerPaceVerdict([one, two, three]).pass).toBe(true);
  expect(followerPaceVerdict([one, seed(2, [60]), three]).flags).toEqual(['step/corridor:SLOW_FOLLOWER:60']);
  expect(followerPaceVerdict([one, seed(2, [63]), three]).pass).toBe(true); // different people cannot combine
  const otherPhase = seed(2, [60]);
  otherPhase.phases[0].key = 'step/boarding';
  expect(followerPaceVerdict([one, otherPhase, three]).flags).toEqual([]); // different phases cannot combine
  expect(followerPaceVerdict([one, seed(2, [60], false), three]).pass).toBe(true);
  expect(followerPaceVerdict([one, seed(2, [], false), seed(3, [], false)]).pass).toBeUndefined();
  two.phases[0].followerSpeeds[0].samples = 9;
  three.phases[0].followerSpeeds = [];
  const missing = followerPaceVerdict([one, two, three], { required: { phase: 'step/corridor', members: 3 } });
  expect(missing.flags).toContain('step/corridor:FOLLOWER_PACE_UNOBSERVED:2/3');
  expect(missing.rows.find(row => row.id === 60)?.measured).toBe(1);
  const boundary = [seed(1), seed(2), seed(3)];
  boundary.forEach(row => {
    row.phases[0].followerSpeeds[0].median = 3.8;
  });
  expect(followerPaceVerdict(boundary).pass).toBe(true);
  expect(followerPaceVerdict([one, one, three]).pass).toBeUndefined(); // a duplicate cannot vote twice
  // Both acceptance and threat use the same human-group pace measurement. The corgi is evaluated as its own row.
  const companionSeed = (n: number) => ({
    seed: n,
    valid: true,
    companions: [99],
    phases: [{ key: 'step/corridor', followerMedian: 2.2, followerSpeeds: [
      { id: 60, samples: 12, median: 2 },
      { id: 61, samples: 12, median: 1.8 },
      { id: 99, samples: 12, median: 3 },
    ] }],
  });
  const humanGroupMedian = 1.9;
  const acceptancePace = [measureFollowerPace(2, humanGroupMedian), measureFollowerPace(1.8, humanGroupMedian)];
  const threatPace = followerPaceVerdict([1, 2, 3].map(companionSeed), { humanGroup: true });
  expect(acceptancePace.map(row => row.pass)).toEqual([true, false]);
  expect(threatPace.rows.find(row => row.id === 61)?.seeds[0].ratio).toBe(acceptancePace[1].ratio);
  expect(threatPace.rows.find(row => row.id === 99)?.pass).toBe(true);
  const l3 = (army: (number | null)[]) =>
    ({
      level: 'L3',
      observation: { phases: [], waves: [], l3Squad: { initial: 4, army: army[0], losses: [{ id: 30, cause: 'bite', tick: 1 }] } },
      passiveObservation: { phases: [], waves: [] },
      l3Army: armyLineVerdict(seeds(...army)),
    }) as unknown as LevelReceipt;
  expect(focusedCriteria([l3([4, 2, 2, 2, 2, 2, 2, 2, 2, 2])]).find(r => r.id === 'L3-06 squad counts/losses')?.verdict).toBe('PASS');
  expect(focusedCriteria([l3([3, 0, 0, 0, 0, 0, 0, 0, 0, 0])]).find(r => r.id === 'L3-06 squad counts/losses')?.verdict).toBe('FAIL');
  const seeded = l3([3, 0, 0, 0, 0, 0, 0, 0, 0, 0]);
  seeded.l3Army!.seeds.forEach((row, i) => {
    row.attacksPerMinute = [41, 5, 6][i];
  }); // PO 2026-11-19 ceiling is 40/min
  seeded.l3SurvivalSeeds = [1, 2, 3].map(seed => ({
    seed,
    valid: true,
    s1: { completed: true, officerHits: 1, damage: seed === 1 ? 100 : 11 },
    density: { near30: seed === 1 ? [2, 1, 3] : [1, 2, 3], maxConcurrent: l3Data.density.caps, cap: l3Data.density.caps },
  }));
  const seededRows = focusedCriteria([seeded]);
  for (const id of ['L3-07 squad hits and player damage', 'L3-08 segment density and concurrent cap', 'L3-11 native competent rate']) {
    const row = seededRows.find(row => row.id === id)!;
    expect(row.verdict, id).toBe('PASS');
    expect(row.passive, `${id} is measured by mortal complete routes`).toBe('—');
    expect(row.skilled, id).toContain('2/3');
  }
  expect(seededRows.find(row => row.id === 'L3-11 native competent rate')!.skilled).toContain('s2:5.00/min');
});

// Exercise the real runner with a tiny catalog subprocess; no browser is launched.
function gateFixture() {
  const root = mkdtempSync(join(tmpdir(), 'mi-gate-runner-'));
  dirs.push(root);
  for (const dir of ['tools/scenelab', 'specs/scenes/catalog']) mkdirSync(join(root, dir), { recursive: true });
  writeFileSync(join(root, 'tools/scenelab/catalog.ts'), '// fixture catalog');
  writeFileSync(
    join(root, 'package.json'),
    JSON.stringify({
      scripts: {
        'qa:vehicle-motion': 'node -e "process.exit(Number(process.env.VEHICLE_CONTACT_EXIT || 0))"',
        'qa:vehicle-campaign-motion': 'node -e "process.exit(Number(process.env.VEHICLE_CAMPAIGN_EXIT || 0))"',
      },
    }),
  );
  for (const scene of ['alpha', 'beta', 'gamma', 'delta']) writeFileSync(join(root, `specs/scenes/catalog/${scene}.json`), '{}');
  const select = (scenes: string[], backends = scenes.map(() => 'webgl2'), known = {}) =>
    writeFileSync(
      join(root, 'specs/scenes/gate-list.json'),
      JSON.stringify({ rows: scenes.map((scene, i) => ({ scene, backend: backends[i], tier: 'high', zoom: null })), known }),
    );
  select(['alpha', 'beta']);
  writeFileSync(join(root, 'tools/e2e-lock.sh'), '#!/bin/sh\nexec node tools/child.mjs "$@"\n');
  writeFileSync(
    join(root, 'tools/child.mjs'),
    `
import { appendFileSync, mkdirSync, writeFileSync } from 'node:fs';
const args = process.argv.slice(2), flag = name => args[args.lastIndexOf('--' + name) + 1];
appendFileSync('calls.log', flag('backend') + '\\n');
const mode = process.env.CHILD_BEHAVIOR;
if (mode === 'startup') process.exit(2);
if (mode === 'timeout') process.exit(124);
if (mode === 'signal') process.kill(process.pid, 'SIGTERM');
const out = flag('out'); mkdirSync(out, { recursive: true });
let rows = flag('only').split(',').map(name => ({ name, pass: mode !== 'known' && flag('backend') !== process.env.FAIL_BACKEND, failed: ['fixture'] }));
if (mode === 'incomplete') rows = rows.slice(0, 1);
if (mode === 'wrong-types') rows = rows.map(row => ({ ...row, pass: 'false' }));
writeFileSync(out + '/index.json', mode === 'malformed' ? '{' : JSON.stringify({ rows }));
process.exit(mode === 'bad-exit' ? 2 : rows.some(r => !r.pass) ? 1 : 0);
`,
  );
  const git = (...args: string[]) =>
    execFileSync(
      'git',
      ['-c', 'user.name=Gate fixture', '-c', 'user.email=gate@example.invalid', '-c', 'core.hooksPath=/dev/null', ...args],
      { cwd: root, encoding: 'utf8' },
    );
  git('init', '-q');
  git('add', '.');
  git('commit', '-qm', 'fixture');
  const run = (args: string[] = [], env: Record<string, string> = {}, mode = 'gate') =>
    spawnSync(
      process.execPath,
      [
        '--import',
        resolve('node_modules/tsx/dist/loader.mjs'),
        process.env.MI_GATE_RUNNER ?? resolve('tools/scenelab/gate-run.ts'),
        mode,
        '--out',
        'output',
        ...args,
      ],
      { cwd: root, env: { ...process.env, ...env }, encoding: 'utf8', timeout: 10_000 },
    );
  const calls = () => (existsSync(join(root, 'calls.log')) ? readFileSync(join(root, 'calls.log'), 'utf8').trim().split('\n').length : 0);
  return { root, run, git, select, calls };
}

test('scene gate resume requires identical rows, revision and backend identities', () => {
  expect(
    wreckGroundFailures([
      { id: 'float', gapCm: 8.01 },
      { id: 'sink', gapCm: -10.01 },
      { id: 'missing', gapCm: null },
      { id: 'invalid', gapCm: NaN },
      { id: 'edge-float', gapCm: 8 },
      { id: 'edge-sink', gapCm: -10 },
      { id: 'ok', gapCm: 0 },
    ]),
  ).toEqual(['float', 'sink', 'missing', 'invalid']);
  const f = gateFixture();
  expect(f.run().status, 'first run').toBe(0);
  expect(f.run(['--resume']).status, 'identical resume').toBe(0);
  expect(f.calls()).toBe(1);
  f.git('commit', '--allow-empty', '-qm', 'new revision');
  expect(f.run(['--resume']).status, 'changed revision').toBe(0);
  expect(f.calls(), 'new revision cannot reuse old passing state').toBe(2);
  f.select(['gamma', 'delta']);
  expect(f.run(['--resume']).status, 'same count, different rows').toBe(0);
  expect(f.calls()).toBe(3);
  writeFileSync(join(f.root, 'specs/scenes/catalog/gamma.json'), '{"changed":true}');
  expect(f.run(['--resume']).status, 'changed scene config').toBe(0);
  expect(f.calls()).toBe(4);
  f.select(['alpha', 'alpha'], ['webgpu', 'webgl2']);
  expect(f.run([], { FAIL_BACKEND: 'webgpu' }).status, 'same name on different backends cannot mask a failure').toBe(1);
  expect(f.run(['--backend', 'webgl2'], { FAIL_BACKEND: 'webgpu' }).status, 'explicit WebGL2 selection respects manual WebGPU policy').toBe(
    0,
  );
});

test('scene gate rejects bad child results, invalid arguments and empty selections', () => {
  {
    const f = gateFixture();
    for (const mode of ['startup', 'timeout', 'signal', 'bad-exit', 'malformed', 'incomplete', 'wrong-types']) {
      const dir = join(f.root, 'output/webgl2-high-1');
      mkdirSync(dir, { recursive: true });
      writeFileSync(
        join(dir, 'index.json'),
        JSON.stringify({ rows: ['alpha@high', 'beta@high'].map(name => ({ name, pass: true, failed: [] })) }),
      );
      expect(f.run([], { CHILD_BEHAVIOR: mode }).status, mode).not.toBe(0);
    }
    expect(f.run().status, 'fresh complete successful child').toBe(0);
    expect(f.run([], { VEHICLE_CONTACT_EXIT: '1' }).status, 'vehicle-contact failure fails the complete gate').toBe(1);
    expect(f.run([], { VEHICLE_CAMPAIGN_EXIT: '1' }).status, 'native vehicle campaign failure fails the complete gate').toBe(1);
    expect(
      f.run(['--filter', 'alpha'], { VEHICLE_CONTACT_EXIT: '1' }).status,
      'filtered catalog diagnostics do not run unrelated vehicle contacts',
    ).toBe(0);
    f.select(['alpha', 'beta'], undefined, { 'alpha@high': 'fixture', 'beta@high': 'fixture' });
    expect(f.run([], { CHILD_BEHAVIOR: 'known' }).status, 'fresh complete failures all explicitly triaged').toBe(0);
  }
  {
    const f = gateFixture();
    for (const args of [
      ['--batch', 'NaN'],
      ['--batch', 'Infinity'],
      ['--batch', '0'],
      ['--batch', '-1'],
      ['--batch', '1.5'],
      ['--shard', '0/2'],
      ['--shard', '3/2'],
      ['--shard', '1/0'],
      ['--shard', '1/NaN'],
      ['--shard', '2/2'],
      ['--backend', 'other'],
    ])
      expect(f.run(args).status, args.join(' ')).not.toBe(0);
    expect(f.run([], {}, 'other').status, 'unknown mode').not.toBe(0);
    expect(f.calls(), 'invalid input must not launch work').toBe(0);
    expect(f.run(['--batch', '1', '--shard', '1/2']).status, 'valid shard').toBe(0);
    f.select([]);
    expect(f.run().status, 'empty selection').not.toBe(0);
    // Catalog selection must also survive a piped list larger than one OS buffer.
    const output = execFileSync(
      process.execPath,
      ['--import', resolve('node_modules/tsx/dist/loader.mjs'), resolve('tools/scenelab/catalog.ts'), '--matrix', '--list'],
      { encoding: 'utf8', maxBuffer: 1 << 26 },
    );
    expect(Buffer.byteLength(output)).toBeGreaterThan(65_536);
    expect(output.endsWith('\n')).toBe(true);
    const rows = output.trimEnd().split('\n');
    expect(rows.every(row => /@(?:high|low)(?:-z[\d.]+)?$/.test(row))).toBe(true);
    // The final authored scene must survive the subprocess's immediate exit.
    expect(rows).toContain('world-fill-l9-road@low-z0.5');
  }
});

function buildCacheFixture() {
  const root = mkdtempSync(join(tmpdir(), 'mi-build-cache-'));
  dirs.push(root);
  for (const dir of ['tools/qa', 'node_modules/.bin', 'dist']) mkdirSync(join(root, dir), { recursive: true });
  copyFileSync(process.env.MI_CACHE_WRAPPER ?? 'tools/build-cached.sh', join(root, 'tools/build-cached.sh'));
  for (const file of ['cache-lock.py', 'prune-build-cache.py', 'cache-publish.sh'])
    copyFileSync(`tools/qa/${file}`, join(root, `tools/qa/${file}`));
  writeFileSync(join(root, '.gitignore'), 'node_modules/\ndist/\ncache/\ncustom-dist/\nbuilds.log\n');
  writeFileSync(join(root, 'package-lock.json'), '{}');
  writeFileSync(
    join(root, 'node_modules/.bin/vite'),
    `#!/bin/sh
out=dist
while [ "$#" -gt 0 ]; do
  if [ "$1" = --outDir ]; then shift; out=$1; fi
  shift
done
mkdir -p "$out"
printf fresh > "$out/index.html"
printf asset > "$out/asset.js"
printf build\\n >> builds.log
`,
  );
  chmodSync(join(root, 'node_modules/.bin/vite'), 0o755);
  execFileSync('git', ['init', '-q'], { cwd: root });
  execFileSync('git', ['add', '.'], { cwd: root });
  execFileSync(
    'git',
    [
      '-c',
      'user.name=Cache fixture',
      '-c',
      'user.email=cache@example.invalid',
      '-c',
      'core.hooksPath=/dev/null',
      'commit',
      '-qm',
      'fixture',
    ],
    { cwd: root },
  );
  const run = (...args: string[]) =>
    execFileSync('sh', ['tools/build-cached.sh', ...args], {
      cwd: root,
      env: { ...process.env, MI_CACHE_LOCK_HELD: '', MI_BUILD_CACHE: 'on', MI_WORKTREE_CACHE: join(root, 'cache'), VITE_QA_HOOKS: '1' },
      encoding: 'utf8',
      timeout: 10_000,
    });
  return { root, run };
}

test('build-cache honors custom output arguments on repeated clean invocations', () => {
  const f = buildCacheFixture();
  writeFileSync(join(f.root, 'dist/index.html'), 'stale default');
  f.run('--outDir', 'custom-dist');
  expect(readFileSync(join(f.root, 'dist/index.html'), 'utf8')).toBe('stale default');
  rmSync(join(f.root, 'custom-dist'), { recursive: true });
  f.run('--outDir', 'custom-dist');
  expect(existsSync(join(f.root, 'custom-dist/index.html')), 'cache hit must still honor requested output').toBe(true);
  expect(readFileSync(join(f.root, 'custom-dist/index.html'), 'utf8')).toBe('fresh');
  expect(readFileSync(join(f.root, 'dist/index.html'), 'utf8')).toBe('stale default');
});

test('build-cache publication never leaves an interrupted copy looking complete', async () => {
  const f = buildCacheFixture();
  f.run();
  const entry = readdirSync(join(f.root, 'cache/dist')).find(name => !name.startsWith('.'))!;
  rmSync(join(f.root, 'cache/dist', entry, '.complete'), { force: true });
  rmSync(join(f.root, 'cache/dist', entry, 'asset.js'));
  expect(f.run(), 'preexisting partial cache must rebuild').not.toContain('Reused production dist');
  expect(existsSync(join(f.root, 'dist/asset.js'))).toBe(true);
  const root = mkdtempSync(join(tmpdir(), 'mi-cache-publish-'));
  dirs.push(root);
  const source = join(root, 'source'),
    cache = join(root, 'cache'),
    bin = join(root, 'bin');
  mkdirSync(source);
  mkdirSync(bin);
  writeFileSync(join(source, 'index.html'), 'complete artifact');
  const legacy = join(root, 'legacy-cache');
  mkdirSync(legacy);
  writeFileSync(join(legacy, 'index.html'), 'half copied');
  expect(existsSync(legacy)).toBe(true); // old directory-exists cache test treated this incomplete copy as a hit
  writeFileSync(join(bin, 'cp'), '#!/bin/sh\nmkdir -p "$3"\nprintf partial > "$3/index.html"\nexit 1\n');
  chmodSync(join(bin, 'cp'), 0o755);
  await expect(
    exec('sh', ['tools/qa/cache-publish.sh', source, cache], { env: { ...process.env, PATH: `${bin}:${process.env.PATH}` } }),
  ).rejects.toBeTruthy();
  expect(existsSync(cache)).toBe(false); // interrupted copy never becomes a cache hit (N15)
  expect(readdirSync(root).some(name => name.startsWith('.cache.tmp.'))).toBe(false);
  const result = await exec('sh', ['tools/qa/cache-publish.sh', source, cache]);
  expect(result.stderr).toBe('');
  expect(readFileSync(join(cache, 'index.html'), 'utf8')).toBe('complete artifact');
  expect(existsSync(join(cache, '.complete'))).toBe(true);
}, 15_000);

test('remote runner cache GC removes inactive caches while keeping the current cache and live jobs', () => {
  const root = mkdtempSync(join(tmpdir(), 'mi-cache-gc-'));
  dirs.push(root);
  const ws = join(root, 'ws'),
    jobs = join(root, 'jobs'),
    proc = join(root, 'proc');
  const current = join(ws, 'current'),
    stale = join(ws, 'stale'),
    active = join(ws, 'active'),
    liveJob = join(jobs, 'active-456');
  const age = new Date(Date.now() - 3 * 3600_000);
  for (const dir of [current, stale, active, join(jobs, 'stale-123'), liveJob, join(proc, '42')]) {
    mkdirSync(dir, { recursive: true });
    utimesSync(dir, age, age);
  }
  symlinkSync(liveJob, join(proc, '42', 'cwd'));
  const source = readFileSync('tools/remote/run.sh', 'utf8');
  const assignment = source
    .split('\n')
    .find(line => line.startsWith('GC='))!
    .replaceAll('/srv/mi/ws', ws)
    .replaceAll('/srv/mi/jobs', jobs)
    .replaceAll('/proc/', `${proc}/`);
  const quote = source.split('\n').find(line => line.startsWith('sq()'))!;
  const stat = process.platform === 'darwin' ? 'stat() { shift 2; command stat -f %m "$@"; }\n' : '';
  const shell = `${stat}df() { printf 'Filesystem blocks used available capacity mount\\nfixture 30000000 1000000 29000000 4%% /\\n'; }\n${quote}\nCACHE=$1\n${assignment}\neval "$GC"`;
  execFileSync('sh', ['-c', shell, 'sh', current]);
  expect(existsSync(stale)).toBe(false);
  for (const kept of [current, active, liveJob]) expect(existsSync(kept), kept).toBe(true);
});
