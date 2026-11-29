// v3: write review JSON files from a spec. usage: tsx tools/qa/accept/v3-write-reviews.ts <spec.json>
// spec: { rows: [{ row, status, clauses:[{clause|idx,verdict,note}], evidence:[{file,what}], notes }] }
// `idx` reuses the clause text of the existing review (the exact acceptance criterion the tracker matches on).
import { createHash } from 'node:crypto';
import { execFileSync } from 'node:child_process';
import { existsSync, readFileSync } from 'node:fs';
import { writeReview, type ReviewDecision } from './reviews';

type SpecClause = { clause?: string; idx?: number; verdict: 'PASS' | 'FAIL' | 'P'; note?: string };
const spec = JSON.parse(readFileSync(process.argv[2], 'utf8')) as { rows: (Omit<ReviewDecision, 'reviewer' | 'date' | 'commit' | 'evidence' | 'clauses'> & { clauses: SpecClause[]; evidence: { file: string; what: string }[] })[] };
const commit = execFileSync('git', ['rev-parse', 'HEAD'], { encoding: 'utf8' }).trim();
for (const r of spec.rows) {
  const prior = existsSync(`docs/qa/reviews/${r.row}.json`) ? JSON.parse(readFileSync(`docs/qa/reviews/${r.row}.json`, 'utf8')) as ReviewDecision : null;
  const clauses = r.clauses.map(c => ({ clause: c.clause ?? prior?.clauses[c.idx ?? 0]?.clause ?? '', verdict: c.verdict, ...(c.note ? { note: c.note } : {}) }));
  if (clauses.some(c => !c.clause)) throw new Error(`${r.row}: clause text missing`);
  const evidence = r.evidence.map(e => ({ file: e.file, what: e.what, sha256: createHash('sha256').update(readFileSync(e.file)).digest('hex') }));
  const level = r.row.slice(0, r.row.indexOf('-'));
  writeReview({ ...r, clauses, reviewer: 'v3-l1l3 (Sonnet 5.5, fresh-head browser captures + native receipts)', date: '2026-11-29', commit, evidence }, level);
  console.log('wrote', r.row, r.status);
}
