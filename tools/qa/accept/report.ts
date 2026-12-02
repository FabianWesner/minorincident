import { policyForRow } from '../acceptance/levels/reportPolicy';
import { atomicJson, reportRoot } from './output';
import { existsSync, readFileSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { createHash } from 'node:crypto';
import type { RunnerLevel } from '../../sim-runner/levels';
import { checkKindOrder, deriveCheckKinds, type CheckKind } from './check-kinds';
import { completeNativeRows, evaluate, type Clause, type Verdict } from './evaluate';
import { provenance, type NativeReceipt } from './probe';
import type { FixtureReceipt } from './fixtures';
import { latestRelevantCommit, loadReviews, reviewFreshness, validateReviewDirectory, type ReviewDecision } from './reviews';

type BaselineRow = { id: string; level: string; status: Verdict; value: string; evidence: string[]; method: string };
interface SourceRow {
  id: string;
  level: string;
  expected: string;
  check: string;
  baseline: BaselineRow;
}
export interface AcceptanceRow {
  id: string;
  status: Verdict;
  currentStatus: Verdict;
  value: string;
  receipt: string[];
  automatedComplete: boolean;
  expected: string;
  checks: Clause[];
  historical: BaselineRow;
  remaining: string;
  /** Lane routing for NOT CHECKED rows; at least one kind is always named. */
  checkKinds?: CheckKind[];
  review?: { tag: 'O' | 'P'; instruction: string; clause?: string };
  reviewDecision?: ReviewDecision & { freshness: 'FRESH' | 'STALE'; latestRelevantCommit: string };
  performanceRemeasurement?: {
    id: string;
    scopedVerdict: string;
    wholeRowVerdict: string;
    value: string;
    remaining: string;
    sourceRevision: string;
    receipt: string;
    freshness: 'CURRENT' | 'STALE';
    measuredSourceHash: string;
    criteriaSha256: string;
  };
}
export interface LevelAcceptance {
  version: 2;
  level: RunnerLevel;
  sourceHash: string;
  observerHash: string;
  generatedAt: string;
  fixtureHash?: string;
  checkpointHash?: string;
  policies: { tier: string; policy: string; outcome: string | null; error: string | null; receipt: string }[];
  globals: AcceptanceRow[];
  rows: AcceptanceRow[];
}
export function sourceRows(): SourceRow[] {
  const baseline = JSON.parse(readFileSync('docs/reports/batch51-qa/criteria.json', 'utf8')) as { rows: BaselineRow[] };
  const rows: SourceRow[] = [];
  for (const line of readFileSync('docs/qa/level-acceptance.md', 'utf8').split('\n')) {
    const cells = line.split('|').map(cell => cell.trim()),
      id = cells[1];
    if (!/^(?:G-\d{2}|L\d+-\d{2})$/.test(id ?? '')) continue;
    const fallback = policyForRow(id).historical;
    const old =
      baseline.rows.find(row => row.id === id) ??
      (id === 'G-28' || id === 'G-29'
        ? {
            id,
            level: 'global',
            status: 'NOT CHECKED' as const,
            value: 'New PO 2026-11-19 difficulty criterion; no historical qualification.',
            evidence: [],
            method: 'Measure the difficulty criterion on current source.',
          }
        : fallback?.match.test(id)
          ? { id, ...fallback.value }
          : /^G-2[89]$/.test(id)
            ? {
                id,
                level: 'global',
                status: 'NOT CHECKED' as const,
                value: 'New PO 2026-11-19 difficulty criterion; no historical qualification.',
                evidence: [],
                method: 'Measure the complete difficulty criterion on current source; retain unmeasured clauses as not checked.',
              }
            : undefined);
    if (!old) throw new Error(`Missing historical criterion: ${id}`);
    rows.push({ id, level: old.level, expected: cells[id.startsWith('G-') ? 2 : 3], check: cells.at(-2)!, baseline: old });
  }
  if (rows.length !== 180 || new Set(rows.map(row => row.id)).size !== 180)
    throw new Error('Acceptance source inventory changed; reconcile all IDs');
  return rows;
}
const subjectiveReview: Record<string, string> = {};
function concise(value: unknown): string {
  const rendered = typeof value === 'string' ? value : JSON.stringify(value);
  return rendered.length > 400 ? `${rendered.slice(0, 400)}… (full values in JSON)` : rendered;
}
const remainingChecks: Record<string, string> = {
  'G-05': 'Quiet-window renderer/sim/heap budget matrix at each peak; current native receipts qualify only infected counts.',
  'G-08':
    'Compare HUD arrow, distance and ring with each real destination; distinguish fixed-gate handoffs and Mega intro from player-following markers.',
  'G-10':
    'Run the16-cell moving-input pickup fixture at both qualities, including the authored L6 headlamp, and retain native route distance checks.',
  'G-11':
    'Inspect survivor-only pickup rings; revisit collected locations to qualify no respawn beyond the native duplicate/removal probes.',
  'G-12': 'Render and inspect all35 following health bars simultaneously; production eligibility/cap is measured, pixels remain open.',
  'G-13':
    'Fix measured individual pace failures; measure exact player waiting with one follower>10m behind (current waiting value is only an upper bound).',
  'G-19':
    'Inspect no corgi HP bar, geometry/hull clearance and inside-door/shutter placement; native target/damage/health samples are measured.',
  'G-20': 'Trigger final-objective completion during ongoing action in every level; qualify five-second invulnerable run-out on each edge.',
  'G-21':
    'Requalify cited snapshot mismatches after owning lanes fix them; native cases already exercise naturally reached later checkpoints and restore locations.',
  'G-22':
    'Fix cited no-contact/late attack cohorts; add bounded paths and validate every announced threat against its actual announcement clock.',
  'G-24':
    'Render eligibility transitions for Alpha and all infected zoo species; current fixture qualifies production eligibility, not world-space bar pixels.',
  'G-25':
    'Complete physical WASD/mouse playthroughs at both qualities for all10 levels; native completion is not browser console qualification.',
};
/** The manual review a row still needs: objective (O) review text, PO (P) judgement, and the exact clause a review must match. */
function reviewInstruction(source: SourceRow) {
  const objectiveReviews: Record<string, string> = { 'G-11': source.expected, 'G-12': source.expected, 'G-24': source.expected };
  const scopedReviews: Record<string, string | null> = {
    'G-13': null,
    'G-15': null,
    'G-27':
      'For each level, judge whether it looks stunning and list any boring, harmless or babysitting moments. Glitches remain objective defects to list separately.',
  };
  const policy = policyForRow(source.id);
  const objectiveValue = policy.objectiveReviews[source.id];
  const objectiveReview = objectiveValue === true ? source.expected : (objectiveValue ?? objectiveReviews[source.id]);
  const scoped = { ...scopedReviews, ...policy.scopedReviews };
  const review =
    objectiveReview ??
    (source.id in scoped
      ? scoped[source.id] === true
        ? source.expected
        : scoped[source.id]
      : /\bP\b/.test(source.check) || source.id === 'G-27' || policy.forceSubjective.includes(source.id)
        ? (policy.subjectiveReview[source.id] ?? subjectiveReview[source.id] ?? source.expected.replaceAll('**', ''))
        : null);
  const reviewClause = objectiveReview || policy.expectedClause.includes(source.id) ? source.expected : undefined;
  return { objectiveReview, review, reviewClause };
}

export function rowResult(source: SourceRow, checks: Clause[]): AcceptanceRow {
  const { objectiveReview, review, reviewClause } = reviewInstruction(source);
  const failed = checks.filter(check => check.status === 'FAIL');
  const required = completeNativeRows.get(source.id);
  const satisfies = (requirement: { clause: string; policy: string; level?: string }, tier: string) =>
    checks.some(
      check =>
        check.tier === tier &&
        check.policy === requirement.policy &&
        (!requirement.level || check.level === requirement.level) &&
        check.clause === requirement.clause &&
        check.status === 'PASS',
    );
  const unmet = (required ?? []).filter(requirement => !['low', 'high'].every(tier => satisfies(requirement, tier)));
  const complete = !!required && unmet.length === 0 && checks.every(check => check.status !== 'FAIL');
  const decision = loadReviews(source.id);
  // Display review provenance on plain numeric rows too. The existing native
  // completion and exact-criterion gates below still determine qualification.
  const reviewCheck = decision;
  const freshness = reviewCheck ? reviewFreshness(reviewCheck, source.level) : undefined;
  const matchingReview = reviewClause ? reviewCheck?.clauses.find(clause => clause.clause === reviewClause) : undefined;
  const allReviewPass =
    !reviewClause ||
    (!!reviewCheck && !!matchingReview && freshness === 'FRESH' && reviewCheck.status === 'PASS' && matchingReview.verdict === 'PASS');
  const reviewFailed =
    !!reviewCheck &&
    freshness === 'FRESH' &&
    (reviewCheck.status === 'FAIL' || reviewCheck.clauses.some(clause => clause.verdict === 'FAIL'));
  // Fresh-only verdicts: every status is backed by a measurement on the current
  // source. Inherited PASS/FAIL from an older batch is no longer displayed as a
  // verdict; a previously failing row closes only through fresh evidence.
  const currentStatus: Verdict = failed.length || reviewFailed ? 'FAIL' : complete && allReviewPass ? 'PASS' : 'NOT CHECKED';
  const status = currentStatus;
  const display = failed.length ? failed : checks;
  const measurement = display
    .map(check => `${check.tier}/${check.policy} ${check.clause}: ${concise(check.value)} (target ${check.target}; ${check.status})`)
    .join('; ');
  // Only a review taken on the current source counts as evidence; a stale
  // decision stays recorded in the row JSON and the reviews directory.
  const reviewed =
    reviewCheck && freshness === 'FRESH'
      ? `Manual review ${reviewCheck.status} (${reviewCheck.reviewer}): ${reviewCheck.clauses.map(clause => clause.note ?? clause.clause).join('; ')}`
      : '';
  const remaining = complete
    ? 'All implemented row clauses measured at both qualities; prior PO findings still need PO closure.'
    : (policyForRow(source.id).remainingChecks[source.id] ?? remainingChecks[source.id] ?? source.baseline.method);
  const finalRemaining =
    !failed.length && /^(?:Fix|Requalify .*after .*fix)/i.test(remaining)
      ? `Finish the unmeasured clauses of the source criterion; current measured clauses have no fresh FAIL. Required: ${source.expected}`
      : remaining;
  const reviewTag = review ? (objectiveReview ? ('O' as const) : ('P' as const)) : undefined;
  const reviewEntry =
    review && reviewTag ? { tag: reviewTag, instruction: review, ...(reviewClause ? { clause: reviewClause } : {}) } : undefined;
  const checkKinds =
    status === 'NOT CHECKED'
      ? deriveCheckKinds({
          id: source.id,
          check: source.check,
          remaining: finalRemaining,
          review: reviewEntry,
          unmet: unmet.map(({ clause, policy }) => ({ clause, policy })),
        })
      : undefined;
  return {
    id: source.id,
    status,
    currentStatus,
    value: [measurement, reviewed].filter(Boolean).join(' '),
    automatedComplete: complete,
    receipt: [
      ...new Set([
        ...checks.map(check => check.receipt),
        ...(reviewCheck && freshness === 'FRESH' ? reviewCheck.evidence.map(evidence => evidence.file) : []),
      ]),
    ],
    expected: source.expected,
    checks,
    historical: source.baseline,
    remaining: finalRemaining,
    ...(checkKinds ? { checkKinds } : {}),
    ...(reviewEntry ? { review: reviewEntry } : {}),
    ...(reviewCheck && freshness
      ? { reviewDecision: { ...reviewCheck, freshness, latestRelevantCommit: latestRelevantCommit(source.level) } }
      : {}),
  };
}
export function buildLevelReport(
  level: RunnerLevel,
  receipts: { path: string; receipt: NativeReceipt }[],
  fixtures: { path: string; receipt: FixtureReceipt }[] = [],
  checkpointHash?: string,
): LevelAcceptance {
  if (!receipts.length) throw new Error(`No current receipts for ${level}`);
  const fixtureGroup = (path: string) => (path.endsWith('-browser.json') ? 2 : path.endsWith('-checkpoints.json') ? 1 : 0);
  fixtures = [...fixtures].sort(
    (a, b) =>
      fixtureGroup(a.path) - fixtureGroup(b.path) ||
      (a.receipt.tier === b.receipt.tier ? a.path.localeCompare(b.path) : a.receipt.tier === 'low' ? -1 : 1),
  );
  const identity = receipts[0].receipt;
  if (
    receipts.some(
      item =>
        item.receipt.level !== level ||
        item.receipt.sourceHash !== identity.sourceHash ||
        item.receipt.observerHash !== identity.observerHash,
    )
  )
    throw new Error('Mixed native receipt provenance');
  const sources = sourceRows(),
    checks = [
      ...receipts.flatMap(item => evaluate(item.receipt, item.path)),
      ...fixtures.flatMap(item => item.receipt.checks.map(check => ({ ...check, level: item.receipt.level }))),
    ];
  const build = (source: SourceRow) =>
    rowResult(
      source,
      checks.filter(check => check.id === source.id),
    );
  return {
    version: 2,
    level,
    sourceHash: identity.sourceHash,
    observerHash: identity.observerHash,
    fixtureHash: (fixtures.find(item => item.path.endsWith('-fixtures.json')) ?? fixtures[0])?.receipt.fixtureHash,
    checkpointHash,
    generatedAt: new Date().toISOString(),
    policies: [
      ...receipts.map(item => ({
        tier: item.receipt.tier,
        policy: item.receipt.policy,
        outcome: item.receipt.run?.outcome ?? null,
        error: item.receipt.error,
        receipt: item.path,
      })),
      ...fixtures.map(item => ({
        tier: item.receipt.tier,
        policy: item.path.endsWith('-browser.json')
          ? (item.receipt.checks.find(check => check.id === 'G-25')?.policy ?? 'real-input-browser')
          : item.path.endsWith('-checkpoints.json')
            ? 'checkpoint-death-control'
            : 'controlled-fixtures',
        outcome: item.receipt.errors.length
          ? 'fixture-error'
          : item.path.endsWith('-browser.json') && item.receipt.checks.some(check => check.status !== 'PASS')
            ? 'incomplete'
            : 'complete',
        error: item.receipt.errors.length ? item.receipt.errors.join('; ') : null,
        receipt: item.path,
      })),
    ],
    globals: sources.filter(source => source.level === 'global').map(build),
    rows: sources.filter(source => source.level === level).map(build),
  };
}
const clean = (value: string) => value.replaceAll('|', '\\|').replaceAll('\n', ' ');
const countStatuses = (rows: AcceptanceRow[]) =>
  rows.reduce<Record<string, number>>((result, row) => {
    result[row.status] = (result[row.status] ?? 0) + 1;
    return result;
  }, {});

/** perf2 measured this exact game-source hash, retained by its merge e851b81cd.
 * These scoped receipts never qualify a whole compound row or erase prior FAILs.
 * A remeasurement of older source is not cited as current evidence. */
export function attachPerformanceRemeasurements(rows: AcceptanceRow[], sourceHash: string): AcceptanceRow[] {
  const path = 'docs/reports/fix51-perf2/criteria.json';
  const data = readFileSync(path);
  const measuredSourceHash = '710a965e75362a3a634730b032b1d68d1f840cb9dd52f4d6fd039fa9dfeb0a23';
  if (sourceHash !== measuredSourceHash) return rows;
  const criteria = JSON.parse(data.toString()) as {
    rows: Omit<NonNullable<AcceptanceRow['performanceRemeasurement']>, 'freshness' | 'measuredSourceHash' | 'criteriaSha256'>[];
  };
  return rows.map(row => {
    const measurement = criteria.rows.find(item => item.id === row.id);
    if (!measurement) return row;
    return {
      ...row,
      value: `fix51-perf2 scoped ${measurement.scopedVerdict} (CURRENT): ${measurement.value} Whole row ${row.currentStatus}. ${row.value}`,
      receipt: [...new Set([...row.receipt, path, measurement.receipt])],
      remaining: `${measurement.remaining} ${row.remaining}`,
      performanceRemeasurement: {
        ...measurement,
        freshness: 'CURRENT',
        measuredSourceHash,
        criteriaSha256: createHash('sha256').update(data).digest('hex'),
      },
    };
  });
}

/** Merge only reports from the same game/observer; keep historical findings attributed. */
const machineClause = (check: Clause) => check.status !== 'NOT CHECKED' && !check.receipt.endsWith('-browser.json');
/** A row the native/fixture/checkpoint receipts measure. */
export const isMachineRow = (row: AcceptanceRow): boolean => row.checks.some(machineClause);
/** FAIL when any measured machine clause fails, PASS when all measured machine clauses pass. */
export const machineVerdict = (row: AcceptanceRow): Verdict =>
  row.checks.filter(machineClause).some(check => check.status === 'FAIL') ? 'FAIL' : 'PASS';
/** Status sheet tables: all rows, and machine rows with their machine verdict, grouped per level. */
const table = (rows: AcceptanceRow[]) =>
  '| ID | Status | Measured value / gap | Receipt | Remaining / PO review |\n|---|---|---|---|---|\n' +
  rows
    .map(
      row =>
        `| ${row.id} | ${row.status} | ${clean(row.value)} | ${row.receipt.map(path => `[JSON](../../${path})`).join(', ') || '—'} | ${row.checkKinds?.length ? `[${row.checkKinds.join(', ')}] ` : ''}${clean(row.remaining)}${row.review ? ` ${row.review.tag}: ${clean(row.review.instruction)}` : ''} |`,
    )
    .join('\n');
const levelOf = (row: AcceptanceRow) => (row.id.startsWith('G-') ? 'global' : row.id.split('-')[0]);
const grouped = (rows: AcceptanceRow[], render: (rows: AcceptanceRow[]) => string) =>
  ['global', ...Array.from({ length: 10 }, (_, i) => `L${i + 1}`)]
    .map(level => [level, rows.filter(row => levelOf(row) === level)] as const)
    .filter(([, rows]) => rows.length)
    .map(([level, rows]) => `### ${level}\n\n${render(rows)}\n`);
const machineTable = (rows: AcceptanceRow[]) =>
  '| ID | Machine verdict | Row status | Measured value / gap | Receipt |\n|---|---|---|---|---|\n' +
  rows
    .map(
      row =>
        `| ${row.id} | ${machineVerdict(row)} | ${row.status} | ${clean(row.value)} | ${row.receipt.map(path => `[JSON](../../${path})`).join(', ') || '—'} |`,
    )
    .join('\n');

/** The report root README: run instructions, coverage counts and the open rows. */
function writeReadme(
  reports: LevelAcceptance[],
  allRows: AcceptanceRow[],
  sources: SourceRow[],
  counts: Record<string, number>,
  measured: AcceptanceRow[],
  failures: AcceptanceRow[],
): void {
  const nativeRuns = reports.reduce(
    (n, report) => n + report.policies.filter(policy => policy.policy === 'complete' || policy.policy === 'stationary').length,
    0,
  );
  const controls = reports.reduce(
    (n, report) => n + report.policies.filter(policy => policy.receipt.endsWith('-checkpoints.json')).length,
    0,
  );
  const checkpointCases = reports.reduce((n, report) => n + (report.globals.find(row => row.id === 'G-21')?.checks.length ?? 0), 0);
  const browserRuns = reports.reduce(
    (n, report) => n + report.policies.filter(policy => policy.receipt.endsWith('-browser.json')).length,
    0,
  );
  const freshPasses = allRows.filter(row => row.currentStatus === 'PASS').map(row => row.id);
  const summary =
    `# Acceptance automation\n\n**NO-GO; incomplete acceptance coverage.** ${measured.length}/${sources.length} rows have current measured clauses; ${failures.length} have fresh FAILs. Status totals: ${Object.entries(
      counts,
    )
      .map(([key, value]) => `${key}: ${value}`)
      .join(
        ', ',
      )}. Passing a subset never closes a compound row.\n\n## Run\n\nRun \`npm run qa:accept -- --level L1\` (L1–L10), or \`--level all\`. The default includes low/high native completion and stationary observations, controlled mechanics and edge cases, checkpoint deaths with an uninstrumented control, and headless physical WASD/mouse WebGL2 playthroughs. Global clauses are evaluated before each level's clauses. \`--skip-browser\` runs only native stages and preserves matching prior browser receipts; missing physical coverage remains open. \`--reuse\` requires matching source and stage hashes. \`--tier low|high\` and \`--policy complete|stationary\` narrow a diagnostic run and cannot alone qualify both qualities. Reports update atomically. Exit 1 means a failing machine row, a threat flag or a policy error; review rows (browser/PO checklist) do not change the exit code. With low tier and complete policy the run also writes the threat view to threat/ (one native run feeds both).\n\nThe command writes the level JSON, [global.json](global.json) and [acceptance tracker](../../qa/acceptance-status.md). Each row retains the unchanged absolute target, every clause's value/status, source and observer hashes, receipt paths, historical finding, and next check.\n\n## Scope and evidence\n\nCurrent receipts include ${nativeRuns} observed native routes, ${controls} uninstrumented control routes, ${checkpointCases} individual checkpoint deaths, and ${browserRuns} physical browser runs. Each physical receipt states its backend, tier, completion, console errors and ordinary-input coverage. Browser completion metadata is kept under [receipts](receipts); raw screenshots and profiles are deleted. The full desktop backend matrix and separate quiet performance results are summarized in [fix51-r4](../fix51-r4/README.md); phone/zoom/visual coverage remains open.\n\nFresh complete-row passes: ${freshPasses.join(', ') || 'none'}. Rows previously marked FAIL stay open until their failing clauses pass on current source; rows previously marked PASS keep only the measurements listed, not the old verdict. G-16 requires all20 level/quality starts with the exact PO 2026-11-19 s190 sets, including unarmed L10; a 19/20 matrix cannot pass.\n\n\`npx tsx tools/qa/acceptance/check-doc.ts\` (gate step \`acceptance-doc\`) keeps the doc rows and \`tools/qa/acceptance/targets.ts\` aligned.\n\nNo performance timings are collected. G-01 through G-05 timing clauses require the orchestrator quiet window; G-05 native population is only a count clause. Native checks cannot qualify rendered bars, shadows, silhouettes, camera framing, audio audibility or route clarity. L2 no-axe completion is measured independently of the rack visibility review. L6 fists-only mortal attempts that time out remain inconclusive. L3 pending population slots are reported separately from live concurrent entities. L10 regional peak bounds allow one Mega and do not certify species/group composition.\n\nCheckpoint cases deliberately dirty live racks, gates, pickup membership and follower health before mortal death. L1/L4 world-preserving retries and L8 expose snapshot mismatches; locations restore correctly. These controlled mismatches are scoped evidence, not a claim that an ordinary input run loses its arsenal. L10 cases additionally perturb cure ownership and boss HP/death before retry. Stationary policies are labelled survival-protected and cannot establish mortal difficulty; L9's no-fire policy continues driving.\n\n## Reports\n\n| Level | Report | Policies |\n|---|---|---|\n` +
    reports
      .map(
        report =>
          `| ${report.level} | [${report.level}.json](${report.level}.json) | ${report.policies.map(policy => `[${policy.tier}/${policy.policy}](${policy.receipt.replace(`${reportRoot}/`, '')})`).join(', ')} |`,
      )
      .join('\n') +
    '\n\n## Open items\n\nEvery remaining row and next check is listed here. P preserves the exact PO-review scene/behavior; quantitative clauses in those rows remain automated work.\n\n| ID | Status | Current clauses | Remaining / PO review |\n|---|---|---|---|\n' +
    allRows
      .filter(row => row.currentStatus !== 'PASS')
      .map(
        row =>
          `| ${row.id} | ${row.status} | ${row.checks.length} | ${clean(row.remaining)}${row.review ? ` ${row.review.tag}: ${clean(row.review.instruction)}` : ''} |`,
      )
      .join('\n') +
    '\n';
  writeFileSync(join(reportRoot, 'README.md'), summary);
}
export function writeIndexes(identity: {
  sourceHash: string;
  observerHash: string;
  revision?: string;
  fixtureHash?: string;
  checkpointHash?: string;
}): void {
  validateReviewDirectory();
  const reports = Array.from({ length: 10 }, (_, i) => join(reportRoot, `L${i + 1}.json`))
    .filter(existsSync)
    .map(path => JSON.parse(readFileSync(path, 'utf8')) as LevelAcceptance)
    .filter(
      report =>
        report.version === 2 &&
        report.sourceHash === provenance(identity.revision, report.level).sourceHash &&
        report.observerHash === identity.observerHash &&
        report.fixtureHash === identity.fixtureHash &&
        report.checkpointHash === identity.checkpointHash,
    );
  const sources = sourceRows(),
    globals = attachPerformanceRemeasurements(
      sources
        .filter(source => source.level === 'global')
        .map(source =>
          rowResult(
            source,
            reports.flatMap(report => report.globals.find(row => row.id === source.id)?.checks ?? []),
          ),
        ),
      identity.sourceHash,
    );
  atomicJson(join(reportRoot, 'global.json'), {
    ...identity,
    generatedAt: new Date().toISOString(),
    levels: reports.map(report => report.level),
    rows: globals,
  });
  const allRows = sources.map(source =>
    source.level === 'global'
      ? globals.find(row => row.id === source.id)!
      : (reports.find(report => report.level === source.level)?.rows.find(row => row.id === source.id) ?? rowResult(source, [])),
  );
  // Every NOT CHECKED row must name its lane kind; deriveCheckKinds guarantees
  // this, and the assertion keeps the tracker's routing contract honest.
  const kindless = allRows.filter(row => row.status === 'NOT CHECKED' && !row.checkKinds?.length);
  if (kindless.length) throw new Error(`NOT CHECKED rows without a check kind: ${kindless.map(row => row.id).join(', ')}`);
  const counts = countStatuses(allRows),
    measured = allRows.filter(row => row.checks.some(check => check.status !== 'NOT CHECKED')),
    failures = allRows.filter(row => row.currentStatus === 'FAIL');
  const kindCounts = checkKindOrder
    .map(kind => `${kind}: ${allRows.filter(row => row.status === 'NOT CHECKED' && row.checkKinds?.includes(kind)).length}`)
    .join(', ');
  const top = `# Acceptance status — main ${(identity.revision ?? 'current').slice(0, 8)}\n\n**NO-GO.** NOT CHECKED is not a pass. Targets remain unchanged in [level-acceptance.md](level-acceptance.md). Every status below comes from fresh native receipts on this source; browser, timing and review clauses remain open. Each NOT CHECKED row names its check kind (browser-visual, browser-input, perf-quiet-window, PO) for lane routing.\n\nMachine reports: [acceptance](../reports/acceptance/README.md) (regenerate with \`npm run qa:accept -- --level all --skip-browser\`; receipts stay local). Historical observations: [batch51](../reports/batch51-qa/criteria.json).\n\nReachable %: one measurement, the minimum bounded-path share (infected within 30 m whose nav path is at most 2.5x the straight line), in the evaluator and the threat view alike (orchestrator decision 2026-12-01). The threat view's passive windows gate on it (qa:threat / threat/ of a qa:accept run); its failures are listed in docs/process/cleanup-program.md (known failures).\n\nStatus counts: ${Object.entries(
    counts,
  )
    .map(([key, value]) => `${key}: ${value}`)
    .join(
      ', ',
    )}. Current clause measurements cover ${measured.length}/${sources.length} rows; ${failures.length} have fresh failing clauses. NOT CHECKED kinds: ${kindCounts}.\n\n`;
  // Machine rows carry at least one measured native/fixture/checkpoint clause: their machine verdict is the gate.
  // Review rows have only browser, timing or PO clauses left: they are the browser/PO checklist, not a gate.
  const machine = allRows.filter(isMachineRow),
    review = allRows.filter(row => !isMachineRow(row));
  const machineFails = machine.filter(row => machineVerdict(row) === 'FAIL').map(row => row.id);
  atomicJson(join(reportRoot, 'machine.json'), {
    ...identity,
    generatedAt: new Date().toISOString(),
    verdict: machineFails.length ? 'FAIL' : 'PASS',
    rows: machine.map(row => ({ id: row.id, verdict: machineVerdict(row), status: row.status })),
    failing: machineFails,
    reviewRows: review.map(row => ({ id: row.id, kinds: row.checkKinds ?? [] })),
  });
  const sections = [
    `## Machine rows (gate)\n\n${machine.length} rows with native measurements; machine verdict FAIL: ${machineFails.join(', ') || 'none'}. The row status also counts open browser/review clauses.\n`,
    ...grouped(machine, machineTable),
    `## Review rows (browser / PO checklist)\n\n${review.length} rows without a native measurement; each names its check kind.\n`,
    ...grouped(review, table),
  ];
  const reviewQueue = ['global', ...Array.from({ length: 10 }, (_, i) => `L${i + 1}`)]
    .map(level => {
      const queued = allRows.filter(
        row =>
          (level === 'global' ? row.id.startsWith('G-') : row.id.startsWith(`${level}-`)) &&
          !!row.review?.clause &&
          row.automatedComplete &&
          row.currentStatus === 'NOT CHECKED',
      );
      return `### ${level}\n\n${queued.length ? queued.map(row => `- **${row.id}:** ${clean(row.expected)}`).join('\n') : 'No rows currently have all automated clauses passing with only the review clause outstanding.'}`;
    })
    .join('\n\n');
  writeFileSync(
    process.env.QA_ACCEPT_ROOT ? join(reportRoot, 'acceptance-status.md') : 'docs/qa/acceptance-status.md',
    top +
      sections.join('\n') +
      `\n\n## Review queue\n\nRows listed here have passing measured automated clauses and need only their manual review clause. A recorded decision stays open until it is re-reviewed against current level/render source.\n\n${reviewQueue}\n`,
  );
  writeReadme(reports, allRows, sources, counts, measured, failures);
}
