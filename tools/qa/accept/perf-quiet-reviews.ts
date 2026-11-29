/** 2026-11-29 perf-quiet-window reviews (head 1f665b32). Merges timing-clause verdicts into docs/qa/reviews/<row>.json
 * (existing clauses are kept; a clause with the same name is replaced). Run: npx tsx tools/qa/accept/perf-quiet-reviews.ts */
import { createHash } from 'node:crypto';
import { existsSync, readFileSync } from 'node:fs';
import { execFileSync } from 'node:child_process';
import { writeReview, validateReview, type ReviewDecision } from './reviews';

type V = 'PASS' | 'FAIL' | 'P';
const R = 'docs/reports/perf-quiet-1129';
const sha = (f: string) => createHash('sha256').update(readFileSync(f)).digest('hex');
const commit = execFileSync('git', ['rev-parse', 'HEAD'], { encoding: 'utf8' }).trim();
const ev = (file: string, what: string) => ({ file, sha256: sha(file), what });
const tag = '[perf-quiet 2026-11-29, head 1f665b32] ';
interface Update { level: string; clauses: { clause: string; verdict: V; note: string }[]; evidence: { file: string; what: string }[]; notes: string; forceStatus?: V; keepOld?: boolean }
const u: Record<string, Update> = JSON.parse(readFileSync(`${R}/review-updates.json`, 'utf8'));
for (const [row, up] of Object.entries(u)) {
  const path = `docs/qa/reviews/${row}.json`;
  const old: ReviewDecision | undefined = existsSync(path) ? JSON.parse(readFileSync(path, 'utf8')) : undefined;
  const mine = up.clauses.map(c => ({ clause: tag + c.clause, verdict: c.verdict, note: c.note }));
  const kept = (old?.clauses ?? []).filter(c => !c.clause.startsWith(tag) && (up.keepOld ?? true));
  const clauses = [...kept, ...mine];
  const status: V = up.forceStatus ?? (clauses.some(c => c.verdict === 'FAIL') ? 'FAIL' : clauses.some(c => c.verdict === 'P') ? 'P' : 'PASS');
  const evidence = [...(old?.evidence ?? []).filter(e => !e.what.startsWith(tag)), ...up.evidence.map(e => ev(e.file, tag + e.what))];
  const decision: ReviewDecision = { row, status, reviewer: 'perf-qa lane (Sonnet 5.5, exclusive quiet window)', date: '2026-11-29', commit, clauses, evidence, notes: [old?.notes, tag + up.notes].filter(Boolean).join('\n') };
  validateReview(decision, row);
  writeReview(decision, up.level);
  console.log(row, status);
}
