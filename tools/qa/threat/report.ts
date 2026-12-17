import { isLevelId } from '../../../src/sim/level/levelRegistry';
import type { AuditReceipt } from '../threat-audit';
import { threatSteps } from './phases';
import { combatTargets, extraThreatWindows, kitingTargets, globalTargets } from '../acceptance/targets';
import { measureFollowerPaceGroup } from '../accept/followerPace';
import { evaluateRate } from '../accept/rateVerdict';
import { focusedCriteria } from './criteria';
import type { RunnerLevel } from '../../sim-runner/levels';
import { followerWaitFlags } from '../accept/census';
import { levelQa, levelQaPackages, followerPaceChecks } from '../acceptance/levels/registry';

const n = (value: number | null) => (value === null ? '—' : value.toFixed(2));
const escape = (text: string) => text.replaceAll('|', '\\|').replaceAll('\n', ' ');
export function renderReport(audit: AuditReceipt, baseline = false): string {
  let text = `# Threat calibration\n\nRuntime main: \`${audit.mainRevision}\`; harness base: \`${audit.revision}\`. Runtime source matches main: **${audit.sourceMatchesMain}**. Skilled routes are native completion runs; the ten-run acceptance measurements use high-tier seeds 1–10 and are reported under both tier labels, with a separate disposable kiting probe; L5/L7 follower pace additionally uses unchanged native seeds 2–3. Passive observations use **low** population set before mission preparation. L10 uses ordinary bot combat on the roadblock approach, then suppresses attacks after cure installation for its stationary hold; its bike recovery plans around large corpses. During a marked combat phase (including L5’s opening street encounter and L10’s regional street fights before the cure), at the first nearby pressing horde of at least three infected once one of its chasers has stayed alive within 10 m of the courier for a full second (a group shot down before it reaches her is not a kiting encounter; orchestrator rule 2026-12-17), the kiting policy walks away, aims back and fires the selected weapon continuously for a 20-second encounter sample, then ends that disposable probe. The native completion receipt and state hash come from the uninterrupted skilled route. Kiting receipts retain attack starts and separately count landed infected attacks with positive damage while the courier physically moves after the final physics commit; missed and interrupted windups and courier shots cannot satisfy the hit floor. Set MI_THREAT_KITING_STYLE=circles for the constant circular movement policy; the default is retreat kiting. The floor is **${kitingTargets.landedHitsPerMinute} landed hits/minute while moving**; rows distinguish short samples. At most ${audit.workers} simulation workers across independent levels or extra follower seeds; ${n(audit.seconds)} seconds, budget 600 seconds. Result: **${audit.flags.length} acceptance fail flags**.\n\n`;
  text += baseline ? '[Raw baseline receipts](baseline.json). ' : '[Raw audit receipts](audit.json). ';
  if (audit.passivity)
    text += `Independent runs without the observer produced identical final native state hashes for **${audit.passivity.levels}/${audit.passivity.levels} levels** (${n(audit.passivity.seconds)} seconds); ${baseline ? '[passivity proof](passivity.json)' : 'see `passivity.json`'}. `;
  text = text.trimEnd() + '\n\n';
  text +=
    '## Measurement contract\n\nEvery active mission step is measured, including simultaneous objectives and instant completions; controller phases have separate rows. These overlapping views must not be summed. L1 combat starts in controller `spread`, after the instantaneous escape milestone. L2 ambush combat starts in controller `collapse`, after the doors open; the earlier door-forcing objective is retained without a combat tag. Duration is actual active fixed ticks (cinematics/results excluded). Spawn counts count successful spawns and civilian conversions, with a fresh generation for each reused pool record; “at start” is the first-tick living population. Observed/path/contact counts are unique generations seen during that phase. Contact means ever within 2.5 m of the moving player. Attacks and first-attack times count targeted attack telegraphs (including interrupted windups), physical civilian grabs and synchronous escort strikes. Support roars, screams and revives are excluded; resolved hits are never counted again. Player and following-party targets have separate counters.\n\n';
  text +=
    'Path queries use an independent copy of the native infected AI grid, with identical walls, mask, live blockers and radius rules; the Mega uses its native pursuit grid. Live resumable searches are never advanced by the audit. Queries run every two simulated seconds and on phase changes. All active living infected count in the denominator, including hidden/pending arrivals; pending admission is unreachable until admitted. The L8 `step/escape` row omits infected inside an authored animal pen only while both pen gates are closed; the simultaneous controller-phase row and every other level retain the full census. Contact requires visible admission. A threat phase fails if >30% remain unreachable for >20 seconds across consecutive samples. Evidence records positions and the player position at that time. Later recovery does not erase a flag. The table also gives the last measured reachable/alive snapshot.\n\n';
  text +=
    `Followers include civilian survivor groups, allied followers, escorts and the companion (never the courier). Each follower’s median uses moving samples plus stationary samples while lagging behind a moving leader. The group min/median compare those individual medians. Leader walking/stationary time uses resolved position changes, never a stale requested velocity. Parked formation shuffling, incapacitated actors and cinematic locks do not count as walking. G-13 flags any follower below ${globalTargets.followerPace.ratio}× the human-follower group median (L5: each follower/phase mean over measured high-tier seeds 1–10 must meet the ratio; L7 retains its 2-of-3 rule); the moving native route also measures all stationary courier ticks with any active follower >10 m away, including combat stands, as a conservative upper bound on the ≤${globalTargets.followerPace.waitingShare * 100}% waiting-share criterion. Raw per-follower values/sample counts are retained in JSON. A pace median needs ${globalTargets.followerPace.minSamples} walking samples (five seconds at 2 Hz); the named L5/L7/L8 followers must each have that coverage in the moving native route, so a stationary passive route cannot produce a false PASS. A dash means no walking sample, not zero speed.\n\n`;
  text +=
    'Announced waves use native clocks/events and actual cohort ledgers. G-22 is measured by a cohort member making a real attack windup against the player within 20 s; the baseline 10 s proximity heuristic was removed. L10 includes the living hunters already within 30 m at console activation, alongside new assault admissions. Only explicit threat announcements and first breach cohorts are gating; recurring reinforcement clocks without an acceptance threshold remain informational. Reachability is judged on the passive snapshot. Skilled completion is required for every level, alongside zero-windup checks in inventoried combat phases, L2 bridge ≥2/min, L5 search ≥3/min and L6 mortal damage ≥30 HP. L10’s ≥8/min floor applies to its stationary ground policy; the skilled route uses the protected mounted platform. Passive caps are 70 s for L3, 250 s for L4, 110 s for L6, 150 s for L8, and 60 s of the L10 hold. A `tick-budget` passive outcome means the window cap ended the native route, not that the measured window is missing. Redesigned route budgets are 600 s for L9 and 1,800 s for L10, including ordinary retries.\n\n';
  text +=
    '## Run coverage\n\n| Level | Skilled outcome | Skilled sim s | Passive outcome / furthest step | Passive sim s | Phase rows | Announced waves | Wall seconds | Flags |\n|---|---|---:|---:|---:|---:|---:|\n';
  for (const level of audit.levels)
    text += `| ${level.level} | ${level.run?.outcome ?? 'error'} | ${n(level.run?.time ?? null)} | ${level.passiveRun?.outcome ?? 'error'} / ${level.passiveRun?.furthestObjective ?? '—'} | ${n(level.passiveRun?.time ?? null)} | ${level.passiveObservation?.phases.length ?? 0} | ${level.passiveObservation?.waves.length ?? 0} | ${n(level.wallSeconds)} | ${level.passiveFlags.length} |\n`;
  text +=
    `\n## Kiting policy by level\n\nThe circle policy runs clockwise around a fixed walkable centre, at full run speed, for the same 20-second window. Radius is 4 m, reduced to 3 or 2 m when needed for the floor plan. Direct movement input avoids inherited click-route smoothing; local steering avoids live bodies and keeps the courier on supported ground. The centre stays fixed. It requires physical movement for at least ${kitingTargets.circlesMovingShare * 100}% of controllable ticks; successful enemy pins/staggers are reported separately. Only hits while physically moving count, and their rate still uses the entire encounter window.\n\n| Level | Style | Seconds | Moving seconds | Immobilized seconds | Attack starts | Hits landed while moving | Hits/min | Floor | Verdict |\n|---|---|---:|---:|---:|---:|---:|---:|---:|---|\n`;
  for (const level of audit.levels) {
    const kiting = level.kiting;
    const coverage = kiting
      ? (kiting.diagnostics?.movingSeconds ?? 0) / Math.max(1 / 60, kiting.kitingSeconds - (kiting.diagnostics?.immobilizedSeconds ?? 0))
      : 0;
    const verdict = !kiting
      ? 'MISSING'
      : kiting.kitingSeconds === 0
        ? levelQa(level.level).report.emptyKiting
        : (kiting.hitsPerMinute ?? 0) >= kitingTargets.landedHitsPerMinute &&
          (kiting.style !== 'circles' || coverage >= kitingTargets.circlesMovingShare)
          ? kiting.kitingSeconds < 10
            ? 'PASS (short sample)'
            : 'PASS'
          : 'FAIL';
    text += `| ${level.level} | ${kiting?.style ?? 'retreat'} | ${n(kiting?.kitingSeconds ?? null)} | ${n(kiting?.diagnostics?.movingSeconds ?? null)} | ${n(kiting?.diagnostics?.immobilizedSeconds ?? null)} | ${kiting?.attacks ?? '—'} | ${kiting?.hits ?? '—'} | ${n(kiting?.hitsPerMinute ?? null)} | ≥${kitingTargets.landedHitsPerMinute} landed/min when present | ${verdict} |\n`;
  }
  text +=
    '\n## Acceptance criteria matrix\n\n| Criterion | Passive measured | Skilled measured | Expected | Verdict |\n|---|---:|---:|---|---|\n';
  // Rows come from the acceptance targets: each combat row's passive rate and reach, the extra passive windows and the
  // L2-12 competent band. `perMinute` adds follower windups when the target includes the group.
  type Spec = {
    level: RunnerLevel;
    key: string;
    floor: number;
    ceiling?: number;
    metric: 'perMinute' | 'reachability';
    includeGroup: boolean;
    mode: 'passive' | 'skilled';
  };
  const specs: Record<string, Spec> = {};
  for (const target of Object.values(combatTargets())) {
    if (!target) continue;
    specs[target.id] = {
      level: target.level,
      key: target.window,
      floor: target.perMinute,
      metric: 'perMinute',
      includeGroup: target.includeGroup,
      mode: 'passive',
    };
    if (target.reachPercent !== undefined)
      specs[`${target.id} reach`] = {
        level: target.level,
        key: target.window,
        floor: target.reachPercent,
        metric: 'reachability',
        includeGroup: false,
        mode: 'passive',
      };
  }
  for (const [level, extras] of Object.entries(extraThreatWindows()))
    for (const extra of extras ?? []) {
      if (!isLevelId(level)) throw new Error(`Unknown threat level: ${level}`);
      specs[`${extra.row} ${extra.window}`] = {
        level: level,
        key: extra.window,
        floor: extra.perMinute,
        metric: 'perMinute',
        includeGroup: extra.includeGroup,
        mode: extra.mode ?? 'passive',
        ceiling: extra.ceiling,
      };
    }
  for (const [id, spec] of Object.entries(specs)) {
    const level = audit.levels.find(item => item.level === spec.level);
    const key = spec.key;
    const passive = level?.passiveObservation?.phases.find(row => row.key === key);
    const skilled = level?.observation?.phases.find(row => row.key === key);
    const row = spec.mode === 'passive' ? passive : skilled;
    // Reachable % is the minimum bounded-path share over the window (same measurement as the evaluator).
    const reach = row?.boundedPaths?.samples ? row.boundedPaths.minimumPercent : null;
    const measured = row
      ? spec.metric === 'perMinute'
        ? spec.includeGroup
          ? `${n(row.attacksPerMinute)} + ${n(row.groupAttacksPerMinute)} group`
          : n(row.attacksPerMinute)
        : reach !== null
          ? n(reach) + '%'
          : '—'
      : 'not measured';
    const val = row
      ? spec.metric === 'perMinute'
        ? row.attacksPerMinute + (spec.includeGroup ? row.groupAttacksPerMinute : 0)
        : reach
      : null;
    const pass = evaluateRate(val, spec.floor, spec.ceiling).pass;
    const complete =
      levelQa(spec.level).report.completedObjectives &&
      (spec.mode === 'passive' ? level?.passiveRun : level?.run)?.objectiveTimeline.some(o => `step/${o.id}` === spec.key);
    const verdict =
      val === null
        ? 'NOT MEASURED'
        : spec.metric === 'perMinute' && row!.seconds < 20 && !complete
          ? 'SHORT WINDOW'
          : pass
            ? 'PASS'
            : 'FAIL';
    const measuredCell = spec.metric === 'perMinute' && row && row.seconds < 20 ? `${measured} (${n(row.seconds)} s)` : measured;
    text += `| ${id} | ${spec.mode === 'passive' ? measuredCell : '—'} | ${spec.mode === 'skilled' ? measuredCell : '—'} | ${spec.metric === 'reachability' ? `≥ ${spec.floor}%` : `≥ ${spec.floor}${spec.ceiling ? ` and ≤ ${spec.ceiling}` : ''}/min`} | ${verdict} |\n`;
  }
  const followerFindings = new Map<number, number>();
  for (const level of audit.levels)
    for (const row of levelQa(level.level).native.verdict.meanRows.some(row => row.perFollower) || level.passiveFollowerPace ? [] : (level.passiveObservation?.phases ?? [])) {
      const measured = measureFollowerPaceGroup(row.followerSpeeds, level.passiveObservation?.companionIds ?? []);
      for (const follower of measured.rows)
        if (follower.pass === false) followerFindings.set(follower.id, Math.min(followerFindings.get(follower.id) ?? 1, follower.ratio!));
    }
  const routePace: string[] = [],
    routeWait: string[] = [];
  let waitNotProven = false;
  for (const level of audit.levels) {
    if (levelQa(level.level).native.verdict.meanRows.some(row => row.perFollower)) {
      const wait = level.observation?.followerWait;
      routeWait.push(`${level.level}: ${wait?.upperBoundPercent == null ? 'unmeasured' : n(wait.upperBoundPercent) + '%'}`);
      waitNotProven ||= followerWaitFlags(wait).length > 0;
      continue;
    }
    const check = followerPaceChecks[level.level],
      row = level.observation?.phases.find(p => p.key === check?.phase),
      pace = measureFollowerPaceGroup(row?.followerSpeeds ?? [], level.observation?.companionIds ?? []);
    for (const [policy, pace] of [
      ['complete', level.followerPace],
      ['passive', level.passiveFollowerPace],
    ] as const)
      for (const vote of pace?.rows ?? []) {
        routePace.push(
          `${level.level}/${policy}/${vote.phase}/${vote.id}: ${vote.seeds.map(s => `s${s.seed}=${s.valid ? (s.ratio! * 100).toFixed(1) + '%' : 'unmeasured'}(${s.samples})`).join(', ')}; ${vote.failures}/${vote.measured} fail`,
        );
        if (vote.pass === false) followerFindings.set(vote.id, Math.min(...vote.seeds.filter(s => s.valid).map(s => s.ratio!)));
      }
    if (!check) continue;
    const wait = level.observation?.followerWait;
    routeWait.push(
      `${level.level}: ${wait?.upperBoundPercent == null ? 'unmeasured' : n(wait.upperBoundPercent) + '%'}; designed cage-wait ticks ${wait?.arenaWaitTicks ?? 0}`,
    );
    waitNotProven ||= followerWaitFlags(wait).length > 0;
    if (level.followerPace) continue;
    for (const { id, ratio, pass } of pace.rows) {
      routePace.push(`${level.level}/${id}: ${ratio === null ? 'unmeasured' : (ratio * 100).toFixed(1) + '%'}`);
      if (pass === false) followerFindings.set(id, ratio!);
    }
  }
  const meanPaceFailure = audit.levels.some(level => Array.isArray(level.tenRunEvidence) && level.tenRunEvidence.some(row => row.id === 'G-13' && row.pass === false));
  const missingPace = audit.flags.some(flag => flag.includes('FOLLOWER_PACE_UNOBSERVED'));
  const uncheckedPace = audit.levels.some(level => level.followerPace && level.followerPace.pass === undefined) || audit.flags.some(flag => flag.includes('NOT_CHECKED'));
  text += `| G-13 | ${[...followerFindings].map(([id, ratio]) => `${id} (${(ratio * 100).toFixed(0)}% of group median)`).join(', ') || 'none'} | ${routePace.join('; ') || '—'}; wait upper bounds: ${routeWait.join(', ') || '—'} | every follower ≥ ${globalTargets.followerPace.ratio * 100}% of group median; ≥${globalTargets.followerPace.minSamples} walking samples for each named follower; stationary >10m lag ≤${globalTargets.followerPace.waitingShare * 100}% of escort time | ${uncheckedPace ? 'NOT CHECKED' : followerFindings.size || meanPaceFailure || missingPace || waitNotProven ? 'FAIL' : 'PASS'} |\n`;
  for (const row of focusedCriteria(audit.levels))
    text += `| ${row.id} | ${row.passive} | ${row.skilled} | ${row.expected} | ${row.verdict} |\n`;
  const reportRows = levelQaPackages().map(qa => qa.report.threatRows(audit.levels));
  text += reportRows.map(rows => rows.before).join('');
  text +=
    '| G-22 | See announced-wave table below | Informational | first attack ≤ 20 s; several reachable infected at start | See wave flags |\n';
  text += reportRows.map(rows => rows.after).join('');
  for (const level of audit.levels) {
    text += `\n## ${level.level}\n\nThreat steps explicitly selected from the loaded mission definition:\n\n`;
    const entries = Object.entries(threatSteps(level.level));
    text += entries.length
      ? entries
          .map(
            ([id, reason]) => `- \`${id}\` — ${level.definitions.find(step => step.id === id)?.text ?? 'MISSING DEFINITION'} (${reason}).`,
          )
          .join('\n') + '\n'
      : '- None; roadside infected are still measured.\n';
    text +=
      '\n| Step / controller phase | Criterion | Passive attacks/min; first s | Skilled attacks/min; first s | Passive reachable | Skilled reachable | Passive player x/z | Passive flags |\n|---|---|---:|---:|---:|---:|---|---|\n';
    for (const row of level.passiveObservation?.phases ?? []) {
      const skilled = level.observation?.phases.find(other => other.key === row.key);
      const stepId = row.key.startsWith('step/') ? row.key.slice(5) : row.key.startsWith('phase/') ? row.key.slice(6) : '';
      const criterionRef = (threatSteps(level.level)[stepId] ?? '').match(/L\d+-\d+/)?.[0];
      const criteria = levelQa(level.level).report.threatCriteria;
      const criterion = row.key === 'step/escape' && criteria[row.key] ? criteria[row.key] : (criterionRef ?? criteria[row.key] ?? '—');
      const visibleFlags = level.passiveFollowerPace
        ? [
            ...row.flags.filter(flag => !flag.startsWith('SLOW_FOLLOWER:')),
            ...level.passiveFollowerPace.flags.filter(flag => flag.startsWith(row.key + ':')).map(flag => flag.slice(row.key.length + 1)),
          ]
        : row.flags;
      const passiveReach =
        row.maxBlockedSeconds > 20 && row.blockedEvidence
          ? `worst ${row.blockedEvidence.reachable}/${row.blockedEvidence.alive}; last ${row.last?.reachable}/${row.last?.alive}`
          : row.last
            ? `${row.last.reachable}/${row.last.alive}`
            : '—';
      text += `| ${escape(row.key + ' — ' + row.label)} | ${criterion} | ${n(row.attacksPerMinute)} player + ${n(row.groupAttacksPerMinute)} group/min; ${n(row.firstAttackSeconds)} s | ${skilled ? `${n(skilled.attacksPerMinute)} player + ${n(skilled.groupAttacksPerMinute)} group/min; ${n(skilled.firstAttackSeconds)} s` : '—'} | ${passiveReach} | ${skilled?.last ? `${skilled.last.reachable}/${skilled.last.alive}` : '—'} | ${row.last ? `(${n(row.last.playerX)}, ${n(row.last.playerZ)})` : '—'} | ${visibleFlags.join(', ') || '—'} |\n`;
    }
    text +=
      '\n| Announced wave | Native start source | Start s | Observed s | Expected | Spawned cohort | Per-outlet cohort | First attack s | Flags |\n|---|---|---:|---:|---:|---:|---|---:|---|\n';
    for (const wave of level.passiveObservation?.waves ?? [])
      text += `| ${wave.key} | ${wave.source} | ${n(wave.startSeconds)} | ${n(wave.observedSeconds)} | ${wave.expected ?? '—'} | ${wave.spawned} | ${wave.outletCohorts?.map(row => row.spawned).join(', ') ?? '—'} | ${n(wave.firstAttackSeconds)} | ${wave.flags.join(', ') || '—'} |\n`;
    if (!level.observation?.waves.length) text += '| None announced during native run | — | — | — | — | — | — | — | — |\n';
    text += '\nUnreachable infected (sustained-threshold evidence when present, otherwise the last sample; coordinates in metres):\n\n';
    const evidence = new Map<string, { rows: string[]; snapshot: NonNullable<NonNullable<LevelObservation>['phases'][number]['last']> }>();
    for (const row of level.observation?.phases ?? []) {
      const snapshot = row.blockedEvidence && row.maxBlockedSeconds > 20 ? row.blockedEvidence : row.last;
      if (!snapshot?.positions.length) continue;
      const key = JSON.stringify(snapshot),
        saved = evidence.get(key) ?? { rows: [], snapshot };
      saved.rows.push(row.key);
      evidence.set(key, saved);
    }
    if (!evidence.size) text += '- No unreachable identities in the recorded phase snapshots.\n';
    for (const { rows, snapshot } of evidence.values())
      text += `- ${rows.map(row => `\`${row}\``).join(', ')} at ${n(snapshot.tick / 60)} s, ${snapshot.alive - snapshot.reachable}/${snapshot.alive} unreachable: ${snapshot.positions.map(p => `\`${p.identity}\` (${n(p.x)}, ${n(p.z)})`).join('; ')}. Player (${n(snapshot.positions[0].playerX)}, ${n(snapshot.positions[0].playerZ)}).\n`;
  }
  text += `\n## Every fail flag\n\n${audit.flags.length ? audit.flags.map(flag => `- ${flag}`).join('\n') : '- None.'}\n\n`;
  text += '## Flag-to-criterion mapping\n\n| Flag | Acceptance criterion |\n|---|---|\n';
  const criteriaForFlag = (flag: string): string => {
    if (flag.includes('SLOW_FOLLOWER') || flag.includes('FOLLOWER_')) return 'G-13';
    for (const rule of levelQaPackages().flatMap(qa => qa.report.flagCriteria)) if (flag.startsWith(rule.prefix)) return rule.criterion;
    return 'see level-specific threat criterion';
  };
  for (const flag of audit.flags) text += `| ${flag} | ${criteriaForFlag(flag)} |\n`;
  text +=
    '\nAbsolute targets come from `docs/qa/level-acceptance.md`. L4-06 is gated by the HIGH hold census; the LOW hold census is printed as information and does not affect pass/fail. The plaza uses the authored `l4.map.plaza` bounds. Both level and alarm clocks are reported; the HIGH first breach must occur at level time 30–60 s with ≥27 alive (PO 2026-11-30 −33 %, scaled ×0.67). L3’s scheduled 18 s streams retain unspawned entries under the strict live cap (E21 §5.6); actual admissions within 18 s are shown separately, and the complete native route must produce every authored member. Armory visibility, actual squad attrition, competent damage and mortal input completion require the playtest report.\n\n';
  text +=
    '## Defect triage provenance\n\nHistorical failures and the original handoff are in `docs/reports/threat-calibrate/README.md`. They are baseline evidence, not current-run findings. Current failures are listed above with criterion mappings.\n\n';
  text +=
    'Run `npm run qa:threat` for current JSON/Markdown receipts in `test-results/qa-threat/`. To refresh this baseline deliberately, add `--report docs/reports/threat-audit/README.md`. Remote: `sh tools/remote/run.sh "$PWD" --pull test-results/qa-threat -- npm run qa:threat`. `npm run qa:threat -- --proof` proves the fail thresholds using deliberately broken fixtures without adding registered unit cases. `npm run qa:threat -- --passive-from test-results/qa-threat/audit.json` repeats the same policies without instrumentation and checks complete state hashes; add the same `--report` option to save proof with the baseline.\n';
  for (const level of audit.levels)
    if (level.tenRunEvidence)
      text += `\n## ${level.level} ten-run means (HIGH, reported for LOW and HIGH)\n\n\`\`\`json\n${JSON.stringify(level.tenRunEvidence, null, 2)}\n\`\`\`\n`;
  return text;
}
type LevelObservation = AuditReceipt['levels'][number]['observation'];
