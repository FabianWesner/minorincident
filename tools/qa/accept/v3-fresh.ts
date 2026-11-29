import { readdirSync, readFileSync } from 'node:fs';
import { reviewFreshness } from './reviews';
for (const f of readdirSync('docs/qa/reviews').sort()) {
  const m = /^(L(8|9|10))-/.exec(f); if (!m) continue;
  const r = JSON.parse(readFileSync('docs/qa/reviews/' + f, 'utf8'));
  console.log(r.row, r.status, reviewFreshness(r, m[1]), r.reviewer.slice(0, 30), r.date, r.clauses.map((c: { verdict: string }) => c.verdict).join(''));
}
