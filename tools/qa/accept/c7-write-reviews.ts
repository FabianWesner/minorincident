// c7: write review JSON files from a spec. usage: tsx tools/qa/accept/c7-write-reviews.ts <spec.json>
// spec: { rows: [{ row, status, clauses:[{clause,verdict,note}], evidence:[{file,what}], notes }] }
import { createHash } from 'node:crypto';
import { execFileSync } from 'node:child_process';
import { readFileSync } from 'node:fs';
import { writeReview, type ReviewDecision } from './reviews';

const spec = JSON.parse(readFileSync(process.argv[2], 'utf8')) as { rows: (Omit<ReviewDecision, 'reviewer' | 'date' | 'commit' | 'evidence'> & { evidence: { file: string; what: string }[] })[] };
const commit = execFileSync('git', ['rev-parse', 'HEAD'], { encoding: 'utf8' }).trim();
for (const r of spec.rows) {
  const evidence = r.evidence.map(e => ({ file: e.file, what: e.what, sha256: createHash('sha256').update(readFileSync(e.file)).digest('hex') }));
  const level = r.row.slice(0, r.row.indexOf('-'));
  writeReview({ ...r, reviewer: 'c7-qa-lane (Sonnet 5.5, real-input playtest + fixtures)', date: '2026-11-29', commit, evidence }, level);
  console.log('wrote', r.row, r.status);
}
